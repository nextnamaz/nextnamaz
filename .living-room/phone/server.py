#!/usr/bin/env python3
"""
NextNamaz phone link: the family's phones talk to the living-room TV.

Runs on the Raspberry Pi as the nn-phone service (Python standard library
only, nothing to install). Phones on the home Wi-Fi open
http://<pi-ip>:8090/ (or http://<pi-name>.local:8090/) directly. The TV page
reaches the same server through its own nginx at /nn-phone/, which keeps it
same-origin.

  phone  --POST /api/message-->  server  --SSE /api/events-->  TV page
                                    \\--> ElevenLabs (text only, if a key is set)

Delivery survives a flaky Wi-Fi and restarts:
  - every message carries an id (the phone's idempotency key), so a phone
    that sends again after a lost answer never shows anything twice;
  - messages wait here, on disk too, until the TV says it has them
    (/api/tv/received); they go to every TV connection, again on each
    reconnect, and again if no answer comes; the TV drops ids it has seen.

Security, calm but real:
  - only private LAN addresses get an answer (10/8, 172.16/12, 192.168/16,
    127/8); a Host header that is not an address or this Pi's own name is
    refused too, so a web page can't reach in by DNS rebinding;
  - a phone pairs once with the 4-digit PIN shown on the TV (5 wrong tries,
    then a minute's lockout for everyone) and gets a token; every write
    needs that token in an Authorization header;
  - TV-only endpoints (the PIN, the event stream, the audio) answer
    127.0.0.1 only;
  - messages are plain text, at most 200 characters, 10 a minute per phone
    (voice notes count too);
  - photos are re-encoded on the phone (1920 px, JPEG 0.85), then checked
    here: JPEG structure, size, at most 4 MB, EXIF/GPS stripped, named by
    the server, kept only in the state dir, 300 at most;
  - voice notes: at most 2 MB, checked by their first bytes (m4a/mp4, webm,
    ogg, mp3, aac, wav), named by the server, the last 20 kept, none older
    than a day; they never leave the Pi;
  - the ElevenLabs key is typed on a paired phone, kept in
    elevenlabs.json (0600) and never sent to any client; only a message's
    text goes to ElevenLabs, and only when a key is set;
  - the TV page's address (which holds the screen id) never reaches this
    server: nginx drops the Referer and cookies, and nothing echoes them.

Environment (all optional):
  NN_PHONE_HOST        address to listen on              0.0.0.0
  NN_PHONE_PORT        port                              8090
  NN_PHONE_STATE       pin, tokens, photos, voice, tts   /var/lib/nn-phone
  NN_PHONE_APPS_INDEX  the catalog's installed apps      /var/www/nextnamaz/nn-local/apps/index.json
  NN_PHONE_LAN_IP      address to put in the QR code     found by itself, each time
  NN_PHONE_LOCAL_URL   the http://<name>.local:8090 link found by itself (avahi)
  NN_PHONE_HOSTNAMES   extra names phones may use        (comma separated)
  NN_PHONE_LOCKOUT_S   lockout after 5 wrong PINs        60
  NN_PHONE_TTS_BASE    ElevenLabs API                    https://api.elevenlabs.io
  NN_PHONE_TTS_CACHE_MB  spoken-message cache            50
  NN_PHONE_HTTPS_PORT  https for the microphone          8443 (0: off)

Why https too: phone browsers only let a page use the microphone on a
secure origin. The same pages are served on 8443 with a certificate this
Pi makes for itself (its own little CA, via the openssl tool). A phone
says "not private" once; tapping Advanced > Proceed is enough. Installing
/ca.crt on the phone makes the warning go away for good. Plain http on
8090 keeps working for everything except recording.
"""

import hashlib
import hmac
import http.client
import ipaddress
import json
import os
import queue
import re
import secrets
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, unquote, urlsplit

HOST = os.environ.get('NN_PHONE_HOST', '0.0.0.0')
PORT = int(os.environ.get('NN_PHONE_PORT', '8090'))
STATE_DIR = os.environ.get('NN_PHONE_STATE', '/var/lib/nn-phone')
APPS_INDEX = os.environ.get('NN_PHONE_APPS_INDEX', '/var/www/nextnamaz/nn-local/apps/index.json')
LAN_IP = os.environ.get('NN_PHONE_LAN_IP', '').strip()
LOCAL_URL = os.environ.get('NN_PHONE_LOCAL_URL', '').strip().rstrip('/')
LOCKOUT_S = float(os.environ.get('NN_PHONE_LOCKOUT_S', '60'))
FONT_DIR = os.environ.get('NN_PHONE_FONT_DIR', '/usr/share/fonts/opentype/urw-base35')
EXTRA_HOSTNAMES = {h.strip().lower() for h in os.environ.get('NN_PHONE_HOSTNAMES', '').split(',') if h.strip()}
TTS_BASE = os.environ.get('NN_PHONE_TTS_BASE', 'https://api.elevenlabs.io').rstrip('/')
TTS_CACHE_BYTES = int(float(os.environ.get('NN_PHONE_TTS_CACHE_MB', '50')) * 1024 * 1024)
HTTPS_PORT = int(os.environ.get('NN_PHONE_HTTPS_PORT', '8443'))

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(HERE, 'phone.html')
APPS_DIR = os.path.dirname(APPS_INDEX)
ICONS_JS = os.path.join(os.path.dirname(APPS_DIR), 'icons.js')
PHOTOS_DIR = os.path.join(STATE_DIR, 'photos')
THUMBS_DIR = os.path.join(PHOTOS_DIR, 'thumbs')
VOICE_DIR = os.path.join(STATE_DIR, 'voice')
TTS_DIR = os.path.join(STATE_DIR, 'tts')
PIN_FILE = os.path.join(STATE_DIR, 'pin')
TOKENS_FILE = os.path.join(STATE_DIR, 'tokens.json')
MAILBOX_FILE = os.path.join(STATE_DIR, 'mailbox.json')
SETTINGS_FILE = os.path.join(STATE_DIR, 'elevenlabs.json')
TLS_DIR = os.path.join(STATE_DIR, 'tls')
FONTS = {'book': 'URWGothic-Book.otf', 'demi': 'URWGothic-Demi.otf'}

PIN_TRIES = 5
MAX_MESSAGE = 200
MAX_FROM = 24
MAX_PHOTO = 4 * 1024 * 1024
MAX_THUMB = 256 * 1024
MAX_SIDE = 2048  # phones send 1920 at most
MAX_THUMB_SIDE = 512
MAX_PHOTOS = 300
MAX_VOICE = 2 * 1024 * 1024
VOICE_KEEP = 20
VOICE_KEEP_S = 24 * 3600
MAX_JSON = 4096
MAX_TOKENS = 50
MIN_FREE_BYTES = 200 * 1024 * 1024
HEARTBEAT_S = 15
RESEND_S = 20  # a message the TV hasn't confirmed goes again after this
ACK_WAIT_S = 6
TV_STATE_FRESH_S = 150
MESSAGES_PER_MINUTE = 10
WAITING_FOR_S = 15 * 60  # the TV skips older messages anyway
WAITING_MAX = 30
RECENT_KEYS = 600
RECENT_FOR_S = 24 * 3600
TRIES_PER_MINUTE = 6  # "Probaj" costs ElevenLabs credits

PRIVATE_NETS = tuple(
    ipaddress.ip_network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8')
)
PHOTO_NAME = re.compile(r'\d{8}-\d{6}-[0-9a-f]{6}\.jpg')
VOICE_NAME = re.compile(r'\d{8}-\d{6}-[0-9a-f]{6}\.(m4a|webm|ogg|mp3|aac|wav)')
TTS_NAME = re.compile(r'[0-9a-f]{32}\.mp3')
APP_ID = re.compile(r'[a-z0-9][a-z0-9-]{0,31}')
CLIENT_KEY = re.compile(r'[0-9a-f]{16,40}')
API_KEY = re.compile(r'[A-Za-z0-9_\-]{16,200}')
VOICE_ID = re.compile(r'[A-Za-z0-9]{6,64}')
MODEL_ID = re.compile(r'[a-z0-9_]{3,64}')

# Written the way the family says them (Bosnian, ijekavica).
PRESETS = {
    'dinner': 'Večera je gotova',
    'pray': 'Vrijeme je za namaz',
    'downstairs': 'Siđi dole',
    'goodnight': 'Laku noć',
    'tvoff': 'Ugasi televizor, molim te',
}
VOICE_TEXT = 'Glasovna poruka'
TRY_TEXT = 'Esselamu alejkum! Ovako će zvučati poruke na televizoru.'

