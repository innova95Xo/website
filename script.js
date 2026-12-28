/* ===== SHARED PARTS ===== */

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
root.classList.add('js');
if (!calm) root.classList.add('moves');

// The colours come from the top of style.css, so they are set in one place.
const colour = (name) => getComputedStyle(root).getPropertyValue(name).trim();
const GROUND = colour('--ground'), HOT = colour('--hot'), COLOURS = ['--p0', '--p1', '--p2'].map(colour);

const pointer = { x: -9999, y: -9999, seen: -9999 };
let colourTurn = 0;
const nextColour = (amount) => rgb(COLOURS[colourTurn++ % 3]).map((c) => c * amount);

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

// The name is only on the home page. The big LinkedIn link is on every page.
const first = $('#first') && new Stretch($('#first')), last = $('#last') && new Stretch($('#last')), big = new Stretch($('#linkedin'));
const lines = [first, last, big].filter(Boolean);

function layout() {
  const gap = parseFloat(getComputedStyle($('footer')).paddingLeft), wide = innerWidth - gap * 2;
  if (first && innerWidth >= 1100) {
    // The two names sit either side of the head, tucked slightly behind it.
    const head = $('#portrait').offsetHeight * .48, line = (wide - head) / 2;
    const size = Math.min(line / first.total(66), line / last.total(66), innerHeight * .5);
    first.fit(line, size); last.fit(line, size);
  } else if (first) {
    first.fit(wide, wide / first.total(88)); last.fit(wide, wide / last.total(88));
  }
  big.fit(wide, Math.min(wide / big.total(80), innerHeight * .42));
}

/* ===== PORTRAIT (home page only) =====
   The pointer leaves round blobs. Inside the blobs you see the drawing,
   outside them the photo. */

const portrait = $('#portrait') && { el: $('#portrait'), blobs: [], all: 0, target: 0, dirty: true };
if (portrait) {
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
    pen.fillStyle = HOT;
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
/* ===== POINTER ===== */

addEventListener('pointermove', (e) => {
  const dx = clamp(e.clientX - pointer.x, -90, 90), dy = clamp(e.clientY - pointer.y, -90, 90), fresh = pointer.x > -999;
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = performance.now();
  if (calm) return;
  if (fresh && Paint.ok) Paint.splat(e.clientX / innerWidth, e.clientY / innerHeight, dx * 11, dy * 11, nextColour(clamp(Math.hypot(dx, dy) / 90, 0, .4)), .0016);
  if (portrait && e.clientY < portrait.el.getBoundingClientRect().bottom) {
    const [x, y] = portrait.at(e.clientX, e.clientY);
    if (x > -60 && x < 860 && y > -60 && y < 750) portrait.add(x, y);
  }
}, { passive: true });
addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY;
  if (!e.target.closest('button, a')) burst(e.clientX, e.clientY, .55);
});
document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });

/* ===== TIMELINE (work page only): moving pictures, cable and filters ===== */

const jobs = [...document.querySelectorAll('.job')], jobLinks = [...document.querySelectorAll('#stops a')];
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
    $('#team')?.append(dot);
  }
});
// Repetitive tasks, picked up by software one after another.
for (let i = 0; i < 160; i++) {
  const task = document.createElement('i');
  task.style.cssText = `--b:${tint(i * 7 % 11)};--wait:${(i % 20 / 20 * 7 + Math.random()).toFixed(2)}`;
  $('#tasks')?.append(task);
}
for (let i = 0; i < 12; i++) {
  const step = document.createElement('i');
  step.style.cssText = `--b:${tint(i)};--wait:${i}`;
  $('#chain')?.append(step);
}

