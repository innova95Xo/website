/* ===== SETTINGS: change these ===== */

// Each theme: name, page background, highlight colour, then the paint colours.
const THEMES = [
  ['Ember', '#2b0a1a', '#ff6a2b', ['#ff4a1c', '#ff2f7d', '#ffb01f']],
  ['Reef', '#04262b', '#ff8f6b', ['#00b3a4', '#ff6f59', '#1c7ed6']],
  ['Dusk', '#141035', '#ffc531', ['#4b5dff', '#ff4fa0', '#ffb01f']],
  ['Moss', '#122414', '#c8f04a', ['#4fae3a', '#e8c51f', '#1fa38a']],
];
const BEATS_PER_MINUTE = 104;

// One pitch per string, low to high. Keys A to K play every other string.
const PITCHES = [130.8, 155.6, 174.6, 196, 233.1, 261.6, 311.1, 349.2, 392, 466.2, 523.3, 622.3, 698.5, 784, 932.3];
const KEYS = 'ASDFGHJK';

/* ===== SHARED PARTS ===== */

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
root.classList.add('js');
if (!calm) root.classList.add('moves');

const pointer = { x: -9999, y: -9999, seen: -9999 };
let theme = THEMES[0], colourTurn = 0;
const nextColour = (amount) => rgb(theme[3][colourTurn++ % 3]).map((c) => c * amount);

// Throws a ring of paint outwards from a point in the window.
function burst(x, y, power = 1) {
  if (!Paint.ok || calm) return;
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2, r = .035;
    Paint.splat(x / innerWidth + Math.cos(a) * r, y / innerHeight + Math.sin(a) * r, Math.cos(a) * 620 * power, Math.sin(a) * 620 * power, nextColour(.55 * power), .003);
  }
}

/* ===== STRETCHING LETTERS =====
   Every line keeps the same total width. Letters near the pointer grow
   wider, so the others have to squeeze. */

class Stretch {
  constructor(el) { this.el = el; this.pull = []; this.set(el.textContent); }
  set(text) {
    this.el.textContent = '';
    this.letters = [...text].map((c) => {
      const s = document.createElement('span');
      s.textContent = c;
      this.el.append(s);
      return s;
    });
    this.pull = this.letters.map((_, i) => this.pull[i] || 0);
    this.measure();
  }
  // How wide each letter is at its narrowest, normal and widest.
  measure() {
    const old = this.el.style.fontSize;
    this.el.style.fontSize = '100px';
    this.sizes = [50, 100, 150].map((w) => {
      this.letters.forEach((s) => { s.style.fontStretch = w + '%'; });
      return this.letters.map((s) => s.getBoundingClientRect().width / 100);
    });
    this.el.style.fontSize = old;
    this.last = null;
  }
  width(i, w) {
    const [a, b, c] = this.sizes;
    return w < 100 ? a[i] + (b[i] - a[i]) * (w - 50) / 50 : b[i] + (c[i] - b[i]) * (w - 100) / 50;
  }
  total(w) { return this.letters.reduce((sum, _, i) => sum + this.width(i, w), 0); }
  fit(width, size) {
    this.line = width; this.size = size;
    this.el.style.fontSize = size + 'px';
    this.el.style.width = width + 'px';
    this.last = null;
    this.draw(-9999, -9999, 1);
  }
  draw(x, y, speed) {
    if (!this.line || !this.letters.length) return;
    const box = this.el.getBoundingClientRect();
    if (this.last && (box.bottom < -50 || box.top > innerHeight + 50)) return;
    let at = box.left;
    const reach = this.size * .75;
    this.letters.forEach((_, i) => {
      const w = this.width(i, this.last ? this.last[i] : 90) * this.size;
      const dx = (x - at - w / 2) / reach, dy = (y - box.top - box.height / 2) / (reach * 1.5);
      this.pull[i] += (Math.exp(-dx * dx - dy * dy) - this.pull[i]) * speed;
      at += w;
    });
    // Find the starting width that makes the whole line fit exactly.
    let low = -60, high = 150;
    const stretch = (base, i) => clamp(base + this.pull[i] * 110, 50, 150);
    for (let n = 0; n < 14; n++) {
      const mid = (low + high) / 2;
      const sum = this.letters.reduce((s, _, i) => s + this.width(i, stretch(mid, i)), 0) * this.size;
      if (sum > this.line) high = mid; else low = mid;
    }
    const now = this.letters.map((_, i) => stretch(low, i));
    if (this.last && now.every((w, i) => Math.abs(w - this.last[i]) < .15)) return;
    now.forEach((w, i) => { this.letters[i].style.fontStretch = w.toFixed(1) + '%'; });
    this.last = now;
  }
}

