#!/usr/bin/env python3
"""
NextNamaz phone link: the family's phones talk to the living-room TV.

Runs on the Raspberry Pi as the nn-phone service (Python standard library
only, nothing to install). Phones on the home Wi-Fi open
http://<pi-ip>:8090/ directly. The TV page reaches the same server through
its own nginx at /nn-phone/, which keeps it same-origin. Nothing here ever
talks to the internet.

  phone  --POST /api/message-->  server  --SSE /api/events-->  TV page

Security, calm but real:
  - only private LAN addresses get an answer (10/8, 172.16/12, 192.168/16,
    127/8); a Host header that is not an address or this Pi's own name is
    refused too, so a web page can't reach in by DNS rebinding;
  - a phone pairs once with the 4-digit PIN shown on the TV (5 wrong tries,
    then a minute's lockout for everyone) and gets a token; every write
    needs that token in an Authorization header;
  - TV-only endpoints (the PIN, the event stream) answer 127.0.0.1 only;
  - messages are at most 200 characters and the TV shows them as text;
    photos are JPEG only, at most 4 MB, named by the server, 300 at most.

Environment (all optional):
  NN_PHONE_HOST        address to listen on              0.0.0.0
  NN_PHONE_PORT        port                              8090
  NN_PHONE_STATE       pin, tokens.json, photos/         /var/lib/nn-phone
  NN_PHONE_APPS_INDEX  the catalog's installed apps      /var/www/nextnamaz/nn-local/apps/index.json
  NN_PHONE_LAN_IP      address to put in the QR code     found by itself
  NN_PHONE_HOSTNAMES   extra names phones may use        (comma separated)
  NN_PHONE_LOCKOUT_S   lockout after 5 wrong PINs        60
"""

import hashlib
import hmac
import ipaddress
import json
import os
import queue
import re
import secrets
import shutil
import signal
import socket
import sys
import threading
import time
import unicodedata
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

HOST = os.environ.get('NN_PHONE_HOST', '0.0.0.0')
PORT = int(os.environ.get('NN_PHONE_PORT', '8090'))
STATE_DIR = os.environ.get('NN_PHONE_STATE', '/var/lib/nn-phone')
APPS_INDEX = os.environ.get('NN_PHONE_APPS_INDEX', '/var/www/nextnamaz/nn-local/apps/index.json')
LAN_IP = os.environ.get('NN_PHONE_LAN_IP', '').strip()
LOCKOUT_S = float(os.environ.get('NN_PHONE_LOCKOUT_S', '60'))
FONT_DIR = os.environ.get('NN_PHONE_FONT_DIR', '/usr/share/fonts/opentype/urw-base35')
EXTRA_HOSTNAMES = {h.strip().lower() for h in os.environ.get('NN_PHONE_HOSTNAMES', '').split(',') if h.strip()}

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(HERE, 'phone.html')
APPS_DIR = os.path.dirname(APPS_INDEX)
ICONS_JS = os.path.join(os.path.dirname(APPS_DIR), 'icons.js')
PHOTOS_DIR = os.path.join(STATE_DIR, 'photos')
THUMBS_DIR = os.path.join(PHOTOS_DIR, 'thumbs')
PIN_FILE = os.path.join(STATE_DIR, 'pin')
TOKENS_FILE = os.path.join(STATE_DIR, 'tokens.json')
FONTS = {'book': 'URWGothic-Book.otf', 'demi': 'URWGothic-Demi.otf'}

PIN_TRIES = 5
MAX_MESSAGE = 200
MAX_FROM = 24
MAX_PHOTO = 4 * 1024 * 1024
MAX_THUMB = 256 * 1024
MAX_PHOTOS = 300
MAX_JSON = 4096
MAX_TOKENS = 50
MIN_FREE_BYTES = 200 * 1024 * 1024
HEARTBEAT_S = 15
ACK_WAIT_S = 6
TV_STATE_FRESH_S = 90
MESSAGES_PER_MINUTE = 10
HELD_MESSAGES = 5
HELD_FOR_S = 600

PRIVATE_NETS = tuple(
    ipaddress.ip_network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8')
)
PHOTO_NAME = re.compile(r'\d{8}-\d{6}-[0-9a-f]{6}\.jpg')
APP_ID = re.compile(r'[a-z0-9][a-z0-9-]{0,31}')
JPEG_MAGIC = b'\xff\xd8\xff'

