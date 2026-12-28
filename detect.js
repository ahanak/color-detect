// Farberkennung ohne DOM-Abhängigkeiten.
//
// Der Stein selbst ist hell und fast neutral und dient als Weißreferenz: Es zählt
// nur das Verhältnis Ziffer/Stein je Farbkanal (in linearem Licht). Farbstich und
// Helligkeit der Beleuchtung sowie der Weißabgleich der Kamera kürzen sich heraus.

export const COLORS = {
  blau: { label: 'Blau', hue: 260, css: '#1257e0', text: '#fff' },
  gruen: { label: 'Grün', hue: 148, css: '#0b8a3a', text: '#fff' },
  rot: { label: 'Rot', hue: 27, css: '#d3202a', text: '#fff' },
  orange: { label: 'Orange', hue: 58, css: '#f57c00', text: '#000' },
  gelb: { label: 'Gelb', hue: 98, css: '#ffd400', text: '#000' },
  schwarz: { label: 'Schwarz', hue: null, css: '#111', text: '#fff' },
};

const BLACK_CHROMA = 0.06; // darunter gilt eine Ziffer als schwarz
const MIN_WHITE = 0.006; // linear, entspricht etwa 18 von 255

const toLinear = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];

/** Mittelt RGBA-Pixel auf ein grid×grid-Raster (linear). cellOf nennt zu jedem Pixel die Zelle. */
function toGrid(data, width, height, grid) {
  const sums = new Float64Array(grid * grid * 3);
  const counts = new Uint32Array(grid * grid);
  const cellOf = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * grid) / height) * grid;
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const cell = row + Math.floor((x * grid) / width);
      cellOf[p] = cell;
      counts[cell]++;
      for (let c = 0; c < 3; c++) sums[cell * 3 + c] += data[p * 4 + c];
    }
  }
  const cells = Array.from(counts, (n, i) => [0, 1, 2].map((c) => toLinear(sums[i * 3 + c] / n)));
  return { cells, cellOf };
}

/**
 * Median je Kanal über alle Rohpixel der gewählten Zellen (linear).
 * Median statt Mittelwert: Rauschen, das bei 0 abgeschnitten wird, höbe sonst dunkle
 * Kanäle an, und Schwarz sähe bei warmem Licht bläulich aus.
 */
function medianColor(data, cellOf, selected) {
  const hist = [0, 1, 2].map(() => new Uint32Array(256));
  let total = 0;
  for (let p = 0; p < cellOf.length; p++) {
    if (!selected[cellOf[p]]) continue;
    total++;
    for (let c = 0; c < 3; c++) hist[c][data[p * 4 + c]]++;
  }
  return hist.map((h) => {
    let seen = 0;
    let v = 0;
    while (seen + h[v] < total / 2) seen += h[v++];
    // Zwischen den 8-Bit-Stufen interpolieren, im Dunkeln sind sie grob.
    return toLinear(Math.max(0, v - 0.5 + (total / 2 - seen) / h[v]));
  });
}

/**
 * Misst die Ziffernfarbe relativ zum Stein.
 * Liefert { ok: true, ratio: [r, g, b] } oder { ok: false, reason: 'dark' | 'none' }.
 */
export function measure({ data, width, height }) {
  // Mindestens 4×4 Pixel je Zelle, sonst mittelt sich das Rauschen nicht heraus.
  const grid = Math.max(12, Math.min(32, Math.floor(width / 4)));
  const { cells, cellOf } = toGrid(data, width, height, grid);
  const luma = cells.map((p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]);

  // Die hellere Hälfte des Ausschnitts ist Steinfläche.
  const mid = median([...luma]);
  const white = medianColor(data, cellOf, luma.map((l) => l >= mid));
  if (Math.min(...white) < MIN_WHITE) return { ok: false, reason: 'dark' };

  const ink = cells.map((p) => 1 - Math.min(...p.map((v, c) => v / white[c]))); // 0 = Stein
  const sorted = [...ink].sort((a, b) => a - b);
  const quantile = (q) => sorted[Math.floor(sorted.length * q)];
  const strongest = quantile(0.97);
  // Rauschen und Schatten streuen in beide Richtungen, eine Ziffer nur in eine.
  const spread = quantile(0.4) - quantile(0.03);
  const plain = ink.filter((d) => d < 0.25).length / ink.length;
  if (strongest < 0.35 || strongest < 2 * spread || plain < 0.4) return { ok: false, reason: 'none' };

  // Nur der Kern der Ziffer: Randzellen sind mit Steinfarbe vermischt.
  const core = medianColor(data, cellOf, ink.map((d) => d >= strongest * 0.8));
  return { ok: true, ratio: core.map((v, c) => v / white[c]) };
}

/** Mittelwert mehrerer Messungen. */
export const average = (ratios) =>
  [0, 1, 2].map((c) => ratios.reduce((s, r) => s + r[c], 0) / ratios.length);

/** Farbton (Grad) und Buntheit im OKLab-Farbraum. */
export function hueChroma([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { hue: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360, chroma: Math.hypot(A, B) };
}

const hueDistance = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Ordnet ein Verhältnis einer der erlaubten Farben zu.
 * learned: { id: { hue, chroma } } aus dem Anlernen, ersetzt die Standardwerte.
 * Liefert { id, sure } oder null.
 */
export function classify(ratio, enabled, learned = {}) {
  const { hue, chroma } = hueChroma(ratio);
  let minChroma = 0.03; // blassere Farben gelten als unsicher
  const chromatic = enabled.filter((id) => id !== 'schwarz');

  if (enabled.includes('schwarz')) {
    // Angelernte, sehr dunkle Farben dürfen nicht als Schwarz gelten.
    const limits = chromatic.filter((id) => learned[id]).map((id) => learned[id].chroma / 2);
    const limit = Math.min(BLACK_CHROMA, ...limits);
    if (chroma < limit) return { id: 'schwarz', sure: chroma < limit * 0.8 };
    minChroma = limit * 1.15;
  }

  const ranked = chromatic
    .map((id) => ({ id, d: hueDistance(hue, learned[id]?.hue ?? COLORS[id].hue) }))
    .sort((a, b) => a.d - b.d);
  if (!ranked.length) return null;
  const [best, second] = ranked;
  // Sicher, wenn der Farbton klar näher an der besten als an der zweitbesten Farbe liegt.
  const sure = best.d < 60 && (!second || best.d < second.d * 0.6);
  return { id: best.id, sure: sure && chroma > minChroma };
}
