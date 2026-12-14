/* 槌橋泰雅 ポートフォリオ：動き
   見せ場：最初の画面で大字「遊」を草書で一画ずつ書く（墨が飛び、最後に落款）。字は押すともう一度書く。
   そのほか：なめらかなスクロール（Lenis）・節の見出しの朱の一線・図版は襖が開く・筆先のカーソル。
   動きを減らす設定のときは、全部最後の形で止めて見せる。 */
(function(){
  var doc = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  doc.classList.add('js');
  window.__appReady = true;

  /* ---------- アドレスのコピー ---------- */
  var btn = document.getElementById('copy'), mail = document.getElementById('mail');
  if(btn && mail){
    var label = btn.innerHTML;
    btn.addEventListener('click', function(){
      var txt = mail.textContent.trim();
      function done(m){ btn.innerHTML = m; var live = document.getElementById('copy-live'); if(live) live.textContent = m.replace(/<br>/g, ''); btn.classList.add('done'); setTimeout(function(){ btn.innerHTML = label; btn.classList.remove('done'); }, 1900); }
      function fallback(){
        try{ var r = document.createRange(); r.selectNodeContents(mail); var s = getSelection(); s.removeAllRanges(); s.addRange(r); done('選択済み'); }
        catch(e){ done('手で<br>コピー'); }
      }
      if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ done('コピー済み'); }).catch(fallback);
      else fallback();
    });
  }

  /* ---------- なめらかなスクロール ---------- */
  var lenis = null;
  if(!reduce && window.Lenis){
    lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 });
    window.__lenis = lenis;
    (function raf(t){ lenis.raf(t); requestAnimationFrame(raf); })(0);
    document.querySelectorAll('a[href^="#"]').forEach(function(a){
      a.addEventListener('click', function(e){
        var id = a.getAttribute('href'); var el = id.length > 1 ? document.querySelector(id) : document.body;
        if(!el) return; e.preventDefault();
        var w = window.__navWipe && window.__navWipe(el, id, e); if(w){ if(w !== 'busy') history.replaceState(null, '', id); return; }   // 墨の幕で場面を切り替える（motion.js）
        lenis.scrollTo(el, { offset: id === '#top' ? 0 : -64, duration: 1.4, onComplete: function(){ focusTo(el); } });
        history.replaceState(null, '', id);
      });
    });
  }
  // 飛んだ先へキーボードの位置も移す（目次をもう一度たどらずに済むように）
  function focusTo(el){ if(!el || el === document.body) return; if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  window.__focusTo = focusTo;
  function onScroll(fn){ if(lenis) lenis.on('scroll', fn); addEventListener('scroll', fn, { passive: true }); fn(); }

  /* ---------- ヘッダーと目次 ---------- */
  var hd = document.querySelector('.hd');
  var navLinks = [].slice.call(document.querySelectorAll('.nav a'));
  var navBox = document.querySelector('.hd .nav'), lastOn = null;
  var secs = navLinks.map(function(a){ return document.querySelector(a.getAttribute('href')); });
  var prog = document.querySelector('.hd .prog');
  onScroll(function(){
    var y = scrollY;
    if(hd) hd.classList.toggle('solid', y > 40);
    if(prog) prog.style.transform = 'scaleX(' + Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - innerHeight)).toFixed(4) + ')';
    var cur = -1;
    secs.forEach(function(s, i){ if(s && s.getBoundingClientRect().top < innerHeight * 0.35) cur = i; });
    navLinks.forEach(function(a, i){ var on = i === cur; a.classList.toggle('on', on); if(on){ a.setAttribute('aria-current', 'location'); if(a !== lastOn && navBox && navBox.scrollWidth > navBox.clientWidth) navBox.scrollTo({ left: Math.max(0, navBox.scrollLeft + a.getBoundingClientRect().left - navBox.getBoundingClientRect().left - 16), behavior: 'smooth' }); lastOn = a; } else a.removeAttribute('aria-current'); });
  });

  /* ---------- 節の見出しの朱の一線（筆で引いた形） ---------- */
  function brushPath(seed){
    var r = seed, rnd = function(){ r = (r * 9301 + 49297) % 233280; return r / 233280; };
    var n = 24, top = [], bot = [];
    for(var i = 0; i <= n; i++){
      var t = i / n, x = 2 + t * 196;
      var w = (t < .08 ? t / .08 : t > .8 ? Math.max(.12, (1 - t) / .2) : 1) * (5.2 + rnd() * 1.6);
      var c = 8 + Math.sin(t * 2.4 + seed) * 1.2 - t * 1.4;
      top.push(x.toFixed(1) + ' ' + (c - w / 2 - rnd() * .8).toFixed(1));
      bot.unshift(x.toFixed(1) + ' ' + (c + w / 2 + rnd() * .8).toFixed(1));
    }
    return 'M' + top.join(' L') + ' L' + bot.join(' L') + 'Z';
  }
  document.querySelectorAll('.rule').forEach(function(el, i){
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 200 16'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'rule'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="' + brushPath(i * 37 + 11) + '"/>';
    el.replaceWith(s);
  });

  /* ---------- 図版を襖の枠に入れる：縁と金の引手のついた二枚の襖。見えたら少しだけ開いて、ひと呼吸おいて左右へ引かれる ---------- */
  document.querySelectorAll('.media figure').forEach(function(f){
    var img = f.querySelector('img'); if(!img || img.parentElement.classList.contains('fr')) return;
    var fr = document.createElement('div'); fr.className = 'fr'; img.replaceWith(fr); fr.appendChild(img);
    fr.insertAdjacentHTML('beforeend', '<span class="fs l" aria-hidden="true"><i></i></span><span class="fs r" aria-hidden="true"><i></i></span><span class="seam" aria-hidden="true"></span>');
    // 遊び：図版を押すと、襖が閉まって（トン）また開く
    var busy = false;
    fr.addEventListener('animationend', function(e){ if(e.target.classList.contains('r')) fr.classList.add('open'); });
    fr.addEventListener('click', function(){
      if(busy || reduce || !f.classList.contains('is-visible')) return; busy = true;
      fr.classList.remove('again', 'open'); fr.classList.add('shut');
      setTimeout(function(){ fr.classList.add('thud'); }, 420);
      setTimeout(function(){ fr.classList.remove('shut', 'thud'); void fr.offsetWidth; fr.classList.add('again'); }, 760);
      setTimeout(function(){ busy = false; }, 2600);
    });
  });

  /* ---------- 遊び：紙のどこかを押すと、そこに墨が一滴落ちて、にじんで、ゆっくり乾いて消える ---------- */
  (function(){
    if(reduce) return;
    var c = null, x = null, drops = [], raf = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
    var size = function(){ c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); };
    var blob = function(cx0, cy0, R, seed, k){
      x.beginPath();
      for(var j = 0; j <= 28; j++){
        var a = j / 28 * Math.PI * 2, n = Math.sin(a * 3 + seed) * 0.09 + Math.sin(a * 5 + seed * 2.3) * 0.06 + Math.sin(a * 9 + seed * 4.1) * 0.03;
        var rr = R * k * (1 + n), px = cx0 + Math.cos(a) * rr, py = cy0 + Math.sin(a) * rr;
        j ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.fill();
    };
    var draw = function(now){
      x.clearRect(0, 0, c.width, c.height);
      drops = drops.filter(function(d){ return now - d.t < 3600; });
      drops.forEach(function(d){
        var age = (now - d.t) / 1000, sy = (d.y0 - scrollY) * dpr, sx0 = d.x * dpr;
        var a = age < 1.1 ? 1 : Math.max(0, 1 - (age - 1.1) / 2.4);
        var g = Math.min(1, age / 0.22); g = 1 - Math.pow(1 - g, 3);
        // にじみ：外へ薄く広がる輪
        x.fillStyle = 'rgba(20,17,15,' + (0.16 * a).toFixed(3) + ')'; blob(sx0, sy, d.R * dpr, d.s + 1, g * (1.25 + Math.min(0.5, age * 0.4)));
        x.fillStyle = 'rgba(20,17,15,' + (0.86 * a).toFixed(3) + ')'; blob(sx0, sy, d.R * dpr, d.s, g);
        d.sp.forEach(function(p){
          if(age < p.at) return;
          var h = Math.min(1, (age - p.at) / 0.12);
          x.fillStyle = 'rgba(20,17,15,' + (0.8 * a).toFixed(3) + ')';
          blob(sx0 + Math.cos(p.a) * p.d * h * dpr, sy + Math.sin(p.a) * p.d * h * dpr, p.r * dpr, p.s, 1);
        });
      });
      if(drops.length) raf = requestAnimationFrame(draw); else { raf = 0; x.clearRect(0, 0, c.width, c.height); }
    };
    document.addEventListener('click', function(e){
      if(e.button !== 0 || e.target.closest('a,button,input,textarea,select,label,summary,[role="button"],.sho,.media,.pn,.byobu,.hd,#copy')) return;
      var sel = window.getSelection && String(window.getSelection()); if(sel) return;
      if(!c){
        c = document.createElement('canvas'); c.className = 'drop'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
        x = c.getContext('2d'); size(); addEventListener('resize', size);
      }
      var R = 7 + Math.random() * 6, s = Math.random() * 9, sp = [], n = 5 + (Math.random() * 6 | 0), dir = Math.random() * Math.PI * 2;
      for(var j = 0; j < n; j++){
        var a = dir + (Math.random() - 0.5) * 2.2;
        sp.push({ a: a, d: R * (1.6 + Math.random() * 2.6), r: R * (0.09 + Math.random() * 0.22), s: Math.random() * 9, at: 0.03 + Math.random() * 0.12 });
      }
      drops.push({ x: e.clientX, y0: e.clientY + scrollY, R: R, s: s, sp: sp, t: performance.now() });
      if(drops.length > 14) drops.shift();
      if(!raf) raf = requestAnimationFrame(draw);
    });
  })();

  /* ---------- 出てくる動き ---------- */
  var revT = [].slice.call(document.querySelectorAll('.work .body, .about .txt, .tl, .ba > h4, .ba > p, .card, .contact, #analysis .in > p, #analysis .in > .links, footer .in'));
  revT.forEach(function(el){ el.classList.add('rev'); });
  document.querySelectorAll('.grid4').forEach(function(g){ [].slice.call(g.children).forEach(function(c, i){ c.style.setProperty('--d', (i * 0.1) + 's'); }); });
  document.querySelectorAll('.media').forEach(function(g){ [].slice.call(g.children).forEach(function(c, i){ c.style.setProperty('--d', (i * 0.14) + 's'); }); });
  var targets = revT.concat([].slice.call(document.querySelectorAll('.sh, .media figure')));
  if(reduce || !('IntersectionObserver' in window)){
    targets.forEach(function(el){ el.classList.add('is-visible'); });
  } else {
    var ioRan = false;
    var io = new IntersectionObserver(function(es){
      ioRan = true;
      es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('is-visible'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    targets.forEach(function(el){ io.observe(el); });
    // 保険：観測が一度も呼ばれない環境だけ全部見せる（観測は登録した直後に必ず1回呼ばれる。スクロールせずに待つ人の分まで一斉に出さない）
    setTimeout(function(){ if(!ioRan) targets.forEach(function(el){ el.classList.add('is-visible'); }); }, 3000);
  }

  /* ---------- 年表の墨の線はスクロールに合わせて伸びる ---------- */
  var tl = document.querySelector('.tl');
  if(tl && !reduce) onScroll(function(){
    var r = tl.getBoundingClientRect(), k = (innerHeight * 0.8 - r.top) / r.height;
    tl.style.setProperty('--tlp', Math.max(0, Math.min(1, k)).toFixed(3));
  });

  /* ---------- スクロール演出と墨のカーソル（GSAP・WebGL）は、読み込みが落ち着いてから別のファイルで ---------- */
  (function(){
    var load = function(){ var sc = document.createElement('script'); sc.src = 'assets/motion.js?v=__MOTV__'; sc.async = true; document.body.appendChild(sc); };
    var idle = function(){ ('requestIdleCallback' in window) ? requestIdleCallback(load, { timeout: 3000 }) : setTimeout(load, 800); };
    if(document.readyState === 'complete') idle(); else addEventListener('load', idle);
  })();

  /* ---------- 最初の画面：墨龍の間の幕開けと同じ「遊」と落款。墨が紙にしみて字が締まり、判を押す ---------- */
  var sho = document.querySelector('.sho');
  var h1 = document.querySelector('h1.vt'), foot = document.querySelector('.hero-foot'), hero = document.querySelector('.hero');
  // 見出しを1文字ずつに（<br> は残す）
  if(h1){
    var i = 0, frag = document.createDocumentFragment();
    [].slice.call(h1.childNodes).forEach(function(node){
      if(node.nodeType === 1){ frag.appendChild(node.cloneNode(true)); return; }
      node.textContent.split('').forEach(function(c){
        var sp = document.createElement('span'); sp.className = 'ch'; sp.textContent = c; sp.style.setProperty('--d', (i++ * 0.045) + 's'); frag.appendChild(sp);
      });
    });
    h1.innerHTML = ''; h1.appendChild(frag);
  }
  function finishText(){
    if(h1) h1.classList.add('go');
    if(foot) foot.classList.add('go');
  }
  function shoDone(){ if(window.__shoDone) return; window.__shoDone = true; document.dispatchEvent(new Event('sho:done')); }
  if(!sho || reduce){
    if(sho) sho.classList.add('shown', 'sealed');
    finishText(); shoDone();
  } else {
    var yu = sho.querySelector('.yu'), P = window.YU_PATH;
    var body = new Image(), spl = new Image(), started = false, finished = false, loaded = 0;
    var go = function(){
      if(started) return; started = true;
      if(!P || !body.naturalWidth || !spl.naturalWidth){ plainIn(); return; }
      var begin = function(){ requestAnimationFrame(function(){ requestAnimationFrame(function(){ setTimeout(function(){ write(false); }, 220); }); }); };
      if(document.hidden){ document.addEventListener('visibilitychange', function v(){ if(!document.hidden){ document.removeEventListener('visibilitychange', v); begin(); } }); } else begin();
    };
    // 絵が届かないときは、前と同じように「遊」をにじませて出す
    var plainIn = function(){
      sho.classList.add('shown');
      setTimeout(stamp, 1050);
      setTimeout(function(){ finishText(); shoDone(); }, 1350);
    };
    var stamp = function(){
      sho.classList.remove('sealed'); void sho.offsetWidth; sho.classList.add('sealed');
      if(hero){ hero.classList.remove('shake'); void hero.offsetWidth; hero.classList.add('shake'); }
    };
    /* 書き順どおりに書く：墨龍の間の幕開けと同じ6画の芯線に沿って、同じ墨の形を筆の速さで出していく */
    var wCv = null, wCx = null, wMk = null, wMx = null, wSk = null, wSx = null, wRaf = 0;
    var write = function(again){
      if(!wCv){
        wCv = document.createElement('canvas'); wCv.className = 'yu-cv'; wCv.setAttribute('aria-hidden', 'true'); sho.insertBefore(wCv, yu);
        wMk = document.createElement('canvas'); wSk = document.createElement('canvas');
      }
      var r = sho.getBoundingClientRect(), dpr = Math.min(1.25, window.devicePixelRatio || 1);
      var Wc = Math.max(1, Math.round(r.width * dpr)), Hc = Math.max(1, Math.round(r.height * dpr));
      wCv.width = wMk.width = wSk.width = Wc; wCv.height = wMk.height = wSk.height = Hc;
      wCx = wCv.getContext('2d'); wMx = wMk.getContext('2d'); wSx = wSk.getContext('2d');
      var f = Wc / P.W;
      // 1画ごとの時間：入りはゆっくり、走りは速く。画と画のあいだは筆が宙を移る
      var t = 0.12, plan = P.s.map(function(s, i){
        var L = 0, d = [0];
        for(var k = 1; k < s.p.length; k++){ L += Math.hypot(s.p[k][0] - s.p[k-1][0], s.p[k][1] - s.p[k-1][1]); d.push(L); }
        var dur = 0.16 + L / 2300, t0 = t + (i ? (i === 2 || i === 5 ? 0.26 : 0.1) : 0);
        t = t0 + dur;
        return { s: s, L: L, d: d, t0: t0, t1: t };
      });
      var tEnd = t, tSeal = tEnd + 0.42, tText = tSeal + 0.3, hit = plan.map(function(){ return false; });
      var ease = function(u){ return u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u) * 0.55 + u * 0.45; };
      var line = function(c, q, upto, w){
        var p = q.s.p; c.lineWidth = w * f; c.beginPath(); c.moveTo(p[0][0] * f, p[0][1] * f);
        for(var k = 1; k < p.length; k++){
          if(q.d[k] <= upto){ c.lineTo(p[k][0] * f, p[k][1] * f); continue; }
          var a = (upto - q.d[k-1]) / (q.d[k] - q.d[k-1] || 1);
          c.lineTo((p[k-1][0] + (p[k][0] - p[k-1][0]) * a) * f, (p[k-1][1] + (p[k][1] - p[k-1][1]) * a) * f); break;
        }
        if(p.length === 1) c.lineTo(p[0][0] * f + 0.1, p[0][1] * f);
        c.stroke();
      };
      [wMx, wSx].forEach(function(c){ c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#000'; });
      yu.style.transition = 'none'; sho.classList.remove('shown', 'sealed'); sho.classList.add('writing');
      var last = 0, tt = 0;
      cancelAnimationFrame(wRaf);
      var frame = function(now){
        tt += last ? Math.min(1 / 30, (now - last) / 1000) : 0; last = now;
        wMx.clearRect(0, 0, Wc, Hc); wSx.clearRect(0, 0, Wc, Hc);
        plan.forEach(function(q, i){
          if(tt < q.t0) return;
          var u = ease((tt - q.t0) / (q.t1 - q.t0));
          line(wMx, q, u * q.L, q.s.w * 1.55);
          if(tt >= q.t1){
            // 筆が紙を離れた瞬間、その画の飛び散りが外へ広がる
            var g = Math.min(1, (tt - q.t1) / 0.28); g = 1 - Math.pow(1 - g, 3);
            line(wSx, q, q.L, q.s.w * (1.6 + 5.5 * g));
            if(!hit[i]){ hit[i] = true; if(q.s.w > 90 && hero){ hero.classList.remove('shake'); void hero.offsetWidth; hero.classList.add('shake'); } }
          }
        });
        wCx.clearRect(0, 0, Wc, Hc);
        wCx.globalCompositeOperation = 'source-over'; wCx.drawImage(wSk, 0, 0);
        wCx.globalCompositeOperation = 'source-in'; wCx.drawImage(spl, 0, 0, Wc, Hc);
        // 書き終えたら、どの画にも届かなかった飛び散りも薄く浮かぶ
        wCx.globalCompositeOperation = 'source-over';
        if(tt > tEnd){ wCx.globalAlpha = Math.min(1, (tt - tEnd) / 0.35); wCx.drawImage(spl, 0, 0, Wc, Hc); wCx.globalAlpha = 1; }
        // 筆が届かなかった細部（書き始めの端など）も書き終えたら型を広げて浮かべる：絵と入れ替わる瞬間に足されないように（濃さは絵と同じまま）
        if(tt > tEnd){ wMx.globalAlpha = Math.min(1, (tt - tEnd) / 0.35); wMx.fillRect(0, 0, Wc, Hc); wMx.globalAlpha = 1; }
        wMx.globalCompositeOperation = 'source-in'; wMx.drawImage(body, 0, 0, Wc, Hc); wMx.globalCompositeOperation = 'source-over';
        wCx.drawImage(wMk, 0, 0);
        if(tt >= tSeal && !sho.classList.contains('sealed')) stamp();
        if(tt >= tText && !finished){ finished = true; finishText(); shoDone(); }
        if(tt < tText + 0.1){ wRaf = requestAnimationFrame(frame); return; }
        // 書き終えた字は元の絵と入れ替える（同じ墨。大きさが変わっても崩れない）
        sho.classList.add('shown'); sho.classList.remove('writing'); wCv.style.opacity = '0';
      };
      wCv.style.opacity = '1';
      wRaf = requestAnimationFrame(frame);
    };
    var onImg = function(){ if(++loaded === 2) go(); };
    body.onload = spl.onload = onImg; body.onerror = spl.onerror = function(){ loaded = -9; go(); };
    body.src = 'assets/img/yu_body.webp'; spl.src = 'assets/img/yu_spl.webp';
    setTimeout(go, 3500);            // 保険：絵が届かなくても先へ
    setTimeout(finishText, 6000);    // 保険：本文は必ず見せる
    // 遊び：「遊」を押すと、もう一度書く
    sho.addEventListener('click', function(){ if(finished && body.naturalWidth && spl.naturalWidth && P) write(true); });
    sho.style.cursor = 'pointer'; sho.title = 'もう一度書く';
    /* 字はスクロールで少し遅れて上がり、薄れる */
    onScroll(function(){
      var y = scrollY, h = innerHeight;
      if(y > h * 1.2) return;
      sho.style.transform = 'translateY(' + (y * 0.16).toFixed(1) + 'px)';
      sho.style.opacity = Math.max(0, 1 - y / (h * 0.95)).toFixed(3);
    });
  }

  /* ---------- カーソル：筆先と、すぐ消える墨の跡 ---------- */
  if(fine && !reduce){
    var tr = document.createElement('canvas'); tr.id = 'trail'; tr.setAttribute('aria-hidden', 'true');
    var tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tr); document.body.appendChild(tip);
    var tc = tr.getContext('2d'), pts = [], mx = -99, my = -99, lastT = 0, live = false;
    function tsize(){ dpr = Math.min(2, devicePixelRatio || 1); tr.width = innerWidth * dpr; tr.height = innerHeight * dpr; tc.setTransform(dpr, 0, 0, dpr, 0, 0); }
    tsize(); addEventListener('resize', tsize);
    addEventListener('pointermove', function(e){
      if(e.pointerType !== 'mouse') return;
      mx = e.clientX; my = e.clientY; tip.style.transform = 'translate(' + mx + 'px,' + my + 'px)'; tip.classList.add('on');
      var t = e.target && e.target.closest ? e.target.closest('a,button') : null; tip.classList.toggle('hot', !!t);
      var now = performance.now(), last = pts[pts.length - 1];
      var v = last ? Math.hypot(mx - last.x, my - last.y) / Math.max(1, now - last.t) : 0;
      pts.push({ x: mx, y: my, t: now, w: Math.max(1.2, 7 - v * 3.2) });
      if(!live){ live = true; requestAnimationFrame(draw); }
    }, { passive: true });
    document.addEventListener('pointerleave', function(){ tip.classList.remove('on'); });
    function draw(now){
      tc.clearRect(0, 0, innerWidth, innerHeight);
      while(pts.length && now - pts[0].t > 520) pts.shift();
      for(var k = 1; k < pts.length; k++){
        var a = pts[k - 1], b = pts[k], age = 1 - (now - b.t) / 520;
        tc.strokeStyle = 'rgba(27,25,22,' + (age * 0.22).toFixed(3) + ')'; tc.lineWidth = b.w * age; tc.lineCap = 'round';
        tc.beginPath(); tc.moveTo(a.x, a.y); tc.lineTo(b.x, b.y); tc.stroke();
      }
      if(pts.length > 1) requestAnimationFrame(draw); else { live = false; tc.clearRect(0, 0, innerWidth, innerHeight); }
    }
  }
  /* ---------- 実演1：Prism の推移グラフを筆の線で描く（表は JS なしでも読める） ---------- */
  document.querySelectorAll('.demo-chart').forEach(function(fig){
    var rows = [].slice.call(fig.querySelectorAll('tbody tr')), plot = fig.querySelector('.dc-plot');
    var D = rows.map(function(r){ return { k: r.querySelector('th').textContent, v: +r.querySelector('td').textContent.replace(/,/g, '') }; });
    if(!plot || D.length < 2 || D.some(function(d){ return !isFinite(d.v); })) return;
    var W, H = 230, L = 18, R = 18, T = 34, B = 40, P, svg, NS = 'http://www.w3.org/2000/svg', cur = -1;
    var lo = Math.min.apply(null, D.map(function(d){ return d.v; })), hi = Math.max.apply(null, D.map(function(d){ return d.v; }));
    var lo0 = lo, hi0 = hi, pad = (hi - lo) * .35; lo -= pad; hi += pad;
    var tip = document.createElement('p'); tip.className = 'dc-tip'; tip.setAttribute('aria-live', 'polite');
    // 画面の幅に合わせて描く（SVG の1単位＝画面の1px。スマホでも字と点が小さくならない）
    function draw(){
      var w = Math.max(280, Math.round(plot.getBoundingClientRect().width));
      if(w === W && svg) return; W = w; L = W < 420 ? 30 : 18;
      var X = function(i){ return L + i * (W - L - R) / (D.length - 1); }, Y = function(v){ return T + (hi - v) / (hi - lo) * (H - T - B); };
      P = D.map(function(d, i){ return [X(i), Y(d.v)]; }); var d0 = 'M' + P[0].join(' ');
      for(var i = 1; i < P.length; i++){ var a = P[i - 1], b = P[i], m = (b[0] - a[0]) * .42; d0 += 'C' + (a[0] + m) + ' ' + a[1] + ' ' + (b[0] - m) + ' ' + b[1] + ' ' + b[0] + ' ' + b[1]; }
      var fresh = !svg; if(fresh){ svg = document.createElementNS(NS, 'svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); }
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      // 目盛り：いちばん高い年と低い年の値（兆円）を左端に
      var h = '<path class="dc-base" d="M' + L + ' ' + (H - B + 8) + 'H' + (W - R) + '"/>';
      [hi0, lo0].forEach(function(v){ var y = Y(v); h += '<path class="dc-grid" d="M' + L + ' ' + y + 'H' + (W - R) + '"/><text class="dc-ax" x="' + (L - 4) + '" y="' + (y - 5) + '">' + (v / 1e6).toFixed(1) + '兆円</text>'; });
      h += '<path class="dc-wash" d="' + d0 + '"/><path class="dc-line" pathLength="1" d="' + d0 + '"/>';
      P.forEach(function(p, i){ h += '<g class="dc-pt" data-i="' + i + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="5"/><text x="' + p[0] + '" y="' + (H - 14) + '">' + D[i].k.replace('年3月期', '') + '</text></g>'; });
      svg.innerHTML = h;
      if(fresh){ plot.appendChild(svg); plot.appendChild(tip); }
      if(cur >= 0) show(cur);
    }
    function show(i){
      cur = i; var p = P[i], prev = i ? (D[i].v / D[i - 1].v - 1) * 100 : null;
      var pw = plot.clientWidth, k = pw / W, px = p[0] * k, py = p[1] * k;
      // 狭い画面では増減を2行目に。吹き出しは枠の中に収め、上に入らないときは点の下に出す
      tip.textContent = D[i].k + '　' + (D[i].v / 1e6).toFixed(2) + '兆円' + (prev === null ? '' : (pw < 420 ? '\n' : '') + '（前の期から ' + (prev >= 0 ? '+' : '') + prev.toFixed(1) + '%）');
      var tw = tip.offsetWidth, th = tip.offsetHeight, top = py - th - 14;
      if(top < 0) top = py + 14;
      tip.style.left = Math.max(0, Math.min(pw - tw, px - tw / 2)) + 'px'; tip.style.top = top + 'px';
      tip.classList.add('on');
      [].forEach.call(svg.querySelectorAll('.dc-pt'), function(g){ g.classList.toggle('on', +g.getAttribute('data-i') === i); });
    }
    draw();
    if('ResizeObserver' in window) new ResizeObserver(function(){ draw(); }).observe(plot);
    function near(e){ var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, best = 0;
      P.forEach(function(p, i){ if(Math.abs(p[0] - x) < Math.abs(P[best][0] - x)) best = i; }); show(best); }
    svg.addEventListener('pointermove', near);
    svg.addEventListener('pointerdown', near);   // スマホ：指で軽く触れただけでも出す
    svg.addEventListener('pointerleave', function(e){ if(e.pointerType === 'mouse') tip.classList.remove('on'); });
    // キーボードでも：表の行に触れたら同じ点を出す
    fig.classList.add('on');
    rows.forEach(function(r, i){ r.tabIndex = 0; r.addEventListener('focus', function(){ show(i); }); r.addEventListener('pointerenter', function(){ show(i); }); });
    if(reduce || !('IntersectionObserver' in window)) return;
    // 線を引く：長さは pathLength で 1 にそろえる（幅が変わって描き直しても途中で切れない）
    fig.classList.add('wait');
    var io = new IntersectionObserver(function(es){ if(es[0].isIntersecting){ io.disconnect(); fig.classList.remove('wait'); fig.classList.add('draw'); } }, { threshold: .45 });
    io.observe(fig);
  });

  /* ---------- 実演2：ケース問題を1問だけ解く ---------- */
  document.querySelectorAll('.demo-q').forEach(function(q){
    var res = q.querySelector('.q-res'), bs = [].slice.call(q.querySelectorAll('.q-opts button'));
    if(!res || !bs.length) return;
    q.classList.add('on');
    var label = { '◎': '最善', '○': '方向は合うが足りない', '△': '値段が合わない', '×': '外れ' };
    bs.forEach(function(b){
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function(){
        bs.forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); x.classList.toggle('pick', x === b); });
        var g = b.getAttribute('data-g');
        res.innerHTML = ''; var m = document.createElement('b'); m.className = 'q-g' + (g === '◎' ? ' best' : ''); m.textContent = g;
        var t = document.createElement('span'); t.textContent = '（' + label[g] + '）' + b.getAttribute('data-r');
        res.appendChild(m); res.appendChild(t);
        if(g === '◎'){ var e = document.createElement('span'); e.className = 'q-why'; e.textContent = 'マーケの最初の一歩は「誰に」。まず払える額で相手を絞り、人数×来る割合×回数で目標に届くかを確かめます。'; res.appendChild(e); }
        res.classList.remove('shown'); void res.offsetWidth; res.classList.add('shown');
      });
    });
  });
})();
