// Builds pi-local/nn-local/icons.js from the Lucide icons the project already
// ships (lucide-react, ISC licence): app id -> { glyph markup, two colours }.
const fs = require('fs');
const path = require('path');
const dir = path.join(process.cwd(), 'node_modules/lucide-react/dist/esm/icons');
const APPS = {
  carsija: ['truck', '#fbbf24', '#ea580c'],
  road: ['mountain-snow', '#34d399', '#0f766e'],
  karts: ['flag', '#fb7185', '#be123c'],
  comet: ['sparkles', '#a78bfa', '#4338ca'],
  lanterns: ['flame-kindling', '#fdba74', '#c2410c'],
  bounce: ['brick-wall', '#67e8f9', '#0369a1'],
  fishing: ['fish', '#7dd3fc', '#1d4ed8'],
  platform: ['footprints', '#bef264', '#15803d'],
  ludo: ['dices', '#fda4af', '#e11d48'],
  four: ['grip', '#fde047', '#ca8a04'],
  pairs: ['layers-2', '#c4b5fd', '#7c3aed'],
  sudoku: ['grid-3x3', '#a5b4fc', '#3730a3'],
  mathstars: ['calculator', '#fcd34d', '#d97706'],
  videos: ['circle-play', '#fca5a5', '#dc2626'],
  fireplace: ['flame', '#fdba74', '#dc2626'],
  aquarium: ['fish-symbol', '#5eead4', '#0e7490'],
  worldclock: ['earth', '#93c5fd', '#1e40af'],
  draw: ['palette', '#f9a8d4', '#c026d3'],
  whiteboard: ['presentation', '#e2e8f0', '#475569'],
  coloring: ['paint-bucket', '#fdba74', '#ea580c'],
  micro: ['zap', '#fca5a5', '#dc2626'],
  bowling: ['circle-dot', '#93c5fd', '#1d4ed8'],
  hockey: ['disc-3', '#f9a8d4', '#be185d'],
  quran: ['book-open-text', '#6ee7b7', '#047857'],
  alif: ['book-a', '#fdba74', '#c2410c'],
  haramain: ['landmark', '#cbd5e1', '#334155'],
  garden: ['sprout', '#bef264', '#4d7c0f'],
  rain: ['cloud-rain', '#bae6fd', '#0369a1'],
  stars: ['star', '#c7d2fe', '#3730a3'],
  photos: ['images', '#fecaca', '#b91c1c'],
  phone: ['smartphone', '#e2e8f0', '#334155'],
  kitten: ['cat', '#fed7aa', '#c2410c'],
  bubbles: ['circle-dot', '#a5f3fc', '#0e7490'],
  snowglobe: ['snowflake', '#dbeafe', '#1d4ed8'],
  piano: ['piano', '#d8b4fe', '#6d28d9'],
  tasbih: ['moon-star', '#6ee7b7', '#047857'],
};
const attr = (o) => Object.entries(o).filter(([k]) => k !== 'key').map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${v}"`).join(' ');
const out = {};
for (const [id, [name, a, b]] of Object.entries(APPS)) {
  const src = fs.readFileSync(path.join(dir, `${name}.js`), 'utf8');
  const m = src.match(/const __iconNode = (\[[\s\S]*?\]);\n/);
  if (!m) throw new Error('no icon node in ' + name);
  const nodes = Function(`return ${m[1]}`)();
  out[id] = { glyph: nodes.map(([tag, o]) => `<${tag} ${attr(o)}/>`).join(''), from: a, to: b };
}
const file = `/* App icons for the living-room catalog: symbols from Lucide (lucide.dev, ISC
 * licence, as shipped in the app's lucide-react), on each app's own colours.
 * Generated; edit the list in the generator rather than this file. */
window.NNIcons = ${JSON.stringify(out, null, 1)};
`;
fs.writeFileSync('pi-local/nn-local/icons.js', file);
console.log(Object.keys(out).length, 'icons,', file.length, 'bytes');