const first = new Stretch($('#first')), last = new Stretch($('#last')), word = new Stretch($('#word')), email = new Stretch($('#email'));
const lines = [first, last, word, email];

function layout() {
  const gap = parseFloat(getComputedStyle($('#site')).paddingLeft), wide = innerWidth - gap * 2;
  if (innerWidth >= 1100) {
    // The two names sit either side of the head, tucked slightly behind it.
    const head = $('#portrait').offsetHeight * .48, line = (wide - head) / 2;
    const size = Math.min(line / first.total(66), line / last.total(66), innerHeight * .5);
    first.fit(line, size); last.fit(line, size);
  } else {
    first.fit(wide, wide / first.total(88)); last.fit(wide, wide / last.total(88));
  }
  word.fit(wide, Math.min(wide / word.total(80), innerHeight * .42));
  email.fit(wide, wide / email.total(72));
}

/* ===== PORTRAIT =====
   The pointer leaves round blobs. Inside the blobs you see the drawing,
   outside them the photo. */

const portrait = { el: $('#portrait'), blobs: [], all: 0, target: 0, dirty: true };
{
  const W = 800, H = 690, photo = $('#portrait img'), drawn = new Image();
  const canvas = document.createElement('canvas'), layer = document.createElement('canvas');
  canvas.width = layer.width = W; canvas.height = layer.height = H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', photo.alt);
  const pen = canvas.getContext('2d'), ink = layer.getContext('2d');
  drawn.src = 'portrait-drawn.webp';
  Promise.all([photo.decode(), drawn.decode()]).then(() => {
    photo.replaceWith(canvas);
    portrait.ready = performance.now();
  }).catch(() => {});

  portrait.add = (x, y, size = 78) => {
    const b = portrait.blobs, old = b[b.length - 1];
    if (old && Math.hypot(old.x - x, old.y - y) < 14) return;
    b.push({ x, y, size: size * (.75 + Math.random() * .5), age: 0 });
    if (b.length > 90) b.shift();
  };
  const circles = (c, extra) => {
    c.beginPath();
    for (const b of portrait.blobs) {
      const t = b.age / 1.9, r = b.size * Math.min(1, b.age * 7) * Math.sqrt(Math.max(0, 1 - t * t)) + extra;
      if (r > extra) { c.moveTo(b.x + r, b.y); c.arc(b.x, b.y, r, 0, 7); }
    }
    if (portrait.all > .002) { const r = portrait.all * 720 + extra; c.moveTo(395 + r, 330); c.arc(395, 330, r, 0, 7); }
    c.fill();
  };
  portrait.draw = (dt) => {
    if (!portrait.ready) return;
    const busy = portrait.blobs.length || Math.abs(portrait.all - portrait.target) > .001;
    if (!busy && !portrait.dirty) return;
    portrait.dirty = busy;
    portrait.blobs.forEach((b) => { b.age += dt; });
    portrait.blobs = portrait.blobs.filter((b) => b.age < 1.9);
    portrait.all += (portrait.target - portrait.all) * (calm ? 1 : 1 - Math.exp(-dt * 4.5));
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, W, H);
    circles(ink, 0);
    ink.globalCompositeOperation = 'source-in';
    ink.drawImage(drawn, 0, 0, W, H);
    pen.globalCompositeOperation = 'source-over';
    pen.clearRect(0, 0, W, H);
    pen.drawImage(photo, 0, 0, W, H);
    pen.globalCompositeOperation = 'source-atop';
    pen.fillStyle = theme[2];
    circles(pen, 7);
    pen.globalCompositeOperation = 'destination-out';
    circles(pen, 0);
    pen.globalCompositeOperation = 'source-over';
    pen.drawImage(layer, 0, 0);
  };
  portrait.at = (x, y) => {
    const box = portrait.el.getBoundingClientRect();
    return [(x - box.left) / box.width * W, (y - box.top) / box.height * H, box];
  };
}
function drawAll() {
  portrait.target = portrait.target ? 0 : 1;
  portrait.dirty = true;
  $('#draw').setAttribute('aria-pressed', !!portrait.target);
  $('#draw').textContent = portrait.target ? 'Back to the photo' : 'Draw all of it';
  const box = portrait.el.getBoundingClientRect();
  burst(box.left + box.width / 2, box.top + box.height * .45, 1.3);
  wake();
}
$('#draw').addEventListener('click', drawAll);
$('#portrait').addEventListener('click', drawAll);