# The catalog's sections and names as the TV shows them. Read from
# nn-local/games.js itself (so a rename there shows up here); this copy is
# only for when that can't be read. Only installed apps are shown.
SECTIONS = [
    ('quick', 'Brzo', [
        ('bubbles', 'Balončići'), ('popit', 'Pop it'), ('spinner', 'Spiner'), ('slime', 'Slajm'), ('sand', 'Pijesak'),
    ]),
    ('games', 'Igre', [
        ('carsija', 'Čaršijski kombi'), ('road', 'Planinski put'), ('karts', 'Turbo karting'),
        ('platform', 'Ježkovo putovanje'), ('micro', 'Zip Zap'), ('comet', 'Kometa'),
        ('lanterns', 'Noć fenjera'), ('bounce', 'Mozaik'), ('fishing', 'Mirno jezero'),
    ]),
    ('family', 'Porodica', [
        ('ludo', 'Ne ljuti se'), ('four', 'Četiri u nizu'), ('pairs', 'Memorija'),
        ('mathstars', 'Računske zvijezde'), ('bowling', 'Kuglanje'), ('hockey', 'Zračni hokej'),
        ('phone', 'Poveži telefon'),
    ]),
    ('islam', 'Islam', [
        ('quran', "Kur'an za djecu"), ('alif', 'Sufara'), ('tasbih', 'Tespih'), ('names', 'Allahova imena'),
        ('duas', 'Dove'), ('salah', 'Abdest i namaz'), ('hijri', 'Hidžretski kalendar'),
    ]),
    ('watch', 'Gledaj', [('islamkids', "Kur'an i priče"), ('haramain', 'Mekka i Medina'), ('videos', 'Bosna iz zraka')]),
    ('calm', 'Mir', [
        ('fireplace', 'Kamin'), ('aquarium', 'Akvarij'), ('garden', 'Bašta'),
        ('rain', 'Kišni prozor'), ('stars', 'Noćno nebo'), ('photos', 'Porodične slike'),
    ]),
    ('create', 'Stvaraj', [('draw', 'Crtanje'), ('coloring', 'Bojanka'), ('whiteboard', 'Tabla')]),
    ('secret', 'Tajna', [('kitten', 'Mačka'), ('snowglobe', 'Snježna kugla')]),
]
# Not on the remote: the pairing screen has its own button, and the secret
# section stays secret until someone finds it on the TV.
REMOTE_HIDDEN = {'phone', 'kitten', 'snowglobe'}

PING_GIF = bytes.fromhex('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b')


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


def own_name():
    return socket.gethostname().split('.')[0].lower()


def allowed_hostnames():
    name = own_name()
    names = {'localhost', name, f'{name}.local'} | EXTRA_HOSTNAMES
    if LOCAL_URL:
        names.add((urlsplit(LOCAL_URL).hostname or '').lower())
    return names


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
    """This Pi's address on the home network right now (it can change after
    the Wi-Fi comes back), for the QR code."""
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
    return f'{own_name()}.local'


_local = {'url': None, 'at': 0.0, 'busy': False}


def local_url():
    """http://<name>.local:<port> when avahi answers for this Pi's name.
    Looked up in the background (once a minute at most), never waited on."""
    if LOCAL_URL:
        return LOCAL_URL
    if time.monotonic() - _local['at'] > 60 and not _local['busy']:
        _local['busy'] = True
        threading.Thread(target=_look_up_local, daemon=True).start()
    return _local['url']


def secure_local():
    """https://<name>.local:8443, when there is https and the name answers."""
    url = local_url()
    if not url or not tls.ready():
        return None
    host = urlsplit(url).hostname
    return f'https://{host}:{HTTPS_PORT}' if host else None


def _look_up_local():
    name = f'{own_name()}.local'
    url = None
    try:
        for info in socket.getaddrinfo(name, PORT, socket.AF_INET, socket.SOCK_STREAM):
            if is_private(info[4][0]) and not is_loopback(info[4][0]):
                url = f'http://{name}:{PORT}'
                break
    except OSError:
        url = None
    _local.update(url=url, at=time.monotonic(), busy=False)


# --------------------------------------------------------------- files --

_page = {'key': None, 'body': b'', 'version': ''}
_page_lock = threading.Lock()


def page_file():
    """phone.html with its own version written in (a hash of the file), so an
    open page sees from /api/status that a newer one is installed."""
    st = os.stat(PAGE)
    key = (st.st_mtime_ns, st.st_size)
    with _page_lock:
        if _page['key'] != key:
            with open(PAGE, 'rb') as f:
                data = f.read()
            version = hashlib.sha256(data).hexdigest()[:12]
            _page.update(key=key, version=version, body=data.replace(b'__NN_PAGE_VERSION__', version.encode()))
        return _page


def page_version():
    try:
        return page_file()['version']
    except OSError:
        return ''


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


def read_json_file(path):
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        log(os.path.basename(path), 'unreadable; starting it afresh')
        return None
    return data if isinstance(data, dict) else None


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


GAMES_JS = os.path.join(os.path.dirname(APPS_DIR), 'games.js')
_SECTION_START = re.compile(r"\bid:\s*'([a-z0-9-]{1,32})',\s*title:\s*'([^'\\\n]{1,40})'")
_APP_ENTRY = re.compile(r"""\{\s*id:\s*'([a-z0-9-]{1,32})',\s*name:\s*(?:'([^'\\\n]{1,40})'|"([^"\\\n]{1,40})")""")
_sections = {'mtime': None, 'data': SECTIONS}


def read_sections():
    """The catalog's sections from games.js (names in the TV's words), or
    the copy above when games.js can't be read or doesn't look as expected."""
    try:
        mtime = os.stat(GAMES_JS).st_mtime
    except OSError:
        return SECTIONS
    if _sections['mtime'] != mtime:
        data = SECTIONS
        try:
            with open(GAMES_JS, encoding='utf-8') as f:
                text = f.read(400_000)
            starts = list(_SECTION_START.finditer(text))
            found = []
            for i, m in enumerate(starts):
                end = starts[i + 1].start() if i + 1 < len(starts) else min(len(text), m.end() + 4000)
                apps = [(a, (n1 or n2).strip()) for a, n1, n2 in _APP_ENTRY.findall(text[m.end():end])]
                if apps:
                    found.append((m.group(1), m.group(2), apps))
            if len(found) >= 3:
                data = found
        except (OSError, ValueError):
            pass
        _sections.update(mtime=mtime, data=data)
    return _sections['data']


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


# The TV's own Postavke (localStorage 'nn-settings' on the TV, read by
# games.js), as a phone may change them: only these keys, only these values.
TV_SETTINGS = {
    'tapReminder': bool,
    'autoReminder': bool,
    'autoEvery': (30, 60, 120),
    'reminderSound': bool,
    'volume': ('tiho', 'srednje', 'glasno'),
    'menuSounds': bool,
    'effects': bool,
    'adhan': bool,
    'adhanFajr': bool,
    'adhanLength': ('kratko', 'cijeli'),
    'surprises': bool,
    'gameLimit': (0, 10, 20, 30, 60),
}
# What the TV's catalog can do (it says so in its state reports).
TV_CAN = ('tesbihat', 'tesbihatStop', 'reminder', 'adhan', 'ezanDova', 'quran', 'quranStop')
PRAYERS = ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')


def setting_ok(key, value):
    rule = TV_SETTINGS.get(key)
    if rule is bool:
        return isinstance(value, bool)
    if rule is None or isinstance(value, bool):  # True is an int in Python
        return False
    return isinstance(value, (int, str)) and value in rule


def clean_tv_settings(value):
    """The known settings in what the TV reported; anything else is left out."""
    if not isinstance(value, dict):
        return None
    return {k: v for k, v in value.items() if setting_ok(k, v)}


def client_key(value):
    """A phone's idempotency key (hex), or None."""
    return value if isinstance(value, str) and CLIENT_KEY.fullmatch(value) else None


# JPEG markers that start a frame (SOF0-15, less DHT, JPG and DAC).
SOF_MARKERS = {m for m in range(0xc0, 0xd0)} - {0xc4, 0xc8, 0xcc}
# Kept: JFIF (APP0), colour profile (APP2), Adobe (APP14) and the image
# itself. Dropped: EXIF and XMP (APP1, where phones put the GPS position),
# the other APPn blocks and comments.
KEEP_APP = {0xe0, 0xe2, 0xee}


