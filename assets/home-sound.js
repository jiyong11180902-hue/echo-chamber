/*
 * 첫 화면 배경: "소리가 울리는" 장면(캔버스 2D, 외부 라이브러리 없음).
 * - 소리 나는 곳에서 반향 고리가 퍼지고, 가로 음파 줄이 그 근처에서 크게 떨립니다.
 * - 마우스를 따라 소리 나는 곳이 조금 움직이고, 화면을 누르면 큰 울림이 하나 퍼집니다.
 * - 첫 화면이 안 보이거나 탭이 숨으면 멈춥니다. "동작 줄이기" 설정이면 한 장만 그립니다.
 */
(function () {
  'use strict';
  var cv = document.getElementById('sound');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var hero = cv.closest('.hero') || cv.parentNode;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, DPR = 1, t = 0, last = 0, running = false, visible = true, spawnAt = 0;
  var src = { x: 0, y: 0, tx: 0, ty: 0 };
  var rings = [];
  var LIME = [135, 230, 75], TEAL = [64, 214, 196];

  function home() { return { x: W * (W < 760 ? 0.62 : 0.72), y: H * (W < 760 ? 0.36 : 0.5) }; }
  function size() {
    var r = hero.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 1.6);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var h = home(); src.tx = h.x; src.ty = h.y;
    if (!src.x) { src.x = h.x; src.y = h.y; }
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }

  function spawn(power, x, y) { rings.push({ x: x == null ? src.x : x, y: y == null ? src.y : y, r: 8, p: power, seed: Math.random() * 6.28 }); if (rings.length > 26) rings.shift(); }

  // 반향 고리: 원 둘레가 소리 압력처럼 조금씩 출렁입니다.
  function drawRing(g) {
    var max = Math.hypot(W, H) * 0.9;
    var life = 1 - g.r / max;
    if (life <= 0) return false;
    var a = life * life * 0.55 * g.p;
    var col = mix(LIME, TEAL, 1 - life);
    ctx.beginPath();
    for (var i = 0; i <= 96; i++) {
      var th = i / 96 * Math.PI * 2;
      var wob = Math.sin(th * 6 + g.seed + t * 1.6) * 3 * life * g.p + Math.sin(th * 13 - t * 2.4) * 1.4 * life;
      var rr = g.r + wob;
      var px = g.x + Math.cos(th) * rr, py = g.y + Math.sin(th) * rr * 0.92;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.strokeStyle = rgba(col, a * 0.35); ctx.lineWidth = 7 * life + 1; ctx.stroke();
    ctx.strokeStyle = rgba(col, a); ctx.lineWidth = 1.2; ctx.stroke();
    return true;
  }

  // 가로 음파 줄: 소리 나는 곳 근처일수록 크게 떨립니다(종 모양 감쇠).
  function drawWaves() {
    var n = 7, step = Math.max(4, W / 260);
    for (var k = 0; k < n; k++) {
      var off = (k - (n - 1) / 2);
      var baseY = src.y + off * Math.min(26, H * 0.03);
      var amp = (H * 0.16) * (1 - Math.abs(off) / n) * (0.75 + 0.25 * Math.sin(t * 0.9 + k));
      var col = mix(TEAL, LIME, k / (n - 1));
      ctx.beginPath();
      for (var x = -10; x <= W + 10; x += step) {
        var d = (x - src.x) / (W * 0.22);
        var env = Math.exp(-d * d);
        var y = baseY + env * amp * (Math.sin(x * 0.021 - t * 3.1 + k * 0.7) * 0.6 + Math.sin(x * 0.047 + t * 2.2 - k) * 0.3 + Math.sin(x * 0.009 + t * 0.8) * 0.4);
        if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      var a = 0.1 + 0.16 * (1 - Math.abs(off) / n);
      ctx.strokeStyle = rgba(col, a * 0.4); ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = rgba(col, a + 0.1); ctx.lineWidth = 1.1; ctx.stroke();
    }
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; t += dt;
    src.x += (src.tx - src.x) * 0.04; src.y += (src.ty - src.y) * 0.04;
    if (t > spawnAt) { spawn(0.7); spawnAt = t + 0.95; }
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    // 소리 나는 곳의 빛
    var glow = ctx.createRadialGradient(src.x, src.y, 0, src.x, src.y, Math.max(W, H) * 0.45);
    glow.addColorStop(0, 'rgba(135,230,75,0.16)'); glow.addColorStop(0.35, 'rgba(64,214,196,0.06)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    drawWaves();
    var speed = Math.max(W, H) * 0.16;
    rings = rings.filter(function (g) { g.r += speed * dt * (0.8 + g.p * 0.4); return drawRing(g); });
    // 소리 나는 점
    ctx.beginPath(); ctx.arc(src.x, src.y, 3.2, 0, Math.PI * 2); ctx.fillStyle = 'rgba(220,255,190,0.9)'; ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    if (running) requestAnimationFrame(frame);
  }
  function start() { if (running || still || !visible || document.hidden) return; running = true; last = 0; requestAnimationFrame(frame); }
  function stop() { running = false; }

  size();
  if (still) {
    // 동작 줄이기: 고리가 퍼진 한 장면만 그립니다.
    for (var i = 0; i < 8; i++) rings.push({ x: src.x, y: src.y, r: 30 + i * Math.max(W, H) * 0.08, p: 0.8, seed: i });
    t = 1; running = false; frame(16);
  } else { start(); }

  window.addEventListener('resize', function () { size(); if (still) frame(16); });
  hero.addEventListener('pointermove', function (e) {
    if (still) return;
    var r = hero.getBoundingClientRect(), h = home();
    src.tx = h.x + (e.clientX - r.left - h.x) * 0.18; src.ty = h.y + (e.clientY - r.top - h.y) * 0.18;
  });
  hero.addEventListener('pointerleave', function () { var h = home(); src.tx = h.x; src.ty = h.y; });
  hero.addEventListener('pointerdown', function (e) {
    if (still || e.target.closest('a,button,input,textarea')) return;
    var r = hero.getBoundingClientRect();
    spawn(1.6, e.clientX - r.left, e.clientY - r.top);
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }).observe(hero);
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
})();
