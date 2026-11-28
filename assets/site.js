/* 共享动画、卡片、邮箱、滚动控件和实时时钟 */
(function () {
  "use strict";
  function dec(t) {
    try {
      var bin = atob(String(t).split("").reverse().join(""));
      try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
    } catch (e) { return ""; }
  }
  function enc(x) {
    try { return btoa(unescape(encodeURIComponent(x))).split("").reverse().join(""); } catch (e) { return ""; }
  }
  var mailEl = document.getElementById("jl-mail-text");
  var MAIL = dec(mailEl ? mailEl.getAttribute("data-mail") : "");
  if (mailEl && !mailEl.textContent.trim()) mailEl.textContent = MAIL;
  var mailBtn = document.getElementById("jl-mail");
  if (mailBtn && MAIL) mailBtn.setAttribute("aria-label", "复制邮箱地址 " + MAIL);
  window.JLSecret = { mail: MAIL, enc: enc, dec: dec };
})();

(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. 彩色粒子背景（增强版：星尘层 + 鼠标引力漩涡 + 点击冲击波 + 滚动视差） ---------- */
  var canvas = document.getElementById("jl-particles");
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext("2d");
    if (ctx) initBackground(ctx);
  }
  function initBackground(ctx) {
    var colors = [
      [0, 168, 212],
      [124, 77, 255],
      [255, 122, 184],
      [245, 168, 86],
      [78, 205, 160]
    ];
    var parts = [];   /* 主粒子：彩色、发光、互相连线 */
    var dust = [];    /* 星尘层：数量多、体积小、缓缓上浮 */
    var bokeh = [];   /* 大光斑：负责背景的空气感 */
    var burst = [];   /* 点击爆发粒子 */
    var rings = [];   /* 点击冲击波光环 */
    var W = 0, H = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var LINK = 152;
    var rafOn = false, rafId = null;
    var pointer = { x: -9999, y: -9999, on: false, power: 1 };
    var lastScrollY = window.pageYOffset || 0;

    function rnd(a, b) { return a + Math.random() * (b - a); }
    function clamp(v, m) { return v > m ? m : (v < -m ? -m : v); }

    function initParts() {
      var count = Math.round(Math.min(132, Math.max(52, (W * H) / 12000)));
      parts = [];
      for (var i = 0; i < count; i++) {
        parts.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: rnd(1.8, 5.4),
          vx: rnd(-0.32, 0.32),
          vy: rnd(-0.32, 0.32),
          a: rnd(0.52, 0.92),
          tw: Math.random() * Math.PI * 2,
          tws: rnd(0.008, 0.028),
          c: colors[i % colors.length]
        });
      }
    }

    function initDust() {
      var count = Math.round(Math.min(160, Math.max(56, (W * H) / 10500)));
      dust = [];
      for (var i = 0; i < count; i++) {
        dust.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: rnd(0.5, 1.7),
          vx: rnd(-0.14, 0.14),
          vy: rnd(-0.44, -0.10),
          a: rnd(0.14, 0.48),
          tw: Math.random() * Math.PI * 2,
          tws: rnd(0.012, 0.05),
          c: colors[(Math.random() * colors.length) | 0]
        });
      }
    }

    function initBokeh() {
      bokeh = [];
      for (var i = 0; i < 8; i++) {
        bokeh.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 95 + Math.random() * 155,
          vx: (Math.random() - 0.5) * 0.22,
          vy: (Math.random() - 0.5) * 0.22,
          a: 0.07 + Math.random() * 0.09,
          c: colors[i % colors.length]
        });
      }
    }

    function drawBokeh() {
      for (var i = 0; i < bokeh.length; i++) {
        var b = bokeh[i];
        b.x += b.vx;
        b.y += b.vy;
        if (b.x < -b.r) b.x = W + b.r;
        if (b.x > W + b.r) b.x = -b.r;
        if (b.y < -b.r) b.y = H + b.r;
        if (b.y > H + b.r) b.y = -b.r;
        var rgb = b.c[0] + "," + b.c[1] + "," + b.c[2];
        var g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        g.addColorStop(0, "rgba(" + rgb + "," + (b.a).toFixed(3) + ")");
        g.addColorStop(0.55, "rgba(" + rgb + "," + (b.a * 0.38).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + rgb + ",0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* 鼠标（或手指）引力场：把附近粒子吸过来并绕着光标转，形成漩涡 */
    function swirl(p) {
      if (!pointer.on) return;
      var dx = pointer.x - p.x, dy = pointer.y - p.y;
      var d2 = dx * dx + dy * dy;
      var R = 215;
      if (d2 > R * R || d2 < 4) return;
      var d = Math.sqrt(d2);
      var f = (1 - d / R) * 0.05 * pointer.power;
      p.vx += (dx / d) * f * 0.5 - (dy / d) * f;
      p.vy += (dy / d) * f * 0.5 + (dx / d) * f;
    }

    function drawDust() {
      for (var i = 0; i < dust.length; i++) {
        var d = dust[i];
        d.x += d.vx;
        d.y += d.vy;
        d.tw += d.tws;
        if (d.y < -8) { d.y = H + 8; d.x = Math.random() * W; }
        if (d.x < -8) d.x = W + 8;
        if (d.x > W + 8) d.x = -8;
        var a = d.a * (0.55 + 0.45 * Math.sin(d.tw));
        ctx.beginPath();
        ctx.fillStyle = "rgba(" + d.c[0] + "," + d.c[1] + "," + d.c[2] + "," + a.toFixed(3) + ")";
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawBurst() {
      for (var i = burst.length - 1; i >= 0; i--) {
        var p = burst[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.955;
        p.vy = p.vy * 0.955 + 0.045;   /* 一点点下坠，像烟花落下来 */
        p.life -= 0.018;
        if (p.life <= 0) { burst.splice(i, 1); continue; }
        var rgb = p.c[0] + "," + p.c[1] + "," + p.c[2];
        ctx.beginPath();
        ctx.fillStyle = "rgba(" + rgb + "," + (p.life * 0.9).toFixed(3) + ")";
        ctx.shadowColor = "rgba(" + rgb + ",0.6)";
        ctx.shadowBlur = 10;
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      for (var k = rings.length - 1; k >= 0; k--) {
        var r = rings[k];
        r.r += 5.4;
        r.life -= 0.032;
        if (r.life <= 0) { rings.splice(k, 1); continue; }
        ctx.beginPath();
        ctx.strokeStyle = "rgba(124,77,255," + (r.life * 0.34).toFixed(3) + ")";
        ctx.lineWidth = 1.6;
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    /* 点击：爆发一圈彩色粒子 + 冲击波把附近粒子推开 */
    function boom(x, y) {
      var n = 24;
      for (var i = 0; i < n; i++) {
        var ang = (Math.PI * 2 * i) / n + rnd(-0.16, 0.16);
        var sp = rnd(2.0, 6.2);
        burst.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          r: rnd(1.4, 3.6),
          life: 1,
          c: colors[(Math.random() * colors.length) | 0]
        });
      }
      rings.push({ x: x, y: y, r: 8, life: 1 });
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        var dx = p.x - x, dy = p.y - y, d2 = dx * dx + dy * dy;
        if (d2 < 250 * 250 && d2 > 1) {
          var d = Math.sqrt(d2), f = (1 - d / 250) * 3.4;
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
      }
      pointer.x = x; pointer.y = y; pointer.on = true; pointer.power = 2.4;
    }

    function resize() {
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParts();
      initDust();
      initBokeh();
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      drawBokeh();
      drawDust();

      /* 粒子之间的彩色连线：颜色取两端粒子的中间色 */
      for (var i = 0; i < parts.length; i++) {
        for (var j = i + 1; j < parts.length; j++) {
          var a1 = parts[i], b1 = parts[j];
          var dx = a1.x - b1.x, dy = a1.y - b1.y;
          var d2 = dx * dx + dy * dy;
          if (d2 < LINK * LINK) {
            var al = (1 - Math.sqrt(d2) / LINK) * 0.24;
            var r = (a1.c[0] + b1.c[0]) >> 1;
            var g = (a1.c[1] + b1.c[1]) >> 1;
            var b = (a1.c[2] + b1.c[2]) >> 1;
            ctx.strokeStyle = "rgba(" + r + "," + g + "," + b + "," + al.toFixed(3) + ")";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a1.x, a1.y);
            ctx.lineTo(b1.x, b1.y);
            ctx.stroke();
          }
        }
      }

      /* 光标与附近粒子的牵引线 + 光标光晕 */
      if (pointer.on) {
        for (var m = 0; m < parts.length; m++) {
          var p2 = parts[m];
          var pdx = pointer.x - p2.x, pdy = pointer.y - p2.y;
          var pd2 = pdx * pdx + pdy * pdy;
          if (pd2 < 170 * 170) {
            var pa = (1 - Math.sqrt(pd2) / 170) * 0.3 * Math.min(1, pointer.power);
            ctx.strokeStyle = "rgba(0,160,196," + pa.toFixed(3) + ")";
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(pointer.x, pointer.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
        var glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 130);
        glow.addColorStop(0, "rgba(124,77,255," + (0.11 * Math.min(1.4, pointer.power)).toFixed(3) + ")");
        glow.addColorStop(1, "rgba(124,77,255,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 130, 0, Math.PI * 2);
        ctx.fill();
      }

      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        swirl(p);
        p.vx = clamp(p.vx * 0.988, 2.8);
        p.vy = clamp(p.vy * 0.988, 2.8);
        p.x += p.vx;
        p.y += p.vy;
        p.tw += p.tws;
        if (p.x < -14) p.x = W + 14;
        if (p.x > W + 14) p.x = -14;
        if (p.y < -14) p.y = H + 14;
        if (p.y > H + 14) p.y = -14;

        var al2 = p.a * (0.7 + 0.3 * Math.sin(p.tw));
        var rgb2 = p.c[0] + "," + p.c[1] + "," + p.c[2];
        ctx.beginPath();
        ctx.fillStyle = "rgba(" + rgb2 + "," + al2.toFixed(3) + ")";
        ctx.shadowColor = "rgba(" + rgb2 + ",0.55)";
        ctx.shadowBlur = 14;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      drawBurst();

      /* 光标热度慢慢回落 */
      if (pointer.power > 1) pointer.power -= (pointer.power - 1) * 0.06;

      if (!reduceMotion && rafOn) rafId = requestAnimationFrame(draw);
    }

    /* --- 交互绑定：鼠标 / 触摸 / 点击 / 滚动视差 --- */
    function movePointer(x, y) {
      var dx = x - pointer.x, dy = y - pointer.y;
      var sp = Math.min(3, Math.sqrt(dx * dx + dy * dy) / 26);
      pointer.x = x; pointer.y = y; pointer.on = true;
      pointer.power = Math.max(pointer.power, 1 + sp);
    }
    window.addEventListener("pointermove", function (e) { movePointer(e.clientX, e.clientY); }, { passive: true });
    window.addEventListener("pointerleave", function () { pointer.on = false; });
    window.addEventListener("blur", function () { pointer.on = false; });
    document.addEventListener("touchmove", function (e) {
      var t = e.touches && e.touches[0];
      if (t) movePointer(t.clientX, t.clientY);
    }, { passive: true });
    document.addEventListener("click", function (e) {
      if (reduceMotion) return;
      var tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      boom(e.clientX, e.clientY);
    });
    window.addEventListener("scroll", function () {
      var y = window.pageYOffset || 0;
      var d = y - lastScrollY;
      lastScrollY = y;
      if (!d) return;
      for (var i = 0; i < parts.length; i++) { parts[i].vy -= d * 0.0018; }
      for (var j = 0; j < dust.length; j++) { dust[j].y += d * 0.045; }
    }, { passive: true });

    var rt = null;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(resize, 180);
    });
    resize();
    if (reduceMotion) {
      draw();
    } else {
      rafOn = true;
      requestAnimationFrame(draw);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          rafOn = false;
          if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        } else if (!rafOn) {
          rafOn = true;
          requestAnimationFrame(draw);
        }
      });
    }
  }

  /* ---------- 3. 滚动升起：下滑时区块从下方缓慢升起 ---------- */
  var reveals = Array.prototype.slice.call(document.querySelectorAll(".jl-reveal"));

  /* 同组错位：同一个父容器里的元素按顺序错开 90ms，像一层层升上来 */
  reveals.forEach(function (el) {
    if (el.classList.contains("jl-card")) return; /* 三张卡片走 CSS nth-child 延迟 */
    var p = el.parentElement, i = 0, kids = p ? p.children : [];
    for (var k = 0; k < kids.length; k++) {
      if (kids[k] === el) break;
      if (kids[k].classList && kids[k].classList.contains("jl-reveal")) i++;
    }
    el.style.transitionDelay = Math.min(i * 0.09, 0.45) + "s";
  });

  function riseIn(el) { el.classList.add("jl-in"); }

  if ("IntersectionObserver" in window) {
    function revealVisible(entries, observer) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          riseIn(en.target);
          observer.unobserve(en.target);
        }
      });
    }
    var io = new IntersectionObserver(revealVisible, { threshold: 0.06, rootMargin: "0px 0px -6% 0px" });
    var footerIO = new IntersectionObserver(revealVisible, { threshold: 0.06 });
    reveals.forEach(function (el) {
      (el.classList.contains("jl-footer") ? footerIO : io).observe(el);
    });
  } else {
    /* 老浏览器兜底：滚动时逐块检查位置 */
    var pending = reveals.slice();
    function checkRise() {
      pending = pending.filter(function (el) {
        var r = el.getBoundingClientRect();
        var bottomEdge = window.innerHeight * (el.classList.contains("jl-footer") ? 1 : 0.94);
        if (r.top < bottomEdge && r.bottom > -r.height * 0.2) { riseIn(el); return false; }
        return true;
      });
      if (!pending.length) window.removeEventListener("scroll", checkRise);
    }
    window.addEventListener("scroll", checkRise, { passive: true });
    checkRise();
  }

  /* ---------- 4. 卡片点击弹跳（不跳转） ---------- */
  function pop(el) {
    el.classList.remove("jl-pop");
    void el.offsetWidth;
    el.classList.add("jl-pop");
  }
  document.querySelectorAll(".jl-card").forEach(function (card) {
    card.addEventListener("click", function (e) {
      e.preventDefault();
      pop(card);
    });
    card.addEventListener("keydown", function (e) {
      if (e.target === card && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        pop(card);
      }
    });
    card.addEventListener("animationend", function () {
      card.classList.remove("jl-pop");
    });
  });

  /* ---------- 5. 邮箱一键复制 ---------- */
  var mailBtn = document.getElementById("jl-mail");
  var mailHint = document.getElementById("jl-mail-hint");
  var MAIL = (window.JLSecret && window.JLSecret.mail) || "";
  if (mailBtn) {
    mailBtn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      pop(mailBtn.closest(".jl-card"));
      function done(ok) {
        if (!mailHint) return;
        mailHint.textContent = ok ? "已复制，快去粘贴吧" : "复制失败，请手动长按选择";
        mailHint.classList.add("jl-done");
        setTimeout(function () {
          mailHint.textContent = "点一下邮箱，自动复制到剪贴板";
          mailHint.classList.remove("jl-done");
        }, 2400);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(MAIL).then(function () { done(true); }, function () { done(false); });
      } else {
        var ta = document.createElement("textarea");
        ta.value = MAIL;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
        document.body.removeChild(ta);
        done(ok);
      }
    });
  }
})();

