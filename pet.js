// Pet look: the art is drawn in fixed key colours (tan coat, bright green sweater),
// and recolour() swaps those hues for whatever the player picks, keeping the flat shading.
// Pure pixel maths, so `node pet.js` self-checks it.

const COATS = {
  fawn: '#D9A066', red: '#C8693E', chocolate: '#7A4A32', blue: '#7F8FA6', black: '#3A3A42', cream: '#F1DFC4',
};
const SWEATERS = { // the app palette
  red: '#FF4B4B', orange: '#FF9600', yellow: '#FFC800', green: '#58CC02', lime: '#89E219', sky: '#1CB0F6', blue: '#2B70C9', purple: '#CE82FF', grey: '#4B4B4B',
};
// Lightness of the key colours in the art; shading is kept as a ratio of these.
const KEY = { coat: { hue: [8, 48], light: 0.56 }, sweater: { hue: [100, 175], light: 0.46 } };

// Hats unlock with lifetime XP.
const HATS = [
  ['none', 'No hat', 0], ['chef', 'Chef hat', 0], ['bow', 'Bow', 0], ['beanie', 'Beanie', 100],
  ['cap', 'Cap', 250], ['flowers', 'Flower crown', 450], ['party', 'Party hat', 700], ['crown', 'Crown', 1000],
];

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  return rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

// data: RGBA bytes (ImageData.data). Mutates in place.
function recolour(data, coatHex, sweaterHex) {
  const targets = [[KEY.coat, hexToHsl(coatHex)], [KEY.sweater, hexToHsl(sweaterHex)]];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (s < 0.22 || l < 0.15 || l > 0.9) continue; // whites, blacks, greys stay
    for (const [key, [th, ts, tl]] of targets) {
      if (h < key.hue[0] || h > key.hue[1]) continue;
      const ratio = l / key.light; // shadow tone stays proportionally darker
      const nl = Math.min(0.97, tl * ratio);
      const [r, g, b] = hslToRgb(th, ts, nl);
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
      break;
    }
  }
  return data;
}

const unlockedHats = totalXp => HATS.filter(([, , xp]) => totalXp >= xp).map(([id]) => id);

const Pet = { COATS, SWEATERS, HATS, recolour, unlockedHats, hexToHsl };
if (typeof module !== 'undefined') module.exports = Pet; else window.Pet = Pet;

if (typeof require !== 'undefined' && require.main === module) {
  const assert = require('assert');
  const px = (r, g, b) => [r, g, b, 255];
  const img = Uint8ClampedArray.from([
    ...px(200, 136, 88), // coat
    ...px(176, 120, 72), // coat shadow
    ...px(40, 200, 88), // sweater
    ...px(248, 128, 144), // pink blush: untouched
    ...px(248, 248, 248), // white: untouched
    ...px(24, 24, 32), // black: untouched
  ]);
  recolour(img, SWEATERS.sky, SWEATERS.red); // blue-ish coat, red sweater
  const hue = i => rgbToHsl(img[i], img[i + 1], img[i + 2])[0];
  const light = i => rgbToHsl(img[i], img[i + 1], img[i + 2])[2];
  assert(Math.abs(hue(0) - hexToHsl(SWEATERS.sky)[0]) < 3, 'coat takes the new hue');
  assert(light(4) < light(0), 'coat shadow stays darker');
  assert(Math.abs(hue(8) - hexToHsl(SWEATERS.red)[0]) < 3, 'sweater takes the new hue');
  assert.deepStrictEqual([...img.slice(12, 20)], [248, 128, 144, 255, 248, 248, 248, 255], 'pink and white untouched');
  assert.deepStrictEqual([...img.slice(20, 24)], [24, 24, 32, 255], 'black untouched');
  assert.deepStrictEqual(unlockedHats(300), ['none', 'chef', 'bow', 'beanie', 'cap']);
  console.log('pet ok');
}