/* ===== POINTER ===== */

addEventListener('pointermove', (e) => {
  const dx = clamp(e.clientX - pointer.x, -90, 90), dy = clamp(e.clientY - pointer.y, -90, 90), fresh = pointer.x > -999;
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = performance.now();
  if (calm) return;
  if (fresh && Paint.ok) Paint.splat(e.clientX / innerWidth, e.clientY / innerHeight, dx * 11, dy * 11, nextColour(clamp(Math.hypot(dx, dy) / 90, 0, .4)), .0016);
  if (e.clientY < portrait.el.getBoundingClientRect().bottom) {
    const [x, y] = portrait.at(e.clientX, e.clientY);
    if (x > -60 && x < 860 && y > -60 && y < 750) portrait.add(x, y);
  }
}, { passive: true });
addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY;
  if (!e.target.closest('button, a, input, #portrait')) burst(e.clientX, e.clientY, .55);
});
document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });

/* ===== REMIX CONTROLS ===== */

function setTheme(next) {
  theme = next;
  root.style.setProperty('--ground', theme[1]);
  root.style.setProperty('--hot', theme[2]);
  theme[3].forEach((c, i) => root.style.setProperty('--p' + i, c));
  $('#themes').childNodes.forEach((b, i) => b.setAttribute('aria-pressed', THEMES[i] === theme));
  portrait.dirty = true;
  if (calm) stillPaint();
}
THEMES.forEach((t) => {
  const b = document.createElement('button'), dot = document.createElement('i');
  b.style.background = t[1];
  dot.style.background = `conic-gradient(${t[3].join()}, ${t[3][0]})`;
  b.append(dot, t[0]);
  b.addEventListener('click', () => {
    setTheme(t);
    const box = b.getBoundingClientRect();
    burst(box.left + 24, box.top + 24, 1.2);
  });
  $('#themes').append(b);
});
const startWord = $('#word').textContent;
$('#name').addEventListener('input', (e) => {
  word.set((e.target.value.trim() || startWord).toUpperCase());
  layout();
  const box = $('#word').getBoundingClientRect();
  burst(box.left + Math.random() * box.width, box.top + box.height / 2, .5);
});
const setSwirl = () => { Paint.swirl = $('#swirl').value * .34; };
$('#swirl').addEventListener('input', setSwirl);

/* ===== STRINGS AND SOUND ===== */

let audio, output;
// Browsers only allow sound after a click, tap or key press.
function startAudio() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    output = audio.createDynamicsCompressor();
    const echo = audio.createDelay(), again = audio.createGain();
    echo.delayTime.value = 60 / BEATS_PER_MINUTE * .75;
    again.gain.value = .28;
    output.connect(audio.destination);
    output.connect(echo); echo.connect(again); again.connect(echo); again.connect(audio.destination);
  }
  audio.resume();
}
// One sound: a wave whose volume starts high and fades away.
function sound(type, from, to, volume, length, when = audio.currentTime) {
  const tone = audio.createOscillator(), fade = audio.createGain();
  tone.type = type;
  tone.frequency.setValueAtTime(from, when);
  tone.frequency.exponentialRampToValueAtTime(to, when + length);
  fade.gain.setValueAtTime(.0001, when);
  fade.gain.exponentialRampToValueAtTime(volume, when + .006);
  fade.gain.exponentialRampToValueAtTime(.0001, when + length);
  tone.connect(fade).connect(output);
  tone.start(when);
  tone.stop(when + length + .05);
}

