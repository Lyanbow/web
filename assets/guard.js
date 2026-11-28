/* =====================================================================
   玖莉安的小站 · 反爬虫 / 防机器人 前端防护
   ---------------------------------------------------------------------
   一共 8 层，全部可在下面 CFG 里单独开关：
     1. 快捷键拦截   禁用 F12 / Ctrl+Shift+I / Ctrl+U / Ctrl+S / 右键 / 复制 / 拖图
     2. DevTools 检测 窗口尺寸差 + console 取值陷阱，打开控制台弹出提示层
     3. 自动化特征    navigator.webdriver、$cdc_、_selenium、callPhantom 等全局污染
     4. UA 黑名单     python / curl / scrapy / headless / bot / spider ... 直接拦
     5. 无头浏览器    plugins 为空、languages 缺失、SwiftShader 软渲染、outer 宽高为 0
     6. 行为分析      是否有人类轨迹：鼠标移动、点击前是否移动、操作间隔是否过于规整
     7. 蜜罐表单      页尾隐藏表单，脚本自动填写即判定为机器人
     8. 频率熔断      1 秒内交互次数超阈值直接熔断
   命中「硬特征」→ 全屏封锁层（可点“我是真人”走算术验证解锁）
   累计「可疑分」→ 弹出人机算术验证；连错 3 次进入冷却，
   冷却与失败次数写入 localStorage：刷新页面、新开标签页都绕不过；
   反复触发冷却会递增（60s → 180s → 540s → 封顶 30 分钟），验证通过才清零
   说明：纯前端防护只能抬高门槛、拦掉绝大多数脚本与低阶机器人；
         真要挡住专业爬虫，仍需服务端配合（UA/IP 频控、签名、验证码、WAF）。
   ===================================================================== */
