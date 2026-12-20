/* =========================================================
   机电云仓 · 授权与试用模块（离线授权）
   - 本机 30 天试用；到期后需输入授权码
   - 授权码由发码私钥签发，客户端仅内置公钥做离线验签（ECDSA P-256 / SHA-256）
   - 不联网、不上传任何数据；所有校验在浏览器本地完成
   ========================================================= */
(function () {
  'use strict';

  var LICENSE_PREFIX = 'JY1';
  var TRIAL_DAYS = 30;              // 试用天数（改这里即可调整）
  var DAY_MS = 24 * 60 * 60 * 1000;
  var LS_LICENSE = 'jdyc_license_v1';
  var LS_TRIAL = 'jdyc_trial_v1';
  var LS_DEVICE = 'jdyc_device_v1';
  var CK_TRIAL = 'jdyc_trial';
  var CK_DEVICE = 'jdyc_device';
  var IDB_NAME = 'jdyc_meta';
  var IDB_STORE = 'kv';
  var IDB_TRIAL_KEY = 'trial';

  // 验签公钥：与 license-tool/keys/private-key.pem 配对（由 keygen.mjs 生成）
  var PUBLIC_JWK = {
    kty: 'EC', crv: 'P-256',
    x: 'NqT0M8Xs64_3ROak_CTNi0rP2sozNPnb1-WSATu7tCk',
    y: 'gTHb7L3T4KP9OqlMkTThydxWgf7UtPdo5d_2UDn_Sws'
  };

  var PLAN_LABELS = { std: '标准版', pro: '专业版', ent: '企业版' };

  /* ---------- 小工具 ---------- */
  function escHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  function endOfDay(exp) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(exp || ''));
    if (!m) return NaN;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    var d = new Date(y, mo - 1, da, 23, 59, 59, 999);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return NaN;
    return d.getTime();
  }

  function b64urlToBytes(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = window.atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* ---------- 存储 ---------- */
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  function ckGet(name) {
    try {
      var parts = document.cookie ? document.cookie.split('; ') : [];
      for (var i = 0; i < parts.length; i++) {
        var idx = parts[i].indexOf('=');
        if (idx > 0 && parts[i].slice(0, idx) === name) return decodeURIComponent(parts[i].slice(idx + 1));
      }
    } catch (e) { /* 忽略 */ }
    return null;
  }
  function ckSet(name, val, days) {
    try {
      var d = new Date(Date.now() + days * DAY_MS);
      document.cookie = name + '=' + encodeURIComponent(val) + '; expires=' + d.toUTCString() + '; path=/; SameSite=Lax';
    } catch (e) { /* 忽略 */ }
  }

  var idbPromise = null;
  function openMetaDb() {
    return new Promise(function (resolve, reject) {
      try {
        if (!window.indexedDB) { reject(new Error('indexedDB 不可用')); return; }
        var req = window.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('indexedDB 打开失败')); };
      } catch (e) { reject(e); }
    });
  }
  function idbGet(key) {
    if (!idbPromise) idbPromise = openMetaDb().catch(function () { return null; });
    return idbPromise.then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = function () { resolve(req.result == null ? null : req.result); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }
  function idbSet(key, val) {
    if (!idbPromise) idbPromise = openMetaDb().catch(function () { return null; });
    return idbPromise.then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(val, key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }).catch(function () { return false; });
  }

  /* ---------- 设备码 ---------- */
  function randHex(bytes) {
    var buf = new Uint8Array(bytes);
    var c = window.crypto || window.msCrypto;
    if (c && c.getRandomValues) c.getRandomValues(buf);
    else for (var i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
    var s = '';
    for (var j = 0; j < bytes; j++) s += (buf[j] < 16 ? '0' : '') + buf[j].toString(16);
    return s;
  }
  var deviceCodeCache = null;
  function deviceCode() {
    if (deviceCodeCache) return deviceCodeCache;
    var seed = lsGet(LS_DEVICE);
    if (!seed || !/^[0-9a-f]{8}$/i.test(seed)) seed = ckGet(CK_DEVICE);
    if (!seed || !/^[0-9a-f]{8}$/i.test(seed)) seed = randHex(4);
    seed = String(seed).toLowerCase();
    lsSet(LS_DEVICE, seed);
    if (ckGet(CK_DEVICE) !== seed) ckSet(CK_DEVICE, seed, 3650);
    deviceCodeCache = 'JY-' + seed.slice(0, 4).toUpperCase() + '-' + seed.slice(4).toUpperCase();
    return deviceCodeCache;
  }

  /* ---------- 试用记录 ---------- */
  function parseTrial(raw) {
    if (!raw) return null;
    var m = /^(\d{12,15})\.(\d{12,15})$/.exec(String(raw).trim());
    if (!m) return null;
    return { firstAt: Number(m[1]), lastSeen: Number(m[2]) };
  }
  function serializeTrial(t) { return t.firstAt + '.' + t.lastSeen; }

  /* ---------- 授权码验签 ---------- */
  function licenseError(code, message, payload) {
    var e = new Error(message);
    e.code = code;
    if (payload) e.payload = payload;
    return e;
  }

  function parseToken(token) {
    var t = String(token == null ? '' : token).replace(/\s+/g, '');
    var parts = t.split('.');
    if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX || !parts[1] || !parts[2]) {
      throw licenseError('format', '授权码格式不正确，应为完整的 JY1.… 内容');
    }
    return { token: t, signingInput: parts[0] + '.' + parts[1], payloadB64: parts[1], sigB64: parts[2] };
  }

  async function verifyToken(token, device) {
    var parsed = parseToken(token);
    var payload;
    try {
      payload = JSON.parse(new TextDecoder('utf-8').decode(b64urlToBytes(parsed.payloadB64)));
    } catch (e) {
      throw licenseError('format', '授权码内容无法解析，请确认已完整复制且未夹杂多余字符');
    }
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) {
      throw licenseError('unsupported', '当前环境不支持离线校验（需要 HTTPS 打开），请使用 https 地址访问后再激活');
    }
    var key;
    try {
      key = await window.crypto.subtle.importKey('jwk', PUBLIC_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    } catch (e) {
      throw licenseError('unsupported', '当前浏览器不支持授权校验，请升级到新版 Chrome / Edge / Safari 后重试');
    }
    var ok = false;
    try {
      ok = await window.crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' }, key,
        b64urlToBytes(parsed.sigB64),
        new TextEncoder().encode(parsed.signingInput)
      );
    } catch (e) { ok = false; }
    if (!ok) throw licenseError('signature', '授权码无效或已被修改，请核对是否完整复制');
    if (!payload || payload.v !== 1 || !payload.id || !payload.exp) {
      throw licenseError('format', '授权码内容不完整');
    }
    var expMs = endOfDay(payload.exp);
    if (isNaN(expMs)) throw licenseError('format', '授权码到期日格式异常');
    if (Date.now() > expMs) {
      throw licenseError('expired', '该授权码已于 ' + payload.exp + ' 到期，请联系供应商续期', payload);
    }
    if (payload.dev && String(payload.dev).toUpperCase() !== device) {
      throw licenseError('device', '该授权码已绑定设备 ' + payload.dev + '，与本机（' + device + '）不一致', payload);
    }
    return payload;
  }

  /* ---------- 授权状态评估 ---------- */
  async function evaluate() {
    var now = Date.now();
    var device = deviceCode();
    var ent = {
      status: 'trial', blocked: false, device: device,
      plan: 'trial', planLabel: '试用版', customer: '', licenseId: '', expires: '', issued: '', note: '',
      deviceBound: false, token: '', daysLeft: 0, trialEndAt: 0, trialDays: TRIAL_DAYS,
      licenseIssue: '', clockAhead: false
    };

    // 1) 已保存的授权码
    var storedRaw = lsGet(LS_LICENSE);
    var issue = '';
    if (storedRaw) {
      var stored = null;
      try { stored = JSON.parse(storedRaw); } catch (e) { stored = null; }
      if (stored && stored.token) {
        try {
          var payload = await verifyToken(stored.token, device);
          ent.status = 'valid';
          ent.blocked = false;
          ent.plan = payload.plan || 'pro';
          ent.planLabel = PLAN_LABELS[ent.plan] || '已授权';
          ent.customer = payload.to || '';
          ent.licenseId = payload.id || '';
          ent.expires = payload.exp || '';
          ent.issued = payload.iat || '';
          ent.note = payload.note || '';
          ent.deviceBound = !!payload.dev;
          ent.token = stored.token;
          return ent;
        } catch (err) {
          if (err && err.code === 'expired') {
            var p = err.payload || {};
            ent.status = 'expired';
            ent.blocked = true;
            ent.plan = p.plan || '';
            ent.planLabel = PLAN_LABELS[ent.plan] || '';
            ent.customer = p.to || '';
            ent.licenseId = p.id || '';
            ent.expires = p.exp || '';
            ent.issued = p.iat || '';
            ent.deviceBound = !!p.dev;
            ent.token = stored.token;
            ent.licenseIssue = err.message;
            return ent;
          }
          issue = (err && err.message) || '授权码校验失败';
        }
      }
    }
    ent.licenseIssue = issue;

    // 2) 本机试用期：三处存储取最早起始、最晚活跃时间，避免清一处即重置
    var recs = [];
    var a = parseTrial(lsGet(LS_TRIAL)); if (a) recs.push(a);
    var b = parseTrial(ckGet(CK_TRIAL)); if (b) recs.push(b);
    var c = null;
    try { c = parseTrial(await idbGet(IDB_TRIAL_KEY)); } catch (e) { c = null; }
    if (c) recs.push(c);

    var rec;
    if (!recs.length) {
      rec = { firstAt: now, lastSeen: now };
    } else {
      var firstAt = recs[0].firstAt, lastSeen = recs[0].lastSeen;
      for (var i = 1; i < recs.length; i++) {
        if (recs[i].firstAt < firstAt) firstAt = recs[i].firstAt;
        if (recs[i].lastSeen > lastSeen) lastSeen = recs[i].lastSeen;
      }
      rec = { firstAt: firstAt, lastSeen: lastSeen };
    }

    // 时钟回拨：系统时间明显早于上次运行时间时，按上次时间计算，避免回拨续期
    var effectiveNow = now;
    if (now < rec.lastSeen - 6 * 60 * 60 * 1000) {
      ent.clockAhead = true;
      effectiveNow = rec.lastSeen;
    }
    if (now > rec.lastSeen + 10 * 60 * 1000) rec.lastSeen = now;

    var serialized = serializeTrial(rec);
    if (lsGet(LS_TRIAL) !== serialized) lsSet(LS_TRIAL, serialized);
    if (ckGet(CK_TRIAL) !== serialized) ckSet(CK_TRIAL, serialized, 3700);
    idbSet(IDB_TRIAL_KEY, serialized).then(function (done) { if (!done) { /* 忽略 IDB 不可用 */ } });

    var endAt = rec.firstAt + TRIAL_DAYS * DAY_MS;
    var leftMs = endAt - effectiveNow;
    ent.trialEndAt = endAt;
    ent.expires = ymd(new Date(endAt));
    if (leftMs > 0) {
      ent.status = 'trial';
      ent.blocked = false;
      ent.daysLeft = Math.max(1, Math.ceil(leftMs / DAY_MS));
    } else {
      ent.status = 'trial_expired';
      ent.blocked = true;
      ent.daysLeft = 0;
    }
    return ent;
  }

  /* ---------- 事件 ---------- */
  function emit(ent) {
    try {
      window.dispatchEvent(new CustomEvent('jyc-license-change', { detail: ent }));
    } catch (e) { /* 忽略旧浏览器 */ }
  }

  /* ---------- 到期遮罩页 ---------- */
  function hideGate() {
    var g = document.getElementById('licenseGate');
    if (g && g.parentNode) g.parentNode.removeChild(g);
    if (document.body) document.body.classList.remove('license-gate-open');
  }

  function showGate(ent) {
    if (typeof document === 'undefined' || !document.body) return;
    hideGate();
    var isExpired = ent.status === 'expired';
    var title = isExpired ? '授权已到期' : '试用期已结束';
    var lead = isExpired
      ? '本机授权已于 ' + escHtml(ent.expires) + ' 到期。所有台账数据仍完整保存在本机，输入新的授权码即可继续使用。'
      : '机电云仓 ' + TRIAL_DAYS + ' 天试用期已结束。所有台账数据仍完整保存在本机，输入授权码即可继续使用。';

    var wrap = document.createElement('div');
    wrap.id = 'licenseGate';
    wrap.className = 'license-gate';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'licenseGateTitle');
    wrap.innerHTML =
      '<div class="lg-card">' +
        '<div class="lg-brand"><span class="brand-mark" aria-hidden="true">仓</span><div><strong>机电云仓</strong><span>仓库材料领用 · 授权激活</span></div></div>' +
        '<h1 class="lg-title" id="licenseGateTitle">' + title + '</h1>' +
        '<p class="lg-lead">' + lead + '</p>' +
        (!isExpired && ent.licenseIssue ? '<div class="lg-issue">' + escHtml(ent.licenseIssue) + '</div>' : '') +
        '<div class="lg-device"><span>本机设备码</span><code id="licenseGateDevice">' + escHtml(ent.device) + '</code></div>' +
        '<label class="lg-label" for="licenseGateInput">授权码</label>' +
        '<textarea id="licenseGateInput" class="lg-input" rows="3" placeholder="在此粘贴授权码（JY1. 开头的一整段）" spellcheck="false" autocomplete="off"></textarea>' +
        '<p class="lg-error" id="licenseGateError" hidden></p>' +
        '<button type="button" class="lg-btn lg-btn-primary" id="licenseGateSubmit">激活授权</button>' +
        '<div class="lg-row">' +
          '<button type="button" class="lg-btn lg-btn-ghost" id="licenseGateExport">导出本机数据备份</button>' +
          '<button type="button" class="lg-btn lg-btn-ghost" id="licenseGateCopy">复制设备码</button>' +
        '</div>' +
        '<p class="lg-foot">购买或续期授权请联系供应商；数据不上传服务器，全部保存在本机浏览器。</p>' +
      '</div>';
    document.body.appendChild(wrap);
    document.body.classList.add('license-gate-open');

    var input = wrap.querySelector('#licenseGateInput');
    var errBox = wrap.querySelector('#licenseGateError');
    var btn = wrap.querySelector('#licenseGateSubmit');
    var copyBtn = wrap.querySelector('#licenseGateCopy');

    function showErr(msg) { errBox.hidden = false; errBox.textContent = msg; }

    async function submit() {
      var code = input.value.trim();
      errBox.hidden = true; errBox.textContent = '';
      if (!code) { showErr('请粘贴授权码'); input.focus(); return; }
      btn.disabled = true; btn.textContent = '正在校验…';
      try {
        await activate(code);
      } catch (err) {
        showErr((err && err.message) || '授权码无效');
        btn.disabled = false; btn.textContent = '激活授权';
        try { input.focus(); } catch (e) { /* 忽略 */ }
      }
    }
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
    });
    wrap.querySelector('#licenseGateExport').addEventListener('click', function () {
      try {
        if (typeof window.JYC_EXPORT_BACKUP === 'function') {
          Promise.resolve(window.JYC_EXPORT_BACKUP()).catch(function () { showErr('导出失败，请稍后重试'); });
        } else {
          showErr('当前环境暂无法导出备份，请更换浏览器重试');
        }
      } catch (e) { showErr('导出失败，请稍后重试'); }
    });
    copyBtn.addEventListener('click', function () {
      var old = copyBtn.textContent;
      function mark(text) {
        copyBtn.textContent = text;
        setTimeout(function () { copyBtn.textContent = old; }, 1800);
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(ent.device).then(function () { mark('已复制：' + ent.device); }, function () { mark('请手动选择设备码复制'); });
          return;
        }
      } catch (e) { /* 忽略 */ }
      mark('请手动选择设备码复制');
    });
    setTimeout(function () { try { input.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ } }, 60);
  }

  /* ---------- 激活 ---------- */
  async function activate(rawToken) {
    var parsed = parseToken(rawToken);
    if (!parsed.token) throw licenseError('format', '请输入授权码');
    var device = deviceCode();
    var payload = await verifyToken(parsed.token, device);
    lsSet(LS_LICENSE, JSON.stringify({ token: parsed.token, savedAt: Date.now(), id: payload.id || '' }));
    var ent = await evaluate();
    current = ent;
    hideGate();
    emit(ent);
    return ent;
  }

  /* ---------- 启动 ---------- */
  var current = null;
  var ready = evaluate().then(function (ent) {
    current = ent;
    if (ent.blocked) showGate(ent);
    return ent;
  }).catch(function (err) {
    // 兜底：授权模块异常时按试用状态放行，避免把用户彻底挡在门外
    if (window.console && console.warn) console.warn('[机电云仓] 授权状态检测失败', err);
    current = {
      status: 'trial', blocked: false, device: deviceCode(), plan: 'trial', planLabel: '试用版',
      customer: '', licenseId: '', expires: '', issued: '', note: '', deviceBound: false, token: '',
      daysLeft: TRIAL_DAYS, trialEndAt: Date.now() + TRIAL_DAYS * DAY_MS, trialDays: TRIAL_DAYS,
      licenseIssue: '', clockAhead: false
    };
    return current;
  });

  window.JYC_LICENSE = {
    TRIAL_DAYS: TRIAL_DAYS,
    ready: ready,
    evaluate: evaluate,
    activate: activate,
    deviceCode: deviceCode,
    current: function () { return current; },
    refresh: async function () {
      var ent = await evaluate();
      current = ent;
      if (ent.blocked) showGate(ent); else hideGate();
      return ent;
    }
  };
})();