const strings = PITCHES.map((pitch) => ({ pitch, swing: 0, at: .5, phase: 0 }));
const board = $('#strings'), pen = board.getContext('2d');
let boardBox = { width: 0, height: 0 }, boardVisible = false;
function pluck(i, at = .45, force = 1, when) {
  const s = strings[i];
  s.swing = Math.min(1.4, s.swing + force); s.at = at; s.phase = 0;
  if (audio && audio.state === 'running') {
    sound('triangle', s.pitch, s.pitch, .3 * force, 1.6, when);
    sound('sine', s.pitch * 2, s.pitch * 2, .1 * force, .8, when);
  }
  const box = board.getBoundingClientRect();
  if (Paint.ok && !calm) Paint.splat((i + .5) / strings.length, clamp((box.top + at * box.height) / innerHeight), (Math.random() - .5) * 500, -300 * force, rgb(theme[3][i % 3]).map((c) => c * .5 * force), .002);
  wake();
}
function drawStrings(now, dt) {
  const w = boardBox.width, h = boardBox.height, step = w / strings.length;
  pen.clearRect(0, 0, w, h);
  pen.lineCap = 'round';
  strings.forEach((s, i) => {
    s.phase += dt;
    s.swing *= Math.exp(-dt * 1.9);
    if (s.swing < .004) s.swing = 0;
    const x = (i + .5) * step, thick = 7 - i * .33, bend = calm ? 0 : s.swing * step * .75 * Math.cos(s.phase * (34 + i * 2));
    pen.beginPath();
    pen.moveTo(x, -10);
    pen.quadraticCurveTo(x + bend * 2, h * s.at, x, h + 10);
    pen.lineWidth = thick + s.swing * 5;
    pen.strokeStyle = s.swing > .02 ? theme[3][i % 3] : 'rgb(255 255 255 / .5)';
    pen.stroke();
    if (s.swing > .1) { pen.lineWidth = 2; pen.strokeStyle = '#fff'; pen.stroke(); }
  });
}
let sweepX = null;
board.addEventListener('pointerdown', (e) => {
  startAudio();
  sweepX = e.offsetX;
  pluck(clamp(Math.floor(e.offsetX / boardBox.width * strings.length), 0, strings.length - 1), e.offsetY / boardBox.height);
});
board.addEventListener('pointermove', (e) => {
  const step = boardBox.width / strings.length, a = sweepX ?? e.offsetX, b = e.offsetX;
  strings.forEach((_, i) => {
    const x = (i + .5) * step;
    if ((a < x) !== (b < x)) pluck(i, clamp(e.offsetY / boardBox.height, .1, .9), clamp(Math.abs(b - a) / 60, .35, 1));
  });
  sweepX = b;
});
board.addEventListener('pointerleave', () => { sweepX = null; });
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !boardVisible || e.target.closest('input')) return;
  const i = KEYS.indexOf(e.key.toUpperCase());
  if (i === -1) return;
  startAudio();
  pluck(i * 2);
});

let beatTimer = null, beatStep = 0, beatNext = 0;
function setBeat(on) {
  clearInterval(beatTimer);
  beatTimer = null;
  $('#beat').textContent = on ? 'Stop the beat' : 'Start the beat';
  $('#beat').setAttribute('aria-pressed', on);
  if (!on) return;
  startAudio();
  beatStep = 0;
  beatNext = audio.currentTime + .08;
  const riff = [0, 5, 7, 8, 3, 7, 10, 5];
  // Look slightly ahead, so the beat stays steady.
  beatTimer = setInterval(() => {
    while (beatNext < audio.currentTime + .1) {
      if (beatStep % 4 === 0) sound('sine', 150, 42, .8, .28, beatNext);
      if (beatStep % 4 === 2) sound('square', 6000, 5000, .03, .05, beatNext);
      if (beatStep % 2 === 0 && beatStep % 16 !== 14) pluck(riff[beatStep / 2 % 8], .3 + Math.random() * .4, .55, beatNext);
      beatStep++;
      beatNext += 60 / BEATS_PER_MINUTE / 4;
    }
  }, 40);
}
$('#beat').addEventListener('click', () => setBeat(!beatTimer));
document.addEventListener('visibilitychange', () => { if (document.hidden && beatTimer) setBeat(false); });
new IntersectionObserver(([e]) => {
  boardVisible = e.isIntersecting;
  if (!boardVisible && beatTimer) setBeat(false);
  wake();
}).observe(board);