PRESETS = {
    'dinner': 'Dinner is ready',
    'pray': 'Time to pray',
    'downstairs': 'Come downstairs',
    'goodnight': 'Good night',
    'tvoff': 'Turn off the TV please',
}

# The catalog's sections and names, copied from nn-local/games.js SECTIONS,
# so the phone's remote reads like the TV. Only installed apps are shown.
SECTIONS = [
    ('games', 'Games', [
        ('carsija', 'Čaršija Drive'), ('road', 'Mountain Road'), ('karts', 'Turbo Karts'),
        ('platform', 'Ježko’s Journey'), ('micro', 'Zip Zap'), ('comet', 'Comet'),
        ('lanterns', 'Lantern Night'), ('bounce', 'Mosaic'), ('fishing', 'Quiet Lake'),
    ]),
    ('family', 'Family', [
        ('ludo', 'Ludo'), ('four', 'Four Lights'), ('pairs', 'Moonlit Pairs'),
        ('mathstars', 'Math Stars'), ('bowling', 'Bowling'), ('hockey', 'Air Hockey'),
    ]),
    ('islam', 'Islam', [
        ('quran', 'Quran for kids'), ('alif', 'Alif Ba Ta'), ('tasbih', 'Tasbih'),
        ('names', '99 Names'), ('hijri', 'Hijri calendar'),
    ]),
    ('watch', 'Watch', [('haramain', 'Makkah & Madinah'), ('videos', 'Bosnia from above')]),
    ('calm', 'Calm', [
        ('photos', 'Family photos'), ('fireplace', 'Fireplace'), ('aquarium', 'Aquarium'),
        ('worldclock', 'World Clock'),
    ]),
    ('create', 'Create', [('draw', 'Draw'), ('coloring', 'Colouring book'), ('whiteboard', 'Whiteboard')]),
]
# Not for the remote: the pairing screen has its own button, and the secret
# section stays secret.
REMOTE_HIDDEN = {'phone', 'kitten', 'bubbles', 'snowglobe'}


def log(*parts):
    print('nn-phone:', *parts, file=sys.stderr, flush=True)


def now_ms():
    return int(time.time() * 1000)


# ------------------------------------------------------------- network --

def parse_ip(text):
    try:
        ip = ipaddress.ip_address(str(text).strip())
    except ValueError:
        return None
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip


def is_loopback(text):
    ip = parse_ip(text)
    return ip is not None and ip.is_loopback


def is_private(text):
    """10/8, 172.16/12, 192.168/16 or loopback; everything else is refused."""
    ip = parse_ip(text)
    if ip is None:
        return False
    if ip.is_loopback:
        return True
    return ip.version == 4 and any(ip in net for net in PRIVATE_NETS)


def allowed_hostnames():
    name = socket.gethostname().lower()
    return {'localhost', name, f'{name}.local'} | EXTRA_HOSTNAMES


def host_ok(header):
    """The Host a browser used: an address, or this Pi's own name."""
    host = (header or '').strip().lower()
    if not host:
        return True
    if host.startswith('['):
        end = host.find(']')
        name = host[1:end] if end > 0 else host
    elif host.count(':') == 1:
        name = host.split(':', 1)[0]
    else:
        name = host
    name = name.rstrip('.')
    if parse_ip(name) is not None:
        return True
    return name in allowed_hostnames()


def lan_ip():
    """This Pi's address on the home network, for the QR code."""
    if LAN_IP:
        return LAN_IP
    # Connecting a UDP socket sends nothing; it only picks the interface the
    # default route would use. 192.0.2.1 is a documentation address.
    for target in ('192.0.2.1', '10.255.255.255', '172.31.255.255', '192.168.255.255'):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.connect((target, 9))
                ip = s.getsockname()[0]
        except OSError:
            continue
        if is_private(ip) and not is_loopback(ip):
            return ip
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if is_private(ip) and not is_loopback(ip):
                return ip
    except OSError:
        pass
    return f'{socket.gethostname()}.local'


# --------------------------------------------------------------- files --

def write_atomic(path, data, mode=0o600):
    tmp = f'{path}.{secrets.token_hex(4)}.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def load_pin():
    try:
        with open(PIN_FILE, encoding='utf-8') as f:
            pin = f.read().strip()
    except FileNotFoundError:
        pin = ''
    if not re.fullmatch(r'\d{4}', pin):
        pin = f'{secrets.randbelow(10000):04d}'
        write_atomic(PIN_FILE, (pin + '\n').encode())
        log('made a new PIN in', PIN_FILE)
    return pin


