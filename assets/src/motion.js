/* スクロールの演出（GSAP 3.15＋ScrollTrigger＋SplitText）と、墨のにじむカーソル（WebGL）。
   site.js のあとに読む。動きを減らす設定・GSAP が無いときは何もしない（site.js の素の演出のまま）。 */
(function(){
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;

  /* ---------- 墨のにじむカーソル（WebGL）：筆先の通った跡が和紙ににじんで、ゆっくり薄れる ---------- */
  (function(){
    if(reduce || !fine) return;
    var cv = document.createElement('canvas'); cv.id = 'ink'; cv.setAttribute('aria-hidden', 'true');
    var gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if(!gl) return;                                            // WebGL が無ければ site.js の細い跡のまま
    var old = document.getElementById('trail'); if(old) old.remove();
    document.body.appendChild(cv);
    var VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0,1);}';
    // にじみ：周りへ少し広がりながら薄れる＋筆の線を足す（線分の距離で）
    var FS_SIM = 'precision highp float;varying vec2 uv;uniform sampler2D prev;uniform vec2 px;uniform vec2 a;uniform vec2 b;uniform float w;uniform float amt;uniform float t;' +
      'float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}' +
      'void main(){float c=texture2D(prev,uv).r*.4;' +
      'vec2 j=vec2(h(uv*91.+t),h(uv*57.-t))-.5;' +
      'c+=(texture2D(prev,uv+vec2(px.x,0)+j*px).r+texture2D(prev,uv-vec2(px.x,0)+j*px).r+texture2D(prev,uv+vec2(0,px.y)-j*px).r+texture2D(prev,uv-vec2(0,px.y)-j*px).r)*.15;' +
      'c*=.955;' +
      'vec2 ab=b-a;float k=clamp(dot(uv-a,ab)/max(dot(ab,ab),1e-6),0.,1.);vec2 d=(uv-(a+ab*k))/px;float r=length(d);' +
      'c=max(c,amt*smoothstep(w,w*.35,r));gl_FragColor=vec4(c,0,0,1);}';
    // 描く：濃さを墨の色に。紙のすじで縁をかすれさせる
    var FS_OUT = 'precision highp float;varying vec2 uv;uniform sampler2D src;uniform vec2 res;' +
      'float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}' +
      'void main(){float c=texture2D(src,uv).r;vec2 g=uv*res;float fib=h(floor(g*vec2(.35,.12)+floor(g.yx*.02)))*.18+h(floor(g*.5))*.14;' +
      'float a=smoothstep(.06,.65,c-fib*.35)*.3;gl_FragColor=vec4(vec3(.106,.098,.086)*a,a);}';
    function sh(type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    function prog(fs){ var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('ink shader'); return p; }
    var sim, out;
    try{ sim = prog(FS_SIM); out = prog(FS_OUT); }catch(e){ cv.remove(); return; }
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    var W, H, S = 0.5, tex = [], fb = [], cur = 0;
    function target(){ var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return [t, f]; }
    function resize(){ cv.width = innerWidth; cv.height = innerHeight; W = Math.max(2, Math.round(innerWidth * S)); H = Math.max(2, Math.round(innerHeight * S));
      tex.forEach(function(t){ gl.deleteTexture(t); }); fb.forEach(function(f){ gl.deleteFramebuffer(f); });
      tex = []; fb = []; for(var i = 0; i < 2; i++){ var r = target(); tex.push(r[0]); fb.push(r[1]); } }
    resize(); addEventListener('resize', resize);
    var a = null, b = null, amt = 0, w = 3, live = 0, last = 0, heroEl = document.querySelector('.hero');
    addEventListener('pointermove', function(e){
      if(e.pointerType !== 'mouse') return;
      // 最初の画面では流体の墨（fluid.js）に任せる
      if(heroEl && !heroEl.classList.contains('no-fluid') && heroEl.querySelector('canvas.fluid') && e.clientY < heroEl.getBoundingClientRect().bottom){ b = null; return; }
      var p = [e.clientX / innerWidth, 1 - e.clientY / innerHeight], now = performance.now();
      var v = b ? Math.hypot((p[0] - b[0]) * innerWidth, (p[1] - b[1]) * innerHeight) / Math.max(8, now - last) : 0;
      a = (b && now - last < 120) ? b : p; b = p; last = now;   // 間があいたら線をつながない
      w = Math.max(1.4, 5.5 - v * 2.2) * (innerWidth / 1440 + .4);   // 速く動かすほど細く（筆の払い）
      amt = 1; live = 70; if(!running){ running = true; requestAnimationFrame(step); }
    }, { passive: true });
    var running = false, t0 = performance.now();
    function step(){
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.useProgram(sim); gl.viewport(0, 0, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb[1 - cur]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
      var lp = gl.getAttribLocation(sim, 'p'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1i(gl.getUniformLocation(sim, 'prev'), 0); gl.uniform2f(gl.getUniformLocation(sim, 'px'), 1 / W, 1 / H);
      gl.uniform2f(gl.getUniformLocation(sim, 'a'), (a || [-9, -9])[0], (a || [-9, -9])[1]); gl.uniform2f(gl.getUniformLocation(sim, 'b'), (b || [-9, -9])[0], (b || [-9, -9])[1]);
      gl.uniform1f(gl.getUniformLocation(sim, 'w'), w); gl.uniform1f(gl.getUniformLocation(sim, 'amt'), amt); gl.uniform1f(gl.getUniformLocation(sim, 't'), (performance.now() - t0) * .001);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); cur = 1 - cur; amt = 0; a = b;
      gl.useProgram(out); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
      gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
      var lo = gl.getAttribLocation(out, 'p'); gl.enableVertexAttribArray(lo); gl.vertexAttribPointer(lo, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1i(gl.getUniformLocation(out, 'src'), 0); gl.uniform2f(gl.getUniformLocation(out, 'res'), cv.width, cv.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if(--live > 0) requestAnimationFrame(step); else { running = false; gl.clear(gl.COLOR_BUFFER_BIT); }
    }
  })();

  /* ---------- GSAP のスクロール演出（読み込みが落ち着いてから組む：最初の表示を待たせない） ---------- */
  if(reduce || !window.gsap || !window.ScrollTrigger) return;
  function later(fn){ ('requestIdleCallback' in window) ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200); }
  later(function(){
  gsap.registerPlugin(ScrollTrigger); if(window.SplitText) gsap.registerPlugin(SplitText);
  var lenis = window.__lenis;
  if(lenis){ lenis.on('scroll', ScrollTrigger.update); }
  document.documentElement.classList.add('gs');

  // 節の見出し：1文字ずつ墨がにじんで現れる（CSS の幕開けは止め、こちらに任せる）
  document.querySelectorAll('.sh h2').forEach(function(h){
    if(!window.SplitText) return;
    var st = new SplitText(h, { type: 'chars', charsClass: 'sc' });
    gsap.from(st.chars, { opacity: 0, filter: 'blur(6px)', yPercent: 40, duration: 0.85, ease: 'power3.out', stagger: 0.025, clearProps: 'filter',
      scrollTrigger: { trigger: h, start: 'top 85%', once: true } });
  });

  // 図版：額の中で少し遅れて動く（奥行き）
  document.querySelectorAll('.media .fr img').forEach(function(img){
    gsap.fromTo(img, { yPercent: -4 }, { yPercent: 4, ease: 'none', scrollTrigger: { trigger: img.closest('.fr'), start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  // 進め方の漢数字：筆で引くように左から現れる
  document.querySelectorAll('.card .n').forEach(function(n){
    gsap.from(n, { clipPath: 'inset(0 100% 0 0)', duration: 1, ease: 'power3.inOut', scrollTrigger: { trigger: n, start: 'top 85%', once: true } });
  });

  // 連絡先の締め：縦書きの一言が上から書かれる
  var close = document.querySelector('.vt-close');
  if(close && window.SplitText){
    var cs = new SplitText(close, { type: 'chars' });
    gsap.from(cs.chars, { opacity: 0, filter: 'blur(8px)', y: -14, duration: 1, stagger: 0.07, ease: 'power2.out', scrollTrigger: { trigger: close, start: 'top 80%', once: true } });
  }
  /* ---------- 墨の形（にじんだ輪郭）を作る：0〜1 の座標の path ---------- */
  function blob(cx, cy, R, seed){
    var r = seed, rnd = function(){ r = (r * 9301 + 49297) % 233280; return r / 233280; };
    var N = 56, P = [], ph = [rnd() * 6, rnd() * 6, rnd() * 6];
    for(var i = 0; i < N; i++){
      var a = i / N * 6.2832, k = 1 + .12 * Math.sin(3 * a + ph[0]) + .07 * Math.sin(7 * a + ph[1]) + .045 * Math.sin(13 * a + ph[2]) + (rnd() - .5) * .05;
      P.push([cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]);
    }
    function f(p){ return p[0].toFixed(4) + ' ' + p[1].toFixed(4); }
    function mid(p, q){ return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }
    var d = 'M' + f(mid(P[N - 1], P[0]));
    for(i = 0; i < N; i++) d += 'Q' + f(P[i]) + ' ' + f(mid(P[i], P[(i + 1) % N]));
    d += 'Z';
    for(var j = 0; j < 9; j++){   // 飛び散った小さな墨
      var aa = rnd() * 6.2832, dd = R * (1.12 + rnd() * .4), rr = R * (.015 + rnd() * .045), x = cx + Math.cos(aa) * dd, y = cy + Math.sin(aa) * dd;
      d += 'M' + (x - rr).toFixed(4) + ' ' + y.toFixed(4) + 'a' + rr.toFixed(4) + ' ' + rr.toFixed(4) + ' 0 1 0 ' + (2 * rr).toFixed(4) + ' 0a' + rr.toFixed(4) + ' ' + rr.toFixed(4) + ' 0 1 0 ' + (-2 * rr).toFixed(4) + ' 0Z';
    }
    return d;
  }
  var defs = document.createElement('div');
  defs.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
    '<clipPath id="floodClip" clipPathUnits="objectBoundingBox"><path/></clipPath>' +
    '<clipPath id="wipeClip" clipPathUnits="objectBoundingBox"><path/></clipPath></defs></svg>';
  document.body.appendChild(defs.firstChild);
  function scaler(path, ox, oy){ var o = { s: 0, x: ox, y: oy };
    o.set = function(){ path.setAttribute('transform', 'translate(' + o.x + ' ' + o.y + ') scale(' + Math.max(0.0001, o.s) + ') translate(' + (-o.x) + ' ' + (-o.y) + ')'); };
    o.set(); return o; }

  /* ---------- 節の扉の大字：にじんだ墨から字の形に締まる ---------- */
  document.querySelectorAll('.wm svg').forEach(function(s){
    gsap.fromTo(s, { opacity: 0, scale: 1.3, filter: 'blur(22px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', ease: 'none',
      scrollTrigger: { trigger: s.closest('.band'), start: 'top 95%', end: 'top 20%', scrub: .5 } });
  });

  /* ---------- 分析の帯：上から墨が流れ込んで紙を黒く染める ---------- */
  var an = document.getElementById('analysis');
  if(an){
    var fl = document.createElement('div'); fl.className = 'flood'; fl.setAttribute('aria-hidden', 'true'); an.insertBefore(fl, an.firstChild);
    an.classList.add('flood-on');
    var fp = document.querySelector('#floodClip path'); fp.setAttribute('d', blob(.5, 0, .5, 7));
    var fo = scaler(fp, .5, 0);
    gsap.to(fo, { s: 3.6, ease: 'power1.in', onUpdate: fo.set, scrollTrigger: { trigger: an, start: 'top 92%', end: 'top 22%', scrub: .4 } });
    var at = an.querySelector('.an-txt');
    if(at) gsap.fromTo(at, { opacity: 0, y: 30 }, { opacity: 1, y: 0, ease: 'none', scrollTrigger: { trigger: an, start: 'top 50%', end: 'top 22%', scrub: .4 } });
  }

  /* ---------- つくったツール：屛風を開くように横へ流れる（広い画面だけ。狭い画面は指で横に送る） ---------- */
  var by = document.querySelector('.byobu'), track = by && by.querySelector('.byobu-track');
  if(by && track){
    var panels = [].slice.call(track.children);
    function fold(){
      var mid = innerWidth / 2;
      panels.forEach(function(p, i){
        var r = p.getBoundingClientRect(), c = (r.left + r.width / 2 - mid) / innerWidth, k = Math.min(1, Math.abs(c) * 1.7);
        p.style.transform = 'rotateY(' + ((i % 2 ? 1 : -1) * k * 18).toFixed(2) + 'deg) scale(' + (1 - k * .07).toFixed(3) + ')';
        p.style.setProperty('--shade', (k * k * .12).toFixed(3));
      });
    }
    gsap.matchMedia().add('(min-width: 961px)', function(){
      by.classList.add('pinned');
      var dist = function(){ return Math.max(0, track.scrollWidth - by.clientWidth); };
      var tw = gsap.to(track, { x: function(){ return -dist(); }, ease: 'none',
        scrollTrigger: { trigger: by, start: 'center center', end: function(){ return '+=' + dist(); }, pin: true, scrub: .6, invalidateOnRefresh: true, onUpdate: fold, onRefresh: fold } });
      fold();
      // キーボードで奥の扇に移ったら、その扇が見える所まで送る
      var onFocus = function(ev){ var pn = ev.target.closest && ev.target.closest('.pn'), i = panels.indexOf(pn), st = tw.scrollTrigger;
        if(i < 0 || !st) return; var y = st.start + (st.end - st.start) * i / Math.max(1, panels.length - 1);
        if(lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); };
      track.addEventListener('focusin', onFocus);
      return function(){ track.removeEventListener('focusin', onFocus); by.classList.remove('pinned'); panels.forEach(function(p){ p.style.transform = ''; }); };
    });
  }

  /* ---------- 目次から飛ぶとき：墨が画面を覆い、行き先の字が浮かんで、晴れると次の節 ---------- */
  var wipe = document.createElement('div'); wipe.className = 'wipe'; wipe.setAttribute('aria-hidden', 'true');
  wipe.innerHTML = '<svg viewBox="0 0 1000 1000" focusable="false"><path/></svg>';
  document.body.appendChild(wipe);
  var wp = document.querySelector('#wipeClip path'), wg = wipe.querySelector('svg'), wgp = wg.querySelector('path'), busy = false;
  var dest = null;
  window.__navWipe = function(el, id, e){
    if(id === '#top' || !lenis) return false;
    if(busy) return 'busy';   // 幕の途中の2回目の押下は受け流す（行き先と字が食い違わないように）
    var key = id.slice(1), G = (window.SECTION_GLYPHS || {})[key];
    busy = true; dest = el;
    var ox = e && e.clientX ? e.clientX / innerWidth : .5, oy = e && e.clientY ? e.clientY / innerHeight : .5;
    wp.setAttribute('d', blob(ox, oy, .5, 13 + Math.floor(Math.random() * 90)));
    var o = scaler(wp, ox, oy);
    wgp.setAttribute('d', G || '');
    wipe.style.visibility = 'visible';
    // 目次は何度も使う道具なので短く：覆う 0.38 秒 → 移る → 晴れる 0.42 秒
    gsap.timeline({ onComplete: function(){ wipe.style.visibility = 'hidden'; busy = false; if(window.__focusTo) window.__focusTo(dest); } })
      .to(o, { s: 3.4, duration: .38, ease: 'power3.in', onUpdate: o.set })
      .fromTo(wg, { opacity: 0, scale: .9 }, { opacity: .9, scale: 1, duration: .24, ease: 'power2.out' }, .2)
      .add(function(){ lenis.scrollTo(dest, { offset: -64, immediate: true, force: true }); ScrollTrigger.update(); }, .46)
      .add(function(){ o.x = .5; o.y = .5; wp.setAttribute('d', blob(.5, .5, .5, 29)); o.set(); }, .47)
      .to(wg, { opacity: 0, duration: .2, ease: 'power2.in' }, .5)
      .to(o, { s: 0, duration: .42, ease: 'power3.inOut', onUpdate: o.set }, .52);
    return true;
  };

  ScrollTrigger.refresh();
  });
})();
