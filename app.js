import { COLORS, average, classify, hueChroma, measure } from './detect.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const frame = $('frame');
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

const INTERVAL = 100; // ms zwischen zwei Messungen
const HISTORY = 10; // so viele Messungen werden gemittelt
const MIN_HISTORY = 5; // vorher wird keine Farbe genannt
const MAX_SAMPLE = 384;
const STORE = 'steinfarbe';

const settings = { enabled: Object.keys(COLORS), learned: {} };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(STORE)));
} catch { /* Speicher gesperrt oder defekt: Standardwerte */ }

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* nur für diese Sitzung */ }
}

let zoom = 2;
let history = [];
let misses = 0;
let timer;

function show(name, hint, color) {
  // Nur bei Änderung schreiben, sonst liest ein Screenreader ununterbrochen vor.
  if ($('name').textContent !== name) $('name').textContent = name;
  if ($('hint').textContent !== hint) $('hint').textContent = hint;
  $('result').style.background = color?.css ?? '';
  $('result').style.color = color?.text ?? '';
}

/** Liest genau den Bildausschnitt, der im Rahmen zu sehen ist. */
function grab() {
  const { videoWidth: vw, videoHeight: vh } = video;
  const cover = Math.max(video.clientWidth / vw, video.clientHeight / vh);
  const side = frame.clientWidth / (cover * zoom);
  const size = Math.max(48, Math.min(MAX_SAMPLE, Math.round(side)));
  canvas.width = canvas.height = size;
  ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

function tick() {
  if (video.readyState < 2 || !video.videoWidth) return;
  const result = measure(grab());
  if (!result.ok) {
    // Einzelne verwackelte Bilder überspringen, danach neu beginnen.
    if (++misses < 3) return;
    history = [];
    if (result.reason === 'dark') show('Zu dunkel', 'Etwas mehr Licht nötig, eine Kerze oder Lampe reicht oft');
    else show('–', 'Zahl formatfüllend in den Rahmen halten');
    return;
  }
  misses = 0;

  // Springt die Farbe, liegt ein anderer Stein im Rahmen: alte Messungen verwerfen.
  if (history.length) {
    const old = average(history);
    if (Math.hypot(...result.ratio.map((v, c) => v - old[c])) > 0.3) history = [];
  }
  history = [...history, result.ratio].slice(-HISTORY);
  if (history.length < MIN_HISTORY) return show('…', 'Ruhig halten');

  const match = classify(average(history), settings.enabled, settings.learned);
  if (!match) return show('–', 'Keine Farbe ausgewählt');
  const color = COLORS[match.id];
  if (match.sure) show(color.label, '', color);
  else show(`${color.label}?`, 'Unsicher: näher heran oder mehr Licht');
}

async function start() {
  $('error').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) {
    $('error').textContent = 'Kein Kamerazugriff möglich. Die Seite muss über https:// geöffnet werden.';
    return;
  }
  $('start').disabled = true;
  try {
    // Die Blitz-LED („torch“) bleibt aus, solange man sie nicht ausdrücklich anfordert.
    // Die niedrige Bildrate erlaubt der Kamera längere Belichtung bei wenig Licht.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 15 },
      },
    });
    stream.getVideoTracks()[0].addEventListener('ended', () => stop('Die Kamera wurde beendet.'));
    video.srcObject = stream;
    await video.play();
    $('intro').hidden = true;
    frame.hidden = $('zoom').hidden = false;
    history = [];
    clearInterval(timer);
    timer = setInterval(tick, INTERVAL);
  } catch (e) {
    stop({
      NotAllowedError: 'Kamerazugriff wurde abgelehnt. Bitte in den Browser-Einstellungen für diese Seite erlauben.',
      NotFoundError: 'Es wurde keine Kamera gefunden.',
      NotReadableError: 'Die Kamera wird gerade von einer anderen App benutzt.',
    }[e.name] ?? 'Die Kamera konnte nicht gestartet werden.');
  }
}

function stop(message = '') {
  clearInterval(timer);
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  history = [];
  $('start').disabled = false;
  $('intro').hidden = false;
  frame.hidden = $('zoom').hidden = true;
  $('error').textContent = message;
  show('–', 'Kamera ist aus');
}

function applyZoom() {
  video.style.transform = `scale(${zoom})`;
  $('zoom').textContent = `${zoom}×`;
  history = [];
}

function learn(id) {
  const { label } = COLORS[id];
  if (history.length < MIN_HISTORY) {
    $('message').textContent = `${label} nicht angelernt: Erst einen Stein ruhig in den Rahmen halten.`;
    return;
  }
  const value = hueChroma(average(history));
  if (value.chroma < 0.03) {
    $('message').textContent = `${label} nicht angelernt: Die Zahl wirkt farblos. Bitte mehr Licht.`;
    return;
  }
  settings.learned[id] = value;
  save();
  renderColors();
  $('message').textContent = `${label} angelernt.`;
}

function renderColors() {
  $('colors').replaceChildren(...Object.entries(COLORS).map(([id, color]) => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = settings.enabled.includes(id);
    box.addEventListener('change', () => {
      settings.enabled = Object.keys(COLORS).filter((c) => (c === id ? box.checked : settings.enabled.includes(c)));
      save();
    });
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = color.css;
    label.append(box, swatch, color.label);
    li.append(label);
    if (color.hue !== null) {
      const button = document.createElement('button');
      button.textContent = settings.learned[id] ? 'Neu anlernen' : 'Anlernen';
      button.setAttribute('aria-label', `${color.label}: ${button.textContent}`);
      button.addEventListener('click', () => learn(id));
      li.append(button);
    }
    return li;
  }));
}

$('start').addEventListener('click', start);
$('zoom').addEventListener('click', () => { zoom = (zoom % 3) + 1; applyZoom(); });
$('reset').addEventListener('click', () => {
  settings.learned = {};
  save();
  renderColors();
  $('message').textContent = 'Angelernte Farben gelöscht.';
});
// Im Hintergrund Kamera freigeben (Akku, Kameraanzeige).
document.addEventListener('visibilitychange', () => {
  if (document.hidden && video.srcObject) stop();
});

renderColors();
applyZoom();
navigator.serviceWorker?.register('sw.js').catch(() => {});