(function () {
  "use strict";

  /* ---------- 1. 顶部滚动进度条 + 回到顶部 ---------- */
  var bar = document.getElementById("jl-progress");
  var topBtn = document.getElementById("jl-top");
  function onScroll() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var y = window.pageYOffset || doc.scrollTop || 0;
    if (bar) bar.style.width = (max > 0 ? Math.min(100, (y / max) * 100) : 0) + "%";
    if (topBtn) {
      if (y > window.innerHeight * 0.9) topBtn.classList.add("jl-top--on");
      else topBtn.classList.remove("jl-top--on");
    }
  }
  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { onScroll(); ticking = false; });
  }, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  onScroll();

  if (topBtn) {
    topBtn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------- 2. 实时时钟 + 按时段问候 ---------- */
  var clock = document.getElementById("jl-clock");
  var dateEl = document.getElementById("jl-date");
  var greet = document.getElementById("jl-greet");
  var WEEK = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function tick() {
    var d = new Date();
    clock.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    if (dateEl) {
      dateEl.textContent = d.getFullYear() + " 年 " + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日 · " + WEEK[d.getDay()];
    }
  }
  function sayHello() {
    if (!greet) return;
    var h = new Date().getHours();
    var word = "你好呀";
    if (h >= 5 && h < 11) word = "早上好";
    else if (h >= 11 && h < 14) word = "中午好";
    else if (h >= 14 && h < 18) word = "下午好";
    else if (h >= 18 && h < 23) word = "晚上好";
    else word = "夜深了";
    var tail = "欢迎来到玖莉安的小站，随便逛逛";
    if (h >= 23 || h < 5) tail = "还没睡吗，注意休息呀";
    greet.innerHTML = "<b>" + word + "</b>，" + tail;
  }
  if (!clock) return;
  tick();
  sayHello();
  var clockTimer = setInterval(tick, 1000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      clearInterval(clockTimer); clockTimer = null;
    } else if (!clockTimer) {
      tick(); clockTimer = setInterval(tick, 1000);
    }
  });
})();

