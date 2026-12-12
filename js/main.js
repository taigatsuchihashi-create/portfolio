// Sumi-ryu room (prototype). Three.js r187 via importmap. Work notes in English, UI text in Japanese.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { Sound } from './audio.js';
import LG from './lantern_glyphs.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);

function fail(msg) {
  const m = $('#fb-msg');
  if (m && msg) m.textContent = msg;
  // sho-proto: while the brush is still writing, the plain list waits; the opening shows it when it ends
  if (window.__sho && window.__sho.phase !== 'done') { window.__ryuFailPending = true; return; }
  root.classList.add('no-gl');
}

function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

// sho-proto: the room is built while the brush writes, in slices between frames (each section of boot() yields), so
// it is ready before the ink reaches the water and the brush never waits on it
const bootLog = [];
window.__ryuBootLog = bootLog;
let bootT = performance.now();
const __Y = (name) => {
  const n = performance.now(); bootLog.push([name, Math.round(bootT), Math.round(n - bootT)]);
  const go = () => { bootT = performance.now(); };
  return (window.scheduler && scheduler.yield) ? scheduler.yield().then(go) : new Promise((r) => setTimeout(() => { go(); r(); }, 0));
};
async function start() {
  window.__ryuLoading = true;   // (w73) the module is running: the 4 s backstop in index.html stands down (boot errors call fail())
  if (!hasWebGL2()) {
    fail('この端末では3D表示（WebGL2）が使えないため、一覧を表示しています。ここから各作品へ進めます。');
  } else {
    try { await boot(); } catch (e) {
      console.warn('[ryu] boot failed', e);
      fail('3D表示を始められなかったため、一覧を表示しています。ここから各作品へ進めます。');
    }
  }
  window.__ryuReady = true;
}
start();   // sho-proto: index.html imports this module when the opening says (see opening.js)

async function boot() {
  // ---------------------------------------------------------------- constants
  const SECTIONS = [
    { id: 'kikaku', k: '企', label: '企画', note: 329.63 },   // miyako-bushi: E F A B
    { id: 'dougu', k: '器', label: '道具', note: 349.23 },
    { id: 'bunseki', k: '析', label: '分析', note: 440.0 },
    { id: 'en', k: '縁', label: '連絡', note: 493.88 },
  ];
  const coarse = matchMedia('(pointer: coarse)').matches;
  const rmq = matchMedia('(prefers-reduced-motion: reduce)');
  let reduce = rmq.matches;
  const isTall = () => innerWidth < 768 || innerWidth / innerHeight < 0.8;
  const small = coarse || Math.min(innerWidth, innerHeight) < 600;
  const Q = {
    spine: small ? 100 : 140,
    trail: small ? 600 : 1300,
    glyphN: small ? 650 : 1100,
    refl: small ? 0.35 : 0.5,
    msaa: small ? 0 : 4,
  };
  const TALL0 = isTall();
  const DS = TALL0 ? 0.8 : 1;            // dragon scale (decided once)
  const LAYOUTS = {
    wide: {
      lamps: [[-5.6, 3.9, -2.2], [-1.9, 5.2, -6.2], [2.1, 3.7, -3.3], [5.8, 4.8, -7.2]],
      T0: new THREE.Vector3(0, 3.8, -3.8), R: 15, fov: 42, el: 0.1,
      bx: 9, zmin: -11, zmax: 3, glyph: 2.1, seal: new THREE.Vector3(0, 10.5, -10), sealSize: 3.6,   // seal* = the sky point the dragon rises to (the moon after 5の5)
    },
    tall: {
      lamps: [[-1.6, 9.2, -3.4], [1.6, 7.1, -3.4], [-1.6, 5.0, -3.4], [1.6, 2.9, -3.4]],
      T0: new THREE.Vector3(0, 5.3, -3.8), R: 19.5, fov: 55, el: 0.08,
      bx: 3.0, zmin: -8, zmax: 2, glyph: 1.1, seal: new THREE.Vector3(0, 15, -7), sealSize: 3.0,
    },
  };
  // A lantern's particle kanji sits directly below it on every layout (the caption goes under the kanji).
  const LAMP_BOTTOM = 1.12;   // paper + cap + tassel below the lantern centre
  function glyphCenter(home, out) {
    return out.set(home.x, home.y - LAMP_BOTTOM - 0.15 - LY.glyph * 0.5, home.z);
  }
  let LY = TALL0 ? LAYOUTS.tall : LAYOUTS.wide;

  await __Y('DOM');
  // ---------------------------------------------------------------- DOM
  const canvas = $('#cv'), room = $('#room'), panel = $('#panel'), gate = $('#gate');
  const lampBtns = [...document.querySelectorAll('.lamp')];
  const sealLinks = [...document.querySelectorAll('.sl')];
  const tally = $('#tally'), tallySpans = [...tally.children];
  const hint = $('#hint'), live = $('#live'), sndBtn = $('#snd'), veil = $('#veil');
  // address copy (same behaviour and wording as the live site's #contact)
  const copyBtn = $('#copy'), mailEl = $('#mail');
  if (copyBtn && mailEl) {
    const label = copyBtn.innerHTML;
    copyBtn.addEventListener('click', () => {
      const txt = mailEl.textContent.trim();
      const done = (m) => {
        copyBtn.innerHTML = m; const cl = $('#copy-live'); if (cl) cl.textContent = m.replace(/<br>/g, '');
        copyBtn.classList.add('done'); setTimeout(() => { copyBtn.innerHTML = label; copyBtn.classList.remove('done'); }, 1900);
      };
      const fallback = () => {
        try { const r = document.createRange(); r.selectNodeContents(mailEl); const s = getSelection(); s.removeAllRanges(); s.addRange(r); done('選択済み'); }
        catch (e) { done('手で<br>コピー'); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => done('コピー済み')).catch(fallback);
      else fallback();
    });
  }

  await __Y('renderer');
  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
  const capDpr = () => Math.min(window.devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 1.75);
  renderer.setPixelRatio(capDpr());
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x07060a, 1);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('3D表示が止まったため、一覧を表示しています。ここから各作品へ進めます。');
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(LY.fov, innerWidth / innerHeight, 0.1, 400);
  scene.fog = new THREE.FogExp2(0x0a090d, 0.028);

  // Shared uniforms (lamp lights are the only light in the room).
  const U = {
    uTime: { value: 0 },
    uLampPos: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
    uLampOn: { value: [0, 0, 0, 0] },
    uLampCol: { value: new THREE.Color('#ff9f4a') },
    uFogCol: { value: new THREE.Color('#0a090d') },
    uFogDen: { value: 0.028 },
    uSpread: { value: [0, 0, 0, 0] },   // a lighting flash spreading over the water
    uPx: { value: 800 },
  };

  const FOG = /* glsl */`
    uniform vec3 uFogCol; uniform float uFogDen;
    vec3 applyFog(vec3 c, float d) { float f = 1.0 - exp(-uFogDen * uFogDen * d * d); return mix(c, uFogCol, clamp(f, 0.0, 1.0)); }`;
  const LAMPS = /* glsl */`
    uniform vec3 uLampPos[4]; uniform float uLampOn[4]; uniform vec3 uLampCol;
    vec3 lampLight(vec3 P, vec3 N, vec3 V, float gloss, out float near) {
      vec3 acc = vec3(0.0); near = 0.0;
      for (int i = 0; i < 4; i++) {
        vec3 Ld = uLampPos[i] - P; float d = length(Ld); vec3 L = Ld / max(d, 1e-3);
        float att = uLampOn[i] * 6.0 / (1.0 + 0.8 * d * d);
        float diff = max(dot(N, L), 0.0) * 0.75 + 0.25;
        vec3 H = normalize(L + V); float sp = pow(max(dot(N, H), 0.0), 40.0) * gloss;
        acc += uLampCol * att * (diff + sp * 2.0);
        near += att;
      }
      return acc;
    }`;

  await __Y('textures');
  // ---------------------------------------------------------------- textures
  function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const R0 = rng(11);
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const softTex = canvasTex(128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.45)');
    gr.addColorStop(0.6, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
  const ringTex = canvasTex(128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.72, 'rgba(255,255,255,0)');
    gr.addColorStop(0.86, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
  const mistTex = canvasTex(256, 128, (g, w, h) => {
    const r = rng(5);
    for (let i = 0; i < 26; i++) {
      const x = w * (0.15 + r() * 0.7), y = h * (0.35 + r() * 0.3), rad = 20 + r() * 50;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  });
  function mountainTex(seed, color, base, amp) {
    return canvasTex(1024, 256, (g, w, h) => {
      const r = rng(seed), ph = [r() * 9, r() * 9, r() * 9, r() * 9];
      const ridge = new Float32Array(w + 1);
      let top = h;
      for (let x = 0; x <= w; x++) {
        const u = x / w;
        let v = Math.sin(u * 7 + ph[0]) * 0.5 + Math.sin(u * 17 + ph[1]) * 0.25 + Math.sin(u * 41 + ph[2]) * 0.1 + Math.sin(u * 97 + ph[3]) * 0.04;
        v += (r() - 0.5) * 0.015;
        ridge[x] = h * (base - amp * v);
        top = Math.min(top, ridge[x]);
      }
      const gr = g.createLinearGradient(0, top, 0, h);
      gr.addColorStop(0, `rgba(${color},.96)`); gr.addColorStop(0.55, `rgba(${color},.7)`); gr.addColorStop(1, `rgba(${color},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x++) g.lineTo(x, ridge[x]);
      g.lineTo(w, h); g.closePath(); g.fill();
      // dry-brush streaks inside the silhouette
      g.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 420; i++) {
        const x = r() * w, y0 = ridge[Math.floor(x)];
        g.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,.18)' : 'rgba(90,80,66,.10)';
        g.lineWidth = 0.6 + r() * 2.2;
        g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (r() - 0.5) * 12, y0 + 20 + r() * 90); g.stroke();
      }
      // fade both ends so the plane edges never show
      g.globalCompositeOperation = 'destination-in';
      const e = g.createLinearGradient(0, 0, w, 0);
      e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(0.12, 'rgba(0,0,0,1)'); e.addColorStop(0.88, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = e; g.fillRect(0, 0, w, h);
    });
  }

  await __Y('sky, mountains, mist');
  // ---------------------------------------------------------------- sky, mountains, mist
  // (w49) the moon's face: NASA's Scientific Visualization Studio, CGI Moon Kit (LRO). Grey until it loads (seen only at the finale)
  const moonTex = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255]), 1, 1); moonTex.needsUpdate = true;
  new THREE.TextureLoader().load('img/moon_lroc_1k.jpg', (tx) => { tx.anisotropy = 4; sky.material.uniforms.uMoonTex.value = tx; });
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(150, 40, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: U.uTime, uTop: { value: new THREE.Color('#020203') }, uHor: { value: new THREE.Color('#131117') }, uFogCol: U.uFogCol,
        uMoon: { value: 0 }, uMoonDisc: { value: 0 }, uMoonDir: { value: new THREE.Vector3(0, 0.25, -1).normalize() }, uMoonBig: { value: 5.2 }, uMoonTex: { value: moonTex },
        uCloud: { value: 0 }, uPunch: { value: 0 }, uPunchHot: { value: 0 }, uBlast: { value: 0 }, uPunchDir: { value: new THREE.Vector3(0, 1, 0) }, uClr: { value: 0 }, uClrDir: { value: new THREE.Vector3(0, 1, 0) },
        uFire: { value: 0 }, uFireK: { value: 14 }, uFireDir: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uFogCol; uniform float uMoon; uniform float uMoonDisc; uniform vec3 uMoonDir; uniform float uMoonBig; uniform sampler2D uMoonTex;
        uniform float uCloud; uniform float uPunch; uniform float uPunchHot; uniform float uBlast; uniform vec3 uPunchDir; uniform float uClr; uniform vec3 uClrDir; uniform float uFire; uniform float uFireK; uniform vec3 uFireDir;
        varying vec3 vDir;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHor, uTop, smoothstep(-0.02, 0.5, h));
          float az = atan(d.x, -d.z);
          float n = fbm(vec2(az * 2.2 + uTime * 0.004, h * 5.0 + uTime * 0.002));
          col *= (0.7 + 0.6 * n) * (1.0 + 0.6 * uMoon);
          // (5の5) all four lit: the clouds tear open around the moon. A ragged hole (edge pushed by the cloud noise) widens
          // with uMoon, its torn edges catch silver light, and the moon with a soft halo sits inside it.
          float ang = acos(clamp(dot(d, uMoonDir), -1.0, 1.0));
          // (軽く w76) the second fbm only matters while the moon or the clearing is on; otherwise every use is multiplied by 0
          float fb2 = (uMoon > 0.0 || uClr > 0.001) ? fbm(vec2(az * 9.0, h * 14.0)) : 0.5;
          float e = ang + (n - 0.5) * 0.34 + (fb2 - 0.5) * 0.08, r = 0.46 * uMoon;
          float open = uMoon * smoothstep(r, r - 0.1, e);
          // (w18) the burst clears the whole sky: one torn front running out from the blast
          float aC = (uClr > 0.001 || uBlast > 0.0) ? acos(clamp(dot(d, uClrDir), -1.0, 1.0)) : 0.0, eC = aC + (n - 0.5) * 0.6 + (fb2 - 0.5) * 0.1;
          float clr = uClr > 0.001 ? smoothstep(uClr, uClr - 0.14, eC) : 0.0;
          float rimC = (uClr > 0.001 && uClr < 3.9) ? smoothstep(0.12, 0.0, abs(eC - uClr + 0.04)) * (0.4 + n) : 0.0;
          open = max(open, clr);
          float rim = uMoon * smoothstep(0.09, 0.0, abs(e - r + 0.03)) * (0.4 + n);
          col += uMoon * n * n * vec3(0.10, 0.10, 0.12) * exp(-ang * ang * 3.0);
          col = mix(col, vec3(0.018, 0.022, 0.038), open);
          col += rim * (1.0 - clr) * vec3(0.16, 0.16, 0.19);
          col += rimC * (uPunchHot * vec3(0.5, 0.22, 0.07) + vec3(0.13, 0.13, 0.16) + uBlast * vec3(1.0, 0.86, 0.62));
          col += uBlast * (1.0 - open) * (0.25 + n) * exp(-aC * aC * 2.5) * vec3(0.75, 0.62, 0.42);
          // stars in the cleared sky
          float st = open > 0.0 ? step(0.9965, h21(floor(vec2(az * 260.0, h * 260.0)))) : 0.0;
          col += open * st * vec3(0.55, 0.58, 0.7) * (0.6 + 0.4 * sin(uTime * 3.0 + az * 900.0));
          // (墨龍 12 w11) the giant full moon: a lit sphere with maria and craters, a wide cold-gold halo
          vec3 mL = vec3(0.0);   // (w45) the moon layer, behind the cloud deck
          float MR = 0.052 * uMoonBig;
          if (uMoonDisc > 0.0 && dot(d, uMoonDir) > 0.0) {   // (軽く w76) mL is only ever used times uMoonDisc
            vec3 mT = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), mB = cross(mT, uMoonDir);
            vec2 mq = vec2(dot(d, mT), dot(d, mB)) / MR; float mr = length(mq);
            float disc = smoothstep(1.0, 0.985, mr), mz = sqrt(max(0.0, 1.0 - mr * mr));
            // (w49) the real near side: the LRO map, wrapped on the disc (lat/lon from the disc point), full-moon flat light
            float mlat = asin(clamp(mq.y, -1.0, 1.0)), mlon = atan(mq.x, max(mz, 1e-4));
            vec2 muv = vec2(0.5 + mlon / 6.2831853, 0.5 + mlat / 3.1415927);
            float mg = dot(texture2D(uMoonTex, muv, 1.2).rgb, vec3(0.3, 0.55, 0.15));   // (w50) a touch soft, like a brush
            float ink = pow(clamp((0.66 - mg + (fbm(mq * 9.0) - 0.5) * 0.03) / 0.36, 0.0, 1.0), 1.5);   // (w51) ink wash, graded
            float deep = smoothstep(0.38, 0.20, mg);
            float hi = smoothstep(0.6, 0.85, mg);                                           // the bright rays and fresh craters
            vec3 washi = vec3(1.0, 0.93, 0.78) * (0.95 + 0.05 * fbm(mq * 40.0));            // warm paper, faint grain
            vec3 mc = mix(washi, mix(vec3(0.50, 0.45, 0.39), vec3(0.30, 0.27, 0.24), deep), ink) + hi * vec3(0.14, 0.11, 0.05);   // ink and a little gold
            mc *= 1.05 * (0.88 + 0.12 * mz);
            float mo = max(ang - MR, 0.0);
            mL = mix(col, mc, disc) - col;
            mL += (1.0 - disc) * (exp(-mo * 22.0) * vec3(0.42, 0.38, 0.28) + exp(-mo * 5.0) * vec3(0.12, 0.11, 0.09) + exp(-mo * 1.6) * vec3(0.03, 0.03, 0.035));
          }
          // (w11) the cloud deck of the finale: lit from below by the fireball, punched through, blown wide open by the burst
          if (uCloud > 0.001) {
            vec2 cp = d.xz / (max(h, 0.0) + 0.14) * 0.7 + vec2(uTime * 0.02, uTime * 0.008);
            float cn = fbm(cp * 0.5) * 0.7 + fbm(cp * 1.9 + 7.0) * 0.3;
            float cv = smoothstep(0.3, 0.6, cn) * smoothstep(-0.05, 0.14, h);
            float aP = acos(clamp(dot(d, uPunchDir), -1.0, 1.0)), eP = aP + (cn - 0.5) * 0.5 * (0.3 + min(uPunch, 1.2));
            float hole = uPunch > 0.001 ? smoothstep(uPunch - 0.06, uPunch, eP) : 1.0;
            float rimW = 0.12 + 0.22 * min(uPunch, 1.5);
            float rimP = uPunch > 0.001 ? smoothstep(rimW, 0.0, eP - uPunch) * step(uPunch - 0.06, eP) : 0.0;
            float aF = acos(clamp(dot(d, uFireDir), -1.0, 1.0)), fl = uFire * exp(-aF * aF * uFireK);
            vec3 cc = vec3(0.05, 0.048, 0.056) * (0.5 + 0.9 * cn) + fl * vec3(1.0, 0.42, 0.13) * (0.4 + cn)
              + rimP * (uPunchHot * vec3(1.0, 0.55, 0.2) + uMoon * vec3(0.3, 0.3, 0.36) + uBlast * vec3(1.0, 0.86, 0.62)) + uBlast * exp(-aP * aP * 2.0) * vec3(0.8, 0.66, 0.45) * (0.3 + cn) + uMoon * exp(-ang * 2.2) * vec3(0.1, 0.1, 0.12) * cn;
            float ca = cv * hole * uCloud;
            mL *= 1.0 - hole * smoothstep(0.0, 0.25, cn) * smoothstep(-0.05, 0.14, h) * min(1.0, uCloud * 1.02);   // (w45) dense: no peeking
            col += mL * uMoonDisc; mL = vec3(0.0);
            col = mix(col, cc, ca);
            col += fl * vec3(0.5, 0.2, 0.06) * 0.3 * (1.0 - ca);
          }
          col += mL * uMoonDisc;
          col = mix(col, uFogCol, smoothstep(0.05, -0.1, h));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -10;
  const fogDark = new THREE.Color('#0a090d'), fogMoon = new THREE.Color('#1b1a23'), horDark = new THREE.Color('#131117'), horMoon = new THREE.Color('#262532');
  scene.add(sky);

  [[mountainTex(3, '12,11,15', 0.55, 0.32), -62, 260, 16, 5],
   [mountainTex(9, '6,5,8', 0.62, 0.3), -48, 220, 12, 3.6]].forEach(([tex, z, w, h, y]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    m.position.set(0, y, z); m.renderOrder = -5;
    scene.add(m);
  });

  const mists = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 7),
      new THREE.MeshBasicMaterial({ map: mistTex, color: 0x6c6a78, transparent: true, opacity: 0.035 + R0() * 0.045, depthWrite: false, fog: false }));
    m.position.set((R0() - 0.5) * 50, 0.6 + R0() * 2.6, -10 - R0() * 34);
    m.userData.v = 0.15 + R0() * 0.35;
    m.renderOrder = 2;
    scene.add(m); mists.push(m);
  }

  await __Y('water (mirror with ink ripples)');
  // ---------------------------------------------------------------- water (mirror with ink ripples)
  const waterShader = {
    name: 'SumiWater',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uTime: { value: 0 }, uWake: { value: new THREE.Vector3(0, 0, 0) },
      uDropA: { value: new THREE.Vector4(0, 0, -99, 0) }, uDropB: { value: new THREE.Vector4(0, 0, -99, 0) },
      uLampPos: { value: null }, uLampOn: { value: null }, uLampCol: { value: null },
      uFogCol: { value: null }, uFogDen: { value: null }, uSpread: { value: null },
    },
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix;
      varying vec4 vUv; varying vec3 vW;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 color; uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uWake; uniform vec4 uDropA; uniform vec4 uDropB;
      // opening: a dispersive ring train from a drop (x, z, start time, amplitude). Three wave groups: the longer
      // wavelengths travel faster and lead, so the spacing widens outward; amplitude falls with radius and age.
      // Returns (height, d/dx, d/dz) so the caller bends the normal / reflection instead of painting colour.
      float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + vec2(1.0, 1.0)), f.x), f.y); }
      vec3 drop(vec4 D, vec2 p) {
        float age = uTime - D.z;
        if (D.w <= 0.0 || age < 0.0) return vec3(0.0);
        vec2 q = p - D.xy; float d = length(q); vec2 n = q / max(d, 1e-3);
        // real rings are never perfect circles on a breezy surface: warp the radius with noise and break the
        // crests into arcs, so no clean bullseye reads once the backlight makes the reflection bright
        d += (wn(p * 1.3 + D.z) - 0.5) * 0.45 + (wn(p * 3.1 - D.z) - 0.5) * 0.12;
        float A = D.w * exp(-age * 1.15) / (1.0 + d * 0.9) * smoothstep(0.15, 0.75, wn(p * 0.8 + D.z * 3.0));
        float h = 0.0, g = 0.0;
        for (int j = 0; j < 3; j++) {
          float fj = float(j);
          float lam = 1.0 - 0.27 * fj, c = 2.9 - 0.55 * fj, k = 6.2832 / lam;
          float x = d - c * age;
          float env = exp(-x * x / (lam * lam) * 2.2) * (1.0 - 0.3 * fj);
          h += sin(k * x) * env; g += k * cos(k * x) * env;
        }
        return vec3(h, g * n) * A;
      }
      uniform vec3 uLampPos[4]; uniform float uLampOn[4]; uniform vec3 uLampCol; uniform float uSpread[4];
      ${FOG}
      varying vec4 vUv; varying vec3 vW;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vW.xz;
        float r = sin(p.x * 1.1 + uTime * 0.55) * 0.5 + sin(p.y * 1.6 - uTime * 0.7 + p.x * 0.35) * 0.5
                + sin((p.x - p.y) * 2.7 + uTime * 1.2) * 0.22;
        float dw = length(p - uWake.xy);
        // the head's wake gets the same treatment as the drop rings: a noise-warped radius and crests broken into
        // arcs, so it never reads as an evenly spaced bullseye (the backlit opening made the clean rings obvious)
        float dwn = dw + (wn(p * 1.3 + 7.0) - 0.5) * 0.45 + (wn(p * 3.1 - uTime * 0.3) - 0.5) * 0.12;
        float wm = uWake.z * smoothstep(0.15, 0.75, wn(p * 0.8 + 3.7));
        r += wm * sin(dwn * 5.5 - uTime * 6.0) * exp(-dw * 0.45) * 1.6;
        float wakeRing = wm * max(0.0, sin(dwn * 5.5 - uTime * 6.0)) * exp(-dw * 0.55);
        vec3 dr = drop(uDropA, p) + drop(uDropB, p);
        r += dr.x * 0.5;
        float dist = length(vW - cameraPosition);
        vec4 uv = vUv;
        vec3 V = normalize(cameraPosition - vW);
        // at grazing angles (the camera skims the water in the lunge) the bend drags the backlit horizon in the
        // reflection back and forth across the mirror as hard-edged dark and bright blots: calm it there
        uv.xy += vec2(r * 0.03, r * 0.06) * uv.w * (0.6 + 0.4 * min(dist / 20.0, 1.0)) * smoothstep(0.01, 0.09, V.y);
        // the drop rings tilt the surface: they bend the reflection, no added colour. Faded out at grazing angles,
        // where the bend would drag the backlit horizon across the mirror as hard-edged dark blots
        float graze = smoothstep(0.03, 0.22, V.y);
        uv.xy += dr.yz * 0.011 * uv.w * graze;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb;
        refl *= 1.0 + 0.09 * graze * clamp(dot(dr.yz, -V.xz), -2.0, 2.0);
        float fres = 0.42 + 0.58 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
        vec3 col = refl * fres * 1.35 + vec3(0.002, 0.002, 0.0028);
        for (int i = 0; i < 4; i++) {
          vec2 d = p - uLampPos[i].xz;
          float dd = dot(d, d);
          float spread = uSpread[i];
          float pool = uLampOn[i] * 0.16 * exp(-dd * 0.32) + spread * 0.22 * exp(-dd * 0.045 / (0.25 + spread));
          float glint = pow(max(r, 0.0), 3.0) * uLampOn[i] * 0.12 * exp(-dd * 0.12);
          col += uLampCol * (pool * (0.8 + 0.2 * r) + glint);
        }
        col += vec3(0.55, 0.42, 0.26) * 0.05 * wakeRing;
        col = applyFog(col, dist);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  };
  const reflSize = () => [Math.max(256, Math.round(innerWidth * renderer.getPixelRatio() * Q.refl)), Math.max(256, Math.round(innerHeight * renderer.getPixelRatio() * Q.refl))];
  const [rw, rh] = reflSize();
  const water = new Reflector(new THREE.PlaneGeometry(220, 220), {
    clipBias: 0.003, textureWidth: rw, textureHeight: rh, color: 0xffffff, shader: waterShader, multisample: Q.msaa,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -20);
  ['uTime', 'uLampPos', 'uLampOn', 'uLampCol', 'uFogCol', 'uFogDen', 'uSpread'].forEach((k) => { water.material.uniforms[k] = U[k]; });
  scene.add(water);
  { const ob = water.onBeforeRender; water.onBeforeRender = function (...args) { glyphRefl.value = 0.6; try { ob.apply(this, args); } finally { glyphRefl.value = 1; } }; }

  await __Y('ink material factory');
  // ---------------------------------------------------------------- ink material factory
  const KEY = new THREE.Vector3(0.3, 0.85, 0.45).normalize();
  const GEM_P = { value: new THREE.Vector3() }, GEM_K = { value: 0 }, GEM_R = { value: 1 };   // (墨龍 16 w69) the held jewel as a light
  const SHAPE_K = { value: 0 };   // (墨龍 6) 0 in the opening, 1 after it: the dragon silhouette and belly plates
  const INTRO_K = { value: 0 };   // opening close-up key light (0 = off)
  const INTRO_CUT = { value: 0 };   // (5の6) after the head has passed the lens, the body within this distance of the camera is not drawn (it filled the frame as a huge blob)
  const HEAD_INV = { value: new THREE.Matrix4() };   // (頭と口 ②) world -> head space, for carving the throat out of the skull and jaw shells
  const INTRO_F = { value: 0 };   // (5の5) the ink way's charge: a soft light from the lens on the face (0 = off)
  // (頭と口 ⓪, test only) colour-coded masks: the same material (so every discard still applies) writes a flat id colour
  // when ID_MODE is on; off (always, outside the head workbench) the output is unchanged
  const ID_MODE = { value: 0 };
  function idTag(mat) {
    if (mat.uniforms.uIdCol) return mat;
    mat.uniforms.uIdMode = ID_MODE; mat.uniforms.uIdCol = { value: new THREE.Color(0, 0, 0) };
    mat.fragmentShader = mat.fragmentShader.replace('void main() {', 'void main_0() {')
      + '\nuniform float uIdMode; uniform vec3 uIdCol;\nvoid main() { main_0(); if (uIdMode > 1.5) gl_FragColor.rgb += 0.2 * uIdCol.r;   // probe: lift only what the head really draws\n'
      + '  else if (uIdMode > 0.5) { if (gl_FragColor.a < 0.5) discard; gl_FragColor = vec4(uIdCol, 1.0); } }\n';   // (mostly see-through = not that part)
    mat.needsUpdate = true;
    return mat;
  }
  function inkMat({ color = '#1c1916', gloss = 0.5, rim = 0.09, rimCol = '#9a7a55', defines = {}, side = THREE.FrontSide, accent = '#b8382a', segs = 1 } = {}) {
    return idTag(new THREE.ShaderMaterial({
      side, defines,
      uniforms: {
        uColor: { value: new THREE.Color(color) }, uAccent: { value: new THREE.Color(accent) },
        uGloss: { value: gloss }, uRim: { value: rim }, uRimCol: { value: new THREE.Color(rimCol) }, uSegs: { value: segs }, uKey: { value: KEY }, uIntroK: INTRO_K, uIntroF: INTRO_F, uIntroCut: INTRO_CUT, uHeadInv: HEAD_INV, uShapeK: SHAPE_K, uGemP: GEM_P, uGemK: GEM_K, uGemR: GEM_R,
        uLampPos: U.uLampPos, uLampOn: U.uLampOn, uLampCol: U.uLampCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen,
      },
      vertexShader: /* glsl */`
        varying vec3 vW; varying vec3 vN; varying vec2 vUv;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform vec3 uAccent; uniform float uGloss; uniform float uRim; uniform vec3 uRimCol; uniform float uSegs; uniform vec3 uKey; uniform float uIntroK; uniform float uIntroF; uniform float uIntroCut; uniform mat4 uHeadInv; uniform float uShapeK; uniform vec3 uGemP; uniform float uGemK; uniform float uGemR;
        ${LAMPS}
        ${FOG}
        varying vec3 vW; varying vec3 vN; varying vec2 vUv;
        float ikH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float ikN(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(ikH(i), ikH(i + vec2(1.0, 0.0)), f.x), mix(ikH(i + vec2(0.0, 1.0)), ikH(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        #if defined(SCALES) && !defined(SCALES_OLD)   // (軽く w76) the zone helpers are left out of the opening program
        // (墨龍 16e) rows along the body, warped by the body radius (scales shrink on the neck and down the tail)
        const float VW[33] = float[33](0.00000, 0.04077, 0.07866, 0.11233, 0.14176, 0.16756, 0.19055, 0.21147, 0.23105, 0.24995, 0.26874, 0.28755, 0.30651, 0.32583, 0.34596, 0.36790, 0.39244, 0.42012, 0.45112, 0.48524, 0.52242, 0.56334, 0.60888, 0.66019, 0.71872, 0.78639, 0.86567, 0.95971, 1.07335, 1.19981, 1.32627, 1.45273, 1.57919);
        float vwarp(float x) { float t = clamp(x, 0.0, 1.0) * 32.0; int i = int(min(floor(t), 31.0)); return mix(VW[i], VW[i + 1], t - float(i)); }
        // one layer of overlapping scales. p: lattice (x across, y toward the tail), lim: allowed centre columns,
        // shp: (half width, half length, 0 round .. 1 pointed diamond, row stagger). The head-most scale covering p
        // wins, so every free tip lies over the scale behind it. inf = (q.x, q.y, rad, id); shd collects the shadow
        // of the scales lying over this point
        float sclL(vec2 p, vec2 lim, vec4 shp, float seed, inout float shd, out vec4 inf) {
          float r0 = floor(p.y + 0.5);
          float wear = 0.07 * (ikN(p * 5.3 + seed) - 0.5) + 0.03 * (ikN(p * 17.0 + seed) - 0.5);
          for (int j = -1; j <= 1; j++) {
            float r = r0 + float(j), off = shp.w * mod(r, 2.0);
            float cx = floor(p.x - off) + 0.5 + off;
            if (cx < lim.x || cx > lim.y) continue;
            vec2 hh = vec2(ikH(vec2(cx * 7.13 + seed, r * 3.71)), ikH(vec2(cx * 3.31 + 17.0 + seed, r * 9.17)));
            if (fract(hh.x * 31.7 + hh.y * 17.3) < 0.02) continue;   // a lost scale: the one beneath (or bare skin) shows
            vec2 d = p - vec2(cx, r) - (hh - 0.5) * vec2(0.1, 0.18);
            float sz = 0.86 + 0.28 * hh.y;
            vec2 q = d / (shp.xy * sz);
            q.x += (hh.x - 0.5) * 0.36 * q.y;
            float pk = clamp(shp.z + 0.24 * (hh.y - 0.5), 0.0, 1.0);
            q.x /= max(1.0 - 0.6 * pk * max(q.y, 0.0), 0.25);
            float pw = mix(2.1, 1.45, pk);
            float rad = pow(pow(abs(q.x), pw) + pow(abs(q.y), pw), 1.0 / pw) + wear * (1.0 + 3.5 * step(0.93, hh.x) * smoothstep(0.0, 0.6, q.y));   // a few chipped tips
            if (rad < 1.0) { inf = vec4(q, rad, hh.x); return 1.0; }
            shd = max(shd, (1.0 - smoothstep(1.0, 1.3, rad)) * smoothstep(-0.4, 0.3, q.y));
          }
          inf = vec4(0.0); return 0.0;
        }
        // relief of one scale: tilted up toward its free edge, rolled lip, keel, fan striations, growth rings.
        // det = (lip, striation, keel)
        float sclH(vec4 inf, float keelK, float lod, out vec3 det) {
          vec2 q = inf.xy; float rad = inf.z;
          float tilt = smoothstep(-1.0, 0.9, q.y);
          float rl = smoothstep(0.7, 1.0, rad), roll = sqrt(max(1.0 - rl * rl, 0.0));
          float keel = exp(-q.x * q.x * 45.0) * smoothstep(-0.7, 0.3, q.y) * (1.0 - smoothstep(0.7, 1.0, rad));
          float fine = 1.0 - smoothstep(0.035, 0.11, lod);
          float st = 0.5 + 0.5 * sin(atan(q.x, q.y + 1.6) * (40.0 + 16.0 * inf.w) + inf.w * 20.0);
          float stria = st * st * smoothstep(-0.6, 0.3, q.y) * smoothstep(0.06, 0.25, abs(q.x)) * (1.0 - rl) * fine;
          float ring = (0.5 + 0.5 * sin(rad * 34.0 + inf.w * 9.0)) * smoothstep(0.45, 0.8, rad) * (1.0 - rl) * fine;
          det = vec3(smoothstep(0.76, 0.93, rad) * smoothstep(-0.3, 0.4, q.y), stria + 0.8 * ring, keel);
          return (0.2 + 0.8 * tilt) * (0.3 + 0.7 * roll) + keelK * keel + 0.05 * stria + 0.04 * ring;
        }
        #endif
        void main() {
          #ifdef WCLIP
            if (vW.y < 0.0) discard;   // the body runs on under the water; the surface cuts it, never a cap
          #endif
          vec3 N = normalize(vN);
          vec3 V = normalize(cameraPosition - vW);
          #ifdef HEAD
            // (頭と口 ②) behind the hinge the skull's underside and the jaw's top overlap, right where the throat runs:
            // inside the throat's tube their skin is not drawn, so the mouth reads through to the sac
            { vec3 hp = (uHeadInv * vec4(vW, 1.0)).xyz; vec2 e = vec2(hp.x / 0.145, (hp.y + 0.05) / 0.08);   // wide enough for the skull belly under the rear roof (|x| to 0.133)
              if (hp.z < 0.2 && dot(e, e) < 1.0) discard; }
          #endif
          #ifdef SAC
            // (頭と口 ②) the mouth is never cut at the lens; its outside (normals point into the sac) is plain black
            #ifndef TONGUE
              // the cheek walls in front of the mouth's corner seen from outside (through the side of the gape): not
              // there, so the side view looks in at the far wall's inside, not at a black membrane
              if (dot(N, V) < 0.0) { if (vUv.y > 0.3 && vUv.y < 0.7 && vUv.x < 0.55) discard;
                // near the lips the outside shows between the lip and the teeth: a dark wet gum, not a black hole
                float gum = (1.0 - smoothstep(0.12, 0.3, vUv.x)) * (0.55 + 0.9 * ikN(vW.xz * 180.0 + vW.y * 90.0));
                gl_FragColor = vec4(mix(vec3(0.004, 0.003, 0.003), vec3(0.62, 0.17, 0.08) * 0.035, gum), 1.0); return; }   // (墨龍) dim vermilion, not wet gum
            #endif
          #else
            if (uIntroCut > 0.0 && (!gl_FrontFacing || length(vW - cameraPosition) < uIntroCut)) discard;   // no open tube ends seen from inside
            if (!gl_FrontFacing) N = -N;
          #endif
          float near;
          vec3 L = lampLight(vW, N, V, uGloss, near);
          vec3 base = uColor;
          float edgeHi = 0.0, sclV = 0.0, zBel = 0.0, zH = 0.5, zSh = 0.0, zId = 0.5, zZone = 1.0, zStr = 0.0, zKeel = 0.0, zLip = 0.0, zWash = 1.0, zFine = 0.0, zPore = 0.0, zEnd = 1.0;
          #ifdef SCALES
            float th = vUv.y;
            // (墨龍 6) after the opening the belly is about a third of the girth (reviewer N2: a wider band read as a hose)
            float belly = mix(smoothstep(0.55, 0.85, 1.0 - abs(th - 0.5) * 2.0), smoothstep(0.68, 0.85, 1.0 - abs(th - 0.5) * 2.0), uShapeK);
            float u = vUv.x * uSegs;
            // rows run along the body; each scale is a half disc whose free (ridged) edge faces the tail
            vec2 g = vec2(th * 10.0, u * 0.95);   // (墨龍 5) bigger scales that read at room distance (was 16 / 1.4)
            g.x += mod(floor(g.y), 2.0) * 0.5;
            vec2 f = fract(g);
            const float SR = 0.62;
            float d = length(vec2(f.x - 0.5, f.y * 1.05));
            float inside = 1.0 - smoothstep(SR - 0.015, SR + 0.015, d);
            float ridge = smoothstep(SR - 0.09, SR - 0.012, d) * inside;
            float under = (1.0 - inside) * (1.0 - smoothstep(0.0, 0.16, d - SR));
            float shade = mix(0.48 + 0.75 * smoothstep(0.0, SR, d), 0.3 + 0.3 * smoothstep(0.0, 0.2, d - SR), 1.0 - inside);
            base *= mix(shade * (1.0 - 0.35 * under), 1.0, belly);
            edgeHi = ridge * (1.0 - belly);
            float plate = smoothstep(0.0, 0.18, abs(fract(u * 0.9) - 0.5) * 2.0);
            sclV = mix(0.22 * (shade - 0.42) + ridge, 0.1 + 0.25 * plate, belly);
            // (墨龍 6) pale bone-ochre belly plates (a dragon's 蛇腹) with dark seams, so the twist of the body reads
            // broad plates (half the old ring count), each edge bowed toward the tail, with a soft seam (reviewer r2:
            // tan plates with hard dark seams read as a ribbed hose); a dull bone under the ink, not tan
            float plate2 = smoothstep(0.0, 0.12, abs(fract(u * 0.45 + 1.2 * abs(th - 0.5)) - 0.5) * 2.0);
            vec3 bellyCol = mix(vec3(0.085, 0.075, 0.062) * (0.6 + 0.4 * plate), vec3(0.22, 0.18, 0.12) * (0.75 + 0.25 * plate2), uShapeK);
            base = mix(base, bellyCol, belly);
          #ifndef SCALES_OLD   // (軽く w76) shapeK > 0 only: the opening program leaves this out (a no-op at shapeK = 0)
            // (墨龍 16e) after the opening: zones from the spine down, each lying over the next
            { float sg = th < 0.5 ? th : th - 1.0, a = abs(sg);   // 0 on the spine line, 0.5 on the belly line
              float v = vwarp(vUv.x) * uSegs;
              float ax = vUv.x;
              // neck: sharper, more keeled scales; tail: longer points
              float pt = 0.5 + 0.3 * (1.0 - smoothstep(0.03, 0.22, ax)) + 0.3 * smoothstep(0.86, 0.99, ax);
              vec4 inf = vec4(0.0); vec3 det = vec3(0.0);
              float shd = 0.0, hit = 0.0, hgt = 0.0, wl = 0.0, lod = 0.0;
              vec2 p;
              float wpx = length(dFdx(vW));
              if (a < 0.1) {   // ridge scutes on the spine line
                p = vec2(sg * 8.5 + 0.5, v * 0.78 + 0.31);
                hit = sclL(p, vec2(0.4, 0.6), vec4(0.62, 1.3, 1.0, 0.0), 3.0, shd, inf);
                if (hit > 0.5) { lod = length(fwidth(p)); hgt = 1.25 * sclH(inf, 0.6, lod, det); zZone = 0.0; } }
              if (hit < 0.5 && a < 0.37) {   // the back: big diamond-shield scales
                p = vec2(a * 7.0, v);
                hit = sclL(p, vec2(0.3, 1.6), vec4(0.66, 1.16 - 0.14 * smoothstep(0.4, 0.58, ax), pt, 0.5), 0.0, shd, inf);
                if (hit > 0.5) { lod = length(fwidth(p)); hgt = sclH(inf, 0.300, lod, det); zZone = 1.0; } }
              if (hit < 0.5 && a > 0.14 && a < 0.42) {   // the flank: smaller round carp scales
                p = vec2(a * 10.0, v * 1.43 + 0.37);
                hit = sclL(p, vec2(2.4, 3.1), vec4(0.64, 1.1, 0.1, 0.5), 11.0, shd, inf);
                if (hit > 0.5) { lod = length(fwidth(p)); hgt = 0.8 * sclH(inf, 0.300 * 0.35, lod, det); zZone = 2.0;
                  // the lateral line: the scales of one row carry a small pore
                  float ca = a - inf.x * 0.064;
                  zPore = (1.0 - smoothstep(0.012, 0.02, abs(ca - 0.25))) * (1.0 - smoothstep(0.01, 0.022, dot(inf.xy - vec2(0.0, 0.2), inf.xy - vec2(0.0, 0.2)))); } }
              if (hit < 0.5 && a > 0.32 && a < 0.43) {   // the seam: a row of small beads over the ends of the belly plates
                p = vec2(a * 20.0, v * 2.3 + 0.13);
                hit = sclL(p, vec2(7.4, 7.6), vec4(0.62, 1.2, 0.0, 0.0), 23.0, shd, inf);
                if (hit > 0.5) { lod = length(fwidth(p)); hgt = 0.55 * sclH(inf, 0.0, lod, det); zZone = 3.0; } }
              if (hit < 0.5 && a > 0.36) {   // 逆鱗: one oversized scale under the throat, its point toward the head
                p = vec2((th - 0.5) / 0.1, -(v - vwarp(0.085) * uSegs) / 1.7);
                vec2 q = p; q.x /= max(1.0 - 0.55 * max(q.y, 0.0), 0.25);
                float rad = pow(pow(abs(q.x), 1.6) + pow(abs(q.y), 1.6), 0.625) + 0.05 * (ikN(p * 6.0) - 0.5);
                if (rad < 1.0) { hit = 1.0; inf = vec4(q, rad, 0.8); lod = length(fwidth(p)) * 0.3; hgt = 1.3 * sclH(inf, 0.5, lod, det); zZone = 5.0; p.y *= 1.7 * 0.33; p.x *= 0.33; }
                else shd = max(shd, (1.0 - smoothstep(1.0, 1.25, rad)) * smoothstep(-0.4, 0.3, q.y)); }
              if (hit > 0.5) { wl = wpx / max(length(dFdx(p)), 1e-5); zId = inf.w; }
              else if (a < 0.39) { zZone = 3.5; hgt = 0.0; zId = 0.0; shd = max(shd, 0.6); wl = 0.0; }   // bare skin between layers
              else {   // the belly: wide plates across the band, free edge toward the tail and bowed
                float tb = (th - 0.5) / 0.11;
                float vp = v * 1.050; vp += 0.55 * (ikN(vec2(vp * 0.8, 3.7)) - 0.5);
                float bw = vp + 0.42 * tb * tb + 0.09 * (ikN(vec2(tb * 2.5 + 9.0, vp * 0.6)) - 0.5);
                float n = floor(bw), f = bw - n;
                lod = length(fwidth(vec2(tb * 0.3, bw)));
                float fine = 1.0 - smoothstep(0.035, 0.11, lod);
                float rl = smoothstep(0.8, 1.0, f);
                float grain = ikN(vec2(tb * 4.0 + n * 3.1, f * 22.0)) * 0.6 + ikN(vec2(tb * 9.0 + n * 1.7, f * 55.0)) * 0.4;
                float endK = 1.0 - smoothstep(0.55, 1.05, abs(tb));
                float mid = exp(-tb * tb * 90.0);
                hgt = (0.12 + 0.88 * pow(smoothstep(0.0, 0.8, f), 1.3)) * sqrt(max(1.0 - rl * rl, 0.0)) * (0.45 + 0.55 * endK) + 0.05 * (grain - 0.5) * fine
                  - 0.07 * mid * (1.0 - rl);
                shd = max(shd, 1.0 - smoothstep(0.0, 0.3, f));
                det = vec3(smoothstep(0.6, 0.84, f) * (1.0 - smoothstep(0.93, 1.0, f)), (grain - 0.5) * fine, mid);
                wl = wpx / max(length(dFdx(bw)), 1e-5) * 0.7; zId = ikH(vec2(n * 5.7, 2.3)); zZone = 4.0; zBel = 1.0; zEnd = endK; }
              float hw = 0.220 * hgt * wl;
              vec3 dpx = dFdx(vW), dpy = dFdy(vW);
              vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
              float det3 = dot(dpx, r1);
              // a one-pixel jump between two scales is dropped (plain normal there), so the step never sparkles
              vec2 gh = vec2(dFdx(hw), dFdy(hw)); gh *= 1.0 - smoothstep(0.9, 1.5, length(gh) / max(wpx, 1e-6));
              vec3 Nb = normalize(abs(det3) * N - sign(det3) * (gh.x * r1 + gh.y * r2));
              N = normalize(mix(N, Nb, uShapeK));
              shade = mix(shade, 0.35 + 0.75 * hgt, uShapeK);
              zH = hgt; zSh = shd; zLip = det.x; zStr = det.y; zKeel = det.z; zFine = 1.0 - smoothstep(0.035, 0.11, lod);
              // ink wash: slow patches along the body and pooling toward the flank, so no stretch is one flat tone
              zWash = 0.62 + 0.76 * (ikN(vec2(v * 0.11, sg * 5.0)) * 0.6 + ikN(vec2(v * 0.37 + 5.0, sg * 13.0)) * 0.4);
              // the lit lip of each free edge, broken like a dry brush; heavier on the ridge, lighter on the flank
              edgeHi = mix(edgeHi, 1.000 * zLip * (1.0 - zBel) * (0.5 + 1.0 * zId) * (zZone < 0.5 ? 1.6 : zZone > 4.5 ? 1.6 : zZone > 2.5 ? 1.2 : zZone > 1.5 ? 0.75 : 1.0) * smoothstep(0.2, 0.6, ikN(vec2(v * 1.1, sg * 16.0)) + 0.3), uShapeK); }
          #else
            N = normalize(N);   // shapeK = 0: the mix above only renormalized N
          #endif
          #endif
          #ifdef TIPU
            base = mix(base, uAccent, smoothstep(0.35, 1.0, vUv.x) * 0.75);
          #endif
          #ifdef TIPV
            base = mix(base, uAccent, smoothstep(0.25, 1.0, vUv.y) * 0.7);
          #endif
          vec3 amb = vec3(0.022, 0.021, 0.027) * (0.55 + 0.45 * N.y) + vec3(0.03, 0.03, 0.04) * max(dot(N, uKey), 0.0);
          float fr = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          // sumi body with a faint cool rim; warmth only comes from lit lanterns nearby (near = lamp attenuation)
          float lampW = smoothstep(0.7, 2.6, near);   // only a lantern close by warms the ink
          vec3 col = base * (amb + min(L, vec3(1.5)) * 0.33) * (1.0 - 0.8 * uIntroK) + fr * (1.0 - 0.9 * uIntroK) * (uRim * uRimCol + uLampCol * lampW * 0.19);
          // opening: the form goes to a near-black sumi silhouette against the backlight. The only light left is a warm
          // kicker along the upper edges, broken into dry-brush streaks that run with the body, so no smooth surface shows
          float dry = ikN(vec2(vUv.x * uSegs * 2.6, vUv.y * 46.0)) * 0.65 + ikN(vec2(vUv.x * uSegs * 9.0, vUv.y * 110.0)) * 0.35;
          #if defined(HEAD) || defined(TOOTH)
            dry = 0.5;   // (頭と口 ③) the skull's uv runs out from the snout, so the streaks fanned out radially: none on the head
          #endif
          col += pow(1.0 - abs(dot(N, V)), 6.0) * smoothstep(0.1, 0.8, N.y) * uIntroK * vec3(0.46, 0.27, 0.105) * (0.3 + 1.2 * smoothstep(0.38, 0.72, dry)) * smoothstep(1.4, 4.5, length(vW - cameraPosition));
          // right at the lens (the lunge) the kicker above is gone and the view runs along the body, so a fresnel rim
          // would light all of it. Instead: the glow behind catches the flanks that turn away, the bright water warms
          // the underside, and the scales show at low contrast, so the mass stays round and scaled, not a flat cut-out
          float nearK = uIntroK * (1.0 - smoothstep(1.0, 2.6, length(vW - cameraPosition)));
          float back = smoothstep(-0.1, 0.6, dot(N, vec3(0.0, -0.1, -0.995)));
          float lowL = smoothstep(0.35, -0.85, N.y);
          col += nearK * (back * vec3(0.085, 0.043, 0.014) * (0.45 + 0.55 * smoothstep(0.3, 0.7, dry))
            + (lowL * vec3(0.026, 0.016, 0.0075) + vec3(0.004, 0.0027, 0.0015)) * (0.3 + 0.7 * sclV));
          // (5の5) head-on at the lens the face would be a black cut-out: a warm light from the camera picks out the brow,
          // snout and jaw at low contrast, strongest on what faces the lens, fading off the sides
          #if defined(HEAD) || defined(TOOTH)
            // (頭と口 ③) the head keeps the night dragon's sumi: no light from the lens. The ember behind and above catches the
            // upper edges (brow, snout ridge, cheek spikes), a weak cool fill from off the lens axis keeps the face's form
            vec3 Lf = normalize(V + vec3(0.55, 0.45, 0.0));
            vec3 Lr = normalize(vec3(0.0, 1.0, 0.0) - 0.7 * V);   // the ember: above and behind the head, seen from the lens
            float rimH = pow(1.0 - max(dot(N, V), 0.0), 4.5) * smoothstep(0.2, 0.8, dot(N, Lr));   // (頭と口 ① / reviewer mid 3) 2.8 -> 4.5: narrower, no glow band down the bridge
            #ifdef TOOTH
              col = vec3(0.56, 0.49, 0.37) * (0.042 + 0.13 * max(dot(N, Lf), 0.0)) * uIntroF + col * (1.0 - uIntroF);   // ivory
              col += uIntroF * rimH * vec3(0.3, 0.22, 0.12);
            #else
              // (墨龍 3, 2026-12-10 owner: "no toy", "build from the dragon as it is on the selection screen") the grey
              // wash of builds 1-2 is gone: the head is the same near-black sumi as the body (col from the body path above).
              // Only the ember kicker from behind catches its upper edges, broken into dry-brush streaks that run along
              // the snout (head space, so they do not fan out from the uv pole), and the silhouette frays like a brush
              { vec3 hk = (uHeadInv * vec4(vW, 1.0)).xyz;
                float dryH = ikN(vec2(hk.z * 3.0, (hk.y + abs(hk.x) * 0.6) * 70.0)) * 0.65 + ikN(vec2(hk.z * 8.0, (hk.y - abs(hk.x)) * 160.0)) * 0.35;
                col *= 0.85;
                // (墨龍 15) a cool key from above and ahead of the head (head space) picks the ridges out in silver
                { vec3 Lk = normalize(inverse(mat3(uHeadInv)) * vec3(0.3, 0.8, 0.55));
                  float dk = max(dot(N, Lk), 0.0), sp = pow(max(dot(N, normalize(Lk + V)), 0.0), 30.0), fz = pow(1.0 - max(dot(N, V), 0.0), 3.0);
                  col += 1.0 * uShapeK * (1.0 - uIntroK) * (vec3(0.2, 0.215, 0.24) * (0.012 + 0.1 * dk * dk * dk) + vec3(0.62, 0.68, 0.78) * (0.4 * sp + 0.12 * fz * smoothstep(-0.1, 0.5, dot(N, Lk)))); }
                col += uIntroF * rimH * vec3(0.32, 0.2, 0.09) * smoothstep(0.42, 0.7, dryH);
                col += (1.0 - uIntroF) * pow(1.0 - abs(dot(N, V)), 4.0) * uRimCol * uRim * 0.6 * smoothstep(0.4, 0.7, dryH);
              }
            #endif
          #else
            col += uIntroF * pow(max(dot(N, V), 0.0), 1.6) * vec3(0.105, 0.105, 0.11) * (0.45 + 0.55 * smoothstep(0.3, 0.7, dry));
          #endif
          #if defined(SCALES) && !defined(SCALES_OLD)
            // (墨龍 9e, owner: "too black overall; use the ink's tones and white like a suiboku painting") after the
            // opening only: the coil is painted, not lit. Dark ink at the silhouette (the outline stroke), a graded grey
            // wash inside that is lighter on the side facing up and toward the viewer, and dry-brush streaks of paper
            // white (飛白) running with the body along its back. The belly plates and gold scale edges stay as they were.
            { float e = abs(dot(N, V)), up = smoothstep(-0.2, 0.9, N.y);
              float dr = ikN(vec2(vUv.x * uSegs * 0.35, vUv.y * 120.0)) * 0.6 + ikN(vec2(vUv.x * uSegs * 1.1, vUv.y * 260.0)) * 0.4;   // long streaks along the body
              float tone = 0.004 + 0.05 * pow(smoothstep(0.3, 0.9, e), 1.6) * (0.25 + 0.75 * up) * (0.65 + 0.35 * (shade - 0.4)) * (0.8 + 0.4 * dr);
              float hihaku = smoothstep(0.6, 0.72, dr) * smoothstep(0.45, 0.95, N.y) * smoothstep(0.35, 0.6, e) * (1.0 - smoothstep(0.85, 1.0, e));   // a dry stroke along the lit back, not on the face-on middle
              vec3 ink = vec3(0.92, 0.9, 0.86) * (tone + 0.22 * hihaku) + uLampCol * lampW * 0.02;
              // (墨龍 16e) the head's cool key carried down the body. Back: ink-black scales, each with its own tone,
              // keel and striations picked out in silver; belly: pale bone plates lit on the lip, dark in the groove
              vec3 Lk = normalize(vec3(0.3, 0.85, 0.4));
              float sp = pow(max(dot(N, normalize(Lk + V)), 0.0), 26.0), df = max(dot(N, Lk), 0.0), fz = pow(1.0 - e, 3.0);
              vec3 sil = vec3(0.6, 0.66, 0.76);
              float zt = zZone < 0.5 ? 0.7 : zZone > 4.5 ? 0.8 : zZone > 2.5 ? 1.5 : zZone > 1.5 ? 1.25 : 0.95;   // ridge darkest, flank and seam more silver
              float pick = step(0.9, fract(zId * 13.7));   // a few paler scales
              float alb = (0.4 + 0.95 * zH) * (0.55 + 0.8 * zId + 0.6 * pick) * zWash * zt * (1.0 - 0.45 * zStr) * (1.0 + 0.9 * zKeel) * (1.0 - 0.85 * zPore);
              float rub = smoothstep(0.55, 0.8, ikN(vW.xy * 37.0 + vW.z * 23.0) * 0.5 + 0.6 * zH * zId);   // worn high spots
              vec3 cb = 1.500 * ink * alb + 1.000 * sil * ((0.022 * df * df + 0.2 * sp + 0.07 * fz * smoothstep(-0.2, 0.6, N.y)) * (0.7 + 0.6 * zId) * zt
                + 0.02 * rub * (0.3 + 0.7 * df) + 0.06 * zKeel * (0.25 + 0.75 * df) + 0.02 * zStr * zFine * (0.3 + 0.7 * df));
              cb *= 1.0 - 0.800 * zSh;
              vec3 pale = mix(vec3(0.7, 0.68, 0.64), vec3(0.58, 0.61, 0.66), zId);
              float lb = 0.03 + 0.15 * df + 0.1 * pow(smoothstep(0.2, 0.9, e), 1.5) + 0.03 * smoothstep(0.0, -0.8, N.y);
              vec3 cp = 0.800 * pale * lb * (0.22 + 1.0 * zH) * (0.7 + 0.6 * zId) * (0.8 + 0.4 * zWash) * (1.0 + 0.5 * zStr) * (0.4 + 0.6 * zEnd) * (1.0 - 0.3 * zKeel)
                + sil * (0.2 * sp + 0.05 * zLip * (0.3 + 0.7 * df)) * (0.5 + 0.5 * zEnd);
              cp *= 1.0 - 0.88 * zSh;
              cp *= 0.7 + 0.3 * smoothstep(0.3, 0.75, dr + 0.3);   // dry-brush breaks in the pale
              float nr2; vec3 L2 = min(lampLight(vW, N, V, uGloss, nr2), vec3(1.5));   // (w68) the lanterns see the relief
              vec3 lmp = 1.000 * L2 * mix(vec3(0.085) * alb, 0.2 * pale * (0.25 + 0.75 * zH) * (0.4 + 0.6 * zEnd), zBel) * (1.0 - 0.7 * zSh);
              col = mix(col, mix(cb, cp, zBel) + lmp + uLampCol * lampW * 0.02 * zBel, uShapeK); }
          #endif
          float glint = pow(max(dot(reflect(-V, N), uKey), 0.0), 12.0);
          col += edgeHi * (1.0 - 0.8 * uIntroK) * (mix(vec3(0.55, 0.42, 0.24) * (0.022 + 0.14 * glint), vec3(0.6, 0.65, 0.73) * 1.800 * (0.045 + 0.22 * glint + 0.06 * smoothstep(-0.2, 0.8, N.y)), uShapeK) + uLampCol * lampW * 0.05);   // (墨龍 5) old-gold scale edges, (16) silver rims after the opening
          #ifdef TOOTH
            // (墨龍) teeth are strokes of paper left unpainted: flat paper white, the brush's dry edge breaking the side
            // that turns away, ink at the root where it meets the gum
            { float lev = (0.16 + 0.22 * uIntroF + 0.1 * lampW) * (1.0 - 0.4 * uIntroK);
              float e = abs(dot(N, V)), br = ikN(vec2(vUv.x * 9.0, vUv.y * 40.0));
              col = vec3(0.84, 0.8, 0.71) * lev * (0.8 + 0.2 * br);
              col *= smoothstep(0.08, 0.3 + 0.1 * br, e);
              col *= mix(0.1, 1.0, smoothstep(0.0, 0.35, vUv.x)); }
          #endif
          #ifdef SAC
            // (頭と口 ②) depth 0 at the lips .. 1 in the throat. Read by the fall of light into the dark and wet glints on
            // the roof's folds and the tongue, not by a flat colour
            #ifdef TONGUE
              float dep = mix(0.75, 0.12, vUv.x); float wet = 1.0;
            #else
              float dep = vUv.x;
              float wet = (1.0 - smoothstep(0.25, 0.45, vUv.y)) * pow(0.5 + 0.5 * sin(dep * 44.0 + 1.2), 4.0) * (1.0 - smoothstep(0.45, 0.7, dep));
            #endif
            float fall = pow(1.0 - smoothstep(0.0, 0.95, dep), 1.8);
            vec3 sc = uColor * (0.05 + 0.95 * fall);
            // a mottled wet membrane (small ridges and blotches), so no stretch of the sac reads as one flat colour
            // head-space coordinates: sacUv.y is constant along a ring, so noise on (dep, uv.y) made long flat bands
            vec3 hq = (uHeadInv * vec4(vW, 1.0)).xyz; vec2 rq = vec2(hq.x + hq.y, hq.z);
            float rug = ikN(rq * 70.0) * 0.45 + ikN(rq * 210.0) * 0.35 + ikN(rq * 640.0) * 0.2;
            sc *= 0.3 + 1.4 * rug;
            vec3 Ls = normalize(V + vec3(0.25, 0.5, 0.0));
            // the lanterns are damped in here (a lit floor read as a flat red slab) and a dim light from the opening
            // keeps the far cheek wall from going to a black hole
            // (墨龍) no wet flesh: the mouth is ink, with a vermilion wash bleeding in from the lips and fading into the
            // dark of the throat; the wash breaks in soft blots like pigment on damp paper, never glints
            float lev = 0.055 + 0.16 * uIntroF + 0.07 * lampW;
            // (墨龍 2) the mottle read as meat / rust: a smooth wet-into-wet bleed of clean 朱 into the ink, no speckle
            float bleed = ikN(rq * 9.0) * 0.6 + ikN(rq * 23.0) * 0.4;
            float sT = dep + 0.04 * (bleed - 0.5);   // (墨龍 4) small wobble only: a wide one broke the stroke into blotches
            // (墨龍 3) the lip edge of the palate stays ink (it read as a floating orange flap): 朱 is one stroke a little in
            // (墨龍 4) the wide dim wash still read as brown flesh: the mouth is ink, with ONE thin clean 朱 stroke a little
            // inside the lips (narrow band, brighter pigment so it reads vermilion, not rust)
            float shuW = smoothstep(0.09, 0.094, sT) * (1.0 - smoothstep(0.104, 0.108, sT));   // (reviewer F3) one crisp line
            shuW *= 0.85 + 0.3 * ikN(rq * 120.0);                        // paper grain along the stroke
            #ifdef TONGUE
              shuW = 0.0;                                                // the tongue stays ink
            #endif
            col = mix(vec3(0.008, 0.007, 0.007), vec3(0.5, 0.04, 0.025) * (0.25 + lev), shuW);
          #endif
          col = applyFog(col, length(vW - cameraPosition));
          #ifndef SAC
            { vec3 gd = uGemP - vW; float gl = length(gd), ga = uGemK * exp(-max(gl - uGemR, 0.0) / (uGemR * 2.6));   // (墨龍 16 w69) the jewel warms the ink near it
              col += 1.800 * vec3(1.0, 0.5, 0.16) * ga * (0.25 + 0.75 * max(dot(N, gd / max(gl, 1e-4)), 0.0)) * 0.085; }
          #endif
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
  }

  await __Y('tube builder');
  // ---------------------------------------------------------------- tube builder
  class Strand {
    // sub > 1 puts extra rings between the spine points (Catmull-Rom), so a body seen from very close stays round and
    // smoothly bent; relief(ring 0..1) is a 0..1 height profile that this.relief (0 = off) pushes out of the surface
    constructor(n, m, mat, rfn, sub = 1, relief = null) {
      this.n = n; this.m = m; this.sub = sub;
      const M = m + 1, nn = (this.nn = (n - 1) * sub + 1);
      this.T = []; this.N = []; this.B = [];
      for (let i = 0; i < n; i++) { this.T.push(new THREE.Vector3()); this.N.push(new THREE.Vector3()); this.B.push(new THREE.Vector3()); }
      this.r = new Float32Array(n);
      for (let i = 0; i < n; i++) this.r[i] = rfn(n > 1 ? i / (n - 1) : 0);
      this.relief = 0; this.rh = null; this.nose = false;   // nose: the first span closes to a round end
      if (relief) { this.rh = new Float32Array(nn); for (let q = 0; q < nn; q++) this.rh[q] = relief(q / (nn - 1)); }
      this.cs = new Float32Array(M * 2);
      for (let j = 0; j < M; j++) { const th = (j / m) * Math.PI * 2; this.cs[j * 2] = Math.cos(th); this.cs[j * 2 + 1] = Math.sin(th); }
      this.pos = new Float32Array(nn * M * 3); this.nor = new Float32Array(nn * M * 3);
      const uv = new Float32Array(nn * M * 2);
      for (let i = 0; i < nn; i++) for (let j = 0; j < M; j++) { const k = (i * M + j) * 2; uv[k] = i / (nn - 1); uv[k + 1] = j / m; }
      const idx = [];
      for (let i = 0; i < nn - 1; i++) for (let j = 0; j < m; j++) {
        const a = i * M + j, b = a + 1, c = a + M, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      this.geo = g;
      this.mesh = new THREE.Mesh(g, mat);
      this.mesh.frustumCulled = false;
      this.up = new THREE.Vector3(0, 1, 0);
    }
    update(P, upHint) {
      const { n, m, T, N, B } = this, M = m + 1;
      for (let i = 0; i < n; i++) {
        T[i].subVectors(P[Math.max(i - 1, 0)], P[Math.min(i + 1, n - 1)]).negate();
        if (T[i].lengthSq() < 1e-12) T[i].copy(i ? T[i - 1] : _v.set(0, 0, -1));
        T[i].normalize();
      }
      N[0].copy(upHint).addScaledVector(T[0], -upHint.dot(T[0]));
      if (N[0].lengthSq() < 1e-6) N[0].copy(this.up).addScaledVector(T[0], -this.up.dot(T[0]));
      if (N[0].lengthSq() < 1e-6) N[0].set(T[0].y, -T[0].x, 0).add(_v.set(0, 0, 1e-3));
      N[0].normalize(); this.up.copy(N[0]);
      B[0].crossVectors(T[0], N[0]);
      for (let i = 1; i < n; i++) {
        N[i].copy(N[i - 1]).addScaledVector(T[i], -N[i - 1].dot(T[i]));
        if (N[i].lengthSq() < 1e-10) N[i].copy(N[i - 1]);
        N[i].normalize();
        B[i].crossVectors(T[i], N[i]);
      }
      const pos = this.pos, nor = this.nor, sub = this.sub, cs = this.cs, nn = this.nn, rh = this.relief > 0 ? this.rh : null;
      for (let q = 0; q < nn; q++) {
        const i = Math.min(n - 1, (q / sub) | 0), f = (q - i * sub) / sub;
        let px, py, pz, ax, ay, az, bx, by, bz, r;
        if (f === 0) {
          const p = P[i], Ni = N[i], Bi = B[i];
          px = p.x; py = p.y; pz = p.z; ax = Ni.x; ay = Ni.y; az = Ni.z; bx = Bi.x; by = Bi.y; bz = Bi.z; r = this.r[i];
        } else {
          const p0 = P[Math.max(i - 1, 0)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(i + 2, n - 1)];
          const f2 = f * f, f3 = f2 * f;
          const w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1, w2 = -1.5 * f3 + 2 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2;
          px = p0.x * w0 + p1.x * w1 + p2.x * w2 + p3.x * w3; py = p0.y * w0 + p1.y * w1 + p2.y * w2 + p3.y * w3; pz = p0.z * w0 + p1.z * w1 + p2.z * w2 + p3.z * w3;
          const Na = N[i], Nb = N[i + 1], Ba = B[i], Bb = B[i + 1];
          ax = Na.x + (Nb.x - Na.x) * f; ay = Na.y + (Nb.y - Na.y) * f; az = Na.z + (Nb.z - Na.z) * f;
          bx = Ba.x + (Bb.x - Ba.x) * f; by = Ba.y + (Bb.y - Ba.y) * f; bz = Ba.z + (Bb.z - Ba.z) * f;
          const la = 1 / (Math.hypot(ax, ay, az) || 1), lb = 1 / (Math.hypot(bx, by, bz) || 1);
          ax *= la; ay *= la; az *= la; bx *= lb; by *= lb; bz *= lb;
          r = this.r[i] + (this.r[i + 1] - this.r[i]) * f;
        }
        if (rh) r *= 1 + this.relief * rh[q];
        if (q < sub && this.nose) r *= Math.sqrt(1 - (1 - q / sub) * (1 - q / sub));
        for (let j = 0; j < M; j++) {
          const c = cs[j * 2], sn = cs[j * 2 + 1];
          const nx = ax * c + bx * sn, ny = ay * c + by * sn, nz = az * c + bz * sn;
          const k = (q * M + j) * 3;
          pos[k] = px + nx * r; pos[k + 1] = py + ny * r; pos[k + 2] = pz + nz * r;
          nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
        }
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.normal.needsUpdate = true;
    }
  }
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3();

  class Ribbon {
    constructor(k, mat) {
      this.k = k;
      this.pos = new Float32Array(k * 2 * 3); this.nor = new Float32Array(k * 2 * 3);
      const uv = new Float32Array(k * 2 * 2), idx = [];
      for (let i = 0; i < k; i++) { uv[i * 4] = i / (k - 1); uv[i * 4 + 1] = 0; uv[i * 4 + 2] = i / (k - 1); uv[i * 4 + 3] = 1; }
      for (let i = 0; i < k - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
    }
    set(i, base, tip, n) {
      const p = this.pos, q = this.nor, a = i * 6;
      p[a] = base.x; p[a + 1] = base.y; p[a + 2] = base.z; p[a + 3] = tip.x; p[a + 4] = tip.y; p[a + 5] = tip.z;
      q[a] = q[a + 3] = n.x; q[a + 1] = q[a + 4] = n.y; q[a + 2] = q[a + 5] = n.z;
    }
    done() { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; }
  }

  // (墨龍 5, owner: "whiskers and hair fluttering in flight") the dragon's speed blows every hair chain back and makes it
  // whip faster and wider
  const hairWind = new THREE.Vector3(); let hairFlut = 0, hairPh = 0, manePh = 0, maneLift = 0;
  // Follow-the-leader chain for whiskers / mane / beard.
  class Chain {
    constructor(count, spacing) {
      this.p = Array.from({ length: count }, () => new THREE.Vector3());
      this.s = spacing; this.init = false;
    }
    update(root, sprout, t, seed, droop) {
      const p = this.p;
      if (!this.init) { for (let k = 0; k < p.length; k++) p[k].copy(root).addScaledVector(sprout, k * this.s); this.init = true; }
      p[0].copy(root);
      for (let k = 1; k < p.length; k++) {
        const bias = 1.6 * Math.pow(0.55, k - 1);
        _w.subVectors(p[k], p[k - 1]).normalize()
          .addScaledVector(sprout, bias);
        // (kenshou 9b) at rest (hairFlut 0) the amplitude is exactly the pre-build-5 one
        const kk = k / p.length, fa = (1 + 3.2 * hairFlut) * (1 + (kk - 0.6) * hairFlut);
        _w.x += Math.sin(hairPh * 2.6 + k * 0.7 + seed) * 0.12 * fa;
        _w.y += Math.cos(hairPh * 2.1 + k * 0.5 + seed * 1.7) * 0.1 * fa - droop * (1 - 0.7 * hairFlut);
        _w.z += Math.sin(hairPh * 1.7 + k * 0.6 + seed * 2.3) * 0.08 * fa;
        _w.addScaledVector(hairWind, 0.9 * hairFlut * kk);
        p[k].copy(p[k - 1]).addScaledVector(_w.normalize(), this.s);
      }
    }
  }

  await __Y('dragon');
  // ---------------------------------------------------------------- dragon
  const dragon = new THREE.Group();
  const _mc = new THREE.Vector3(), _md = new THREE.Vector3(), _mw = new THREE.Vector3(), _mq0 = new THREE.Vector3(), _mq1 = new THREE.Vector3();
  scene.add(dragon);
  const N = Q.spine, SEG = 0.19 * DS;   // 2026-12-10 owner: as long as a real dragon (about 2.5x the old 72 x 0.15)
  // sumi ink body (#14110e-#1e1a16), faint cool-grey rim; horns and whiskers are dark ink with a muted gold line
  const bodyMat = inkMat({ color: '#1e1a16', gloss: 0.55, rim: 0.13, rimCol: '#9aa0aa', defines: { SCALES: 1, WCLIP: 1 }, segs: N });
  // (軽く w76) the room's scales make the body program ~5x slower to build (2.2 s on Iris Xe). The opening (shapeK = 0) draws
  // with a small copy (SCALES_OLD leaves the room-only code out); the full program, unchanged, shares the same uniforms, is
  // built in the background after boot, and the body switches to it once ready. shapeK is held at 0 until then.
  const bodyMatOld = bodyMat.clone(); bodyMatOld.uniforms = bodyMat.uniforms; bodyMatOld.defines = { ...bodyMat.defines, SCALES_OLD: 1 };
  let bodyNewReady = false;
  // dorsal fin: a membrane, not a panel. Dark ribs stand at each spine, the web between them is thinner ink that lets the
  // light through, and the trailing edge sags between the ribs and is torn at two finer scales.
  const finMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uInk: { value: new THREE.Color('#120f0d') }, uShu: { value: new THREE.Color('#2c1410') }, uSil: { value: new THREE.Color('#8c95a2') }, uShapeK: SHAPE_K, uK: { value: 1 }, uIntroK: INTRO_K, uIntroCut: INTRO_CUT, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vDist;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uInk; uniform vec3 uShu; uniform vec3 uSil; uniform float uShapeK; uniform float uK; uniform float uIntroK; uniform float uIntroCut;
      ${FOG}
      varying vec2 vUv; varying float vDist;
      float h1(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
      float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
      void main() {
        // vUv.x: along the back, vUv.y: from the spine out to the edge of the fin
        float s = vUv.x * uK, rd = abs(fract(s + 0.5) - 0.5) * 2.0;   // 0 on a rib, 1 midway between two
        float cut = 1.0 - rd * (0.2 + 0.34 * n1(s * 1.3 + 7.0)) - 0.2 * n1(s * 5.3 + 2.0) - 0.1 * n1(s * 17.0) - 0.05 * n1(s * 47.0);
        float edge = smoothstep(cut, cut - 0.035, vUv.y);
        float rib = smoothstep(0.3 - 0.2 * vUv.y, 0.04, rd);
        float streak = 0.72 + 0.56 * n1(s * 23.0 + 3.0) * n1(s * 61.0);   // dry-brush streaks running out to the edge
        float web = (0.52 + 0.26 * n1(s * 2.1 + vUv.y * 2.6)) * streak * (1.0 - 0.4 * vUv.y) + 0.55 * smoothstep(0.4, 0.0, vUv.y);
        float a = edge * clamp(max(web, rib * 0.96), 0.0, 0.97);
        a = mix(a, smoothstep(0.2, 0.35, a) * 0.95, uIntroK);   // (5の7) in the opening the half-clear web read as grey glass sheets: solid ink there
        a *= 1.0 - uIntroK * (1.0 - smoothstep(2.0, 4.5, vDist));   // (5の7: from further off; the half-faded blades read as grey sheets) at the lens the spines are huge straight-edged blades: let them go
        float cw = s * 0.220 + 0.45 * n1(s * 0.4 + 3.0), ci = floor(cw), cx = fract(cw), ch = h1(ci + 0.37), hc = 0.5 + 0.5 * h1(ci * 1.7 + 5.1);
        float pk = 0.6 + 0.25 * h1(ci + 9.0), prof = 0.0;
        if (ch < 0.42) prof = hc * (cx < pk ? pow(cx / pk, 1.8) : pow((1.0 - cx) / (1.0 - pk), 0.5));   // a flame tooth: a slow rise, a hooked drop
        else if (ch < 0.66) prof = hc * max(1.0 - abs(cx - 0.32) / 0.32, 0.62 * (1.0 - abs(cx - 0.78) / 0.22));   // a saw pair
        else if (ch < 0.92) { float k5 = cx * (4.0 + floor(3.0 * h1(ci + 2.0))), kk = floor(k5);   // a brushy tuft of thin spikes
          prof = hc * (0.4 + 0.6 * h1(ci * 7.0 + kk)) * pow(1.0 - abs(fract(k5) - 0.5) * 2.0, 0.7) * (0.35 + 0.65 * sin(3.1416 * cx)); }
        float cutN = max(0.1 + 0.06 * n1(s * 2.3), prof) - 0.04 * n1(s * 31.0);
        float aN = smoothstep(cutN, cutN - 0.03, vUv.y) * 0.97;
        aN *= 1.0 - 0.75 * smoothstep(0.5, 1.0, vUv.y / max(cutN, 0.01)) * smoothstep(0.42, 0.6, n1(s * 43.0 + vUv.y * 1.5));   // flying white toward the tips
        a = mix(a, aN, uShapeK);
        if (a < 0.01 || vDist < uIntroCut) discard;   // (5の7) cut with the body near the lens
        vec3 fc = mix(uInk, uShu, 0.3 * vUv.y * (1.0 - rib));
        vec3 fcN = uInk * 0.75 + uSil * (0.42 * smoothstep(cutN - 0.1, cutN - 0.035, vUv.y) + 0.06 * n1(s * 19.0 + 1.0) * smoothstep(0.0, 0.5, vUv.y));
        fc = mix(fc, fcN, uShapeK);   // (墨龍 16 w70)
        gl_FragColor = vec4(applyFog(fc * (1.0 - 0.7 * uIntroK), vDist), a);
        #include <colorspace_fragment>
      }`,
  });
  const plainMat = inkMat({ color: '#1a1612', gloss: 0.5, rim: 0.13, rimCol: '#9aa0aa' });
  const headMat = inkMat({ color: '#1a1612', gloss: 0.5, rim: 0.13, rimCol: '#9aa0aa', defines: { HEAD: 1 } });   // (頭と口 ③) skull and jaw: own light in the opening
  const hairMat = inkMat({ color: '#14110e', gloss: 0.2, rim: 0.22, rimCol: '#a8915e', defines: { TIPU: 1 }, accent: '#5c4c32' });
  const hornMat = inkMat({ color: '#4a3d2c', gloss: 0.55, rim: 0.45, rimCol: '#c8ad72' });   // (墨龍 6) old-bone claws (the horns use antlerMat)
  const HS = DS * (TALL0 ? 0.95 : 1.05);   // head scale
  // the tail runs out to a point (the tube has no end cap, so it must never end at a visible width)
  const radius = (u) => DS * (0.27 + 0.07 * smooth(0, 0.1, u)) * (1 - 0.9 * smooth(0.16, 1, u)) * Math.sqrt(1 - 0.996 * Math.pow(Math.max(0, (u - 0.84) / 0.16), 2));
  // (墨龍 6) dragon silhouette after the opening: a slim neck, the girth peaking around the forelegs-to-mid body, then
  // a long taper to the tail (the old profile was one even tube and read as an eel). The opening keeps the old profile.
  const radiusD = (u) => DS * (0.2 + 0.24 * smooth(0, 0.28, u)) * (1 - 0.88 * smooth(0.32, 1, u)) * Math.sqrt(1 - 0.996 * Math.pow(Math.max(0, (u - 0.84) / 0.16), 2));
  function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  // 32 sides and 4 rings per spine point: in the opening the body passes within a unit of the lens. The relief follows
  // the painted scale rows (each row lifts toward its free edge), so the outline up close is scaled, not ruled
  const body = new Strand(N, 32, bodyMatOld, radius, 4, (u) => { const f = (u * N * 1.4) % 1; return f < 0.62 ? f / 0.62 : (1 - f) / 0.38; });
  body.nose = true;   // the neck end sits inside the head; closed, so its rim never shows when the head is at the lens
  const bodyR0 = Float32Array.from(body.r), bodyR1 = Float32Array.from(body.r, (_, i) => radiusD(i / (N - 1)));
  let shapeK = 0;
  dragon.add(body.mesh);
  const P = [], Pd = [];
  for (let i = 0; i < N; i++) { P.push(new THREE.Vector3(-6 - i * SEG, 3, -3)); Pd.push(new THREE.Vector3()); }
  const D = { head: P[0], vel: new THREE.Vector3(2, 0, 0), speed: 0, slow: 0, phase: 0, lastFlick: 0, lock: -1 };
  // touch lighting: the head or any of the first spine points within TOUCH_R of a lantern
  const TOUCH_R = 1.6, TOUCH_PTS = 8;
  function spineDist(v) { let m = Infinity; for (let k = 0; k < TOUCH_PTS; k++) m = Math.min(m, P[k].distanceTo(v)); return m; }

  // dorsal fin (zig-zag) and tail fins
  const finFrom = 3, finTo = N - 7, finK = finTo - finFrom;
  const fin = new Ribbon(finK, finMat); dragon.add(fin.mesh); finMat.uniforms.uK.value = finK - 1;
  // spine heights: tall and short still alternate, but no two are the same and now and then one is nearly missing
  const finJ = (() => { const r = rng(71); return Array.from({ length: finK }, (_, k) => (k % 2 === 0 ? 0.65 + r() * 0.55 : 0.18 + r() * 0.45) * (r() < 0.1 ? 0.35 : 1)); })();
  const brushMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uInk: { value: new THREE.Color('#15110e') }, uShu: { value: new THREE.Color('#4a1a14') }, uShapeK: SHAPE_K, uIntroK: INTRO_K, uIntroCut: INTRO_CUT, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vDist;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uInk; uniform vec3 uShu; uniform float uShapeK; uniform float uIntroK; uniform float uIntroCut;
      ${FOG}
      varying vec2 vUv; varying float vDist;
      float h1(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
      void main() {
        // vUv.x: along the tail (body -> tip), vUv.y: from the spine out to the brush tip
        // (reviewer 2026-12-10 N1, root cause by A/B with the brush off) each of 46 hairs had its own random reach, so the
        // outer edge was a row of separate hair ends: from afar only the longest showed, as a dotted line. The outline
        // now follows one slow wave along the tail; the hairs only shade the ink inside it (never below 0.6)
        float n = mix(h1(floor(vUv.x * 5.0) + 3.0), h1(floor(vUv.x * 5.0) + 4.0), smoothstep(0.0, 1.0, fract(vUv.x * 5.0)));
        float reach = 0.7 + 0.28 * n;
        reach = mix(reach, 0.5 + 0.2 * n + 0.3 * pow(abs(sin(vUv.x * 11.0 + n * 2.5)), 2.5), uShapeK);   // (墨龍 16) flame tongues
        float hx = vUv.x * 46.0, hair = floor(hx), hf = smoothstep(0.0, 1.0, fract(hx));
        float streak = mix(0.6, 1.0, mix(h1(hair + 17.0), h1(hair + 18.0), hf));
        float a = smoothstep(reach, reach - 0.3, vUv.y) * streak * pow(1.0 - 0.6 * vUv.y, 0.8) * smoothstep(0.0, 0.25, vUv.x) * 0.85;
        a *= 1.0 - uIntroK * (1.0 - smoothstep(0.9, 2.2, vDist));   // as the fin: no flat blades across the lens
        if (a < 0.01 || vDist < uIntroCut) discard;   // (5の7) cut with the body near the lens
        vec3 col = applyFog(mix(uInk, uShu, vUv.y * 0.7), vDist);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const tailUp = new Ribbon(7, brushMat), tailDn = new Ribbon(7, brushMat);
  dragon.add(tailUp.mesh, tailDn.mesh);

  // head (built facing +z). The skull-and-snout and the lower jaw are each one lofted shell: rings of points along z,
  // shaped by keyed half-width / top / bottom profiles and a few sculpted swells (brow, nostril, cheek), so the
  // outline is one drawn line from crown to nose and nothing in it is a ball or a cone.
  const HEAD_X = 1.22, HEAD_Y = 1.38, HEAD_Z = 0.62;   // (墨龍 15) a short, deep, heavy head
  const head = new THREE.Group(); head.scale.set(HS * HEAD_X, HS * HEAD_Y, HS * HEAD_Z); dragon.add(head);
  // antlers and the crown mane live in a group that undoes the stretch, so they are placed in the head's seen units
  const crown = new THREE.Group(); crown.scale.set(1 / HEAD_X, 1 / HEAD_Y, 1 / HEAD_Z); head.add(crown);
  const addPart = (geo, mat, p, s = [1, 1, 1], rx = 0, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.rotation.set(rx, ry, 0); head.add(m); return m;
  };
  const hrng = rng(53);
  const gss = (v, c, s) => Math.exp(-(((v - c) / s) ** 2));
  // keys: [z, centre y, half width, top, bottom]; Catmull-Rom between the keys
  const cr = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  const prof = (keys, z) => {   // [centre y, half width, top, bottom] of a lofted shell at z
    const nk = keys.length; z = Math.min(keys[nk - 1][0], Math.max(keys[0][0], z));
    let k = 0; while (k < nk - 2 && z > keys[k + 1][0]) k++;
    const K0 = keys[Math.max(0, k - 1)], K1 = keys[k], K2 = keys[k + 1], K3 = keys[Math.min(nk - 1, k + 2)];
    const u = (z - K1[0]) / (K2[0] - K1[0]);
    const f = (c) => cr(K0[c], K1[c], K2[c], K3[c], u);
    return [f(1), Math.max(0.002, f(2)), Math.max(0.002, f(3)), Math.max(0.002, f(4))];
  };
  const loft = (keys, steps, M, sculpt) => {
    const n = steps + 1, nk = keys.length, pos = new Float32Array((n * M + 2) * 3), uv = new Float32Array((n * M + 2) * 2), idx = [];
    const zs = keys[0][0], ze = keys[nk - 1][0];
    for (let i = 0; i < n; i++) {
      const z = zs + (ze - zs) * (i / steps);
      const [yc, w, tp, bt] = prof(keys, z);
      for (let j = 0; j < M; j++) {
        const a = (j / M) * Math.PI * 2, sx = Math.sin(a), cy = Math.cos(a);
        _v.set(w * Math.sign(sx) * Math.pow(Math.abs(sx), 0.8), yc + (cy > 0 ? tp : bt) * Math.sign(cy) * Math.pow(Math.abs(cy), 0.8), z);
        if (sculpt) sculpt(_v, cy);
        const q = i * M + j;
        pos[q * 3] = _v.x; pos[q * 3 + 1] = _v.y; pos[q * 3 + 2] = _v.z; uv[q * 2] = i / steps; uv[q * 2 + 1] = j / M;
      }
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + ((j + 1) % M), c = a + M, d = b + M;
      idx.push(a, c, b, b, c, d);
    }
    const c0 = n * M, c1 = c0 + 1;
    pos[c0 * 3 + 1] = keys[0][1]; pos[c0 * 3 + 2] = zs; pos[c1 * 3 + 1] = keys[nk - 1][1]; pos[c1 * 3 + 2] = ze; uv[c1 * 2] = 1;
    for (let j = 0; j < M; j++) { const j1 = (j + 1) % M; idx.push(c0, j, j1, c1, steps * M + j1, steps * M + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // skull and snout: heavy brow dropping to a long narrow bridge, a swollen upturned nose, cheeks flaring at the back
  const EYE_X = 0.118, EYE_Y = 0.17, EYE_Z = 0.245, EYE_DENT = 0.03, EYE_S = 0.82, EYE_YAW = 0.3, EYE_ROLL = 0.42;   // (墨龍 15) the eye on the face plane
  const SK_E = (z) => 0.8 - 0.36 * smooth(0.2, 0.34, z);   // section: round at the crown, boxy on the muzzle
  const SKULL_K = [
    [-0.36, 0.05, 0.01, 0.01, 0.01], [-0.3, 0.05, 0.14, 0.12, 0.12], [-0.14, 0.05, 0.2, 0.165, 0.15], [0.02, 0.06, 0.215, 0.18, 0.14],
    // (頭と口 ①) the snout is broad and flat and ends in a blunt rounded face (was narrow, closing to one point: the radial
    // streaks of the cone end read from the front)
    // low, so the brows and eyes stand above it head-on
    // (墨龍 15) brow line at z 0.13-0.2, then the face plane (a steep step down and in), then a short boxy muzzle
    [0.13, 0.065, 0.215, 0.185, 0.12], [0.2, 0.06, 0.2, 0.18, 0.105], [0.275, 0.04, 0.14, 0.105, 0.09], [0.35, 0.03, 0.108, 0.088, 0.075],
    [0.5, 0.025, 0.096, 0.078, 0.068], [0.66, 0.025, 0.092, 0.07, 0.066], [0.78, 0.025, 0.094, 0.074, 0.062], [0.85, 0.022, 0.082, 0.06, 0.05],
    [0.89, 0.02, 0.056, 0.04, 0.034], [0.9, 0.02, 0.006, 0.006, 0.006],
  ];
  addPart(loft(SKULL_K, small ? 60 : 128, small ? 36 : 72, (p, cy) => {
    const sg = Math.sign(p.x);
    if (cy > 0) {   // (墨龍 15) the top half's section goes from round (crown) to boxy (muzzle): flat top, hard edges
      const [yc, w, tp] = prof(SKULL_K, p.z), e = SK_E(p.z), sx = Math.sqrt(Math.max(0, 1 - cy * cy));
      p.x = sg * w * Math.pow(sx, e); p.y = yc + tp * Math.pow(cy, e);
    }
    const ax = Math.abs(p.x);
    if (cy > -0.25) {
      const brow = smooth(-0.04, 0.12, p.z) * smooth(0.3, 0.2, p.z) * gss(ax, 0.14, 0.075);
      p.y += 0.06 * brow; p.x += sg * 0.02 * brow;                         // brow masses: the top edge of the face plane
      p.y -= 0.04 * gss(ax, 0, 0.045) * gss(p.z, 0.2, 0.07);               // the frown: a notch between the brows
      p.y += 0.016 * gss(p.z, 0.82, 0.04) * gss(ax, 0.06, 0.03);          // nostril mounds
      p.y += 0.02 * gss(ax, 0, 0.03) * smooth(0.1, -0.1, p.z);             // crest along the crown
    }
    {   // eye sockets: hollows pressed back into the face plane, the bridge left standing between them
      const eyeD = gss(p.z, EYE_Z, 0.05) * gss(p.y, EYE_Y, 0.045) * gss(ax, EYE_X, 0.05);
      p.z -= EYE_DENT * eyeD;
    }
    p.x += sg * 0.03 * gss(p.y, 0.03, 0.05) * smooth(0.34, 0.2, p.z) * smooth(-0.3, -0.1, p.z);   // cheekbones
    p.x += sg * 0.05 * gss(p.z, -0.12, 0.09) * gss(p.y, -0.03, 0.08);      // cheek flare
    if (cy < 0) p.y += 0.012 * Math.sin(p.z * 34 + 1) * smooth(0.2, 0.4, p.z) * gss(ax, 0.1, 0.05);   // lip line
  }), headMat, [0, 0, 0]);
  // lower jaw, hinged under the cheeks; it hangs open (wider during the opening) so the mouth is a gap of light
  const jaw = new THREE.Group(); jaw.position.set(0, -0.07, -0.03); jaw.rotation.x = 0.1; head.add(jaw);
  const JAW_K = [
    // (頭と口 ①) about 1.5x wider at the front, so the mouth seen head-on is a wide trapezoid
    [-0.1, 0, 0.01, 0.01, 0.01], [-0.04, 0, 0.175, 0.05, 0.075], [0.14, 0, 0.17, 0.042, 0.075], [0.34, 0, 0.112, 0.034, 0.058],
    [0.54, 0, 0.092, 0.03, 0.052], [0.68, 0.004, 0.09, 0.034, 0.055], [0.75, 0.01, 0.064, 0.022, 0.03], [0.768, 0.012, 0.008, 0.008, 0.008],
  ];
  jaw.add(new THREE.Mesh(loft(JAW_K, small ? 26 : 40, small ? 18 : 32, (p) => { p.y -= 0.02 * gss(p.z, 0.66, 0.06) * gss(p.x, 0, 0.06); }), headMat));
  // (頭と口 ②) the inside of the mouth: one closed sac from the lips to the throat (was three black ovals shown only in
  // the swallow). Each ring is one closed loop: the roof just under the skull (head space), the floor just over the jaw
  // (jaw space, carried by the jaw's hinge every frame) and the cheek walls between their corners, so at any gape there
  // is no gap. Deep in, every ring eases into a round throat in head space, well behind the lens's deepest point (z ~0.02)
  // plus the near cut. Inside: dark red-black at the lips, black down the throat; outside: black. Not cut by INTRO_CUT.
  const sacMat = inkMat({ color: '#5a1a12', gloss: 0.6, rim: 0, defines: { SAC: 1 }, side: THREE.DoubleSide });
  const skullUnder = (x, z) => { const [yc, w, , bt] = prof(SKULL_K, z); const sa = Math.pow(Math.min(1, Math.abs(x) / w), 1.25); return yc - bt * Math.pow(Math.sqrt(Math.max(0, 1 - sa * sa)), 0.8) + 0.012 * Math.sin(z * 34 + 1) * smooth(0.2, 0.4, z) * gss(Math.abs(x), 0.1, 0.05); };   // with the skull's wavy lip line (it dipped below the roof: strips of skin behind the side teeth)
  const jawTop = (x, z) => { const [yc, w, tp] = prof(JAW_K, z); const sa = Math.pow(Math.min(1, Math.abs(x) / w), 1.25); return yc + tp * Math.pow(Math.sqrt(Math.max(0, 1 - sa * sa)), 0.8) - 0.02 * gss(z, 0.66, 0.06) * gss(x, 0, 0.06); };
  const skullTop = (x, z) => { const [yc, w, tp] = prof(SKULL_K, z), e = SK_E(z), sx = Math.pow(Math.min(1, Math.abs(x) / w), 1 / e);
    return yc + tp * Math.pow(Math.sqrt(Math.max(0, 1 - sx * sx)), e) + 0.016 * gss(z, 0.82, 0.04) * gss(Math.abs(x), 0.06, 0.03); };   // (墨龍 15)
  // the lip lines seen from below are a U: narrow at the front, out to the cheeks behind
  const lipU = (z) => Math.min(prof(SKULL_K, z)[1] * 0.85, (0.88 - z) * 1.6 + 0.015);
  const lipL = (z) => Math.min(prof(JAW_K, z)[1] * 0.85, (0.77 - z) * 1.6 + 0.015);
  const SR = small ? 18 : 26, MU = 9, MW = 3, SM = 2 * MU + 2 * MW;   // rings; points on the roof / floor and each wall
  const sacPos = new THREE.BufferAttribute(new Float32Array((SR * SM + 1) * 3), 3);
  const sacUv = new Float32Array((SR * SM + 1) * 2);
  const sacT = (i) => Math.pow(i / (SR - 1), 1.15);
  for (let i = 0; i < SR; i++) for (let j = 0; j < SM; j++) { const q = i * SM + j; sacUv[q * 2] = sacT(i); sacUv[q * 2 + 1] = j < MU ? 0 : j < MU + MW ? 0.5 : j < 2 * MU + MW ? 1 : 0.5; }
  sacUv[SR * SM * 2] = 1;
  const sacNorm = new THREE.BufferAttribute(new Float32Array((SR * SM + 1) * 3), 3);
  const sacParts = [[0, 0.22, 'sacLip'], [0.22, 0.7, 'sac'], [0.7, 1.01, 'sacThroat']].map(([a, b, id]) => {
    const idx = [];
    for (let i = 0; i < SR - 1; i++) {
      if (sacT(i) < a - 1e-6 || sacT(i) >= b - 1e-6) continue;
      for (let j = 0; j < SM; j++) { const p = i * SM + j, r = i * SM + (j + 1) % SM, c = p + SM, d = r + SM; idx.push(p, r, c, r, d, c); }
    }
    if (b > 1) for (let j = 0; j < SM; j++) idx.push(SR * SM, (SR - 1) * SM + (j + 1) % SM, (SR - 1) * SM + j);   // throat cap
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', sacPos); g.setAttribute('normal', sacNorm); g.setAttribute('uv', new THREE.BufferAttribute(sacUv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, sacMat); m.frustumCulled = false; m.userData.labId = id; head.add(m);
    return m;
  });
  const sacAll = new THREE.BufferGeometry(); sacAll.setAttribute('position', sacPos);
  sacAll.setIndex([].concat(...sacParts.map((m) => Array.from(m.geometry.index.array))));
  const _sp = new THREE.Vector3(), _sl = [];
  let sacFlip = 0;
  function sacUpdate() {
    jaw.updateMatrix();
    const a = sacPos.array;
    for (let i = 0; i < SR; i++) {
      const t = sacT(i), zu = 0.82 - 1.04 * t, zl = 0.72 - 0.95 * t;
      const b = smooth(0.5, 0.92, t), ty = -0.06, trx = 0.075 - 0.025 * t, try_ = 0.065 - 0.02 * t;
      const wu = lipU(Math.max(zu, 0.14)) * (1 - 0.25 * smooth(0.5, 1, t)), wl = lipL(Math.max(zl, -0.04)) * (1 - 0.25 * smooth(0.5, 1, t));
      const fold = (1 - smooth(0.45, 0.7, t)) * Math.pow(0.5 + 0.5 * Math.sin(t * 44), 6);
      _sl.length = 0;
      for (let j = 0; j < MU; j++) {   // roof, right to left, with cross folds
        const x = wu * (1 - 2 * j / (MU - 1));
        // the lip rings' roof bows forward along the teeth's U arch to the snout tip (a straight front edge left a strip
        // of skull skin between the front teeth and the sac); the corners stay put, so the cheek walls do not slant
        const zr = zu + Math.max(0, Math.min(0.885, 0.88 - (Math.abs(x) - 0.015) / 1.6) - zu) * (1 - smooth(0, 0.25, t));
        _sl.push([x, skullUnder(x, Math.max(zr, 0.14)) - 0.006 - 0.006 * fold * (1 - Math.abs(x) / wu), zr]);
      }
      const lo = [];
      for (let j = 0; j < MU; j++) {   // floor, left to right, with the groove the tongue lies in (jaw space)
        const x = -wl * (1 - 2 * j / (MU - 1));
        _sp.set(x, jawTop(x, Math.max(zl, -0.04)) + 0.009 - 0.004 * gss(x, 0, 0.045), zl).applyMatrix4(jaw.matrix);
        lo.push([_sp.x, _sp.y, _sp.z]);
      }
      const L = _sl[MU - 1], R = _sl[0], l0 = lo[0], r0 = lo[MU - 1];
      for (let k = 1; k <= MW; k++) { const f = k / (MW + 1); _sl.push([L[0] + (l0[0] - L[0]) * f - 0.01 * Math.sin(f * Math.PI), L[1] + (l0[1] - L[1]) * f, L[2] + (l0[2] - L[2]) * f]); }
      _sl.push(...lo);
      for (let k = 1; k <= MW; k++) { const f = k / (MW + 1); _sl.push([r0[0] + (R[0] - r0[0]) * f + 0.01 * Math.sin(f * Math.PI), r0[1] + (R[1] - r0[1]) * f, r0[2] + (R[2] - r0[2]) * f]); }
      let cy = 0; for (const p of _sl) cy += p[1]; cy /= SM;
      for (let j = 0; j < SM; j++) {
        const p = _sl[j], ph = Math.atan2(p[1] - cy, p[0]);
        const q = (i * SM + j) * 3;
        a[q] = p[0] + (Math.cos(ph) * trx - p[0]) * b; a[q + 1] = p[1] + (ty + Math.sin(ph) * try_ - p[1]) * b; a[q + 2] = p[2] + (zu - p[2]) * b;
      }
    }
    const c = SR * SM * 3; a[c] = 0; a[c + 1] = -0.06; a[c + 2] = 0.82 - 1.04 - 0.03;
    sacPos.needsUpdate = true;
    sacAll.computeVertexNormals();
    // the inside is the front face: point the normals into the sac (towards the ring's own axis)
    const nn = sacAll.getAttribute('normal');
    if (!sacFlip) { const i = (SR >> 1) * SM + (MU >> 1); sacFlip = nn.getY(i) < 0 ? 1 : -1; }   // mid roof normal must point down
    for (let k = 0; k < nn.count; k++) { sacNorm.array[k * 3] = nn.getX(k) * sacFlip; sacNorm.array[k * 3 + 1] = nn.getY(k) * sacFlip; sacNorm.array[k * 3 + 2] = nn.getZ(k) * sacFlip; }
    sacNorm.needsUpdate = true;
  }
  let mouthIn = false; const mouthHid = [];
  // curved spike (fang, mane lock): a tapered strand from base along dir, bending by `bend`
  const spike = (parent, mat, base, dir, len, r, bend, n = 6, pw = 0.9) => {
    const b = new THREE.Vector3(...base), d = new THREE.Vector3(...dir).normalize(), bv = new THREE.Vector3(...bend), pts = [];
    for (let i = 0; i < n; i++) { const u = i / (n - 1); pts.push(b.clone().addScaledVector(d, len * u).addScaledVector(bv, len * u * u)); }
    const st = new Strand(n, 7, mat, (u) => r * Math.pow(1 - u, pw) + 0.0015);
    st.update(pts, Math.abs(d.y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
    parent.add(st.mesh); return st.mesh;
  };
  const toothMat = inkMat({ color: '#6e6453', gloss: 0.5, rim: 0.1, rimCol: '#b09a66', defines: { TOOTH: 1 } });
  [-1, 1].forEach((s) => {
    // fangs and a broken row of smaller teeth, none the same length
    // (頭と口 ②) on the U of the lip lines (head-on they stand side by side, not one behind another), 6 a side and a big
    // fang, up and down; 2-3x the old lengths
    spike(head, toothMat, [s * lipU(0.72), skullUnder(lipU(0.72), 0.72), 0.72], [s * 0.1, -1, 0.1], 0.11, 0.024, [0, 0, -0.3]);
    [[0.83, 0.07], [0.79, 0.085], [0.64, 0.11], [0.55, 0.12], [0.46, 0.1], [0.37, 0.085]].forEach(([z, l]) => {
      const x = lipU(z), zz = z + (hrng() - 0.5) * 0.02;
      spike(head, toothMat, [s * x, skullUnder(x, zz) + 0.004, zz], [s * 0.12, -1, 0.04], 0.45 * l * (0.85 + hrng() * 0.3), 0.012, [0, 0, -0.2]);
    });
    spike(jaw, toothMat, [s * lipL(0.62), jawTop(lipL(0.62), 0.62), 0.62], [s * 0.12, 1, 0.05], 0.09, 0.021, [0, 0, -0.25]);
    [[0.72, 0.06], [0.68, 0.075], [0.53, 0.1], [0.45, 0.1], [0.37, 0.085], [0.29, 0.07]].forEach(([z, l]) => {
      const x = lipL(z), zz = z + (hrng() - 0.5) * 0.02;
      spike(jaw, toothMat, [s * x, jawTop(x, zz) - 0.004, zz], [s * 0.12, 1, 0], 0.4 * l * (0.85 + hrng() * 0.3), 0.011, [0, 0, -0.2]);
    });
    // (頭と口 ①) parts that break the head-on outline: a brow plate jutting forward, up and out over each eye (with a
    // smaller point behind it), a fan of cheek spikes sweeping back and out, and a flared nostril rim round a dark pit
    [[[0.2, 0.2, 0.02], [0.75, 0.5, -0.6], 0.3, 0.05], [[0.17, 0.17, -0.14], [0.7, 0.3, -0.7], 0.22, 0.04]].forEach(([b, d, l, r]) =>
      spike(head, headMat, [s * b[0], b[1], b[2]], [s * d[0], d[1], d[2]], l, r, [0, 0.05, -0.35], 6, 1.1).userData.labId = 'brow');
    [[-0.04, 0.03, 0.34, 0.05], [-0.1, -0.03, 0.3, 0.045], [-0.16, -0.09, 0.24, 0.038]].forEach(([z, y, l, r], q) =>
      spike(head, headMat, [s * 0.21, y, z], [s * 0.75, 0.1 - q * 0.28, -0.7], l * 1.05, r, [0, 0.03, -0.2], 6, 1.1));
    // (墨龍) the nostril is a small curl of the brush at the snout tip (was a torus rim round a pit: read as a hippo's
    // nose): a tapering ink line spiralling in 1.6 turns, lying on the snout's top
    const nc = new THREE.Vector3(s * 0.06, skullTop(0.06, 0.82) + 0.002, 0.82), nn = new THREE.Vector3(s * 0.4, 0.85, 0.35).normalize();
    const nt = new THREE.Vector3().crossVectors(nn, new THREE.Vector3(0, 0, 1)).normalize(), nb = new THREE.Vector3().crossVectors(nn, nt);
    const swirl = [];
    for (let i = 0; i < 16; i++) { const u = i / 15, a = s * (0.6 + u * 1.6 * Math.PI * 2), rr = 0.02 * (1 - 0.75 * u);
      swirl.push(nc.clone().addScaledVector(nt, Math.cos(a) * rr).addScaledVector(nb, Math.sin(a) * rr).addScaledVector(nn, 0.004)); }
    const sw = new Strand(swirl.length, 6, new THREE.MeshBasicMaterial({ color: 0x050404 }), (u) => 0.0055 * (1 - 0.7 * u) + 0.0012);
    sw.update(swirl, nn); sw.mesh.userData.labId = 'nostril'; head.add(sw.mesh);
  });
  // (頭と口 ②) one thick tongue in the floor's groove (jaw space), the tip lifting a little; the sac's colour, wet
  const tongueMat = inkMat({ color: '#6a2016', gloss: 0.6, rim: 0, defines: { SAC: 1, TONGUE: 1 } });
  const tongue = (() => {
    const tp = [[0, 0.03, 0.0], [0, 0.05, 0.18], [0, 0.052, 0.36], [0, 0.055, 0.5], [0, 0.085, 0.6]].map((a) => new THREE.Vector3(...a));
    const tg = new Strand(12, 12, tongueMat, (u) => 0.055 * (1 - 0.7 * u * u) + 0.006);
    tg.update(new THREE.CatmullRomCurve3(tp).getPoints(11), new THREE.Vector3(0, 1, 0));
    tg.mesh.scale.set(1.35, 0.6, 1); tg.mesh.userData.labId = 'tongue'; jaw.add(tg.mesh);
    tg.mesh.visible = false;   // (墨龍) no tongue: the mouth is ink and a vermilion wash, nothing fleshy in it
    return tg.mesh;
  })();
  sacUpdate();
  // eye: amber iris with a dark rim and a vertical slit pupil, plus a sharp specular highlight (pole = gaze direction)
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: { uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec3 vNv; varying float vDist;
      void main() { vP = normalize(position); vNv = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      ${FOG}
      varying vec3 vP; varying vec3 vNv; varying float vDist;
      void main() {
        float a = acos(clamp(vP.y, -1.0, 1.0));           // angle from the gaze pole
        vec3 iris = mix(vec3(0.85, 1.0, 1.0), vec3(0.05, 0.55, 1.0), smoothstep(0.05, 0.75, a)) * 1.3;   // (墨龍) glaring gold
        float ring = smoothstep(1.05, 1.3, a);
        vec3 col = mix(iris, vec3(0.05, 0.03, 0.02), ring);
        float slit = 1.0 - smoothstep(0.06, 0.11, abs(vP.z) / max(0.2, 1.0 - a * 0.9));
        col = mix(col, vec3(0.01), 0.0 * slit);
        // (墨龍 15) a pointed almond: outside it the ball is a black lid (x: along the eye, z: across it)
        col = mix(col, vec3(0.006, 0.007, 0.009), smoothstep(0.5, 0.64, abs(vP.z) / max(0.03, 1.0 - vP.x * vP.x)));
        float hi = pow(max(dot(normalize(vNv), normalize(vec3(-0.35, 0.55, 0.76))), 0.0), 160.0);
        col += vec3(1.0, 0.9, 0.7) * hi * 0.0;
        gl_FragColor = vec4(applyFog(col, vDist), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const curvePts = (arr, n) => new THREE.CatmullRomCurve3(arr).getPoints(n - 1);
  // (墨龍 15) carved structure on the skull, all in the head's ink
  const tube = (parent, mat, arr, rfn, n = 14, m = 8, up = [0, 1, 0]) => {
    const st = new Strand(n, m, mat, rfn);
    st.update(curvePts(arr.map((a) => new THREE.Vector3(...a)), n), new THREE.Vector3(...up));
    parent.add(st.mesh); return st.mesh;
  };
  [-1, 1].forEach((s) => {
    // brow bar: from the knot on the bridge up and out over the eye, ending in a spur past the temple (the frown V)
    tube(head, headMat, [[s * 0.022, EYE_Y - 0.015, EYE_Z + 0.07], [s * 0.085, EYE_Y + 0.05, EYE_Z + 0.045], [s * 0.16, EYE_Y + 0.098, EYE_Z - 0.01],
      [s * 0.235, EYE_Y + 0.15, EYE_Z - 0.14], [s * 0.3, EYE_Y + 0.23, EYE_Z - 0.36]],
      (u) => 0.004 + 0.044 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.22 + u * 0.78)), 0.8), 18, 9).userData.labId = 'brow';
    // cheekbone ridge: from the inner corner under the eye, out and back to a point (the lower frame of the eye)
    tube(head, headMat, [[s * 0.05, EYE_Y - 0.075, EYE_Z + 0.075], [s * 0.125, EYE_Y - 0.078, EYE_Z + 0.035], [s * 0.2, EYE_Y - 0.07, EYE_Z - 0.06],
      [s * 0.255, EYE_Y - 0.075, EYE_Z - 0.24], [s * 0.3, EYE_Y - 0.03, EYE_Z - 0.44]],
      (u) => 0.004 + 0.03 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)), 0.8), 16, 8).userData.labId = 'brow';
    // rails down the muzzle from the inner corners of the eyes to the nostrils
    { const pts = []; for (let i = 0; i < 8; i++) { const z = 0.3 + 0.47 * (i / 7), x = 0.06 + 0.014 * Math.sin(Math.PI * i / 7); pts.push([s * x, skullTop(x, z) + 0.002, z]); }
      tube(head, headMat, pts, (u) => 0.003 + 0.013 * Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.9)), 16, 7); }
  });
  // cross wrinkles on the bridge between the rails, bowed forward in the middle (deepest near the frown)
  [[0.335, 0.016], [0.395, 0.0145], [0.455, 0.013], [0.515, 0.0115], [0.575, 0.0105], [0.635, 0.01], [0.695, 0.0095], [0.75, 0.009]].forEach(([z0, r]) => {
    const pts = []; for (let i = 0; i < 9; i++) { const f = i / 8 * 2 - 1, x = f * 0.07, z = z0 + 0.03 * (1 - f * f); pts.push([x, skullTop(x, z) - 0.002, z]); }
    tube(head, headMat, pts, (u) => 0.003 + r * Math.sin(Math.PI * u), 14, 7);
  });
  // a keel from the frown back over the crown
  tube(head, headMat, [[0, 0.19, 0.27], [0, 0.265, 0.15], [0, 0.275, -0.02], [0, 0.24, -0.22]], (u) => 0.004 + 0.024 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)), 12, 7, [1, 0, 0]);
  const antlerMat = inkMat({ color: '#5a5d64', gloss: 0.65, rim: 0.2, rimCol: '#aab0bc', defines: { TIPU: 1, HEAD: 1 }, accent: '#4a3f30' });
  // (墨龍 10b, test variant: B big head + lit eyes + big grey-ink antlers) parts the head pass scales / re-inks after the opening only (shapeK > 0)
  const H10 = { horns: [], tufts: [], glows: [], c0: antlerMat.uniforms.uColor.value.clone(), c1: new THREE.Color().setRGB(0.62, 0.64, 0.7), cfg: {"name": "B big head + lit eyes + big grey-ink antlers", "headK": 1.0, "glowOp": 0.5, "glowS": 0.22, "hornS": 1.0, "hornCol": [0.62, 0.64, 0.7], "maneS": 1.0, "maneCol": [0.42, 0.45, 0.52]} };
  [-1, 1].forEach((s) => {
    // the eye sits sunk under the brow ridge, so only a narrow lit slit of it shows
    const socket = new THREE.Group(); socket.position.set(s * EYE_X, EYE_Y, EYE_Z); socket.rotation.set(0, s * EYE_YAW, s * EYE_ROLL, 'YXZ'); socket.scale.set(0.95 * EYE_S, 0.5 * EYE_S, 0.45 * EYE_S); head.add(socket);   // (墨龍) bigger, opener eye
    // (頭と口 ①) 1.5x larger and turned from 60 to about 35 degrees off the snout, so both eyes show head-on under the brows
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), eyeMat); socket.add(eye);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));   // the pole looks out of the face plane
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x2a9cff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3, fog: false }));
    glow.scale.setScalar(0.15); eye.add(glow); H10.glows.push(glow);
    // (墨龍 15) a crown of antlers: four a side fanning up, out and back, each ringed with ridges, with tines
    [ // [points], root radius, tines [at, length, radius, out, back]
      [[[0.11, 0.27, 0.0], [0.2, 0.56, -0.06], [0.32, 0.88, -0.16], [0.4, 1.2, -0.3], [0.38, 1.5, -0.42]], 0.062, [[7, 0.34, 0.03, 0.16, 0.06], [13, 0.24, 0.022, -0.1, -0.1]]],
      [[[0.19, 0.24, -0.06], [0.42, 0.46, -0.14], [0.68, 0.7, -0.28], [0.94, 0.88, -0.48], [1.2, 1.1, -0.66]], 0.054, [[8, 0.3, 0.026, 0.02, 0.1], [14, 0.2, 0.02, 0.1, -0.08]]],
      [[[0.05, 0.28, -0.1], [0.1, 0.6, -0.24], [0.14, 0.92, -0.44], [0.12, 1.2, -0.68], [0.06, 1.42, -0.9]], 0.05, [[9, 0.26, 0.022, 0.12, -0.05]]],
      [[[0.23, 0.14, -0.14], [0.46, 0.22, -0.26], [0.68, 0.36, -0.46], [0.88, 0.46, -0.72]], 0.04, []],
    ].forEach(([pts, r0, tines], ai) => {
      const AK = 0.62, [rx, ry, rz] = pts[0];
      const hp = curvePts(pts.map(([x, y, z]) => new THREE.Vector3(s * (rx + (x - rx) * AK) * (1 + 0.05 * s * (ai % 2 ? 1 : -1)), (ry + (y - ry) * AK) * (1 + 0.03 * s * (ai % 2 ? -1 : 1)), rz + (z - rz) * AK)), 22);
      const horn = new Strand(hp.length, 10, antlerMat, (u) => 1.5 * r0 * Math.pow(1 - u, 0.7) + 0.005, 4, (u) => Math.pow(0.5 + 0.5 * Math.cos(u * 6.2832 * 15), 2) * (1 - u * 0.5));
      horn.relief = 0.24; horn.update(hp, new THREE.Vector3(0, 0, 1));
      crown.add(horn.mesh); H10.horns.push(horn.mesh);
      tines.forEach(([at, len, r, dx, dz]) => {
        const tp = curvePts([hp[at].clone(), hp[at].clone().add(new THREE.Vector3(s * dx * 0.4, len * 0.55, dz * 0.4).multiplyScalar(AK)), hp[at].clone().add(new THREE.Vector3(s * dx, len, dz).multiplyScalar(AK))], 8);
        const tine = new Strand(tp.length, 8, antlerMat, (u) => 1.4 * r * Math.pow(1 - u, 0.9) + 0.003);
        tine.update(tp, new THREE.Vector3(0, 0, 1));
        crown.add(tine.mesh); H10.horns.push(tine.mesh);
      });
    });
  });
  // mane: a few tufts brushed back off the crown and the cheeks. Each tuft is three flat ribbons crossing along one
  // curve; the shader draws them as hairs lying side by side that part and run dry toward the tips.
  const maneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uInk: { value: new THREE.Color('#110e0c') }, uIntroK: INTRO_K, uIntroCut: INTRO_CUT, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vDist;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uInk; uniform float uIntroK; uniform float uIntroCut;
      ${FOG}
      varying vec2 vUv; varying float vDist;
      float h1(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
      void main() {
        // vUv.x: root -> tip, vUv.y: across the ribbon (its whole part tells the ribbons apart)
        float ac = fract(vUv.y), hair = floor(vUv.y * 7.0), f = fract(vUv.y * 7.0);
        float reach = 0.42 + 0.58 * h1(hair + 3.0);
        float dry = smoothstep(reach, reach - 0.22, vUv.x);
        float wide = mix(1.4, 0.42 + 0.45 * h1(hair + 5.0), smoothstep(0.25, 0.95, vUv.x));   // hairs part toward the tips
        float inHair = smoothstep(wide * 0.5, wide * 0.5 - 0.22, abs(f - 0.5));
        float side = smoothstep(0.0, 0.07, ac) * smoothstep(1.0, 0.93, ac);
        float a = dry * inHair * side * (0.9 + 0.1 * h1(hair + 17.0)) * (1.0 - 0.4 * vUv.x);
        if (a < 0.02 || vDist < uIntroCut) discard;   // (5の7) cut with the body near the lens
        gl_FragColor = vec4(applyFog(uInk * (1.0 - 0.7 * uIntroK), vDist), a);
        #include <colorspace_fragment>
      }`,
  });
  {
    const tufts = small ? [-0.9, 0.9, -1.5, 1.5, -2.1, 2.1, 2.8] : [-0.85, 0.9, -1.1, 1.15, -1.35, 1.4, -1.6, 1.65, -1.85, 1.9, -2.1, 2.15, -2.35, 2.4, -2.6, 2.65, 3.0];
    const K = 9, ax = new THREE.Vector3(), wv = new THREE.Vector3(), c = new THREE.Vector3(), e0 = new THREE.Vector3(), e1 = new THREE.Vector3(), nn = new THREE.Vector3(0, 1, 0);
    let ri = 0;
    tufts.forEach((a0) => {
      const a = a0 + (hrng() - 0.5) * 0.2, sa = Math.sin(a), ca = Math.cos(a), len = 1.0 + hrng() * 0.7, W = 0.12 + hrng() * 0.07;
      const root = new THREE.Vector3(sa * 0.25, 0.08 + ca * 0.2, -0.1 - hrng() * 0.16);   // (墨龍 15) seen units (crown group)
      const dir = new THREE.Vector3(sa * 0.3, ca * 0.22 + 0.06, -1).normalize();
      const curl = new THREE.Vector3(sa * 0.14 + (hrng() - 0.5) * 0.2, 0.14 + 0.1 * ca + (hrng() - 0.5) * 0.22, 0);
      for (let b = 0; b < 3; b++) {
        const rb = new Ribbon(K, maneMat), uv = rb.geo.attributes.uv, tw = (b - 1) * 1.05 + (hrng() - 0.5) * 0.4, l = len * (1 - 0.18 * Math.abs(b - 1) - hrng() * 0.1);
        for (let k = 0; k < K; k++) {
          const u = k / (K - 1);
          c.copy(root).addScaledVector(dir, l * u).addScaledVector(curl, l * u * u);
          ax.copy(dir).addScaledVector(curl, 2 * u).normalize();
          wv.set(ca, -sa, 0).applyAxisAngle(ax, tw + u * 0.7).multiplyScalar(W * (0.55 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.5 + 0.12))));
          rb.set(k, e0.copy(c).sub(wv), e1.copy(c).add(wv), nn);
          uv.setY(k * 2, ri); uv.setY(k * 2 + 1, ri + 0.999);
        }
        rb.done(); uv.needsUpdate = true; ri++;
        crown.add(rb.mesh); H10.tufts.push(rb.mesh);
      }
    });
  }

  // (墨龍 5, 2026-12-10 owner: "no mane, the body looks bare") a mane of ink tufts runs from behind the head down the
  // neck and along the back to ~85% of the spine, on both sides of the crest, streaming back and lifting with speed
  const backMane = [];
  const backManeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: maneMat.uniforms, vertexShader: maneMat.vertexShader,
    fragmentShader: maneMat.fragmentShader.replace('gl_FragColor = vec4(applyFog(uInk * (1.0 - 0.7 * uIntroK), vDist), a);',
      'vec3 hc = mix(uInk, vec3(0.2, 0.215, 0.24), smoothstep(0.35, 0.9, vUv.x) * (0.6 + 0.4 * h1(hair + 9.0))); hc += vec3(0.03, 0.034, 0.042) * smoothstep(0.25, 0.0, abs(f - 0.5)) * smoothstep(0.5, 0.85, vUv.x); a *= 1.0 - 0.4 * smoothstep(0.8, 1.0, vUv.x); gl_FragColor = vec4(applyFog(hc * (1.0 - 0.7 * uIntroK), vDist), a);'),
  });
  {
    // (reviewer 5-1) clumps of 2-3 thin locks at uneven spacing and very different lengths, instead of an even comb
    const MK = 7, count = small ? 11 : 20;
    let uu = 0.012;
    for (let j = 0; j < count; j++) {
      const f = j / (count - 1);
      uu += (0.82 / count) * (0.45 + 1.1 * hrng());
      for (const s of [-1, 1]) {
        const locks = (f > 0.45 ? 1 : 2) + (hrng() < 0.5 ? 1 : 0);
        for (let q = 0; q < locks; q++) {
          const rb = new Ribbon(MK, backManeMat), uv = rb.geo.attributes.uv, ri = 40 + backMane.length;
          for (let k = 0; k < MK; k++) { uv.setY(k * 2, ri); uv.setY(k * 2 + 1, ri + 0.999); }
          uv.needsUpdate = true;
          rb.mesh.frustumCulled = false;
          backMane.push({ rb, s, u: Math.min(0.86, uu + (hrng() - 0.5) * 0.012), off: (hrng() - 0.5) * 0.5,
            len: DS * 0.900 * (1.7 - 1.25 * f) * (0.55 + 0.9 * hrng()),   /* (墨龍 16) */ w: DS * (0.055 + 0.035 * hrng()) * (1 - 0.45 * f), seed: hrng() * 10 });
        }
      }
    }
  }

  // whiskers, beard, mane (world-space chains)
  const hairs = [];
  const addHair = (count, spacing, r0, localRoot, localDir, droop, onJaw) => {
    const ch = new Chain(count, spacing * HS);
    const st = new Strand(count, 7, hairMat, (u) => HS * (r0 * Math.pow(1 - u, 1.4) + 0.003));
    dragon.add(st.mesh);
    const root = new THREE.Vector3(...localRoot), dir = new THREE.Vector3(...localDir).normalize();
    // (頭と口 ②) the beard hangs from the chin: placed at the jaw's rest gape (0.22), then carried by the jaw, so a wide
    // gape never leaves its roots inside the mouth
    if (onJaw) { root.sub(jaw.position).applyAxisAngle(_X1, -0.1); dir.applyAxisAngle(_X1, -0.1); }
    hairs.push({ ch, st, root, dir, droop, seed: R0() * 10, par: onJaw ? jaw : head });
  };
  const _X1 = new THREE.Vector3(1, 0, 0);
  // (頭と口 ①) roots moved back toward the mouth corners and out to the wider lips
  [-1, 1].forEach((s) => addHair(small ? 16 : 22, 0.12, 0.02, [s * 0.1, 0.0, 0.8], [s * 0.8, -0.2, 0.35], 0.05));   // (墨龍 15) from the nose
  addHair(7, 0.08, 0.03, [0, -0.3, 0.52], [0, -1, -0.4], 0.06, true);
  [-1, 1].forEach((s) => addHair(5, 0.08, 0.025, [s * 0.07, -0.25, 0.36], [s * 0.3, -1, -0.5], 0.06, true));
  const maneN = small ? 5 : 7;
  for (let i = 0; i < maneN; i++) {
    const a = (i / (maneN - 1) - 0.5) * 2.2;
    addHair(7, 0.1, 0.05, [Math.sin(a) * 0.17, 0.12 + Math.cos(a) * 0.06, -0.2], [Math.sin(a) * 0.35, 0.25, -1], 0.01);
  }

  // (墨龍 9e, test variant: E thin limbs, big hands and talons, suiboku body wash) after the opening only (shapeK > 0): thinner tapering limbs, elbow back and
  // wrist forward like a cat's foreleg, an angular bend, three hooked talons fanned out, a ragged ink flame at the elbow,
  // pale matte value. Materials and tufts are made the first time shapeK > 0, so the opening keeps 7's ids and programs.
  const L9 = {"hindR": 1.15, "lenK": 1.55, "r": [0.1450, 0.1276, 0.1116, 0.0986, 0.0899, 0.0798, 0.0725, 0.0696, 0.0783, 0.0870], "rootB": 0.45, "rootN": 0.25, "hindScale": 0.9, "swing": 0.06, "fore": [{"e": [0.22, 0.18, -0.18], "w": [0.1, 0.14, 0.4], "f": [0.03, 0.07, 0.16]}, {"e": [0.22, 0.3, -0.32], "w": [0.04, 0.26, 0.14], "f": [0.03, 0.12, 0.08]}], "hind": [{"e": [0.22, 0.3, -0.32], "w": [0.04, 0.26, 0.14], "f": [0.03, 0.12, 0.08]}, {"e": [0.22, 0.18, -0.18], "w": [0.08, 0.16, 0.34], "f": [0.03, 0.07, 0.14]}], "clawR": 0.07, "clawLen": 0.740, "spread": 1.000, "hook": 2.6, "spurR": 0.0, "limbMat": {"col": [0.5, 0.53, 0.58], "lev": 0.085, "rootA": 0.0, "rootB": 0.3, "band": 0.0, "bandN": 1.0, "tipInk": 0.0, "edge": 0.12, "tipCol": [0, 0, 0], "tipK": 0.0}, "clawMat": {"col": [0.1, 0.09, 0.085], "lev": 0.5, "rootA": -1.0, "rootB": -0.5, "band": 0.0, "bandN": 1.0, "tipInk": 0.0, "edge": 0.3, "tipCol": [0.72, 0.74, 0.78], "tipK": 1.0}, "tuftE": 5, "tuftW": 0, "tuftLen": 0.62, "tuftW_": 0.1, "wLen": 0.0, "wW": 0.0, "frontShift": 0.05};
  let L9m = null, l9Ri = 600;
  const _l9a = new THREE.Vector3(), _l9b = new THREE.Vector3(), _l9c = new THREE.Vector3(), _l9d = new THREE.Vector3(), _l9e = new THREE.Vector3();
  function l9Mats() {
    if (L9m) return L9m;
    const anchor = '          col = applyFog(col, length(vW - cameraPosition));';
    const mk = (o, c) => {
      const m = inkMat({ ...o, defines: { LIMB: 1 } });
      if (m.fragmentShader.split(anchor).length !== 2) throw new Error('limb anchor');
      m.fragmentShader = m.fragmentShader.replace(anchor, "          #ifdef LIMB\n            // (\u58a8\u9f8d 9) limbs as pale strokes left in the ink (bone / old gold), matte: lighter than the body and the night\n            // around them, ink only at the root (it comes out of the coil) and on the side that turns away (brush edge)\n            { float e = abs(dot(N, V)), br = ikN(vec2(vUv.x * 9.0, vUv.y * 5.0 + vUv.x * 3.0));\n              float wrap = 0.6 + 0.4 * max(dot(N, normalize(uKey)), 0.0) + 0.15 * N.y;\n              float band = 1.0 - uBand * smoothstep(0.55, 0.8, fract(vUv.x * uBandN)) * smoothstep(0.15, 0.3, vUv.x);\n              vec3 pale = uLimbCol * uLimbLev * wrap * band * (0.88 + 0.12 * br) + uLampCol * lampW * 0.03;\n              pale *= mix(uEdge, 1.0, smoothstep(0.12, 0.62 + 0.12 * br, e));   // dark brush outline, lighter wash inside\n              pale = mix(pale, uColor * 0.5, uTipInk * smoothstep(0.55, 1.0, vUv.x));\n              pale = mix(pale, uTipCol * wrap, uTipK * smoothstep(0.7, 0.92, vUv.x));\n              col = mix(col, pale, smoothstep(uRootA, uRootB, vUv.x) * uShapeK); }\n          #endif\n" + anchor);
      m.uniforms.uLimbCol = { value: new THREE.Vector3(...c.col) }; m.uniforms.uLimbLev = { value: c.lev };
      m.uniforms.uRootA = { value: c.rootA }; m.uniforms.uRootB = { value: c.rootB }; m.uniforms.uBand = { value: c.band };
      m.uniforms.uBandN = { value: c.bandN }; m.uniforms.uTipInk = { value: c.tipInk }; m.uniforms.uEdge = { value: c.edge ?? 0.4 }; m.uniforms.uTipCol = { value: new THREE.Vector3(...(c.tipCol || [0, 0, 0])) }; m.uniforms.uTipK = { value: c.tipK || 0 };
      m.fragmentShader = 'uniform vec3 uLimbCol; uniform vec3 uTipCol; uniform float uLimbLev, uRootA, uRootB, uBand, uBandN, uTipInk, uEdge, uTipK;\n' + m.fragmentShader;
      return m;
    };
    L9m = { limb: mk({ color: '#1a1612', gloss: 0.5, rim: 0.13, rimCol: '#9aa0aa' }, L9.limbMat), claw: mk({ color: '#4a3d2c', gloss: 0.55, rim: 0.45, rimCol: '#c8ad72' }, L9.clawMat) };
    return L9m;
  }
  function l9Mat(lg) {   // shapeK 0 (the opening) leaves 7's materials in place
    const on = shapeK > 0, M = on ? l9Mats() : null;
    const ml = on ? M.limb : plainMat, mc = on ? M.claw : hornMat;
    if (lg.st.mesh.material !== ml) lg.st.mesh.material = ml;
    lg.claws.forEach((c, k) => {
      if (c.mesh.material !== mc) c.mesh.material = mc;
      if (on && k === 3) for (let q = 0; q < c.r.length; q++) c.r[q] = lg.c0[q] + (lg.c1[q] * L9.spurR - lg.c0[q]) * shapeK;
    });
  }
  const _l9up = new THREE.Vector3(), _l9out = new THREE.Vector3(), _l9wd = new THREE.Vector3();
  function l9Pose(lg, li, r, Ti, Ni, Bi, s, sw, tk) {
    // the limb's "down" leans toward the world's down (across the spine), so a rolled coil does not hold its feet up in the air
    _l9up.copy(Ni);
    _l9wd.set(0, 1, 0).addScaledVector(Ti, -Ti.y);
    if (_l9wd.lengthSq() > 0.04) _l9up.lerp(_l9wd.normalize(), 0.7).normalize();
    _l9out.crossVectors(Ti, _l9up); if (_l9out.dot(Bi) * s < 0) _l9out.negate();
    Ni = _l9up; Bi = _l9out.multiplyScalar(s);
    const C = L9, K = shapeK, fr = lg.front, sc = DS * (C.lenK || 1) * (fr ? 1 : C.hindScale), J0 = (fr ? C.fore : C.hind)[s > 0 ? 0 : 1];
    const q = lg.q9 || (lg.q9 = [0, 1, 2, 3].map(() => new THREE.Vector3()));
    const sw2 = sw * (1 - tk);
    // root inside the coil; elbow back and down; wrist forward; a short foot
    q[0].copy(Pd[fr ? Math.min(Pd.length - 1, lg.i + Math.round((C.frontShift || 0) * (N - 1))) : lg.i]).addScaledVector(Bi, s * r * C.rootB).addScaledVector(Ni, -r * C.rootN);
    q[1].copy(q[0]).addScaledVector(Bi, s * (J0.e[0] - 0.12 * tk) * sc).addScaledVector(Ni, -(J0.e[1] - 0.1 * tk) * sc).addScaledVector(Ti, (J0.e[2] + C.swing * sw2 - 0.25 * tk) * sc);
    q[2].copy(q[1]).addScaledVector(Bi, s * J0.w[0] * sc).addScaledVector(Ni, -(J0.w[1] - 0.08 * tk) * sc).addScaledVector(Ti, (J0.w[2] * (1 - 1.6 * tk) + 0.5 * C.swing * sw2) * sc);
    q[3].copy(q[2]).addScaledVector(Bi, s * J0.f[0] * sc).addScaledVector(Ni, -J0.f[1] * sc).addScaledVector(Ti, J0.f[2] * (1 - 2 * tk) * sc);
    // straight segments meeting at the joints (an angular bend), blended in from 7's curve by shapeK
    const d = lg.dense, JI = [0, 4, 7, 9];
    for (let m = 0; m < d.length; m++) {
      const j = m >= 7 ? 2 : m >= 4 ? 1 : 0, u = (m - JI[j]) / (JI[j + 1] - JI[j]);
      d[m].lerp(_l9a.copy(q[j]).lerp(q[j + 1], u), K);
    }
    for (let j = 0; j < 4; j++) lg.pts[j].lerp(q[j], K);
    // talons: three fanned about the body's up through the foot's line, each lifting at the knuckle and hooking down
    const tp = lg.tp9 || (lg.tp9 = [0, 1, 2, 3].map(() => Array.from({ length: 6 }, () => new THREE.Vector3())));
    const fd = _l9a.subVectors(q[3], q[2]); if (fd.lengthSq() < 1e-10) fd.copy(Ti); fd.normalize();
    for (let c = 0; c < 4; c++) {
      const spur = c === 3, dir = _l9b.copy(Ti).multiplyScalar(1 - 1.6 * tk).addScaledVector(fd, 0.35).normalize();
      if (spur) dir.negate().addScaledVector(Bi, s * 0.4).addScaledVector(Ni, -0.3).normalize();
      else dir.applyAxisAngle(Ni, (c - 1) * C.spread);
      const dn = _l9c.copy(Ni).negate().addScaledVector(dir, Ni.dot(dir));
      if (dn.lengthSq() < 1e-8) dn.copy(Ni).negate(); dn.normalize();
      const L = C.clawLen * sc * (spur ? 0.4 : c === 1 ? 1.1 : 0.95), P_ = tp[c];
      P_[0].copy(q[3]);
      for (let m = 1; m < 6; m++) {
        const th = -0.15 + C.hook * Math.pow((m - 0.5) / 5, 1.4);
        _l9d.copy(dir).multiplyScalar(Math.cos(th)).addScaledVector(dn, Math.sin(th));
        P_[m].copy(P_[m - 1]).addScaledVector(_l9d, L / 5);
      }
    }
    l9Tufts(lg, li, Ti, Ni, Bi, s, sc, q);
  }
  function l9Talon(lg, k, a) { const P_ = lg.tp9[k]; for (let m = 0; m < 6; m++) a[m].lerp(P_[m], shapeK); }
  function l9Tufts(lg, li, Ti, Ni, Bi, s, sc, q) {
    const C = L9, nE = C.tuftE, nW = C.tuftW;
    if (!nE && !nW) return;
    if (!lg.tf9) {
      lg.tf9 = [];
      for (let j = 0; j < nE + nW; j++) {
        const rb = new Ribbon(7, backManeMat), uv = rb.geo.attributes.uv, ri = l9Ri++;
        for (let k = 0; k < 7; k++) { uv.setY(k * 2, ri); uv.setY(k * 2 + 1, ri + 0.999); }
        uv.needsUpdate = true; rb.mesh.frustumCulled = false; dragon.add(rb.mesh);
        const wr = j >= nE, n = wr ? nW : nE, jj = wr ? j - nE : j;
        lg.tf9.push({ rb, at: wr ? 2 : 1, lock: n > 1 ? jj / (n - 1) - 0.5 : 0, seed: j * 1.7 + li * 2.3, len: wr ? C.wLen : C.tuftLen, w: wr ? C.wW : C.tuftW_ });
      }
    }
    const t = U.uTime.value;
    for (const tf of lg.tf9) {
      tf.rb.mesh.visible = true;
      const root = q[tf.at], lk = tf.lock;
      // a ragged ink flame streaming back toward the tail from the back of the joint, tips curling up and out
      const dir = _l9a.copy(Ti).multiplyScalar(-1).addScaledVector(Bi, s * (0.35 + 0.5 * lk)).addScaledVector(Ni, 0.1 + 0.5 * lk).normalize();
      const curl = _l9b.copy(Ni).multiplyScalar(0.45).addScaledVector(Bi, s * 0.2 * lk);
      const L = tf.len * sc * (1 - 0.3 * Math.abs(lk)) * shapeK, W = tf.w * sc;
      for (let k = 0; k < 7; k++) {
        const u = k / 6, wav = (rmq.matches ? 0 : Math.sin(t * 3.2 + tf.seed - u * 4.0)) * 0.12 * u;
        const c = _l9c.copy(root).addScaledVector(dir, L * u).addScaledVector(curl, L * u * u).addScaledVector(Bi, s * wav * L);
        const ax = _l9d.copy(dir).addScaledVector(curl, 2 * u).normalize();
        const wv = _l9e.crossVectors(ax, Bi).normalize().multiplyScalar(W * (0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.3 + 0.12))));
        tf.rb.set(k, _l9a2.copy(c).sub(wv), wv.add(c), Bi);
      }
      tf.rb.done();
    }
  }
  const _l9a2 = new THREE.Vector3();

  // legs and claws
  const legs = [], LEG_N = 10;
  [[0.14, 1], [0.14, -1], [0.44, 1], [0.44, -1]].forEach(([u, side]) => {
    // muscled thigh tapering to a slim wrist (sampled densely along a spline so the joints read as curves, not tubes)
    // (墨龍 4, 2026-12-10 owner: "the arms are almost nothing") about 1.7x longer and twice as thick: a heavy shoulder,
    // a forearm that swells again before the wrist, and four big hooked claws, so the limbs read at room distance
    const st = new Strand(LEG_N, 12, plainMat, (v) => DS * (0.075 + 0.11 * Math.pow(1 - v, 1.5) + 0.045 * Math.sin(Math.PI * Math.min(1, v * 2.2))));
    dragon.add(st.mesh);
    const claws = [0, 1, 2, 3].map(() => { const c = new Strand(6, 6, hornMat, (v) => DS * (0.05 * Math.pow(1 - v, 1.1) + 0.003)); dragon.add(c.mesh); return c; });
    // (墨龍 7, owner chose bigger legs) after the opening: about 1.45x thicker, a knotted elbow, heavier claws
    const r0 = Float32Array.from(st.r), r1 = Float32Array.from(L9.r, (x) => DS * x * (u < 0.3 ? 1 : (L9.hindR || L9.hindScale)));   // (墨龍 9) thin tapering limb
    const c0 = Float32Array.from(claws[0].r), c1 = Float32Array.from(claws[0].r, (_, q) => DS * (L9.clawR * Math.pow(1 - q / 5, 1.1) + 0.003));   // (墨龍 9) long slim talons
    legs.push({ r0, r1, c0, c1, i: Math.round(u * (N - 1)), side, st, claws, pts: [0, 1, 2, 3].map(() => new THREE.Vector3()), dense: Array.from({ length: LEG_N }, () => new THREE.Vector3()), tuck: 0, front: u < 0.3 });
  });

  await __Y('ink trail (diffusing ink blots)');
  // ---------------------------------------------------------------- ink trail (diffusing ink blots)
  const TR = Q.trail;
  const trail = {
    pos: new Float32Array(TR * 3), life: new Float32Array(TR), size: new Float32Array(TR), seed: new Float32Array(TR),
    vel: new Float32Array(TR * 3), rate: new Float32Array(TR), head: 0,
  };
  for (let i = 0; i < TR; i++) trail.seed[i] = R0();
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trail.pos, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aLife', new THREE.BufferAttribute(trail.life, 1).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aSize', new THREE.BufferAttribute(trail.size, 1).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aSeed', new THREE.BufferAttribute(trail.seed, 1));
  const trailMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uPx: U.uPx, uGrow: { value: 2.2 }, uLampPos: U.uLampPos, uLampOn: U.uLampOn, uLampCol: U.uLampCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: /* glsl */`
      uniform float uPx; uniform float uGrow;
      attribute float aLife; attribute float aSize; attribute float aSeed;
      varying float vLife; varying float vSeed; varying vec3 vLit; varying float vDist;
      ${LAMPS}
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float grow = 1.0 + (1.0 - aLife) * uGrow;
        gl_PointSize = aLife > 0.0 ? min(aSize * grow * uPx / -mv.z, 280.0) : 0.0;
        vLife = aLife; vSeed = aSeed; vDist = -mv.z;
        float near;
        vLit = lampLight(position, vec3(0.0, 1.0, 0.0), normalize(cameraPosition - position), 0.0, near);
      }`,
    fragmentShader: /* glsl */`
      ${FOG}
      varying float vLife; varying float vSeed; varying vec3 vLit; varying float vDist;
      float ph(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float pn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(ph(i), ph(i + vec2(1.0, 0.0)), f.x), mix(ph(i + vec2(0.0, 1.0)), ph(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float a = atan(c.y, c.x);
        // ragged outline: value noise sampled in the sprite plane, two octaves, stronger as the puff spreads
        vec2 q = c * 6.0 + vSeed * 31.0;
        float nz = 0.62 * pn(q) + 0.38 * pn(q * 2.3 + 7.1);
        float r = d + (nz - 0.5) * (0.85 - vLife * 0.35) + 0.08 * sin(a * 3.0 + vSeed * 20.0);
        if (r > 1.0) discard;
        // gaussian-like falloff: dense core that feathers out, thinning as the ink spreads
        float body = exp(-r * r * (2.2 + 2.6 * vLife));
        float alpha = body * (1.0 - smoothstep(0.7, 1.0, r)) * pow(vLife, 1.1);
        vec3 core = vec3(0.004, 0.0036, 0.0032);
        vec3 edge = vec3(0.03, 0.028, 0.026) + vLit * 0.03;
        vec3 col = applyFog(mix(core, edge, smoothstep(0.2, 0.9, r)), vDist);
        gl_FragColor = vec4(col, alpha * 0.62);
        #include <colorspace_fragment>
      }`,
  });
  const trailPts = new THREE.Points(trailGeo, trailMat);
  trailPts.frustumCulled = false; trailPts.renderOrder = 3;
  scene.add(trailPts);
  function spawnInk(x, y, z, vx, vy, vz, size, lifeSec) {
    const i = trail.head; trail.head = (trail.head + 1) % TR;
    trail.pos[i * 3] = x; trail.pos[i * 3 + 1] = y; trail.pos[i * 3 + 2] = z;
    trail.vel[i * 3] = vx; trail.vel[i * 3 + 1] = vy; trail.vel[i * 3 + 2] = vz;
    trail.life[i] = 1; trail.size[i] = size; trail.rate[i] = 1 / lifeSec;
  }
  function updateInk(dt) {
    const p = trail.pos, v = trail.vel, l = trail.life, damp = Math.exp(-dt * 1.6);
    for (let i = 0; i < TR; i++) {
      if (l[i] <= 0) continue;
      l[i] -= dt * trail.rate[i];
      if (l[i] <= 0) { l[i] = 0; continue; }
      const k = i * 3;
      p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      v[k] *= damp; v[k + 1] = v[k + 1] * damp + dt * 0.04; v[k + 2] *= damp;
      if (p[k + 1] < 0.05) { p[k + 1] = 0.05; v[k + 1] = Math.abs(v[k + 1]) * 0.2; }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.aLife.needsUpdate = true;
    trailGeo.attributes.aSize.needsUpdate = true;
  }
  const rndUnit = (o) => { do { o.set(R0() * 2 - 1, R0() * 2 - 1, R0() * 2 - 1); } while (o.lengthSq() > 1 || o.lengthSq() < 1e-4); return o.normalize(); };

  await __Y('lanterns');
  // ---------------------------------------------------------------- lanterns
  const lamps = [];
  // the paper carries the same sousho word, stacked vertically (vector paths, no font load)
  const wordTex = (i) => canvasTex(128, 128, (g, w) => {
    g.clearRect(0, 0, w, w); g.fillStyle = '#fff';
    const k = (w / 2 / 1000) * 1.15;
    LG.words[i].forEach((c, ci) => { g.setTransform(k, 0, 0, k, w / 2 - 500 * k, w * (0.25 + ci * 0.5) - 500 * k); g.fill(new Path2D(c.glyph)); });
    g.setTransform(1, 0, 0, 1, 0, 0);
  });
  const paperPts = [];
  for (let k = 0; k <= 18; k++) { const v = k / 18; paperPts.push(new THREE.Vector2(0.33 + 0.22 * Math.pow(Math.sin(Math.PI * v), 0.7), (v - 0.5) * 1.25)); }
  const paperGeo = new THREE.LatheGeometry(paperPts, 30);
  const capGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.11, 18);
  const capMat = inkMat({ color: '#15110e', gloss: 0.9, rim: 0.08 });
  const cordMat = new THREE.LineBasicMaterial({ color: 0x2c2620, transparent: true, opacity: 0.8, fog: true });
  const HANG = 2.0;

  SECTIONS.forEach((s, i) => {
    const pivot = new THREE.Group(); scene.add(pivot);
    const bodyG = new THREE.Group(); bodyG.position.y = -HANG; pivot.add(bodyG);
    const tex = wordTex(i);
    const paperMat = new THREE.ShaderMaterial({
      uniforms: { uOn: { value: 0 }, uChar: { value: tex }, uLampCol: U.uLampCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uTime: U.uTime, uSeed: { value: i * 1.7 } },
      vertexShader: /* glsl */`
        varying vec3 vL; varying vec3 vW; varying vec3 vN;
        void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`
        uniform float uOn; uniform sampler2D uChar; uniform vec3 uLampCol; uniform float uTime; uniform float uSeed;
        ${FOG}
        varying vec3 vL; varying vec3 vW; varying vec3 vN;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float ang = atan(vL.x, vL.z);
          float v = vL.y / 1.25 + 0.5;
          float d = min(fract(v * 12.0), 1.0 - fract(v * 12.0));
          float rib = 1.0 - smoothstep(0.03, 0.1, d);
          float fib = h21(floor(vec2(ang * 40.0, v * 90.0)) + uSeed) * 0.12;
          float bulge = sin(3.14159 * clamp(v, 0.0, 1.0));
          vec3 glow = uLampCol * (0.25 + 1.75 * uOn) * (0.45 + 0.55 * bulge) * (0.94 + fib);
          vec3 dim = vec3(0.022, 0.018, 0.014) + uLampCol * 0.04;
          vec3 col = mix(dim, glow, smoothstep(0.0, 0.25, uOn));
          col *= 1.0 - rib * 0.55;
          vec2 cuv = vec2(ang / 1.45 + 0.5, (v - 0.5) * 1.3 + 0.5);
          float ink = 0.0;
          if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) ink = texture2D(uChar, cuv).a;
          col = mix(col, vec3(0.012, 0.009, 0.007), ink * smoothstep(0.05, 0.4, uOn) * 0.92);
          vec3 V = normalize(cameraPosition - vW);
          col *= 0.72 + 0.28 * max(dot(normalize(vN), V), 0.0);
          col = applyFog(col, length(vW - cameraPosition));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const paper = new THREE.Mesh(paperGeo, paperMat); bodyG.add(paper);
    const capT = new THREE.Mesh(capGeo, capMat); capT.position.y = 0.66; bodyG.add(capT);
    const capB = new THREE.Mesh(capGeo, capMat); capB.position.y = -0.66; bodyG.add(capB);
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.38, 6).rotateX(Math.PI), inkMat({ color: '#6a2219', gloss: 0.2, rim: 0.05 }));
    tassel.position.y = -0.92; bodyG.add(tassel);
    const cordIn = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -HANG + 0.72, 0)]), cordMat);
    const cordUp = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 30, 0)]), cordMat);
    // (w33) owner: no cords, the lanterns float. // moves with pivot position; swings only the lower part visually (pivot rotation applied to both, kept small)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffb066, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    bodyG.add(halo);
    const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xffc887, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    scene.add(ring);
    // lighting moment: a bloom-like additive flare and a horizontal streak
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffd8a0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, fog: false }));
    flare.renderOrder = 6; scene.add(flare);
    const streak = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffc27a, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, fog: false }));
    streak.renderOrder = 6; scene.add(streak);
    const glyphG = new THREE.Group(); scene.add(glyphG);
    lamps.push({
      i, pivot, bodyG, paperMat, halo, ring, flare, streak, glyphG, tex, glyph: null,
      home: new THREE.Vector3(), world: new THREE.Vector3(), on: 0, target: 0.035, prog: 0, litT: -1,
      sw: { ax: 0, az: 0, vx: 0, vz: 0 },
    });
  });

  const glyphRefl = { value: 1 };   // 0.6 while the water renders its reflection
  const glyphFade = { value: 1 };
  function placeLamps() {
    lamps.forEach((L, i) => {
      L.home.set(...LY.lamps[i]);
      L.pivot.position.copy(L.home).y += HANG;
      glyphCenter(L.home, L.glyphG.position);
      L.ring.position.copy(L.home);
      if (L.glyph) L.glyph.scale.setScalar(LY.glyph);
    });
  }
  placeLamps();

  // lantern words in Kouzan brush sousho (tools/lantern_glyphs.py): written stroke by stroke on a canvas,
  // dark ink with a gold rim, slammed in with an ink burst. Reduced motion: the whole word fades in, no slam.
  const GW = 512, GH = 256, GA = 1.5;          // canvas px; plane width in glyph units (height GA / 2)
  const gk = (GH / 1000) * 1.12;               // glyph units (0..1000) -> canvas px
  const cellX = (ci) => GH * (ci + 0.5) - 500 * gk, cellY = GH * 0.5 - 500 * gk;
  const WORD = LG.words.map((w) => {
    const all = new Path2D();
    const chars = w.map((c, ci) => {
      const glyph = new Path2D(c.glyph);
      all.addPath(glyph, new DOMMatrix([gk, 0, 0, gk, cellX(ci), cellY]));
      return {
        glyph, strokes: c.strokes.map((s) => {
          const p = s.d.slice(1).split(' L').map((q) => q.trim().split(/\s+/).map(Number));
          let len = 0; for (let k = 1; k < p.length; k++) len += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
          return { path: new Path2D(s.d), w: s.w, len: Math.max(1, len), a: p[0] };
        }),
      };
    });
    const ink = chars.reduce((n, c) => n + c.strokes.reduce((m, s) => m + s.len, 0), 0);
    return { chars, all, gap: ink * 0.08, total: ink * 1.08 };
  });
  const mcv = document.createElement('canvas'); mcv.width = GW; mcv.height = GH;
  const mg = mcv.getContext('2d');
  // canvas point of char ci -> plane-local point (before LY.glyph scale)
  const toLocal = (ci, x, y, out) => out.set(((cellX(ci) + x * gk) / GW - 0.5) * GA, (0.5 - (cellY + y * gk) / GH) * GA * 0.5, 0);
  function paintWord(L, t) {
    const W = L.word, calm = reduce, starts = [];
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalCompositeOperation = 'source-over'; mg.clearRect(0, 0, GW, GH);
    mg.lineCap = 'round'; mg.lineJoin = 'round'; mg.strokeStyle = '#fff';
    let acc = 0, n = 0;
    W.chars.forEach((c, ci) => {
      mg.setTransform(gk, 0, 0, gk, cellX(ci), cellY);
      c.strokes.forEach((s) => {
        const f = calm ? 1 : Math.min(1, Math.max(0, (t * W.total - acc) / s.len));
        acc += s.len;
        if (f <= 0) return;
        if (n++ >= L.started) starts.push([ci, s.a]);
        mg.lineWidth = s.w; mg.setLineDash(f >= 1 ? [] : [s.len * f, s.len * 2]); mg.stroke(s.path);
      });
      acc += W.gap;
    });
    L.started = n;
    mg.setLineDash([]); mg.setTransform(1, 0, 0, 1, 0, 0);
    mg.globalCompositeOperation = 'source-in'; mg.fillStyle = '#0d0a08'; mg.fill(W.all);
    const g = L.gctx; g.clearRect(0, 0, GW, GH);
    g.shadowColor = 'rgba(232,184,96,0.95)';
    g.shadowBlur = 18; g.drawImage(mcv, 0, 0);
    g.shadowBlur = 5; g.drawImage(mcv, 0, 0);
    g.shadowBlur = 0; g.shadowColor = 'transparent'; g.drawImage(mcv, 0, 0);
    L.gtex.needsUpdate = true;
    return calm ? [] : starts;
  }
  function buildGlyph(L) {
    const c = document.createElement('canvas'); c.width = GW; c.height = GH;
    L.gctx = c.getContext('2d');
    L.gtex = new THREE.CanvasTexture(c); L.gtex.colorSpace = THREE.SRGBColorSpace;
    L.word = WORD[L.i]; L.drawn = -1; L.started = 0;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(GA, GA * 0.5), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uMap: { value: L.gtex }, uFade: glyphFade, uRefl: glyphRefl, uGain: { value: 1 }, uA: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform float uFade; uniform float uRefl; uniform float uGain; uniform float uA;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMap, vUv);
          gl_FragColor = vec4(c.rgb * uGain, min(1.0, c.a * uFade * uRefl * uA * (0.85 + 0.15 * uGain)));
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = 4;
    m.scale.setScalar(LY.glyph);
    L.glyphG.add(m);
    L.glyph = m;
  }
  const _wl = new THREE.Vector3();
  function updateWord(L) {
    if (!L.glyph) return;
    const t = L.prog, now = U.uTime.value;
    if (t !== L.drawn) {
      L.drawn = t;
      paintWord(L, t).forEach(([ci, a]) => {     // a small spatter where each new stroke lands
        toLocal(ci, a[0], a[1], _wl).multiplyScalar(LY.glyph).applyQuaternion(L.glyphG.quaternion).add(L.glyphG.position);
        for (let k = 0; k < 5; k++) { rndUnit(_v); spawnInk(_wl.x, _wl.y, _wl.z, _v.x * 0.9, _v.y * 0.9 + 0.2, _v.z * 0.4, 0.06 + R0() * 0.08, 0.6 + R0() * 0.5); }
      });
    }
    const u = L.glyph.material.uniforms;
    u.uA.value = reduce ? t : (t > 0 ? 1 : 0);
    // slam: lands big and hard, then settles with a short shudder
    const a = L.litT >= 0 ? now - L.litT : -1;
    let s = 1;
    if (!reduce && a >= 0 && a < 0.6) s = a < 0.09 ? 1.45 - 0.45 * (a / 0.09) ** 2 : 1 + 0.05 * Math.sin((a - 0.09) * 32) * Math.exp(-(a - 0.09) * 9);
    L.glyph.scale.setScalar(LY.glyph * s);
    // all four lit: the gold rims flare together
    const fa = state.ascendT >= 0 ? now - state.ascendT : -1;
    u.uGain.value = fa >= 0 ? 1 + (reduce ? 0.5 : 2.2) * Math.min(1, fa / 0.12) * Math.exp(-Math.max(0, fa - 0.12) * 1.4) : 1;
  }
  function slamInk(L) {   // ink thrown out from the word as it lands
    const n = reduce ? 0 : 46, c = L.glyphG.position;
    for (let k = 0; k < n; k++) {
      rndUnit(_v); const sp = 2.2 + R0() * 3.2;
      spawnInk(c.x + _v.x * 0.3, c.y + _v.y * 0.2, c.z + _v.z * 0.2, _v.x * sp, _v.y * sp * 0.7 + 0.4, _v.z * sp * 0.5, 0.12 + R0() * 0.22, 0.9 + R0() * 0.9);
    }
  }

  // (5の5) all four lit: the four flames fly out and fuse into one orb (hoju) in front of the dragon, which grabs it and roars.
  // A hot gold core inside a vermilion corona, with sparks drawn in from the lanterns along curving paths.
  const ORB_N = reduce ? 0 : 160;
  const orb = { p: new THREE.Vector3(), src: [], grabT: -1, k: 0, g: new THREE.Group() };
  const ORB_AT = new THREE.Vector3(0, -0.42, 0.62);   // (墨龍 11) where the held orb sits, in head space: under the chin, ahead of the jaw tip
  {
    const mk = (col, op) => new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    orb.core = mk(0xffe2a0, 1); orb.halo = mk(0xe8452a, 0.85); orb.ring = mk(0xd9b064, 0.5);
    orb.ring.material.map = ringTex;
    orb.g.add(orb.halo, orb.ring, orb.core);
    const g = new THREE.BufferGeometry(), pos = new Float32Array(Math.max(1, ORB_N) * 3), col = new Float32Array(Math.max(1, ORB_N) * 3);
    for (let k = 0; k < ORB_N; k++) { const c = new THREE.Color(k % 3 ? 0xffb35a : 0xff5a32); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    orb.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex, size: 0.32, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    orb.pts.frustumCulled = false; orb.pts.visible = false;
    orb.g.renderOrder = 6; orb.pts.renderOrder = 6; orb.g.visible = false;
    scene.add(orb.g, orb.pts);
  }

  // (墨龍 12, SPEC 5の9) the finale: four brush-stroke flame ribbons from the lanterns into a fireball at the mouth,
  // a pillar of flame into the night, sparks raining down; and a gold gem the dragon always holds in its right fore claw
  const FIN_CH = 4.2, FIN_LA = 6.4, FIN_BURST = 8.3, MOUTH_AHEAD = 0.3;
  const FIN_WO = 0.04;   // (w38) owner: no gap between the two convergences (was 0.32)   // (w24) the second hit (white-out) this long after the first, in finale time (~1.6 s real in the slow motion)
  // (w52) the sky part of the finale: the dragon leaves no smoke there
  function finSky() { return state.ascendT >= 0 && orb.grabT >= 0 && U.uTime.value - orb.grabT > 1.0; }
  const FIN_IMP = 0.75, FIN_HANG = 0.55, ASC_END_W = [13.2, 14.6, 16.0, 17.6];   // (w13) implosion, hang at the top, ember waves   // charge, launch, burst (s after the climb starts)
  const FIN = { on: !reduce, rib: [], col: null, sp: null, spN: reduce ? 0 : 7000, shake: 0, rsh: 0, spHead: 0, struck: false, sparkT: -1, gem: null, top: new THREE.Vector3() };
  {
    const fireMat = (a, b) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: U.uTime, uA: { value: 0 }, uC0: { value: new THREE.Color(a) }, uC1: { value: new THREE.Color(b) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uTime, uA; uniform vec3 uC0, uC1; varying vec2 vUv; varying vec3 vN, vV;'
        + 'void main(){ float f = abs(dot(normalize(vN), vV)); float x = vUv.x;'
        + ' float fl = 0.6 + 0.4 * sin(x * 38.0 - uTime * 22.0 + vUv.y * 6.283) * sin(x * 17.0 - uTime * 13.0);'
        + ' float a = uA * pow(f, 1.6) * smoothstep(0.0, 0.25, x) * smoothstep(1.0, 0.92, x) * (0.55 + 0.45 * fl);'
        + ' vec3 c = mix(uC1, uC0, pow(f, 3.0)); gl_FragColor = vec4(c * a, a); }' });
    // (w8) the gather: motes torn from the lanterns (and, in the charge, from the whole sky) spiral into the mouth
    FIN.mN = reduce ? 0 : 2000;
    {
      const n = Math.max(1, FIN.mN), g = new THREE.BufferGeometry();
      FIN.mD = new Float32Array(n * 9); FIN.mC = new Float32Array(n * 9);
      FIN.mT0 = new Float32Array(n); FIN.mDur = new Float32Array(n); FIN.mPh = new Float32Array(n); FIN.mO = new Float32Array(n * 3);
      for (let i = 0; i < FIN.mN; i++) {
        const lamp = i < 1300;
        FIN.mT0[i] = lamp ? 1.7 + R0() * 2.6 : FIN_CH - 0.3 + R0() * (FIN_LA - FIN_CH - 0.9);
        FIN.mDur[i] = lamp ? 1.1 + R0() * 0.7 : 0.8 + R0() * 0.6;
        FIN.mPh[i] = R0() * 6.283;
        rndUnit(_v); const rr = lamp ? 0.35 : 2.0 + R0() * 1.4;   // lamp: scatter round the lantern; sky: a shell round the ball
        FIN.mO[i * 3] = _v.x * rr; FIN.mO[i * 3 + 1] = _v.y * rr; FIN.mO[i * 3 + 2] = _v.z * rr;
      }
      g.setAttribute('position', new THREE.BufferAttribute(FIN.mD, 3)); g.setAttribute('color', new THREE.BufferAttribute(FIN.mC, 3));
      FIN.m = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex, size: 0.36, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      FIN.m.frustumCulled = false; FIN.m.visible = false; FIN.m.renderOrder = 6; scene.add(FIN.m);
    }
    // (w8) two screen layers drawn over the scene: the world darkens in the charge; the burst whites it out and the sky burns red
    {
      const quad = new THREE.PlaneGeometry(2, 2), vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
      FIN.fxU = { uBar: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uGlow: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uAsp: { value: 1 } };
      const dark = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: FIN.fxU, transparent: true, depthTest: false, depthWrite: false, fog: false, vertexShader: vs,
        fragmentShader: 'uniform float uDark, uAsp, uBar; uniform vec2 uC; varying vec2 vUv; void main(){'
          + ' float v = length((vUv - uC) * vec2(uAsp, 1.0)); float a = uDark * (0.35 + 0.65 * smoothstep(0.15, 0.9, v));'
          + ' a = max(a, step(vUv.y, uBar) + step(1.0 - uBar, vUv.y));'
          + ' gl_FragColor = vec4(0.02, 0.0, 0.01, a); }' }));
      const lit = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: FIN.fxU, transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, vertexShader: vs,
        fragmentShader: 'uniform float uFlash, uGlow, uAsp; uniform vec2 uC; varying vec2 vUv; void main(){'
          + ' float v = length((vUv - uC) * vec2(uAsp, 1.0));'
          + ' vec3 c = vec3(1.0, 0.93, 0.8) * uFlash * (0.45 + 0.55 * exp(-v * v * 6.0))'
          + ' + vec3(0.75, 0.2, 0.05) * uGlow * (0.05 + 0.6 * exp(-v * v * 3.5)) + vec3(1.0, 0.55, 0.15) * uGlow * 0.4 * exp(-v * v * 14.0);'
          + ' gl_FragColor = vec4(c, 1.0); }' }));
      FIN.impU = { uCol: { value: new THREE.Vector3(0.96, 0.93, 0.85) }, uK: { value: 0 }, uT: { value: 0 }, uC: FIN.fxU.uC, uAsp: FIN.fxU.uAsp, uRg: { value: 0 }, uRp: { value: 0 }, uV: { value: 0 }, uE: { value: 0 }, uEk: { value: 0 }, uBr: { value: 0 }, uSp: { value: 0 }, uSpk: { value: 0 } };
      const impW = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: FIN.impU, transparent: true, depthTest: false, depthWrite: false, fog: false, vertexShader: vs,
        // (w24) the second hit: a washi white-out, black ink flecks thrown outward from the burst across it
        fragmentShader: 'uniform vec3 uCol; uniform float uK, uT, uAsp, uRg, uRp, uV, uE, uEk, uBr, uSp, uSpk; uniform vec2 uC; varying vec2 vUv;'
          + ' float hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }'
          + ' float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);'
          + '  return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + 1.0), f.x), f.y); }'
          + ' void main(){ vec2 d = (vUv - uC) * vec2(uAsp, 1.0); float r = length(d), an = atan(d.y, d.x), ink = 0.0;'
          + '  for (int L = 0; L < 3; L++) { float fl = float(L), N = 26.0 + 22.0 * fl;'
          + '   vec2 q = vec2(an / 6.2832 * N, log(r + 0.001) * (5.0 + 3.0 * fl) - uT * (3.0 + 2.0 * fl));'
          + '   vec2 id = floor(q), f = fract(q) - 0.5; vec2 id2 = vec2(mod(id.x, N), id.y);'
          + '   if (hh(id2 + fl * 17.0) > 0.86) { vec2 o = (vec2(hh(id2 + 3.1), hh(id2 + 7.7)) - 0.5) * 0.5;'
          + '    float sz = (0.12 + 0.22 * hh(id2 + 9.3)) * (1.0 - 0.25 * fl), e = length((f - o) * vec2(1.0, 0.55));'
          + '    ink = max(ink, smoothstep(sz, sz * 0.6, e)); } }'
          + '  float gr = hh(floor(vUv * 900.0)) * 0.04; vec3 paper = uCol - gr + vec3(0.04, 0.03, 0.0) * exp(-r * r * 8.0);'
          + '  float cw = smoothstep(0.1, 0.95, cos(an - 0.35)), ca = abs(r - 0.62 - 0.04 * vn(vec2(an * 9.0, 3.0)));'
          + '  ink = max(ink, smoothstep(0.075 * cw + 0.002, 0.0, ca) * cw);'
          + '  vec3 pc = mix(paper, vec3(0.06, 0.05, 0.045), ink * smoothstep(0.03, 0.12, r));'
          + '  float ph = r * 9.0 - uRp * 4.0, bd = pow(0.5 + 0.5 * cos(ph * 6.2832), 10.0) * exp(-r * 1.2) * (0.65 + 0.35 * hh(vec2(floor(an * 30.0), floor(ph))));'
          + '  float gr2 = 1.4 - 0.6 * uRp, Ro = 0.05 + 0.6 * pow(1.0 - uRp, 1.4), sg = step(0.28, fract(an / 6.2832 * 3.0 + 0.17 + 0.12 * uRp));'
          + '  float lc = exp(-pow((r - 0.085 * gr2) / 0.028, 2.0)) * 1.3 + exp(-pow((r - 0.04 * gr2) / 0.006, 2.0)) * 1.2;'
          + '  float lo = (exp(-pow((r - Ro) / 0.005, 2.0)) + 0.8 * exp(-pow((r - Ro + 0.025) / 0.004, 2.0))) * sg + 0.35 * exp(-pow((r - Ro) / 0.03, 2.0)) * sg;'
          + '  float L = lc * 1.2; for (int qk = 0; qk < 4; qk++) { float qf = float(qk), qR = 0.035 + (0.2 + 0.13 * qf) * 2.0 * pow(1.0 - uRp, 1.3), qrot = (mod(qf, 2.0) * 2.0 - 1.0) * uRp * uRp * (7.0 + 2.0 * qf) + qf * 1.9, qspan = 3.4 - 0.45 * qf, qs = mod(an - qrot, 6.2832) / qspan, qtp = sin(3.1416 * clamp(qs, 0.0, 1.0)) * step(qs, 1.0), qw = (0.003 + 0.013 * qtp) * (1.0 - 0.12 * qf), qd = abs(r - qR); L += (0.55 + 0.8 * uRp) * qtp * (exp(-pow(qd / max(qw, 1e-4), 2.0)) * 1.5 + 0.4 * exp(-qd / (qw * 5.0 + 1e-4))); } vec2 qg = vec2(an / 6.2832 * 110.0, (r + uRp * 0.7) * 22.0); float qgx = fract(qg.x), qgy = fract(qg.y); L += step(0.93, hh(floor(qg))) * smoothstep(0.18, 0.0, abs(qgx - 0.5)) * smoothstep(0.0, 0.3, qgy) * smoothstep(1.0, 0.6, qgy) * smoothstep(0.75, 0.25, r) * smoothstep(0.04, 0.1, r) * 0.9; vec3 rc = vec3(0.022, 0.012, 0.008) + vec3(1.0, 0.6, 0.16) * L * 1.35 + vec3(1.0, 0.95, 0.82) * smoothstep(0.8, 1.6, L) + vec3(0.6, 0.14, 0.04) * exp(-r * r * 30.0) * 0.6;'
          + '  float sm = vn(d * 3.0 + vec2(0.0, uT * 0.4)) * 0.6 + vn(d * 7.0 - vec2(uT * 0.3, 0.0)) * 0.4;'
          + '  vec3 vc = mix(vec3(0.78, 0.2, 0.11), vec3(0.93, 0.55, 0.55), smoothstep(0.45, 0.85, sm) * 0.7);'
          + '  float qA = uRg * (0.5 + 0.5 * clamp(L, 0.0, 1.0)); vec3 P = rc * qA; float A = qA; float Rw = 0.5 * (1.0 - exp(-uT * 7.0)); float qb = Rw * (1.0 + 0.1 * (vn(vec2(an * 3.0, uT * 2.0)) - 0.5) + 0.06 * (vn(vec2(an * 9.0 + 4.0, uT * 3.0)) - 0.5)); float wa = 0.0; vec2 qu = d / max(qb, 1e-3); float qz = sqrt(max(0.0, 1.0 - dot(qu, qu))); float qbil = vn(qu * 4.0 + vec2(uT * 0.6, -uT * 0.4)) * 0.6 + vn(qu * 9.0 - uT * 0.5) * 0.4; float qdis = smoothstep(0.55, 1.05, uT); wa *= smoothstep(qdis - 0.1, qdis + 0.02, 0.45 * qbil + 0.55 * qz); float ql = clamp(dot(normalize(vec3(qu, qz + 0.15)), normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0); float qsh = clamp(0.5 + 0.5 * ql + 0.22 * (qbil - 0.5), 0.0, 1.0); vec3 qc = pc * mix(vec3(0.6, 0.64, 0.73), vec3(1.0), qsh) + vec3(1.0, 0.98, 0.92) * pow(qz, 5.0) * 0.2; float qh = clamp(uK * (0.8 * exp(-r / 0.13) + 0.28 * exp(-r / 0.42)), 0.0, 0.95); P = vec3(1.0, 0.96, 0.88) * qh + P * (1.0 - qh); A = qh + A * (1.0 - qh); P = qc * wa + P * (1.0 - wa); A = wa + A * (1.0 - wa);'
          + '  float Rn = uE * 1.25 * (0.7 + 0.6 * vn(vec2(an * 2.5 + 7.0, 1.3)));'
          + '  vec2 dq = d + vec2(0.0, -0.08 * uT);'
          + '  float v1 = abs(vn(dq * 7.0 + 2.0) - 0.5), v2 = abs(vn(dq * 15.0 + 9.0) - 0.5);'
          + '  float vein = max(smoothstep(0.05, 0.0, v1), 0.7 * smoothstep(0.035, 0.0, v2)) * (1.0 - uBr);'
          + '  vec2 dc = d * vec2(1.5, 0.85); float rc2 = length(dc), Rc = uE * 0.32 * (0.8 + 0.4 * vn(vec2(an * 3.0, uT * 2.0)));'
          + '  float core = smoothstep(Rc, Rc * 0.55, rc2) * (1.0 - uBr), crim = smoothstep(Rc * 1.35, Rc, rc2) * (1.0 - uBr);'
          + '  vec3 ec = vec3(0.035, 0.02, 0.02);'
          + '  ec = mix(ec, vec3(1.0, 0.42, 0.06) * 1.6, vein);'
          + '  ec = mix(ec, vec3(1.0, 0.5, 0.08) * 1.4, crim); ec = mix(ec, vec3(1.0, 0.86, 0.5) * 1.3, core);'
          + '  float ch = smoothstep(uBr - 0.06, uBr + 0.06, vn(d * 4.5 + 5.0)) * (uBr > 0.0 ? 1.0 : 1.0);'
          + '  float ea = uEk * smoothstep(Rn, Rn - 0.04, r) * mix(1.0, ch, step(0.001, uBr)); P = ec * ea + P * (1.0 - ea); A = ea + A * (1.0 - ea);'
          + '  float spl = 0.0; for (int L = 0; L < 2; L++) { float fl = float(L), N = 16.0 + 14.0 * fl;'
          + '   vec2 q = vec2(an / 6.2832 * N, log(r + 0.001) * (2.6 + 1.4 * fl) - uSp * (4.0 + 2.0 * fl));'
          + '   vec2 id = floor(q), f = fract(q) - 0.5; vec2 id2 = vec2(mod(id.x, N), id.y);'
          + '   if (hh(id2 + fl * 31.0 + 5.0) > 0.45) { vec2 o = (vec2(hh(id2 + 1.3), hh(id2 + 4.1)) - 0.5) * vec2(0.4, 0.2);'
          + '    float sz = 0.16 + 0.22 * hh(id2 + 2.9), e = length((f - o) * vec2(1.0, 0.32));'
          + '    spl = max(spl, smoothstep(sz, sz * 0.75, e)); } }'
          + '  spl = max(spl, smoothstep(0.16 * uSp + 0.02, 0.1 * uSp, r / (0.75 + 0.5 * vn(vec2(an * 5.0, 2.0)))));'
          + '  float sa = uSpk * spl; P = vec3(0.05, 0.04, 0.035) * sa + P * (1.0 - sa); A = sa + A * (1.0 - sa);'
          + '  float av = uV * (0.75 + 0.2 * sm); P = vc * av + P * (1.0 - av); A = av + A * (1.0 - av);'
          + '  gl_FragColor = vec4(P / max(A, 0.0001), A); }' }));
      const impN = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: FIN.impU, transparent: true, depthTest: false, depthWrite: false, fog: false, vertexShader: vs,
        fragmentShader: 'void main(){ gl_FragColor = vec4(0.95, 0.9, 0.8, 1.0); }' }));
      impW.renderOrder = 24; impN.renderOrder = 6; FIN.impW = impW; FIN.impN = impN; FIN.impF = -1;
      for (const m of [dark, lit, impW, impN]) { m.frustumCulled = false; m.visible = false; scene.add(m); }
      dark.renderOrder = 22; lit.renderOrder = 21; FIN.fxDark = dark; FIN.fxLit = lit;
    }
    // (w9) big out-of-focus embers drifting right past the lens: depth, and the feeling of standing in it
    FIN.fgN = reduce ? 0 : 140;
    {
      const n = Math.max(1, FIN.fgN), g = new THREE.BufferGeometry();
      FIN.fgP = new Float32Array(n * 3); FIN.fgC = new Float32Array(n * 3); FIN.fgO = new Float32Array(n * 4);
      for (let i = 0; i < FIN.fgN; i++) { FIN.fgO[i * 4] = R0() * 2 - 1; FIN.fgO[i * 4 + 1] = R0() * 2 - 1; FIN.fgO[i * 4 + 2] = 1.3 + R0() * 3.2; FIN.fgO[i * 4 + 3] = R0() * 6.283; }
      g.setAttribute('position', new THREE.BufferAttribute(FIN.fgP, 3)); g.setAttribute('color', new THREE.BufferAttribute(FIN.fgC, 3));
      FIN.fg = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex, size: 0.22, vertexColors: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
      FIN.fg.frustumCulled = false; FIN.fg.visible = false; FIN.fg.renderOrder = 19; scene.add(FIN.fg);
    }
    FIN.col = new Strand(24, 10, fireMat(0xfff1cc, 0xff6a2a), (v) => DS * (0.95 - 0.45 * v));
    FIN.col.mesh.visible = false; FIN.col.mesh.renderOrder = 6; scene.add(FIN.col.mesh);
    // (w24) the husk: in the implosion the ball turns to dark ink split by glowing cracks; at the first hit they race open
    FIN.shU = { uCk: { value: 0 }, uT: { value: 0 } };
    FIN.sh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), new THREE.ShaderMaterial({ uniforms: FIN.shU, fog: false,
      vertexShader: 'varying vec3 vP, vN, vV; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uCk, uT; varying vec3 vP, vN, vV;'
        + ' vec3 h3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }'
        + ' vec2 wor(vec3 p){ vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;'
        + '  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {'
        + '   vec3 o = vec3(float(x), float(y), float(z)), r = o + h3(i + o) - f; float d = dot(r, r);'
        + '   if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }'
        + '  return vec2(sqrt(d1), sqrt(d2)); }'
        + ' void main(){ vec3 p = normalize(vP); vec2 a = wor(p * 3.2), b = wor(p * 7.5 + 3.1);'
        + '  float w = 0.02 + 0.13 * uCk, c1 = 1.0 - smoothstep(0.0, w, a.y - a.x);'
        + '  float c2 = (1.0 - smoothstep(0.0, w * 0.6, b.y - b.x)) * smoothstep(0.25, 0.7, uCk), cr = max(c1, c2 * 0.8);'
        + '  float fl = 0.75 + 0.25 * sin(uT * 37.0 + a.x * 20.0), fr = pow(1.0 - max(dot(vN, vV), 0.0), 2.0);'
        + '  vec3 ink = vec3(0.045, 0.035, 0.03) + vec3(0.3, 0.09, 0.03) * fr * uCk;'
        + '  vec3 hot = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.92, 0.7), smoothstep(0.5, 1.0, cr * uCk));'
        + '  vec3 col = mix(ink, hot * (1.2 + 1.8 * uCk) * fl, cr);'
        + '  float bl = smoothstep(0.82, 1.0, uCk) * step(0.35, fract(sin(floor(uT * 24.0) * 12.9898) * 43758.5));'
        + '  col = mix(col, vec3(0.8, 0.9, 1.0) * 3.0, (1.0 - smoothstep(0.0, 0.05, b.y - b.x)) * bl);'
        + '  gl_FragColor = vec4(col, 1.0); }' }));
    FIN.sh.visible = false; FIN.sh.renderOrder = 7; FIN.sh.frustumCulled = false; scene.add(FIN.sh);
    FIN.colR = Float32Array.from(FIN.col.r); FIN.colPts = Array.from({ length: 24 }, () => new THREE.Vector3());
    const n = Math.max(1, FIN.spN), g = new THREE.BufferGeometry();
    FIN.spP = new Float32Array(n * 3); FIN.spV = new Float32Array(n * 3); FIN.spL = new Float32Array(n); FIN.spL0 = new Float32Array(n);
    FIN.spC = new Float32Array(n * 9); FIN.spD = new Float32Array(n * 9); FIN.spHot = new Float32Array(n); FIN.spT = new Float32Array(n * 3).fill(1);
    g.setAttribute('position', new THREE.BufferAttribute(FIN.spD, 3)); g.setAttribute('color', new THREE.BufferAttribute(FIN.spC, 3));
    FIN.sp = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex, size: 0.42, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    FIN.sp.frustumCulled = false; FIN.sp.visible = false; FIN.sp.renderOrder = 6; scene.add(FIN.sp);
    // (w13) the implosion: motes of fire drawn in from all round the ball just before it bursts
    FIN.imN = 700; FIN.imO = new Float32Array(FIN.imN * 4); FIN.imD = new Float32Array(FIN.imN * 9); FIN.imC = new Float32Array(FIN.imN * 9);
    for (let i = 0; i < FIN.imN; i++) { rndUnit(_v); FIN.imO[i * 4] = _v.x; FIN.imO[i * 4 + 1] = _v.y; FIN.imO[i * 4 + 2] = _v.z; FIN.imO[i * 4 + 3] = R0(); }
    {
      const gi = new THREE.BufferGeometry();
      gi.setAttribute('position', new THREE.BufferAttribute(FIN.imD, 3)); gi.setAttribute('color', new THREE.BufferAttribute(FIN.imC, 3));
      FIN.im = new THREE.Points(gi, new THREE.PointsMaterial({ map: softTex, size: 0.34, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      FIN.im.frustumCulled = false; FIN.im.visible = false; FIN.im.renderOrder = 7; scene.add(FIN.im);
    }
    // (w13) the embers: after the camera is back in the room they drift down from above the frame, in staggered waves
    FIN.emN = 420; FIN.emP = new Float32Array(FIN.emN * 3); FIN.emV = new Float32Array(FIN.emN * 3); FIN.emT0 = new Float32Array(FIN.emN);
    FIN.emPh = new Float32Array(FIN.emN); FIN.emOn = new Uint8Array(FIN.emN); FIN.emD = new Float32Array(FIN.emN * 9); FIN.emC = new Float32Array(FIN.emN * 9);
    for (let i = 0; i < FIN.emN; i++) {
      const w = i % 4;
      FIN.emT0[i] = ASC_END_W[w] + 1.1 * R0(); FIN.emPh[i] = R0() * 6.28;
    }
    {
      const ge = new THREE.BufferGeometry();
      ge.setAttribute('position', new THREE.BufferAttribute(FIN.emD, 3)); ge.setAttribute('color', new THREE.BufferAttribute(FIN.emC, 3));
      FIN.em = new THREE.Points(ge, new THREE.PointsMaterial({ map: softTex, size: 0.3, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      FIN.em.frustumCulled = false; FIN.em.visible = false; FIN.em.renderOrder = 6; scene.add(FIN.em);
    }
    // the gem: gold ground, ink veins, a vermilion rim; it brightens on uGlow (not an additive light, so it stays an object)
    FIN.gem = new THREE.Mesh(new THREE.IcosahedronGeometry(DS * 0.3, 4), new THREE.ShaderMaterial({ fog: false,
      uniforms: { uTime: U.uTime, uGlow: { value: 0 }, uR: { value: DS * 0.3 } },
      vertexShader: 'varying vec3 vW, vC; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uTime, uGlow, uR; varying vec3 vW, vC;'
        + 'float hs(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }'
        + 'float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y),'
        + ' mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }'
        + 'float fbm(vec3 p){ float a = 0.5, r = 0.0; for (int i = 0; i < 4; i++) { r += a * vn(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return r; }'
        + 'void main(){ vec3 rd = normalize(vW - cameraPosition), p0 = vW - vC; vec3 n = normalize(p0);'
        + ' float b = dot(p0, rd), cc = dot(p0, p0) - uR * uR, tx = max(0.0, -b + sqrt(max(0.0, b * b - cc)));'
        + ' vec3 acc = vec3(0.0); float T = 1.0, ds = tx / 22.0;'
        + ' for (int i = 0; i < 22; i++) { vec3 q = (p0 + rd * ds * (float(i) + 0.5)) / uR; float r2 = dot(q, q);'
        + '  float an = uTime * 0.35 + (1.0 - r2) * 2.4, cs = cos(an), sn = sin(an); vec3 w = vec3(cs * q.x - sn * q.z, q.y, sn * q.x + cs * q.z);'
        + '  float d = fbm(w * 2.3 + vec3(0.0, -uTime * 0.3, 0.0)); float den = smoothstep(0.42, 0.78, d) * (1.0 - 0.7 * r2);'
        + '  float core = exp(-r2 * 7.0); float sp = smoothstep(0.93, 0.99, vn(w * 15.0 + vec3(0.0, uTime * 0.8, 0.0)));'
        + '  float an2 = -uTime * 0.22 + r2 * 3.0, c2 = cos(an2), s2 = sin(an2); vec3 w2 = vec3(c2 * q.x - s2 * q.y, s2 * q.x + c2 * q.y, q.z);'
        + '  float d2 = fbm(w2 * 4.1 + vec3(3.0, uTime * 0.2, 1.0)); float veil = smoothstep(0.5, 0.75, d2) * smoothstep(0.25, 0.6, r2) * (1.0 - r2);'   // (w69) an outer veil turning the other way
        + '  vec3 col = mix(vec3(0.85, 0.25, 0.05), vec3(1.0, 0.78, 0.32), smoothstep(0.45, 0.8, d)) * den * 0.3 + vec3(0.9, 0.2, 0.06) * veil * 0.16'
        + '   + 1.000 * (vec3(1.0, 0.86, 0.55) * core * 0.18 + vec3(1.0, 0.95, 0.8) * exp(-r2 * 26.0) * 0.13) + vec3(1.0, 0.9, 0.6) * sp * 0.5;'
        + '  acc += col * T; T *= 1.0 - den * 0.12; }'
        + ' float f = 1.0 - max(0.0, dot(n, -rd)); vec3 c = vec3(0.035, 0.022, 0.02) * T + acc;'
        + ' vec3 rf = reflect(rd, n);'
        + ' c += vec3(1.0, 0.94, 0.82) * pow(max(0.0, dot(rf, normalize(vec3(0.35, 0.85, 0.4)))), 90.0) * 1.6;'
        + ' c += vec3(1.0, 0.8, 0.5) * pow(max(0.0, dot(rf, normalize(vec3(-0.6, 0.3, 0.7)))), 18.0) * 0.18;'
        + ' c += vec3(0.95, 0.32, 0.1) * pow(f, 3.0) * 0.7 + vec3(1.0, 0.78, 0.35) * pow(f, 9.0) * 0.9;'
        + ' c += vec3(1.0, 0.84, 0.5) * smoothstep(0.8, 0.93, f) * (1.0 - smoothstep(0.95, 1.0, f)) * 0.55;'   // (w69) a crisp gold rim line
        + ' c *= 1.0 + 0.1 * sin(uTime * 1.3);'
        + ' c *= 1.0 + uGlow * 1.6; c += vec3(1.0, 0.6, 0.2) * uGlow * 0.2 * (1.0 - f);'
        + ' gl_FragColor = vec4(c, 1.0); }' }));
    FIN.gem.visible = false; FIN.gem.renderOrder = 5; scene.add(FIN.gem);
    // (墨龍 16 w69) 火焔宝珠: a flame halo with a pointed top behind the jewel, embers drifting up
    FIN.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uGlow: FIN.gem.material.uniforms.uGlow, uR: { value: DS * 0.3 }, uK: GEM_K },
      vertexShader: 'uniform float uR; varying vec2 vP; void main(){ vP = position.xy * vec2(8.0, 11.0) + vec2(0.0, 2.3); vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += vP * uR; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uTime, uGlow, uK; varying vec2 vP;'
        + 'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float vn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1,0)), f.x), mix(hs(i + vec2(0,1)), hs(i + vec2(1,1)), f.x), f.y); }'
        + 'float fbm(vec2 p){ return vn(p) * 0.55 + vn(p * 2.1 + 3.7) * 0.3 + vn(p * 4.3 + 9.1) * 0.15; }'
        + 'void main(){ vec2 p = vP; float t = uTime, r = length(p);'
        + ' float pulse = 1.0 + 0.12 * sin(t * 1.3) + 0.8 * uGlow;'
        + ' float H = 5.6 * (0.92 + 0.08 * sin(t * 1.3)), y01 = clamp(p.y / H, 0.0, 1.0);'
        + ' float sway = (sin(p.y * 1.5 - t * 2.2) * 0.2 + sin(p.y * 3.3 - t * 3.4 + 1.7) * 0.09) * y01 * 2.2;'
        + ' float x = p.x - sway;'
        + ' float n = fbm(vec2(x * 1.3, p.y * 0.9 - t * 1.5));'
        + ' float w = p.y < 0.0 ? sqrt(max(2.6 - p.y * p.y, 0.0)) : 1.61 * pow(1.0 - y01, 1.25);'
        + ' w *= 0.72 + 0.6 * n; w += 0.5 * y01 * (1.0 - y01) * pow(abs(sin(x * 2.4 + n * 3.0 - t * 0.6)), 3.0);'   // licking tongues on the flanks
        + ' float m = smoothstep(0.0, 0.5, 1.0 - abs(x) / max(w, 1e-3)) * step(-1.62, p.y) * step(p.y, H);'
        + ' float edge = m * (1.0 - m) * 4.0;'   // the flame is drawn by its edge, like a brushed outline of fire
        + ' float body = m * (0.25 + 0.75 * (1.0 - y01)) * (0.5 + 0.5 * n);'
        + ' vec3 fl = mix(vec3(0.95, 0.2, 0.05), vec3(1.0, 0.72, 0.28), smoothstep(0.3, 0.9, m)) * (0.5 * edge + 0.46 * body);'
        + ' fl *= smoothstep(1.0, 1.25, r);'   // nothing on the jewel itself
        + ' vec3 bloom = vec3(1.0, 0.42, 0.12) * (0.17 * exp(-max(r - 1.0, 0.0) * 1.1) + 0.05 * exp(-max(r - 1.0, 0.0) * 0.45)) * smoothstep(0.9, 1.1, r);'
        + ' vec3 em = vec3(0.0);'
        + ' for (int i = 0; i < 7; i++) { float fi = float(i), ph = fract(t * (0.09 + 0.02 * hs(vec2(fi, 3.0))) + fi * 0.37);'
        + '  vec2 e = vec2(sin(fi * 12.9) * 1.7 + sin(t * 0.8 + fi * 2.1) * 0.5 * ph * 2.0, -0.8 + ph * 8.0) - p;'
        + '  em += vec3(1.0, 0.7, 0.3) * exp(-dot(e, e) * 130.0) * sin(ph * 3.1416) * (0.6 + 0.4 * sin(t * 9.0 + fi * 5.0)); }'
        + ' vec3 c = (fl * 1.000 + bloom * 1.000) * pulse + em * 1.6;'
        + ' float fade = smoothstep(4.0, 3.2, abs(p.x)) * smoothstep(-3.2, -2.4, p.y) * smoothstep(7.8, 6.6, p.y);'
        + ' gl_FragColor = vec4(c * fade * uK, 1.0); }' }));
    FIN.halo.frustumCulled = false; FIN.halo.renderOrder = 6; FIN.gem.add(FIN.halo);
    FIN.grip = new THREE.Vector3(); FIN.gripN = new THREE.Vector3(); FIN.gemC = new THREE.Vector3(); FIN.gh = new THREE.Vector3(); FIN.gq = new THREE.Vector3();
    FIN.ballP = new THREE.Vector3(); FIN.rP = new THREE.Vector3(); FIN.rT = new THREE.Vector3(); FIN.mHome = new THREE.Vector3(); FIN.mCur = new THREE.Vector3(); FIN.roarD = 0; FIN.rA = new THREE.Vector3(); FIN.rB = new THREE.Vector3(); FIN.sndR = false; FIN.kid = [false, false]; FIN.kidT = [-9, -9]; FIN.kidP = [new THREE.Vector3(), new THREE.Vector3()]; FIN.b0 = new THREE.Vector3(); FIN.b1 = new THREE.Vector3();
    FIN.ts = 1; FIN.low = 0; FIN.kickF = 0; FIN.camInit = false; FIN.camT = new THREE.Vector3(); FIN.cv = new THREE.Vector3(); FIN.camW = 0; FIN.camZ = 1; FIN.fl = 0; FIN.glow = 0; FIN.pulse = 0; FIN.beatI = 0; FIN.sndC = false; FIN.sndS = false; FIN.sndR = false;
    FIN.kid = [false, false, false, false]; FIN.kidT = [-9, -9, -9, -9]; FIN.kidP = [0, 1, 2, 3].map(() => new THREE.Vector3());
    // (w54) the roar made visible: rings of breath pushed out of the mouth (ink outside, gold inside)
    FIN.rings = []; FIN.ringT = -9;
    { const gI = new THREE.RingGeometry(0.86, 1.0, 96), gG = new THREE.RingGeometry(0.8, 0.86, 96);
      for (let k = 0; k < 5; k++) {
        const grp = new THREE.Group(); grp.visible = false; grp.renderOrder = 6;
        const mI = new THREE.Mesh(gI, new THREE.MeshBasicMaterial({ color: 0x14110e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        const mG = new THREE.Mesh(gG, new THREE.MeshBasicMaterial({ color: 0xe8b85a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        grp.add(mI, mG); scene.add(grp); FIN.rings.push({ grp, mI, mG, t0: -9, p: new THREE.Vector3() });
      } }
    FIN.path = 0; FIN.tp = new THREE.Vector3(); FIN.tv = new THREE.Vector3(); FIN.tpOk = false; FIN.mq = new THREE.Quaternion(); FIN.mAx = new THREE.Vector3();
    // (w11) the cloud deck the fireball punches through: soft billows, lit from below, blown away by the burst
    {
      const rp = rng(23);
      const puffTex = canvasTex(128, 128, (pg, w) => {
        for (let i = 0; i < 16; i++) {
          const x = w * (0.3 + 0.4 * rp()), y = w * (0.35 + 0.35 * rp()), r = w * (0.14 + 0.16 * rp());
          const gr = pg.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          pg.fillStyle = gr; pg.fillRect(0, 0, w, w);
        }
        pg.globalCompositeOperation = 'destination-in';
        const e = pg.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        e.addColorStop(0.55, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)'); pg.fillStyle = e; pg.fillRect(0, 0, w, w);
      });
      FIN.puffs = [];
      for (let i = 0; i < 64; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: puffTex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
        m.visible = false; m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
        FIN.puffs.push({ m, a: rp() * Math.PI * 2, d0: 0.8 + 15 * Math.sqrt(rp()), y0: (rp() - 0.5) * 1.6, s: 3.5 + 4 * rp(), r: rp() * 6.28, o: 0.55 + 0.4 * rp() });
      }
      FIN.pT = -1; FIN.moonDir = new THREE.Vector3(); FIN.burstDir = new THREE.Vector3();
    }
    // (w12) the explosion: camera-facing fire billboards (premultiplied: hot parts glow, cooled parts are dark smoke)
    FIN.fx = []; FIN.xT = -1; FIN.negU = { value: 0 };
    if (!reduce) {
      const fireVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
      const fireFS = `uniform float uTime, uHeat, uA, uSeed, uNeg; varying vec2 vUv;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        float bnd(float x, float e){ return smoothstep(e - 0.012, e + 0.012, x); }
        void main(){
          // (w18) ink-wash fire (sumi-e): a smooth boil, edges that bleed into the paper, pigment pooling darker at the
          // edge, gold and vermilion over washi grain, cooling into ink that spreads like ink dropped in water
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          float n = fbm(p * 1.7 + vec2(uSeed, uSeed * 1.7) + vec2(0.0, -uTime * 0.35));
          float n2 = fbm(p * 3.4 + vec2(n * 1.6) - vec2(uSeed * 0.7, uTime * 0.5));
          float bleed = fbm(p * 11.0 + uSeed * 3.1) - 0.5;
          float e = r + (n - 0.5) * 0.85 + bleed * 0.09;
          float body = 1.0 - smoothstep(0.64, 0.8, e);
          float pool = smoothstep(0.46, 0.72, e) * body;
          float washi = 0.93 + 0.07 * fbm(vUv * 48.0 + uSeed);
          float temp = uHeat * (1.3 - r * 0.85) + (n2 - 0.5) * 0.5 * uHeat;
          vec3 c = vec3(0.4, 0.05, 0.04);
          c = mix(c, vec3(0.86, 0.24, 0.09), smoothstep(0.26, 0.46, temp));
          c = mix(c, vec3(0.98, 0.64, 0.22), smoothstep(0.56, 0.76, temp));
          c = mix(c, vec3(1.0, 0.92, 0.74), smoothstep(0.88, 1.05, temp));
          c *= 1.0 - 0.32 * pool * (1.0 - smoothstep(0.7, 1.0, temp));
          float hot = smoothstep(0.1, 0.24, temp);
          vec3 smk = mix(vec3(0.15, 0.13, 0.13), vec3(0.03, 0.025, 0.03), clamp(pool * 0.9 + (n2 - 0.45) * 0.8, 0.0, 1.0));
          vec3 col = mix(smk, c, hot) * washi;
          float al = body * mix(0.72 + 0.28 * pool, 1.0, hot) * uA;
          gl_FragColor = vec4(col * al, al); }`;
      const geo = new THREE.PlaneGeometry(1, 1);
      for (let i = 0; i < 96; i++) {
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
          uniforms: { uTime: U.uTime, uHeat: { value: 0 }, uA: { value: 0 }, uSeed: { value: R0() * 40 }, uNeg: FIN.negU }, vertexShader: fireVS, fragmentShader: fireFS }));
        m.visible = false; m.frustumCulled = false; m.renderOrder = 7; scene.add(m);
        FIN.fx.push({ m, on: false, t0: 0, o: new THREE.Vector3(), dir: new THREE.Vector3(), D: 0, s: 1, h: 1, c: 1, rot: 0 });
      }
      FIN.ring = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: 0 }, uW: { value: 0.05 } }, vertexShader: fireVS,
        fragmentShader: 'uniform float uA, uW; varying vec2 vUv; void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p);'
          + ' float a = atan(p.y, p.x); float w = uW * (0.7 + 0.6 * abs(sin(a * 7.0) * sin(a * 3.0 + 1.3)));'
          + ' float ring = exp(-pow((r - 0.86) / w, 2.0)); float haze = smoothstep(0.9, 0.2, r) * 0.18;'
          + ' vec3 c = vec3(1.0, 0.86, 0.62) * (ring + haze) * uA; gl_FragColor = vec4(c, 1.0); }' }));
      FIN.ring.visible = false; FIN.ring.frustumCulled = false; FIN.ring.renderOrder = 8; scene.add(FIN.ring);
      // (w19) the gathering: brush-stroke rings that close in on the ball before the burst
      FIN.cvR = [];
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
          uniforms: { uA: { value: 0 }, uW: { value: 0.01 }, uS: { value: i * 0.37 + 0.11 } }, vertexShader: fireVS,
          fragmentShader: 'uniform float uA, uW, uS; varying vec2 vUv;'
            + ' float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }'
            + ' void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p);'
            + ' float t = fract(atan(p.y, p.x) / 6.2832 + uS);'                      // where along the stroke (0 = brush down)
            + ' float cover = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.8, 0.93, t));'   // the gap where the brush lifts
            + ' float w = uW * (1.25 - 0.85 * t);'                                   // thick where it starts, thin where it ends
            + ' float d = abs(r - 0.9) / w;'
            + ' float line = 1.0 - smoothstep(0.55, 1.0, d);'                        // crisp edge, not a blur
            + ' float q = (r - 0.9) / w * 3.0 + 7.0, ry = q * 1.7 + uS * 11.0;'                  // across the stroke, in bristles
            + ' float x = t * 22.0 + h1(floor(ry)) * 9.0, i0 = floor(x), f = smoothstep(0.0, 1.0, fract(x));'
            + ' float nb = mix(h1(i0 + floor(ry) * 17.0), h1(i0 + 1.0 + floor(ry) * 17.0), f);'   // soft streaks along each bristle
            + ' float dry = smoothstep(0.15 + 0.45 * t, 0.45 + 0.45 * t, nb);'
            + ' float m = line * cover * mix(1.0, dry, 0.75);'
            + ' float core = 1.0 - smoothstep(0.0, 0.45, d);'
            + ' vec3 c = mix(vec3(0.85, 0.2, 0.04), vec3(1.0, 0.86, 0.6), core * (1.0 - 0.6 * t)) * m * uA; gl_FragColor = vec4(c, 1.0); }' }));
        m.visible = false; m.frustumCulled = false; m.renderOrder = 8; scene.add(m); FIN.cvR.push(m);
      }
    }
  }
  // (w12) one fire bloom: n puffs thrown out from (x,y,z) to radius S, starting at heat h
  function finFire(x, y, z, n, S, h) {
    for (let q = 0, i = 0; q < n && i < FIN.fx.length; i++) {
      const p = FIN.fx[i]; if (p.on) continue; q++;
      p.on = true; p.t0 = FIN.xT; p.o.set(x, y, z); rndUnit(p.dir); p.dir.y *= 0.8; p.dir.normalize();
      p.D = q === 1 ? 0 : S * (0.2 + 0.85 * Math.pow(R0(), 0.7));
      p.s = S * (q === 1 ? 1.5 : 0.55 + 0.55 * R0()); p.h = h * (q === 1 ? 1.35 : 1.0 + 0.3 * R0()); p.c = q === 1 ? 1.8 : 0.75 + 0.6 * R0(); p.rot = R0() * 6.28;
      p.m.visible = true;
    }
  }
  // (w12) explosion debris: thrown in clumps (jets), speeds spread wide, so it reads as a blast, not a round shell
  function finDebris(x, y, z, n) {
    const jets = Array.from({ length: 13 }, () => rndUnit(new THREE.Vector3()));
    for (let q = 0; q < n && FIN.spN; q++) {
      const k = FIN.spHead; FIN.spHead = (FIN.spHead + 1) % FIN.spN;
      rndUnit(_v);
      if (R0() < 0.65) _v.multiplyScalar(0.38).add(jets[q % 13]).normalize();
      const sp = 2.2 + 12 * Math.pow(R0(), 2.2);
      FIN.spP.set([x + _v.x * 0.6, y + _v.y * 0.6, z + _v.z * 0.6], k * 3);
      FIN.spV.set([_v.x * sp, _v.y * sp + 0.8, _v.z * sp], k * 3);
      FIN.spL[k] = FIN.spL0[k] = 1.4 + R0() * 3.2; FIN.spHot[k] = 0.8 + 0.6 * R0(); FIN.spT[k * 3] = 1; FIN.spT[k * 3 + 1] = 0.8; FIN.spT[k * 3 + 2] = 0.55;
    }
  }
  function finSparks(x, y, z, n, vs = 1, ls = 1, hot = 1, tr = 1, tg = 1, tb = 1) {
    for (let q = 0; q < n && FIN.spN; q++) {
      const k = FIN.spHead; FIN.spHead = (FIN.spHead + 1) % FIN.spN;
      rndUnit(_v);
      // a firework shell: every spark leaves the burst point on a sphere, fast; drag and gravity bend them into falling willows
      const sp = ((k % 5 ? 7.5 : 4.0) + R0() * 1.8) * vs;
      FIN.spP.set([x + _v.x * 0.2, y + _v.y * 0.2, z + _v.z * 0.2], k * 3);
      FIN.spV.set([_v.x * sp, _v.y * sp + 0.6 * vs, _v.z * sp], k * 3);
      FIN.spL[k] = FIN.spL0[k] = (2.6 + R0() * 1.6) * ls; FIN.spHot[k] = hot; FIN.spT[k * 3] = tr; FIN.spT[k * 3 + 1] = tg; FIN.spT[k * 3 + 2] = tb;
    }
  }

  lamps.forEach(buildGlyph);

  await __Y('sound');
  // ---------------------------------------------------------------- sound
  const sound = new Sound();
  function setSoundUI(on) {
    sndBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    sndBtn.querySelector('.snd-t').textContent = on ? '音 あり' : '音 なし';
  }
  sndBtn.setAttribute('aria-label', '音を鳴らす');
  sndBtn.addEventListener('click', async () => {
    if (sound.enabled) { sound.disable(); setSoundUI(false); }
    else { await sound.enable(); setSoundUI(sound.enabled); }
  });
  document.addEventListener('visibilitychange', () => sound.onVisibility(document.hidden));

  await __Y('state');
  // ---------------------------------------------------------------- state
  const state = {
    entered: false, mode: 'gate', section: -1, lit: [false, false, false, false],
    ascended: false, ascendT: -1, lastInput: -1e9, hintGone: false,
  };
  const cam = { az: 0, el: LY.el, pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fly: null, lift: 0 };
  const desiredPos = new THREE.Vector3(), desiredTgt = new THREE.Vector3();

  function announce(msg) { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); }

  function lampLabel(i) {
    const s = SECTIONS[i];
    return state.lit[i] ? `${s.label}を開く` : `${s.label}の灯籠に灯をともす`;
  }
  lampBtns.forEach((b, i) => {
    b.setAttribute('aria-label', lampLabel(i));
    b.addEventListener('click', () => {
      if (!state.entered || state.mode !== 'room') return;
      if (!state.lit[i]) light(i, 'click'); else navigate(SECTIONS[i].id);
    });
  });

  function screenPan(v) { _v.copy(v).project(camera); return Math.max(-1, Math.min(1, _v.x)); }

  function light(i, cause) {
    if (state.lit[i]) return;
    const L = lamps[i];
    state.lit[i] = true; L.target = 1; L.litT = U.uTime.value;
    L.sw.vz += (R0() - 0.5) * 0.8; L.sw.vx += (R0() - 0.5) * 0.6;
    const nb = reduce ? 18 : 70;
    for (let k = 0; k < nb; k++) {
      rndUnit(_v);
      spawnInk(L.home.x + _v.x * 0.4, L.home.y + _v.y * 0.5, L.home.z + _v.z * 0.4, _v.x * 1.8, _v.y * 1.2, _v.z * 1.8, 0.22 + R0() * 0.25, 1.4 + R0() * 1.2);
    }
    const pan = screenPan(L.home);
    sound.pluck(SECTIONS[i].note, pan, 1);
    sound.taiko(0.55, 0.02);
    sound.chime(0.2);
    slamInk(L);
    lampBtns[i].classList.add('lit');
    lampBtns[i].setAttribute('aria-label', lampLabel(i));
    tallySpans[i].classList.add('on');
    const count = state.lit.filter(Boolean).length;
    if (cause !== 'nav') announce(`${SECTIONS[i].label}の灯がともりました（${count}／4）。もう一度押すと${SECTIONS[i].label}の画面に入ります。`);
    if (!state.hintGone && !state.hintTimer) state.hintTimer = setTimeout(hideHint, 6000);
    if (count === 4 && !state.ascended) {
      state.ascended = true;
      setTimeout(ascend, cause === 'nav' ? 300 : 1000);
    }
  }
  function ascend() {
    state.ascendT = U.uTime.value;
    // the orb forms a little ahead of the head, at a height the dragon can reach
    orb.p.copy(head.position).addScaledVector(F, 2.6 * DS); orb.p.y = Math.max(1.5, Math.min(4, orb.p.y));
    orb.src = [];
    for (let k = 0; k < ORB_N; k++) {
      const L = lamps[k % 4];
      orb.src.push({ p: L.world.clone().add(_v.set((R0() - 0.5) * 0.3, (R0() - 0.2) * 0.4, (R0() - 0.5) * 0.3)), d: R0() * 0.55, bulge: new THREE.Vector3((R0() - 0.5) * 3, 1 + R0() * 2, (R0() - 0.5) * 3) });
    }
    orb.grabT = state.ascendT; orb.k = 0; orb.g.visible = true; orb.pts.visible = false;   // (墨龍 12) climbs at once
    FIN.pT = -1; if (FIN.moonDir) FIN.moonDir.set(0, 0, 0); FIN.struck = false; FIN.popped = false; FIN.glit = false; FIN.kick = false; FIN.kid = [false, false, false, false]; FIN.shake = 0; FIN.rsh = 0;
    FIN.xT = -1; if (FIN.fx) for (const p of FIN.fx) { p.on = false; p.m.visible = false; } if (FIN.ring) FIN.ring.visible = false;
    FIN.boomI = 0; if (FIN.emOn) FIN.emOn.fill(0); if (FIN.em) FIN.em.visible = false; if (FIN.im) FIN.im.visible = false;
    FIN.kamuro = false; FIN.wo = false; if (FIN.sh) FIN.sh.visible = false; FIN.impF = -1; FIN.beatI = 0; FIN.sndC = false; FIN.sndS = false; FIN.sndR = false; FIN.fl = 0; FIN.glow = 0; FIN.pulse = 0; FIN.tpOk = false;
    tally.classList.add('done');
    announce('四つの灯がそろいました。龍が空へ昇り、灯の炎を集めます。');
  }
  function grabOrb(t) {
    orb.grabT = t;
    sound.ascend();   // the roar
    for (let k = 0; k < (reduce ? 0 : 60); k++) {
      rndUnit(_v); const sp = 2 + R0() * 4;
      spawnInk(orb.p.x, orb.p.y, orb.p.z, _v.x * sp, _v.y * sp * 0.8, _v.z * sp, 0.08 + R0() * 0.16, 0.8 + R0() * 0.8);
    }
    announce('龍が宝珠をつかみました。雲が割れ、月が出ます。');
  }
  function hideHint() { state.hintGone = true; hint.classList.add('gone'); }

  await __Y('routing (hash + history)');
  // ---------------------------------------------------------------- routing (hash + history)
  const articles = SECTIONS.map((s) => $('#sec-' + s.id));
  function navigate(id) {
    const d = (history.state && history.state.ryuDepth) || 0;
    if (location.hash === '#' + id) { route(); return; }
    history.pushState({ ryuDepth: d + 1 }, '', '#' + id);
    route();
  }
  function backToRoom() {
    const d = (history.state && history.state.ryuDepth) || 0;
    if (d > 0) history.go(-d);
    else { history.replaceState(null, '', location.pathname + location.search); route(); }
  }
  function route() {
    if (!state.entered) return;
    const id = location.hash.replace('#', '');
    const i = SECTIONS.findIndex((s) => s.id === id);
    if (i >= 0) openSection(i); else closeSection();
  }
  addEventListener('popstate', route);
  addEventListener('hashchange', route);
  sealLinks.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const i = +a.dataset.i;
    if (state.section !== i) navigate(SECTIONS[i].id);
  }));
  $('#back').addEventListener('click', backToRoom);

  let hideT = 0;
  function openSection(i) {
    if (state.mode === 'section' && state.section === i) return;
    const from = state.mode === 'section' ? state.section : -1;
    if (!state.lit[i]) light(i, 'nav');
    state.mode = 'section'; state.section = i;
    clearTimeout(hideT);
    room.classList.add('off'); room.inert = true; root.classList.add('sec-open');
    panel.hidden = false;
    requestAnimationFrame(() => panel.classList.add('in'));
    articles.forEach((a, k) => { a.hidden = k !== i; });
    sealLinks.forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#panel-scroll').scrollTop = 0;
    const dur = reduce ? 0 : (from >= 0 ? 1.5 : 1.7);
    startFly(dur, from >= 0 ? 1.4 : 0.6);
    if (from >= 0) sound.clack(); else { sound.taiko(1); sound.breath(1.5); }
    document.title = `${SECTIONS[i].label} — 墨龍の間`;
    setTimeout(() => { if (state.section === i) $('#h-' + SECTIONS[i].id).focus({ preventScroll: true }); }, reduce ? 50 : 700);
  }
  function closeSection() {
    if (state.mode !== 'section') return;
    const i = state.section;
    state.mode = 'room'; state.section = -1;
    panel.classList.remove('in');
    hideT = setTimeout(() => { if (state.mode === 'room') panel.hidden = true; }, reduce ? 0 : 700);
    room.classList.remove('off'); room.inert = false; root.classList.remove('sec-open');
    startFly(reduce ? 0 : 1.6, 0.8);
    sound.breath(1.1);
    document.title = '槌橋泰雅 ポートフォリオ';
    if (kbdNav) setTimeout(() => { if (state.mode === 'room') lampBtns[i].focus({ preventScroll: true }); }, reduce ? 50 : 300);
    else if (panel.contains(document.activeElement)) document.activeElement.blur();
  }

  await __Y('camera');
  // ---------------------------------------------------------------- camera
  const LIFT_UP = [4.0, 1.6];
  function orbitPose(pos, tgt, t) {
    let az = cam.az, el = cam.el;
    if (!reduce) { az += Math.sin(t * 0.05) * 0.07; el += Math.sin(t * 0.071) * 0.02; }
    let R = LY.R;
    if (!state.entered) { az += 0.38; el += 0.16; R *= 1.3; }
    tgt.copy(LY.T0);
    pos.set(tgt.x + R * Math.sin(az) * Math.cos(el), LY.T0.y + R * Math.sin(el), tgt.z + R * Math.cos(az) * Math.cos(el));
    if (FIN.rP) { FIN.rP.copy(pos); FIN.rT.copy(tgt); }   // (w47) the room frame the moon settles into
    if (cam.lift > 0.001) {
      // frame the moon (plus the dragon circling up to it) on any aspect ratio
      const tanV = Math.tan(THREE.MathUtils.degToRad(LY.fov / 2));
      const tall = LY === LAYOUTS.tall;
      const dist = (LY.sealSize * (tall ? 1.2 : 1.4)) / (tanV * Math.min(1, innerWidth / innerHeight));
      _q.copy(LY.seal); _q.y -= dist * (tall ? 0.0 : 0.22); _q.z += dist; _q.y = Math.max(1, _q.y);
      // phone: rise a little and look slightly down, so the top lantern stays below the frame
      if (tall) _q.y += LIFT_UP[0];
      _w.copy(LY.seal).setY(LY.seal.y + (tall ? LIFT_UP[1] : 0));
      sky.material.uniforms.uMoonDir.value.subVectors(_w, _q).normalize();   // the moon rises in the middle of the lifted frame
      pos.lerp(_q, cam.lift); tgt.lerp(_w, cam.lift);
      // (w8) the finale camera: aim at the mouth / the ball, nearer in the charge and wider for the burst
      if (FIN.camW > 0.001) {
        FIN.cv.subVectors(pos, tgt).multiplyScalar(1 + (FIN.camZ - 1) * FIN.camW); tgt.lerp(FIN.camT, FIN.camW);
        const L = FIN.cv.length(); FIN.cv.y -= L * 0.5 * FIN.low; FIN.cv.setLength(L);   // (w9) from below, looking up at it
        pos.copy(tgt).add(FIN.cv);
        // (w9) a hand-held camera: a slow uneven drift, never still
        const hw = L * 0.012 * FIN.camW;
        pos.x += hw * (Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.7 + 1.1)); pos.y += hw * (Math.sin(t * 1.7 + 2.0) + 0.5 * Math.sin(t * 3.1));
        tgt.x += hw * 0.5 * Math.sin(t * 1.1 + 0.5); tgt.y += hw * 0.5 * Math.sin(t * 1.9 + 1.4);
      }
    }
  }
  function sectionPose(i, pos, tgt, t) {
    const home = lamps[i].home;
    _w.set(LY.T0.x, 0, LY.T0.z + LY.R).sub(_q.set(home.x, 0, home.z)).normalize();
    const tall = isTall(), dist = tall ? 8.6 : 5.2;
    pos.copy(home).addScaledVector(_w, dist);
    tgt.copy(home);
    if (tall) { pos.y += 0.3 - 0.4; tgt.y -= 1.2; }
    else {
      _q.subVectors(home, pos).setY(0).normalize();
      const right = _v.set(-_q.z, 0, _q.x);
      const half = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
      tgt.addScaledVector(right, 0.46 * half); tgt.y -= 0.9; pos.y += 0.1;
    }
    if (!reduce) { pos.x += Math.sin(t * 0.3) * 0.08; pos.y += Math.sin(t * 0.23) * 0.05; }
  }
  function startFly(dur, arc) {
    if (dur <= 0) {
      cam.fly = null; cam.snap = true;
      veil.classList.add('on'); setTimeout(() => veil.classList.remove('on'), 160);
      return;
    }
    cam.fly = { t0: U.uTime.value, dur, arc, fromPos: cam.pos.clone(), fromTgt: cam.tgt.clone() };
  }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function updateCamera(dt, t) {
    if (state.mode === 'section') sectionPose(state.section, desiredPos, desiredTgt, t);
    else orbitPose(desiredPos, desiredTgt, t);
    if (cam.fly) {
      const f = cam.fly, k = Math.min(1, (t - f.t0) / f.dur), e = ease(k);
      cam.pos.lerpVectors(f.fromPos, desiredPos, e); cam.pos.y += Math.sin(Math.PI * k) * f.arc;
      cam.tgt.lerpVectors(f.fromTgt, desiredTgt, e);
      if (k >= 1) cam.fly = null;
    } else if (cam.snap || cam.pos.lengthSq() === 0) {
      cam.pos.copy(desiredPos); cam.tgt.copy(desiredTgt); cam.snap = false;
    } else {
      const k = 1 - Math.exp(-dt * 7);
      cam.pos.lerp(desiredPos, k); cam.tgt.lerp(desiredTgt, k);
    }
    camera.position.copy(cam.pos);
    if (FIN.shake > 0.003) { const sk = FIN.shake * DS * 0.09, tt = U.uTime.value; camera.position.x += sk * Math.sin(tt * 61); camera.position.y += sk * Math.sin(tt * 47 + 1.3); }
    camera.lookAt(cam.tgt);
    if (FIN.rsh > 0.003) { const tt = U.uTime.value; camera.rotateX(FIN.rsh * 0.007 * Math.sin(tt * 53)); camera.rotateY(FIN.rsh * 0.007 * Math.sin(tt * 41 + 0.7)); camera.rotateZ(FIN.rsh * 0.012 * Math.sin(tt * 29 + 2.1)); }
    camera.updateMatrixWorld();
  }

  await __Y('opening');
  // ---------------------------------------------------------------- opening
  // full: drop -> burst -> lunge at the lens -> ink spray -> coil -> room. short (later visits): drop -> rise -> coil.
  // reduce: an ink bloom from the centre, then the room. Times are sim seconds from intro.t0.
  const INTRO_SEEN = 'ryu-intro-seen';
  const INTRO_LEN = { full: 4.5, short: 1.5, reduce: 1.0 };
  // (5の7 追記) the sho opening's first visit (full + ink): it comes head-on at the lens over ~2 s, swallows, and the room comes
  // up out of the dark of its mouth
  const INTRO_INK_LEN = 5.3;
  const introLen = () => (intro.kind === 'full' && intro.ink ? INTRO_INK_LEN : INTRO_LEN[intro.kind]);
  const intro = { state: 'idle', t0: 0, T: 0, skipped: false, kind: 'full', drive: false, flags: {} };
  const iC = new THREE.Vector3(), iCam = new THREE.Vector3(), iTgt = new THREE.Vector3();
  const iR = new THREE.Vector3(), iU = new THREE.Vector3(), iF = new THREE.Vector3(), iPrev = new THREE.Vector3();
  const iB = new THREE.Vector3();   // where the dragon breaks the water (iC, or on the ink way's full intro the axis point)
  const iKeys = [];
  const dimEl = document.createElement('div'); dimEl.className = 'intro-dim'; dimEl.setAttribute('aria-hidden', 'true');
  const inkCv = document.createElement('canvas'); inkCv.className = 'intro-ink'; inkCv.setAttribute('aria-hidden', 'true');
  veil.after(dimEl, inkCv);
  const inkG = inkCv.getContext('2d');
  const dropMesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 N = normalize(vN), V = normalize(vV);
        float fr = pow(1.0 - abs(dot(N, V)), 2.0);
        float sp = pow(max(dot(N, normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 30.0);
        gl_FragColor = vec4(mix(vec3(0.004), vec3(0.62, 0.55, 0.42), fr) + sp * 0.9, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dropMesh.visible = false; scene.add(dropMesh);
  // where the body passes through the water in the opening: a ragged ink blot with a thin lit lip lies on the surface
  // round it, so the body is seen going into disturbed water (the mirror image is bent by the rings and would leave a gap)
  const wake = { k: 0, r: 0.4, mesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uK: { value: 0 }, uTime: U.uTime, uLit: INTRO_K },
    vertexShader: /* glsl */`
      varying vec2 vP;
      void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uK; uniform float uTime; uniform float uLit;
      varying vec2 vP;
      float wkH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float wkN(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wkH(i), wkH(i + vec2(1.0, 0.0)), f.x), mix(wkH(i + vec2(0.0, 1.0)), wkH(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float r = length(vP);
        vec2 d = vP / max(r, 1e-4);
        float n = wkN(d * 1.9 + vec2(7.3, uTime * 1.3)), n2 = wkN(d * 5.5 + vec2(uTime * 2.1, r * 5.0 - uTime * 3.0));
        float edge = 0.58 + 0.34 * n + 0.08 * n2;
        float blot = 1.0 - smoothstep(edge - 0.36, edge, r);
        float lip = smoothstep(0.07, 0.0, abs(r - (edge - 0.2))) * smoothstep(0.35, 0.75, n2);
        vec3 col = mix(vec3(0.011, 0.009, 0.008), vec3(0.62, 0.42, 0.22), lip * 0.5 * uLit);
        float a = uK * blot * (0.72 + 0.2 * n2) * (1.0 - smoothstep(0.9, 1.0, r));
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  })) };
  wake.mesh.rotation.x = -Math.PI / 2; wake.mesh.position.y = 0.02; wake.mesh.frustumCulled = false; scene.add(wake.mesh);
  function updateWake(dt) {
    let hit = -1;
    if (intro.drive) for (let i = 0; i < N - 1 && hit < 0; i++) if ((Pd[i].y > 0) !== (Pd[i + 1].y > 0)) hit = i;
    if (hit >= 0) {
      const a = Pd[hit], b = Pd[hit + 1], f = a.y / (a.y - b.y);
      wake.mesh.position.set(a.x + (b.x - a.x) * f, 0.02, a.z + (b.z - a.z) * f);
      wake.r += (Math.max(0.3 * DS, body.r[hit] * 3.6) - wake.r) * Math.min(1, dt * 9);
      wake.k = Math.min(1, wake.k + dt * 9);
    } else if (intro.state === 'playing') { wake.k = Math.max(0, wake.k - dt * 5); wake.r += dt * 1.8; }   // the tail has left: the blot spreads and thins
    else wake.k = 0;
    wake.mesh.visible = wake.k > 0.004;
    wake.mesh.scale.set(wake.r * 2, wake.r * 2, 1);
    wake.mesh.material.uniforms.uK.value = wake.k;
  }
  // (墨龍 3, 2026-12-10 owner: "ink effects around the dragon while it flies, for dynamism") ink thrown off the body:
  // small splatter drops flung sideways that fall and fade, and soft ink-mist puffs left behind along the spine. Both
  // scale with speed, so a slow drift is clean and a dash sprays ink. Black ink with a faint warm edge so it reads on the night.
  const inkFx = (() => {
    const M = small ? 3600 : 9000;   // (墨龍 4, owner: "bolder effects are fine"; w21: "flashier, scatter more")
    const pos = new Float32Array(M * 3), vel = new Float32Array(M * 3), life = new Float32Array(M), age = new Float32Array(M);
    const sz = new Float32Array(M), kind = new Float32Array(M), seed = new Float32Array(M), al = new Float32Array(M);
    for (let i = 0; i < M; i++) { life[i] = 0; age[i] = 1; seed[i] = R0(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uPx: { value: renderer.getPixelRatio() * innerHeight * 0.5 } },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aA; attribute float aKind; attribute float aSeed;
        uniform float uPx; varying float vA; varying float vKind; varying float vSeed;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aA > 0.0 ? clamp(aSize * uPx / max(-mv.z, 0.1), 1.0, 220.0) : 0.0;
          vA = aA; vKind = aKind; vSeed = aSeed;
        }`,
      fragmentShader: /* glsl */`
        varying float vA; varying float vKind; varying float vSeed;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float a = atan(p.y, p.x), r = length(p);
          // ragged blot edge: the rim wobbles by angle, so no drop is a clean disc
          float edge = 0.62 + 0.22 * n(vec2(a * 2.2 + vSeed * 40.0, vSeed * 9.0)) + 0.1 * n(vec2(a * 6.0, vSeed * 17.0));
          float m;
          if (vKind < 0.5 || vKind > 1.5) m = 1.0 - smoothstep(edge - 0.08, edge, r);       // splatter drop / gold fleck: solid
          else m = (1.0 - smoothstep(0.1, edge + 0.3, r)) * (0.55 + 0.45 * n(p * 3.0 + vSeed * 30.0));   // mist: soft, mottled
          float rim = smoothstep(edge - 0.3, edge, r) * (vKind < 0.5 ? 1.0 : 0.0);
          vec3 col = mix(vec3(0.004, 0.0035, 0.003), vec3(0.022, 0.012, 0.005), rim * 0.6);   // (墨龍 4) linear: 0.11 read as a gold outline after sRGB
          // (墨龍 4, reviewer F1) black on the black room did not read: a wet sheen on the lit side of each drop, the mist
          // is a grey ink haze catching the lantern light
          if (vKind < 0.5) col += vec3(0.16, 0.11, 0.06) * pow(max(0.0, dot(p, vec2(-0.6, 0.8))), 2.0) * (1.0 - smoothstep(edge - 0.05, edge, r));
          else if (vKind < 1.5) col = vec3(0.045, 0.04, 0.034);
          if (vKind > 1.5) col = vec3(0.95, 0.62, 0.18) * 1.7 * (0.6 + 0.7 * n(p * 2.0 + vSeed * 50.0));   // gold leaf, a little uneven
          float aOut = m * vA;
          if (aOut < 0.01) discard;
          gl_FragColor = vec4(col, aOut);
          #include <colorspace_fragment>
        }`,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
    let next = 0, acc = 0, burst = 0, wasDash = false; const lastV = new THREE.Vector3();
    function emit(p, v, k, s, l) {
      const i = next; next = (next + 1) % M;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      kind[i] = k; sz[i] = s; life[i] = l; age[i] = 0;
    }
    const _e = new THREE.Vector3(), _ev = new THREE.Vector3(), _es = new THREE.Vector3();
    function update(dt) {
      dt = Math.min(dt, 0.05);
      const on = !rmq.matches;
      // rate: nothing when drifting, a spray on a dash; more during the opening's flight
      const sp = Math.max(0, Math.min(1, (D.speed - 2) / 10));
      // (墨龍 4) bolder: a steady drip even when cruising, a heavy spray at speed, and a burst whenever the dragon
      // turns hard or starts a dash (the head whips, ink flies off the crest and the claws)
      _ev.copy(D.vel); const turn = lastV.lengthSq() > 0.01 && _ev.lengthSq() > 0.01 ? 1 - _ev.normalize().dot(_es.copy(lastV).normalize()) : 0;
      lastV.copy(D.vel);
      const dashStart = D.dash > 0 && !wasDash; wasDash = D.dash > 0;
      const k = small ? 0.45 : 1;
      let rate = on ? k * (220 + sp * 760 + sp * sp * 1400 + (D.dash > 0 ? 1300 : 0)) : 0;
      if (on && (dashStart || turn > 0.02 * dt * 60)) burst += k * (dashStart ? 480 : 140);
      acc += rate * dt;
      while (on && burst >= 1) {
        burst -= 1;
        // burst: off the head/crest region and the claws, flung wide
        const fromClaw = legs.length && legs[0].st.mesh.visible && R0() < 0.35;   // (kenshou) hidden legs keep stale points
        const lg = fromClaw ? legs[Math.floor(R0() * legs.length)] : null;
        _e.copy(lg && lg.pts ? lg.pts[3] : Pd[1 + Math.floor(R0() * 6)]);
        _es.set(R0() - 0.5, R0() - 0.2, R0() - 0.5).normalize();
        _ev.copy(D.vel).multiplyScalar(-0.15 - 0.2 * R0()).addScaledVector(_es, 4.0 + 9.0 * R0());
        const kr = R0();
        // (墨龍 4, owner: gold is fine if it fits the world) about three in ten are flecks of gold leaf
        if (kr < 0.45) emit(_e, _ev, 2, DS * (0.035 + 0.05 * R0()), 1.1 + 1.0 * R0());
        else emit(_e, _ev, kr < 0.8 ? 0 : 1, DS * (kr < 0.8 ? 0.02 + 0.09 * R0() * R0() : 0.5 + 0.6 * R0()), 0.7 + 1.0 * R0());
      }
      burst = Math.min(burst, 1000);
      while (acc >= 1) {
        acc -= 1;
        const i = 1 + Math.floor(R0() * Math.min(N - 2, N * 0.7));
        const r = body.r ? body.r[i] || 0.1 : 0.1;
        _ev.subVectors(Pd[i - 1], Pd[i + 1]).normalize();                 // forward along the body
        _es.set(R0() - 0.5, R0() - 0.5, R0() - 0.5).cross(_ev).normalize();   // a random side
        _e.copy(Pd[i]).addScaledVector(_es, r * 0.9);
        const kq = finSky() ? R0() * 0.8 : R0();   // (w52) in the sky: no mist
        if (kq < (finSky() ? 0.5 : 0.34)) {     // (w21) gold leaf thrown off the scales too, not only on bursts
          _ev.multiplyScalar(-D.speed * (0.05 + 0.1 * R0())).addScaledVector(_es, 2.0 + 4.5 * R0());
          emit(_e, _ev, 2, DS * (0.03 + 0.05 * R0()), 1.1 + 1.0 * R0());
        } else if (kq < 0.8) {   // splatter: flung out sideways and a little back, then falls
          _ev.multiplyScalar(-D.speed * (0.05 + 0.15 * R0())).addScaledVector(_es, 2.4 + 6.0 * R0());
          emit(_e, _ev, 0, DS * (0.018 + 0.1 * R0() * R0()), 0.8 + 1.1 * R0());
        } else {             // mist: stays where it was left, swells and thins
          _ev.multiplyScalar(-D.speed * 0.03).addScaledVector(_es, 0.25);
          emit(_e, _ev, 1, r * (2.0 + 2.4 * R0()), 1.1 + 1.2 * R0());
        }
      }
      for (let i = 0; i < M; i++) {
        if (age[i] >= life[i]) { al[i] = 0; continue; }
        age[i] += dt;
        const t = age[i] / life[i];
        if (kind[i] > 1.5) {
          // gold leaf: light, it slows fast and drifts down fluttering, glinting on and off
          const dmp = Math.exp(-dt * 3.2);
          vel[i * 3] *= dmp; vel[i * 3 + 2] *= dmp; vel[i * 3 + 1] = vel[i * 3 + 1] * dmp - 0.6 * dt;
          al[i] = (1 - t * t) * (0.55 + 0.45 * Math.sin(age[i] * 14 + seed[i] * 40));
        } else if (kind[i] < 0.5) {
          vel[i * 3 + 1] -= 6.5 * dt;
          const dmp = Math.exp(-dt * 1.4);
          vel[i * 3] *= dmp; vel[i * 3 + 2] *= dmp;
          al[i] = 0.92 * (1 - t * t);
        } else {
          const dmp = Math.exp(-dt * 2.5);
          vel[i * 3] *= dmp; vel[i * 3 + 1] *= dmp; vel[i * 3 + 2] *= dmp;
          sz[i] *= 1 + dt * 0.9;
          al[i] = 0.55 * Math.min(1, t * 6) * (1 - t) * (1 - t);
        }
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.03) { pos[i * 3 + 1] = 0.03; age[i] = Math.max(age[i], life[i] * 0.9); }   // hits the water: gone
      }
      g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
      g.attributes.aA.needsUpdate = true; g.attributes.aKind.needsUpdate = true;
      mat.uniforms.uPx.value = renderer.getPixelRatio() * innerHeight * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
    }
    return { update, pts, emit };
  })();
  // backlight for the lunge: one soft warm swell low behind the burst (gold core, vermilion haze, cut by the water line
  // and mirrored in it), so the dragon passes in front of it as a giant black silhouette. FLARE is its 0..1 envelope.
  const FLARE = { value: 0 };
  const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uK: FLARE, uTime: U.uTime },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vWy;
      void main() { vUv = uv; vWy = (modelMatrix * vec4(position, 1.0)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uK; uniform float uTime; varying vec2 vUv; varying float vWy;
      float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gh(i), gh(i + vec2(1.0, 0.0)), f.x), mix(gh(i + vec2(0.0, 1.0)), gh(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.5)) * vec2(1.0, 1.35);
        float r = length(p);
        float haze = 0.7 + 0.6 * gn(vUv * vec2(7.0, 4.0) + vec2(uTime * 0.12, 0.0)) * gn(vUv * vec2(3.0, 9.0) - vec2(0.0, uTime * 0.2));
        float core = exp(-r * r * 26.0), wide = exp(-r * r * 9.0);
        vec3 col = vec3(1.0, 0.62, 0.26) * core * 0.62 + vec3(0.72, 0.19, 0.05) * wide * 0.34 * haze;
        // the quad stands in the water: fade it out toward the waterline, or its cut edge shows in the mirror and the
        // waves break that edge into hard dark and bright blots
        gl_FragColor = vec4(col * uK * smoothstep(0.0, 1.8, vWy), 1.0);
      }`,
  }));
  glowMesh.frustumCulled = false; scene.add(glowMesh);

  function idlePoint(t, out) { return out.set(Math.sin(t * 0.21) * LY.bx * 0.6, 4 + Math.sin(t * 0.33) * 1.8, -4 + Math.cos(t * 0.17) * 3); }
  const cs = (x, y, d) => new THREE.Vector3().copy(iCam).addScaledVector(iR, x).addScaledVector(iU, y).addScaledVector(iF, d);

  function buildIntro(kind) {
    const tall = isTall(), bx = LY.bx, ys = tall ? 1.8 : 1, Y = LY.T0.y, Z = LY.T0.z;
    iC.set(LY.T0.x, 0, LY.T0.z);
    iCam.copy(iC).add(_v.set(0, tall ? 2.4 : 2.2, tall ? 9 : 8));
    iTgt.copy(iC).add(_v.set(0, tall ? 1.3 : 0.9, 0));
    iF.subVectors(iTgt, iCam).normalize(); iR.crossVectors(iF, worldUp).normalize(); iU.crossVectors(iR, iF);
    const W = (x, dy, dz) => new THREE.Vector3(x * bx, Y + dy * ys, Z + dz);
    const C = (x, y, z) => iC.clone().add(_v.set(x, y, z));
    const k = (T, p) => iKeys.push({ T, p });
    iKeys.length = 0;
    const end = kind === 'full' && intro.ink ? INTRO_INK_LEN : INTRO_LEN[kind];
    iB.copy(iC);
    if (kind === 'full' && intro.ink) {
      // (sho-proto 5の5, owner 2026-12-10) the ink dragon on the paper turns to face the viewer and its mouth opens onto the
      // water: the room's dragon comes out of that mouth, i.e. out of the water where the camera's axis meets it (the
      // centre of the screen), and charges straight down the axis into the lens. Moving at the camera along its axis, the
      // head faces it (the head turns along its motion), so the face is seen head-on, and its on-screen size grows with
      // 1 / depth (~dW / 0.6, over 20x). After the lens it takes the same way out to the right as before (F1)
      const dS = tall ? 1.3 : 1, dW = iCam.y / Math.max(0.05, -iF.y);
      iB.copy(cs(0, 0, dW)).setY(0);
      const B0 = (dx, dy) => iB.clone().addScaledVector(iR, dx).add(_v.set(0, dy, 0));
      k(0, B0(0, -2.6)); k(0.5, B0(0, -0.4));                                         // up through the mouth's water
      // (5の7 追記, owner 2026-12-10) behind the paper it comes up close and shoves (the paper swells 0.2..1.0), bursts
      // through mouth open at 1.0, then comes straight down the axis at the lens for ~2 s (it does not slip past to the
      // side): the head fills the frame and the dark of its mouth swallows the view by 3.0. In the dark it is moved off to
      // the right, far, and comes back for the coil as before (shifted ~1 s later)
      const xs = tall ? 0.6 : 1;
      // (2026-12-10h, reviewer 8) it breaks through near (2.5, was 3.6), so the head that comes out is about as big as
      // the giant eye that looked through the gashes, not a small far head
      k(0.8, cs(0, 0.05, 3.2 * dS)); k(1.0, cs(0, 0.05, 2.5 * dS));                   // shoving the paper, then through
      // the key is the skull (the snout reaches ~0.8 ahead of it and the mouth hangs ~0.1 below): it stops with the snout at
      // the lens and the open mouth on the axis
      // (the last keys are not pushed back on a tall screen: there the view is narrow and the fangs must still cross its edges)
      k(1.6, cs(0, 0.08, 2.0 * dS)); k(2.2, cs(0, 0.1, 1.55));                         // coming on, head-on
      // (2026-12-10h, kenshou 20 / reviewer 13) the head keeps coming straight down the axis until the lens is inside the
      // mouth (3.08: the skull just in front of the lens, the gullet wall filling the view), so the dark is the mouth's,
      // not a flat curtain; the swing away to the right starts only in the dark (3.25)
      k(2.7, cs(0, 0.1, 1.15)); k(2.92, cs(0, 0.1, 0.5)); k(3.08, cs(0, 0.1, 0.15));   // into the lens: swallowed
      k(3.25, cs(2.7 * xs, 0.25, 3.0 * dS)); k(3.35, cs(2.4 * xs, -0.15, 6.0 * dS)); k(3.45, cs(0.9 * xs, 0.05, 8.5 * dS));   // (in the dark)
      k(3.75, W(-0.2, -0.5, 2.6));
      k(4.25, W(-0.5, 0.2, 1.8)); k(4.5, W(-0.6, -0.5, 0.8));
      k(4.75, W(-0.2, -1.2, 1.8)); k(4.95, W(0.45, 0.2, 1.0)); k(5.1, W(0.1, 1.0, -0.3));
    } else if (kind === 'full') {
      // burst far out on the water and rear up side-on against the backlight (the head reads in profile: jaw, horns,
      // mane), then swing round and lunge at the lens as a black silhouette: the head slips just past it and the body
      // streams over it (covering the frame at ~1.95)
      const xs = tall ? 0.6 : 1, dS = tall ? 1.3 : 1;
      k(0, C(0, -3, 0)); k(0.8, C(0, -1.6, 0)); k(1.1, C(-0.5 * xs, 2.3, 0.2)); k(1.27, C(1.3 * xs, 3.3, 0.9));   // across the light
      // (2026-12-09 #4) the head stays mid-distance, wrapped in ink smoke, and swings past beside the lens (no full-frame close-up)
      // (owner 2026-12-10 #4) back to ryu-proto's closeness: it charges right into the lens (depths 4.6 -> 2.3 -> 0.6), smoke kept
      // (5の7) out of the claw marks it lunges past the lens in three-quarter view, close but whole (head-on at 0.6 it read as a dome)
      k(1.4, cs(0.55 * xs, 0.7, 4.6 * dS)); k(1.5, cs(0.45 * xs, 0.45, 3.0 * dS));   // toward the lens
      k(1.62, cs(tall ? 0.8 : 1.0, 0.2, 1.7 * dS));                                    // just beside the lens
      // (sho-proto, reviewer 2026-12-10 #6) it does not loop round behind the camera (that left ~1 s of smoke only):
      // from the lens it slides out past the edge still in front, whips round low and climbs away as the camera pulls back
      // (sho-proto, reviewer 2026-12-10b F1, root cause) the head used to whip back under its own body at 1-3 units from
      // the lens; the long body (a rope) then closed into a smooth ring there (a float ring) with the head coming out under
      // it (a second head). Now the head keeps going out past the right edge, turns wide off screen and comes back in from
      // the right far away, so the rope is dragged off to the right and the turn happens out of frame
      k(1.78, cs(tall ? 1.0 : 1.4, 0.05, 1.3 * dS)); k(1.98, cs(2.7 * xs, 0.25, 3.0 * dS));                    // out past the right edge
      k(2.2, cs(2.4 * xs, -0.15, 6.0 * dS)); k(2.45, cs(0.9 * xs, 0.05, 8.5 * dS));   // back in from the right, far, under the near body
      // (reviewer 2026-12-10b P1) the pull-back left the head off the top-left corner: it climbs from lower, nearer the middle
      k(2.75, W(-0.2, -0.5, 2.6));
      k(3.35, W(-0.5, 0.2, 1.8)); k(3.6, W(-0.6, -0.5, 0.8));
      k(3.85, W(-0.2, -1.2, 1.8)); k(4.1, W(0.45, 0.2, 1.0)); k(4.3, W(0.1, 1.0, -0.3));
    } else {
      k(0, C(0, -2.4, 0)); k(0.3, C(0, -1.6, 0)); k(0.55, C(0, 2.2, 0.4)); k(0.85, W(0.7, 0.2, 1.5)); k(1.15, W(-0.5, 0.8, 0.8));
    }
    k(end, idlePoint(intro.t0 + end, new THREE.Vector3()));
    k(end + 0.4, idlePoint(intro.t0 + end + 0.4, new THREE.Vector3()));
  }
  // Catmull-Rom through the keys (non-uniform times, finite-difference tangents)
  const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3();
  function introHead(T, out) {
    const K = iKeys, n = K.length;
    if (T <= K[0].T) return out.copy(K[0].p);
    let i = 0; while (i < n - 2 && T > K[i + 1].T) i++;
    const a = K[i], b = K[i + 1], h = b.T - a.T, s = Math.min(1, (T - a.T) / h);
    const tan = (j, o) => { const p = K[Math.max(0, j - 1)], q = K[Math.min(n - 1, j + 1)]; return o.subVectors(q.p, p.p).divideScalar(Math.max(1e-3, q.T - p.T)); };
    tan(i, _m0); tan(i + 1, _m1);
    const s2 = s * s, s3 = s2 * s;
    return out.copy(a.p).multiplyScalar(2 * s3 - 3 * s2 + 1).addScaledVector(_m0, (s3 - 2 * s2 + s) * h)
      .addScaledVector(b.p, -2 * s3 + 3 * s2).addScaledVector(_m1, (s3 - s2) * h);
  }

  function pickIntro() {
    if (reduce) return 'reduce';
    try { if (localStorage.getItem(INTRO_SEEN)) return 'short'; } catch (e) { /* storage off: full */ }
    return 'full';
  }
  function startIntro(kind) {
    intro.kind = kind; intro.state = 'playing'; intro.skipped = false; intro.t0 = U.uTime.value; intro.T = 0; intro.flags = {};
    if (kind === 'full') { shapeK = 0; SHAPE_K.value = 0; body.r.set(bodyR0); }   // (墨龍 6, kenshou) the opening keeps the old shape from its first frame
    root.classList.add('intro-on'); room.inert = true;
    hint.classList.add('gone');
    cam.fly = null; cam.lift = 0;
    inkCv.width = Math.max(2, Math.round(innerWidth / 2)); inkCv.height = Math.max(2, Math.round(innerHeight / 2));
    inkG.clearRect(0, 0, inkCv.width, inkCv.height);
    smearCv.width = inkCv.width; smearCv.height = inkCv.height; smHas = false; smearCv.style.opacity = kind === 'full' ? 1 : 0;
    if (splat && kind === 'full' && !intro.ink) splat.poll();
    const wu = water.material.uniforms;
    if (kind === 'reduce') {
      intro.drive = false; cam.snap = true;
      inkCv.style.opacity = 1; dimEl.style.opacity = 0;
      sound.breath(1.2);
    } else {
      intro.drive = true;
      buildIntro(kind);
      for (let i = 0; i < N; i++) P[i].copy(iKeys[0].p).y -= i * SEG;
      D.vel.set(0, 0, 0); D.speed = 0; D.slow = 0;
      if (kind === 'full') {
        wu.uDropA.value.set(iB.x, iB.z, intro.t0 + 0.35, 1.0); wu.uDropB.value.set(iB.x, iB.z, intro.t0 + 0.8, 1.6);
        dropMesh.visible = !intro.ink;   // (sho-proto) on the ink way the brush's ink is the drop
        glowMesh.position.copy(iC).addScaledVector(iF, isTall() ? 9 : 8).setY(isTall() ? 3.2 : 2.4);
        glowMesh.scale.set(isTall() ? 30 : 40, isTall() ? 24 : 19, 1);
        glowMesh.lookAt(iCam);
        // where the drop lands on screen: the dim's clear spot sits there
        _v.copy(iC).sub(iCam); const z = _v.dot(iF), sy = _v.dot(iU) / (z * Math.tan(THREE.MathUtils.degToRad(LY.fov / 2)));
        dimEl.style.setProperty('--iy', ((0.5 - sy * 0.5) * 100).toFixed(1) + '%');
        dimEl.style.opacity = intro.ink ? 0 : 1;
        dimEl.style.background = intro.ink ? '#07060a' : '';   // (5の7 追記) on the ink way the dim is the dark inside the mouth: flat black
      } else {
        wu.uDropA.value.set(iC.x, iC.z, intro.t0 + 0.05, 1.0); wu.uDropB.value.set(iC.x, iC.z, intro.t0 + 0.4, 1.2);
        cam.snap = true; dimEl.style.opacity = 0;
      }
      inkCv.style.opacity = 1;
      sound.intro(kind, intro.ink);
    }
  }
  function finishIntro(skipped) {
    if (intro.state !== 'playing') return;
    intro.state = 'done'; intro.skipped = skipped; intro.drive = false;
    INTRO_K.value = 0; INTRO_F.value = 0; INTRO_CUT.value = 0; dropMesh.visible = false; FLARE.value = 0; glowMesh.visible = false;
    dimEl.style.opacity = 0; inkCv.style.opacity = 0; inkG.setTransform(1, 0, 0, 1, 0, 0); inkG.clearRect(0, 0, inkCv.width, inkCv.height);
    smearCv.style.opacity = 0; smG.clearRect(0, 0, smearCv.width, smearCv.height);
    if (splat) splat.clear();
    if (skipped) {
      sound.introStop();
      const wu = water.material.uniforms; wu.uDropA.value.w = 0; wu.uDropB.value.w = 0;
      idlePoint(U.uTime.value, _w);
      for (let i = 0; i < N; i++) P[i].set(_w.x - i * SEG * 0.9, Math.max(0.2, _w.y - i * SEG * 0.25), _w.z - i * SEG * 0.2);
      D.vel.set(3, 0, 0);
      cam.fly = null; cam.snap = true; cam.lift = 0;
    }
    ptr.has = false;
    root.classList.remove('intro-on'); room.inert = false;
    setTimeout(() => { if (!state.hintGone && state.mode === 'room') hint.classList.remove('gone'); }, 400);
    try { localStorage.setItem(INTRO_SEEN, '1'); } catch (e) { /* ignore */ }
    intro.ink = false;
    if (intro.focusLamp || kbdNav) {
      intro.focusLamp = false;
      setTimeout(() => { if (state.mode === 'room' && !room.inert) lampBtns[0].focus({ preventScroll: true }); }, 50);
    }
  }
  const skipIntro = (e) => {
    if (intro.state !== 'playing' || (e.type === 'keydown' && e.repeat)) return;
    if (e.type === 'pointerdown') e.stopPropagation();
    finishIntro(true);
  };
  addEventListener('pointerdown', skipIntro, true);
  addEventListener('keydown', skipIntro, true);

  // ink thrown on the lens. Fragment shaders on their own small WebGL canvas above the scene work out, per pixel, how
  // thick the ink lies: a blot with a noise-warped edge and a wet bead along it, thrown fingers, spatter dots at five
  // sizes, runs sliding down the glass. Thickness becomes darkness (thin ink stays translucent), the warm backlight
  // glints on the wet edges, and the fade eats the thin ink first along paper-fibre noise instead of fading evenly.
  const splatCv = document.createElement('canvas'); splatCv.className = 'intro-ink'; splatCv.setAttribute('aria-hidden', 'true');
  splatCv.width = splatCv.height = 2;
  inkCv.after(splatCv);
  const splat = (() => {
    const gl = splatCv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const NOISE = `
      float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y);
      }`;
    const HEAD = `#version 300 es
      precision highp float;
      uniform vec2 uRes; uniform float uR; uniform vec2 uC;`;
    const VERT = `#version 300 es
      void main() { gl_Position = vec4(float((gl_VertexID << 1) & 2) * 2.0 - 1.0, float(gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
    const program = (frag) => {
      const pr = gl.createProgram();
      [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); });
      gl.linkProgram(pr);
      return pr;   // (sho-proto) the link status is read later: asking now would block until the driver has finished
    };
    const pcs = gl.getExtension('KHR_parallel_shader_compile');
    // pass 1, once per size: everything that does not move (where the edge of the blot lies, how the ink pools, the thrown
    // fingers and spatter, the paper fibres it will dry along) is worked out per pixel and kept in two textures
    const bakePr = program(`${HEAD}
      layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      ${NOISE}
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; } return s; }
      void main() {
        float mm = sqrt(uRes.x * uRes.y), asp = uRes.x / uRes.y;
        vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / mm;
        vec2 q = (p - uC) * vec2(pow(asp, -0.3), pow(asp, 0.3));   // the blot lies along the long side of the frame

        // main blot: radius by angle (broad lobes down to small teeth), then the edge itself warped at two finer scales
        vec2 wq = q + 0.06 * (vec2(fbm(q * 2.6 + 3.1), fbm(q * 2.6 + 11.7)) - 0.48) + 0.016 * (vec2(fbm(q * 9.0 + 5.0), fbm(q * 9.0 + 23.0)) - 0.48);
        float r = length(wq), th = atan(wq.y, wq.x);
        vec2 dir = vec2(cos(th), sin(th));
        float R = uR * (0.68 + 0.3 * vn(dir * 1.3 + 4.2) + 0.26 * vn(dir * 3.4 + 9.7) + 0.13 * vn(dir * 8.0 + 2.3) + 0.34 * pow(vn(dir * 5.5 + 31.0), 3.0));
        float d = R - r + 0.034 * (fbm(q * 16.0 + 1.7) - 0.48) + 0.012 * (fbm(q * 55.0) - 0.48);

        // thrown fingers: thin broken rays from the edge, each ending in a bead
        float hs = 0.0;
        const float NR = 30.0;
        float ci = floor(th / 6.28318 * NR + 0.5);
        for (int k = -1; k <= 1; k++) {
          float id = mod(ci + float(k), NR);
          vec2 ha = h2(vec2(id, 7.0)), hb = h2(vec2(id, 19.0));
          float dth = th - (id + (ha.x - 0.5) * 0.8) / NR * 6.28318; dth = atan(sin(dth), cos(dth));
          float len = uR * (0.06 + 0.75 * ha.y * ha.y * ha.y * ha.y), r0 = R * 0.88;
          float u = (r - r0) / max(len, 1e-3), w0 = 0.002 + 0.008 * hb.x * hb.x, lat = r * dth + (hb.y - 0.5) * 0.3 * u * u * len;
          float near = step(abs(dth), 0.5);
          float w = w0 * (1.0 - 0.8 * u) * (0.4 + 1.2 * vn(vec2(u * 6.0, id * 3.1)));
          float seg = smoothstep(w, w * 0.35, abs(lat)) * step(0.0, u) * step(u, 1.0) * step(0.46, vn(vec2(u * 15.0 + id, id * 1.7)) + 0.5 * (1.0 - u));
          float bead = smoothstep(1.0, 0.55, length(vec2(r - r0 - len, lat)) / (w0 * (1.2 + hb.y)));
          hs = max(hs, near * max(seg * (0.45 + 0.5 * (1.0 - u)), bead * 0.95 * step(0.02, len)));
        }

        // spatter: dots of five sizes, denser near the blot, stretched along their flight further out
        for (int s = 0; s < 5; s++) {
          float S = 6.5 * pow(2.1, float(s)), off = float(s) * 13.7;
          vec2 g = q * S + off, b = floor(g - 0.5);
          float ew = 1.3 * S / mm + 0.012;
          for (int j = 0; j < 4; j++) {
            vec2 cell = b + vec2(float(j & 1), float(j >> 1));
            vec2 ha = h2(cell + off * 5.0), hb = h2(cell * 1.7 + 31.0 + off);
            vec2 cp = cell + 0.5 + (ha - 0.5) * 0.9, cq = (cp - off) / S;
            float rc = length(cq), far = max(rc - uR * 0.7, 0.0) / uR;
            float prob = (0.34 + 0.1 * float(s)) * exp(-far * (2.2 + 0.5 * float(s))) * step(uR * 0.55, rc);
            vec2 e = cq / max(rc, 1e-4), dv = g - cp;
            float el = 1.0 + 1.0 * hb.y * smoothstep(0.0, 0.5, far);
            float rad = (0.035 + 0.2 * pow(hb.x, 3.0)) * (0.55 + 0.9 * vn(g * 2.3 + cell * 3.7));
            float dd = length(vec2(dot(dv, e) / el, dot(dv, vec2(-e.y, e.x)))) - rad;
            hs = max(hs, step(h1(cell + 91.0 + off), prob) * smoothstep(ew, -ew, dd) * (0.5 + 2.2 * rad));
          }
        }

        // paper fibres the ink dries along, and the slow swell of the wet surface that catches the backlight
        float fib = 0.42 * fbm(vec2(p.x * 7.0, p.y * 2.2) + 4.0) + 0.33 * fbm(p * 26.0 + 2.0) + 0.25 * fbm(vec2(p.x * 150.0, p.y * 40.0));
        vec2 sq = q * 6.0 + 50.0;
        float s0 = vn(sq) + 0.5 * vn(sq * 2.1), sx = vn(sq + vec2(0.05, 0.0)) + 0.5 * vn(sq * 2.1 + vec2(0.105, 0.0)), sy = vn(sq + vec2(0.0, 0.05)) + 0.5 * vn(sq * 2.1 + vec2(0.0, 0.105));
        float wet = pow(max(dot(normalize(vec3(-vec2(sx - s0, sy - s0) * 9.0, 1.0)), normalize(vec3(0.12, 0.62, 0.78))), 0.0), 40.0);

        float dv16 = clamp(d + 0.1, 0.0, 1.0) * 65535.0;   // the edge distance keeps 16 bits, so the rim stays crisp
        o0 = vec4(floor(dv16 / 256.0) / 255.0, mod(dv16, 256.0) / 255.0, R / 0.8, fbm(q * 5.0 + 8.0));
        o1 = vec4(fbm(q * 6.0 + 3.0), hs / 1.5, fib, wet);
      }`);
    // pass 2, every frame of the hit: read the two textures back and let time act on them (the blot spreading, spatter
    // arriving, runs sliding down, the bleed, the drying)
    const drawPr = program(`${HEAD}
      uniform float uA; uniform float uWarm; uniform sampler2D uT0; uniform sampler2D uT1;
      out vec4 o;
      ${NOISE}
      void main() {
        float mm = sqrt(uRes.x * uRes.y), asp = uRes.x / uRes.y;
        vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / mm;
        vec2 q = (p - uC) * vec2(pow(asp, -0.3), pow(asp, 0.3));
        vec4 t0 = texelFetch(uT0, ivec2(gl_FragCoord.xy), 0), t1 = texelFetch(uT1, ivec2(gl_FragCoord.xy), 0);
        float grow = 1.0 - exp(-uA / 0.028);
        float d = (t0.r * 65280.0 + t0.g * 255.0) / 65535.0 - 0.1 - t0.b * 0.8 * 0.58 * (1.0 - grow), pool = t0.a;
        float bleed = 0.02 * smoothstep(0.04, 0.5, uA);
        float body = smoothstep(-bleed, 0.008 + bleed * 1.5, d);
        // thickness: a dark bead where the wet edge stands up, a thinner band just inside it, deep pools toward the middle,
        // and here and there a pale wash that has crept out past the edge
        float h = body * (0.17 + 0.5 * exp(-max(d, 0.0) / 0.011) + 2.0 * smoothstep(0.03, 0.2, d + 0.3 * (pool - 0.5)));
        h = max(h, 0.15 * grow * smoothstep(-0.006 - 0.055 * smoothstep(0.4, 0.75, t1.r), 0.0, d));
        // fingers and spatter arrive outward from the impact within a few frames
        h = max(h, t1.g * 1.5 * smoothstep(0.03, 0.0, length(q) - uR * 0.35 - uA * 11.0));

        // runs: ink gathering at the lower edge slides down the glass, a bead leading each thin trail
        for (int i = 0; i < 7; i++) {
          vec2 ha = h2(vec2(float(i) * 3.7 + 1.0, 5.0)), hb = h2(vec2(float(i) * 1.3 + 9.0, 2.0));
          float x0 = (ha.x - 0.5) * 1.5 * uR, top = -sqrt(max(0.0, uR * uR * 0.62 - x0 * x0)) * 0.8;
          float L = (0.05 + 0.3 * ha.y) * (1.0 - exp(-max(uA - 0.03 - 0.12 * hb.x, 0.0) / 0.2));
          float x = q.x - x0 - 0.005 * sin(q.y * 34.0 + ha.y * 20.0) - 0.003 * sin(q.y * 90.0 + hb.x * 9.0), w = 0.004 + 0.007 * hb.y;
          float run = smoothstep(w, w * 0.4, abs(x)) * step(top - L, q.y) * step(q.y, top) * (0.3 + 0.25 * vn(vec2(q.y * 30.0, float(i))));
          float bead = smoothstep(1.0, 0.6, length(vec2(x, (q.y - top + L) * 0.62)) / (w * 1.9)) * step(0.004, L);
          h = max(h, max(run, bead));
        }

        // drying into the paper: thin ink goes first, eaten along long fibres and a fine grain
        float k = smoothstep(0.27, 0.64, uA);
        float he = h * (1.0 - k * k) - k * (0.08 + 1.7 * t1.b);
        float al = 1.0 - exp(-4.4 * max(he, 0.0));

        // wet sheen: the backlight glints along the upper edges of the wet ink and lies faintly on the pools
        vec2 gr = vec2(dFdx(al), dFdy(al)) * mm * 0.0035;
        float spec = pow(max(dot(normalize(vec3(-gr, 1.0)), normalize(vec3(0.12, 0.62, 0.78))), 0.0), 36.0);
        vec3 col = vec3(0.017, 0.014, 0.015) * al;
        col += vec3(1.0, 0.72, 0.42) * uWarm * (0.5 * spec * smoothstep(0.15, 0.8, al) + 0.1 * t1.a * smoothstep(0.6, 0.98, al) * (1.0 - k));
        o = vec4(col, al);
      }`);
    const loc = (pr, names) => { const u = {}; names.forEach((n) => { u[n] = gl.getUniformLocation(pr, n); }); return u; };
    let ub = null, u = null;
    // (sho-proto) the programs link in the background while the brush writes; nothing touches them until they are done
    const linked = () => {
      if (ub) return true;
      if (S.lost) return false;
      if (pcs && !(gl.getProgramParameter(bakePr, pcs.COMPLETION_STATUS_KHR) && gl.getProgramParameter(drawPr, pcs.COMPLETION_STATUS_KHR))) return false;
      if (!gl.getProgramParameter(bakePr, gl.LINK_STATUS) || !gl.getProgramParameter(drawPr, gl.LINK_STATUS)) { S.lost = true; return false; }
      ub = loc(bakePr, ['uRes', 'uR', 'uC']); u = loc(drawPr, ['uRes', 'uR', 'uC', 'uA', 'uWarm', 'uT0', 'uT1']);
      return true;
    };
    gl.bindVertexArray(gl.createVertexArray());
    gl.clearColor(0, 0, 0, 0);
    const fbo = gl.createFramebuffer();
    const tex = [0, 1].map((i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    });
    const common = (uu, w, h) => { gl.viewport(0, 0, w, h); gl.uniform2f(uu.uRes, w, h); gl.uniform1f(uu.uR, 0.4); gl.uniform2f(uu.uC, w > h ? -0.03 : 0.02, w > h ? 0.03 : 0.05); };
    let bw = 0, bh = 0;
    const S = {
      gl, on: false, lost: false,
      get ok() { return !!ub && !S.lost && bw > 0; },
      // size the canvas near screen resolution (capped so a phone never fills more than it can afford) and bake for that size
      fit() {
        if (S.lost || !linked()) return;
        const sc = Math.min(capDpr(), Math.sqrt((small ? 6e5 : 1.1e6) / (innerWidth * innerHeight)));
        const w = Math.max(2, Math.round(innerWidth * sc)), h = Math.max(2, Math.round(innerHeight * sc));
        if (w === bw && h === bh) return;
        bw = splatCv.width = w; bh = splatCv.height = h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        tex.forEach((t, i) => {
          gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
        });
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        gl.useProgram(bakePr); common(ub, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.useProgram(drawPr); gl.uniform1i(u.uT0, 0); gl.uniform1i(u.uT1, 1);
        // warm the draw pass too (sho-proto: no read-back; the GPU works through it while the page goes on)
        S.draw(0.2, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      },
      draw(a, warm) {
        if (S.lost || !bw || !u) return;
        common(u, bw, bh);
        gl.uniform1f(u.uA, a); gl.uniform1f(u.uWarm, warm);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      clear() { S.on = false; splatCv.style.opacity = 0; if (!S.lost) gl.clear(gl.COLOR_BUFFER_BIT); },
    };
    splatCv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S.lost = true; });
    // at load, behind the opening: bake once the programs have linked (polled, never waited on)
    // (sho-proto) not at load: on this GPU the first bake costs about a second of frozen screen. The ink way into the room
    // (the only one the opening uses) has no lens splat; any other intro bakes when it starts (startIntro calls fit)
    S.poll = () => { if (S.lost) return; S.fit(); if (!bw) setTimeout(S.poll, 60); };
    return S;
  })();
  function drawSplat(a) {
    if (!splat || !splat.ok) return;
    if (a > 0.66) { if (splat.on) splat.clear(); return; }
    if (!splat.on) { splat.on = true; splatCv.style.opacity = 1; }
    splat.draw(a, FLARE.value);
  }
  // motion smear: the near body is dragged across a second canvas each frame and fades fast (a cheap ink motion blur)
  const smearCv = document.createElement('canvas'); smearCv.className = 'intro-ink'; smearCv.setAttribute('aria-hidden', 'true');
  inkCv.before(smearCv);
  const smG = smearCv.getContext('2d');
  const smPrev = new Float32Array(N * 3);
  let smHas = false;
  function drawSmear(dt) {
    const w = smearCv.width, h = smearCv.height, T = intro.T;
    smG.globalCompositeOperation = 'destination-out';
    smG.fillStyle = `rgba(0,0,0,${(1 - Math.exp(-dt * 14)).toFixed(3)})`; smG.fillRect(0, 0, w, h);
    smG.globalCompositeOperation = 'source-over';
    const on = smooth(1.35, 1.55, T) * (1 - smooth(2.4, 2.7, T));
    const ph = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    for (let i = 4; i < N; i += 2) {
      _v.copy(Pd[i]);
      const dist = _v.distanceTo(camera.position);
      _v.project(camera);
      const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h, ok = _v.z < 1 && dist > 0.25;
      const k = i * 3;
      if (smHas && ok && smPrev[k + 2] > 0 && on > 0) {
        const px = smPrev[k], py = smPrev[k + 1], dx = x - px, dy = y - py, len = Math.hypot(dx, dy);
        const rad = (body.r[i] / dist) * ph, near = 1 - smooth(2.5, 6, dist);
        if (len > rad * 0.4 && len < w * 0.9 && near > 0) {
          const nx = -dy / len, ny = dx / len, al = 0.32 * on * near;
          for (let q = -2; q <= 2; q++) {   // a few bristles across the stroke, thinner at the trailing end
            const o = q * rad * 0.38, wr = rad * (0.32 - 0.04 * Math.abs(q));
            smG.fillStyle = `rgba(7,6,8,${(al * (1 - 0.18 * Math.abs(q))).toFixed(3)})`;
            smG.beginPath();
            smG.moveTo(px + nx * o, py + ny * o);
            smG.lineTo(x + nx * (o + wr), y + ny * (o + wr));
            smG.lineTo(x + nx * (o - wr), y + ny * (o - wr));
            smG.closePath(); smG.fill();
          }
        }
      }
      smPrev[k] = x; smPrev[k + 1] = y; smPrev[k + 2] = ok ? 1 : 0;
    }
    smHas = true;
  }
  function drawBloom(T) {
    // reduced motion: a sumi bloom opens from the centre, then lifts away
    const g = inkG, w = inkCv.width, h = inkCv.height, m = Math.hypot(w, h) * 0.6;
    g.fillStyle = '#07060a'; g.fillRect(0, 0, w, h);
    const e = 1 - Math.pow(1 - Math.min(1, T / 0.65), 3), R = Math.max(1, m * e);
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, R);
    gr.addColorStop(0, 'rgba(46,36,26,0.95)'); gr.addColorStop(0.7, 'rgba(30,24,18,0.9)');
    gr.addColorStop(0.9, 'rgba(201,164,92,0.22)'); gr.addColorStop(1, 'rgba(7,6,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    inkCv.style.opacity = (1 - smooth(0.55, 1.0, T)).toFixed(3);
  }

  // per frame, before the camera and the dragon
  const SPLAT_T = 1.95;   // the ink hits the lens as the body covers it
  const _ih = new THREE.Vector3();
  function updateIntro(dt, t) {
    if (intro.state !== 'playing') return;
    const T = (intro.T = t - intro.t0), K = intro.kind, f = intro.flags;
    if (T >= introLen()) { finishIntro(false); return; }
    if (K === 'reduce') { drawBloom(T); return; }
    if (K === 'full') {
      if (T < 0.35 && !intro.ink) { dropMesh.position.set(iC.x, 3.5 - 28.6 * T * T, iC.z); dropMesh.scale.set(1, 1 + 4 * T, 1); }
      else dropMesh.visible = false;
      if (!intro.ink) dimEl.style.opacity = (1 - smooth(0.8, 1.4, T)).toFixed(3);
      // (sho-proto, reviewer 2026-12-10 #6) the key light and the backlight hand over to the room over ~1 s, not at a step
      // (5の7 追記) on the ink way: the face lit from the lens all the way in; the near body is cut only once the view is
      // black (3.0) and until the room has come up out of the dark; the screen goes black inside the mouth (2.5..3.0) and
      // the room comes up linearly over 0.9 s (no 0.3 s window changes the brightness by more than ~40%)
      const ink = intro.ink, D = ink ? 1.0 : 0;
      INTRO_K.value = smooth(1.0 + D, 1.3 + D, T) * (1 - smooth(2.4 + D, 3.4 + D, T));
      INTRO_F.value = ink ? smooth(0.9, 1.2, T) * (1 - smooth(2.9, 3.1, T)) : 0;
      INTRO_CUT.value = ink ? (window.__introCut ?? 9) * smooth(2.95, 3.05, T) * (1 - smooth(3.6, 3.9, T)) : 0;
      // (2026-12-10h, kenshou 22) the room comes up out of the dark over 1.5 s on a geometric curve: the screen goes from
      // ~0.027 to ~0.088 mean, so equal ratios per step keep every 0.3 s window under ~30% (a linear fade jumped 55% first)
      if (ink) { const u = Math.min(1, Math.max(0, (T - 3.4) / 1.5)); dimEl.style.opacity = (smooth(2.8, 3.05, T) * (1 - (Math.pow(3.3, u) - 1) / 2.3)).toFixed(3); }
      // (reviewer 2026-12-10 #3, root cause: this line, not INTRO_K, made the 0.4 s drop to dark) the backlight dies away
      // over ~2 s, so no 0.3 s holds more than ~30% of the fall
      // (sho-proto, reviewer 2026-12-10 r5 C1) on the ink way the backlight comes up 0.45 s sooner, while the ink is still
      // being drawn into the water, so its black threads read as silhouettes on lit water instead of black on black
      const fl0 = intro.ink ? 0.45 : 0;
      // (2026-12-10h, reviewer 13) on the ink way the backlight stays a low ember (0.3) while the head comes on, so the
      // swallow plays against the night, not a bright sunset; it comes up over 1.1 s (on a tall screen the lanterns it
      // lights fill much of the view, and a 0.4 s rise read as a sudden brightening there)
      FLARE.value = (intro.ink ? 0.3 : 1) * smooth(1.1 - fl0 + D, (intro.ink ? 2.2 : 1.5) - fl0 + D, T) * (1 - smooth(2.0 + D, 4.1 + D, T));   // one soft swell, no flicker
      glowMesh.visible = FLARE.value > 0.001;
      if (T >= SPLAT_T && !intro.ink) drawSplat(T - SPLAT_T);
    }
    if (K === 'full' && !reduce && !intro.ink && T > 1.3 && T < 1.8) {   // (5の5) on the ink way no smoke over the face
      // (2026-12-09 #4) ink smoke shrouds the head as it comes at the lens: a silhouette, not a low-poly face
      introHead(T, _ih);
      const n = Math.floor(dt * 160 + R0());
      for (let k = 0; k < n; k++) {
        rndUnit(_v);
        spawnInk(_ih.x + _v.x * 0.45, _ih.y + _v.y * 0.35, _ih.z + _v.z * 0.45, _v.x * 0.6, _v.y * 0.4 + 0.15, _v.z * 0.6, 0.35 + R0() * 0.4, 0.9 + R0() * 0.7);
      }
    }
    const tBurst = K === 'full' ? 0.8 : 0.35;
    // (5の7) not after the sho opening: it rose behind the paper and was left standing as a smoke column after the break
    if (T >= tBurst && !f.splash && !intro.ink) {
      f.splash = true;
      for (let k = 0; k < 90; k++) {
        const a = R0() * Math.PI * 2, r = R0() * 0.35, up = 2.5 + R0() * 4.5;
        spawnInk(iB.x + Math.cos(a) * r, 0.1, iB.z + Math.sin(a) * r, Math.cos(a) * (0.6 + R0() * 2.2), up, Math.sin(a) * (0.6 + R0() * 2.2), 0.14 + R0() * 0.26, 0.9 + R0() * 0.9);
      }
    }
    const tKick = K === 'full' ? (intro.ink ? 4.0 : 3.0) : 0.9;
    if (T >= tKick && !f.kick) {
      f.kick = true;
      lamps.forEach((L, i) => { L.sw.vz += (i % 2 ? 1 : -1) * (0.5 + R0() * 0.5); L.sw.vx += (R0() - 0.5) * 0.7; });
    }
  }
  // the opening camera: fixed low over the water, shaking on the burst and the pass, then pulled back to the room pose
  function introCamera(t) {
    const T = intro.T;
    orbitPose(desiredPos, desiredTgt, t);
    if (intro.kind === 'full') {
      const D = intro.ink ? 1.0 : 0;   // (5の7 追記) the ink way's room comes ~1 s later (after the swallow)
      const s = smooth(2.45 + D, 4.3 + D, T), e = 1 - (1 - s) * (1 - s) * (1 - s);   // pull back early so the coil reads
      cam.pos.lerpVectors(iCam, desiredPos, e); cam.tgt.lerpVectors(iTgt, desiredTgt, e);
      if (!reduce) {
        const amp = intro.ink
          ? 0.07 * Math.exp(-Math.pow((T - 1.0) / 0.06, 2)) + 0.03 * smooth(1.6, 2.9, T) * (1 - smooth(2.9, 3.1, T))   // (5の7 追記) a jolt as it breaks the paper, then a rising rumble as it comes
          : 0.05 * Math.sin(Math.PI * smooth(0.8, 1.1, T)) + 0.07 * Math.sin(Math.PI * smooth(1.6, 2.4, T)) + 0.05 * Math.exp(-Math.pow((T - 1.96) / 0.07, 2));
        cam.pos.addScaledVector(iR, Math.sin(T * 53) * amp).addScaledVector(iU, Math.sin(T * 41 + 1) * amp * 0.8);
        cam.tgt.addScaledVector(iR, Math.sin(T * 37 + 2) * amp * 1.5);
      }
    } else { cam.pos.copy(desiredPos); cam.tgt.copy(desiredTgt); }
    camera.position.copy(cam.pos); camera.lookAt(cam.tgt); camera.updateMatrixWorld();
  }

  await __Y('input');
  // ---------------------------------------------------------------- input
  const ptr = { ndc: new THREE.Vector2(), has: false, px: 0, py: 0 };
  const touches = new Map();
  let drag = null;
  const AZ = 0.6, ELMIN = 0.02, ELMAX = 0.42;
  function orbitBy(dx, dy) {
    cam.az = Math.max(-AZ, Math.min(AZ, cam.az - dx * 0.0055));
    cam.el = Math.max(ELMIN, Math.min(ELMAX, cam.el + dy * 0.004));
    if (!state.hintGone && Math.abs(dx) + Math.abs(dy) > 2) state.orbited = true;
  }
  function setPointer(x, y) {
    ptr.px = x; ptr.py = y;
    ptr.ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ptr.has = true; state.lastInput = performance.now();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!state.entered || state.mode !== 'room') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size >= 2) {
      const ps = [...touches.values()];
      drag = { mode: 'orbit2', mx: (ps[0].x + ps[1].x) / 2, my: (ps[0].y + ps[1].y) / 2 };
      return;
    }
    const isTouch = e.pointerType !== 'mouse';
    const onWater = e.clientY > innerHeight * 0.72;
    if (isTouch && !onWater) { drag = { id: e.pointerId, mode: 'steer' }; setPointer(e.clientX, e.clientY); }
    else drag = { id: e.pointerId, mode: 'pending', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: isTouch };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!state.entered || state.mode !== 'room') return;
    if (drag && drag.mode === 'orbit2') {
      if (touches.size >= 2) {
        const ps = [...touches.values()];
        const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2;
        orbitBy(mx - drag.mx, my - drag.my); drag.mx = mx; drag.my = my;
      }
      return;
    }
    if (drag && drag.id === e.pointerId) {
      if (drag.mode === 'steer') { setPointer(e.clientX, e.clientY); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.mode === 'pending' && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.mode = 'orbit';
      if (drag.mode === 'orbit') orbitBy(dx, dy);
      drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (e.pointerType === 'mouse') setPointer(e.clientX, e.clientY);
  });
  const endPtr = (e) => {
    touches.delete(e.pointerId);
    if (!drag) return;
    if (drag.mode === 'orbit2') { if (touches.size < 2) drag = null; return; }
    if (drag.id !== e.pointerId) return;
    if (drag.mode === 'pending' && e.type === 'pointerup') {
      setPointer(e.clientX, e.clientY);   // a click / tap sends the dragon there in a dash
      D.dash = 0.5;
    }
    drag = null;
  };
  addEventListener('pointerup', endPtr);
  addEventListener('pointercancel', endPtr);
  document.addEventListener('mouseleave', () => { ptr.has = false; });
  addEventListener('keydown', (e) => {
    if (!state.entered) return;
    if (e.key === 'Escape' && state.mode === 'section') { backToRoom(); return; }
    if (state.mode !== 'room') return;
    const t = e.target;
    if (t !== document.body && t !== canvas && !(t.classList && t.classList.contains('lamp'))) return;
    const m = { ArrowLeft: [-28, 0], ArrowRight: [28, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!m) return;
    e.preventDefault(); orbitBy(m[0], m[1]);
  });

  // pointer -> 3D target. Depth snaps toward lanterns that are near the pointer on screen.
  const ray = new THREE.Raycaster(), fwd = new THREE.Vector3(), tgtOut = new THREE.Vector3();
  // screen-space lock: a pointer near a lantern pulls the dragon straight to it
  const LOCK_PX = coarse ? 44 : 60;
  function lampPx(L) {
    _w.copy(L.world).project(camera);
    return Math.hypot((_w.x * 0.5 + 0.5) * innerWidth - ptr.px, (-_w.y * 0.5 + 0.5) * innerHeight - ptr.py);
  }
  // 2026-12-10 owner: while a lantern is being chosen the dragon circles it and waits (it used to poke its head in).
  // Owner (same day): "not just circling: wait like it means it". It coils round the lantern like a guardian: the head
  // sweeps low behind it and rears up on the camera side, where it slows almost to a stop and holds there facing out,
  // so the long body is left wrapped round the lantern in a tilted coil. Stays inside TOUCH_R so it still lights it
  let orbLamp = -1, orbU = 0, orbT = 0;
  function orbitLamp(i, out) {
    const c = lamps[i].world, now = performance.now() / 1000;
    const camA = Math.atan2(camera.position.z - c.z, camera.position.x - c.x);
    if (orbLamp !== i) { orbLamp = i; orbU = Math.atan2(P[0].z - c.z, P[0].x - c.x) - camA; orbT = now; }
    // u runs at 2.2 rad/s; a = u - 0.62 sin u turns slowest (0.38x) at u = 0, i.e. on the camera side
    const u = orbU + (now - orbT) * 2.2, a = camA + u - 0.62 * Math.sin(u), r = 1.25 * DS;
    const front = 0.5 + 0.5 * Math.cos(u);   // 1 in front of the lantern, 0 behind it
    return out.set(c.x + Math.cos(a) * r, c.y - 0.75 + 1.35 * front * front, c.z + Math.sin(a) * r);
  }
  function pointerTarget(out) {
    let best = -1, bestPx = LOCK_PX;
    lamps.forEach((L, i) => { const px = lampPx(L); if (px < bestPx) { bestPx = px; best = i; } });
    D.lock = best;
    if (best >= 0) return orbitLamp(best, out);
    orbLamp = -1;
    ray.setFromCamera(ptr.ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    camera.getWorldDirection(fwd);
    let dist = _v.subVectors(cam.tgt, o).dot(fwd) / Math.max(0.2, d.dot(fwd));
    const rad = Math.min(innerWidth, innerHeight) * 0.13;
    let wsum = 1, acc = dist;
    lamps.forEach((L) => {
      _w.copy(L.home).project(camera);
      const sx = (_w.x * 0.5 + 0.5) * innerWidth, sy = (-_w.y * 0.5 + 0.5) * innerHeight;
      const w = Math.exp(-Math.pow(Math.hypot(sx - ptr.px, sy - ptr.py) / rad, 2)) * 4;
      acc += w * _q.subVectors(L.home, o).dot(d); wsum += w;
    });
    dist = acc / wsum;
    out.copy(o).addScaledVector(d, dist);
    out.x = Math.max(-LY.bx, Math.min(LY.bx, out.x));
    out.y = Math.max(0.6, Math.min(11, out.y));
    out.z = Math.max(LY.zmin, Math.min(LY.zmax, out.z));
    return out;
  }

  function finClouds(t) {
    const g = orb.grabT >= 0 ? t - orb.grabT : -1;
    const live = g >= 0 && FIN.on && state.mode === 'room' && !reduce;
    const U2 = sky.material.uniforms;
    if (!live) {
      U2.uCloud.value = 0; U2.uPunch.value = 0; U2.uPunchHot.value = 0; U2.uFire.value = 0;
      U2.uClr.value = FIN.popped ? 4.2 : 0;
      if (FIN.puffs) for (const p of FIN.puffs) p.m.visible = false;
      return;
    }
    const pop = FIN.popped && FIN.wo ? g - FIN_BURST - FIN_WO : -1;   // (w24) the sky answers the second hit
    U2.uCloud.value = smooth(FIN_CH - 1.5, FIN_CH + 0.5, g) * (1 - smooth(FIN_BURST + 2.6, FIN_BURST + 3.4, g));
    // the fire's light on the clouds: the ball at the mouth, in flight, then the whole sky at the burst
    const ballOn = g >= FIN_LA ? FIN.ballP : orb.p;
    if (pop < 0) {
      U2.uFireDir.value.subVectors(ballOn, camera.position).normalize();
      U2.uFire.value = (g >= FIN_LA ? 1.1 : 0.35 * smooth(FIN_CH - 1, FIN_LA, g)); U2.uFireK.value = g >= FIN_LA ? 12 : 20;
      if (FIN.struck) U2.uPunchDir.value.subVectors(FIN.b1, camera.position).normalize();
    } else {
      if (!FIN.moonDir.lengthSq()) {
        // the moon hangs 24 deg up, straight ahead: behind the falling sparks as the camera comes down from the burst
        U2.uPunchDir.value.subVectors(FIN.b1, camera.position).normalize();
        camera.getWorldDirection(_v); const az = Math.atan2(_v.x, -_v.z), el = Math.asin(Math.max(-1, Math.min(1, _v.y)));   // (w46) dead centre of the view
        FIN.moonDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        // (w52) far enough that the whole body, laid in an S across the moon (~4.4 moon radii of path), fits in the frame
        { const L = N * SEG, MRa = 0.052 * 5.2; FIN.roarD = L / (4.4 * Math.tan(MRa)); }
        FIN.rA.crossVectors(FIN.moonDir, new THREE.Vector3(0, 1, 0)).normalize(); FIN.rB.crossVectors(FIN.rA, FIN.moonDir);
      }
      U2.uFire.value = 0; U2.uFireK.value = 1.2 + 8 * (1 - Math.exp(-pop * 1.5));
    }
    if (FIN.moonDir.lengthSq()) U2.uMoonDir.value.copy(FIN.moonDir);
    const yD = FIN.struck ? FIN.b0.y + (FIN.b1.y - FIN.b0.y) * 0.62 : 0;
    if (FIN.struck && FIN.pT < 0 && FIN.ballP.y >= yD) FIN.pT = g;
    const punchK = FIN.pT >= 0 ? smooth(FIN.pT, FIN.pT + 0.35, g) : 0;
    // (w16) the front: it leaves the ball with the fire (just outside its edge for the first second), then races out to the horizon
    const pw = pop - 0.14, blastK = pw >= 0 ? 1 - Math.exp(-pw * 4) : 0;   // (w37) the white ball pushes them;   // (w33) the billows go with the burst
    U2.uPunch.value = 0.08 * punchK + (pop >= 0 ? 0.75 * blastK + 2.7 * smooth(0.9, 2.5, pop) : 0);
    U2.uPunchHot.value = pop >= 0 ? 0 : 0.9 * punchK; U2.uBlast.value = pw >= 0 ? smooth(0, 0.02, pw) * Math.exp(-pw * 1.6) * (1 - smooth(0.26, 0.46, pw)) : 0;   // (w38)   // (w28) no hot front after the burst
    U2.uClr.value = pw >= 0 ? 4.2 * (1 - Math.exp(-pw * 3)) : 0;   // (w33) the burst clears the clouds U2.uClrDir.value.copy(U2.uPunchDir.value);
    // the 3D billows round the ball's path
    if (!FIN.struck) { for (const p of FIN.puffs) p.m.visible = false; return; }
    const fadeIn = smooth(FIN_LA, FIN_LA + 0.8, g), fireAmt = pop >= 0 ? 0 : 1.4;
    for (const p of FIN.puffs) {
      const push = punchK * 2.4 * Math.exp(-p.d0 / 3) + blastK * (11 + p.d0 * 0.7), dd = p.d0 + push;
      p.m.position.set(FIN.b1.x + Math.cos(p.a) * dd, yD + p.y0 + punchK * 0.9 * Math.exp(-p.d0 / 3) + blastK * 2, FIN.b1.z + Math.sin(p.a) * dd);
      const op = p.o * fadeIn * (1 - smooth(0.1, 0.78, blastK));   // (w41) gone before the moon
      p.m.visible = op > 0.004 && !(FIN.negU && FIN.negU.value > 0.5);
      if (!p.m.visible) continue;
      p.m.material.opacity = op;
      p.m.quaternion.copy(camera.quaternion); p.m.rotateZ(p.r + t * 0.03);
      p.m.scale.setScalar(p.s * (1 + 0.6 * blastK));
      const li = fireAmt / (1 + p.m.position.distanceToSquared(FIN.ballP) * 0.05);
      p.m.material.color.setRGB(0.07 + 1.0 * li, 0.066 + 0.42 * li, 0.075 + 0.13 * li);
    }
  }
  function finUpdate(dt, t) {
    const g = orb.grabT >= 0 ? t - orb.grabT : -1;
    const live = g >= 0 && FIN.on && state.mode === 'room';
    // ribbons: each lantern's flame runs up a curve that bulges skyward and swirls, into the fireball at the mouth
    // (w8) the vortex: each mote leaves its lantern (or the sky), spins faster and faster round the view axis, and is swallowed
    if (FIN.mN) {
      let any = false;
      FIN.mAx.set(0, 0, -1).transformDirection(camera.matrixWorld);
      for (let i = 0; i < FIN.mN; i++) {
        const u0 = live ? (g - FIN.mT0[i]) / FIN.mDur[i] : -1;
        if (u0 < 0 || u0 > 1.05) { FIN.mC.fill(0, i * 9, i * 9 + 9); continue; }
        any = true;
        const lamp = i < 1300, L = lamps[i & 3];
        for (let s3 = 0; s3 < 3; s3++) {
          const u = Math.min(1, Math.max(0, u0 - s3 * 0.035));
          if (lamp) _v.copy(L.world).add(_w.set(FIN.mO[i * 3], FIN.mO[i * 3 + 1], FIN.mO[i * 3 + 2])).sub(orb.p);
          else _v.set(FIN.mO[i * 3], FIN.mO[i * 3 + 1], FIN.mO[i * 3 + 2]).multiplyScalar(LY.sealSize);
          const r = Math.pow(1 - u, lamp ? 1.5 : 1.8);
          FIN.mq.setFromAxisAngle(FIN.mAx, FIN.mPh[i] * 0.15 + (lamp ? 5.5 : 7.5) * u * u);
          _v.applyQuaternion(FIN.mq).multiplyScalar(r);
          if (lamp) _v.y += Math.sin(Math.PI * u) * 1.6 * DS;
          const o = i * 9 + s3 * 3;
          FIN.mD[o] = orb.p.x + _v.x; FIN.mD[o + 1] = orb.p.y + _v.y; FIN.mD[o + 2] = orb.p.z + _v.z;
          const hot = smooth(0.4, 1.0, u), a = smooth(0, 0.12, u0) * (1 - smooth(0.9, 1.05, u0)) * (s3 ? (s3 === 1 ? 0.55 : 0.28) : 1) * (0.75 + 0.25 * Math.sin(t * 30 + i));
          FIN.mC[o] = a; FIN.mC[o + 1] = a * (0.35 + 0.55 * hot); FIN.mC[o + 2] = a * (0.12 + 0.6 * hot * hot);
        }
      }
      FIN.m.visible = any;
      FIN.m.geometry.attributes.position.needsUpdate = true; FIN.m.geometry.attributes.color.needsUpdate = true;
    }
    // (w10) sound: the charge swell, and the held breath just before the burst
    if (live && g >= FIN_CH && !FIN.sndC) { FIN.sndC = true; sound.finCharge(FIN_LA - FIN_CH); }
    if (live && g >= FIN_BURST - FIN_IMP && !FIN.sndS) { FIN.sndS = true; sound.finSuck(); }
    if (live && g >= FIN_BURST + 2.95 && !FIN.sndR) {
      FIN.sndR = true; sound.finRoar();
      // (w52) gold leaf blown out of the mouth
      if (!reduce) for (let k = 0; k < 420; k++) {
        rndUnit(_v); _tgB.subVectors(Pd[0], Pd[2]).normalize().multiplyScalar(5 + 9 * R0()).addScaledVector(_v, 2 + 5 * R0());   // (w53) out of the mouth
        inkFx.emit(Pd[0], _tgB, 2, DS * (0.04 + 0.06 * R0()), 1.4 + 1.2 * R0());
      }
    }   // (w47) the roar at the moon
    // (w8) the charge: heartbeats that come faster and harder; the ground rumbles under them
    if (live && !reduce) {
      const beats = [0, 0.55, 1.0, 1.36, 1.64, 1.86, 2.02, 2.13];
      if (FIN.beatI < beats.length && g >= FIN_CH + beats[FIN.beatI] - 0.1) {
        const p = FIN.beatI / (beats.length - 1); FIN.beatI++;
        sound.taiko(0.3 + 0.5 * p, 0); FIN.pulse = 1; FIN.shake = Math.max(FIN.shake, 0.15 + 0.35 * p);
      }
    }
    FIN.pulse *= Math.exp(-dt * 7);
    // (w8) the camera: closes in on the mouth as it charges, follows the ball up, and pulls back wide for the burst
    if (live) {
      const wC = smooth(FIN_CH - 0.3, FIN_CH + 1.2, g) * (1 - smooth(FIN_BURST + 5.0, FIN_BURST + 6.0, g));   // (w50) held on the moon through the coil and the roar
      FIN.camW = wC; FIN.camZ = 0.72 + 0.53 * smooth(FIN_LA, FIN_BURST + 0.3, g);
      const tp = g >= FIN_LA ? FIN.ballP : orb.p;
      if (!FIN.camInit) { FIN.camT.copy(tp); FIN.camInit = true; } else FIN.camT.lerp(tp, 1 - Math.exp(-dt * (g >= FIN_LA ? 3.4 : 9)));
      FIN.low = reduce ? 0 : smooth(FIN_CH - 0.3, FIN_CH + 1.2, g) * (1 - smooth(FIN_BURST + 5.0, FIN_BURST + 6.0, g));
    } else { FIN.camW = 0; FIN.camInit = false; FIN.low = 0; }
    // (w9) the moment of the burst plays in slow motion (the whole world's clock slows, then snaps back)
    FIN.ts = live && !reduce ? 1 - 0.8 * smooth(FIN_BURST - 0.25, FIN_BURST - 0.02, g) * (1 - smooth(FIN_BURST + 0.3, FIN_BURST + 0.85, g)) : 1;
    // (w9) lens: a slow telephoto push through the charge, a wide kick at the burst
    FIN.kickF *= Math.exp(-dt * 2.2);
    {
      const fk = live && !reduce ? (1 - 0.13 * smooth(FIN_CH, FIN_LA, g) * (1 - smooth(FIN_LA, FIN_LA + 0.7, g))) * (1 - 0.09 * smooth(FIN_BURST - FIN_IMP, FIN_BURST, g) * (1 - smooth(FIN_BURST, FIN_BURST + 0.05, g))) * (1 + 0.15 * FIN.kickF) : 1, fv = LY.fov * fk;
      if (Math.abs(camera.fov - fv) > 1e-4) {
        camera.fov = fv; camera.updateProjectionMatrix();
        U.uPx.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      }
    }
    if (FIN.fgN) {
      const on = live ? smooth(FIN_CH - 0.8, FIN_CH + 0.4, g) * (1 - smooth(FIN_BURST - 0.1, FIN_BURST + 0.4, g)) : 0;
      FIN.fg.visible = on > 0.01;
      if (FIN.fg.visible) {
        const fall = smooth(FIN_BURST, FIN_BURST + 0.8, g), th = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        for (let i = 0; i < FIN.fgN; i++) {
          const o = i * 4, z = FIN.fgO[o + 2];
          // before the burst they rise and swirl in toward the ball; after it they fall like ash
          FIN.fgO[o + 1] += dt * ((0.25 - 0.75 * fall) / z * 1.6 + 0.0);
          FIN.fgO[o] += dt * Math.sin(t * 0.7 + FIN.fgO[o + 3]) * 0.08;
          if (FIN.fgO[o + 1] > 1.1) FIN.fgO[o + 1] -= 2.2; if (FIN.fgO[o + 1] < -1.1) FIN.fgO[o + 1] += 2.2;
          _v.set(FIN.fgO[o] * z * th * camera.aspect, FIN.fgO[o + 1] * z * th, -z).applyMatrix4(camera.matrixWorld);
          FIN.fgP[i * 3] = _v.x; FIN.fgP[i * 3 + 1] = _v.y; FIN.fgP[i * 3 + 2] = _v.z;
          const a = on * (0.22 + 0.5 * FIN.glow) * (0.6 + 0.4 * Math.sin(t * 9 + FIN.fgO[o + 3] * 3)) * (1.6 / z);
          FIN.fgC[i * 3] = a; FIN.fgC[i * 3 + 1] = a * 0.5; FIN.fgC[i * 3 + 2] = a * 0.18;
        }
        FIN.fg.geometry.attributes.position.needsUpdate = true; FIN.fg.geometry.attributes.color.needsUpdate = true;
      }
    }
    // the launch: the ball leaves the mouth and climbs, slowing like a shell, with a flame tail; then it bursts
    const a = g - FIN_LA;
    if (live && a >= 0) {
      if (!FIN.struck) {
        // (w8) it bursts where the moon will be: the middle of the lifted frame
        FIN.struck = true; FIN.b0.copy(orb.p); FIN.b1.copy(orb.p); FIN.b1.y += LY.sealSize * 3.4;   // (w8c) a long climb into the sky before it bursts
        sound.finLaunch(); announce('龍が大きな火の玉を夜空へ打ち上げました。');
        FIN.fl = Math.max(FIN.fl, 0.3); FIN.shake = Math.max(FIN.shake, 0.7);
      }
      const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 2.2), span = FIN_BURST - FIN_LA;
      FIN.ballP.lerpVectors(FIN.b0, FIN.b1, ease(a / (span - FIN_HANG)));
      if (a > span - FIN_HANG) { const tr = smooth(span - FIN_IMP, span, a) * 0.05 * LY.sealSize; FIN.ballP.x += Math.sin(t * 71) * tr; FIN.ballP.y += Math.sin(t * 83 + 1) * tr; }
      const tailK = 1 - smooth(span, span + 0.5, a);
      FIN.col.mesh.visible = tailK > 0.01;
      if (FIN.col.mesh.visible) {
        _v.lerpVectors(FIN.b0, FIN.b1, ease((a - 0.35) / (span - FIN_HANG)));
        for (let i = 0; i < 24; i++) FIN.colPts[i].lerpVectors(_v, FIN.ballP, i / 23);
        for (let i = 0; i < 24; i++) FIN.col.r[i] = FIN.colR[23 - i] * 0.45 * (i / 23) * (1 + 0.15 * Math.sin(t * 40 + i));
        FIN.col.update(FIN.colPts, _q.set(1, 0, 0));
        FIN.col.mesh.material.uniforms.uA.value = 1.5 * tailK;
      }
      // (w22) the climb: the ball leaves a thick trail of ink smoke that spreads and hangs behind it
      if (!reduce && a < span - FIN_IMP) {
        FIN.inkAcc = (FIN.inkAcc || 0) + dt * 110; const S = LY.sealSize;
        while (FIN.inkAcc >= 1) {
          FIN.inkAcc -= 1; rndUnit(_v);
          spawnInk(FIN.ballP.x + _v.x * 0.25 * S, FIN.ballP.y - 0.2 * S + _v.y * 0.2 * S, FIN.ballP.z + _v.z * 0.25 * S,
            _v.x * 0.5, -0.6 + _v.y * 0.3, _v.z * 0.5, S * (0.22 + 0.3 * R0()), 1.3 + 0.9 * R0());
        }
      }
      if (a >= span && !FIN.popped) {
        // (w24) the first hit: the husk's cracks race open in the slow motion; the blast itself waits for the second hit
        FIN.popped = true; const rgap = (() => { let sr = 0; const W = FIN_WO + 0.14, N = 120; for (let q = 0; q < N; q++) { const gq = FIN_BURST + (q + 0.5) * W / N; sr += W / N / (1 - 0.8 * smooth(FIN_BURST - 0.25, FIN_BURST - 0.02, gq) * (1 - smooth(FIN_BURST + 0.3, FIN_BURST + 0.85, gq))); } return sr; })(); sound.finBurst(0, reduce ? 0.15 : rgap); FIN.shake = 1.1; FIN.kickF = 1; FIN.fl = reduce ? 0.75 : 0; FIN.glow = reduce ? 1 : 0.3; FIN.impF = -1;
        FIN.boomI = 0; FIN.wo = false;
        if (reduce) { FIN.wo = true; FIN.woT = g; FIN.xT = 0; finFire(FIN.ballP.x, FIN.ballP.y, FIN.ballP.z, 12, LY.sealSize * 1.9, 1.15); }
        announce('火の玉が破裂し、火の粉が降ります。雲が割れて月が出ます。');
      }
      if (false) {
        FIN.glit = true;
        for (let c = 0; c < 10; c++) {
          const k = (c * 97 + 13) % 2400, j = k * 3;
          if (FIN.spL[k] > 0) finSparks(FIN.spP[j], FIN.spP[j + 1], FIN.spP[j + 2], 28, 0.22, 0.32, 1.6);
        }
      }
      // (w8) four shells go off round it one after another, then a great gold willow that rains for seconds
      const KID = [[0.35, 2.3, 1.0, 0.5, 0.42], [0.6, 5.6, 1.0, 1.0, 0.85], [0.85, 0.6, 1.0, 0.75, 0.5], [1.1, 3.9, 1.0, 0.95, 0.95]];
      const BOOM = [0.95, 1.1, 1.28];   // (w25) as the white lifts
      // (w24) the second hit: white-out, the flame mass, and the husk thrown out as black ink shards in clumps
      if (FIN.popped && !FIN.wo && a >= span + FIN_WO) {
        FIN.wo = true; FIN.woT = g; FIN.shake = 1.8; FIN.glow = 0.95; FIN.xT = 0;
        { const R2 = (LY.sealSize * 6) ** 2; for (let q = 0; q < TR; q++) { if (trail.life[q] <= 0) continue; const dx = trail.pos[q * 3] - FIN.ballP.x, dy = trail.pos[q * 3 + 1] - FIN.ballP.y, dz = trail.pos[q * 3 + 2] - FIN.ballP.z; if (dx * dx + dy * dy + dz * dz < R2) trail.rate[q] = Math.max(trail.rate[q], trail.life[q] / 0.4); } }   // (w43) the drip is gone before the moon
        const S = LY.sealSize, jets = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(() => rndUnit(new THREE.Vector3()));
        if (reduce) for (let q = 0; q < 280; q++) {   // (w28) not in the full burst: the reference's chunks are on the overlay
          rndUnit(_v); if (R0() < 0.6) _v.multiplyScalar(0.45).add(jets[q % 9]).normalize();
          const sp = S * (2.5 + 10 * Math.pow(R0(), 1.8));
          spawnInk(FIN.ballP.x + _v.x * 0.4 * S, FIN.ballP.y + _v.y * 0.4 * S, FIN.ballP.z + _v.z * 0.4 * S,
            _v.x * sp, _v.y * sp, _v.z * sp, S * (0.15 + 0.45 * R0()), 1.6 + 1.4 * R0());
        }
      }
      if (FIN.wo && FIN.boomI < 1 && a >= span + FIN_WO + BOOM[FIN.boomI]) {
        const k = FIN.boomI++; FIN.shake = Math.max(FIN.shake, 0.9 - 0.2 * k); FIN.glow = Math.max(FIN.glow, 0.5);
        if (false) for (let q = 0; q < 160; q++) {   // (w28) off
          rndUnit(_v); const S = LY.sealSize, sp = S * (3 + 9 * Math.pow(R0(), 1.6));
          spawnInk(FIN.ballP.x + _v.x * S, FIN.ballP.y + _v.y * S, FIN.ballP.z + _v.z * S, _v.x * sp, _v.y * sp, _v.z * sp, S * (0.2 + 0.5 * R0()), 1.8 + 1.4 * R0());
        }
      }
      if (false) for (let c = 0; c < 4; c++) {
        const [dtb, ang, tr, tg, tb] = KID[c];
        if (a >= span + dtb && !FIN.kid[c]) {
          FIN.kid[c] = true; FIN.shake = Math.max(FIN.shake, 0.7); FIN.fl = Math.max(FIN.fl, 0.15); FIN.glow = Math.max(FIN.glow, 0.7);
          _w.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(Math.cos(ang) * LY.sealSize * 0.8);
          _v.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(Math.sin(ang) * LY.sealSize * 0.55);
          _v.add(_w).add(FIN.ballP);
          FIN.kidP[c].copy(_v); FIN.kidT[c] = t;
          finFire(_v.x, _v.y, _v.z, 6, LY.sealSize * 0.6, 1.1); finDebris(_v.x, _v.y, _v.z, 120);
          sound.finShell(Math.cos(ang) * 0.8, 0.8 + 0.2 * (c % 2));
        }
      }
      if (false) {
        FIN.kamuro = true; FIN.glow = Math.max(FIN.glow, 0.6);
        finSparks(FIN.ballP.x, FIN.ballP.y + LY.sealSize * 0.15, FIN.ballP.z, 1000, 0.6, 2.2, 0.9, 1.0, 0.82, 0.45);
        sound.finWillow();
      }
      if (a >= 0.02 && !FIN.kick) { FIN.kick = true; FIN.shake = Math.max(FIN.shake, 0.35); }
    } else FIN.col.mesh.visible = false;
    FIN.shake *= Math.exp(-dt * 3.5);
    if (FIN.rings) {   // (w54) rings of breath, one every 0.5 s (w73: was 0.32 s; with the roar shake it flashed > 3/s on phones) while the jaw is open
      const tn = U.uTime.value, R = FIN.roarD * Math.tan(0.052 * 5.2);
      if (live && !reduce && g >= FIN_BURST + 3.0 && g < FIN_BURST + 4.8 && tn - FIN.ringT > 0.5) {
        FIN.ringT = tn; const rg = FIN.rings.reduce((a, b) => (b.t0 < a.t0 ? b : a));
        rg.t0 = tn; rg.p.subVectors(Pd[0], Pd[2]).normalize().multiplyScalar(0.35 * DS).add(Pd[0]);
      }
      for (const rg of FIN.rings) {
        const k = (tn - rg.t0) / 1.1;
        if (!(g >= 0 && k >= 0 && k < 1) || reduce) { rg.grp.visible = false; continue; }
        const e = 1 - Math.pow(1 - k, 3), sc = R * (0.12 + 1.5 * e);
        rg.grp.visible = true; rg.grp.position.copy(rg.p); rg.grp.quaternion.copy(camera.quaternion); rg.grp.scale.setScalar(sc);
        const a = smooth(0, 0.08, k) * (1 - k) * (1 - k);
        rg.mI.material.opacity = 0.6 * a; rg.mG.material.opacity = 0.9 * a;
      }
    }
    if (live && !reduce) FIN.shake = Math.max(FIN.shake, 0.3 * smooth(FIN_CH, FIN_LA, g) * (1 - smooth(FIN_LA, FIN_LA + 0.3, g)));
    FIN.rsh = live && !reduce ? smooth(FIN_BURST + 2.95, FIN_BURST + 3.15, g) * (1 - smooth(FIN_BURST + 3.4, FIN_BURST + 4.9, g)) : 0;   // (w52) the roar
    // (w8) the screen layers
    FIN.fl *= Math.exp(-dt * 7); FIN.glow *= Math.exp(-dt * 0.75);
    if (FIN.fxDark) {
      const dk = live && !reduce ? (0.6 * smooth(FIN_CH - 0.2, FIN_LA - 0.2, g) + 0.3 * smooth(FIN_BURST - FIN_IMP, FIN_BURST - 0.05, g)) * (1 - smooth(FIN_BURST - 0.02, FIN_BURST + 0.5, g)) + 0.75 * smooth(FIN_BURST, FIN_BURST + FIN_WO - 0.04, g) * (1 - smooth(FIN_BURST + FIN_WO - 0.01, FIN_BURST + FIN_WO + 0.01, g)) : 0;   // (w24) the dark beat before the second hit
      FIN.fxU.uDark.value = dk; FIN.fxU.uBar.value = live && !reduce ? 0.105 * smooth(FIN_CH - 1.2, FIN_CH + 0.3, g) * (1 - smooth(ASC_END - 1.8, ASC_END, g)) : 0; FIN.fxU.uFlash.value = FIN.fl; FIN.fxU.uGlow.value = live ? FIN.glow * 0.55 * (FIN.wo ? 1 - smooth(0.3, 0.5, g - FIN.woT) : 1) : 0;   // (w42) gone before the moon
      FIN.fxU.uAsp.value = camera.aspect;
      _v.copy(g >= FIN_LA ? FIN.ballP : orb.p).project(camera); FIN.fxU.uC.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
      FIN.fxDark.visible = dk > 0.002 || FIN.fxU.uBar.value > 0.001; FIN.fxLit.visible = live && (FIN.fl > 0.003 || FIN.glow > 0.003);
      // (w24) the white-out: one flash, held ~1 s real, fading to the flame mass (not in reduced motion)
      const wu = live && !reduce && FIN.wo ? g - FIN.woT : -1;
      // (w25) times in finale time after the second hit; ~real: rings 0-0.3 s, white 0.3-1.6 s, flame 1.6-2.3 s, vermilion 2.3-3.4 s
      const rg = wu >= 0 ? smooth(0, 0.01, wu) * (1 - smooth(0.12, 0.14, wu)) : 0;
      const wk = wu >= 0 ? smooth(0.12, 0.14, wu) * Math.exp(-Math.max(0, wu - 0.14) * 2.5) * (1 - smooth(0.4, 0.6, wu)) : 0;   // (w38) light only, it dies away
      const vk = 0;   // (w33) off
      FIN.impU.uRg.value = rg; FIN.impU.uRp.value = Math.min(1, Math.max(0, wu) / 0.14); FIN.impU.uV.value = vk;
      const ep = wu >= 0 ? Math.min(1, Math.max(0, (wu - 0.8) / 0.35)) : 0, ek = 0;   // (w33) flame off
      FIN.impU.uE.value = 1 - Math.pow(1 - ep, 2.5); FIN.impU.uEk.value = ek; FIN.impU.uBr.value = 0; FIN.impU.uSp.value = wu >= 0 ? smooth(1.42, 2.0, wu) : 0; FIN.impU.uSpk.value = 0;   // (w29) ink flung out instead of chunks   // (w27) one flame burst, then black chunks   // (w26) the concentric full-screen burst as the white lifts
      FIN.impU.uK.value = wk; FIN.impU.uT.value = Math.max(0, wu - 0.13); FIN.impW.visible = rg + wk + vk + ek + FIN.impU.uSpk.value > 0.002; FIN.impN.visible = false; FIN.negU.value = 0;
    }
    if (FIN.spN) {
      let any = false;
      for (let k = 0; k < FIN.spN; k++) {
        if (FIN.spL[k] <= 0) { FIN.spC.fill(0, k * 9, k * 9 + 9); continue; }
        any = true; FIN.spL[k] -= dt;
        const j = k * 3; const dr = 1 - dt * 1.7; FIN.spV[j] *= dr; FIN.spV[j + 1] = FIN.spV[j + 1] * dr - 1.6 * dt; FIN.spV[j + 2] *= dr;
        FIN.spV[j + 1] = Math.max(FIN.spV[j + 1], -2.2);
        FIN.spP[j] += FIN.spV[j] * dt; FIN.spP[j + 1] += FIN.spV[j + 1] * dt; FIN.spP[j + 2] += FIN.spV[j + 2] * dt;
        const lf = Math.max(0, FIN.spL[k] / FIN.spL0[k]), age = 1 - lf, f = Math.pow(lf, 0.6);
        // colour by age: white-hot, gold, vermilion, a dull ember
        const cr = 1.0 - 0.25 * smooth(0.55, 1.0, age);
        const cg = 0.95 - 0.27 * smooth(0.08, 0.35, age) - 0.45 * smooth(0.35, 0.8, age);
        const cb = 0.82 - 0.58 * smooth(0.06, 0.3, age) - 0.17 * smooth(0.3, 0.7, age);
        // late in life a spark flickers: a soft, slow swell (kept under 3 flashes/s for photosensitive visitors)
        const cr8 = 0.85 + 0.35 * Math.sin(t * 12 + k * 7.3);
        const tw = (lf < 0.38 ? cr8 : 0.8 + 0.2 * Math.sin(t * 23 + k)) * f * FIN.spHot[k];
        for (let s3 = 0; s3 < 3; s3++) {
          const o = k * 9 + s3 * 3, back = s3 * 0.032, w = tw * (s3 ? (s3 === 1 ? 0.55 : 0.25) : 1);
          FIN.spD[o] = FIN.spP[j] - FIN.spV[j] * back; FIN.spD[o + 1] = FIN.spP[j + 1] - FIN.spV[j + 1] * back; FIN.spD[o + 2] = FIN.spP[j + 2] - FIN.spV[j + 2] * back;
          FIN.spC[o] = cr * w * FIN.spT[j]; FIN.spC[o + 1] = cg * w * FIN.spT[j + 1]; FIN.spC[o + 2] = cb * w * FIN.spT[j + 2];
        }
      }
      FIN.sp.visible = any;
      FIN.sp.geometry.attributes.position.needsUpdate = true; FIN.sp.geometry.attributes.color.needsUpdate = true;
    }
    if (FIN.imN) {
      const i0 = FIN_BURST - FIN_IMP, on = live && !reduce && g >= i0 && g < FIN_BURST;
      FIN.im.visible = on;
      if (on) {
        FIN.mAx.set(0, 0, -1).transformDirection(camera.matrixWorld);
        for (let i = 0; i < FIN.imN; i++) {
          const o4 = i * 4, d0 = FIN.imO[o4 + 3], ti = i0 + 0.45 * d0 * FIN_IMP, du = FIN_BURST - ti;
          const R = LY.sealSize * (1.4 + 2.6 * ((i * 0.618) % 1));
          for (let s3 = 0; s3 < 3; s3++) {
            const u = Math.min(1, Math.max(0, (g - ti) / du - s3 * 0.05)), o = i * 9 + s3 * 3;
            _v.set(FIN.imO[o4], FIN.imO[o4 + 1], FIN.imO[o4 + 2]);
            FIN.mq.setFromAxisAngle(FIN.mAx, 2.4 * u * u); _v.applyQuaternion(FIN.mq).multiplyScalar(R * Math.pow(1 - u, 2.2)).add(FIN.ballP);
            FIN.imD[o] = _v.x; FIN.imD[o + 1] = _v.y; FIN.imD[o + 2] = _v.z;
            const a0 = g < ti ? 0 : smooth(0, 0.2, u) * (0.35 + 1.4 * u * u) * (s3 ? (s3 === 1 ? 0.5 : 0.22) : 1);
            FIN.imC[o] = a0; FIN.imC[o + 1] = a0 * (0.62 + 0.3 * u); FIN.imC[o + 2] = a0 * (0.25 + 0.55 * u * u);
          }
        }
        FIN.im.geometry.attributes.position.needsUpdate = true; FIN.im.geometry.attributes.color.needsUpdate = true;
      }
    }
    if (FIN.cvR) {
      for (let i = 0; i < FIN.cvR.length; i++) {
        const m = FIN.cvR[i], c0 = FIN_BURST - 1.05 + i * 0.15, u = (g - c0) / 0.45;
        const on = live && !reduce && u >= 0 && u < 1;
        m.visible = on; if (!on) continue;
        m.position.copy(FIN.ballP); m.quaternion.copy(camera.quaternion); m.rotateZ(i * 2.4 + u * 2.2 * (i % 2 ? 1 : -1));
        const sc = 0.3 + 9 * (1 - u * u); m.scale.setScalar(LY.sealSize * sc);
        m.material.uniforms.uA.value = smooth(0, 0.12, u) * (0.8 + 0.9 * u); m.material.uniforms.uW.value = Math.min(0.14, 0.022 * 9.3 / sc);
      }
    }
    if (FIN.emN) {
      let any = false;
      const th = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      for (let i = 0; i < FIN.emN; i++) {
        const j = i * 3;
        if (!live || reduce || !FIN.popped) { FIN.emOn[i] = 0; continue; }
        if (!FIN.emOn[i]) {
          if (g < FIN.emT0[i] || g > FIN.emT0[i] + 0.5) { FIN.emC.fill(0, i * 9, i * 9 + 9); continue; }
          // born just above the top of the frame, at a random depth, falling a fifth of the frame a second
          FIN.emOn[i] = 1;
          const z = 2.5 + 9 * R0();
          _v.set((R0() * 2 - 1) * 1.15 * th * camera.aspect * z, (1.08 + 0.12 * R0()) * th * z, -z).applyMatrix4(camera.matrixWorld);
          FIN.emP[j] = _v.x; FIN.emP[j + 1] = _v.y; FIN.emP[j + 2] = _v.z;
          FIN.emV[j] = (R0() - 0.5) * 0.15 * th * z; FIN.emV[j + 1] = -(0.16 + 0.1 * R0()) * 2 * th * z; FIN.emV[j + 2] = 0;
        }
        const age = g - FIN.emT0[i];
        if (age > 7.5) { FIN.emC.fill(0, i * 9, i * 9 + 9); continue; }
        any = true;
        const sw = Math.sin(t * 1.3 + FIN.emPh[i]) * 0.35;
        FIN.emP[j] += (FIN.emV[j] + sw * Math.abs(FIN.emV[j + 1])) * dt; FIN.emP[j + 1] += FIN.emV[j + 1] * dt; FIN.emP[j + 2] += FIN.emV[j + 2] * dt;
        const life = age / 7.5, a0 = smooth(0, 0.4, age) * (1 - smooth(0.55, 1.0, life)) * (0.72 + 0.28 * Math.sin(t * 5.3 + FIN.emPh[i] * 7));
        const cr = 1.0, cg = 0.78 - 0.4 * smooth(0.1, 0.7, life), cb = 0.42 - 0.32 * smooth(0.05, 0.5, life);
        for (let s3 = 0; s3 < 3; s3++) {
          const o = i * 9 + s3 * 3, back = s3 * 0.05, w = a0 * (s3 ? (s3 === 1 ? 0.45 : 0.18) : 1);
          FIN.emD[o] = FIN.emP[j] - FIN.emV[j] * back; FIN.emD[o + 1] = FIN.emP[j + 1] - FIN.emV[j + 1] * back; FIN.emD[o + 2] = FIN.emP[j + 2];
          FIN.emC[o] = cr * w; FIN.emC[o + 1] = cg * w; FIN.emC[o + 2] = cb * w;
        }
      }
      FIN.em.visible = any;
      if (any) { FIN.em.geometry.attributes.position.needsUpdate = true; FIN.em.geometry.attributes.color.needsUpdate = true; }
    }
    if (FIN.fx.length) {
      if (FIN.xT >= 0) FIN.xT += dt;
      for (const p of FIN.fx) {
        if (!p.on) continue;
        const age = FIN.xT - p.t0, out = 1 - Math.exp(-age * 3.2);
        p.m.position.copy(p.dir).multiplyScalar(p.D * out).add(p.o); p.m.position.y += age * 0.45;
        p.m.scale.setScalar(p.s * (0.3 + 0.9 * (1 - Math.exp(-age * 2.4)) + 0.07 * age));
        p.m.quaternion.copy(camera.quaternion); p.m.rotateZ(p.rot + age * 0.25);
        const u = p.m.material.uniforms; u.uHeat.value = p.h * Math.exp(-age * p.c);
        u.uA.value = smooth(0, 0.04, age) * (1 - smooth(2.2, 3.8, age));
        if (age > 6.5) { p.on = false; p.m.visible = false; }
      }
      if (FIN.ring) {
        const age = FIN.xT, on = false;
        FIN.ring.visible = on;
        if (on) {
          FIN.ring.position.copy(FIN.b1); FIN.ring.quaternion.copy(camera.quaternion);
          FIN.ring.scale.setScalar(LY.sealSize * 9 * (1 - Math.exp(-age * 3.0)) + 0.1);
          FIN.ring.material.uniforms.uA.value = 1.6 * (1 - smooth(0.0, 1.4, age)); FIN.ring.material.uniforms.uW.value = 0.035 + 0.08 * age;
        }
      }
    }
    // the gem glows once when the fourth lantern lights, and beats with the charge
    if (FIN.gem) {
      const lit = state.ascendT >= 0 ? t - state.ascendT : 9;
      FIN.gem.material.uniforms.uGlow.value = Math.exp(-Math.max(0, lit + 1.0) * 2.5) * (lit > -1.2 ? 1 : 0)
        + (g >= 0 ? smooth(FIN_CH, FIN_CH + 0.5, g) * (1 - smooth(FIN_LA, FIN_LA + 0.4, g)) * (0.86 + 0.14 * Math.sin(t * 9)) : 0);
    }
  }

  await __Y('dragon update');
  // ---------------------------------------------------------------- dragon update
  const worldUp = new THREE.Vector3(0, 1, 0), desired = new THREE.Vector3(), side = new THREE.Vector3();
  const headUp = new THREE.Vector3(0, 1, 0), F = new THREE.Vector3(), basis = new THREE.Matrix4();
  const tipV = new THREE.Vector3(), baseV = new THREE.Vector3();
  function dragonTarget(t, out) {
    const a = state.ascendT >= 0 ? t - state.ascendT : -1;
    if (a >= 0 && state.mode === 'room' && orb.grabT < 0) return out.copy(orb.p);   // (5の5) go for the orb
    const g = orb.grabT >= 0 ? t - orb.grabT : -1;
    // (墨龍 11) the legs of the ascent are cross-faded instead of switched: the target jumped 5.7 at 4.2 s and 10.5 at
    // 10.5 s, and the head swung 10-12 deg in one frame (the stutter after the climb)
    const spiral = (a, o) => {   // spiral up toward the moon, on one plane, so it never sweeps past the lens
      const k = Math.min(1, a / 4.2), ang = a * 2.4, rad = LY.sealSize * (1.15 - 0.3 * k);
      return o.set(LY.seal.x + Math.cos(ang) * rad, 2 + (LY.seal.y - LY.sealSize * 0.7 - 2) * k, LY.seal.z - 0.6 + Math.sin(ang) * rad * 0.5);
    };
    const circle = (a, o) => {
      const ang = (a - 4.2) * 1.3;
      return o.copy(LY.seal).add(_v.set(Math.sin(ang) * LY.sealSize * 0.85, Math.cos(ang) * LY.sealSize * 0.7, LY === LAYOUTS.tall ? -2.6 : -1.4));
    };
    if (g >= 0 && g < ASC_END + ASC_OUT && state.mode === 'room') {   // (not tied to ascendT: that is cleared after)
      {
        void spiral; void circle;
        // (w8) one curve with one angle, so the speed never jumps between the spiral and the circle (the head swung 12 deg in a frame)
        const S = LY.sealSize, zo = LY === LAYOUTS.tall ? -2.6 : -1.4;
        const iS = (a, b, x) => { if (x <= a) return 0; if (x >= b) return (b - a) * 0.5 + (x - b); const u = (x - a) / (b - a); return (b - a) * (u * u * u - 0.5 * u * u * u * u); };
        const hv = reduce ? 0 : 1;
        const th = 1.7 * g - 0.5 * iS(3.4, 5.0, g) - 0.8 * hv * iS(FIN_CH - 0.6, FIN_CH + 0.9, g) + 0.8 * hv * iS(FIN_BURST + 0.8, FIN_BURST + 2.6, g);
        const k = Math.min(1, g / 4.2), rad = S * (1.15 - 0.3 * k), sb = smooth(3.4, 5.0, g);
        out.set(LY.seal.x, 2 + (LY.seal.y - S * 0.7 - 2) * k, LY.seal.z - 0.6).lerp(_tgB.copy(LY.seal).setZ(LY.seal.z + zo), sb);
        out.x += Math.cos(th) * rad * (1 - sb) + Math.sin(th) * S * 0.85 * sb;
        out.y += Math.cos(th) * S * 0.7 * sb;
        out.z += Math.sin(th) * rad * 0.5 * (1 - sb);
        if (!reduce) {
          // the charge: it comes to hover under the moon, coils, crouches; then thrusts up as it fires
          const hk = smooth(FIN_CH - 0.6, FIN_CH + 0.9, g) * (1 - smooth(FIN_BURST + 0.8, FIN_BURST + 2.6, g));
          out.lerp(_tgB.set(LY.seal.x, LY.seal.y + S * 0.35, LY.seal.z - 0.4), hk * 0.85);
          out.y += S * (-0.16 * smooth(FIN_LA - 1.4, FIN_LA - 0.1, g) + 0.42 * smooth(FIN_LA - 0.1, FIN_LA + 0.4, g)) * (1 - smooth(FIN_LA + 0.9, FIN_LA + 2.4, g));
        }
        // (w52, owner: no coil) it draws an S up across the full moon, rears back, then lunges at the lens and roars
        if (!reduce && FIN.roarD > 0) {
          const rk = smooth(FIN_BURST + 0.3, FIN_BURST + 0.9, g) * (1 - smooth(FIN_BURST + 5.0, FIN_BURST + 5.9, g));
          if (rk > 0) {
            const D = FIN.roarD, R = D * Math.tan(0.052 * 5.2);
            const u = smooth(FIN_BURST + 0.4, FIN_BURST + 2.6, g);
            let x = R * 1.15 * Math.sin(2 * Math.PI * u) * (1 - 0.3 * u), y = R * (-1.2 + 1.3 * u), z = 0;   // (w54) ends lower
            // (w53) no lunge: at the top the head rears up and hooks back over the neck, and roars in profile
            const rear = smooth(FIN_BURST + 2.5, FIN_BURST + 3.0, g), hold = rear * (1 - smooth(FIN_BURST + 4.9, FIN_BURST + 5.3, g));
            // (w54) the head shoots up and keeps climbing slowly while it roars, so it points at the sky
            y += R * 0.75 * rear + R * 0.3 * smooth(FIN_BURST + 3.0, FIN_BURST + 5.3, g);   // (w55) no head shake: it read as a judder
            _tgB.copy(camera.position).addScaledVector(FIN.moonDir, D + z).addScaledVector(FIN.rA, x).addScaledVector(FIN.rB, y);
            out.lerp(_tgB, rk);
          }
        }
        // ease in from wherever the room had it, so the climb does not start with a snap turn
        const ein = smooth(0, 1.0, g);
        if (ein < 1) { dragonTargetRoom(t, _tgB); out.lerp(_tgB, 1 - ein); }
        // (w8) leaving the moon: the same curve carries on and hands over to the room slowly (the old circle jumped 9 deg/frame here)
        const lv = smooth(ASC_END, ASC_END + ASC_OUT, g);
        if (lv > 0) { dragonTargetRoom(t, _tgB); out.lerp(_tgB, lv); }
        FIN.path = reduce ? 0 : ein * (1 - smooth(ASC_END + 0.4, ASC_END + ASC_OUT, g));
        return out;
      }
    }
    return dragonTargetRoom(t, out);
  }
  const _tgB = new THREE.Vector3(), ASC_OUT = 2.2, ASC_END = 14.55;   // (墨龍 12) was 10.5
  function dragonTargetRoom(t, out) {
    if (state.mode === 'section') {
      const h = lamps[state.section].home;
      _v.set(LY.T0.x - h.x, 0, LY.T0.z + LY.R - h.z).normalize();   // lantern -> camera side
      const back = LY === LAYOUTS.tall ? 9.5 : 7.0;   // keep the head small in the close-up
      return out.set(h.x - _v.x * back + _v.z * Math.cos(t * 0.6) * 2.6, h.y - 0.4 + Math.sin(t * 1.1) * 0.7,
        h.z - _v.z * back - _v.x * Math.cos(t * 0.6) * 2.6 + Math.sin(t * 0.6) * 0.8);
    }
    if (state.mode === 'room') {
      // keyboard: a lantern's button has the focus -> circle that lantern
      const fi = lampBtns.indexOf(document.activeElement);
      if (fi >= 0) { D.lock = fi; return orbitLamp(fi, out); }
    }
    // a pointer resting on a lantern keeps it chosen (the dragon keeps circling) past the idle time
    if (state.mode === 'room' && ptr.has && (performance.now() - state.lastInput < 4500 || D.lock >= 0)) return pointerTarget(out);
    D.lock = -1; orbLamp = -1;
    // idle wander
    return out.set(Math.sin(t * 0.21) * LY.bx * 0.6, 4 + Math.sin(t * 0.33) * 1.8, -4 + Math.cos(t * 0.17) * 3);
  }

  function updateDragon(dt, t) {
    const h = P[0];
    if (intro.drive) {
      // the opening flies the head along its keyed path; velocity is measured so sound and lanterns react as usual
      iPrev.copy(h); introHead(intro.T, h);
      D.vel.subVectors(h, iPrev).divideScalar(dt);
    } else {
      dragonTarget(t, tgtOut);
      const swirl = (state.mode === 'section' ? 0.3 : 0.9) * (D.lock >= 0 ? 0.08 : 1);
      tgtOut.x += Math.cos(t * 1.3) * swirl; tgtOut.y += Math.sin(t * 1.9) * swirl * 0.5; tgtOut.z += Math.sin(t * 1.3) * swirl;
      desired.subVectors(tgtOut, h);
      const dist = desired.length();
      let maxS = state.ascendT >= 0 ? 17 : 15;
      if (D.dash > 0) { D.dash -= dt; maxS *= 1.3; }
      desired.multiplyScalar(dist > 1e-4 ? Math.min(maxS, dist * 3.0 + 1.3) / dist : 0);
      if (FIN.path > 0.001 && dt > 0) {
        if (FIN.tpOk) FIN.tv.subVectors(tgtOut, FIN.tp).divideScalar(dt); else FIN.tv.set(0, 0, 0);
        if (FIN.tv.length() > 22) FIN.tv.setLength(22);   // (w55) a jump of the target is not a speed
        FIN.tp.copy(tgtOut); FIN.tpOk = true;
        _v.subVectors(tgtOut, h).multiplyScalar(2.2).add(FIN.tv);
        desired.lerp(_v, FIN.path);
      } else FIN.tpOk = false;
      { // (w55) turn-rate limit: the flight may change direction by at most ~3 deg a frame (180 deg/s), speed is free
        const v0 = D.vel.length(); _q.copy(D.vel);
        D.vel.lerp(desired, 1 - Math.exp(-dt * (D.dash > 0 ? 6 : 3.6)));
        const v1 = D.vel.length();
        if (v0 > 0.5 && v1 > 0.5 && !reduce) {
          const ca = Math.max(-1, Math.min(1, _q.dot(D.vel) / (v0 * v1))), ang = Math.acos(ca), mx = 3.2 * dt;
          if (ang > mx) { _q.multiplyScalar(1 / v0); D.vel.multiplyScalar(1 / v1); D.vel.lerp(_q, 1 - mx / ang).normalize().multiplyScalar(v1); }
        }
      }
      h.addScaledVector(D.vel, dt);
      if (h.y < 0.45) { h.y = 0.45; D.vel.y = Math.abs(D.vel.y) * 0.3; }
    }
    D.speed = D.vel.length();
    D.slow += (D.speed - D.slow) * Math.min(1, dt * 1.8);
    for (let i = 1; i < N; i++) {
      _v.subVectors(P[i], P[i - 1]);
      const l = _v.length() || 1;
      P[i].copy(P[i - 1]).addScaledVector(_v, SEG / l);
      // the floor; after the opening, a tail still under the water surfaces quickly instead of popping up
      if (!intro.drive && P[i].y < 0.2) P[i].y = P[i].y < 0 ? Math.min(0.2, P[i].y + dt * 8) : 0.2;
    }
    // swimming undulation (display only)
    const sp = Math.min(D.speed / 12, 1);
    D.phase += dt * (2.2 + D.speed * 0.25);
    for (let i = 0; i < N; i++) {
      _v.subVectors(P[Math.max(i - 1, 0)], P[Math.min(i + 1, N - 1)]);
      side.crossVectors(_v, worldUp);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
      const amp = DS * (0.05 + 0.17 * (i / N)) * (1 - 0.55 * sp);
      Pd[i].copy(P[i]).addScaledVector(side, Math.sin(D.phase - i * 0.32) * amp).addScaledVector(worldUp, Math.cos(D.phase * 0.7 - i * 0.21) * amp * 0.4);
      { const ub = i / (N - 1), big = DS * 0.900 * shapeK * smooth(0.18, 0.42, ub) * (1 - 0.45 * smooth(0.7, 1, ub)) * (1 - 0.4 * sp), ph = D.phase * 0.22 - ub * 8.4823;   // (墨龍 16 w70) the long S
        Pd[i].addScaledVector(side, Math.sin(ph) * big).addScaledVector(worldUp, Math.cos(ph * 0.8 + 1.0) * big * 0.45); }
    }
    // up vector leans into turns a little
    headUp.copy(worldUp).addScaledVector(side, Math.sin(D.phase * 0.5) * 0.15).normalize();
    body.relief = 0.05 * INTRO_K.value;
    shapeK += ((intro.state === 'playing' && intro.kind === 'full' || !bodyNewReady ? 0 : 1) - shapeK) * Math.min(1, dt * 1.5);
    for (let i = 0; i < N; i++) body.r[i] = bodyR0[i] + (bodyR1[i] - bodyR0[i]) * shapeK;
    SHAPE_K.value = shapeK;
    body.update(Pd, headUp);
    updateWake(dt);
    inkFx.update(dt);
    // head pose
    F.subVectors(Pd[0], Pd[2]).normalize();
    // (5の7) breaking through the paper the head looks into the lens (the body trails from above, which showed the crown)
    if (intro.drive && intro.kind === 'full' && intro.ink) {
      // (5の7 追記) the swallow: from the burst to the dark the face looks straight into the lens, so the open mouth (not the
      // crown) is what comes at it
      const w = smooth(0.9, 1.15, intro.T) * (1 - smooth(3.05, 3.2, intro.T));
      // (2026-12-10h, measured) the snout points only ~5 deg above the lens: the earlier ~18 deg put the lens inside the
      // gape, so the frame filled with the underside of the skull (a grey dome) over the top of the lower jaw (a long
      // strip, "a head from above"). Nearly head-on, the brow and eyes stay in view and the dark lining reads as a hole
      const dc = _v.subVectors(camera.position, Pd[0]), L0 = dc.length();
      // (頭と口 ④) until 1.9 s it looks ~12 deg below the lens (we see the brow, both eyes and some snout from a little above),
      // then lifts as the mouth opens so the gap between the teeth, not the underside of the skull, meets the lens
      dc.addScaledVector(worldUp, L0 * (-0.21 + 0.27 * smooth(1.9, 2.4, intro.T))).normalize();   // (reviewer mid 1) lift by 2.4 s so the open mouth shows on desktop
      if (w > 0) F.lerp(dc, w).normalize();
    } else if (intro.drive && intro.kind === 'full') {
      const w = smooth(1.22, 1.34, intro.T) * (1 - smooth(1.46, 1.56, intro.T));   // three-quarter view, eased off before the lens
      if (w > 0) F.lerp(_v.subVectors(camera.position, Pd[0]).normalize(), w * 0.65).normalize();
    }
    if (!reduce && FIN.roarD > 0 && orb.grabT >= 0 && state.ascendT >= 0) {   // (w54) the roar: head to the sky
      const gR = U.uTime.value - orb.grabT, w = smooth(FIN_BURST + 2.6, FIN_BURST + 3.0, gR) * (1 - smooth(FIN_BURST + 5.0, FIN_BURST + 5.5, gR));
      if (w > 0) F.lerp(_v.copy(FIN.rB).multiplyScalar(0.9).addScaledVector(FIN.moonDir, -0.38).addScaledVector(FIN.rA, 0.12).normalize(), w).normalize();
    }
    if (!intro.drive && !reduce && FIN.hFok && dt > 0 && dt < 0.1) {   // (w55) the head's facing turns at most ~5 deg a frame
      const ang = Math.acos(Math.max(-1, Math.min(1, FIN.hF.dot(F)))), mx = 5.0 * dt;
      if (ang > mx) { _v.copy(F); F.copy(FIN.hF).lerp(_v, mx / ang).normalize(); }
    }
    if (!FIN.hF) FIN.hF = new THREE.Vector3();
    FIN.hF.copy(F); FIN.hFok = !intro.drive;
    const yb = _w.copy(body.N[0]); const xb = _q.crossVectors(yb, F).normalize(); yb.crossVectors(F, xb).normalize();
    basis.makeBasis(xb, yb, F);
    head.quaternion.setFromRotationMatrix(basis);
    head.position.copy(Pd[0]).addScaledVector(F, 0.1 * DS);
    // (2026-12-10h, reviewer 13 / kenshou 20) in the last 0.7 s of the swallow the head swells (up to 1.9x) so its open
    // mouth outgrows the frame before the lens goes in; lifted by the swell so the mouth (about 0.1 below the skull)
    // stays on the axis; back to size in the dark
    const swell = intro.ink && intro.state === 'playing' && intro.kind === 'full' ? 0.9 * smooth(2.3, 3.0, intro.T) * (1 - smooth(3.2, 3.4, intro.T)) : 0;
    { const v = HS * (1 + swell) * (1 + H10.cfg.headK * shapeK); head.scale.set(v * HEAD_X, v * HEAD_Y, v * HEAD_Z); }
    {   // (墨龍 10) head silhouette: identity at shapeK = 0, so the opening is untouched
      const k = shapeK, C = H10.cfg;
      for (const g of H10.glows) { g.material.opacity = 0.3 + (C.glowOp - 0.3) * k; g.scale.setScalar(0.15 + (C.glowS - 0.15) * k); }
      const hs = 1 + (C.hornS - 1) * k;
      // antlers root near (±0.1, 0.2, 0): scale about that point so they grow out of the same spot
      for (const m of H10.horns) { m.scale.setScalar(hs); m.position.set(0, 0.2 * (1 - hs), 0); }
      if (C.hornCol) antlerMat.uniforms.uColor.value.copy(H10.c0).lerp(H10.c1, k);
      const ms = 1 + (C.maneS - 1) * k;
      for (const m of H10.tufts) { m.scale.set(1 + (ms - 1) * 0.8, ms, ms); m.position.set(0, 0.1 * (1 - ms), -0.15 * (1 - ms)); }
      // crown tufts only get their own ink (same shader source, so the same program; the back mane keeps maneMat's)
      if (C.maneCol && k > 0) {
        if (!H10.mm) { H10.mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: maneMat.vertexShader, fragmentShader: maneMat.fragmentShader.replace('gl_FragColor = vec4(applyFog(uInk * (1.0 - 0.7 * uIntroK), vDist), a);', 'vec3 hc = uInk * (0.12 + 0.88 * smoothstep(0.05, 0.65, vUv.x)) * (0.35 + 0.65 * h1(hair + 9.0)) * (0.6 + 0.4 * smoothstep(0.5, 0.1, abs(f - 0.5))); gl_FragColor = vec4(applyFog(hc * (1.0 - 0.7 * uIntroK), vDist), a);'),
          uniforms: Object.assign({}, maneMat.uniforms, { uInk: { value: new THREE.Color() } }) }); for (const m of H10.tufts) m.material = H10.mm; }
        H10.mm.uniforms.uInk.value.copy(maneMat.uniforms.uInk.value).lerp(new THREE.Color().setRGB(...C.maneCol), k);
      }
    }   // (墨龍 6) the head reads as a dragon's, not the tip of a tube
    head.position.addScaledVector(yb, swell * 0.1 * HS);
    const gj = orb.grabT >= 0 ? U.uTime.value - orb.grabT : -1;
    jaw.rotation.x = 0.1 + (intro.state === 'playing' && intro.kind === 'full'
      ? (intro.ink ? (0.4 * smooth(0.85, 1.05, intro.T) + 0.08 * smooth(1.2, 2.8, intro.T) + 0.06 * smooth(2.5, 2.95, intro.T)) * (1 - smooth(3.2, 3.6, intro.T))   // (5の7 追記) opens as it bursts through, gapes wider as it swallows
        : 0.42 * smooth(0.95, 1.2, intro.T) * (1 - smooth(2.3, 2.9, intro.T))) : 0)   // roars through the opening
      + (gj >= 0 ? 0.35 * smooth(2.0, 2.5, gj) * (1 - smooth(FIN_CH - 0.3, FIN_CH + 0.3, gj))
        + (0.12 + 0.03 * Math.sin(gj * 47)) * smooth(FIN_CH - 0.3, FIN_CH + 0.3, gj) * (1 - smooth(FIN_LA - 0.15, FIN_LA - 0.05, gj))
        + 0.78 * smooth(FIN_LA - 0.12, FIN_LA + 0.03, gj) * (1 - smooth(FIN_LA + 0.9, FIN_LA + 1.7, gj))
        + (0.9 + 0.04 * Math.sin(gj * 31)) * smooth(FIN_BURST + 2.95, FIN_BURST + 3.15, gj) * (1 - smooth(FIN_BURST + 4.9, FIN_BURST + 5.3, gj)) : 0);   // (w47) the roar at the moon   // (墨龍 12) gather, clench, fire
    if (window.__labJaw != null) jaw.rotation.x = window.__labJaw;   // (頭と口 ⓪, test only) the workbench sets the jaw
    sacUpdate();   // (頭と口 ②) the sac's floor follows the jaw
    head.updateMatrixWorld(true); HEAD_INV.value.copy(head.matrixWorld).invert();
    // (2026-12-10h, reviewer F3) once the lens is deep in the mouth (near the throat), the skin around it is hidden:
    // the near plane never slices the skull into flat grey slabs. (頭と口 ②) the sac and the tongue stay (they are the
    // view in there); ⑤ moves this onto the lip-line event
    {
      const swallow = intro.ink && intro.state === 'playing' && intro.kind === 'full' && intro.T > 0.85 && intro.T < 3.3;
      const inside = swallow && head.worldToLocal(_v.copy(camera.position)).z < 0.3;
      if (inside !== mouthIn) {
        mouthIn = inside;
        if (inside) { for (const o of [...head.children, ...jaw.children]) if (!sacParts.includes(o) && o !== jaw && o !== tongue && o.visible) { o.visible = false; mouthHid.push(o); } }
        else { for (const o of mouthHid) o.visible = true; mouthHid.length = 0; }
        head.updateMatrixWorld(true);
      }
    }
    // dorsal fin
    for (let k = 0; k < finK; k++) {
      const i = finFrom + k, u = i / (N - 1), r = body.r[i];
      const Ti = body.T[i], Ni = body.N[i];
      // (墨龍 16 w70) after the opening an even band: low on the neck, tallest mid-body, shrinking to the tail (the outline is drawn in finMat)
      const hgt = DS * (0.52 * finJ[k] * (1 - 0.55 * u) * (1 - shapeK) + 1.235 * (0.3 + 0.7 * smooth(0.03, 0.4, u)) * (1 - 0.8 * smooth(0.5, 1, u)) * shapeK) * smooth(0, 0.06, u);
      baseV.copy(Pd[i]).addScaledVector(Ni, r * 0.85);
      tipV.copy(baseV).addScaledVector(Ni, hgt).addScaledVector(Ti, hgt * (0.9 - 0.35 * shapeK));
      fin.set(k, baseV, tipV, body.B[i]);
    }
    fin.done();
    for (let k = 0; k < 7; k++) {
      const i = N - 7 + k, Ti = body.T[i], Ni = body.N[i], hh = DS * (0.08 + (0.5 + 0.650 * shapeK) * Math.pow(k / 6, 1.3));   // (墨龍 16) flame tuft
      tailUp.set(k, Pd[i], tipV.copy(Pd[i]).addScaledVector(Ni, hh).addScaledVector(Ti, hh * 0.6), body.B[i]);
      tailDn.set(k, Pd[i], tipV.copy(Pd[i]).addScaledVector(Ni, -hh * 0.8).addScaledVector(Ti, hh * 0.6), body.B[i]);
    }
    tailUp.done(); tailDn.done();
    // legs: hidden until the ink covers the lens in the opening (folded legs read as flaps at the waterline and as lumps
    // at the lens)
    const legsOn = !(intro.state === 'playing' && intro.kind === 'full' && intro.T < 2.75);
    legs.forEach((lg) => { lg.st.mesh.visible = legsOn; lg.claws.forEach((c) => { c.mesh.visible = legsOn; }); if (lg.tf9) lg.tf9.forEach((tf) => { tf.rb.mesh.visible = legsOn && shapeK > 0; }); });
    // (墨龍 5) back mane
    {
      maneLift += (Math.min(1, Math.max(0, (D.speed - 2) / 10)) - maneLift) * Math.min(1, dt * 4);
      manePh += dt * (3.1 + 6 * maneLift);
      const lift = maneLift;
      for (const m of backMane) {
        if (!m.rb.mesh.parent) dragon.add(m.rb.mesh);
        m.rb.mesh.visible = legsOn;
        if (!legsOn) continue;
        const fi = m.u * (N - 1), i = Math.min(N - 2, Math.floor(fi));
        const Ti = body.T[i], Ni = body.N[i], Bi = body.B[i], r = body.r[i];
        _mc.copy(Pd[i]).lerp(Pd[i + 1], fi - i).addScaledVector(Ni, r * 0.62).addScaledVector(Bi, m.s * r * (0.4 + 0.2 * m.off));
        const MK = 7;
        for (let k = 0; k < MK; k++) {
          const v = k / (MK - 1), L = m.len * v;
          const wav = (rmq.matches ? 0 : Math.sin(manePh - v * 4.0 + m.seed)) * (0.2 + 0.35 * lift) * v;
          _md.copy(Ti).multiplyScalar(0.55 + 0.9 * v + 0.4 * lift).addScaledVector(Ni, 0.25 + 0.6 * Math.pow(1 - v, 0.8) - 0.15 * lift).addScaledVector(Bi, m.s * (0.45 + 0.2 * v + 0.25 * m.off) + wav).normalize();
          _mq0.copy(_mc).addScaledVector(_md, L).addScaledVector(Ni, wav * 0.12 * DS);
          _mw.crossVectors(_md, Bi).normalize().multiplyScalar(m.w * (0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, v * 1.4 + 0.1))));   // (reviewer 5-3) width across Bi: Ni is nearly along the lock at the root
          m.rb.set(k, _mq1.copy(_mq0).sub(_mw), _mw.add(_mq0), Ni);
        }
        m.rb.done();
      }
    }
    const gemLeg = legs.find((l) => l.front && l.side > 0) || legs[0];
    if (FIN.gem) FIN.grip.set(0, 0, 0);
    if (legsOn) legs.forEach((lg, li) => {
      const i = lg.i, r = body.r[i], Ti = body.T[i], Ni = body.N[i], Bi = body.B[i], s = lg.side;
      const sw = Math.sin(D.phase * 0.9 + (lg.front ? 0 : Math.PI) + (s > 0 ? 0 : Math.PI / 2));
      const p = lg.pts;
      // (墨龍 7) room only: thicker and about 1.35x longer limbs, bigger claws (the full opening keeps shapeK 0)
      for (let k = 0; k < LEG_N; k++) lg.st.r[k] = lg.r0[k] + (lg.r1[k] - lg.r0[k]) * shapeK;
      lg.claws.forEach((c) => { for (let k = 0; k < c.r.length; k++) c.r[k] = lg.c0[k] + (lg.c1[k] - lg.c0[k]) * shapeK; });
      l9Mat(lg);
      const LD = DS * (1 + 0.35 * shapeK);
      // fast flight (and the whole opening) folds the legs back flat against the belly so they never read as stubs
      // (墨龍 4) in flight the limbs only sweep back (half tuck) so they stay visible; fully folded only in the opening
      lg.tuck += ((intro.drive ? 1 : D.speed > 11 ? 0.25 : 0) - lg.tuck) * Math.min(1, dt * 6);
      const tk = lg.tuck, fw = 1 - 2 * tk;
      p[0].copy(Pd[i]).addScaledVector(Bi, s * r * 0.7).addScaledVector(Ni, -r * 0.3);
      p[1].copy(p[0]).addScaledVector(Bi, s * (0.48 - 0.3 * tk) * LD).addScaledVector(Ni, -(0.3 - 0.14 * tk) * LD).addScaledVector(Ti, (0.18 * sw * (1 - tk) - 0.34 * tk) * LD);
      p[2].copy(p[1]).addScaledVector(Ni, -0.14 * (1 - tk) * LD).addScaledVector(Ti, 0.4 * fw * LD).addScaledVector(Bi, s * 0.09 * (1 - tk) * LD);
      p[3].copy(p[2]).addScaledVector(Ti, 0.15 * fw * LD).addScaledVector(Ni, -0.07 * LD);
      // uniform Catmull-Rom through the 4 joints -> LEG_N points
      const d = lg.dense, segs = 3;
      for (let k = 0; k < LEG_N; k++) {
        const f = (k / (LEG_N - 1)) * segs, j = Math.min(segs - 1, Math.floor(f)), u = f - j;
        const p0 = p[Math.max(0, j - 1)], p1 = p[j], p2 = p[j + 1], p3 = p[Math.min(3, j + 2)];
        const u2 = u * u, u3 = u2 * u;
        d[k].set(0, 0, 0).addScaledVector(p0, -0.5 * u3 + u2 - 0.5 * u).addScaledVector(p1, 1.5 * u3 - 2.5 * u2 + 1)
          .addScaledVector(p2, -1.5 * u3 + 2 * u2 + 0.5 * u).addScaledVector(p3, 0.5 * u3 - 0.5 * u2);
      }
      if (shapeK > 0) l9Pose(lg, li, r, Ti, Ni, Bi, s, sw, tk);
      lg.st.update(d, Ni);
      lg.claws.forEach((c, k) => {
        const a = lg.cp || (lg.cp = Array.from({ length: 6 }, () => new THREE.Vector3()));
        // four claws fanned like a grasping hand (the last points back as a thumb), each hooking down hard at the tip
        const thumb = k === 3, spread = s * (thumb ? -0.9 : (k - 1)) * 0.12 * LD, fk = thumb ? -0.6 : 1;
        a[0].copy(p[3]);
        a[1].copy(p[3]).addScaledVector(Ti, 0.09 * fw * fk * LD).addScaledVector(Bi, spread * 0.6);
        a[2].copy(p[3]).addScaledVector(Ti, 0.18 * fw * fk * LD).addScaledVector(Bi, spread).addScaledVector(Ni, -0.01 * LD);
        a[3].copy(a[2]).addScaledVector(Ti, 0.08 * fw * fk * LD).addScaledVector(Ni, -0.05 * LD);
        a[4].copy(a[3]).addScaledVector(Ti, 0.025 * fw * fk * LD).addScaledVector(Ni, -0.07 * LD);
        a[5].copy(a[4]).addScaledVector(Ti, -0.015 * fw * fk * LD).addScaledVector(Ni, -0.04 * LD);
        if (shapeK > 0) l9Talon(lg, k, a);
        if (lg === gemLeg && FIN.gem && shapeK > 0) {
          // (w15) wrap this hand round the pearl: palm on top, talons along the sphere to past its equator
          const R = DS * 0.3;
          if (k === 0) FIN.gemC.copy(p[3]).addScaledVector(Ni, -R * 1.02).addScaledVector(Ti, 0.04 * LD * fw);
          const ang = thumb ? Math.PI : (k - 1) * 0.8;
          FIN.gh.copy(Ti).multiplyScalar(Math.cos(ang)).addScaledVector(Bi, Math.sin(ang) * s).normalize();
          const PH = [0, 0.4, 0.85, 1.3, 1.72, 2.08], RR = [1.04, 1.1, 1.1, 1.08, 1.05, 0.99];
          for (let m = 0; m < 6; m++) {
            FIN.gq.copy(FIN.gemC).addScaledVector(Ni, Math.cos(PH[m]) * R * RR[m]).addScaledVector(FIN.gh, Math.sin(PH[m]) * R * RR[m]);
            a[m].lerp(FIN.gq, shapeK);
          }
        }
        c.update(a, Ni);
      });
      void li;
    });
    if (FIN.gem) {
      FIN.gem.visible = legsOn && shapeK > 0.5 && !(intro.state === 'playing');
      if (FIN.gem.visible) FIN.gem.position.copy(FIN.gemC);
      GEM_K.value = FIN.gem.visible ? smooth(0.5, 1, shapeK) * (1 + 0.12 * Math.sin(t * 1.3)) : 0; GEM_P.value.copy(FIN.gemC); GEM_R.value = DS * 0.3;   // (墨龍 16 w69)
    }
    // hair chains (world space)
    hairT = t;
    hairFlut += ((rmq.matches ? 0 : Math.min(1, Math.max(0, (D.speed - 3) / 9))) - hairFlut) * Math.min(1, dt * 4);
    hairPh += dt * (1 + 2.4 * hairFlut);
    if (D.vel.lengthSq() > 1e-4) hairWind.copy(D.vel).normalize().negate();
    hairs.forEach((hr) => hairStep(hr, t));
  }
  let hairT = 0;
  function hairStep(hr, t) {
    const root = _v.copy(hr.root); hr.par.localToWorld(root);
    const dir = _w.copy(hr.dir).transformDirection(hr.par.matrixWorld);
    hr.ch.update(root, dir, t, hr.seed, hr.droop);
    // a hair crossing the lens at arm's length is a loose black rod: drop it while any of it is that close
    let atLens = false;
    if (intro.drive) for (let k = 0; k < hr.ch.p.length && !atLens; k++) atLens = hr.ch.p[k].distanceToSquared(camera.position) < 1.7;
    hr.st.mesh.visible = !atLens;
    if (atLens) return;
    hr.st.update(hr.ch.p, body.N[0]);
  }

  await __Y('per-frame');
  // ---------------------------------------------------------------- per-frame
  let raf = 0, last = performance.now(), fps = 60, inkAcc = 0;
  const lampScreen = new THREE.Vector3(), lampTop = new THREE.Vector3(), lampBot = new THREE.Vector3();
  const btnCache = lampBtns.map(() => ({ x: -1, y: -1, w: -1, h: -1, vis: true }));

  function step(dt, t) {
    // lanterns: swing, light level, halos
    lamps.forEach((L, i) => {
      const sw = L.sw, k = 6, c = 1.2;
      if (!reduce) {
        _v.subVectors(P[0], L.home);
        const d2 = _v.lengthSq();
        if (d2 < 4) { sw.vz += -D.vel.x * 0.02 * dt * 10 / (1 + d2); sw.vx += D.vel.z * 0.02 * dt * 10 / (1 + d2); }
      }
      sw.vz += (-k * sw.az - c * sw.vz) * dt; sw.az += sw.vz * dt;
      sw.vx += (-k * sw.ax - c * sw.vx) * dt; sw.ax += sw.vx * dt;
      const idle = reduce ? 0 : Math.sin(t * 0.6 + i * 1.3) * 0.015;
      L.pivot.rotation.set(sw.ax, 0, sw.az + idle);
      L.bodyG.rotation.y = Math.atan2(cam.pos.x - L.home.x, cam.pos.z - L.home.z) * 0.6 + Math.sin(t * 0.2 + i) * 0.1;
      L.pivot.updateMatrixWorld(true);
      L.bodyG.getWorldPosition(L.world);
      U.uLampPos.value[i].copy(L.world);
      L.on += (L.target - L.on) * (1 - Math.exp(-dt * 2.2));
      const fl = reduce ? 1 : 1 + 0.05 * Math.sin(t * 7.3 + i) + 0.03 * Math.sin(t * 13.1 + i * 2) + 0.02 * Math.sin(t * 2.9 + i * 3);
      U.uLampOn.value[i] = L.on * fl;
      const fx = intro.state === 'playing' ? FLARE.value * 0.75 : 0, lo = Math.max(L.on, fx);
      L.paperMat.uniforms.uOn.value = Math.max(L.on * fl, fx);
      L.halo.material.opacity = 0.03 + 0.65 * lo;
      L.halo.scale.setScalar(0.9 + 4.4 * lo * fl);
      let spread = 0;
      if (L.litT >= 0) {
        const a = t - L.litT;
        if (a < 1.6) { const e = a / 1.6; L.ring.material.opacity = (1 - e) * 0.7; L.ring.scale.setScalar(0.5 + e * (reduce ? 3 : 9)); }
        else L.ring.material.opacity = 0;
        if (a < 1.2) {
          const e = a / 1.2, f = (1 - e) * (1 - e), g = Math.sqrt(e);
          L.flare.position.copy(L.world); L.streak.position.copy(L.world);
          L.flare.material.opacity = f * (reduce ? 0.5 : 1);
          L.flare.scale.setScalar(reduce ? 2 + 3 * g : 2 + 10 * g);
          L.streak.material.opacity = reduce ? 0 : f * 0.85;
          L.streak.scale.set(16 * (0.35 + 0.65 * g), 0.5, 1);
        } else if (L.flare.material.opacity) { L.flare.material.opacity = 0; L.streak.material.opacity = 0; }
        if (a < 3) spread = (1 - a / 3) * Math.min(1, a / 0.25);
      }
      U.uSpread.value[i] = spread;
      if (state.lit[i] && L.prog < 1) L.prog = Math.min(1, L.prog + dt / (reduce ? 0.45 : 2.4));
      L.glyphG.quaternion.copy(camera.quaternion);
      updateWord(L);
    });

    // camera lift during the ascent
    const a = state.ascendT >= 0 ? t - state.ascendT : -1;
    // after the grab the camera tilts up with the dragon to the opening clouds and the moon, then settles back
    let liftT = 0;
    const ga = orb.grabT >= 0 ? t - orb.grabT : -1;
    if (a >= 0 && ga >= 0 && state.mode === 'room') liftT = reduce ? (ga < 8.5 ? 1 : 0) : smooth(0.3, 2.5, ga) * (1 - smooth(ASC_END - 2.3, ASC_END, ga));
    if (reduce) cam.lift = liftT; else cam.lift += (liftT - cam.lift) * Math.min(1, dt * 3);
    if (ga > ASC_END + 0.5) state.ascendT = -1;
    updateIntro(dt, t);
    if (intro.state === 'playing' && intro.kind !== 'reduce') introCamera(t); else updateCamera(dt, t);
    // glyphs step back while the camera lifts and in the section close-up; cords fade in the phone section view
    const gf = state.mode === 'section' ? 0.3 : 1 - cam.lift;
    glyphFade.value += (gf - glyphFade.value) * (reduce ? 1 : Math.min(1, dt * 4));
    const cf = (state.mode === 'section' && isTall()) ? 0 : 0.8;
    cordMat.opacity += (cf - cordMat.opacity) * (reduce ? 1 : Math.min(1, dt * 3));
    cordMat.visible = cordMat.opacity > 0.01;

    updateDragon(dt, t);
    // (5の7) not after the sho opening: with the near body cut away the smear was left as rows of grey triangles
    if (intro.state === 'playing' && intro.kind === 'full' && !intro.ink) drawSmear(dt);

    // lighting by touch (only when the visitor is steering)
    if (state.mode === 'room' && performance.now() - state.lastInput < 3000) {
      lamps.forEach((L, i) => { if (!state.lit[i] && spineDist(L.world) < TOUCH_R) light(i, 'dragon'); });
    }

    // ink trail
    const sp = D.speed;
    const skyNow = finSky();   // (w52) owner: the smoke round the flying dragon looked bad in the sky
    inkAcc = skyNow ? 0 : inkAcc + dt * ((reduce ? 5 : 20) + sp * (reduce ? 0.8 : 8));
    while (inkAcc >= 1) {
      inkAcc -= 1;
      const i = Math.min(N - 2, Math.floor(Math.pow(R0(), 1.5) * N * 0.85));
      rndUnit(_v);
      const r = body.r[i];
      if (intro.drive && (Pd[i].y < 0.15 || Pd[i].distanceToSquared(cam.pos) < 4)) continue;
      if (intro.ink && intro.state === 'playing' && intro.T < (intro.kind === 'full' ? 3.6 : 2.6)) continue;   // (5の7 追記) was intro.t (undefined: never skipped)   // (5の7) the body streaming at the lens left a still column of ink
      spawnInk(Pd[i].x + _v.x * r * 0.7, Pd[i].y + _v.y * r * 0.7, Pd[i].z + _v.z * r * 0.7,
        _v.x * 0.25, _v.y * 0.2, _v.z * 0.25, (0.18 + R0() * 0.28) * (0.6 + r * 2.4), 1.8 + R0() * 1.6);
    }
    if (!reduce && sp > 8.5 && !intro.drive && !skyNow) {
      const n = Math.floor((sp - 8.5) * 0.7 * dt * 60 * 0.25 + R0());
      for (let k = 0; k < n; k++) {
        rndUnit(_v);
        spawnInk(P[0].x, P[0].y, P[0].z, _v.x * sp * 0.35 - D.vel.x * 0.1, _v.y * sp * 0.25, _v.z * sp * 0.35 - D.vel.z * 0.1, 0.07 + R0() * 0.1, 0.8 + R0() * 0.6);
      }
    }
    const now = performance.now();
    if (sp > 9 && sp - D.slow > 3.5 && now - D.lastFlick > 650 && !intro.drive) {
      D.lastFlick = now;
      sound.flick(screenPan(P[0]));
      if (!reduce && !skyNow) for (let k = 0; k < 26; k++) {
        rndUnit(_v);
        spawnInk(P[0].x, P[0].y, P[0].z, _v.x * 4, _v.y * 3, _v.z * 4, 0.06 + R0() * 0.14, 0.7 + R0() * 0.6);
      }
    }
    trailMat.uniforms.uGrow.value = reduce ? 1.2 : 2.2;
    updateInk(dt);

    // (5の5) the orb: sparks fly in from the four lanterns, fuse, the dragon takes it under the chin; then the moon
    if (orb.g.visible) {
      const oa = state.ascendT >= 0 ? t - state.ascendT : 9;
      void oa;
      // (墨龍 11) held in head space, so it follows the head's turn and its 2x size (the old world offset of 0.55 / -0.42 DS
      // was tuned for the 1x head and sat inside the 2x head's mouth, glowing through the teeth)
      if (orb.grabT >= 0) {
        // (墨龍 12) in front of the open mouth: midway between the upper lip tip and the lower jaw tip, ahead of the teeth
        jaw.updateMatrix(); orb.p.set(0, 0.05, 0.75).applyMatrix4(jaw.matrix);
        orb.p.y = (orb.p.y - 0.02) * 0.5; orb.p.z = (orb.p.z + 0.86) * 0.5 + MOUTH_AHEAD;
        head.updateMatrixWorld(true); head.localToWorld(orb.p);
      }
      let arrived = reduce ? 1 : 0;
      if (ORB_N && orb.pts.visible) {
        const pa = orb.pts.geometry.attributes.position;
        for (let k = 0; k < ORB_N; k++) {
          const S = orb.src[k], u = Math.min(1, Math.max(0, (oa - S.d) / 1.05)), e = u * u * (3 - 2 * u);
          _v.lerpVectors(S.p, orb.p, e).addScaledVector(S.bulge, Math.sin(e * Math.PI) * (1 - e));
          if (u >= 1) { arrived++; _v.copy(orb.p).add(_w.set(Math.sin(t * 7 + k), Math.cos(t * 5 + k * 1.3), Math.sin(t * 6 + k * 0.7)).multiplyScalar(0.12)); }
          pa.setXYZ(k, _v.x, _v.y, _v.z);
        }
        pa.needsUpdate = true;
        arrived /= ORB_N;
        if (orb.grabT >= 0 && t - orb.grabT > 0.4) orb.pts.visible = false;
      }
      void arrived;
      // (墨龍 12) the fireball grows as the ribbons arrive, shrinks hot and white while it charges, and is gone in the strike
      const gg = t - orb.grabT;
      const kk = reduce ? smooth(0, 1.2, gg) * (1 - smooth(1.6, 2.6, gg)) : smooth(2.2, 4.6, gg);
      // then it is launched: a giant ball of fire climbs into the night and bursts like a firework (本人の案 2026-12-11)
      const ch = reduce ? 0 : smooth(FIN_CH, FIN_LA, gg) * (1 - smooth(FIN_LA, FIN_LA + 0.2, gg));
      const fly = reduce ? 0 : smooth(FIN_LA, FIN_LA + 0.2, gg), gone = reduce ? 0 : smooth(FIN_BURST, FIN_BURST + 0.08, gg);
      const pop = reduce ? -1 : gg - FIN_BURST - FIN_WO;
      orb.k = kk * (1 - gone);
      // (w8) the charge swells it and every heartbeat throbs it; the shimmer quickens to a buzz
      const pulse = (1 + (0.05 + 0.1 * ch) * Math.sin(t * (5.2 + 30 * ch))) * (1 + 0.3 * FIN.pulse);
      const imp = reduce ? 0 : smooth(FIN_BURST - FIN_IMP, FIN_BURST - 0.03, gg) * (1 - gone);
      const big = (1 + 0.9 * ch) * (1 + 0.5 * fly) * (1 - 0.72 * imp) * (1 + 0.12 * imp * Math.sin(t * 90));
      orb.g.position.copy(gg >= FIN_LA && !reduce ? FIN.ballP : orb.p);
      orb.core.scale.setScalar((0.2 + 1.2 * kk) * big * pulse * (1 - gone) * (1 - smooth(0.02, 0.12, imp)) * DS);
      orb.halo.scale.setScalar((0.5 + 3.2 * kk) * (1 + 0.6 * ch) * big * pulse * (1 - gone) * DS);
      orb.ring.material.opacity = 0;
      orb.halo.material.opacity = Math.min(1, (0.4 + 0.4 * kk + 0.2 * ch) * (1 - 0.6 * imp) * (1 - gone));
      // (w24) the husk replaces the core: shrinks with the implosion, then swells cracking until the second hit
      if (FIN.sh) {
        const sOn = !reduce && gg >= FIN_BURST - FIN_IMP && gg < FIN_BURST + FIN_WO, s0 = 2.1 * 0.24 * DS;
        FIN.sh.visible = sOn;
        if (sOn) {
          const pb = gg >= FIN_BURST ? smooth(0, FIN_WO, gg - FIN_BURST) : -1;
          const sc = pb < 0 ? s0 * (1 - 0.72 * imp) * (1 + 0.04 * imp * Math.sin(t * 90)) : s0 * (0.28 + 0.8 * pb * pb) * (1 + 0.03 * Math.sin(t * 70));
          FIN.sh.scale.setScalar(sc); FIN.sh.position.copy(FIN.ballP); FIN.sh.rotation.y = t * 0.3;
          FIN.shU.uCk.value = pb < 0 ? 0.12 + 0.38 * imp : 0.5 + 0.5 * pb; FIN.shU.uT.value = t;
        }
      }
      if (pop >= 0) {
        // the burst: a white core that blinks out inside a bloom wider than the sky
        orb.core.scale.setScalar(0.0001);   // (w28)
        orb.halo.scale.setScalar((16 + 26 * (1 - Math.exp(-pop * 6))) * DS);
        orb.halo.material.opacity = 0;   // (w28)
      }
      if (gg > (reduce ? 3 : FIN_BURST + FIN_WO + 1.4)) orb.g.visible = false;
    }
    finUpdate(dt, t); finClouds(t);
    const moonK = orb.grabT >= 0 ? (reduce ? 1 : (FIN.popped ? 1 - Math.exp(-Math.max(0, t - orb.grabT - FIN_BURST - FIN_WO - 0.14) * 4) : 0)) : 0;
    sky.material.uniforms.uMoon.value = moonK;
    sky.material.uniforms.uMoonDisc.value = orb.grabT >= 0 ? (reduce ? moonK : (FIN.popped || sky.material.uniforms.uCloud.value > 0.98 ? 1 : 0)) : 0;   // (w45) behind the clouds all along
    U.uFogCol.value.lerpColors(fogDark, fogMoon, moonK); scene.fog.color.copy(U.uFogCol.value);
    sky.material.uniforms.uHor.value.lerpColors(horDark, horMoon, moonK);
    if (FIN.moonDir && FIN.moonDir.lengthSq()) {
      // (w47) as the camera comes down, the moon follows down and shrinks into the upper sky of the room frame, whole
      const gm = orb.grabT >= 0 ? t - orb.grabT : 0, mk = reduce ? 1 : smooth(FIN_BURST + 5.0, ASC_END + 0.4, gm);
      const vh = THREE.MathUtils.degToRad(LY.fov / 2), hh = Math.atan(Math.tan(vh) * camera.aspect), mR = Math.min(0.22 * vh, 0.32 * hh);
      FIN.mCur.subVectors(FIN.rT, FIN.rP).normalize();
      const maz = Math.atan2(FIN.mCur.x, -FIN.mCur.z), mel = Math.asin(Math.max(-1, Math.min(1, FIN.mCur.y))) + vh - mR - 0.06 * vh;
      FIN.mHome.set(Math.sin(maz) * Math.cos(mel), Math.sin(mel), -Math.cos(maz) * Math.cos(mel));
      sky.material.uniforms.uMoonDir.value.copy(FIN.moonDir).lerp(FIN.mHome, mk).normalize();
      sky.material.uniforms.uMoonBig.value = 5.2 + (mR / 0.052 - 5.2) * mk;
    }
    sky.position.copy(camera.position);

    // mist drift
    mists.forEach((m) => {
      if (!reduce) { m.position.x += m.userData.v * dt; if (m.position.x > 30) m.position.x = -30; }
      m.quaternion.copy(camera.quaternion);
    });

    // water wake
    const wk = water.material.uniforms.uWake.value;
    wk.set(P[0].x, P[0].z, (intro.drive && P[0].y < 0) ? 0 : Math.max(0, 1 - P[0].y / 3.2) * Math.min(1, sp / 6));

    // overlay lamp buttons follow the lanterns on screen
    if (state.entered && state.mode === 'room') {
      lamps.forEach((L, i) => {
        lampTop.copy(L.home).y += 0.85; lampTop.project(camera);
        glyphCenter(L.home, lampBot); lampBot.y -= LY.glyph * 0.5;
        lampBot.project(camera);
        lampScreen.copy(L.home).project(camera);
        const vis = lampScreen.z < 1 && Math.abs(lampScreen.x) < 1.2 && Math.abs(lampScreen.y) < 1.2;
        const y0 = (-lampTop.y * 0.5 + 0.5) * innerHeight, y1 = (-lampBot.y * 0.5 + 0.5) * innerHeight;
        const hgt = Math.max(60, y1 - y0), wid = Math.max(54, hgt * (isTall() ? 0.6 : 0.5));
        const x = (lampScreen.x * 0.5 + 0.5) * innerWidth - wid / 2;
        const bc = btnCache[i], b = lampBtns[i];
        if (Math.abs(bc.x - x) > 0.5 || Math.abs(bc.y - y0) > 0.5 || Math.abs(bc.h - hgt) > 0.5) {
          b.style.transform = `translate(${x.toFixed(1)}px,${y0.toFixed(1)}px)`;
          b.style.width = wid.toFixed(0) + 'px'; b.style.height = hgt.toFixed(0) + 'px';
          bc.x = x; bc.y = y0; bc.h = hgt;
        }
        if (bc.vis !== vis) { b.style.visibility = vis ? '' : 'hidden'; bc.vis = vis; }
      });
    }

    sound.dragon(state.entered ? sp : 0, screenPan(P[0]));
    if (state.orbited && !state.hintGone && !state.hintTimer && state.lit.some(Boolean)) state.hintTimer = setTimeout(hideHint, 4000);
  }

  // compile the backlight's shader now (it is hidden until the lunge; compiling on first show would stall a frame)
  // compileAsync lets the driver build the programs off the main thread (KHR_parallel_shader_compile) while the brush runs
  // the mirror pass renders into a target, which three builds as separate program variants (no tone mapping): warm both
  // (軽く w76) reduced motion keeps w75's path (the full body program built at boot): there the room comes at once, with
  // no opening to hide the background build behind (kenshou16)
  const splitBody = !reduce;
  if (renderer.compileAsync && !splitBody) {
    body.mesh.material = bodyMat; bodyNewReady = true;
    const pMain = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(water.getRenderTarget()); water.visible = false;
    const pRT = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null); water.visible = true;
    await Promise.all([pMain, pRT]);
  } else if (renderer.compileAsync) {
    // (軽く w76) the room's body program (both variants) starts building first, on a stand-in copy of the body, so the
    // driver builds it alongside the rest; boot waits only for the others (see bodyMatOld). Started early so it is ready
    // before the opening's last warm-up window: the room's first draw with it is that warm-up, not a stall at the lift
    const bodyStandIn = new THREE.Mesh(body.mesh.geometry, bodyMat); bodyStandIn.frustumCulled = false;
    body.mesh.parent.add(bodyStandIn);
    const qMain = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(water.getRenderTarget()); water.visible = false;
    const qRT = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null); water.visible = true;
    bodyStandIn.removeFromParent();
    const pMain = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(water.getRenderTarget()); water.visible = false;
    const pRT = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null); water.visible = true;
    await Promise.all([pMain, pRT]);
    // its uniform table is read now (as the boot warm-up did for every program in w75), not on the room's first frame
    const useNew = () => { for (const p of renderer.info.programs) p.getUniforms(); body.mesh.material = bodyMat; bodyNewReady = true; };
    Promise.all([qMain, qRT]).then(useNew, useNew);
  } else { body.mesh.material = bodyMat; renderer.compile(scene, camera); bodyNewReady = true; }
  glowMesh.visible = false; wake.mesh.visible = false;
  let roomWarmed = false;   // (sho-proto) see the hold at the top of frame()
  function frame(nowMs) {
    raf = requestAnimationFrame(frame);
    if (window.__ryuFreeze) { last = nowMs; return; }   // test hook: hold the clock so a screenshot shows an exact time
    // let exactly one room frame through once the room is ready and the opening says the brush is held still ('warm'),
    // so its first-frame costs (lazy 2D textures, first draws) land there instead of on the first transition frame (SPEC 15)
    if (window.__shoHoldRoom && !(!roomWarmed && window.__ryuReady && bodyNewReady && window.__shoHoldRoom === 'warm' && (roomWarmed = true))) { last = nowMs; return; }   // sho-proto: otherwise no room frames under the paper while the brush writes
    const raw = (nowMs - last) / 1000; last = nowMs;
    if (raw > 0 && raw < 1) fps += (1 / raw - fps) * 0.05;
    const dt = Math.min(Math.max(raw, 0), 1 / 20) * (FIN.ts || 1);   // (w9) slow motion at the finale's burst
    if (dt <= 0) return;
    U.uTime.value += dt;
    try {
      step(dt, U.uTime.value);
      if (window.__labNoCurtain) { window.__labCurtain = +dimEl.style.opacity || 0; dimEl.style.opacity = '0'; }   // (頭と口 ⓪, test only) frames without the curtain
      renderer.render(scene, camera);
      if (window.__labLog && intro.state === 'playing') window.__labLog.push(labRec());   // (頭と口 ⓪, test only)
    } catch (e) {
      cancelAnimationFrame(raf);
      console.warn('[ryu] frame failed', e);
      fail('3D表示でエラーが起きたため、一覧を表示しています。ここから各作品へ進めます。');
    }
  }

  await __Y('resize / prefs');
  // ---------------------------------------------------------------- resize / prefs
  function resize() {
    const tall = isTall();
    LY = tall ? LAYOUTS.tall : LAYOUTS.wide;
    renderer.setPixelRatio(capDpr());
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = LY.fov;
    camera.updateProjectionMatrix();
    const [w, h] = reflSize();
    water.getRenderTarget().setSize(w, h);
    U.uPx.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    placeLamps();
    cam.el = Math.max(ELMIN, Math.min(ELMAX, cam.el));
  }
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 100); });
  resize();
  rmq.addEventListener && rmq.addEventListener('change', (e) => {
    reduce = e.matches;
    lamps.forEach((L) => { L.drawn = -1; });
  });

  await __Y('gate');
  // ---------------------------------------------------------------- gate
  const coarseHint = '指で龍を導く　・　下の水面をなぞると見回せる　・　灯籠に触れて灯をともす';
  const mouseHint = 'マウスで龍を導く　・　ドラッグで見回す　・　灯籠に触れて灯をともす';
  hint.innerHTML = (coarse ? coarseHint : mouseHint).split('・').map((p) => `<span class="hp">${p.trim()}</span>`).join('<span class="hs" aria-hidden="true">・</span>');
  hint.classList.add('gone');

  // A deep link (#kikaku etc.) becomes: room entry underneath, section on top, so "back" returns to the room.
  const initialId = location.hash.replace('#', '');
  if (SECTIONS.some((s) => s.id === initialId)) {
    history.replaceState(null, '', location.pathname + location.search);
    history.pushState({ ryuDepth: 1 }, '', '#' + initialId);
  }

  // input modality: focus is only moved programmatically for keyboard users (no stray focus ring after a mouse click)
  let kbdNav = false;
  addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey) kbdNav = true; }, true);
  addEventListener('pointerdown', () => { kbdNav = false; }, true);
  async function enter(withSound, viaKey = false, forceIntro = null) {
    if (state.entered) return;
    state.entered = true; state.mode = 'room';
    if (withSound) { await sound.enable(); }
    setSoundUI(sound.enabled);
    sndBtn.hidden = false;
    const id = location.hash.replace('#', '');
    const deep = SECTIONS.some((s) => s.id === id);
    gate.inert = true;
    if (deep || forceIntro === false) {
      // deep links (and the debug path) skip the opening
      gate.classList.add('out');
      setTimeout(() => { gate.hidden = true; }, reduce ? 0 : 1300);
      room.inert = false;
      startFly(reduce ? 0 : 2.6, 1.2);
      sound.breath(2.2);
      setTimeout(() => { if (!state.hintGone) hint.classList.remove('gone'); }, reduce ? 0 : 1600);
    } else {
      gate.classList.add('out'); gate.hidden = true;   // hard cut into the opening
      intro.ink = forceIntro === 'ink' && pickIntro() !== 'reduce';
      intro.focusLamp = !!viaKey;
      startIntro(intro.ink ? pickIntro() : forceIntro ? (reduce ? 'reduce' : 'full') : pickIntro());
    }
    if (deep) route();
    else if (viaKey && intro.state !== 'playing') setTimeout(() => { if (state.mode === 'room' && !room.inert) lampBtns[0].focus({ preventScroll: true }); }, 50);
  }
  document.querySelectorAll('.enter').forEach((b) => b.addEventListener('click', (e) => {
    // detail === 0: activated with Enter/Space (a mouse or touch click reports detail >= 1)
    enter(b.dataset.sound === '1', e.detail === 0);
  }));

  await __Y('debug hook');
  // ---------------------------------------------------------------- debug hook
  // (sho-proto) where the ink must go: the intro camera's screen point of the burst, and the dragon's spine on screen
  const _pj = new THREE.Vector3(), _pr = new THREE.Vector3();
  const toCss = (v) => [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, v.z];
  // ---------------------------------------------------------------- (頭と口 ⓪, test only) the head workbench
  // ids are written raw (0 / 0.5 / 1 per channel, no colour conversion), so a mask pixel maps back to its part exactly
  const LAB_ID = { bg: [0, 0, 0], skin: [1, 0, 0], brow: [1, 0.5, 0], nostril: [1, 1, 0], eye: [0, 1, 0], horn: [0, 1, 1], hair: [0, 0, 1],
    mane: [1, 0, 1], tooth: [1, 1, 1], sac: [0.5, 0, 0], sacLip: [0.5, 0.5, 0], sacThroat: [0, 0, 0.5], tongue: [0, 0.5, 0] };
  const labV = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], labQ = new THREE.Quaternion();
  const underHead = (o) => { for (let p = o; p; p = p.parent) if (p === head) return true; return false; };
  function labId(o) {   // which part a mesh is, for the mask (parts added by the rework set o.userData.labId themselves)
    if (o.userData.labId) return o.userData.labId;
    const m = o.material;
    if (m === eyeMat) return 'eye';
    if (m === toothMat) return 'tooth';
    if (m === antlerMat) return 'horn';
    if (m === maneMat) return 'mane';
    if (m === hairMat) return 'hair';
    if (m === headMat || (m === plainMat && underHead(o))) return 'skin';
    return 'bg';
  }
  function labRec() {   // one line of the per-frame log
    head.updateMatrixWorld(true);
    const hc = head.getWorldPosition(labV[0]), c = head.worldToLocal(labV[1].copy(camera.position));
    const s = toCss(labV[2].copy(hc).project(camera));
    const fw = labV[2].set(0, 0, 1).applyQuaternion(head.getWorldQuaternion(labQ)), to = labV[3].subVectors(camera.position, hc).normalize();
    const r = (x, k = 1000) => Math.round(x * k) / k;
    return { T: r(intro.T), camZ: r(c.z), curtain: r(window.__labNoCurtain ? window.__labCurtain || 0 : +dimEl.style.opacity || 0), hx: r(s[0], 10), hy: r(s[1], 10),
      tilt: r((Math.asin(fw.y) - Math.asin(to.y)) * 180 / Math.PI, 10), jaw: r(jaw.rotation.x), ev: window.__labEv ?? null };
  }
  let labBasic = null;
  function labIdMat(rgb, src) {   // flat id colour for meshes without the id switch (room, water, gullet...)
    labBasic = labBasic || new Map();
    // (kenshou ⓪ F2) cull and depth exactly as the real material, or the mask shows faces the frame never draws
    const side = src ? src.side : THREE.DoubleSide, dw = src ? src.depthWrite : true, dt = src ? src.depthTest : true;
    const k = rgb.join(',') + '|' + side + dw + dt;
    if (!labBasic.has(k)) labBasic.set(k, new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3(...rgb) } }, side, depthWrite: dw, depthTest: dt,
      vertexShader: '#include <common>\nvoid main() { vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }',
      fragmentShader: 'uniform vec3 uC; void main() { gl_FragColor = vec4(uC, 1.0); }' }));
    return labBasic.get(k);
  }
  const labTagged = new Set();
  function labPrep() {   // give every head part's ShaderMaterial the id switch (most already have it through inkMat)
    scene.traverse((o) => {
      const m = o.isMesh && o.material;
      if (!m || !m.isShaderMaterial || m.uniforms.uIdCol || labTagged.has(m) || labId(o) === 'bg') return;
      labTagged.add(m);
      if (m.fragmentShader.includes('void main() {')) idTag(m);
    });
  }
  const lab = {
    ids: LAB_ID,
    // step the opening to intro time T in 1/60 s frames (the clock is held), so every pose is the same at every run
    at(T) {
      if (intro.state !== 'playing') return { ok: false, state: intro.state };
      window.__ryuFreeze = true;
      const t = intro.t0 + T;
      // (kenshou ⓪ F1) a pose() rolls camera.up; the opening's lookAt never sets it, so put it back and re-aim the camera
      camera.up.set(0, 1, 0); camera.position.copy(cam.pos); camera.lookAt(cam.tgt); camera.updateMatrixWorld();
      while (U.uTime.value < t - 1e-6 && intro.state === 'playing') { const d = Math.min(1 / 60, t - U.uTime.value); U.uTime.value += d; step(d, U.uTime.value); }
      if (window.__labNoCurtain) { window.__labCurtain = +dimEl.style.opacity || 0; dimEl.style.opacity = '0'; }
      return { ok: intro.state === 'playing', rec: labRec() };
    },
    hold(on) { window.__ryuFreeze = !!on; },
    // (頭と口 ② l.235) the room-light poses: the opening's own lights on the head (rim charge, lens light) off
    roomLight() { INTRO_K.value = 0; INTRO_F.value = 0; },
    // (頭と口 ②) a still pose: the hair chains are rebuilt from their roots (they trail where the jaw was a frame ago)
    jaw(v) { window.__labJaw = v; if (v != null) { jaw.rotation.x = v; sacUpdate(); head.updateMatrixWorld(true); HEAD_INV.value.copy(head.matrixWorld).invert(); for (const h of hairs) { h.ch.init = false; for (let k = 0; k < 12; k++) hairStep(h, hairT); } } },
    // camera at a fixed pose around the head (local units, so the head's swell is followed): 'front' | 'q45' | 'side' | 'mouth'
    pose(kind, dist = 1.5) {
      head.updateMatrixWorld(true);
      const a = kind === 'q45' ? Math.PI / 4 : kind === 'side' ? Math.PI / 2 : 0;
      const loc = kind === 'mouth' ? labV[0].set(0, -0.03, 1.05) : labV[0].set(Math.sin(a) * dist, 0.25, 0.35 + Math.cos(a) * dist);
      const tgt = head.localToWorld(labV[1].set(0, -0.02, kind === 'mouth' ? 0.2 : 0.35));
      camera.position.copy(head.localToWorld(loc));
      camera.up.copy(labV[2].set(0, 1, 0).applyQuaternion(head.getWorldQuaternion(labQ)));
      camera.lookAt(tgt); camera.updateMatrixWorld();
      return labRec();
    },
    shot() { renderer.render(scene, camera); return canvas.toDataURL('image/png'); },
    // the mask of the frame as it stands: head parts in their id colours, everything else bg
    mask() {
      labPrep();
      const sw = [], hid = [], bgS = scene.background; scene.background = null;
      const cc = new THREE.Color(); renderer.getClearColor(cc); const ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 1);
      scene.traverse((o) => {
        if (o.isSprite || o.isPoints || o.isLine) { if (o.visible) { hid.push(o); o.visible = false; } return; }
        if (!o.isMesh) return;
        const rgb = LAB_ID[labId(o)];
        sw.push([o, o.material, o.onBeforeRender]);
        if (o.material.uniforms && o.material.uniforms.uIdCol) o.onBeforeRender = (r, s, c, g, m) => { m.uniforms.uIdCol.value.setRGB(...rgb); m.uniformsNeedUpdate = true; };
        else { o.material = labIdMat(rgb, Array.isArray(o.material) ? null : o.material); o.onBeforeRender = () => {}; }
      });
      ID_MODE.value = 1;
      try { renderer.render(scene, camera); return canvas.toDataURL('image/png'); }
      finally {
        ID_MODE.value = 0;
        for (const [o, m, f] of sw) { o.material = m; o.onBeforeRender = f; }
        for (const o of hid) o.visible = true;
        scene.background = bgS; renderer.setClearColor(cc, ca);
      }
    },
    // the real frame with only the head parts lifted by +0.2: where it equals shot(), no head part was really drawn
    // (the exact check of "the mask says skin but the frame shows what is behind")
    probe() {
      labPrep();
      const sw = [], cl = [];
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const part = labId(o) !== 'bg';
        if (o.material.uniforms && o.material.uniforms.uIdCol) {   // uIdCol.r = 1 lifts, 0 leaves (shared materials: per object)
          sw.push([o, o.onBeforeRender]);
          o.onBeforeRender = (r, s, c, g, m) => { m.uniforms.uIdCol.value.setRGB(part ? 1 : 0, 0, 0); m.uniformsNeedUpdate = true; };
        } else if (part) {
          const c = o.material.clone(); if (c.color) c.color.addScalar(0.2); if (c.emissive) c.emissive.addScalar(0.2);
          cl.push([o, o.material]); o.material = c;
        }
      });
      ID_MODE.value = 2;
      try { renderer.render(scene, camera); return canvas.toDataURL('image/png'); }
      finally {
        ID_MODE.value = 0;
        for (const [o, f] of sw) o.onBeforeRender = f;
        for (const [o, m] of cl) { o.material.dispose(); o.material = m; }
      }
    },
    // the same frame with the head hidden
    noHead() {   // every labelled part hidden (whiskers and beard hang on the body, not the head)
      const hid = [];
      scene.traverse((o) => { if (o.isMesh && o.visible && labId(o) !== 'bg') { hid.push(o); } });
      for (const o of hid) o.visible = false;
      try { return lab.shot(); } finally { for (const o of hid) o.visible = true; }
    },
  };

  window.__ryu = {
    lab,
    introTimes: { burst: { full: 0.8, short: 0.35 }, len: INTRO_LEN },
    inkAim() {
      const tall = isTall();
      const c = new THREE.Vector3(LY.T0.x, 0, LY.T0.z), eye = c.clone().add(new THREE.Vector3(0, tall ? 2.4 : 2.2, tall ? 9 : 8));
      const tg = c.clone().add(new THREE.Vector3(0, tall ? 1.3 : 0.9, 0));
      const cam2 = camera.clone(); cam2.aspect = innerWidth / innerHeight; cam2.updateProjectionMatrix();
      cam2.position.copy(eye); cam2.lookAt(tg); cam2.updateMatrixWorld();
      // (5の5) the full intro's dragon comes out where the camera's axis meets the water (see buildIntro): the centre
      if (pickIntro() === 'full') {
        const f = tg.clone().sub(eye).normalize(), b = eye.clone().addScaledVector(f, eye.y / Math.max(0.05, -f.y));
        c.copy(b).setY(0);
      }
      const p = toCss(c.clone().project(cam2)), q = toCss(c.clone().add(new THREE.Vector3(1, 0, 0)).project(cam2));
      return { x: p[0], y: p[1], unit: Math.abs(q[0] - p[0]) };
    },
    spinePx(step = 2) {
      camera.updateMatrixWorld();
      const out = [];
      for (let i = 0; i < N; i += step) {
        _pj.copy(P[i]).project(camera); if (_pj.z > 1) continue;
        _pr.copy(P[i]).addScaledVector(camera.up, body.r[i]).project(camera);   // (墨龍 6) the live radius (it blends after the opening)
        const a = toCss(_pj), b = toCss(_pr);
        out.push([a[0], a[1], Math.hypot(b[0] - a[0], b[1] - a[1])]);
      }
      return out;
    },
    get lit() { return state.lit.slice(); },
    get section() { return state.section >= 0 ? SECTIONS[state.section].id : null; },
    get mode() { return state.mode; },
    get audio() { return { state: sound.state, enabled: sound.enabled, built: !!sound.ctx, liveVoices: sound.voices, nodes: sound.nodeNames(), lastEvents: sound.lastEvents.slice(), peakDb: sound.peakDb() }; },
    get fps() { return Math.round(fps * 10) / 10; },
    get dpr() { return renderer.getPixelRatio(); },
    get cam() { const r = (v) => [v.x, v.y, v.z].map((x) => Math.round(x * 100) / 100); return { pos: r(cam.pos), tgt: r(cam.tgt), lift: Math.round(cam.lift * 100) / 100, fly: !!cam.fly }; },
    get reduce() { return reduce; },
    get ascended() { return state.ascended; },
    get dragonSpeed() { return Math.round(D.speed * 100) / 100; },
    get counts() { return { spine: N, trail: TR, glyph: Q.glyphN, orb: ORB_N, reflScale: Q.refl, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
    enter: (withSound = false, viaKey = false, how = null) => enter(withSound, viaKey, how === 'ink' ? 'ink' : null),
    get intro() { return { state: intro.state, t: Math.round(intro.T * 100) / 100, skipped: intro.skipped, kind: intro.kind }; },
    // replays the full opening (ignores the visit flag); from the gate it enters first
    playIntro(withSound = false) {
      if (!state.entered) return enter(withSound, false, true);
      if (state.mode !== 'room') return false;
      startIntro(reduce ? 'reduce' : 'full');
      return true;
    },
    _liftUp: LIFT_UP,
    roomPose() { orbitPose(desiredPos, desiredTgt, U.uTime.value); const r = (v) => [v.x, v.y, v.z].map((x) => Math.round(x * 100) / 100); return { pos: r(desiredPos), tgt: r(desiredTgt) }; },
    lightAll() { [0, 1, 2, 3].forEach((i, k) => setTimeout(() => light(i, 'debug'), k * 250)); },
    light: (i) => light(i, 'debug'),
    // closest gap between the lens and the body surface (world units; < 0 means the camera is inside the body)
    camClear() { let mn = Infinity; for (let i = 0; i < N; i++) mn = Math.min(mn, Pd[i].distanceTo(camera.position) - body.r[i]); return Math.round(mn * 100) / 100; },
    inkCover() {   // share of the lens-ink canvas that is clearly inked right now
      if (!splat || !splat.on) return 0;
      const gl = splat.gl, w = splatCv.width, h = splatCv.height, px = new Uint8Array(w * h * 4);
      splat.draw(intro.T - SPLAT_T, FLARE.value); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let c = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 77) c++;
      return Math.round(c / (w * h) * 1000) / 1000;
    },
    headFrac() {
      // projected extent of every vertex of the head meshes (skull, jaw, brow, horns), as a fraction of the frame
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const v = new THREE.Vector3();
      head.updateMatrixWorld(true);
      head.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        const pa = o.geometry.attributes.position;
        for (let k = 0; k < pa.count; k++) {
          v.fromBufferAttribute(pa, k).applyMatrix4(o.matrixWorld).project(camera);
          if (v.z > 1) continue;
          x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
        }
      });
      // the on-screen part of the head's box (0 when the head is wholly out of frame)
      x0 = Math.max(-1, x0); x1 = Math.min(1, x1); y0 = Math.max(-1, y0); y1 = Math.min(1, y1);
      const on = x1 > x0 && y1 > y0, w = on ? (x1 - x0) / 2 : 0, h = on ? (y1 - y0) / 2 : 0;
      return { w: Math.round(w * 1000) / 1000, h: Math.round(h * 1000) / 1000 };
    },
    // (5の5) the seal is gone: kept so old checks read 'nothing there'
    sealBox() { return null; },
    // orb state and its screen position (CSS px); the moon amount
    orbState() {
      _v.copy(orb.p).project(camera);
      return { visible: orb.g.visible, grabbed: orb.grabT >= 0, k: orb.k, x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight,
        headDist: head.position.distanceTo(orb.p), moon: sky.material.uniforms.uMoon.value, fog: '#' + U.uFogCol.value.getHexString() };
    },
    // screen rects (CSS px) of each formed glyph's particles and each lantern body (paper, caps, tassel)
    layoutBoxes() {
      const v = new THREE.Vector3(), toPx = (x0, y0, x1, y1) => ({ l: (x0 * 0.5 + 0.5) * innerWidth, r: (x1 * 0.5 + 0.5) * innerWidth, t: (-y1 * 0.5 + 0.5) * innerHeight, b: (-y0 * 0.5 + 0.5) * innerHeight });
      scene.updateMatrixWorld(true);
      const glyph = lamps.map((L) => {
        if (!L.glyph) return null;
        const pa = L.glyph.geometry.attributes.position; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (let k = 0; k < pa.count; k++) { v.fromBufferAttribute(pa, k).applyMatrix4(L.glyph.matrixWorld).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        return toPx(x0, y0, x1, y1);
      });
      const lamp = lamps.map((L) => {
        const c = L.bodyG.getWorldPosition(new THREE.Vector3()); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (let k = 0; k < 8; k++) { v.set(c.x + (k & 1 ? 0.56 : -0.56), c.y + (k & 2 ? 0.78 : -LAMP_BOTTOM), c.z + (k & 4 ? 0.56 : -0.56)).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        return toPx(x0, y0, x1, y1);
      });
      return { glyph, lamp };
    },
    lampsInView() {
      return lamps.map((L) => { _v.copy(L.home).project(camera); return _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1; });
    },
    // render now and read back canvas pixels under a CSS rect; returns the brightest pixel (sRGB 0-255)
    readMax(x, y, w, h) {
      renderer.render(scene, camera);
      const gl = renderer.getContext(), k = canvas.width / canvas.clientWidth;
      const X = Math.max(0, Math.floor(x * k)), W = Math.max(1, Math.floor(w * k)), H = Math.max(1, Math.floor(h * k));
      const Y = Math.max(0, canvas.height - Math.floor((y + h) * k));
      const buf = new Uint8Array(W * H * 4);
      gl.readPixels(X, Y, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let best = [0, 0, 0], bl = -1;
      const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      for (let i = 0; i < buf.length; i += 4) { const l = 0.2126 * lin(buf[i]) + 0.7152 * lin(buf[i + 1]) + 0.0722 * lin(buf[i + 2]); if (l > bl) { bl = l; best = [buf[i], buf[i + 1], buf[i + 2]]; } }
      return { rgb: best, lum: Math.round(bl * 10000) / 10000 };
    },
    debugNearest() {
      let best = null;
      lamps.forEach((L, i) => {
        const dw = spineDist(L.world);
        if (!best || dw < best.distWorld) best = { i, distWorld: Math.round(dw * 1000) / 1000, distPx: ptr.has ? Math.round(lampPx(L)) : null, lit: state.lit[i], lock: D.lock };
      });
      return best;
    },
    go(id) {
      const run = () => { if (!id || id === 'room') backToRoom(); else navigate(id); };
      if (!state.entered) enter(false, false, false).then(run); else run();
    },
    sound,
  };

  // all set: show the gate over the living room
  // sho-proto: under the opening the gate is never shown (the opening calls enter); without it, the gate as in ryu-proto
  const underSho = !!(window.__sho && window.__sho.phase !== 'done');
  if (!underSho) { root.classList.remove('no-gl'); gate.hidden = false; }
  if (underSho) {
    // the first draw of each program / buffer / texture costs driver work (about 250 ms in one frame here);
    // spread it over separate tasks, one scene child at a time, so the brush above keeps its frame rate
    try {
      // (軽く w76) skip a program still building in the background (the room's body): asking it now would wait for the link
      for (const p of renderer.info.programs.slice()) { if (p.isReady && !p.isReady()) continue; p.getUniforms(); await __Y('warm program'); }
      const kids = scene.children.slice(), vis = kids.map((o) => o.visible), culled = [];
      scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
      for (let i = 0; i < kids.length; i++) {
        if (!vis[i]) continue;
        kids.forEach((o, j) => { o.visible = j === i; });
        renderer.render(scene, camera);
        await __Y('warm draw');
      }
      kids.forEach((o, j) => { o.visible = vis[j]; });
      culled.forEach(([o, f]) => { o.frustumCulled = f; });
      renderer.render(scene, camera);
      await __Y('warm all');
    } catch (e) { console.warn('[ryu] warm failed', e); }
  }
  raf = requestAnimationFrame(frame);
  if (!underSho) setTimeout(() => { const b = gate.querySelector('.enter'); if (b && !state.entered) b.focus({ preventScroll: true }); }, 60);
  __Y('end');
}