(function () {
  'use strict';

  /* ---------------- 配置：想关哪层就改 false ---------------- */
  var CFG = {
    enabled: true,
    blockContextMenu: true,      // 禁用右键菜单
    blockCopyCut: true,          // 禁用复制 / 剪切（输入框内不受影响）
    blockPasteOutsideInput: true,// 禁用页面空白处粘贴（防控制台注入）
    blockSaveShortcuts: true,    // 禁用 Ctrl+S 另存、Ctrl+P 打印
    blockDevtoolsShortcuts: true,// 禁用 F12 / Ctrl+Shift+I/J/C、Ctrl+U
    devtoolsOverlay: true,       // 打开控制台时弹出提示层
    botSignalCheck: true,        // 自动化全局变量 / UA 检测
    headlessCheck: true,         // 无头浏览器特征检测
    behaviorCheck: true,         // 人类行为轨迹分析
    honeypotCheck: true,         // 蜜罐表单
    rateLimitCheck: true,        // 高频交互熔断
    frameBust: false,            // 禁止被 iframe 嵌套（站点自己没嵌 iframe 再开）
    suspicionThreshold: 5,       // 可疑分达到几分就弹人机验证
    maxChallengeFails: 3,        // 验证连错几次进冷却
    cooldownSeconds: 60,         // 首次冷却时长（秒），再犯按 3 倍递增
    cooldownMaxSeconds: 1800,    // 冷却封顶（秒）
    passTtlMinutes: 30,          // 验证通过后多久内不再打扰
    verbose: false               // true = 控制台输出判定明细（调试用）
  };

  if (!CFG.enabled) return;

  var SKEY = { pass: 'jl-guard-pass-v1', cool: 'jl-guard-cool-v1', log: 'jl-guard-log-v1',
               fails: 'jl-guard-fails-v1', locks: 'jl-guard-locks-v1', pending: 'jl-guard-pending-v1' };
  var score = 0, blocked = false, challenged = false;
  var logs = [];

  /* ---------------- 小工具 ---------------- */
  function ss(k, v) {                       // localStorage 安全读写（无痕/禁用时不炸）
    try {
      if (v === undefined) return window.localStorage.getItem(k);
      window.localStorage.setItem(k, v);
    } catch (e) { /* ignore */ }
    return null;
  }
  function readFails() {                    // 失败次数跨刷新持久化（30 分钟过期）
    try {
      var o = JSON.parse(ss(SKEY.fails) || 'null');
      if (!o || Date.now() - o.t > 30 * 60000) return 0;
      return o.n | 0;
    } catch (e) { return 0; }
  }
  function writeFails(n) { ss(SKEY.fails, JSON.stringify({ n: n, t: Date.now() })); }
  var failed = readFails();
  function say(tag, msg) {
    logs.push({ t: Date.now(), tag: tag, msg: msg });
    if (logs.length > 60) logs.shift();
    ss(SKEY.log, JSON.stringify(logs.slice(-30)));
    if (CFG.verbose && window.console) console.warn('[JL-Guard]', tag, msg);
  }
  function hasPass() {
    var raw = ss(SKEY.pass);
    if (!raw) return false;
    var p = raw.split('|');
    return p.length === 2 && (Date.now() - Number(p[1])) < CFG.passTtlMinutes * 60000;
  }
  function coolLeft() {
    var v = Number(ss(SKEY.cool) || 0);
    return v > Date.now() ? Math.ceil((v - Date.now()) / 1000) : 0;
  }

  /* ---------------- 访客指纹（用于会话标识 / 日志） ---------------- */
  function cyrb128(str) {
    var h = [1779033703, 3144134277, 1013904242, 2773480762];
    for (var i = 0; i < str.length; i++) {
      var k = str.charCodeAt(i);
      h = h.map(function (x, j) { return (x ^ k) * (j + 7) | 0; });
    }
    return h;
  }
  function fingerprint() {
    var gl = null;
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (g) {
        var d = g.getExtension('WEBGL_debug_renderer_info');
        if (d) gl = g.getParameter(d.UNMASKED_RENDERER_WEBGL) + '|' + g.getParameter(d.UNMASKED_VENDOR_WEBGL);
      }
    } catch (e) { /* ignore */ }
    var seed = [
      navigator.userAgent, navigator.language, (navigator.languages || []).join(','),
      screen.width + 'x' + screen.height + 'x' + screen.colorDepth,
      new Date().getTimezoneOffset(), navigator.hardwareConcurrency || 0,
      navigator.platform || '', gl || 'nogl'
    ].join('#');
    var h = cyrb128(seed), out = '';
    for (var i = 0; i < h.length; i++) out += ('00000000' + (h[i] >>> 0).toString(16)).slice(-8);
    return out.slice(0, 16);
  }
  var FP = fingerprint();

  /* ---------------- 界面：封锁层 / 人机验证层 ---------------- */
  var mask = null;
  function ensureMask() {
    if (mask) return mask;
    mask = document.createElement('div');
    mask.className = 'jl-guard-mask';
    mask.id = 'jl-guard-mask';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');
    document.body.appendChild(mask);
    return mask;
  }
  function note(text) {                       // 轻量提示条
    var n = document.getElementById('jl-guard-note');
    if (!n) {
      n = document.createElement('div');
      n.id = 'jl-guard-note';
      n.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);' +
        'z-index:2147483001;padding:10px 18px;border-radius:999px;font-size:13px;color:#fff;' +
        'background:linear-gradient(120deg,#00a0c4,#7c4dff);box-shadow:0 14px 30px -14px rgba(124,77,255,.7);' +
        'opacity:0;transition:opacity .25s ease,transform .25s ease;pointer-events:none;' +
        'font-family:Inter,"PingFang SC","Microsoft YaHei",sans-serif;max-width:82vw;text-align:center';
      document.body.appendChild(n);
    }
    n.textContent = text;
    requestAnimationFrame(function () {
      n.style.opacity = '1';
      n.style.transform = 'translateX(-50%) translateY(0)';
    });
    clearTimeout(n._t);
    n._t = setTimeout(function () {
      n.style.opacity = '0';
      n.style.transform = 'translateX(-50%) translateY(20px)';
    }, 2200);
  }

  function showBlock(reason) {
    if (blocked) return;
    blocked = true;
    say('block', reason);
    var m = ensureMask();
    m.innerHTML =
      '<div class="jl-guard-box">' +
      '<div class="jl-guard-emoji">🛡️</div>' +
      '<p class="jl-guard-title">访问受限</p>' +
      '<p class="jl-guard-desc">这个小站开了防护，检测到疑似<strong>脚本 / 机器人</strong>的访问特征。<br>' +
      '如果你是真的访客，点下面的按钮做一道算术题就能进来。</p>' +
      '<button class="jl-guard-btn" id="jl-guard-iambtn" type="button">我是真人，验证一下</button>' +
      '<span class="jl-guard-tag">visitor ' + FP + '</span>' +
      '</div>';
    m.classList.add('jl-on');
    var b = document.getElementById('jl-guard-iambtn');
    if (b) b.addEventListener('click', function () { challenge(); });
  }

  function challenge() {
    if (challenged) return;
    challenged = true;
    ss(SKEY.pending, JSON.stringify({ t: Date.now() }));   // 标记“欠一道验证”，刷新也认账
    var left = coolLeft();
    if (left > 0) { cooldownUI(left); return; }

    var a = 2 + Math.floor(Math.random() * 9), b = 1 + Math.floor(Math.random() * 8);
    var plus = Math.random() > 0.4;
    var ans = plus ? a + b : Math.max(a, b) - Math.min(a, b);
    var x = plus ? a : Math.max(a, b), y = plus ? b : Math.min(a, b);

    var m = ensureMask();
    blocked = false;
    m.innerHTML =
      '<div class="jl-guard-box">' +
      '<div class="jl-guard-emoji">🤖</div>' +
      '<p class="jl-guard-title">你是真人吗？</p>' +
      '<p class="jl-guard-desc">算一下下面这道题，答对就放行。</p>' +
      '<p class="jl-guard-math">' + x + ' ' + (plus ? '+' : '−') + ' ' + y + ' = ?</p>' +
      '<input class="jl-guard-input" id="jl-guard-ans" type="text" inputmode="numeric" autocomplete="off" placeholder="输入答案">' +
      '<p class="jl-guard-err" id="jl-guard-err"></p>' +
      '<button class="jl-guard-btn" id="jl-guard-ok" type="button">提交验证</button>' +
      '<span class="jl-guard-tag">visitor ' + FP + '</span>' +
      '</div>';
    m.classList.add('jl-on');
    var input = document.getElementById('jl-guard-ans');
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);

    function submit() {
      var v = (input.value || '').trim();
      if (v === String(ans)) {
        ss(SKEY.pass, FP + '|' + Date.now());
        writeFails(0); ss(SKEY.locks, '0'); ss(SKEY.pending, '');
        score = 0; failed = 0; challenged = false;
        m.classList.remove('jl-on');
        m.innerHTML = '';
        note('验证通过，欢迎来玖莉安的小站 ✦');
        say('pass', 'challenge ok');
      } else {
        failed += 1;
        writeFails(failed);
        var err = document.getElementById('jl-guard-err');
        if (failed >= CFG.maxChallengeFails) {
          var locks = (Number(ss(SKEY.locks) || 0) || 0) + 1;
          ss(SKEY.locks, String(locks));
          var secs = Math.min(CFG.cooldownSeconds * Math.pow(3, locks - 1), CFG.cooldownMaxSeconds);
          ss(SKEY.cool, String(Date.now() + secs * 1000));
          challenged = false;
          cooldownUI(secs, locks);
        } else {
          if (err) err.textContent = '答错了，再想想（还剩 ' + (CFG.maxChallengeFails - failed) + ' 次）';
          input.value = '';
          input.focus();
        }
      }
    }
    document.getElementById('jl-guard-ok').addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  }

  function cooldownUI(sec, locks) {
    var m = ensureMask();
    blocked = true;
    challenged = false;
    var lockEnd = Date.now() + sec * 1000;
    ss(SKEY.cool, String(lockEnd));                        // 以存储里的到期时间为准，刷新后继续倒数
    var lockTxt = locks > 1 ? '（第 ' + locks + ' 次触发，等待时间已递增）' : '';
    m.innerHTML =
      '<div class="jl-guard-box">' +
      '<div class="jl-guard-emoji">⏳</div>' +
      '<p class="jl-guard-title">验证失败次数过多</p>' +
      '<p class="jl-guard-desc">为了防机器人，需要冷静一小会儿再试' + lockTxt + '。<br>' +
      '倒计时已记录在本机，刷新页面、换标签页都躲不掉。</p>' +
      '<p class="jl-guard-math" id="jl-guard-cd">' + sec + 's</p>' +
      '<span class="jl-guard-tag">visitor ' + FP + '</span>' +
      '</div>';
    m.classList.add('jl-on');
    var iv = setInterval(function () {
      var left = Math.ceil((lockEnd - Date.now()) / 1000);
      var el = document.getElementById('jl-guard-cd');
      if (el) el.textContent = Math.max(0, left) + 's';
      if (left <= 0) {
        clearInterval(iv);
        blocked = false;
        m.classList.remove('jl-on');
        m.innerHTML = '';
        challenge();
      }
    }, 500);
  }

  function addScore(n, why) {
    if (hasPass()) return;
    score += n;
    say('score+' + n, why + ' (total=' + score + ')');
    if (score >= CFG.suspicionThreshold && !challenged && !blocked) challenge();
  }

  /* ================= 1. 快捷键 / 右键 / 复制 / 拖拽 ================= */
  function isField(el) {
    if (!el || !el.tagName) return false;
    var t = el.tagName.toUpperCase();
    return t === 'INPUT' || t === 'TEXTAREA' || el.isContentEditable === true;
  }

  if (CFG.blockContextMenu) {
    document.addEventListener('contextmenu', function (e) {
      if (isField(e.target)) return;
      e.preventDefault();
      note('右键已禁用，需要联系方式点一下卡片就行');
    });
  }

  if (CFG.blockCopyCut) {
    ['copy', 'cut'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        if (isField(e.target)) return;
        e.preventDefault();
        note('本站文字不支持复制，欢迎直接联系');
      });
    });
  }

  if (CFG.blockPasteOutsideInput) {
    document.addEventListener('paste', function (e) {
      if (isField(e.target)) return;
      e.preventDefault();
    });
  }

  document.addEventListener('dragstart', function (e) {
    var t = e.target && e.target.tagName;
    if (t === 'IMG' || t === 'A') e.preventDefault();
  });

  if (CFG.blockDevtoolsShortcuts || CFG.blockSaveShortcuts) {
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      var ctrl = e.ctrlKey || e.metaKey;
      var shift = e.shiftKey;
      if (CFG.blockDevtoolsShortcuts) {
        if (k === 'f12' ||
            (ctrl && shift && (k === 'i' || k === 'j' || k === 'c' || k === 'k')) ||
            (ctrl && k === 'u')) {
          e.preventDefault();
          note('开发者工具入口已屏蔽');
          addScore(1, 'devtools-shortcut');
          return false;
        }
      }
      if (CFG.blockSaveShortcuts && ctrl && !shift && (k === 's' || k === 'p')) {
        e.preventDefault();
        note('本站无需另存，收藏地址即可');
        return false;
      }
    }, true);
  }

  /* ================= 2. DevTools 检测（只提示，不封锁） ================= */
  if (CFG.devtoolsOverlay) {
    var trapEl = document.createElement('div');
    var trapHits = 0;
    try {
      Object.defineProperty(trapEl, 'id', {
        configurable: true,
        get: function () { trapHits += 1; return 'jl'; }
      });
    } catch (e) { /* ignore */ }

    var devOpen = false;
    setInterval(function () {
      if (hasPass()) return;
      var bySize = false;
      var ow = window.outerWidth || 0, iw = window.innerWidth || 0;
      var oh = window.outerHeight || 0, ih = window.innerHeight || 0;
      if (ow > 0 && oh > 0 && (ow - iw > 180 || oh - ih > 190)) bySize = true;
      var byTrap = trapHits >= 2;
      var open = bySize || byTrap;
      if (open && !devOpen) {
        devOpen = true;
        say('devtools', 'opened size=' + bySize + ' trap=' + byTrap);
        addScore(2, 'devtools-open');
        if (!blocked && !challenged) note('检测到开发者工具，本站已开启防护');
      } else if (!open && devOpen) {
        devOpen = false;
      }
      if (byTrap > 200) trapHits = 0;
    }, 1800);
  }

  /* ================= 3+4+5. 自动化 / UA / 无头浏览器特征 ================= */
  function hardHit(why) {
    if (hasPass()) return;
    showBlock(why);
  }

  if (CFG.botSignalCheck) {
    var ua = String(navigator.userAgent || '');
    var UA_BOT = /(bot|crawl|spider|slurp|scrapy|python-requests|aiohttp|httpx|curl|wget|java\/|okhttp|apache-httpclient|httpclient|axios|node-fetch|got\(|phantom|headless|selenium|webdriver|puppeteer|playwright|webdriverio|casper|zabbix|nmap|sqlmap|masscan|nikto|acunetix|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|blexbot|claudebot|gptbot|chatgpt|cohere-training|ccbot|archive.org|slowpoke|extractor|fetcher|parser|scraper|lwp|go-http-client|libwww)/i;
    if (UA_BOT.test(ua)) {
      hardHit('ua-bot');
    }
    if (navigator.webdriver === true) hardHit('navigator.webdriver');

    var GLOBALS = ['callPhantom', '_phantom', '_selenium', '_WebdriverScript', '__webdriver_evaluate',
      '__selenium_evaluate', '__webdriver_script_function', '__nightmare', '__puppeteer', '__playwright',
      '__chrome_debug', 'domAutomation', 'domAutomationController', 'cdc_adoQpoasnfa76pfcZLmcfl_Array',
      'cdc_adoQpoasnfa76pfcZLmcfl_Promise', 'cdc_adoQpoasnfa76pfcZLmcfl_Symbol', 'webdriver',
      '__selenium_execute', '__driver_unwrapped', 'xvfb', '_ATF__', '__npm_devtools', 'clientUtils',
      '__Cypress__', '__CYPRESS__', 'Cypress', '__CypressApp'];
    for (var gi = 0; gi < GLOBALS.length; gi++) {
      try {
        if (window[GLOBALS[gi]] !== undefined) { hardHit('global:' + GLOBALS[gi]); }
      } catch (e) { /* ignore */ }
    }
    try {
      var keys = Object.keys(window);
      for (var ki = 0; ki < keys.length; ki++) {
        if (/^(cdc_|dcg_|wdc_|driver_|selenium|__driver|__playwright|__puppeteer|\$cdc|\$wdc)/i.test(keys[ki])) {
          hardHit('win-key:' + keys[ki]);
          break;
        }
      }
    } catch (e) { /* ignore */ }
  }

  if (CFG.headlessCheck) {
    var soft = 0;
    try {
      if (!navigator.plugins || navigator.plugins.length === 0) soft += 1;
    } catch (e) { soft += 1; }
    if (!navigator.languages || !navigator.languages.length) soft += 1;
    if (typeof window.Notification === 'undefined' && /Chrome\//i.test(navigator.userAgent)) soft += 1;
    if (!window.chrome && /Chrome\//i.test(navigator.userAgent) && !/Edge|Edg\//i.test(navigator.userAgent)) soft += 1;
    if ((window.outerWidth === 0 || window.outerHeight === 0)) soft += 1;
    if (typeof navigator.hardwareConcurrency === 'undefined') soft += 1;
    try {
      var cc = document.createElement('canvas');
      var gl = cc.getContext('webgl') || cc.getContext('experimental-webgl');
      if (gl) {
        var dbg = gl.getExtension('WEBGL_debug_renderer_info');
        var ren = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
        if (/swiftshader|llvmpipe|software|basic render|mesa offscreen/i.test(ren)) soft += 2;
      } else { soft += 1; }
    } catch (e) { /* ignore */ }
    if (soft >= 3) { addScore(soft, 'headless-signal:' + soft); }
    else if (soft > 0) { say('headless-soft', String(soft)); }
  }

  /* ================= 6. 行为分析：像不像真人 ================= */
  if (CFG.behaviorCheck) {
    var st = { move: 0, down: 0, key: 0, wheel: 0, scroll: 0, touch: 0, untrusted: 0,
               noMoveClick: 0, sameClick: 0, lastX: null, lastY: null, moves: 0, gaps: [], lastT: 0 };

    function stampTrusted(e) {
      if (e && e.isTrusted === false) {
        st.untrusted += 1;
        addScore(2, 'untrusted-event');
      }
    }
    function gap() {
      var now = Date.now();
      if (st.lastT) {
        st.gaps.push(now - st.lastT);
        if (st.gaps.length > 10) st.gaps.shift();
        if (st.gaps.length >= 6) {
          var vals = st.gaps.slice(-6);
          var mean = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
          var varr = vals.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / vals.length;
          var std = Math.sqrt(varr);
          if (mean < 60 && std < 4) { addScore(3, 'machine-timing mean=' + mean.toFixed(1) + ' std=' + std.toFixed(2)); st.gaps = []; }
        }
      }
      st.lastT = now;
    }

    window.addEventListener('pointermove', function (e) {
      st.move += 1; stampTrusted(e); gap();
      if (st.move === 1) st.moves = 1; else st.moves += 1;
    }, { passive: true });

    window.addEventListener('pointerdown', function (e) {
      st.down += 1; stampTrusted(e); gap();
      if (st.move === 0) { st.noMoveClick += 1; if (st.noMoveClick >= 3) addScore(2, 'click-without-move'); }
      if (st.lastX !== null && Math.abs(e.clientX - st.lastX) < 1 && Math.abs(e.clientY - st.lastY) < 1) {
        st.sameClick += 1;
        if (st.sameClick >= 3) addScore(2, 'repeated-same-point');
      }
      st.lastX = e.clientX; st.lastY = e.clientY;
    }, { passive: true });

    window.addEventListener('keydown', function (e) { st.key += 1; stampTrusted(e); gap(); }, { passive: true });
    window.addEventListener('wheel', function () { st.wheel += 1; }, { passive: true });
    window.addEventListener('scroll', function () { st.scroll += 1; }, { passive: true });
    window.addEventListener('touchstart', function (e) { st.touch += 1; stampTrusted(e); }, { passive: true });

    /* 页面可见却长时间零人类输入 → 大概率是脚本挂着 */
    setTimeout(function () {
      if (hasPass() || blocked) return;
      if (document.visibilityState === 'visible' && st.move + st.key + st.wheel + st.touch === 0) {
        addScore(3, 'no-human-input-12s');
      }
    }, 12000);
  }

  /* ================= 7. 蜜罐表单 ================= */
  if (CFG.honeypotCheck) {
    setTimeout(function () {
      ['jl-hp-name', 'jl-hp-url'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && String(el.value).length > 0) hardHit('honeypot-filled:' + id);
      });
      var chk = document.getElementById('jl-hp-chk');
      if (chk && chk.checked) hardHit('honeypot-checked');
      var f = document.getElementById('jl-hp-form');
      if (f) f.addEventListener('submit', function (e) { e.preventDefault(); hardHit('honeypot-submit'); });
    }, 2500);
  }

  /* ================= 8. 高频交互熔断 ================= */
  if (CFG.rateLimitCheck) {
    var hits = [], windowMs = 1000;
    function kick() {
      var now = Date.now();
      hits.push(now);
      hits = hits.filter(function (t) { return now - t < windowMs; });
      if (hits.length > 70) { hardHit('rate-limit:' + hits.length); }
      else if (hits.length > 30) { addScore(2, 'rate-limit-soft:' + hits.length); }
    }
    window.addEventListener('pointerdown', kick, { passive: true });
    window.addEventListener('keydown', kick, { passive: true });
  }

  /* ================= 附加：禁止被 iframe 嵌套（默认关） ================= */
  if (CFG.frameBust) {
    try { if (window.top !== window.self) window.top.location = window.self.location; } catch (e) { /* ignore */ }
  }

  /* ================= 控制台横幅 ================= */
  try {
    if (window.console && console.info) {
      console.info('%c玖莉安的小站 · 防护已开启',
        'background:linear-gradient(120deg,#00a0c4,#7c4dff);color:#fff;padding:6px 14px;border-radius:8px;font-size:13px;font-weight:700');
      console.info('本站已开启反爬虫与防机器人检测：快捷键屏蔽 / DevTools 检测 / 自动化特征 / 无头浏览器 / 行为分析 / 蜜罐 / 频控。');
    }
  } catch (e) { /* ignore */ }

  /* ================= 进入页面先对账：刷新 / 新开标签页都绕不过冷却与欠账验证 ================= */
  (function enforceOnLoad() {
    if (hasPass()) return;
    var left = coolLeft();
    if (left > 0) {
      say('cool-enforce', 'onload cooldown left=' + left + 's');
      cooldownUI(left, Number(ss(SKEY.locks) || 0) || 1);
      return;
    }
    var pend = null;
    try { pend = JSON.parse(ss(SKEY.pending) || 'null'); } catch (e) { /* ignore */ }
    if (pend && pend.t && (Date.now() - pend.t) < 12 * 3600000) {
      say('pending-enforce', 'unresolved challenge, re-ask on load');
      challenge();
    }
  })();

  /* ================= 对外调试接口 ================= */
  window.JLGuard = {
    config: CFG,
    status: function () {
      return { score: score, blocked: blocked, challenged: challenged, failed: failed,
               passed: hasPass(), cooldownLeft: coolLeft(), fingerprint: FP };
    },
    log: function () { return logs.slice(); },
    reset: function () { score = 0; failed = 0; try { ['pass', 'cool', 'fails', 'locks', 'pending', 'log'].forEach(function (k) { localStorage.removeItem(SKEY[k]); }); } catch (e) {} },
    test: function () { challenge(); }
  };
})();