let cableX = () => 0, places = [], jobNow = -1, jobsAt = -1;
function layCable() {
  const box = $('#jobs');
  if (!box) return;
  const tall = box.offsetHeight, wide = box.offsetWidth;
  places = jobs.map((j) => ({ top: j.offsetTop, tall: j.offsetHeight }));
  if (calm) return;
  const narrow = innerWidth <= 760, middle = narrow ? 24 : wide / 2, sway = narrow ? 7 : wide * .032;
  cableX = (y) => middle + sway * Math.sin(y / (narrow ? 130 : 260));
  let d = '';
  for (let y = 0; y <= tall; y += 14) d += `${d ? 'L' : 'M'}${cableX(y).toFixed(1)} ${y}`;
  document.querySelectorAll('#cable path').forEach((p) => p.setAttribute('d', d));
  jobsAt = -1;
}
function drawTimeline() {
  if (!jobs.length) return;
  const box = $('#jobs').getBoundingClientRect();
  if (box.top > innerHeight || box.bottom < 0 || box.top === jobsAt) return;
  jobsAt = box.top;
  const y = clamp(innerHeight * .55 - box.top, 0, box.height), x = cableX(y);
  if (!calm) {
    $('#cable .lit').style.clipPath = `inset(-20px -20px ${box.height - y}px -20px)`;
    $('#packet').style.transform = `translate(${x}px,${y}px)`;
    if (Paint.ok && y > 0 && y < box.height) Paint.splat(x / innerWidth, (y + box.top) / innerHeight, (Math.random() - .5) * 260, -240, nextColour(.13), .0012);
    // How far each job's picture has come together.
    places.forEach((p, i) => {
      const q = clamp((innerHeight - box.top - p.top - 160) / (innerHeight * .6));
      jobs[i].style.setProperty('--q', (1 - Math.pow(1 - q, 2)).toFixed(3));
    });
  }
  let now = 0;
  places.forEach((p, i) => { if (p.top < y) now = i; });
  if (now === jobNow) return;
  jobNow = now;
  jobLinks.forEach((a, i) => (i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  const bar = $('#stops'), link = jobLinks[now];
  bar.scrollTo({ left: link.offsetLeft - bar.clientWidth / 2 + link.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' });
}
// Each line slides in as it arrives.
const arrive = new IntersectionObserver((list) => list.forEach((e) => {
  e.target.classList.toggle('on', e.isIntersecting || e.boundingClientRect.top < innerHeight / 2);
}), { rootMargin: '0px 0px -14% 0px' });
document.querySelectorAll('.duties li').forEach((li) => arrive.observe(li));
if (jobs.length) new ResizeObserver(layCable).observe($('#jobs'));

// Filter buttons light up one kind of work across every job.
document.querySelectorAll('#kinds button').forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  document.querySelectorAll('#kinds button').forEach((o) => o.setAttribute('aria-pressed', on && o === b));
  $('#timeline').classList.toggle('picking', on);
  document.querySelectorAll('.duties li').forEach((li) => li.classList.toggle('match', on && li.dataset.kind.split(' ').includes(b.dataset.kind)));
  const box = b.getBoundingClientRect();
  burst(box.left + box.width / 2, box.top + box.height / 2, .7);
}));

/* ===== RELEASES: open one in the Spotify player ===== */

document.querySelectorAll('#releases button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#releases button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  const player = $('#player iframe');
  if (player) player.src = `https://open.spotify.com/embed/album/${b.dataset.album}?theme=0`;
}));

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
    if (alone && (!portrait || portrait.el.getBoundingClientRect().bottom > 0)) {
      // Nobody is moving, so paint by itself.
      const x = .5 + .36 * Math.sin(t * .9), y = .42 + .2 * Math.sin(t * 1.7);
      const vx = Math.cos(t * .9), vy = Math.cos(t * 1.7);
      if (Paint.ok) Paint.splat(x, y, vx * 330, vy * 260, nextColour(.09), .0022);
      if (portrait?.ready && now - portrait.ready > 900) {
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
    // The paint is strongest behind the name and calmer behind text.
    const gone = first ? clamp(scrollY / innerHeight) : 1;
    if (gone < 1) {
      const side = innerWidth >= 1100 ? .22 : .12;
      first.el.style.transform = `translateX(${-gone * innerWidth * side}px)`;
      last.el.style.transform = `translateX(${gone * innerWidth * side}px)`;
    }
    Paint.strength = .92 - gone * .4;
    skip = half && !skip;
    if (Paint.ok && !skip) Paint.step(half ? dt * 2 : dt);
  }
  drawTimeline();
  portrait?.draw(dt);

  if (!calm && !document.hidden) requestAnimationFrame(frame); else running = false;
}
document.addEventListener('visibilitychange', wake);

// For people who prefer less motion: one still painting.
function stillPaint() {
  if (!Paint.ok) return;
  Paint.strength = .5;
  for (let i = 0; i < 9; i++) Paint.splat(.1 + i * .1, .3 + .3 * Math.sin(i * 2), Math.cos(i * 3) * 500, Math.sin(i * 5) * 500, nextColour(.5), .006);
  for (let i = 0; i < 45; i++) Paint.step(.016);
}

let sizeBefore = '';
function resize() {
  const size = innerWidth + 'x' + innerHeight;
  if (size !== sizeBefore && Paint.ok) Paint.resize();
  sizeBefore = size;
  layout();
  layCable();
  if (calm) stillPaint();
  wake();
}
addEventListener('resize', resize);
if (calm) addEventListener('scroll', drawTimeline, { passive: true });
Paint.ground = rgb(GROUND);
Paint.swirl = 15;
resize();
document.fonts.load('900 20px Anybody', 'ISHANOVLKED').then(() => { lines.forEach((s) => s.measure()); resize(); });
