/* 最初の画面の墨（WebGL2 の流体）。和紙に落とした墨が水に乗って流れ、にじんで、ゆっくり薄れる。
   カーソル（スマホは指で触れた所）から墨が入る。画面外・タブが裏のとき・しばらく動きがないときは止める。
   WebGL2 か半精度の浮動小数の描き込みが無い環境では .no-fluid を付けて、CSS の静かな墨のにじみに切り替える。 */
(function(){
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hero = document.querySelector('.hero');
  if(!hero) return;
  function fallback(){ hero.classList.add('no-fluid'); }
  if(reduce){ fallback(); return; }
  var cv = document.createElement('canvas'); cv.className = 'fluid'; cv.setAttribute('aria-hidden', 'true');
  var gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if(!gl){ fallback(); return; }
  // 読み込み時に画面の幅がまだ無い（裏で開いた等）ときは、幅が出てから始める
  if(!hero.getBoundingClientRect().width){ hero.classList.add('no-fluid'); var ro = new ResizeObserver(function(){ if(hero.getBoundingClientRect().width){ ro.disconnect(); hero.classList.remove('no-fluid'); gate(); } }); ro.observe(hero); return; }
  // 大字「遊」を書き終えてから始める（筆の動きと重ねない：見た目の順番と、読み込み直後の処理を軽くするため）
  var began = false;
  function begin(){ if(began) return; began = true; start(); }
  function gate(){ if(window.__shoDone) begin(); else { document.addEventListener('sho:done', begin, { once: true }); setTimeout(begin, 7000); } }
  gate();
  function start(){
  if(!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')){ fallback(); return; }
  var coarse = matchMedia('(pointer:coarse)').matches;

  var VS = '#version 300 es\nin vec2 p;out vec2 uv;out vec2 L;out vec2 R;out vec2 T;out vec2 B;uniform vec2 tx;' +
    'void main(){uv=p*.5+.5;L=uv-vec2(tx.x,0.);R=uv+vec2(tx.x,0.);T=uv+vec2(0.,tx.y);B=uv-vec2(0.,tx.y);gl_Position=vec4(p,0.,1.);}';
  var HEAD = '#version 300 es\nprecision highp float;precision highp sampler2D;in vec2 uv;in vec2 L;in vec2 R;in vec2 T;in vec2 B;out vec4 o;';
  var FS = {
    splat: 'uniform sampler2D t;uniform vec2 pt;uniform vec3 col;uniform float r;uniform float asp;' +
      'void main(){vec2 d=uv-pt;d.x*=asp;o=vec4(texture(t,uv).xyz+exp(-dot(d,d)/r)*col,1.);}',
    advect: 'uniform sampler2D v;uniform sampler2D s;uniform vec2 vtx;uniform float dt;uniform float dis;' +
      'void main(){vec2 c=uv-dt*texture(v,uv).xy*vtx;o=texture(s,c)/(1.+dis*dt);}',
    curl: 'uniform sampler2D v;void main(){o=vec4(.5*(texture(v,R).y-texture(v,L).y-texture(v,T).x+texture(v,B).x),0.,0.,1.);}',
    vort: 'uniform sampler2D v;uniform sampler2D c;uniform float k;uniform float dt;' +
      'void main(){float l=texture(c,L).x,r=texture(c,R).x,t=texture(c,T).x,b=texture(c,B).x,C=texture(c,uv).x;' +
      'vec2 f=.5*vec2(abs(t)-abs(b),abs(r)-abs(l));f/=length(f)+1e-4;f*=k*C;f.y*=-1.;' +
      'o=vec4(clamp(texture(v,uv).xy+f*dt,-1000.,1000.),0.,1.);}',
    div: 'uniform sampler2D v;void main(){o=vec4(.5*(texture(v,R).x-texture(v,L).x+texture(v,T).y-texture(v,B).y),0.,0.,1.);}',
    fade: 'uniform sampler2D t;uniform float k;void main(){o=texture(t,uv)*k;}',
    press: 'uniform sampler2D p;uniform sampler2D d;' +
      'void main(){o=vec4((texture(p,L).x+texture(p,R).x+texture(p,T).x+texture(p,B).x-texture(d,uv).x)*.25,0.,0.,1.);}',
    grad: 'uniform sampler2D p;uniform sampler2D v;' +
      'void main(){o=vec4(texture(v,uv).xy-vec2(texture(p,R).x-texture(p,L).x,texture(p,T).x-texture(p,B).x),0.,1.);}',
    // 墨の色に。紙のすじで縁をかすれさせ、にじみの縁を少し濃くする（墨だまり）
    show: 'uniform sampler2D d;uniform vec2 res;' +
      'float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}' +
      'void main(){float c=texture(d,uv).r;vec2 g=uv*res;' +
      'float fib=h(floor(g*vec2(.33,.11)+floor(g.yx*.02)))*.16+h(floor(g*.5))*.1;' +
      'float e=length(vec2(texture(d,R).r-texture(d,L).r,texture(d,T).r-texture(d,B).r));' +
      'float a=smoothstep(.015,1.1,c-fib*.1)*.62+smoothstep(.01,.12,e)*.16*smoothstep(.02,.2,c);' +
      'a=clamp(a,0.,.82);o=vec4(vec3(.106,.098,.086)*a,a);}'
  };
  function sh(type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  var vs, P = {};
  try{
    vs = sh(gl.VERTEX_SHADER, VS);
    Object.keys(FS).forEach(function(k){
      var p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + FS[k])); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link ' + k);
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for(var i = 0; i < n; i++){ var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      P[k] = { p: p, u: u };
    });
  }catch(e){ fallback(); return; }

  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);

  function fbo(w, h){
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t: t, f: f, w: w, h: h };
  }
  function dbl(w, h){ var a = fbo(w, h), b = fbo(w, h); return { r: a, w: b, swap: function(){ var x = this.r; this.r = this.w; this.w = x; } }; }
  function free(x){ if(!x) return; [x.r || x, x.w].forEach(function(o){ if(o){ gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); } }); }
  function dims(res){ var a = cv.width / cv.height, w, h; if(a >= 1){ h = res; w = Math.round(res * a); } else { w = res; h = Math.round(res / a); } return [w, h]; }

  var vel, dye, prs, dvg, crl, ok = true;
  function build(){
    var dpr = Math.min(coarse ? 1 : 1.5, devicePixelRatio || 1), r = hero.getBoundingClientRect();
    var nw = Math.max(2, Math.round(r.width * dpr)), nh = Math.max(2, Math.round(r.height * dpr));
    if(nw === cv.width && nh === cv.height && vel) return false;
    cv.width = nw; cv.height = nh;
    [vel, dye, prs, dvg, crl].forEach(free);
    var s = dims(coarse ? 80 : 128), d = dims(coarse ? 256 : 560);
    vel = dbl(s[0], s[1]); prs = dbl(s[0], s[1]); dvg = fbo(s[0], s[1]); crl = fbo(s[0], s[1]); dye = dbl(d[0], d[1]);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE){ ok = false; }
    return true;
  }
  hero.insertBefore(cv, hero.firstChild);
  build();
  if(!ok){ cv.remove(); fallback(); return; }

  function use(k, tx){ var q = P[k]; gl.useProgram(q.p); if(q.u.tx) gl.uniform2f(q.u.tx, tx[0], tx[1]); return q.u; }
  function tex(u, name, unit, o){ gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, o.t); gl.uniform1i(u[name], unit); }
  function draw(target){
    if(target){ gl.viewport(0, 0, target.w, target.h); gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); }
    else { gl.viewport(0, 0, cv.width, cv.height); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function txOf(o){ return [1 / o.w, 1 / o.h]; }

  // 墨を落とす：x,y は 0〜1（左下が原点）、dx,dy は流れの勢い、amt は墨の量、rad は広がり
  function splat(x, y, dx, dy, amt, rad){
    var asp = cv.width / cv.height, u = use('splat', txOf(vel.r));
    gl.uniform1f(u.asp, asp); gl.uniform2f(u.pt, x, y); gl.uniform1f(u.r, rad / 100);
    tex(u, 't', 0, vel.r); gl.uniform3f(u.col, dx, dy, 0); draw(vel.w); vel.swap();
    u = use('splat', txOf(dye.r)); gl.uniform1f(u.asp, asp); gl.uniform2f(u.pt, x, y); gl.uniform1f(u.r, rad / 100 * 0.8);
    tex(u, 't', 0, dye.r); gl.uniform3f(u.col, amt, 0, 0); draw(dye.w); dye.swap();
  }

  function step(dt){
    var t = txOf(vel.r), u;
    u = use('curl', t); tex(u, 'v', 0, vel.r); draw(crl);
    u = use('vort', t); tex(u, 'v', 0, vel.r); tex(u, 'c', 1, crl); gl.uniform1f(u.k, 22); gl.uniform1f(u.dt, dt); draw(vel.w); vel.swap();
    u = use('div', t); tex(u, 'v', 0, vel.r); draw(dvg);
    u = use('fade', t); tex(u, 't', 0, prs.r); gl.uniform1f(u.k, 0.8); draw(prs.w); prs.swap();
    u = use('press', t); tex(u, 'd', 1, dvg);
    for(var i = 0; i < (coarse ? 12 : 20); i++){ tex(u, 'p', 0, prs.r); draw(prs.w); prs.swap(); }
    u = use('grad', t); tex(u, 'p', 0, prs.r); tex(u, 'v', 1, vel.r); draw(vel.w); vel.swap();
    u = use('advect', t); gl.uniform2f(u.vtx, t[0], t[1]); gl.uniform1f(u.dt, dt); gl.uniform1f(u.dis, 0.35);
    tex(u, 'v', 0, vel.r); tex(u, 's', 1, vel.r); draw(vel.w); vel.swap();
    u = use('advect', txOf(dye.r)); gl.uniform2f(u.vtx, t[0], t[1]); gl.uniform1f(u.dt, dt); gl.uniform1f(u.dis, 0.09);
    tex(u, 'v', 0, vel.r); tex(u, 's', 1, dye.r); draw(dye.w); dye.swap();
  }
  function show(){
    var u = use('show', txOf(dye.r)); tex(u, 'd', 0, dye.r); gl.uniform2f(u.res, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
    draw(null);
  }

  // 動かす／止める
  var running = false, visible = true, lastInput = performance.now(), lastT = 0, queue = [];
  function kick(){ lastInput = performance.now(); if(!running && visible && !document.hidden){ running = true; lastT = 0; requestAnimationFrame(loop); } }
  function loop(now){
    if(!visible || document.hidden){ running = false; return; }
    // 指で触る画面は 30 コマで回して電池と処理を軽く（にじみの速さは同じ）
    if(coarse && lastT && now - lastT < 30){ requestAnimationFrame(loop); return; }
    var dt = lastT ? Math.min(0.04, (now - lastT) / 1000) : 1 / 60; lastT = now;
    while(queue.length && queue[0].at <= now){ var q = queue.shift(); splat(q.x, q.y, q.dx, q.dy, q.amt, q.rad); }
    step(dt); show();
    if(now - lastInput < (coarse ? 6000 : 9000) || queue.length) requestAnimationFrame(loop); else running = false;
  }
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){ visible = es[0].isIntersecting; if(visible) kick(); }).observe(hero);
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) kick(); });
  addEventListener('resize', function(){ if(build()){ intro(true); kick(); } });   // 大きさが本当に変わったときだけ（スマホの上下のバーの出入りで墨を足さない）

  function rel(cx, cy){ var r = hero.getBoundingClientRect(); return [(cx - r.left) / r.width, 1 - (cy - r.top) / r.height, r]; }

  // 最初：字の後ろに淡墨が三度落ちて、ふわっと広がる
  function intro(quiet){
    var sho = document.querySelector('.sho'), now = performance.now();
    if(!sho) return;
    var b = sho.getBoundingClientRect(), c = rel(b.left + b.width * .5, b.top + b.height * .52);
    var drops = [[.0, .0, 0, 0, .55, .9, 0], [-.07, .05, -240, 120, .35, .45, 380], [.08, -.07, 260, -140, .3, .4, 760]];
    drops.forEach(function(d){
      queue.push({ at: now + (quiet ? 0 : d[6]), x: c[0] + d[0], y: c[1] + d[1], dx: d[2], dy: d[3], amt: quiet ? d[4] * .5 : d[4], rad: d[5] });
    });
    kick();
  }
  intro(false);

  // カーソル：触れた跡から墨が流れる（速く動かすほど勢いよく、墨は少なめ）
  // 見出しと紹介文の上では墨を落とさない（黒い字の下に墨がたまると読みにくい）
  function onText(e){ return e.target.closest && e.target.closest('.vt,.hero-foot'); }
  var last = null;
  hero.addEventListener('pointermove', function(e){
    if(e.pointerType !== 'mouse') return;
    if(onText(e)){ last = null; return; }
    var p = rel(e.clientX, e.clientY), now = performance.now();
    if(last && now - last.t < 100){
      var dx = (p[0] - last.x) * p[2].width, dy = (p[1] - last.y) * p[2].height, sp = Math.hypot(dx, dy);
      if(sp > 0.5) splat(p[0], p[1], dx * 9, dy * 9, Math.min(.16, .05 + sp * .004), .05 + Math.min(.12, sp * .004));
    }
    last = { x: p[0], y: p[1], t: now }; kick();
  }, { passive: true });
  // 押した所（指でも）：ぽとりと一滴、周りへ広がる
  hero.addEventListener('pointerdown', function(e){
    if(onText(e)) return;
    var p = rel(e.clientX, e.clientY);
    splat(p[0], p[1], 0, 0, .5, .35);
    for(var a = 0; a < 6.28; a += 1.05) splat(p[0], p[1], Math.cos(a) * 180, Math.sin(a) * 180, 0, .25);
    kick();
  }, { passive: true });
  }
})();