def clean_jpeg(data, max_side):
    """
    A phone's photo, checked and stripped of metadata: the frame header must
    be there and sane, the scan must end in EOI, and nothing rides along
    after it. Returns (bytes, width, height), or None for anything else.
    """
    if not data.startswith(b'\xff\xd8'):
        return None
    out = [b'\xff\xd8']
    size = None
    i, n = 2, len(data)
    while i < n:
        if data[i] != 0xff:
            return None
        while i < n and data[i] == 0xff:
            i += 1
        if i + 3 > n:
            return None
        marker = data[i]
        i += 1
        if marker == 0x01 or 0xd0 <= marker <= 0xd9:
            return None  # no lone markers before the image data
        length = int.from_bytes(data[i:i + 2], 'big')
        if length < 2 or i + length > n:
            return None
        segment = data[i + 2:i + length]
        if marker in SOF_MARKERS:
            if len(segment) < 6 or size is not None:
                return None
            height = int.from_bytes(segment[1:3], 'big')
            width = int.from_bytes(segment[3:5], 'big')
            if not (1 <= width <= max_side and 1 <= height <= max_side) or segment[5] not in (1, 3):
                return None
            size = (width, height)
        if marker == 0xda:
            if size is None:
                return None
            scan = data[i - 2:]
            end = scan.rfind(b'\xff\xd9')
            if end < length + 2:
                return None
            out.append(b'\xff\xda' + scan[2:end + 2])
            return b''.join(out), size[0], size[1]
        if not (0xe0 <= marker <= 0xef or marker == 0xfe) or marker in KEEP_APP:
            out.append(bytes((0xff, marker)) + data[i:i + length])
        i += length
    return None


AUDIO_TYPES = {
    'm4a': 'audio/mp4',
    'webm': 'audio/webm',
    'ogg': 'audio/ogg',
    'mp3': 'audio/mpeg',
    'aac': 'audio/aac',
    'wav': 'audio/wav',
}


def audio_kind(data):
    """What a voice note is, by its first bytes (never by what it claims)."""
    if len(data) < 64:
        return None
    if data[4:8] == b'ftyp':
        return 'm4a'  # iPhone voice memos, Android recorders
    if data[:4] == b'\x1a\x45\xdf\xa3':
        return 'webm'
    if data[:4] == b'OggS':
        return 'ogg'
    if data[:4] == b'RIFF' and data[8:12] == b'WAVE':
        return 'wav'
    if data[:3] == b'ID3':
        return 'mp3'
    if data[0] == 0xff and (data[1] & 0xf6) == 0xf0:
        return 'aac'  # ADTS
    if data[0] == 0xff and (data[1] & 0xe0) == 0xe0 and (data[1] & 0x06) != 0:
        return 'mp3'  # an MPEG audio frame
    return None


def is_mp3(data):
    return data[:3] == b'ID3' or (len(data) > 2 and data[0] == 0xff and (data[1] & 0xe0) == 0xe0)


# --------------------------------------------------------------- state --

