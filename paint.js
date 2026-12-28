/* THE MOVING PAINT
   A small fluid simulation that runs on the graphics chip. Each step it
   moves the paint along with the flow, adds swirl, then removes pressure so
   that the flow curls instead of spreading out. script.js uses it through
   Paint.splat(...) and the settings below. If a device can't run it, the
   page simply keeps its plain background colour. */

const Paint = (() => {
  const canvas = document.getElementById('paint');
  const api = { ok: false, swirl: 14, strength: 1, ground: [.17, .04, .1], splat() {}, step() {}, resize() {} };
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { canvas.remove(); return api; }

  const vertex = `#version 300 es
    in vec2 p; out vec2 uv;
    void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const head = `#version 300 es
    precision highp float; precision highp sampler2D;
    in vec2 uv; out vec4 o; uniform vec2 px; uniform sampler2D a, b;`;
  const programs = {};
  function program(name, body) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, head + body]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n] = gl.getUniformLocation(p, n);
    }
    programs[name] = { p, u };
  }
  // a is the thing being changed; b is usually the flow.
  program('move', `uniform float dt, fade;
    void main() { o = texture(a, uv - dt * texture(b, uv).xy * px) / (1. + fade * dt); }`);
  program('splat', `uniform vec2 at; uniform vec3 add; uniform float size, aspect;
    void main() { vec2 d = uv - at; d.x *= aspect; o = vec4(texture(a, uv).xyz + exp(-dot(d, d) / size) * add, 1.); }`);
  program('curl', `void main() {
    float l = texture(b, uv - vec2(px.x, 0)).y, r = texture(b, uv + vec2(px.x, 0)).y;
    float d = texture(b, uv - vec2(0, px.y)).x, t = texture(b, uv + vec2(0, px.y)).x;
    o = vec4(.5 * (r - l - t + d)); }`);
  program('swirl', `uniform float dt, amount; void main() {
    float l = texture(a, uv - vec2(px.x, 0)).x, r = texture(a, uv + vec2(px.x, 0)).x;
    float d = texture(a, uv - vec2(0, px.y)).x, t = texture(a, uv + vec2(0, px.y)).x, c = texture(a, uv).x;
    vec2 f = vec2(abs(t) - abs(d), abs(l) - abs(r)); f = f / (length(f) + 1e-4) * amount * c;
    o = vec4(clamp(texture(b, uv).xy + f * dt, -900., 900.), 0, 1); }`);
  program('spread', `void main() {
    float l = texture(b, uv - vec2(px.x, 0)).x, r = texture(b, uv + vec2(px.x, 0)).x;
    float d = texture(b, uv - vec2(0, px.y)).y, t = texture(b, uv + vec2(0, px.y)).y;
    vec2 c = texture(b, uv).xy;
    if (uv.x < px.x) l = -c.x; if (uv.x > 1. - px.x) r = -c.x;
    if (uv.y < px.y) d = -c.y; if (uv.y > 1. - px.y) t = -c.y;
    o = vec4(.5 * (r - l + t - d)); }`);
  program('pressure', `void main() {
    o = vec4((texture(a, uv - vec2(px.x, 0)).x + texture(a, uv + vec2(px.x, 0)).x
      + texture(a, uv - vec2(0, px.y)).x + texture(a, uv + vec2(0, px.y)).x - texture(b, uv).x) * .25); }`);
  program('settle', `void main() {
    vec2 g = vec2(texture(a, uv + vec2(px.x, 0)).x - texture(a, uv - vec2(px.x, 0)).x,
      texture(a, uv + vec2(0, px.y)).x - texture(a, uv - vec2(0, px.y)).x);
    o = vec4(texture(b, uv).xy - .5 * g, 0, 1); }`);
  program('show', `uniform vec3 ground; uniform float strength; void main() {
    vec3 c = max(texture(a, uv).rgb, 0.);
    float m = max(c.r, max(c.g, c.b)), k = 1. - exp(-m * 1.5);
    vec3 col = mix(ground, c / (m + 1e-4), k * strength);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5;
    o = vec4(col + grain * .012, 1.); }`);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function surface(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); } };
  }
  const pair = (w, h) => ({ now: surface(w, h), next: surface(w, h), w, h, swap() { [this.now, this.next] = [this.next, this.now]; }, free() { this.now.free(); this.next.free(); } });

  let flow, dye, push, curl, spread, aspect = 1, detail = innerWidth < 700 ? 320 : 512;
  function run(name, target, a, b, values = {}) {
    const { p, u } = programs[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
    gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height);
    if (a) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(u.a, 0); }
    if (b) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t); gl.uniform1i(u.b, 1); }
    if (u.px) gl.uniform2f(u.px, 1 / flow.w, 1 / flow.h);
    for (const k in values) if (u[k]) { const v = values[k]; v.length ? gl[`uniform${v.length}fv`](u[k], v) : gl.uniform1f(u[k], v); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  api.resize = () => {
    aspect = innerWidth / innerHeight;
    canvas.width = Math.round(innerWidth * .6); canvas.height = Math.round(innerHeight * .6);
    const size = (n) => aspect > 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)];
    const old = dye, [w, h] = size(110), [dw, dh] = size(detail);
    if (old && old.w === dw && old.h === dh) return;
    [flow, push, curl, spread].forEach((s) => s && s.free());
    flow = pair(w, h); push = pair(w, h); curl = surface(w, h); spread = surface(w, h); dye = pair(dw, dh);
    if (old) { run('move', dye.now, old.now, flow.now, { dt: 0, fade: 0 }); old.free(); }
  };
  api.lighter = () => { if (detail > 200) { detail = Math.round(detail * .6); api.resize(); return true; } return false; };

  // x and y are positions in the window, from 0 to 1. dx and dy push the paint.
  api.splat = (x, y, dx, dy, colour, size = .0025) => {
    const at = [x, 1 - y], s = { at, size, aspect };
    run('splat', flow.next, flow.now, null, { ...s, add: [dx, -dy, 0] }); flow.swap();
    if (colour) { run('splat', dye.next, dye.now, null, { ...s, add: colour }); dye.swap(); }
  };
  api.step = (dt) => {
    run('curl', curl, null, flow.now);
    run('swirl', flow.next, curl, flow.now, { dt, amount: api.swirl }); flow.swap();
    run('spread', spread, null, flow.now);
    for (let i = 0; i < 16; i++) { run('pressure', push.next, push.now, spread); push.swap(); }
    run('settle', flow.next, push.now, flow.now); flow.swap();
    run('move', flow.next, flow.now, flow.now, { dt, fade: .35 }); flow.swap();
    run('move', dye.next, dye.now, flow.now, { dt, fade: .55 }); dye.swap();
    run('show', null, dye.now, null, { ground: api.ground, strength: api.strength });
  };
  canvas.addEventListener('webglcontextlost', () => { api.ok = false; canvas.remove(); });
  try { api.resize(); api.ok = true; } catch (e) { canvas.remove(); }
  return api;
})();
