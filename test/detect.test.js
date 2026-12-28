import test from 'node:test';
import assert from 'node:assert/strict';
import { average, classify, hueChroma, measure } from '../detect.js';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const enc = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

// Typische Druckfarben (sRGB) auf elfenbeinfarbenem Stein
const TILE = [240, 232, 212];
// Echte Steine: auf Fotos gemessene Farbe, umgerechnet auf die Steinfarbe TILE
const PHOTO_TILE = [174, 219, 227];
const fromPhoto = (ink) => ink.map((v, c) => enc((lin(v / 255) / lin(PHOTO_TILE[c] / 255)) * lin(TILE[c] / 255)) * 255);
const REAL = { blau: fromPhoto([1, 145, 228]), gruen: fromPhoto([1, 134, 153]), rot: fromPhoto([161, 34, 55]) };
const INKS = {
  blau: [REAL.blau, [25, 60, 150], [20, 95, 170], [30, 40, 95]],
  gruen: [REAL.gruen, [20, 110, 60], [0, 120, 90], [70, 130, 40]],
  rot: [REAL.rot, [190, 30, 40], [150, 20, 25]],
  schwarz: [[30, 30, 32]],
};
// Beleuchtung je Kanal (linear)
const LIGHTS = {
  tageslicht: [0.9, 0.9, 0.9],
  'dämmrig neutral': [0.05, 0.05, 0.05],
  'dämmrig warm': [0.12, 0.06, 0.02],
  'kerzenartig': [0.3, 0.12, 0.025],
  'kühl': [0.05, 0.08, 0.13],
};

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function scene(ink, light, noise, seed, size = 192) {
  const rand = rng(seed);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const digit = x > size * 0.4 && x < size * 0.6 && y > size * 0.2 && y < size * 0.8;
      const shade = 0.85 + (0.3 * x) / size; // ungleichmäßiges Licht
      const color = digit ? ink : TILE;
      for (let c = 0; c < 3; c++) {
        const v = enc(Math.min(1, lin(color[c] / 255) * light[c] * shade)) * 255;
        data[(y * size + x) * 4 + c] = v + (rand() + rand() + rand() - 1.5) * 2 * noise;
      }
      data[(y * size + x) * 4 + 3] = 255;
    }
  return { data, width: size, height: size };
}

// 192 px: übliche Handykamera, 54 px: niedrig aufgelöste Kamera
for (const [size, noise] of [[192, 12], [54, 8]])
  for (const [light, rgb] of Object.entries(LIGHTS)) {
    for (const [id, inks] of Object.entries(INKS))
      test(`${id} bei Licht: ${light}, ${size} px`, () => {
        inks.forEach((ink, i) => {
          const ratios = [1, 2, 3, 4, 5].map((s) => {
            const m = measure(scene(ink, rgb, noise, s * 97 + i, size));
            assert.ok(m.ok, `${ink}: ${m.reason}`);
            return m.ratio;
          });
          const result = classify(average(ratios));
          assert.equal(result.id, id, `${ink} → ${JSON.stringify(hueChroma(average(ratios)))}`);
        });
      });

    test(`leere Steinfläche liefert keine Farbe: ${light}, ${size} px`, () => {
      for (let s = 1; s <= 20; s++)
        assert.deepEqual(measure(scene(TILE, rgb, noise, s, size)), { ok: false, reason: 'none' });
    });
  }

test('zu dunkles Bild wird gemeldet statt geraten', () => {
  assert.equal(measure(scene(INKS.blau[0], [0.004, 0.002, 0.001], 3, 1)).reason, 'dark');
});

test('Grenzfall zwischen Blau und Grün gilt als unsicher, Anlernen löst ihn auf', () => {
  const { ratio } = measure(scene([10, 120, 138], LIGHTS.tageslicht, 0, 1));
  assert.equal(classify(ratio).sure, false);
  const learned = { gruen: hueChroma(ratio) };
  assert.deepEqual(classify(ratio, learned), { id: 'gruen', sure: true });
});