class Tokens:
    """Paired phones. Only a hash of each token is kept on disk."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.items = []
        data = read_json_file(path) or {}
        self.items = [
            t for t in data.get('tokens', [])
            if isinstance(t, dict) and isinstance(t.get('h'), str) and len(t['h']) == 64
        ]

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


class VoiceNotes:
    """Voice notes from the phones: the last 20, none older than a day."""

    def __init__(self):
        self.lock = threading.Lock()

    @staticmethod
    def path(name):
        return os.path.join(VOICE_DIR, name)

    def add(self, data, kind):
        with self.lock:
            while True:
                name = f"{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(3)}.{kind}"
                if not os.path.exists(self.path(name)):
                    break
            write_atomic(self.path(name), data, 0o640)
            self._prune()
        return name

    def prune(self):
        with self.lock:
            self._prune()

    def _prune(self):
        try:
            entries = [e for e in os.scandir(VOICE_DIR) if VOICE_NAME.fullmatch(e.name) and e.is_file()]
        except OSError:
            return
        items = []
        for e in entries:
            try:
                items.append((e.stat().st_mtime, e.name))
            except OSError:
                pass
        items.sort(reverse=True)
        cutoff = time.time() - VOICE_KEEP_S
        for i, (mtime, name) in enumerate(items):
            if i >= VOICE_KEEP or mtime < cutoff:
                try:
                    os.unlink(self.path(name))
                except OSError:
                    pass


class Mailbox:
    """
    Messages for the TV, kept (on disk as well) until the TV says it has
    them, and the phones' idempotency keys, so nothing shows twice.
    """

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.waiting = {}  # id -> message
        self.recent = {}  # 'kind:key' -> [expires, result]
        data = read_json_file(path) or {}
        for m in data.get('waiting', []):
            if isinstance(m, dict) and isinstance(m.get('id'), str) and isinstance(m.get('at'), int):
                self.waiting[m['id']] = m
        for item in data.get('recent', []):
            if isinstance(item, list) and len(item) == 3 and isinstance(item[0], str):
                self.recent[item[0]] = [float(item[1]), item[2]]
        self._tidy()

    def _tidy(self):
        cutoff = now_ms() - WAITING_FOR_S * 1000
        for mid in [k for k, m in self.waiting.items() if m['at'] < cutoff]:
            del self.waiting[mid]
        while len(self.waiting) > WAITING_MAX:
            del self.waiting[min(self.waiting, key=lambda k: self.waiting[k]['at'])]
        now = time.time()
        for k in [k for k, v in self.recent.items() if v[0] < now]:
            del self.recent[k]
        if len(self.recent) > RECENT_KEYS:
            for k in sorted(self.recent, key=lambda k: self.recent[k][0])[:len(self.recent) - RECENT_KEYS]:
                del self.recent[k]

    def _save(self):
        data = {
            'waiting': list(self.waiting.values()),
            'recent': [[k, v[0], v[1]] for k, v in self.recent.items()],
        }
        try:
            write_atomic(self.path, json.dumps(data, ensure_ascii=False).encode())
        except OSError as e:
            log('could not save the mailbox:', e)

    def seen(self, key):
        """What a key already led to, or None for a new one."""
        if not key:
            return None
        with self.lock:
            item = self.recent.get(key)
            return item[1] if item and item[0] >= time.time() else None

    def remember(self, key, result):
        if not key:
            return
        with self.lock:
            self.recent[key] = [time.time() + RECENT_FOR_S, result]
            self._tidy()
            self._save()

    def accept(self, key, msg):
        """Keeps a message for the TV. False when this key already came in."""
        with self.lock:
            if key:
                item = self.recent.get(key)
                if item and item[0] >= time.time():
                    return False
                self.recent[key] = [time.time() + RECENT_FOR_S, {'id': msg['id']}]
            self.waiting[msg['id']] = msg
            self._tidy()
            self._save()
        return True

    def received(self, ids):
        with self.lock:
            gone = [mid for mid in ids if self.waiting.pop(mid, None) is not None]
            if gone:
                self._save()
        return len(gone)

    def pending(self):
        with self.lock:
            self._tidy()
            return sorted((dict(m) for m in self.waiting.values()), key=lambda m: m['at'])

    def set_audio(self, mid, audio):
        with self.lock:
            m = self.waiting.get(mid)
            if m is None:
                return
            m.pop('speak', None)
            if audio:
                m['audio'] = audio
            self._save()


class Hub:
    """The TV pages listening on /api/events, and their answers."""

    def __init__(self):
        self.lock = threading.Lock()
        self.listeners = []
        self.waiting = {}
        self.tv = {'allowed': None, 'open': None, 'at': 0.0}
        self.tv_settings = None  # the TV's Postavke as it last reported them
        self.tv_games = None  # today's game time on the TV: (date, seconds, limit)
        self.suras = None  # the Qur'an's suras with the TV's Bosnian names
        self.tv_can = None

    def listen(self):
        q = queue.Queue(maxsize=256)
        with self.lock:
            self.listeners.append(q)
        return q

    def leave(self, q):
        with self.lock:
            if q in self.listeners:
                self.listeners.remove(q)

    def online(self):
        with self.lock:
            return bool(self.listeners)

    def publish(self, event, data):
        with self.lock:
            targets = list(self.listeners)
        for q in targets:
            try:
                q.put_nowait((event, data))
            except queue.Full:
                pass  # a stuck listener; messages still wait in the mailbox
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

    def set_tv_settings(self, settings, can=None):
        with self.lock:
            if settings is not None:
                self.tv_settings = settings
            if can is not None:
                self.tv_can = can

    def set_tv_games(self, games):
        if not isinstance(games, dict):
            return
        used, limit = games.get('usedS'), games.get('limit')
        if isinstance(used, bool) or not isinstance(used, int) or not 0 <= used <= 86400:
            return
        if not setting_ok('gameLimit', limit):
            return
        with self.lock:
            self.tv_games = (time.strftime('%Y-%m-%d'), used, limit)

    def games_summary(self):
        with self.lock:
            if self.tv_games is None:
                return None
            day, used, limit = self.tv_games
        # A report from yesterday means nothing has been played today yet.
        return {'usedS': used if day == time.strftime('%Y-%m-%d') else 0, 'limit': limit}

    def tv_summary(self):
        games = self.games_summary()
        with self.lock:
            online = bool(self.listeners)
            fresh = time.time() - self.tv['at'] < TV_STATE_FRESH_S
            return {
                'online': online,
                'allowed': self.tv['allowed'] if online and fresh else None,
                'open': self.tv['open'] if online and fresh else None,
                # Known even while the TV is away (its last word), so the
                # phone can show them; changing them needs the TV, though.
                'settings': dict(self.tv_settings) if self.tv_settings is not None else None,
                'can': dict(self.tv_can) if self.tv_can is not None else None,
                'games': games,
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


# ---------------------------------------------------------------- https --

class Tls:
    """A certificate for this Pi's current address, signed by a small CA of
    its own, so phones can open the page over https (and so record). Made
    with the openssl tool; nothing here leaves TLS_DIR except ca.crt."""

    DAYS = 397

    def __init__(self):
        self.lock = threading.Lock()
        self.info = read_json_file(self.path('tls.json')) or {}
        self.ctx = None
        self.busy = False

    @staticmethod
    def path(name):
        return os.path.join(TLS_DIR, name)

    @staticmethod
    def wanted():
        ips = sorted({lan_ip(), '127.0.0.1'} - {''})
        names = sorted({f'{own_name()}.local', 'localhost'} | {n for n in EXTRA_HOSTNAMES if re.fullmatch(r'[a-z0-9.-]{1,63}', n)})
        return ips, names

    def ready(self):
        return self.ctx is not None

    def url(self):
        return f'https://{lan_ip()}:{HTTPS_PORT}' if self.ready() else None

    def _openssl(self, *args):
        subprocess.run(['openssl', *args], check=True, cwd=TLS_DIR, timeout=60,
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    def ensure(self):
        """Makes the certificate, or a new one for a new address or before it
        runs out. True when there is a new one."""
        ips, names = self.wanted()
        with self.lock:
            info = self.info
            if (info.get('ips') == ips and info.get('names') == names
                    and info.get('until', 0) - time.time() > 30 * 86400
                    and all(os.path.isfile(self.path(n)) for n in ('ca.crt', 'tls.crt', 'tls.key'))):
                return False
            os.makedirs(TLS_DIR, mode=0o700, exist_ok=True)
            ec = ('-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes')
            if not (os.path.isfile(self.path('ca.key')) and os.path.isfile(self.path('ca.crt'))):
                self._openssl('req', '-x509', *ec, '-keyout', 'ca.key', '-out', 'ca.crt', '-days', '3650',
                              '-subj', '/O=NextNamaz/CN=NextNamaz TV (kod kuce)',
                              '-addext', 'basicConstraints=critical,CA:TRUE',
                              '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
                os.chmod(self.path('ca.key'), 0o600)
            san = ','.join([f'IP:{ip}' for ip in ips] + [f'DNS:{n}' for n in names])
            with open(self.path('tls.ext'), 'w', encoding='ascii') as f:
                f.write(f'subjectAltName={san}\nbasicConstraints=CA:FALSE\n'
                        'keyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
            self._openssl('req', *ec, '-keyout', 'tls.key.new', '-out', 'tls.csr', '-subj', '/CN=nn-phone')
            self._openssl('x509', '-req', '-in', 'tls.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key',
                          '-set_serial', str(secrets.randbits(62)), '-days', str(self.DAYS),
                          '-extfile', 'tls.ext', '-out', 'tls.crt.new')
            os.chmod(self.path('tls.key.new'), 0o600)
            os.replace(self.path('tls.key.new'), self.path('tls.key'))
            os.replace(self.path('tls.crt.new'), self.path('tls.crt'))
            for leftover in ('tls.csr', 'tls.ext'):
                try:
                    os.remove(self.path(leftover))
                except OSError:
                    pass
            self.info = {'ips': ips, 'names': names, 'until': time.time() + self.DAYS * 86400}
            write_atomic(self.path('tls.json'), json.dumps(self.info).encode())
            if self.ctx is not None:
                self.ctx.load_cert_chain(self.path('tls.crt'), self.path('tls.key'))  # new connections get it
            log('https certificate made for', ', '.join(ips + names))
            return True

    def context(self):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(self.path('tls.crt'), self.path('tls.key'))
        self.ctx = ctx
        return ctx

    def check_soon(self):
        """The address may have changed (the Wi-Fi came back with a new one)."""
        if not self.ready() or self.busy or lan_ip() in self.info.get('ips', []):
            return
        self.busy = True

        def run():
            try:
                self.ensure()
            except (OSError, subprocess.SubprocessError, ssl.SSLError) as e:
                log('https certificate not renewed:', type(e).__name__)
            finally:
                self.busy = False
        threading.Thread(target=run, daemon=True).start()


# -------------------------------------------------------------- speech --

class SpeechError(Exception):
    def __init__(self, kind, code=''):
        super().__init__(kind)
        self.kind = kind
        self.code = code


# How long to leave ElevenLabs alone after a failure, by kind.
SPEECH_PAUSE_S = {'offline': 45, 'down': 60, 'busy': 20, 'quota': 15 * 60}
PREFERRED_MODELS = ('eleven_v3', 'eleven_v4', 'eleven_v4_turbo', 'eleven_v3_conversational')
FALLBACK_MODEL = 'eleven_v3'
DEFAULT_VOICE = 'JBFqnCBsd6RMkjVDRZzb'  # a premade multilingual voice every account has


def speech_kind(status, code):
    code = (code or '').lower()
    if status == 401:
        return 'quota' if 'quota' in code else 'bad-key'
    if status == 402:
        return 'quota'
    if status == 403:
        return 'no-access'
    if status == 404:
        return 'voice' if 'voice' in code else 'error'
    if status in (400, 422):
        return 'unsupported' if 'model' in code else 'error'
    if status == 429:
        return 'quota' if 'daily' in code or 'quota' in code else 'busy'
    if status >= 500:
        return 'down'
    return 'error'


class Speech:
    """
    Messages read aloud in Bosnian by ElevenLabs. The key is typed on a paired
    phone and never leaves this server again. Every clip is cached (by text,
    voice and model), so a preset is fetched once and then always comes from
    here. When there's no key, or ElevenLabs is offline or out of credits,
    the TV just shows the text: nothing ever waits on it for long.
    """

    def __init__(self):
        self.lock = threading.Lock()
        self.settings = {}
        data = read_json_file(SETTINGS_FILE) or {}
        for k in ('key', 'voice_id', 'voice_name', 'model_id', 'auto_model'):
            if isinstance(data.get(k), str):
                self.settings[k] = data[k]
        self.settings['speak'] = data.get('speak') is not False
        if 'models' in data and isinstance(data['models'], list):
            self.settings['models'] = [m for m in data['models'] if isinstance(m, dict)][:20]
        self.status = {'state': 'ready' if self.settings.get('key') else 'none', 'at': 0}
        self.paused_until = 0.0
        self.voices_cache = (0.0, None)
        self.jobs = queue.Queue(maxsize=32)
        threading.Thread(target=self.work, name='speech', daemon=True).start()

    # ------------------------------------------------------- settings --

    def _save(self):
        keep = {k: v for k, v in self.settings.items() if v not in (None, '')}
        write_atomic(SETTINGS_FILE, json.dumps(keep, ensure_ascii=False).encode(), 0o600)

    def public(self):
        """What a phone may see: never the key itself."""
        with self.lock:
            s = self.settings
            return {
                'key': bool(s.get('key')),
                'speak': s.get('speak', True),
                'voice_id': s.get('voice_id') or DEFAULT_VOICE,
                'voice_name': s.get('voice_name') or '',
                'model_id': s.get('model_id') or '',
                'model': s.get('model_id') or s.get('auto_model') or FALLBACK_MODEL,
                'models': s.get('models') or [],
                'status': dict(self.status),
            }

    def update(self, body):
        """Changes from the Postavke panel. Returns what changed."""
        changed = set()
        with self.lock:
            if 'key' in body:
                key = body['key']
                if not isinstance(key, str):
                    raise ValueError('key')
                key = key.strip()
                if key and not API_KEY.fullmatch(key):
                    raise ValueError('key')
                if key != self.settings.get('key', ''):
                    self.settings['key'] = key
                    self.settings.pop('auto_model', None)
                    self.settings.pop('models', None)
                    self.voices_cache = (0.0, None)
                    self.paused_until = 0.0
                    self.status = {'state': 'ready' if key else 'none', 'at': now_ms()}
                    changed.add('key')
            if 'voice_id' in body:
                vid = body['voice_id']
                if not isinstance(vid, str) or not VOICE_ID.fullmatch(vid):
                    raise ValueError('voice')
                if vid != self.settings.get('voice_id'):
                    self.settings['voice_id'] = vid
                    self.settings['voice_name'] = clean_text(body.get('voice_name'), False)[:60]
                    changed.add('voice')
            if 'model_id' in body:
                mid = body['model_id']
                if mid in (None, '', 'auto'):
                    mid = ''
                elif not isinstance(mid, str) or not MODEL_ID.fullmatch(mid):
                    raise ValueError('model')
                if mid != self.settings.get('model_id', ''):
                    self.settings['model_id'] = mid
                    changed.add('model')
            if 'speak' in body:
                if not isinstance(body['speak'], bool):
                    raise ValueError('speak')
                if body['speak'] != self.settings.get('speak', True):
                    self.settings['speak'] = body['speak']
                    changed.add('speak')
            if changed:
                self._save()
        if changed & {'key', 'voice', 'model', 'speak'} and self.enabled():
            threading.Thread(target=self.warm, args=('key' in changed,), daemon=True).start()
        return changed

    def enabled(self):
        with self.lock:
            return bool(self.settings.get('key')) and self.settings.get('speak', True)

    def _voice_model(self):
        with self.lock:
            s = self.settings
            return (s.get('voice_id') or DEFAULT_VOICE,
                    s.get('model_id') or s.get('auto_model') or FALLBACK_MODEL)

    # ---------------------------------------------------------- cache --

    @staticmethod
    def clip_name(text, voice, model):
        h = hashlib.sha256(f'{model}\n{voice}\nbs\n{text}'.encode()).hexdigest()
        return f'{h[:32]}.mp3'

    @staticmethod
    def clip_path(name):
        return os.path.join(TTS_DIR, name)

    def cached(self, text, voice=None, model=None):
        if voice is None or model is None:
            voice, model = self._voice_model()
        name = self.clip_name(text, voice, model)
        path = self.clip_path(name)
        if os.path.isfile(path):
            try:
                os.utime(path)  # recently used: the last to go
            except OSError:
                pass
            return name
        return None

    def store(self, name, data):
        write_atomic(self.clip_path(name), data, 0o640)
        self.prune()

    def prune(self, limit=None):
        limit = TTS_CACHE_BYTES if limit is None else limit
        try:
            files = []
            for e in os.scandir(TTS_DIR):
                if TTS_NAME.fullmatch(e.name) and e.is_file():
                    st = e.stat()
                    files.append((st.st_mtime, st.st_size, e.name))
        except OSError:
            return
        total = sum(f[1] for f in files)
        if total <= limit:
            return
        for _, size, name in sorted(files):
            try:
                os.unlink(self.clip_path(name))
            except OSError:
                continue
            total -= size
            if total <= limit * 0.9:
                break

    # ----------------------------------------------------- ElevenLabs --

    def call(self, method, path, body=None, timeout=12.0, limit=4 * 1024 * 1024, key=None):
        if key is None:
            with self.lock:
                key = self.settings.get('key', '')
        if not key:
            raise SpeechError('none')
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(TTS_BASE + path, data=data, method=method)
        req.add_header('xi-api-key', key)
        req.add_header('Accept', '*/*')
        req.add_header('User-Agent', 'nn-phone/2')
        if data is not None:
            req.add_header('Content-Type', 'application/json')
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                out = res.read(limit + 1)
                if len(out) > limit:
                    raise SpeechError('error', 'too-big')
                return out
        except urllib.error.HTTPError as e:
            code = ''
            try:
                detail = json.loads(e.read(8192) or b'{}').get('detail')
                if isinstance(detail, dict):
                    code = str(detail.get('code') or detail.get('status') or '')
            except (ValueError, AttributeError, OSError, http.client.HTTPException):
                code = ''
            raise SpeechError(speech_kind(e.code, code), code[:60])
        except SpeechError:
            raise
        except (urllib.error.URLError, OSError, http.client.HTTPException, ValueError):
            raise SpeechError('offline')

    def note(self, kind):
        """Remembers how the last call went (for the Postavke panel)."""
        with self.lock:
            before = (self.status or {}).get('state')
            self.status = {'state': kind, 'at': now_ms()}
            if kind == 'bad-key':
                self.paused_until = float('inf')  # until the key changes
            elif kind in SPEECH_PAUSE_S:
                self.paused_until = time.monotonic() + SPEECH_PAUSE_S[kind]
            elif kind == 'ok':
                self.paused_until = 0.0
        if kind != before:
            log('ElevenLabs:', kind)  # never the text or the key

    def paused(self):
        with self.lock:
            return time.monotonic() < self.paused_until

    def refresh_models(self):
        """The models this account has that speak Bosnian, best first."""
        try:
            data = json.loads(self.call('GET', '/v1/models', timeout=10).decode('utf-8'))
        except (SpeechError, ValueError, UnicodeDecodeError) as e:
            if isinstance(e, SpeechError) and e.kind != 'none':
                self.note(e.kind)
            return
        if not isinstance(data, list):
            return
        found = []
        for m in data:
            if not isinstance(m, dict) or not m.get('can_do_text_to_speech'):
                continue
            mid = m.get('model_id')
            if not isinstance(mid, str) or not MODEL_ID.fullmatch(mid) or m.get('requires_alpha_access'):
                continue
            langs = m.get('languages') if isinstance(m.get('languages'), list) else []
            bosnian = any(
                isinstance(lang, dict) and (
                    str(lang.get('language_id', '')).lower() in ('bs', 'bos')
                    or str(lang.get('name', '')).lower().startswith('bosnian'))
                for lang in langs
            )
            if bosnian:
                name = m.get('name') if isinstance(m.get('name'), str) else mid
                found.append({'id': mid, 'name': name[:60]})
        found.sort(key=lambda m: (PREFERRED_MODELS.index(m['id']) if m['id'] in PREFERRED_MODELS else 99, m['id']))
        with self.lock:
            self.settings['models'] = found[:12]
            if found:
                self.settings['auto_model'] = found[0]['id']
            self._save()

    def synthesize(self, text, voice, model):
        body = {'text': text, 'model_id': model}
        if not model.startswith(('eleven_multilingual', 'eleven_monolingual', 'eleven_english')):
            body['language_code'] = 'bs'
        data = self.call('POST', f'/v1/text-to-speech/{quote(voice, safe="")}?output_format=mp3_44100_128', body, timeout=20)
        if not is_mp3(data):
            raise SpeechError('error', 'not-mp3')
        return data

    def ensure(self, text, voice=None, model=None):
        """The cached clip's name, fetching it first if need be."""
        chosen = voice is None and model is None
        if voice is None or model is None:
            voice, model = self._voice_model()
        name = self.cached(text, voice, model)
        if name:
            return name
        if self.paused():
            raise SpeechError(self.status.get('state', 'busy'))
        try:
            data = self.synthesize(text, voice, model)
        except SpeechError as e:
            # This account can't use that model: find one it can, once.
            if e.kind in ('unsupported', 'no-access') and chosen:
                self.refresh_models()
                v2, m2 = self._voice_model()
                if m2 != model:
                    return self.ensure(text, v2, m2)
            self.note(e.kind)
            raise
        name = self.clip_name(text, voice, model)
        self.store(name, data)
        self.note('ok')
        return name

    # -------------------------------------------------------- the job --

    def prepare(self, msg):
        """Marks a message to be spoken: the clip at once if it is cached,
        otherwise the TV is told one is on its way. True when it needs
        fetching (start() it once the message is out, so the TV always
        hears of the message before its audio)."""
        if not self.enabled():
            return False
        name = self.cached(msg['text'])
        if name:
            msg['audio'] = f'/nn-phone/tts/{name}'
            return False
        if self.paused() or self.jobs.full():
            return False
        msg['speak'] = True
        return True

    def start(self, msg):
        try:
            self.jobs.put_nowait((msg['id'], msg['text']))
        except queue.Full:
            mailbox.set_audio(msg['id'], None)
            hub.publish('audio', {'id': msg['id'], 'audio': None})

    def warm(self, models_too=False):
        if models_too:
            self.refresh_models()
        for text in PRESETS.values():
            try:
                self.jobs.put_nowait((None, text))
            except queue.Full:
                break

    def work(self):
        while True:
            mid, text = self.jobs.get()
            name = None
            try:
                if self.enabled():
                    name = self.ensure(text)
            except SpeechError:
                name = None
            except Exception as e:  # never stop speaking for good
                log('speech error:', type(e).__name__)
                name = None
            if mid:
                audio = f'/nn-phone/tts/{name}' if name else None
                mailbox.set_audio(mid, audio)
                hub.publish('audio', {'id': mid, 'audio': audio})

    def voices(self):
        """This account's voices for the panel, Bosnian-speaking ones first."""
        with self.lock:
            at, cached = self.voices_cache
        if cached is not None and time.monotonic() - at < 600:
            return cached
        try:
            raw = self.call('GET', '/v2/voices?page_size=100&include_total_count=false', timeout=10)
        except SpeechError as e:
            if e.kind != 'error':
                raise
            raw = self.call('GET', '/v1/voices', timeout=10)
        try:
            data = json.loads(raw.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            raise SpeechError('error', 'bad-voices')
        items = []
        for v in (data.get('voices') if isinstance(data, dict) else None) or []:
            if not isinstance(v, dict):
                continue
            vid = v.get('voice_id')
            if not isinstance(vid, str) or not VOICE_ID.fullmatch(vid):
                continue
            labels = v.get('labels') if isinstance(v.get('labels'), dict) else {}
            langs = v.get('verified_languages') if isinstance(v.get('verified_languages'), list) else []
            bosnian = any(isinstance(lang, dict) and str(lang.get('language', '')).lower() in ('bs', 'bos') for lang in langs)
            items.append({
                'id': vid,
                'name': clean_text(v.get('name'), False)[:60] or vid,
                'category': clean_text(v.get('category'), False)[:20],
                'gender': clean_text(labels.get('gender'), False)[:20],
                'accent': clean_text(labels.get('accent'), False)[:30],
                'bs': bosnian,
            })
        items.sort(key=lambda v: (not v['bs'], v['category'] != 'premade', v['name'].lower()))
        items = items[:200]
        with self.lock:
            self.voices_cache = (time.monotonic(), items)
        self.note('ok')
        return items


# Set up in main().
PIN = ''
tokens = None
mailbox = None
speech = None
guard = PinGuard()
photos = Photos()
voice_notes = VoiceNotes()
hub = Hub()
tls = Tls()
message_limit = RateLimit(MESSAGES_PER_MINUTE)
try_limit = RateLimit(TRIES_PER_MINUTE)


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
    ('GET', r'/ping\.gif', 'any', 'ping'),
    ('GET', r'/ca\.crt', 'any', 'ca_cert'),
    ('POST', r'/api/pair', 'any', 'pair'),
    ('GET', r'/api/info', 'tv', 'info'),
    ('GET', r'/api/events', 'tv', 'events'),
    ('POST', r'/api/tv/state', 'tv', 'tv_state'),
    ('POST', r'/api/tv/ack', 'tv', 'tv_ack'),
    ('POST', r'/api/tv/received', 'tv', 'tv_received'),
    ('POST', r'/api/tv/suras', 'tv', 'tv_suras'),
    ('GET', r'/tts/([^/]+)', 'tv', 'tts_file'),
    ('GET', r'/voice/([^/]+)', 'tv', 'voice_file'),
    ('GET', r'/api/status', 'read', 'status'),
    ('GET', r'/api/apps', 'read', 'apps'),
    ('GET', r'/api/photos', 'read', 'photo_list'),
    ('GET', r'/photos/([^/]+)', 'read', 'photo_file'),
    ('POST', r'/api/message', 'phone', 'message'),
    ('POST', r'/api/voice', 'phone', 'voice_add'),
    ('POST', r'/api/photo', 'phone', 'photo_add'),
    ('POST', r'/api/photos/show', 'phone', 'photo_show'),
    ('POST', r'/api/photos/([^/]+)/thumb', 'phone', 'photo_thumb'),
    ('DELETE', r'/api/photos/([^/]+)', 'phone', 'photo_delete'),
    ('POST', r'/api/open', 'phone', 'open_app'),
    ('POST', r'/api/close', 'phone', 'close_app'),
    ('POST', r'/api/tesbihat', 'phone', 'tesbihat'),
    ('POST', r'/api/tesbihat/stop', 'phone', 'tesbihat_stop'),
    ('POST', r'/api/reminder', 'phone', 'reminder'),
    ('POST', r'/api/adhan', 'phone', 'adhan'),
    ('POST', r'/api/ezan-dova', 'phone', 'ezan_dova'),
    ('POST', r'/api/quran', 'phone', 'quran'),
    ('POST', r'/api/quran/stop', 'phone', 'quran_stop'),
    ('GET', r'/api/quran/suras', 'read', 'quran_suras'),
    ('POST', r'/api/tv-settings', 'phone', 'tv_settings_set'),
    ('GET', r'/api/settings', 'phone', 'settings_get'),
    ('POST', r'/api/settings', 'phone', 'settings_set'),
    ('GET', r'/api/settings/voices', 'phone', 'settings_voices'),
    ('POST', r'/api/settings/try', 'phone', 'settings_try'),
]
ROUTES = [(m, re.compile(p), who, h) for m, p, who, h in ROUTES]