def read_installed():
    """Ids from apps/index.json, or None when there is no list (all shown)."""
    try:
        with open(APPS_INDEX, encoding='utf-8') as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(data, list):
        return None
    return [x for x in data if isinstance(x, str) and APP_ID.fullmatch(x)]


_icons = {'mtime': None, 'data': {}}


def read_icons():
    """The line icons from nn-local/icons.js (window.NNIcons = {...})."""
    try:
        mtime = os.stat(ICONS_JS).st_mtime
    except OSError:
        return {}
    if _icons['mtime'] != mtime:
        data = {}
        try:
            with open(ICONS_JS, encoding='utf-8') as f:
                text = f.read()
            start, end = text.index('{'), text.rindex('}')
            parsed = json.loads(text[start:end + 1])
            if isinstance(parsed, dict):
                data = parsed
        except (OSError, ValueError):
            data = {}
        _icons.update(mtime=mtime, data=data)
    return _icons['data']


def clean_text(value, multiline):
    """Plain text: no control characters, a few lines at most, trimmed."""
    if not isinstance(value, str):
        return ''
    value = value.replace('\r\n', '\n').replace('\r', '\n')
    value = ''.join(c for c in value if c == '\n' or unicodedata.category(c) != 'Cc')
    lines = [' '.join(line.split()) for line in value.split('\n')]
    lines = [line for line in lines if line]
    if not multiline:
        return ' '.join(lines)
    if len(lines) > 4:
        lines = lines[:3] + [' '.join(lines[3:])]
    return '\n'.join(lines)


# --------------------------------------------------------------- state --