/* ===== WORK: the cable and its moving pictures ===== */

const stops = [...document.querySelectorAll('.stop')];
const tint = (i) => `var(--p${i % 3})`;
document.querySelectorAll('.blocks b').forEach((b, i) => {
  const [dx, dy, turn] = [[-34, -26, -50], [6, -46, 35], [36, -30, 70], [-38, 26, 60], [-4, 44, -40], [38, 30, -65]][i];
  b.style.cssText = `--b:${tint(i)};--dx:${dx};--dy:${dy};--turn:${turn}`;
});
// One person in the middle, then rings of people around them.
[1, 6, 12, 18].forEach((count, ring) => {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2 + ring * .4, dot = document.createElement('i');
    dot.style.cssText = `--b:${ring ? tint(ring + i) : '#fff'};--ring:${ring ? ring * .9 + i / count * .6 : -1};--x:${(Math.cos(a) * ring * 170).toFixed(1)}%;--y:${(Math.sin(a) * ring * 170).toFixed(1)}%`;
    $('#team').append(dot);
  }
});
// Repetitive tasks, picked up by software one after another.
for (let i = 0; i < 160; i++) {
  const task = document.createElement('i');
  task.style.cssText = `--b:${tint(i * 7 % 11)};--wait:${(i % 20 / 20 * 7 + Math.random()).toFixed(2)}`;
  $('#tasks').append(task);
}
for (let i = 0; i < 12; i++) {
  const step = document.createElement('i');
  step.style.cssText = `--b:${tint(i)};--wait:${i}`;
  $('#steps').append(step);
}
$('#track').style.setProperty('--stops', stops.length);

let cableY = () => 0, trackWidth = 0;
function layCable() {
  if (calm) return;
  trackWidth = $('#track').offsetWidth;
  const h = $('#window').offsetHeight;
  cableY = (x) => h * (.88 + .055 * Math.sin(x / trackWidth * Math.PI * 1.75 * stops.length + .6));
  let d = '';
  for (let x = 0; x <= trackWidth; x += 16) d += `${d ? 'L' : 'M'}${x} ${cableY(x).toFixed(1)}`;
  document.querySelectorAll('#cable path').forEach((p) => p.setAttribute('d', d));
}
let workAt = -1;
function drawWork() {
  if (calm) return;
  const box = $('#work').getBoundingClientRect();
  if (box.top > innerHeight || box.bottom < 0) return;
  if (box.top === workAt) return;
  workAt = box.top;
  const p = clamp(-box.top / (box.height - innerHeight)), legs = stops.length - 1;
  // Rest a little at each stop before moving on.
  const along = Math.min(p * 1.1, 1) * legs, leg = Math.min(Math.floor(along), legs - 1);
  const eased = clamp((along - leg - .28) / .66), at = (leg + eased * eased * (3 - 2 * eased)) / legs;
  const w = innerWidth, shift = at * (trackWidth - w), x = shift + w * (.08 + .84 * p);
  $('#track').style.transform = `translate3d(${-shift}px,0,0)`;
  $('#cable .lit').style.clipPath = `inset(-50px ${trackWidth - x}px -50px -50px)`;
  $('#packet').style.transform = `translate(${x}px,${cableY(x)}px)`;
  // How far each picture has come together: it starts as the stop slides in.
  const place = box.top > 0 ? -box.top / innerHeight : at * legs;
  stops.forEach((s, i) => { const q = clamp((place - i + .72) / .72); s.style.setProperty('--q', (1 - Math.pow(1 - q, 2)).toFixed(3)); });
  if (Paint.ok && box.top <= 0 && p < 1) Paint.splat((x - shift) / w, cableY(x) / innerHeight, -260, (Math.random() - .5) * 260, nextColour(.14), .0012);
}