PAGE_CSP = (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src 'self' blob: data: http://*.local:* https://*.local:*; media-src 'self' blob: data:; font-src 'self'; "
    "connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


class Handler(BaseHTTPRequestHandler):
    server_version = 'nn-phone'
    sys_version = ''
    protocol_version = 'HTTP/1.0'
    timeout = 30

    def setup(self):
        # On the https port: TLS, or a plain http request typed by hand (sent
        # on to https). Sorted out here, in this request's own thread.
        self.plain_on_tls = False
        self.tls_sock = None
        ctx = getattr(self.server, 'ctx', None)
        if ctx is not None:
            self.request.settimeout(10)
            first = self.request.recv(1, socket.MSG_PEEK)
            if first == b'\x16':
                self.tls_sock = self.request = ctx.wrap_socket(self.request, server_side=True)
            else:
                self.plain_on_tls = True
        super().setup()

    def finish(self):
        try:
            super().finish()
        finally:
            if self.tls_sock is not None:
                try:
                    self.tls_sock.close()
                except OSError:
                    pass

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
            if self.plain_on_tls:
                self.to_https(method)
                return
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

    def to_https(self, method):
        host = (self.headers.get('Host') or '').strip() or f'{lan_ip()}:{HTTPS_PORT}'
        path = self.path if self.path.startswith('/') else '/'
        if method not in ('GET', 'HEAD') or not re.fullmatch(r'[A-Za-z0-9.:\[\]-]{1,100}', host):
            raise Refuse(400, 'use-https')
        self.close_connection = True
        self.send_response(301)
        self.send_header('Location', f'https://{host}{path}')
        self.send_header('Content-Length', '0')
        self.common_headers()
        self.end_headers()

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
        self.send_bytes(status, body, 'application/json; charset=utf-8')

    def send_bytes(self, status, body, ctype, cache='no-store'):
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.common_headers(cache)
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

    def read_json(self, allow_empty=False, limit=MAX_JSON):
        ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        data = self.read_body(limit)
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

    def read_jpeg(self, limit, max_side):
        ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        if ctype != 'image/jpeg':
            raise Refuse(415, 'jpeg-only')
        cleaned = clean_jpeg(self.read_body(limit), max_side)
        if cleaned is None:
            raise Refuse(415, 'not-a-photo')
        return cleaned[0]

    def header_key(self, kind):
        key = client_key((self.headers.get('X-NN-Key') or '').strip())
        return f'{kind}:{key}' if key else None

    @staticmethod
    def photo_name(name):
        if not PHOTO_NAME.fullmatch(name or ''):
            raise Refuse(400, 'bad-name')
        return name

    # ------------------------------------------------------- the page --

    def page(self):
        try:
            body = page_file()['body']
        except OSError:
            raise Refuse(404, 'not-found')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        # Always the newest page: an open one reloads itself when this changes.
        self.common_headers('no-cache, no-store, must-revalidate')
        for k, v in (('Content-Security-Policy', PAGE_CSP), ('X-Frame-Options', 'DENY'),
                     ('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()')):
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def font(self, which):
        self.send_file(os.path.join(FONT_DIR, FONTS[which]), 'font/otf', 'public, max-age=604800')

    def app_icon(self, app):
        if not APP_ID.fullmatch(app):
            raise Refuse(400, 'bad-app')
        self.send_file(os.path.join(APPS_DIR, f'{app}.svg'), 'image/svg+xml', 'public, max-age=86400', {
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        })

    def ping(self):
        # A phone on the IP address checks that the .local name works too.
        self.send_bytes(200, PING_GIF, 'image/gif')

    # ------------------------------------------------------------- TV --

    def info(self):
        tls.check_soon()
        plain = f'http://{lan_ip()}:{PORT}/?pin={PIN}'
        secure = tls.url()
        # The QR code goes to https when it's there: only that way can a phone record.
        self.send_json(200, {
            'url': f'{secure}/?pin={PIN}' if secure else plain,
            'plain': plain,
            'secure': bool(secure),
            'pin': PIN,
            'phones': tokens.count(),
            'local': (secure_local() if secure else None) or local_url(),
        })

    def ca_cert(self):
        if not tls.ready():
            raise Refuse(404, 'not-found')
        self.send_file(Tls.path('ca.crt'), 'application/x-x509-ca-cert', 'no-cache',
                       {'Content-Disposition': 'attachment; filename="nextnamaz-tv.crt"'})

    def events(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('X-Accel-Buffering', 'no')
        self.common_headers()
        self.end_headers()
        self.close_connection = True
        q = hub.listen()
        sent = {}  # message id -> when it went down this connection

        def catch_up(older_than):
            # Messages the TV hasn't confirmed: new to this connection, or
            # sent a while ago without an answer.
            now = time.monotonic()
            for m in mailbox.pending():
                last = sent.get(m['id'])
                if last is None or now - last > older_than:
                    sent[m['id']] = now
                    self.send_event('message', m)

        try:
            self.wfile.write(b'retry: 3000\n\n')
            self.send_event('hello', {'at': now_ms()})
            catch_up(0)
            while True:
                try:
                    event, data = q.get(timeout=HEARTBEAT_S)
                except queue.Empty:
                    self.send_event('ping', {'at': now_ms()})
                    catch_up(RESEND_S)
                    continue
                if event == 'message':
                    sent[data['id']] = time.monotonic()
                self.send_event(event, data)
        except OSError:
            pass  # the TV page went away; it comes back by itself
        finally:
            hub.leave(q)

    def send_event(self, event, data):
        self.wfile.write(f'event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n'.encode())
        self.wfile.flush()

    def tv_state(self):
        body = self.read_json()
        allowed = body.get('allowed')
        is_open = body.get('open')
        hub.set_tv(allowed if isinstance(allowed, bool) else None, is_open if isinstance(is_open, bool) else None)
        can = body.get('can')
        if isinstance(can, dict):
            can = {k: can.get(k) is True for k in TV_CAN}
        else:
            can = None
        hub.set_tv_settings(clean_tv_settings(body.get('settings')), can)
        hub.set_tv_games(body.get('games'))
        self.send_json(200, {'ok': True})

    def tv_ack(self):
        body = self.read_json()
        cid = body.get('id')
        reason = body.get('reason')
        result = {'ok': body.get('ok') is True}
        if isinstance(reason, str) and re.fullmatch(r'[a-z-]{1,20}', reason):
            result['reason'] = reason
        settings = clean_tv_settings(body.get('settings'))
        if settings is not None:
            hub.set_tv_settings(settings)  # before the answer: the phone reads them next
        if not isinstance(cid, str) or not hub.answer(cid, result):
            raise Refuse(404, 'no-such-command')
        if result.get('reason') == 'prayer':
            hub.set_tv(False, False)  # the phones' "prayer soon" note, right away
        self.send_json(200, {'ok': True})

    def tv_received(self):
        body = self.read_json()
        ids = body.get('ids')
        if not isinstance(ids, list) or len(ids) > 50 or not all(isinstance(i, str) and len(i) <= 48 for i in ids):
            raise Refuse(400, 'bad-ids')
        self.send_json(200, {'ok': True, 'done': mailbox.received(ids)})

    def tts_file(self, name):
        if not TTS_NAME.fullmatch(name):
            raise Refuse(400, 'bad-name')
        self.send_file(Speech.clip_path(name), 'audio/mpeg', 'private, max-age=86400, immutable')

    def voice_file(self, name):
        match = VOICE_NAME.fullmatch(name)
        if not match:
            raise Refuse(400, 'bad-name')
        self.send_file(VoiceNotes.path(name), AUDIO_TYPES[match.group(1)], 'private, max-age=86400, immutable')

    # ---------------------------------------------------------- phone --

    def pair(self):
        body = self.read_json()
        outcome, n = guard.attempt(body.get('pin'), PIN)
        if outcome == 'locked':
            raise Refuse(429, 'locked', wait=n)
        if outcome == 'wrong':
            raise Refuse(403, 'wrong-pin', left=n)
        self.send_json(200, {'token': tokens.issue()})

    def status(self):
        self.send_json(200, {
            'tv': hub.tv_summary(),
            'local': local_url(),
            'local_secure': secure_local(),
            'secure': tls.url(),
            'page': page_version(),
            'speech': speech.enabled(),
            'at': now_ms(),
        })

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

        for sid, title, apps in read_sections():
            if sid == 'secret':
                for app_id, _ in apps:
                    known.add(app_id)
                continue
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
            sections.append({'id': 'more', 'title': 'Još', 'apps': extra})
        self.send_json(200, {
            'sections': sections,
            'pairing': installed is None or 'phone' in installed,
            'tv': hub.tv_summary(),
        })

    def deliver(self, key, msg):
        """Keeps a message until the TV has it, and sends it now. The same
        key again (a phone retrying after a lost answer) changes nothing."""
        done = mailbox.seen(key)
        if done is not None:
            return {'ok': True, 'duplicate': True, 'id': done.get('id'), 'tv': hub.online()}
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        fetch = msg.get('kind') == 'text' and speech.prepare(msg)
        if not mailbox.accept(key, msg):
            return {'ok': True, 'duplicate': True, 'id': msg['id'], 'tv': hub.online()}
        hub.publish('message', msg)
        if fetch:
            speech.start(msg)
        return {'ok': True, 'id': msg['id'], 'tv': hub.online()}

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
        key = client_key(body.get('key'))
        msg = {
            'id': key or secrets.token_hex(8),
            'kind': 'text',
            'preset': preset,
            'text': text,
            'from': sender,
            'at': now_ms(),
        }
        self.send_json(200, self.deliver(f'msg:{key}' if key else None, msg))

    def voice_add(self):
        key = self.header_key('msg')
        done = mailbox.seen(key)
        if done is not None:
            self.read_body(MAX_VOICE)
            self.send_json(200, {'ok': True, 'duplicate': True, 'id': done.get('id'), 'tv': hub.online()})
            return
        data = self.read_body(MAX_VOICE)
        kind = audio_kind(data)
        if kind is None:
            raise Refuse(415, 'not-audio')
        sender = clean_text(unquote(self.headers.get('X-NN-From') or '', errors='replace'), False)[:MAX_FROM].strip()
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        name = voice_notes.add(data, kind)
        msg = {
            'id': key.split(':', 1)[1] if key else secrets.token_hex(8),
            'kind': 'voice',
            'preset': None,
            'text': VOICE_TEXT,
            'from': sender,
            'at': now_ms(),
            'audio': f'/nn-phone/voice/{name}',
        }
        if not mailbox.accept(key, msg):
            self.send_json(200, {'ok': True, 'duplicate': True, 'id': msg['id'], 'tv': hub.online()})
            return
        hub.publish('message', msg)
        self.send_json(200, {'ok': True, 'id': msg['id'], 'tv': hub.online()})

    def photo_add(self):
        key = self.header_key('photo')
        done = mailbox.seen(key)
        if done is not None and photos.exists(done.get('name')):
            self.read_body(MAX_PHOTO)
            at = next((p['at'] for p in photos.list() if p['name'] == done['name']), now_ms())
            self.send_json(200, {'name': done['name'], 'at': at, 'duplicate': True})
            return
        try:
            free = shutil.disk_usage(PHOTOS_DIR).free
        except OSError:
            free = MIN_FREE_BYTES
        if free < MIN_FREE_BYTES:
            raise Refuse(507, 'tv-full')
        data = self.read_jpeg(MAX_PHOTO, MAX_SIDE)
        name = photos.add(data)
        mailbox.remember(key, {'name': name})
        listed = photos.list()
        hub.publish('photos', {'count': len(listed), 'newest': name})
        at = next((p['at'] for p in listed if p['name'] == name), now_ms())
        self.send_json(200, {'name': name, 'at': at})

    def photo_thumb(self, name):
        self.photo_name(name)
        data = self.read_jpeg(MAX_THUMB, MAX_THUMB_SIDE)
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

    # ------------------------------------------------------ reminders --

    def tesbihat(self):
        body = self.read_json(allow_empty=True)
        prayer = body.get('prayer')
        if prayer is not None and prayer not in PRAYERS:
            raise Refuse(400, 'bad-prayer')
        self.send_json(200, hub.command('tesbihat', {'prayer': prayer}))

    def tesbihat_stop(self):
        self.read_json(allow_empty=True)
        self.send_json(200, hub.command('tesbihat-stop', {}))

    def reminder(self):
        self.read_json(allow_empty=True)
        self.send_json(200, hub.command('reminder', {}))

    def adhan(self):
        self.read_json(allow_empty=True)
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        self.send_json(200, hub.command('adhan', {}))

    def ezan_dova(self):
        self.read_json(allow_empty=True)
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        self.send_json(200, hub.command('ezan-dova', {}))

    def quran(self):
        body = self.read_json(allow_empty=True)
        surah = body.get('surah')
        if surah is not None and (isinstance(surah, bool) or not isinstance(surah, int) or not 1 <= surah <= 114):
            raise Refuse(400, 'bad-surah')
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        self.send_json(200, hub.command('quran', {'surah': surah}))

    def quran_stop(self):
        self.read_json(allow_empty=True)
        self.send_json(200, hub.command('quran-stop', {}))

    def quran_suras(self):
        self.send_json(200, {'suras': hub.suras})

    def tv_suras(self):
        body = self.read_json(limit=24 * 1024)
        listed = body.get('suras')
        clean = []
        if isinstance(listed, list) and len(listed) <= 114:
            for item in listed:
                if not isinstance(item, dict):
                    continue
                n, ayat = item.get('n'), item.get('ayat')
                name = clean_text(item.get('name'), False)[:40]
                if (isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= 114 and name
                        and isinstance(ayat, int) and not isinstance(ayat, bool) and 1 <= ayat <= 286):
                    clean.append({'n': n, 'name': name, 'ayat': ayat})
        if len(clean) != 114:
            raise Refuse(400, 'bad-suras')
        hub.suras = clean
        self.send_json(200, {'ok': True})

    def tv_settings_set(self):
        body = self.read_json()
        if not body or len(body) > len(TV_SETTINGS) or not all(setting_ok(k, v) for k, v in body.items()):
            raise Refuse(400, 'bad-setting')
        if not message_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        result = hub.command('settings', {'patch': body})
        self.send_json(200, dict(result, settings=hub.tv_summary()['settings']))

    # ------------------------------------------------------- settings --

    def settings_get(self):
        self.send_json(200, speech.public())

    def settings_set(self):
        body = self.read_json()
        try:
            changed = speech.update(body)
        except ValueError as e:
            raise Refuse(400, f'bad-{e}')
        self.send_json(200, dict(speech.public(), saved=sorted(changed)))

    def settings_voices(self):
        try:
            voices = speech.voices()
        except SpeechError as e:
            raise Refuse(502 if e.kind in ('offline', 'down', 'busy') else 409, 'speech', kind=e.kind)
        self.send_json(200, {'voices': voices, 'current': speech.public()['voice_id']})

    def settings_try(self):
        body = self.read_json(allow_empty=True)
        voice = body.get('voice_id')
        if voice is not None and (not isinstance(voice, str) or not VOICE_ID.fullmatch(voice)):
            raise Refuse(400, 'bad-voice')
        with speech.lock:
            has_key = bool(speech.settings.get('key'))
        if not has_key:
            raise Refuse(409, 'speech', kind='none')
        if not try_limit.allow(self.phone):
            raise Refuse(429, 'slow-down')
        cur_voice, model = speech._voice_model()
        try:
            name = speech.ensure(TRY_TEXT, voice or cur_voice, model)
        except SpeechError as e:
            raise Refuse(502 if e.kind in ('offline', 'down', 'busy') else 409, 'speech', kind=e.kind)
        try:
            with open(Speech.clip_path(name), 'rb') as f:
                data = f.read()
        except OSError:
            raise Refuse(500, 'server')
        self.send_bytes(200, data, 'audio/mpeg')


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 32

    def handle_error(self, request, client_address):
        err = sys.exc_info()[1]
        if not isinstance(err, (OSError, ssl.SSLError)):  # a phone that went away, or refused the certificate
            log('error:', type(err).__name__)


class TlsServer(Server):
    """The same pages over https. The handshake happens in the request's own
    thread (Handler.setup), so a slow phone never holds up the others."""

    def __init__(self, address, handler, ctx):
        super().__init__(address, handler)
        self.ctx = ctx


def janitor():
    """Old voice notes go; the mailbox forgets what is too old to show."""
    while True:
        time.sleep(600)
        try:
            voice_notes.prune()
            mailbox.pending()
            tls.check_soon()
        except Exception as e:
            log('tidy-up failed:', type(e).__name__)


def main():
    global PIN, tokens, mailbox, speech
    os.umask(0o027)
    for d in (THUMBS_DIR, VOICE_DIR, TTS_DIR):
        os.makedirs(d, mode=0o750, exist_ok=True)
    PIN = load_pin()
    tokens = Tokens(TOKENS_FILE)
    mailbox = Mailbox(MAILBOX_FILE)
    speech = Speech()
    voice_notes.prune()
    if speech.enabled():
        # Presets come from the cache; this only fetches what is missing.
        threading.Thread(target=speech.warm, args=(not speech.settings.get('auto_model'),), daemon=True).start()
    if not os.path.isfile(PAGE):
        log('phone.html is missing next to server.py')
    threading.Thread(target=janitor, name='janitor', daemon=True).start()
    local_url()
    server = Server((HOST, PORT), Handler)
    servers = [server]
    if HTTPS_PORT:
        try:
            try:
                tls.ensure()
            except (OSError, subprocess.SubprocessError, ssl.SSLError) as e:
                # Right after a restart the Pi's clock can be an hour behind (it
                # has no clock battery), and openssl then refuses to sign. The
                # certificate already here still serves; a new one is made later
                # (check_soon) once the clock and the address have settled.
                if not all(os.path.isfile(tls.path(n)) for n in ('ca.crt', 'tls.crt', 'tls.key')):
                    raise
                log('https certificate not renewed yet, using the one already here:', type(e).__name__)
            secure = TlsServer((HOST, HTTPS_PORT), Handler, tls.context())
            servers.append(secure)
            threading.Thread(target=secure.serve_forever, kwargs={'poll_interval': 1}, daemon=True).start()
        except (OSError, subprocess.SubprocessError, ssl.SSLError) as e:
            # Without openssl (or the port): everything but recording still works.
            tls.ctx = None
            log('no https:', type(e).__name__, e)

    def stop(*_):
        for s in servers:
            threading.Thread(target=s.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    log(f'listening on {HOST}:{PORT}' + (f' and https {HTTPS_PORT}' if tls.ready() else '') +
        f'; phones open {tls.url() or f"http://{lan_ip()}:{PORT}"}/;', 'speech', 'on' if speech.enabled() else 'off')
    try:
        server.serve_forever(poll_interval=1)
    except KeyboardInterrupt:
        pass
    finally:
        for s in servers:
            s.server_close()


if __name__ == '__main__':
    main()
