/* ===== SETTINGS: safe to change ===== */

// Each colour repaints the whole site. Keep them light enough
// for dark text to be readable on top.
const COLOURS = [
  { name: 'Red', main: '#ee3a2c' },
  { name: 'Yellow', main: '#ffc21a' },
  { name: 'Blue', main: '#4db8ff' },
  { name: 'Pink', main: '#ff7ac0' },
  { name: 'Green', main: '#34cf87' },
];

// Bars in the music section: the key to press and the pitch in hertz.
const NOTES = [
  ['A', 220.0], ['S', 261.63], ['D', 293.66], ['F', 329.63],
  ['G', 392.0], ['H', 440.0], ['J', 523.25], ['K', 587.33],
];

const BEATS_PER_MINUTE = 104;

/* ===== SMALL HELPERS ===== */

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;
root.classList.add('js');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DARK = '#1a1a1a';

// Mix a colour with white. amount 0 = the colour, 1 = white.
function tint(hex, amount) {
  const part = (i) => parseInt(hex.slice(i, i + 2), 16);
  const mix = (v) => Math.round(v + (255 - v) * amount);
  return `rgb(${mix(part(1))}, ${mix(part(3))}, ${mix(part(5))})`;
}

// Match a canvas to its size on screen, so it stays sharp.
function fit(canvas) {
  const scale = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  const pen = canvas.getContext('2d');
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  return { pen, w, h };
}

// Keep track of which parts are on screen, so nothing runs unseen.
const visible = new Set();
const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id);
  wake();
});

/* ===== THE STAR ===== */

const star = { size: calm ? 1 : 0, speed: 0, charge: 0, held: false, spikes: 22, energy: .35, turn: 0 };
const pointer = { x: 0, y: 0, near: 0, inside: false };
let colour = 0;
let shards = [];
let wave = null;

function drawStar(pen, x, y, radius, main, time, lean) {
  const layers = [[1, .5, 1, .22], [.84, .43, .82, .45], [.64, .34, .64, .72]];
  layers.forEach(([reach, inner, share, light], layer) => {
    const count = Math.max(5, Math.round(star.spikes * share));
    pen.beginPath();
    for (let i = 0; i < count * 2; i++) {
      const angle = Math.PI * i / count + star.turn * (layer % 2 ? -1 : 1) + layer;
      let r = inner;
      if (i % 2 === 0) {
        const uneven = .78 + .22 * Math.abs(Math.sin(i * 12.9 + layer * 4));
        const wobble = Math.sin(time * (2 + star.energy * 5) + i * 2.1) * star.energy * .2;
        r = reach * (uneven + wobble);
        if (lean) {
          // Spikes that point at the visitor's pointer reach towards it.
          const gap = Math.atan2(Math.sin(angle - lean.angle), Math.cos(angle - lean.angle));
          r += .4 * lean.pull * Math.exp(-gap * gap * 7);
        }
      }
      pen.lineTo(x + Math.cos(angle) * r * radius, y + Math.sin(angle) * r * radius);
    }
    pen.closePath();
    pen.fillStyle = tint(main, light);
    pen.fill();
  });
  const glow = pen.createRadialGradient(x, y, radius * .1, x, y, radius * .33);
  glow.addColorStop(.3, '#fff');
  glow.addColorStop(1, tint(main, .72));
  pen.fillStyle = glow;
  pen.beginPath();
  pen.arc(x, y, radius * .33, 0, 7);
  pen.fill();
}

function starPlace(w, h) {
  return { x: w / 2, y: h * .47, r: Math.min(w * .56, h * .66) };
}

function paint(index) {
  colour = index;
  const main = COLOURS[index].main;
  root.style.setProperty('--main', main);
  root.style.setProperty('--second', COLOURS[(index + 1) % COLOURS.length].main);
  document.querySelectorAll('#swatches button').forEach((b, i) => b.setAttribute('aria-pressed', i === index));
}

function explode(power) {
  const next = (colour + 1) % COLOURS.length;
  if (calm) { paint(next); wake(); return; }
  const { w, h } = fit($('#star'));
  const at = starPlace(w, h);
  for (let i = 0; i < 50 + 110 * power; i++) {
    const angle = Math.random() * 7, push = (250 + Math.random() * 900) * (.6 + power);
    shards.push({
      x: at.x, y: at.y, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push,
      size: 8 + Math.random() * 38, spin: Math.random() * 7, rate: Math.random() * 14 - 7,
      life: 1, shade: tint(COLOURS[next].main, Math.random()),
    });
  }
  shards = shards.slice(-320);
  wave = { r: 0, speed: 1100 + 900 * power, from: wave ? wave.from : COLOURS[colour].main };
  paint(next);
  star.size = .05;
  star.speed = 0;
  star.charge = 0;
  wake();
}