(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COLORS = ['#00a0c4', '#7c4dff', '#ff7ab8', '#f5a856'];

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* ---------- 1. 提示条 ---------- */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'jl-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    void toastEl.offsetWidth;
    toastEl.classList.add('jl-toast--on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('jl-toast--on'); }, 2800);
  }

  /* ---------- 2. 点击飘散小星星 ---------- */
  function spark(x, y, rain) {
    var el = document.createElement('i');
    el.className = 'jl-spark' + (rain ? ' jl-spark--rain' : '');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.backgroundColor = pick(COLORS);
    el.style.setProperty('--dx', rand(-52, 52).toFixed(1) + 'px');
    el.style.setProperty('--dy', rain ? '0px' : rand(-78, -16).toFixed(1) + 'px');
    el.style.setProperty('--rot', rand(-200, 200).toFixed(0) + 'deg');
    if (rain) {
      var sz = rand(7, 16).toFixed(1);
      el.style.width = sz + 'px';
      el.style.height = sz + 'px';
      el.style.animationDuration = rand(1.1, 2.0).toFixed(2) + 's';
    }
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, rain ? 2100 : 1000);
  }
  if (!reduce) {
    document.addEventListener('click', function (e) {
      if (typeof e.clientX !== 'number') return;
      for (var i = 0; i < 6; i++) {
        spark(e.clientX + rand(-9, 9), e.clientY + rand(-9, 9), false);
      }
    }, { passive: true });
  }

  /* ---------- 6. 彩蛋：连点导航栏名字五次 ---------- */
  var brand = document.querySelector('.jl-nav-brand');
  var taps = 0, tapTimer = null, found = false;
  function meteorShower() {
    if (reduce) return;
    for (var i = 0; i < 46; i++) {
      (function (n) {
        setTimeout(function () {
          spark(rand(0, window.innerWidth), rand(-30, 60), true);
        }, n * 34);
      })(i);
    }
  }
  if (brand) {
    brand.style.cursor = 'pointer';
    brand.addEventListener('click', function () {
      taps += 1;
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { taps = 0; }, 1500);
      if (taps >= 5) {
        taps = 0;
        meteorShower();
        toast(found ? '流星雨再来一场' : '你发现了小彩蛋，送你一场流星雨');
        found = true;
      }
    });
  }
})();