class Tokens:
    """Paired phones. Only a hash of each token is kept on disk."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.items = []
        try:
            with open(path, encoding='utf-8') as f:
                data = json.load(f)
            self.items = [
                t for t in data.get('tokens', [])
                if isinstance(t, dict) and isinstance(t.get('h'), str) and len(t['h']) == 64
            ]
        except FileNotFoundError:
            pass
        except (OSError, ValueError, AttributeError):
            log('tokens.json unreadable; phones will need to pair again')

    @staticmethod
    def digest(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def issue(self):
        token = secrets.token_urlsafe(32)
        with self.lock:
            self.items.append({'h': self.digest(token), 'at': int(time.time())})
            self.items = self.items[-MAX_TOKENS:]
            write_atomic(self.path, json.dumps({'tokens': self.items}).encode())
        return token

    def check(self, token):
        """The token's hash when it is a paired phone's, else None."""
        if not token or len(token) > 200:
            return None
        h = self.digest(token)
        with self.lock:
            for t in self.items:
                if hmac.compare_digest(h, t['h']):
                    return h
        return None

    def count(self):
        with self.lock:
            return len(self.items)


class PinGuard:
    """5 wrong PINs in a row lock pairing for everyone for a minute."""

    def __init__(self):
        self.lock = threading.Lock()
        self.wrong = 0
        self.until = 0.0

    def attempt(self, given, pin):
        with self.lock:
            now = time.monotonic()
            if now < self.until:
                return 'locked', int(self.until - now + 0.999)
            if isinstance(given, str) and re.fullmatch(r'\d{4}', given) and hmac.compare_digest(given, pin):
                self.wrong = 0
                return 'ok', 0
            self.wrong += 1
            if self.wrong >= PIN_TRIES:
                self.wrong = 0
                self.until = now + LOCKOUT_S
                return 'locked', int(LOCKOUT_S + 0.999)
            return 'wrong', PIN_TRIES - self.wrong


class Photos:
    def __init__(self):
        self.lock = threading.Lock()

    @staticmethod
    def path(name, thumb=False):
        return os.path.join(THUMBS_DIR if thumb else PHOTOS_DIR, name)

    def list(self):
        items = []
        try:
            entries = list(os.scandir(PHOTOS_DIR))
        except OSError:
            return items
        for e in entries:
            if PHOTO_NAME.fullmatch(e.name) and e.is_file():
                try:
                    st = e.stat()
                except OSError:
                    continue
                items.append({'name': e.name, 'at': int(st.st_mtime * 1000), 'size': st.st_size})
        items.sort(key=lambda p: (p['at'], p['name']), reverse=True)
        return items

    def exists(self, name):
        return bool(PHOTO_NAME.fullmatch(name or '')) and os.path.isfile(self.path(name))

    def add(self, data):
        with self.lock:
            while True:
                name = f"{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(3)}.jpg"
                if not os.path.exists(self.path(name)):
                    break
            write_atomic(self.path(name), data, 0o640)
            for old in self.list()[MAX_PHOTOS:]:
                self._remove(old['name'])
        return name

    def add_thumb(self, name, data):
        with self.lock:
            if not os.path.isfile(self.path(name)):
                return False
            write_atomic(self.path(name, thumb=True), data, 0o640)
            return True

    def remove(self, name):
        with self.lock:
            return self._remove(name)

    def _remove(self, name):
        gone = False
        for thumb in (False, True):
            try:
                os.unlink(self.path(name, thumb))
                gone = gone or not thumb
            except FileNotFoundError:
                pass
        return gone


class Hub:
    """The TV pages listening on /api/events, and their answers."""

    def __init__(self):
        self.lock = threading.Lock()
        self.listeners = []
        self.waiting = {}
        self.held = deque(maxlen=HELD_MESSAGES)
        self.tv = {'allowed': None, 'open': None, 'at': 0.0}

    def listen(self):
        q = queue.Queue(maxsize=64)
        with self.lock:
            self.listeners.append(q)
            # Messages sent while the TV was away (a reload, a restart).
            cutoff = time.time() - HELD_FOR_S
            held = [(event, data) for event, data, at in self.held if at >= cutoff]
            self.held.clear()
        for item in held:
            q.put_nowait(item)
        return q

    def leave(self, q):
        with self.lock:
            if q in self.listeners:
                self.listeners.remove(q)

    def online(self):
        with self.lock:
            return bool(self.listeners)

    def publish(self, event, data, hold=False):
        with self.lock:
            targets = list(self.listeners)
            if not targets and hold:
                self.held.append((event, data, time.time()))
        for q in targets:
            try:
                q.put_nowait((event, data))
            except queue.Full:
                pass
        return bool(targets)

    def command(self, event, data):
        """Sends something for the TV to do and waits a moment for its answer."""
        if not self.online():
            return {'ok': False, 'reason': 'offline'}
        cid = secrets.token_hex(6)
        slot = {'done': threading.Event(), 'result': None}
        with self.lock:
            self.waiting[cid] = slot
        self.publish(event, dict(data, id=cid))
        slot['done'].wait(ACK_WAIT_S)
        with self.lock:
            self.waiting.pop(cid, None)
        return slot['result'] or {'ok': True, 'unconfirmed': True}

    def answer(self, cid, result):
        with self.lock:
            slot = self.waiting.get(cid)
            if not slot or slot['result'] is not None:
                return False
            slot['result'] = result
        slot['done'].set()
        return True

    def set_tv(self, allowed, is_open):
        with self.lock:
            self.tv = {'allowed': allowed, 'open': is_open, 'at': time.time()}

    def tv_summary(self):
        with self.lock:
            online = bool(self.listeners)
            fresh = time.time() - self.tv['at'] < TV_STATE_FRESH_S
            return {
                'online': online,
                'allowed': self.tv['allowed'] if online and fresh else None,
                'open': self.tv['open'] if online and fresh else None,
            }


class RateLimit:
    def __init__(self, per_minute):
        self.per_minute = per_minute
        self.lock = threading.Lock()
        self.seen = {}

    def allow(self, key):
        now = time.monotonic()
        with self.lock:
            times = self.seen.setdefault(key, deque())
            while times and now - times[0] > 60:
                times.popleft()
            if len(times) >= self.per_minute:
                return False
            times.append(now)
            return True


# Set up in main().
PIN = ''
tokens = None
guard = PinGuard()
photos = Photos()
hub = Hub()
message_limit = RateLimit(MESSAGES_PER_MINUTE)


# ---------------------------------------------------------------- http --

class Refuse(Exception):
    def __init__(self, status, error, **extra):
        super().__init__(error)
        self.status = status
        self.body = dict(extra, error=error)


ROUTES = [
    # method, path, who may ask, handler
    ('GET', r'/', 'any', 'page'),
    ('GET', r'/font/(book|demi)\.otf', 'any', 'font'),
    ('GET', r'/icons/([^/]+)\.svg', 'any', 'app_icon'),
    ('POST', r'/api/pair', 'any', 'pair'),
    ('GET', r'/api/info', 'tv', 'info'),
    ('GET', r'/api/events', 'tv', 'events'),
    ('POST', r'/api/tv/state', 'tv', 'tv_state'),
    ('POST', r'/api/tv/ack', 'tv', 'tv_ack'),
    ('GET', r'/api/apps', 'read', 'apps'),
    ('GET', r'/api/photos', 'read', 'photo_list'),
    ('GET', r'/photos/([^/]+)', 'read', 'photo_file'),
    ('POST', r'/api/message', 'phone', 'message'),
    ('POST', r'/api/photo', 'phone', 'photo_add'),
    ('POST', r'/api/photos/show', 'phone', 'photo_show'),
    ('POST', r'/api/photos/([^/]+)/thumb', 'phone', 'photo_thumb'),
    ('DELETE', r'/api/photos/([^/]+)', 'phone', 'photo_delete'),
    ('POST', r'/api/open', 'phone', 'open_app'),
    ('POST', r'/api/close', 'phone', 'close_app'),
]
ROUTES = [(m, re.compile(p), who, h) for m, p, who, h in ROUTES]

PAGE_CSP = (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


class Handler(BaseHTTPRequestHandler):
    server_version = 'nn-phone'
    sys_version = ''
    protocol_version = 'HTTP/1.0'
    timeout = 30

    # Quiet: URLs and messages are family business, not journal material.
    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        self.route('GET')

    def do_POST(self):
        self.route('POST')

    def do_DELETE(self):
        self.route('DELETE')

    def do_PUT(self):
        self.route('PUT')

    def do_OPTIONS(self):
        self.route('OPTIONS')

    def do_HEAD(self):
        self.route('HEAD')

    # ------------------------------------------------------- plumbing --

    def client_ip(self):
        peer = self.client_address[0]
        # The TV comes through its own nginx, which says who really asked.
        if is_loopback(peer):
            real = self.headers.get('X-Real-IP')
            if real and parse_ip(real) is not None:
                return real.strip()
        return peer

    def route(self, method):
        try:
            ip = self.client_ip()
            if not is_private(ip):
                raise Refuse(403, 'not-on-this-network')
            if not host_ok(self.headers.get('Host')):
                raise Refuse(403, 'unknown-host')
            self.from_tv = is_loopback(ip)
            url = urlsplit(self.path)
            self.query = parse_qs(url.query)
            path = url.path
            allowed = []
            for m, pattern, who, name in ROUTES:
                match = pattern.fullmatch(path)
                if not match:
                    continue
                if m != method:
                    allowed.append(m)
                    continue
                self.phone = None
                self.check_access(who)
                getattr(self, name)(*match.groups())
                return
            if allowed:
                raise Refuse(405, 'method-not-allowed')
            raise Refuse(404, 'not-found')
        except Refuse as e:
            self.send_json(e.status, e.body)
        except OSError:
            self.close_connection = True  # the phone went away mid-way
        except Exception as e:  # never take the server down with one request
            log('error:', type(e).__name__, e)
            try:
                self.send_json(500, {'error': 'server'})
            except OSError:
                pass

    def check_access(self, who):
        if who == 'any':
            return
        if who == 'tv':
            if not self.from_tv:
                raise Refuse(403, 'tv-only')
            return
        auth = self.headers.get('Authorization', '')
        token = auth[7:].strip() if auth.startswith('Bearer ') else ''
        self.phone = tokens.check(token)
        if who == 'read' and self.from_tv:
            return
        if not self.phone:
            raise Refuse(401, 'not-paired')

    def common_headers(self, cache='no-store'):
        self.send_header('Cache-Control', cache)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')

    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.common_headers()
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def send_file(self, path, ctype, cache, extra=None):
        try:
            f = open(path, 'rb')
        except OSError:
            raise Refuse(404, 'not-found')
        with f:
            size = os.fstat(f.fileno()).st_size
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(size))
            self.common_headers(cache)
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != 'HEAD':
                shutil.copyfileobj(f, self.wfile, 64 * 1024)

    def read_body(self, limit):
        if self.headers.get('Transfer-Encoding'):
            raise Refuse(411, 'length-required')
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            raise Refuse(411, 'length-required')
        if length < 0:
            raise Refuse(400, 'bad-length')
        if length > limit:
            self.close_connection = True
            raise Refuse(413, 'too-big', limit=limit)
        data = self.rfile.read(length) if length else b''
        if len(data) != length:
            raise Refuse(400, 'short-body')
        return data

    def read_json(self, allow_empty=False):
        ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        data = self.read_body(MAX_JSON)
        if not data and allow_empty:
            return {}
        # Requiring JSON also means a page elsewhere can't post here without
        # a CORS preflight, which this server never grants.
        if ctype != 'application/json':
            raise Refuse(415, 'json-only')
        try:
            obj = json.loads(data.decode('utf-8'))
        except (UnicodeDecodeError, ValueError):
            raise Refuse(400, 'bad-json')
        if not isinstance(obj, dict):
            raise Refuse(400, 'bad-json')
        return obj

    def read_jpeg(self, limit):
        ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        if ctype != 'image/jpeg':
            raise Refuse(415, 'jpeg-only')
        data = self.read_body(limit)
        if not data.startswith(JPEG_MAGIC):
            raise Refuse(415, 'jpeg-only')
        return data

    @staticmethod
    def photo_name(name):
        if not PHOTO_NAME.fullmatch(name or ''):
            raise Refuse(400, 'bad-name')
        return name

    # ------------------------------------------------------- the page --

    def page(self):
        self.send_file(PAGE, 'text/html; charset=utf-8', 'no-cache', {
            'Content-Security-Policy': PAGE_CSP,
            'X-Frame-Options': 'DENY',
            'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        })

    def font(self, which):
        self.send_file(os.path.join(FONT_DIR, FONTS[which]), 'font/otf', 'public, max-age=604800')

    def app_icon(self, app):
        if not APP_ID.fullmatch(app):
            raise Refuse(400, 'bad-app')
        self.send_file(os.path.join(APPS_DIR, f'{app}.svg'), 'image/svg+xml', 'public, max-age=86400', {
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        })

    # ------------------------------------------------------------- TV --

    def info(self):
        url = f'http://{lan_ip()}:{PORT}/?pin={PIN}'
        self.send_json(200, {'url': url, 'pin': PIN, 'phones': tokens.count()})

    def events(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('X-Accel-Buffering', 'no')
        self.common_headers()
        self.end_headers()
        self.close_connection = True
        q = hub.listen()
        try:
            self.wfile.write(b'retry: 5000\n\n')
            self.send_event('hello', {'at': now_ms()})
            while True:
                try:
                    event, data = q.get(timeout=HEARTBEAT_S)
                except queue.Empty:
                    event, data = 'ping', {'at': now_ms()}
                self.send_event(event, data)
        except OSError:
            pass  # the TV page went away; it comes back by itself
        finally:
            hub.leave(q)

    def send_event(self, event, data):
        self.wfile.write(f'event: {event}\ndata: {json.dumps(data)}\n\n'.encode())
        self.wfile.flush()

    def tv_state(self):
        body = self.read_json()
        allowed = body.get('allowed')
        is_open = body.get('open')
        hub.set_tv(allowed if isinstance(allowed, bool) else None, is_open if isinstance(is_open, bool) else None)
        self.send_json(200, {'ok': True})

    def tv_ack(self):
        body = self.read_json()
        cid = body.get('id')
        reason = body.get('reason')
        result = {'ok': body.get('ok') is True}
        if isinstance(reason, str) and re.fullmatch(r'[a-z-]{1,20}', reason):
            result['reason'] = reason
        if not isinstance(cid, str) or not hub.answer(cid, result):
            raise Refuse(404, 'no-such-command')
        self.send_json(200, {'ok': True})

    # ---------------------------------------------------------- phone --

    def pair(self):
        body = self.read_json()
        outcome, n = guard.attempt(body.get('pin'), PIN)
        if outcome == 'locked':
            raise Refuse(429, 'locked', wait=n)
        if outcome == 'wrong':
            raise Refuse(403, 'wrong-pin', left=n)
        self.send_json(200, {'token': tokens.issue()})

    def apps(self):
        installed = read_installed()
        icons = read_icons()
        known = set()
        sections = []

        def entry(app_id, name):
            icon = icons.get(app_id) if isinstance(icons.get(app_id), dict) else {}
            return {
                'id': app_id,
                'name': name,
                'svg': os.path.isfile(os.path.join(APPS_DIR, f'{app_id}.svg')),
                'glyph': icon.get('glyph') if isinstance(icon.get('glyph'), str) else None,
                'colour': icon.get('to') if isinstance(icon.get('to'), str) else None,
            }

        for sid, title, apps in SECTIONS:
            items = []
            for app_id, name in apps:
                known.add(app_id)
                if app_id in REMOTE_HIDDEN or (installed is not None and app_id not in installed):
                    continue
                items.append(entry(app_id, name))
            if items:
                sections.append({'id': sid, 'title': title, 'apps': items})
        extra = [
            entry(a, a.replace('-', ' ').capitalize())
            for a in (installed or []) if a not in known and a not in REMOTE_HIDDEN
        ]
        if extra:
            sections.append({'id': 'more', 'title': 'More', 'apps': extra})
        self.send_json(200, {
            'sections': sections,
            'pairing': installed is None or 'phone' in installed,
            'tv': hub.tv_summary(),
        })

    def message(self):
        body = self.read_json()
        preset = body.get('preset')
        if preset is not None:
            if preset not in PRESETS:
                raise Refuse(400, 'unknown-preset')
            text = PRESETS[preset]
        else:
            text = clean_text(body.get('text'), multiline=True)
            if not text:
                raise Refuse(400, 'empty')
            if len(text) > MAX_MESSAGE:
                raise Refuse(400, 'too-long', limit=MAX_MESSAGE)
        sender = clean_text(body.get('from'), multiline=False)[:MAX_FROM].strip()
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        msg = {
            'id': secrets.token_hex(6),
            'preset': preset,
            'text': text,
            'from': sender,
            'at': now_ms(),
        }
        delivered = hub.publish('message', msg, hold=True)
        self.send_json(200, {'ok': True, 'delivered': delivered})

    def photo_add(self):
        try:
            free = shutil.disk_usage(PHOTOS_DIR).free
        except OSError:
            free = MIN_FREE_BYTES
        if free < MIN_FREE_BYTES:
            raise Refuse(507, 'tv-full')
        data = self.read_jpeg(MAX_PHOTO)
        name = photos.add(data)
        listed = photos.list()
        hub.publish('photos', {'count': len(listed), 'newest': name})
        at = next((p['at'] for p in listed if p['name'] == name), now_ms())
        self.send_json(200, {'name': name, 'at': at})

    def photo_thumb(self, name):
        self.photo_name(name)
        data = self.read_jpeg(MAX_THUMB)
        if not photos.add_thumb(name, data):
            raise Refuse(404, 'not-found')
        self.send_json(200, {'ok': True})

    def photo_list(self):
        listed = photos.list()
        self.send_json(200, {'photos': listed, 'max': MAX_PHOTOS})

    def photo_file(self, name):
        self.photo_name(name)
        thumb = self.query.get('thumb') == ['1']
        path = photos.path(name, thumb=True) if thumb else photos.path(name)
        if thumb and not os.path.isfile(path):
            path = photos.path(name)
        # A name is never reused, so the TV and phones may keep a copy.
        self.send_file(path, 'image/jpeg', 'private, max-age=31536000, immutable')

    def photo_delete(self, name):
        self.photo_name(name)
        if not photos.remove(name):
            raise Refuse(404, 'not-found')
        hub.publish('photos', {'count': len(photos.list()), 'removed': name})
        self.send_json(200, {'ok': True})

    def photo_show(self):
        body = self.read_json(allow_empty=True)
        name = body.get('name')
        if name is None:
            listed = photos.list()
            if not listed:
                raise Refuse(404, 'no-photos')
            name = listed[0]['name']
        elif not isinstance(name, str) or not photos.exists(name):
            raise Refuse(404, 'not-found')
        self.send_json(200, hub.command('show', {'name': name}))

    def open_app(self):
        body = self.read_json()
        app = body.get('app')
        if not isinstance(app, str) or not APP_ID.fullmatch(app):
            raise Refuse(400, 'bad-app')
        self.send_json(200, hub.command('open', {'app': app}))

    def close_app(self):
        self.read_json(allow_empty=True)
        self.send_json(200, hub.command('close', {}))


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 32


def main():
    global PIN, tokens
    os.umask(0o027)
    os.makedirs(THUMBS_DIR, mode=0o750, exist_ok=True)
    PIN = load_pin()
    tokens = Tokens(TOKENS_FILE)
    if not os.path.isfile(PAGE):
        log('phone.html is missing next to server.py')
    server = Server((HOST, PORT), Handler)

    def stop(*_):
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    log(f'listening on {HOST}:{PORT}; phones open http://{lan_ip()}:{PORT}/')
    try:
        server.serve_forever(poll_interval=1)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