function drawHero(time, dt) {
  const { pen, w, h } = fit($('#star'));
  const at = starPlace(w, h);
  const main = COLOURS[colour].main;

  // The new colour spreads out from the star as a shockwave.
  pen.fillStyle = wave ? wave.from : main;
  pen.fillRect(0, 0, w, h);
  if (wave) {
    wave.r += wave.speed * dt;
    pen.fillStyle = main;
    pen.beginPath();
    pen.arc(at.x, at.y, wave.r, 0, 7);
    pen.fill();
    if (wave.r > Math.hypot(w, h)) wave = null;
  }

  // Holding squeezes the star. Letting go sets it off.
  if (star.held) star.charge = Math.min(1, star.charge + dt / 1.1);
  const target = 1 - star.charge * .6;
  if (!calm) {
    star.speed += ((target - star.size) * 90 - star.speed * 9) * dt;
    star.size = Math.max(.02, star.size + star.speed * dt);
    star.turn += dt * (.05 + star.energy * .25 + star.charge * 3);
  }
  const shake = star.charge * 9;
  const x = at.x + (Math.random() - .5) * shake, y = at.y + (Math.random() - .5) * shake;

  pointer.near += ((pointer.inside ? 1 : 0) - pointer.near) * Math.min(1, dt * 6);
  const lean = { angle: Math.atan2(pointer.y - at.y, pointer.x - at.x), pull: pointer.near };
  drawStar(pen, x, y, at.r * star.size, main, time, lean);

  shards = shards.filter((s) => s.life > 0);
  for (const s of shards) {
    s.life -= dt * .7;
    s.vy += 500 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.spin += s.rate * dt;
    pen.save();
    pen.translate(s.x, s.y);
    pen.rotate(s.spin);
    pen.scale(Math.max(0, s.life), Math.max(0, s.life));
    pen.fillStyle = s.shade;
    pen.beginPath();
    pen.moveTo(0, -s.size);
    pen.lineTo(s.size * .35, s.size * .5);
    pen.lineTo(-s.size * .35, s.size * .5);
    pen.fill();
    pen.restore();
  }
}

function drawMini(time) {
  const { pen, w, h } = fit($('#mini'));
  pen.clearRect(0, 0, w, h);
  drawStar(pen, w / 2, h / 2, Math.min(w, h) * .47, COLOURS[colour].main, time);
}

const hero = $('#star');
hero.addEventListener('pointermove', (e) => {
  const box = hero.getBoundingClientRect();
  pointer.x = e.clientX - box.left;
  pointer.y = e.clientY - box.top;
  pointer.inside = true;
});
hero.addEventListener('pointerleave', () => { pointer.inside = false; });
hero.addEventListener('pointerdown', (e) => { if (e.button === 0) { star.held = true; wake(); } });
addEventListener('pointerup', () => {
  if (!star.held) return;
  star.held = false;
  explode(star.charge);
});
addEventListener('pointercancel', () => { star.held = false; star.charge = 0; pointer.inside = false; });
hero.addEventListener('contextmenu', (e) => e.preventDefault());
$('#explode').addEventListener('click', () => explode(.8));

/* ===== COLOUR AND SHAPE CONTROLS ===== */

COLOURS.forEach((c, i) => {
  const b = document.createElement('button');
  b.style.background = c.main;
  b.setAttribute('aria-label', c.name);
  b.addEventListener('click', () => { wave = null; paint(i); wake(); });
  $('#swatches').append(b);
});
$('#spikes').addEventListener('input', (e) => { star.spikes = +e.target.value; wake(); });
$('#energy').addEventListener('input', (e) => { star.energy = e.target.value / 100; wake(); });

/* ===== FOLLOW A REQUEST ===== */

const TRIP = [
  { path: '#toDns', stop: '#browser' },
  { path: '#toDns', stop: '#dns', back: true },
  { path: '#toServer', stop: '#browser' },
  { path: '#toServer', stop: '#server', back: true },
  { stop: '#browser' },
];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function sendRequest() {
  const button = $('#send'), packet = $('#packet'), steps = document.querySelectorAll('#steps li');
  button.disabled = true;
  button.textContent = 'On its way';
  $('#page').classList.remove('on');
  for (let n = 0; n < TRIP.length; n++) {
    const { path, stop, back } = TRIP[n];
    steps.forEach((s, i) => s.classList.toggle('on', i === n));
    document.querySelectorAll('.stop').forEach((s) => s.classList.toggle('on', '#' + s.id === stop));
    if (!path) { $('#page').classList.add('on'); await pause(1600); break; }
    const line = $(path), length = line.getTotalLength();
    line.style.opacity = 1;
    packet.style.opacity = 1;
    line.style.strokeDasharray = length;
    const start = performance.now(), time = calm ? 1 : 1500;
    await new Promise((done) => {
      (function move(now) {
        const t = Math.min(1, Math.max(0, (now - start) / time));
        const ease = t * t * (3 - 2 * t), along = back ? 1 - ease : ease;
        const p = line.getPointAtLength(length * along);
        packet.setAttribute('cx', p.x);
        packet.setAttribute('cy', p.y);
        line.style.strokeDashoffset = length * (1 - along);
        t < 1 ? requestAnimationFrame(move) : done();
      })(start);
    });
    line.style.opacity = back ? 0 : 1;
    packet.style.opacity = 0;
    await pause(calm ? 1800 : 700);
  }
  document.querySelectorAll('.stop, #steps li').forEach((s) => s.classList.remove('on'));
  button.disabled = false;
  button.textContent = 'Send it again';
}
$('#send').addEventListener('click', sendRequest);