/* ===== THE LOOP ===== */

let running = false, before = 0, slow = 0, frames = 0, idle = 0, half = false, skip = false;
function wake() {
  if (running || document.hidden) return;
  running = true;
  before = performance.now();
  requestAnimationFrame(frame);
}
function frame(now) {
  const real = now - before, dt = clamp(real / 1000, .001, .033);
  before = now;
  const alone = now - pointer.seen > 2500, t = now / 1000;

  // On slow devices, use less detail, then draw the paint every other frame.
  if (frames++ > 30) slow += real > 26 ? 1 : -1;
  if (slow > 40) { slow = 0; frames = 0; if (!Paint.lighter?.()) half = true; }
  slow = Math.max(0, slow);

  if (!calm) {
    if (alone && portrait.el.getBoundingClientRect().bottom > 0) {
      // Nobody is moving, so paint by itself.
      const x = .5 + .36 * Math.sin(t * .9), y = .42 + .2 * Math.sin(t * 1.7);
      const vx = Math.cos(t * .9), vy = Math.cos(t * 1.7);
      if (Paint.ok) Paint.splat(x, y, vx * 330, vy * 260, nextColour(.09), .0022);
      if (portrait.ready && now - portrait.ready > 900) {
        idle += dt;
        const c = idle % 5.5;
        if (c < 1.5) portrait.add(150 + 480 * c / 1.5, 270 + 130 * Math.sin(c * 4.2), 88);
      }
    }
    const lx = alone ? innerWidth * (.5 + .5 * Math.sin(t * .8)) : pointer.x;
    lines.forEach((s) => {
      const y = alone ? s.el.getBoundingClientRect().top + s.size / 2 : pointer.y;
      s.draw(lx, y, 1 - Math.exp(-dt * 7));
    });
    const gone = clamp(scrollY / innerHeight);
    if (gone < 1) {
      const side = innerWidth >= 1100 ? .22 : .12;
      first.el.style.transform = `translateX(${-gone * innerWidth * side}px)`;
      last.el.style.transform = `translateX(${gone * innerWidth * side}px)`;
    }
    Paint.strength = .92 - gone * .4;
    const ground = rgb(theme[1]);
    Paint.ground = Paint.ground.map((c, i) => c + (ground[i] - c) * (1 - Math.exp(-dt * 6)));
    drawWork();
    skip = half && !skip;
    if (Paint.ok && !skip) Paint.step(half ? dt * 2 : dt);
  }
  portrait.draw(dt);
  if (boardVisible) drawStrings(now, dt);

  const busy = !calm || portrait.dirty || boardVisible && strings.some((s) => s.swing);
  if (busy && !document.hidden) requestAnimationFrame(frame); else running = false;
}
document.addEventListener('visibilitychange', wake);

// For people who prefer less motion: one still painting.
function stillPaint() {
  if (!Paint.ok) return;
  Paint.ground = rgb(theme[1]);
  Paint.strength = .5;
  for (let i = 0; i < 9; i++) Paint.splat(.1 + i * .1, .3 + .3 * Math.sin(i * 2), Math.cos(i * 3) * 500, Math.sin(i * 5) * 500, nextColour(.5), .006);
  for (let i = 0; i < 45; i++) Paint.step(.016);
}

let sizeBefore = '';
function resize() {
  const size = innerWidth + 'x' + innerHeight;
  boardBox = { width: board.clientWidth, height: board.clientHeight };
  const sharp = Math.min(devicePixelRatio || 1, 2);
  board.width = boardBox.width * sharp; board.height = boardBox.height * sharp;
  pen.setTransform(sharp, 0, 0, sharp, 0, 0);
  if (size !== sizeBefore && Paint.ok) Paint.resize();
  sizeBefore = size;
  layout();
  layCable();
  workAt = null;
  drawStrings(0, 0);
  if (calm) stillPaint();
  wake();
}
addEventListener('resize', resize);
setTheme(THEMES[0]);
setSwirl();
resize();
document.fonts.load('900 20px Anybody', 'ISHANOV').then(() => { lines.forEach((s) => s.measure()); resize(); });