/* ===== MUSIC ===== */

let audio, output, listener;

// Browsers only allow sound after a click, tap or key press.
function startAudio() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    output = audio.createDynamicsCompressor();
    listener = audio.createAnalyser();
    listener.fftSize = 1024;
    output.connect(listener);
    listener.connect(audio.destination);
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
  fade.gain.exponentialRampToValueAtTime(volume, when + .008);
  fade.gain.exponentialRampToValueAtTime(.0001, when + length);
  tone.connect(fade).connect(output);
  tone.start(when);
  tone.stop(when + length + .05);
}

const bars = NOTES.map(([key, pitch], i) => {
  const b = document.createElement('button');
  b.textContent = key;
  b.setAttribute('aria-label', `Play note ${i + 1}`);
  b.style.height = 40 + i * 5 + '%';
  b.addEventListener('animationend', () => b.classList.remove('hit'));
  b.addEventListener('click', (e) => { if (e.detail === 0) play(i); }); // Enter or Space
  $('#bars').append(b);
  return b;
});

function play(i) {
  startAudio();
  const pitch = NOTES[i][1];
  sound('triangle', pitch, pitch, .35, 1.1);
  sound('sine', pitch * 2, pitch * 2, .12, .6);
  bars[i].classList.remove('hit');
  void bars[i].offsetWidth; // restarts the animation
  bars[i].classList.add('hit');
  wake();
}

let lastBar = -1;
function slide(e) {
  const i = bars.indexOf(document.elementFromPoint(e.clientX, e.clientY));
  if (i !== -1 && i !== lastBar) play(i);
  lastBar = i;
}
$('#bars').addEventListener('pointerdown', (e) => {
  if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
  lastBar = -1;
  slide(e);
});
$('#bars').addEventListener('pointermove', (e) => { if (e.buttons) slide(e); });

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !visible.has('wave')) return;
  const i = NOTES.findIndex(([key]) => key === e.key.toUpperCase());
  if (i !== -1) play(i);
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
  // Look slightly ahead, so the beat stays steady.
  beatTimer = setInterval(() => {
    while (beatNext < audio.currentTime + .15) {
      if (beatStep % 4 === 0) sound('sine', 150, 42, .8, .28, beatNext);
      if (beatStep % 4 === 2) sound('square', 6000, 5000, .03, .05, beatNext);
      if (beatStep % 8 === 6) sound('triangle', 110, 110, .3, .3, beatNext);
      beatStep++;
      beatNext += 60 / BEATS_PER_MINUTE / 4;
    }
  }, 40);
  wake();
}
$('#beat').addEventListener('click', () => setBeat(!beatTimer));
document.addEventListener('visibilitychange', () => { if (document.hidden && beatTimer) setBeat(false); });

const samples = new Uint8Array(512);
function drawWave() {
  const { pen, w, h } = fit($('#wave'));
  pen.clearRect(0, 0, w, h);
  if (listener) listener.getByteTimeDomainData(samples); else samples.fill(128);
  pen.beginPath();
  for (let i = 0; i < 256; i++) pen.lineTo(i / 255 * w, h / 2 + (samples[i] - 128) / 128 * h * .8);
  pen.strokeStyle = DARK;
  pen.lineWidth = 5;
  pen.lineJoin = 'round';
  pen.stroke();
}

/* ===== THE LOOP: draws only what is on screen ===== */

let running = false, before = 0;
function wake() {
  if (running) return;
  running = true;
  before = performance.now();
  requestAnimationFrame(frame);
}
function frame(now) {
  const dt = Math.min(.033, Math.max(0, (now - before) / 1000));
  before = now;
  if (visible.has('star')) drawHero(calm ? 0 : now / 1000, dt);
  if (visible.has('mini')) drawMini(calm ? 0 : now / 1000);
  if (visible.has('wave')) drawWave();
  const soundOn = audio && visible.has('wave');
  if (visible.size && (!calm || soundOn || star.held)) requestAnimationFrame(frame);
  else running = false;
}

paint(0);
['#star', '#mini', '#wave'].forEach((id) => watcher.observe($(id)));
addEventListener('resize', wake);
