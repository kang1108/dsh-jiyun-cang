/* =========================================================
   机电云仓 · 仓库材料领用管理
   纯前端离线 PWA：无框架、无外部请求，数据保存在当前浏览器
   ========================================================= */
(function () {
  'use strict';

  var ICONS = window.JYC_ICONS || {};
  var STORE_KEY = 'jdyc_db_v1';
  var SCHEMA_VERSION = 1;
  var APP_VERSION = '1.7.9-public';
  var ROUTES = ['home', 'inventory', 'inbound', 'reports', 'new', 'records', 'approvals', 'issue', 'me'];
  var FILE_DB_NAME = 'jdyc_attachments';
  var FILE_STORE_NAME = 'files';
  var FILE_LIMIT_BYTES = 6 * 1024 * 1024;
  var FILE_LIMIT_COUNT = 3;
  var ROLE_META = {
    applicant: { label: '申请人', icon: 'user' },
    approver: { label: '审批人', icon: 'shield' },
    warehouse: { label: '仓管员', icon: 'boxes' }
  };
  var STATUS_META = {
    pending: { label: '待审批', icon: 'clock' },
    approved: { label: '待发料', icon: 'truck' },
    partial: { label: '部分发料', icon: 'truck' },
    completed: { label: '已发料', icon: 'checkCircle' },
    rejected: { label: '已驳回', icon: 'xCircle' },
    cancelled: { label: '已取消', icon: 'xCircle' }
  };
  var CATEGORY_META = {
    '电气材料': { icon: 'bolt', tone: 'blue', prefix: 'DQ' },
    '给排水材料': { icon: 'drop', tone: 'teal', prefix: 'JS' },
    '暖通材料': { icon: 'wind', tone: 'purple', prefix: 'NT' },
    '消防材料': { icon: 'shield', tone: 'red', prefix: 'XF' },
    '五金辅材': { icon: 'wrench', tone: 'amber', prefix: 'GJ' },
    '劳保用品': { icon: 'hardHat', tone: 'green', prefix: 'LB' }
  };
  var SPECIALTY_BY_CATEGORY = {
    '电气材料': '电气专业',
    '给排水材料': '给排水专业',
    '暖通材料': '暖通专业',
    '消防材料': '消防专业',
    '五金辅材': '通用辅材',
    '劳保用品': '公共劳保'
  };
  var SPECIALTIES = ['电气专业', '给排水专业', '暖通专业', '消防专业', '通用辅材', '公共劳保'];
  var SPECIALTY_META = {
    '电气专业': { icon: 'bolt', tone: 'blue' },
    '给排水专业': { icon: 'drop', tone: 'teal' },
    '暖通专业': { icon: 'wind', tone: 'purple' },
    '消防专业': { icon: 'shield', tone: 'red' },
    '通用辅材': { icon: 'wrench', tone: 'amber' },
    '公共劳保': { icon: 'hardHat', tone: 'green' }
  };
  var EXTRA_SPECIALTY_CATEGORY = {
    '智能化弱电专业': '电气材料', '电梯专业': '五金辅材', '人防专业': '五金辅材',
    '钢结构专业': '五金辅材', '装饰装修专业': '五金辅材', '市政专业': '五金辅材'
  };
  var UNITS = ['米', '根', '个', '套', '台', '卷', '节', '片', '包', '顶', '双', '只', '件', '平方米'];
  var PAGE_TITLES = {
    home: '工作台', inventory: '库存台账', inbound: '入库管理', reports: '报审资料', new: '新建领料', records: '领料记录',
    approvals: '审批中心', issue: '发料作业', me: '我的'
  };

  var state = {
    route: 'home',
    inventoryQuery: '',
    inventoryCategory: '全部',
    inventoryOnlyLow: false,
    recordsQuery: '',
    recordsStatus: 'all',
    recordsScope: 'current',
    pickerQuery: '',
    inboundSpecialty: '全部',
    modal: null,
    confirm: null,
    newDraft: null,
    receiptDraft: null,
    docDraft: null,
    reportPhotos: []
  };

  var db = null;
  var ENT = null; // 授权/试用状态（由 window.JYC_LICENSE 提供）
  var deferredInstallPrompt = null;
  var loadNotice = null;
  var fileDbPromise = null;

  /* ---------- 基础工具 ---------- */
  function $(selector, root) { return (root || document).querySelector(selector); }
  function $all(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  function icon(name, size, cls) {
    var body = ICONS[name] || '';
    var s = size || 20;
    return '<svg class="icon ' + (cls || '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad(num, len) {
    var s = String(num);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  function parseNum(value) {
    if (typeof value === 'number') return value;
    var s = String(value == null ? '' : value).trim().replace(/，/g, '.').replace(/,/g, '.');
    if (!s) return NaN;
    return Number(s);
  }
  function fmtQty(n) {
    var num = Number(n);
    if (!isFinite(num)) return '—';
    return String(Math.round(num * 100) / 100);
  }
  function fmtMoney(n) {
    var num = Number(n) || 0;
    return '¥' + num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtMoneyPlain(n) {
    var num = Number(n) || 0;
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function toDate(value) { return value instanceof Date ? value : new Date(value); }
  function isoNow() { return new Date().toISOString(); }
  function nowMs() { return Date.now(); }
  function addDays(date, n) {
    var d = new Date(date.getTime());
    d.setDate(d.getDate() + n);
    return d;
  }
  function dateOnly(date) {
    var d = toDate(date);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }
  function todayISO() { return dateOnly(new Date()); }
  function compactDate(date) {
    var d = toDate(date);
    return '' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2);
  }
  function isSameDay(a, b) {
    var da = toDate(a), dbb = toDate(b);
    return da.getFullYear() === dbb.getFullYear() && da.getMonth() === dbb.getMonth() && da.getDate() === dbb.getDate();
  }
  function fmtDateTime(value) {
    if (!value) return '—';
    var d = toDate(value);
    if (isNaN(d.getTime())) return '—';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
  }
  function fmtShortTime(value) {
    if (!value) return '—';
    var d = toDate(value);
    if (isNaN(d.getTime())) return '—';
    var now = new Date();
    if (isSameDay(d, now)) return '今天 ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
    if (isSameDay(d, addDays(now, -1))) return '昨天 ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
    if (d.getFullYear() === now.getFullYear()) return pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
    return pad(d.getFullYear(), 4) + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
  }
  function relativeTime(value) {
    if (!value) return '';
    var d = toDate(value);
    var diff = Date.now() - d.getTime();
    if (!isFinite(diff)) return '';
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.max(1, Math.floor(diff / 60000)) + ' 分钟前';
    if (diff < 86400000 && isSameDay(d, new Date())) return Math.floor(diff / 3600000) + ' 小时前';
    if (isSameDay(d, addDays(new Date(), -1))) return '昨天 ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
    if (d.getFullYear() === new Date().getFullYear()) return pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
    return fmtDateTime(d);
  }
  function fmtDateOnly(value) {
    if (!value) return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value).replace(/-/g, '.');
    return dateOnly(value).replace(/-/g, '.');
  }
  function weekdayLabel(date) {
    return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()];
  }
  function weekdayShort(date) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  }
  function greetingFor(date) {
    var h = date.getHours();
    if (h < 6) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }
  function uid(prefix) {
    var rand;
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      rand = window.crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    } else {
      rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    }
    return (prefix || 'id') + '_' + rand;
  }

  /* ---------- 发货单附件存储（IndexedDB，支持离线与备份） ---------- */
  function fmtFileSize(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  function attachmentMime(file) {
    var t = String((file && file.type) || '').toLowerCase();
    if (t === 'image/jpg' || t === 'image/pjpeg') t = 'image/jpeg';
    if (!t || t === 'application/octet-stream') {
      var ext = String((file && file.name) || '').toLowerCase().split('.').pop();
      if (ext === 'jpg' || ext === 'jpeg') t = 'image/jpeg';
      else if (ext === 'png') t = 'image/png';
      else if (ext === 'webp') t = 'image/webp';
      else if (ext === 'pdf') t = 'application/pdf';
    }
    return t;
  }
  function isAllowedAttachment(file) {
    return ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].indexOf(attachmentMime(file)) !== -1;
  }
  function openAttachmentDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('当前浏览器不支持本地附件存储'));
    if (fileDbPromise) return fileDbPromise;
    fileDbPromise = new Promise(function (resolve, reject) {
      var req = window.indexedDB.open(FILE_DB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(FILE_STORE_NAME)) {
          req.result.createObjectStore(FILE_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('附件存储打开失败')); };
      req.onblocked = function () { reject(new Error('附件存储被其他页面占用')); };
    });
    fileDbPromise.catch(function () { fileDbPromise = null; });
    return fileDbPromise;
  }
  function attachmentTx(mode, job) {
    return openAttachmentDb().then(function (idb) {
      return new Promise(function (resolve, reject) {
        var tx = idb.transaction(FILE_STORE_NAME, mode);
        var store = tx.objectStore(FILE_STORE_NAME);
        var req = job(store);
        var result;
        if (req) req.onsuccess = function () { result = req.result; };
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error || (req && req.error) || new Error('附件存储失败')); };
        tx.onabort = function () { reject(tx.error || new Error('附件存储已中止')); };
      });
    });
  }
  function putAttachmentRecord(record) {
    return attachmentTx('readwrite', function (store) { return store.put(record); });
  }
  function getAttachmentRecord(id) {
    return attachmentTx('readonly', function (store) { return store.get(id); });
  }
  function clearAttachmentStore() {
    if (!('indexedDB' in window)) return Promise.resolve();
    return attachmentTx('readwrite', function (store) { return store.clear(); });
  }

  /* ---------- 数据访问 ---------- */
  function getCurrentUser() {
    var user = db.users.filter(function (u) { return u.role === db.currentRole; })[0];
    return user || db.users[0];
  }
  function getUserByRole(role) {
    return db.users.filter(function (u) { return u.role === role; })[0] || null;
  }
  function getUser(id) {
    return db.users.filter(function (u) { return u.id === id; })[0] || { id: id, name: '未知用户', title: '', team: '', color: '#657084', soft: '#f0f3f7' };
  }
  function getProject(id) {
    id = id || db.currentProjectId;
    return db.projects.filter(function (p) { return p.id === id; })[0] || db.projects[0];
  }
  function isBuiltinProject(p) { return !!p && (p.id === 'p1' || p.id === 'p2' || p.id === 'p3'); }
  function currentMaterials() {
    var builtin = isBuiltinProject(getProject());
    return db['materials'].filter(function (m) { return m.projectId ? m.projectId === db.currentProjectId : builtin; });
  }
  function currentReceipts() {
    var builtin = isBuiltinProject(getProject());
    return (db['receipts'] || []).filter(function (r) { return r.projectId ? r.projectId === db.currentProjectId : builtin; });
  }
  function getMaterial(id) {
    return currentMaterials().filter(function (m) { return m.id === id; })[0] || null;
  }
  function getRequest(id) {
    return db.requests.filter(function (r) { return r.id === id; })[0] || null;
  }
  function getReceipt(id) {
    return currentReceipts().filter(function (r) { return r.id === id; })[0] || null;
  }
  function requestsInCurrentProject() {
    return db.requests.filter(function (r) { return r.projectId === db.currentProjectId; });
  }
  function taskCounts() {
    var list = requestsInCurrentProject();
    return {
      pending: list.filter(function (r) { return r.status === 'pending'; }).length,
      queue: list.filter(function (r) { return r.status === 'approved' || r.status === 'partial'; }).length,
      partial: list.filter(function (r) { return r.status === 'partial'; }).length
    };
  }
  function isLowStock(m) { return Number(m.stock) <= Number(m.safetyStock); }
  function lowStockMaterials() {
    return currentMaterials().filter(isLowStock).slice().sort(function (a, b) {
      var ra = a.safetyStock > 0 ? a.stock / a.safetyStock : 0;
      var rb = b.safetyStock > 0 ? b.stock / b.safetyStock : 0;
      return ra - rb || a.stock - b.stock;
    });
  }
  function todayOutboundIssues() {
    var count = 0;
    var now = new Date();
    db.requests.forEach(function (r) {
      if (r.projectId !== db.currentProjectId) return;
      r.issues.forEach(function (issue) {
        if (isSameDay(issue.at, now)) count += 1;
      });
    });
    return count;
  }
  function requestTotal(r) {
    return r.items.reduce(function (sum, it) { return sum + (Number(it.unitPrice) || 0) * (Number(it.qtyRequested) || 0); }, 0);
  }
  function requestProgress(r) {
    var ratios = r.items.map(function (it) {
      if (!it.qtyApproved || it.qtyApproved <= 0) return 0;
      return Math.max(0, Math.min(1, it.qtyIssued / it.qtyApproved));
    });
    var avg = ratios.length ? ratios.reduce(function (a, b) { return a + b; }, 0) / ratios.length : 0;
    var doneLines = r.items.filter(function (it) { return it.qtyApproved != null && it.qtyIssued >= it.qtyApproved; }).length;
    var approvedLines = r.items.filter(function (it) { return it.qtyApproved != null; }).length;
    return { percent: Math.round(avg * 100), doneLines: doneLines, totalLines: approvedLines };
  }
  function remainingQty(it) {
    if (it.qtyApproved == null) return 0;
    return Math.max(0, round2(it.qtyApproved - it.qtyIssued));
  }
  function nextRequestNo(date) {
    var stamp = compactDate(date || new Date());
    var prefix = 'LL-' + stamp + '-';
    var max = 0;
    db.requests.forEach(function (r) {
      if (String(r.requestNo || '').indexOf(prefix) === 0) {
        var n = parseInt(String(r.requestNo).slice(prefix.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return prefix + pad(max + 1, 3);
  }
  function nextReceiptNo(date) {
    var stamp = compactDate(date || new Date());
    var prefix = 'RK-' + stamp + '-';
    var max = 0;
    currentReceipts().forEach(function (r) {
      if (String(r.receiptNo || '').indexOf(prefix) === 0) {
        var n = parseInt(String(r.receiptNo).slice(prefix.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return prefix + pad(max + 1, 3);
  }
  function nextMaterialCode(category) {
    var prefix = (CATEGORY_META[category] && CATEGORY_META[category].prefix) || 'CL';
    var max = 0;
    currentMaterials().forEach(function (m) {
      var match = String(m.code || '').toUpperCase().match(new RegExp('^' + prefix + '-(\\d+)$'));
      if (match) max = Math.max(max, parseInt(match[1], 10));
    });
    return prefix + '-' + pad(max + 1, 3);
  }
  function categoryMeta(m) {
    var cat = (m && m.category && CATEGORY_META[m.category]) || { icon: 'boxes', tone: 'gray' };
    return cat;
  }
  function defaultSpecialtyForCategory(category) {
    return SPECIALTY_BY_CATEGORY[category] || '通用辅材';
  }
  function allSpecialties() {
    var list = (db && Array.isArray(db.specialties) && db.specialties.length) ? db.specialties : SPECIALTIES;
    return list.filter(function (sp, i, arr) { return !!sp && arr.indexOf(sp) === i; });
  }
  function ensureSpecialty(name) {
    var n = String(name == null ? '' : name).trim();
    if (!n) return '';
    if (window.JYC_DOC && window.JYC_DOC.canonicalSpecialty) n = window.JYC_DOC.canonicalSpecialty(n, allSpecialties());
    if (!Array.isArray(db.specialties)) db.specialties = SPECIALTIES.slice();
    if (db.specialties.indexOf(n) === -1) db.specialties.push(n);
    return n;
  }
  function categoryOfSpecialty(specialty) {
    for (var cat in SPECIALTY_BY_CATEGORY) {
      if (Object.prototype.hasOwnProperty.call(SPECIALTY_BY_CATEGORY, cat) && SPECIALTY_BY_CATEGORY[cat] === specialty) return cat;
    }
    if (EXTRA_SPECIALTY_CATEGORY[specialty]) return EXTRA_SPECIALTY_CATEGORY[specialty];
    if (db && Array.isArray(currentMaterials())) {
      var found = currentMaterials().filter(function (m) { return m.specialty === specialty && m.category; })[0];
      if (found) return found.category;
    }
    return '五金辅材';
  }
  function specialtyOf(m) {
    if (!m) return '通用辅材';
    if (m.specialty) return m.specialty;
    return defaultSpecialtyForCategory(m.category);
  }
  function specialtyMeta(name) {
    if (SPECIALTY_META[name]) return SPECIALTY_META[name];
    var icons = ['shield', 'bolt', 'boxes', 'tag', 'wrench', 'hardHat', 'wind', 'drop'];
    var tones = ['blue', 'teal', 'purple', 'red', 'amber', 'green'];
    var h = 0;
    for (var i = 0; i < String(name || '').length; i++) h = (h * 31 + String(name || '').charCodeAt(i)) >>> 0;
    return { icon: icons[h % icons.length], tone: tones[Math.floor(h / icons.length) % tones.length] };
  }
  function specialtyBadge(name) {
    if (!name) return '';
    var meta = specialtyMeta(name);
    return '<span class="specialty-tag tone-' + meta.tone + '">' + icon(meta.icon, 12) + esc(name) + '</span>';
  }
  function roleLabel(role) { return (ROLE_META[role] && ROLE_META[role].label) || role; }
  function statusBadge(status) {
    var meta = STATUS_META[status];
    if (!meta) return '';
    return '<span class="badge status-' + esc(status) + '">' + esc(meta.label) + '</span>';
  }
  function urgencyBadge(r) {
    if (!r || r.urgency !== 'urgent') return '';
    return '<span class="badge badge-urgent">' + icon('bolt', 11) + '加急</span>';
  }
  function userAvatar(user, extraCls) {
    user = user || {};
    return '<span class="avatar ' + (extraCls || '') + '" style="--avatar-soft:' + esc(user.soft || '#f0f3f7') + ';--avatar-color:' + esc(user.color || '#657084') + '">' + esc(String(user.name || '?').slice(0, 1)) + '</span>';
  }
  function getProjectRequests(projectId) {
    return db.requests.filter(function (r) { return r.projectId === projectId; });
  }
  function sortReviewQueue(list) {
    return list.slice().sort(function (a, b) {
      var ua = a.urgency === 'urgent' ? 1 : 0, ub = b.urgency === 'urgent' ? 1 : 0;
      if (ub !== ua) return ub - ua;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }

  /* ---------- 存储 ---------- */
  function makeSeed() { return normalizeDb(window.JYC_SEED.build(new Date())); }
  function isValidDb(data) {
    return !!data && data.schemaVersion === SCHEMA_VERSION &&
      Array.isArray(data.users) && data.users.length > 0 &&
      Array.isArray(data.projects) && data.projects.length > 0 &&
      Array.isArray(data.materials) && Array.isArray(data.requests) && Array.isArray(data.movements) &&
      Array.isArray(data.categories);
  }
  function stripOrderMeta(value) {
    return String(value || '').replace(/\s+/g, ' ').replace(/\s*(?:订单编号|订单号|采购订单号|单据编号|单据号|发货单号|收货单号|送货单号)\s*[:：]?\s*[A-Za-z0-9][A-Za-z0-9\-_/]*.*$/i, '').trim();
  }
  function extractOrderMeta(value) {
    var m = String(value || '').match(/(?:订单编号|订单号|采购订单号|采购订单编号)\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9\-_/]{2,30})/i);
    return m ? m[1].toUpperCase() : '';
  }
  function normalizeDb(data) {
    if (!isValidDb(data)) throw new Error('不是有效的机电云仓备份文件');
    if (!data.users.some(function (u) { return u.role === data.currentRole; })) data.currentRole = 'applicant';
    if (!data.projects.some(function (p) { return p.id === data.currentProjectId; })) data.currentProjectId = data.projects[0].id;
    if (!data.settings) data.settings = {};
    if (!data.reportTemplates || typeof data.reportTemplates !== 'object' || Array.isArray(data.reportTemplates)) data.reportTemplates = {};
    if (!data.settings.companyName) data.settings.companyName = '云岭建工机电安装工程有限公司';
    if (!data.settings.department) data.settings.department = '物资设备部';
    if (!data.settings.warehouseName) data.settings.warehouseName = '昆明中心库';
    // 报审资料按当前项目取工程名称/监理单位/使用部位；旧备份缺字段时补项目模板值。
    var reportProjectDefaults = {
      p1: { supervisionUnit: '云南云岭工程监理有限公司', usePart: '1#楼' },
      p2: { supervisionUnit: '滇中新区建设工程监理有限公司', usePart: '综合楼' },
      p3: { supervisionUnit: '曲靖市建设工程监理有限公司', usePart: '主厂房' }
    };
    data.projects.forEach(function (p) {
      var def = reportProjectDefaults[p.id] || {};
      if (typeof p.supervisionUnit !== 'string') p.supervisionUnit = def.supervisionUnit || '';
      if (typeof p.usePart !== 'string') p.usePart = def.usePart || '';
      if (typeof p.subcontractor !== 'string') p.subcontractor = '/';
    });
    if (!Array.isArray(data.specialties)) data.specialties = [];
    SPECIALTIES.forEach(function (sp) { if (data.specialties.indexOf(sp) === -1) data.specialties.push(sp); });
    data.specialties = data.specialties.filter(function (sp, i, arr) { return !!sp && arr.indexOf(sp) === i; });
    data.materials.forEach(function (m) {
      if (m.brand == null) m.brand = '';
      if (m.supplier) m.supplier = stripOrderMeta(m.supplier);
      if (m.specialty) {
        if (window.JYC_DOC && window.JYC_DOC.canonicalSpecialty) m.specialty = window.JYC_DOC.canonicalSpecialty(m.specialty, data.specialties);
        if (m.specialty && data.specialties.indexOf(m.specialty) === -1) data.specialties.push(m.specialty);
      }
      if (!m.specialty) m.specialty = defaultSpecialtyForCategory(m.category);
    });
    if (!Array.isArray(data.receipts)) data.receipts = [];
    var materialById = {};
    data.materials.forEach(function (m) { materialById[m.id] = m; });
    data.receipts.forEach(function (r) {
      if (!Array.isArray(r.attachments)) r.attachments = [];
      if (typeof r.orderNo !== 'string') r.orderNo = '';
      if (!r.orderNo && r.supplier) r.orderNo = extractOrderMeta(r.supplier);
      if (r.supplier) r.supplier = stripOrderMeta(r.supplier);
      if (r.brand) r.brand = stripOrderMeta(r.brand);
      if (r.brand == null) { var bm = materialById[r.materialId]; r.brand = bm && bm.brand ? bm.brand : ''; }
      if (!r.specialty) {
        var material = materialById[r.materialId];
        r.specialty = material ? specialtyOf(material) : '通用辅材';
      }
      if (r.specialty && data.specialties.indexOf(r.specialty) === -1) data.specialties.push(r.specialty);
    });
    return data;
  }
  function loadDb() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return normalizeDb(parsed);
      }
    } catch (err) {
      loadNotice = '本机数据读取失败，已载入演示数据。';
    }
    return makeSeed();
  }
  function saveDb() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(db));
      return true;
    } catch (err) {
      toast('数据未能保存到本机，请检查浏览器存储空间或隐私模式设置', 'error');
      return false;
    }
  }

  /* ---------- 页面骨架 ---------- */
  function activeForRoute(route) {
    if (state.route === 'approvals' || state.route === 'issue') return 'home';
    if (state.route === 'inbound' || state.route === 'reports') return 'inventory';
    return state.route;
  }

  function renderSidebar() {
    var sidebar = $('#sidebar');
    if (!sidebar) return;
    var c = taskCounts();
    function sideLink(route, label, iconName, badge) {
      var active = state.route === route;
      return '<a class="side-link ' + (active ? 'active' : '') + '" href="#' + route + '"' + (active ? ' aria-current="page"' : '') + '>' +
        '<span class="nav-icon">' + icon(iconName, 20) + '</span><span>' + label + '</span>' +
        (badge ? '<span class="side-badge">' + badge + '</span>' : '') + '</a>';
    }
    var company = db.settings.companyName || '云岭建工机电安装工程有限公司';
    sidebar.innerHTML =
      '<div class="sidebar-brand">' +
        '<span class="brand-mark" aria-hidden="true">仓</span>' +
        '<span class="brand-copy"><span class="brand-name">机电云仓</span><span class="brand-sub">MATERIAL CONTROL</span></span>' +
      '</div>' +
      '<div class="workspace-pill">' +
        '<span class="workspace-pill-icon">' + icon('building', 17) + '</span>' +
        '<div><strong>' + esc(company) + '</strong><span>' + esc(db.settings.department || '物资设备部') + ' · ' + esc(db.settings.warehouseName || '中心库') + '</span></div>' +
      '</div>' +
      '<div class="nav-group"><div class="nav-label">概览</div><nav class="side-nav" aria-label="概览">' +
        sideLink('home', '工作台', 'home') +
      '</nav></div>' +
      '<div class="nav-group"><div class="nav-label">业务办理</div><nav class="side-nav" aria-label="业务办理">' +
        sideLink('inventory', '库存台账', 'boxes') +
        sideLink('inbound', '入库管理', 'truckIn') +
        sideLink('reports', '报审资料', 'fileText') +
        sideLink('new', '新建领料', 'clipboard') +
        sideLink('records', '领料记录', 'list') +
        sideLink('approvals', '审批中心', 'approval', c.pending || 0) +
        sideLink('issue', '发料作业', 'truck', c.queue || 0) +
      '</nav></div>' +
      '<div class="nav-group"><div class="nav-label">账户</div><nav class="side-nav" aria-label="账户">' +
        sideLink('me', '我的', 'user') +
      '</nav></div>' +
      '<div class="sidebar-foot">' +
        '<div class="offline-card"><div class="offline-title"><span class="dot"></span>离线可用</div><p>数据保存在本机浏览器，无需网络连接。</p></div>' +
        '<div class="side-version"><span>JIDIAN YUNCANG</span><span>v' + APP_VERSION + '</span></div>' +
      '</div>';
  }

  function renderTopbar() {
    var topbar = $('#topbar');
    if (!topbar) return;
    var user = getCurrentUser();
    var c = taskCounts();
    var notificationCount = lowStockMaterials().length + c.pending + c.queue;
    var options = db.projects.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === db.currentProjectId ? ' selected' : '') + '>' + esc(p.shortName) + '</option>';
    }).join('') + '<option value="__new">＋ 新建我的项目…</option>';
    topbar.innerHTML =
      '<div class="mobile-brand"><span class="brand-mark" aria-hidden="true">仓</span><span class="brand-name">机电云仓</span></div>' +
      '<div class="topbar-context">' +
        '<span class="context-label">当前项目</span>' +
        '<label class="project-switch">' +
          '<span class="ps-icon">' + icon('building', 17) + '</span>' +
          '<select id="projectSelect" aria-label="切换当前项目">' + options + '</select>' +
          '<span class="ps-arrow">' + icon('chevronDown', 15) + '</span>' +
        '</label>' +
      '</div>' +
      '<div class="topbar-actions">' +
        licenseChipHtml() +
        '<button type="button" class="icon-btn" data-action="open-notifications" aria-label="消息提醒，' + notificationCount + ' 条">' + icon('bell', 19) +
          (notificationCount > 0 ? '<span class="notif-count">' + (notificationCount > 99 ? '99+' : notificationCount) + '</span>' : '') +
        '</button>' +
        '<button type="button" class="user-chip" data-action="go" data-route="me" aria-label="我的，当前岗位' + roleLabel(user.role) + '">' +
          userAvatar(user) +
          '<span class="user-chip-copy"><strong>' + esc(user.name) + '</strong><span>' + roleLabel(user.role) + ' · ' + esc(user.title) + '</span></span>' +
        '</button>' +
      '</div>';
  }

  function renderBottomNav() {
    var nav = $('#bottomNav');
    if (!nav) return;
    var active = activeForRoute(state.route);
    function item(route, label, iconName, primary) {
      var cls = (primary ? 'primary ' : '') + (active === route ? 'active' : '');
      return '<a class="bottom-link ' + cls + '" href="#' + route + '"' + (active === route ? ' aria-current="page"' : '') + '>' +
        '<span class="nav-icon">' + icon(iconName, primary ? 22 : 21) + '</span><span class="bottom-label">' + label + '</span></a>';
    }
    nav.innerHTML =
      item('home', '工作台', 'home') +
      item('inventory', '库存', 'boxes') +
      item('new', '领料', 'plus', true) +
      item('records', '记录', 'list') +
      item('me', '我的', 'user');
    nav.setAttribute('aria-label', '主导航');
  }

  function renderAll() {
    renderSidebar();
    renderTopbar();
    renderBottomNav();
    renderPage();
    document.title = (PAGE_TITLES[state.route] || '工作台') + ' · 机电云仓';
    if (state.modal) {
      renderModal();
      document.body.classList.add('modal-open');
    } else {
      $('#modalRoot').innerHTML = '';
      if (!state.confirm) document.body.classList.remove('modal-open');
    }
    if (state.confirm) renderConfirm();
  }

  function renderPage() {
    var pageEl = $('#page');
    if (!pageEl) return;
    document.body.classList.toggle('route-new', state.route === 'new');
    var html = '';
    var extraClass = '';
    switch (state.route) {
      case 'home': html = renderHome(); break;
      case 'inventory': html = renderInventory(); break;
      case 'inbound': html = renderInbound(); break;
      case 'reports': html = renderReports(); break;
      case 'new': html = renderNewRequest(); extraClass = ' new-page'; break;
      case 'records': html = renderRecords(); break;
      case 'approvals': html = renderApprovals(); break;
      case 'issue': html = renderIssueQueue(); break;
      case 'me': html = renderMe(); break;
      default: html = renderHome();
    }
    pageEl.className = 'page' + extraClass;
    pageEl.innerHTML = html;
    if (state.route === 'reports') refreshReportPickCount();
  }

  /* ---------- 页面标题 ---------- */
  function pageHead(title, subtitle, actionsHtml) {
    return '<div class="page-head"><div><h1 class="page-title">' + title + '</h1><p class="page-sub">' + subtitle + '</p></div>' +
      (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') + '</div>';
  }

  function roleBanner(requiredRole) {
    var me = getCurrentUser();
    if (me.role === requiredRole) return '';
    var target = getUserByRole(requiredRole);
    var copy = {
      applicant: '提交领料申请需要使用申请人身份。',
      approver: '审批领料申请需要使用审批人身份。',
      warehouse: '入库、盘点和发料作业需要使用仓管员身份。'
    }[requiredRole] || '此操作需要切换岗位身份。';
    return '<div class="role-banner" role="status">' +
      '<span class="role-banner-icon">' + icon('lock', 18) + '</span>' +
      '<div class="role-banner-copy"><strong>当前岗位：' + roleLabel(me.role) + ' · ' + esc(me.name) + '</strong><span>' + copy + '演示版可切换为 ' + roleLabel(requiredRole) + ' · ' + esc(target ? target.name : '') + ' 继续操作。</span></div>' +
      '<button type="button" class="btn btn-soft btn-sm" data-action="set-role" data-role="' + requiredRole + '">切换为' + roleLabel(requiredRole) + '</button>' +
    '</div>';
  }

  function emptyState(iconName, title, text, actionHtml, compact) {
    return '<div class="empty-state' + (compact ? ' compact' : '') + '">' +
      '<span class="empty-icon">' + icon(iconName, 27) + '</span>' +
      '<h3>' + title + '</h3><p>' + text + '</p>' + (actionHtml || '') + '</div>';
  }

  /* ---------- 首页 ---------- */
  function heroArt() {
    return '<svg class="hero-art" viewBox="0 0 360 230" fill="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="haOrange" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFAB68"/><stop offset="1" stop-color="#EE6924"/></linearGradient>' +
        '<linearGradient id="haCream" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFE6D0"/><stop offset="1" stop-color="#FFC18E"/></linearGradient>' +
        '<linearGradient id="haBlue" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7198C8"/><stop offset="1" stop-color="#3D618D"/></linearGradient>' +
        '<linearGradient id="haShelf" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#A8BCD4"/><stop offset="1" stop-color="#577493"/></linearGradient>' +
        '<radialGradient id="haGlow"><stop stop-color="#FF8E45" stop-opacity=".45"/><stop offset="1" stop-color="#FF8E45" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<circle cx="292" cy="88" r="116" fill="url(#haGlow)"/>' +
      '<ellipse cx="268" cy="203" rx="112" ry="14" fill="#06111F" opacity=".32"/>' +
      '<g opacity=".9">' +
        '<rect x="163" y="22" width="4" height="164" rx="2" fill="url(#haShelf)"/>' +
        '<rect x="341" y="22" width="4" height="164" rx="2" fill="url(#haShelf)"/>' +
        '<rect x="157" y="46" width="190" height="5" rx="2.5" fill="url(#haShelf)"/>' +
        '<rect x="157" y="102" width="190" height="5" rx="2.5" fill="url(#haShelf)"/>' +
        '<rect x="157" y="158" width="190" height="5" rx="2.5" fill="url(#haShelf)"/>' +
        '<rect x="151" y="182" width="200" height="4" rx="2" fill="#0A1729" opacity=".8"/>' +
      '</g>' +
      '<g stroke="#0B192B" stroke-opacity=".22" stroke-width="1">' +
        '<g transform="translate(176 16)"><rect width="46" height="30" rx="3" fill="url(#haOrange)"/><path d="M0 8h46" stroke-opacity=".32"/><rect x="18" y="8" width="10" height="22" fill="#fff" opacity=".15"/><rect x="8" y="16" width="13" height="7" rx="1" fill="#fff" opacity=".55"/></g>' +
        '<g transform="translate(230 8)"><rect width="64" height="38" rx="3" fill="url(#haCream)"/><path d="M0 9h64" stroke-opacity=".25"/><rect x="11" y="18" width="22" height="10" rx="1.5" fill="#fff" opacity=".5"/><circle cx="51" cy="25" r="5" fill="#D46828" opacity=".5" stroke="none"/></g>' +
        '<g transform="translate(302 18)"><rect width="34" height="28" rx="3" fill="url(#haBlue)"/><path d="M0 7h34" stroke-opacity=".25"/><rect x="8" y="13" width="18" height="3" rx="1.5" fill="#fff" opacity=".45" stroke="none"/></g>' +
        '<g transform="translate(179 61)"><rect width="58" height="41" rx="3" fill="url(#haCream)"/><path d="M0 9h58" stroke-opacity=".25"/><rect x="9" y="17" width="24" height="11" rx="1.5" fill="#fff" opacity=".5"/><rect x="42" y="17" width="7" height="17" rx="1.5" fill="#D46828" opacity=".35" stroke="none"/></g>' +
        '<g transform="translate(242 54)"><rect width="42" height="48" rx="3" fill="url(#haOrange)"/><path d="M0 10h42" stroke-opacity=".3"/><rect x="18" y="10" width="8" height="38" fill="#fff" opacity=".13" stroke="none"/><rect x="7" y="21" width="17" height="9" rx="1.5" fill="#fff" opacity=".55"/></g>' +
        '<g transform="translate(292 68)"><rect width="44" height="34" rx="3" fill="url(#haBlue)"/><path d="M0 8h44" stroke-opacity=".25"/><rect x="9" y="15" width="26" height="4" rx="2" fill="#fff" opacity=".4" stroke="none"/><rect x="9" y="22" width="15" height="4" rx="2" fill="#fff" opacity=".22" stroke="none"/></g>' +
        '<g transform="translate(174 116)"><rect width="50" height="42" rx="3" fill="url(#haCream)"/><path d="M0 9h50" stroke-opacity=".25"/><rect x="9" y="18" width="15" height="15" rx="2" fill="#D46828" opacity=".28" stroke="none"/><rect x="30" y="18" width="11" height="5" rx="1.5" fill="#fff" opacity=".5" stroke="none"/></g>' +
        '<g transform="translate(230 110)"><rect width="55" height="48" rx="3" fill="url(#haOrange)"/><path d="M0 10h55" stroke-opacity=".3"/><rect x="22" y="10" width="10" height="38" fill="#fff" opacity=".15" stroke="none"/><rect x="9" y="22" width="22" height="10" rx="1.5" fill="#fff" opacity=".6"/></g>' +
        '<g transform="translate(292 123)"><rect width="44" height="35" rx="3" fill="url(#haBlue)"/><path d="M0 8h44" stroke-opacity=".25"/><rect x="9" y="16" width="17" height="4" rx="2" fill="#fff" opacity=".45" stroke="none"/><circle cx="34" cy="23" r="3" fill="#fff" opacity=".26" stroke="none"/></g>' +
      '</g>' +
      '<g opacity=".7">' +
        '<path d="M130 38h18M139 29v18" stroke="#91AAC7" stroke-width="1.4" stroke-linecap="round"/>' +
        '<circle cx="126" cy="95" r="3" fill="#FF9C59"/><circle cx="338" cy="53" r="2" fill="#FFB98A"/>' +
        '<path d="M118 150h26M131 137v26" stroke="#89A4C3" stroke-width="1" opacity=".55"/>' +
      '</g>' +
    '</svg>';
  }

  function statCard(meta) {
    return '<button type="button" class="stat-card" data-action="' + meta.action + '"' + (meta.route ? ' data-route="' + meta.route + '"' : '') + ' aria-label="' + esc(meta.label) + '，' + meta.value + '">' +
      '<div class="stat-top"><span class="stat-icon tone-' + meta.tone + '">' + icon(meta.icon, 21) + '</span><span class="stat-arrow">' + icon('arrowUpRight', 17) + '</span></div>' +
      '<div class="stat-value">' + meta.value + '<span class="unit">' + (meta.unit || '') + '</span></div>' +
      '<div class="stat-label">' + meta.label + '</div><div class="stat-note">' + meta.note + '</div>' +
    '</button>';
  }

  function homeTaskRow(r) {
    var firstMat = getMaterial(r.items[0] && r.items[0].materialId);
    var cm = categoryMeta(firstMat);
    var applicant = getUser(r.applicantId);
    return '<button type="button" class="task-row" data-action="open-request" data-id="' + esc(r.id) + '">' +
      '<span class="task-icon tone-' + cm.tone + '">' + icon(cm.icon, 18) + '</span>' +
      '<span class="task-row-main">' +
        '<span class="task-row-title">' + urgencyBadge(r) + '<span class="task-purpose">' + esc(r.purpose) + '</span></span>' +
        '<span class="task-row-sub">' + esc(applicant.name) + ' · ' + esc(r.usePart) + '<span class="sep">·</span>' + r.items.length + ' 项材料</span>' +
      '</span>' +
      '<span class="task-row-side">' + statusBadge(r.status) + '<span class="task-row-time">' + relativeTime(r.createdAt) + '</span></span>' +
      '<span class="task-row-arrow">' + icon('chevronRight', 17) + '</span>' +
    '</button>';
  }

  function lowStockRow(m) {
    var ratio = m.safetyStock > 0 ? m.stock / m.safetyStock : 0;
    var mild = ratio >= 0.6 && m.stock > 0;
    return '<button type="button" class="low-row ' + (mild ? 'mild' : '') + '" data-action="open-material" data-id="' + esc(m.id) + '">' +
      '<span class="low-bar-mark"></span>' +
      '<span class="low-info"><span class="low-name">' + esc(m.name) + '</span><span class="low-meta">' + esc(m.code) + ' · ' + esc(m.location) + '</span></span>' +
      '<span class="low-value"><strong>' + fmtQty(m.stock) + ' ' + esc(m.unit) + '</strong><span>安全 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '</span></span>' +
    '</button>';
  }

  function getRecentActivities(limit) {
    var items = [];
    requestsInCurrentProject().forEach(function (r) {
      r.timeline.forEach(function (ev) {
        items.push({ at: ev.at, type: ev.type, label: ev.label, note: ev.note, by: ev.by, requestNo: r.requestNo, purpose: r.purpose, requestId: r.id });
      });
    });
    items.sort(function (a, b) { return new Date(b.at).getTime() - new Date(a.at).getTime(); });
    return items.slice(0, limit || 5);
  }

  var ACTIVITY_META = {
    submitted: { icon: 'clipboard', tone: 'blue' },
    approved: { icon: 'checkCircle', tone: 'green' },
    rejected: { icon: 'xCircle', tone: 'red' },
    issued: { icon: 'truck', tone: 'orange' },
    cancelled: { icon: 'xCircle', tone: 'gray' }
  };

  function activityItem(a) {
    var meta = ACTIVITY_META[a.type] || { icon: 'clock', tone: 'gray' };
    return '<div class="activity-item">' +
      '<span class="activity-dot tone-' + meta.tone + '">' + icon(meta.icon, 15) + '</span>' +
      '<div class="activity-copy"><div class="activity-text tone-' + meta.tone + '"><span class="activity-kind">' + esc(a.label) + '</span> · ' + esc(a.purpose) + '</div>' +
      '<div class="activity-meta">' + esc(a.by) + ' · ' + esc(a.requestNo) + '</div></div>' +
      '<span class="activity-time">' + relativeTime(a.at) + '</span>' +
    '</div>';
  }

  function renderHome() {
    var user = getCurrentUser();
    var role = user.role;
    var project = getProject();
    var c = taskCounts();
    var low = lowStockMaterials();
    var now = new Date();
    var activeMine = db.requests.filter(function (r) {
      return r.projectId === db.currentProjectId && r.applicantId === user.id && ['pending', 'approved', 'partial'].indexOf(r.status) !== -1;
    }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });

    var message;
    if (role === 'applicant') {
      message = activeMine.length > 0
        ? '你有 <strong>' + activeMine.length + '</strong> 张领料单正在流转，可在下方随时查看审批与发料进度。'
        : '领料申请、审批流转与仓库出库，整个流程都在这里完成，当前没有进行中的申请。';
    } else if (role === 'approver') {
      message = c.pending > 0
        ? '当前项目有 <strong>' + c.pending + '</strong> 张领料单等待你的审批，请重点核对施工用途、规格与实际用量。'
        : '当前项目的领料申请均已处理完毕，可以切换到其他项目继续查看。';
    } else {
      message = c.queue > 0
        ? '当前项目有 <strong>' + c.queue + '</strong> 张领料单等待发料，请核对实物规格、库存与实发数量后办理出库。'
        : '当前项目暂无待发料单据，库存台账与安全库存预警保持实时更新。';
    }

    var stats =
      statCard({ label: '待审批', value: c.pending, note: '等待项目技术负责人确认', icon: 'approval', tone: 'amber', action: 'go', route: 'approvals' }) +
      statCard({ label: '待发料', value: c.queue, note: c.partial > 0 ? '含 ' + c.partial + ' 张部分发料待补发' : '等待仓库核对并发放', icon: 'truck', tone: 'blue', action: 'go', route: 'issue' }) +
      statCard({ label: '库存预警', value: low.length, note: '低于或等于安全库存', icon: 'alert', tone: 'red', action: 'open-low-stock' }) +
      statCard({ label: '今日出库', value: todayOutboundIssues(), note: '按当前项目的发料批次统计', icon: 'arrowUpRight', tone: 'green', action: 'go', route: 'records' });

    var quickActions =
      '<button type="button" class="quick-action" data-action="go" data-route="new"><span class="quick-icon tone-orange">' + icon('clipboard', 19) + '</span><span class="quick-copy"><span class="quick-title">新建领料</span><span class="quick-desc">选择材料并提交申请</span></span></button>' +
      '<button type="button" class="quick-action" data-action="go" data-route="approvals"><span class="quick-icon tone-purple">' + icon('approval', 19) + '</span>' + (c.pending ? '<span class="quick-badge">' + c.pending + '</span>' : '') + '<span class="quick-copy"><span class="quick-title">审批中心</span><span class="quick-desc">核对用途与申请数量</span></span></button>' +
      '<button type="button" class="quick-action" data-action="go" data-route="issue"><span class="quick-icon tone-blue">' + icon('truck', 19) + '</span>' + (c.queue ? '<span class="quick-badge">' + c.queue + '</span>' : '') + '<span class="quick-copy"><span class="quick-title">发料作业</span><span class="quick-desc">拣货、发放并扣减库存</span></span></button>' +
      '<button type="button" class="quick-action" data-action="go" data-route="inbound"><span class="quick-icon tone-teal">' + icon('truckIn', 19) + '</span><span class="quick-copy"><span class="quick-title">入库管理</span><span class="quick-desc">上传收货单，自动识别入库</span></span></button>';

    var taskTitle, taskSub, taskLinkLabel, taskList;
    if (role === 'approver') {
      taskTitle = '待我审批'; taskSub = '加急申请优先展示'; taskLinkLabel = '审批中心';
      taskList = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'pending'; })).slice(0, 3);
    } else if (role === 'warehouse') {
      taskTitle = '待我发料'; taskSub = '加急与部分发料优先展示'; taskLinkLabel = '发料作业';
      taskList = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'approved' || r.status === 'partial'; })).slice(0, 3);
    } else {
      taskTitle = '我的进行中'; taskSub = '已提交、待审批或待发料'; taskLinkLabel = '全部记录';
      taskList = activeMine.slice(0, 3);
    }
    var taskRoute = role === 'approver' ? 'approvals' : role === 'warehouse' ? 'issue' : 'records';
    var taskEmpty;
    if (role === 'approver') {
      taskEmpty = emptyState('checkCircle', '待审批已清空', '当前项目没有等待审批的领料单。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="records">查看领料记录</button>', true);
    } else if (role === 'warehouse') {
      taskEmpty = emptyState('checkCircle', '待发料已清空', '当前项目没有等待发放的领料单。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="inventory">查看库存台账</button>', true);
    } else {
      taskEmpty = emptyState('clipboard', '还没有进行中的申请', '选择材料、填写使用部位，提交后即可在这里跟踪审批与发料进度。', '<button type="button" class="btn btn-primary btn-sm" data-action="go" data-route="new">' + icon('plus', 15) + '新建领料申请</button>', true);
    }
    var taskBody = taskList.length ? '<div class="task-list">' + taskList.map(homeTaskRow).join('') + '</div>' : taskEmpty;

    var lowBody = low.length
      ? low.slice(0, 4).map(lowStockRow).join('')
      : emptyState('shield', '库存状态良好', '所有材料均高于安全库存。', '', true);

    var acts = getRecentActivities(5);
    var activityBody = acts.length
      ? '<div class="activity-list">' + acts.map(activityItem).join('') + '</div>'
      : emptyState('history', '暂无动态', '提交领料申请或办理发料后，动态会显示在这里。', '', true);

    var flow =
      '<section class="card flow-card">' +
        '<div class="flow-head">' + icon('refresh', 16) + '领用流程<span>四步完成，全程留痕</span></div>' +
        '<div class="flow-steps">' +
          '<div class="flow-step"><span class="flow-num">1</span><div><strong>提交申请</strong><small>选择材料与使用部位</small></div></div>' +
          '<div class="flow-step"><span class="flow-num">2</span><div><strong>技术审批</strong><small>核对用途与领用数量</small></div></div>' +
          '<div class="flow-step"><span class="flow-num">3</span><div><strong>仓库发料</strong><small>核发实发数量并出库</small></div></div>' +
          '<div class="flow-step"><span class="flow-num">4</span><div><strong>库存扣减</strong><small>自动生成流水与台账</small></div></div>' +
        '</div>' +
      '</section>';

    return '<section class="hero">' +
      '<div class="hero-main">' +
        '<div class="hero-eyebrow"><span class="dot"></span><span>云岭建工 · 物资设备部</span><span class="hero-date">' + now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + weekdayShort(now) + '</span></div>' +
        '<h1 class="hero-title">' + greetingFor(now) + '，' + esc(user.name) + '</h1>' +
        '<p class="hero-desc">' + message + '</p>' +
        '<div class="hero-meta">' +
          '<span class="hero-chip">' + icon('user', 13) + roleLabel(role) + ' · ' + esc(user.title) + '</span>' +
          '<span class="hero-chip">' + icon('building', 13) + esc(project.shortName) + '</span>' +
          '<span class="hero-chip">' + icon('shield', 13) + '离线演示 · 本地数据</span>' +
        '</div>' +
      '</div>' + heroArt() +
    '</section>' +
    '<div class="stats-grid">' + stats + '</div>' +
    '<section class="card quick-panel" aria-label="快捷入口"><div class="quick-grid">' + quickActions + '</div></section>' +
    '<div class="dashboard-grid">' +
      '<div class="dash-main">' +
        '<section class="card panel">' +
          '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">' + taskTitle + (taskList.length ? '<span class="panel-count">' + taskList.length + '</span>' : '') + '</h2><p class="panel-sub">' + taskSub + '</p></div>' +
          '<button type="button" class="panel-link" data-action="go" data-route="' + taskRoute + '">' + taskLinkLabel + icon('chevronRight', 15) + '</button></div>' +
          taskBody +
        '</section>' + flow +
      '</div>' +
      '<aside class="dash-side">' +
        '<section class="card panel">' +
          '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">库存预警' + (low.length ? '<span class="panel-count">' + low.length + '</span>' : '') + '</h2><p class="panel-sub">低于或等于安全库存</p></div>' +
          '<button type="button" class="panel-link" data-action="open-low-stock">全部预警' + icon('chevronRight', 15) + '</button></div>' +
          lowBody +
        '</section>' +
        '<section class="card panel">' +
          '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">最近动态</h2><p class="panel-sub">当前项目的申请与发料轨迹</p></div>' +
          '<button type="button" class="panel-link" data-action="go" data-route="records">全部记录' + icon('chevronRight', 15) + '</button></div>' +
          activityBody +
        '</section>' +
      '</aside>' +
    '</div>';
  }

  /* ---------- 库存台账 ---------- */
  function materialMatches(m, query) {
    if (!query) return true;
    var q = query.trim().toLowerCase();
    if (!q) return true;
    return [m.code, m.name, m.spec, m.brand || '', m.category, specialtyOf(m), m.location, m.supplier].join(' ').toLowerCase().indexOf(q) !== -1;
  }
  function filteredMaterials() {
    return currentMaterials().filter(function (m) {
      if (state.inventoryCategory !== '全部' && m.category !== state.inventoryCategory) return false;
      if (state.inventoryOnlyLow && !isLowStock(m)) return false;
      return materialMatches(m, state.inventoryQuery);
    });
  }
  function materialCard(m) {
    var low = isLowStock(m);
    var cm = categoryMeta(m);
    var denom = Math.max(1, Number(m.safetyStock) * 2);
    var pct = Math.max(3, Math.min(100, (m.stock / denom) * 100));
    var stateText = m.stock <= 0 ? '暂无库存' : low ? '低于安全库存' : '库存充足';
    return '<button type="button" class="material-card' + (low ? ' low' : '') + '" data-action="open-material" data-id="' + esc(m.id) + '" aria-label="查看材料 ' + esc(m.name) + '，库存 ' + fmtQty(m.stock) + ' ' + esc(m.unit) + '">' +
      '<div class="mat-top"><span class="mat-code">' + esc(m.code) + '</span><span class="mat-cat">' + esc(m.category) + '</span></div>' +
      '<h3 class="mat-name">' + esc(m.name) + '</h3>' +
      '<p class="mat-spec">' + esc(m.spec) + '</p>' +
      '<div class="mat-stock"><span class="stock-amount"><span class="stock-num">' + fmtQty(m.stock) + '</span><span class="stock-unit">' + esc(m.unit) + '</span></span><span class="stock-state">' + stateText + '</span></div>' +
      '<div class="stock-bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>' +
      '<div class="mat-foot"><span>' + icon('shield', 12) + '安全库存 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '</span><span>' + icon('pin', 12) + esc(m.location) + '</span></div>' +
    '</button>';
  }
  function renderInventoryResults() {
    var list = filteredMaterials();
    var hasFilter = !!(state.inventoryQuery || state.inventoryOnlyLow || state.inventoryCategory !== '全部');
    var aside = hasFilter
      ? (state.inventoryOnlyLow ? '仅显示库存预警 · ' : '') + '<button type="button" class="panel-link" data-action="clear-inventory-filters">清空筛选</button>'
      : '按编码排序';
    var meta = '<div class="result-bar"><span>共找到 <strong>' + list.length + '</strong> 种材料</span><span>' + aside + '</span></div>';
    if (!list.length) {
      return meta + '<div class="card">' + emptyState('search', '没有找到匹配的材料', '请尝试更换关键词或清空筛选条件，也可以由仓管员新增材料档案。', '<button type="button" class="btn btn-secondary btn-sm" data-action="clear-inventory-filters">清空筛选</button>') + '</div>';
    }
    return meta + '<div class="inv-grid">' + list.map(materialCard).join('') + '</div>';
  }
  function renderInventory() {
    var low = lowStockMaterials().length;
    var cats = ['全部'].concat(db.categories);
    var chips = cats.map(function (cat) {
      var count = cat === '全部' ? currentMaterials().length : currentMaterials().filter(function (m) { return m.category === cat; }).length;
      return '<button type="button" class="chip' + (state.inventoryCategory === cat ? ' active' : '') + '" data-action="set-inventory-category" data-category="' + esc(cat) + '">' + esc(cat) + '<span class="chip-count">' + count + '</span></button>';
    }).join('') +
      '<button type="button" class="chip chip-warn' + (state.inventoryOnlyLow ? ' active' : '') + '" data-action="toggle-low">' + icon('alert', 14) + '仅看预警<span class="chip-count">' + low + '</span></button>';
    var headActions =
      '<button type="button" class="btn btn-secondary btn-sm" data-action="open-add-material">' + icon('plus', 15) + '新增材料</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="open-receipt-form">' + icon('edit', 15) + '手工入库</button>' +
      '<button type="button" class="btn btn-primary btn-sm" data-action="open-doc-inbound">' + icon('truckIn', 15) + '识别单据入库</button>';
    return pageHead('库存台账', '实时掌握 <strong>' + currentMaterials().length + '</strong> 种材料的库存、库位与安全库存。', headActions) +
      '<div class="inv-toolbar">' +
        '<div class="search-row"><div class="search-box">' + icon('search', 18) +
          '<input id="inventorySearch" type="search" value="' + esc(state.inventoryQuery) + '" placeholder="搜索材料名称、规格、编码、库位、供应商或专业" autocomplete="off" aria-label="搜索库存材料">' +
          '<button type="button" class="search-clear" id="inventoryClear" data-action="clear-inventory-search" aria-label="清空搜索"' + (state.inventoryQuery ? '' : ' hidden') + '>' + icon('x', 16) + '</button>' +
        '</div></div>' +
        '<div class="chips-row" aria-label="材料类别筛选">' + chips + '</div>' +
      '</div>' +
      '<div id="inventoryResults">' + renderInventoryResults() + '</div>';
  }
  function updateInventoryResults() {
    var box = $('#inventoryResults');
    if (box) box.innerHTML = renderInventoryResults();
    var clear = $('#inventoryClear');
    if (clear) clear.hidden = !state.inventoryQuery;
  }

  /* ---------- 入库管理 ---------- */
  function receiptCard(r) {
    var m = getMaterial(r.materialId) || { category: '' };
    var cm = categoryMeta(m);
    var specialty = r.specialty || specialtyOf(m);
    var attachCount = (r.attachments || []).length;
    return '<article class="card receipt-card" data-action="open-receipt-view" data-id="' + esc(r.id) + '" role="button" tabindex="0" aria-label="查看入库单 ' + esc(r.receiptNo) + '">' +
      '<div class="receipt-card-head"><span class="receipt-no"><span class="mono">' + esc(r.receiptNo) + '</span><span class="badge status-completed">' + icon('checkCircle', 12) + '已自动入库</span>' + specialtyBadge(specialty) + '</span><span class="receipt-time">' + fmtShortTime(r.createdAt) + '</span></div>' +
      '<div class="receipt-card-body">' +
        '<span class="receipt-icon tone-' + cm.tone + '">' + icon(cm.icon, 21) + '</span>' +
        '<div class="receipt-info"><h3 class="receipt-name">' + esc(r.name) + '</h3><p class="receipt-spec">' + esc(r.spec) + ' · ' + esc(r.code) + '</p>' +
          '<div class="receipt-meta"><span>' + icon('building', 12) + esc(r.supplier || '—') + '</span>' +
            (r.orderNo ? '<span>' + icon('fileText', 12) + '订单 ' + esc(r.orderNo) + '</span>' : '') +
            (r.deliveryNo ? '<span>' + icon('fileText', 12) + '发货单 ' + esc(r.deliveryNo) + '</span>' : '') + '</div>' +
        '</div>' +
        '<div class="receipt-qty"><span>入库数量</span><strong>+' + fmtQty(r.qty) + '</strong><small>' + esc(r.unit) + '</small></div>' +
      '</div>' +
      '<div class="receipt-card-foot">' +
        '<span>' + icon('user', 13) + esc(r.operatorName || '—') + '</span>' +
        '<span>' + icon('history', 13) + '库存 ' + fmtQty(r.before) + ' → ' + fmtQty(r.after) + ' ' + esc(r.unit) + '</span>' +
        '<span>' + icon('fileText', 13) + '发货单 ' + attachCount + ' 份</span>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="open-receipt-view" data-id="' + esc(r.id) + '">查看入库单' + icon('chevronRight', 14) + '</button>' +
      '</div>' +
    '</article>';
  }
  function renderInbound() {
    var allReceipts = currentReceipts().slice().sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    var now = new Date();
    var thisMonth = allReceipts.filter(function (r) {
      var d = new Date(r.createdAt);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }).length;
    var today = allReceipts.filter(function (r) { return isSameDay(r.createdAt, now); }).length;
    var attachCount = allReceipts.reduce(function (sum, r) { return sum + (r.attachments || []).length; }, 0);
    var miniStat = function (iconName, tone, value, label, sub) {
      return '<div class="card mini-stat"><span class="mini-stat-icon tone-' + tone + '">' + icon(iconName, 18) + '</span><div><strong>' + value + '</strong><span>' + label + '</span><small>' + sub + '</small></div></div>';
    };
    var summary =
      miniStat('truckIn', 'teal', allReceipts.length, '累计入库批次', '每张入库单对应一条自动入库流水') +
      miniStat('calendar', 'blue', thisMonth, '本月入库', '今日 ' + today + ' 批') +
      miniStat('fileText', 'amber', attachCount, '已归档发货单', '与入库单永久关联，可随时查看');
    var cta = '<section class="inbound-cta">' +
      '<span class="inbound-cta-icon">' + icon('truckIn', 29) + '</span>' +
      '<div class="inbound-cta-copy"><h2>上传单据或表格，自动识别品牌、规格与专业</h2><p>支持图片、PDF、TXT、CSV、Excel、Word。自动识别品牌、材料名称、规格、数量与专业：已有专业、材料名称、规格自动归属；缺少专业自动创建，同名缺规格时自动在该名称下新建规格；确认后一键入库。</p></div>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="open-doc-inbound">' + icon('upload', 17) + '上传收货单自动入库</button>' +
    '</section>';
    var activeSpecialty = state.inboundSpecialty || '全部';
    var chipDefs = ['全部'].concat(allSpecialties());
    var chipsHtml = '<div class="chips-row inbound-specialty-chips" aria-label="按专业筛选入库单">' + chipDefs.map(function (sp) {
      var count = sp === '全部' ? allReceipts.length : allReceipts.filter(function (r) { return r.specialty === sp; }).length;
      return '<button type="button" class="chip' + (activeSpecialty === sp ? ' active' : '') + '" data-action="set-inbound-specialty" data-specialty="' + esc(sp) + '">' + (sp === '全部' ? '全部专业' : esc(sp)) + '<span class="chip-count">' + count + '</span></button>';
    }).join('') + '</div>';
    var receipts = activeSpecialty === '全部' ? allReceipts : allReceipts.filter(function (r) { return r.specialty === activeSpecialty; });
    var listHtml;
    if (!allReceipts.length) {
      listHtml = '<div class="card">' + emptyState('truckIn', '还没有入库记录', '准备好到货收货单或发货单后，点击上方“上传收货单自动入库”，系统自动识别材料、专业并完成第一笔入库。', '<button type="button" class="btn btn-primary btn-sm" data-action="open-doc-inbound">' + icon('upload', 15) + '上传收货单自动入库</button>') + '</div>';
    } else if (!receipts.length) {
      listHtml = chipsHtml + '<div class="card">' + emptyState('search', '「' + esc(activeSpecialty) + '」暂无入库单', '可切换其他专业，或点击上方按钮新建入库单；新材料会在入库时自动或按实际用途归属专业。', '<button type="button" class="btn btn-secondary btn-sm" data-action="set-inbound-specialty" data-specialty="全部">查看全部专业</button>') + '</div>';
    } else {
      listHtml = chipsHtml + '<div class="result-bar"><span>共 <strong>' + receipts.length + '</strong> 张入库单' + (activeSpecialty === '全部' ? '' : ' · ' + esc(activeSpecialty)) + '</span><span>最新入库在前</span></div>' +
        '<div class="receipt-list">' + receipts.map(receiptCard).join('') + '</div>';
    }
    return pageHead('入库管理', '上传收货单、表格或文档（图片 / PDF / CSV / Excel / Word），本机自动识别品牌、名称、规格、数量与专业；已有自动归属，缺失自动创建，人工录入通道保留。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="reports">' + icon('fileText', 15) + '报审资料</button><button type="button" class="btn btn-secondary btn-sm" data-action="open-receipt-form">' + icon('edit', 15) + '手工录入</button><button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="inventory">' + icon('boxes', 15) + '库存台账</button>') +
      roleBanner('warehouse') + cta +
      '<div class="inbound-summary">' + summary + '</div>' + listHtml;
  }

  /* ---------- 报审资料：内置 Word 模板即时生成 ---------- */
  var REPORT_DEFAULTS = {
    acceptanceResult: '经检查，进场材料、构配件、设备的外观质量、数量及质量证明文件符合要求，同意验收。'
  };
  var REPORT_TEMPLATE_PATHS = {
    material: './assets/templates/material-approval-template.docx',
    equipment: './assets/templates/equipment-inspection-template.docx'
  };
  function reportReceipts() {
    return currentReceipts().slice().sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }
  function reportDateParts(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
    if (!m) {
      var d = new Date();
      m = [null, String(d.getFullYear()), pad(d.getMonth() + 1, 2), pad(d.getDate(), 2)];
    }
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    return { year: String(y), month: String(mo), day: String(da), ymd: m[1] + m[2] + m[3], cn: y + '年' + mo + '月' + da + '日' };
  }
  function reportDefaultNo() {
    return 'JDYC-' + reportDateParts(todayISO()).ymd + '-01';
  }
  function reportSafeFileName(s) {
    return String(s == null ? '' : s).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 90) || '报审资料';
  }
  /* ---------- 自定义报审模板（1.7.9） ---------- */
  var REPORT_TEMPLATE_MAX_BYTES = 2 * 1024 * 1024;
  var REPORT_TEMPLATE_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  function reportCustomTemplate(kind) {
    var t = db && db.reportTemplates && db.reportTemplates[kind];
    return (t && typeof t.data === 'string' && t.data && t.name) ? t : null;
  }
  function reportTemplateKnownFields(kind) {
    var fields = ['projectName', 'reportNo', 'contractor', 'supervisionUnit', 'subcontractor', 'usePart', 'year', 'month', 'day', 'inspectionDate', 'acceptanceResult', 'hasPhotos', 'photo1', 'photo2'];
    if (kind === 'material') {
      fields.push('materialSummary');
      for (var i = 1; i <= 9; i++) ['seq', 'label', 'maker', 'cert', 'qty', 'note'].forEach(function (k) { fields.push('m' + i + '_' + k); });
    } else {
      fields = fields.concat(['deviceName', 'deviceNo', 'deviceSpec', 'manufacturer', 'packingListNo', 'receivedQty', 'supplier', 'subitem']);
    }
    return fields;
  }
  function reportTemplateMime() { return REPORT_TEMPLATE_MIME; }
  async function importReportTemplateFromFile(kind, file) {
    if (kind !== 'material' && kind !== 'equipment') throw new Error('未知模板类型');
    if (!file) return;
    if (!/\.docx$/i.test(file.name || '') && file.type !== REPORT_TEMPLATE_MIME) throw new Error('请上传 .docx 格式的 Word 模板');
    if (!file.size) throw new Error('模板文件为空，请重新选择');
    if (file.size > REPORT_TEMPLATE_MAX_BYTES) throw new Error('模板不能超过 2MB，请压缩图片后重新上传');
    if (!window.PizZip) throw new Error('Word 模板组件未加载，请刷新页面后重试');
    var zip;
    try { zip = new window.PizZip(new Uint8Array(await file.arrayBuffer())); } catch (err) { throw new Error('模板不是有效的 .docx 文件：' + ((err && err.message) || '无法读取')); }
    if (!zip.files['word/document.xml']) throw new Error('模板缺少 word/document.xml，请用 Word/WPS 另存为 .docx 后重试');
    var tags = [];
    Object.keys(zip.files).forEach(function (part) {
      if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(part) || zip.files[part].dir) return;
      var xml = zip.files[part].asText();
      var plain = xml.replace(/<[^>]*>/g, '');
      var re = /\{([^{}\r\n]+)\}/g, m;
      while ((m = re.exec(plain))) {
        var tag = m[1].trim().replace(/^[#/^%]/, '').trim();
        if (tag && tag.indexOf('photo') === 0) { if (tags.indexOf(tag) === -1) tags.push(tag); continue; }
        if (tag && /^(seq|label|maker|cert|qty|note)$/.test(tag)) continue;
        if (tag && tags.indexOf(tag) === -1) tags.push(tag);
      }
    });
    var known = reportTemplateKnownFields(kind);
    var recognized = tags.filter(function (t) { return known.indexOf(t) !== -1; });
    if (!recognized.length) throw new Error('未识别到可用占位符。请下载“当前模板”，在 Word 中保留 {projectName}、{reportNo} 等 {字段} 占位符后上传。');
    var essential = kind === 'material' ? ['projectName', 'reportNo', 'materialSummary', 'm1_label'] : ['projectName', 'deviceName', 'manufacturer'];
    var missing = essential.filter(function (t) { return tags.indexOf(t) === -1; });
    if (missing.length) throw new Error('模板缺少必要占位符：{' + missing.join('}、{') + '}。请下载当前模板对照修改。');
    var data = await blobToBase64(file);
    if (!db.reportTemplates || typeof db.reportTemplates !== 'object') db.reportTemplates = {};
    var previous = db.reportTemplates[kind];
    db.reportTemplates[kind] = { name: file.name || '自定义模板.docx', size: file.size || 0, uploadedAt: isoNow(), data: data };
    if (!saveDb()) {
      if (previous) db.reportTemplates[kind] = previous; else delete db.reportTemplates[kind];
      throw new Error('模板保存失败：当前浏览器存储空间不足或不可写');
    }
    if (state.route === 'reports') renderPage(); else navigate('reports');
    toast('已上传并启用自定义模板：' + file.name + '（检测到 ' + recognized.length + ' 个占位符）', 'success');
  }
  async function downloadReportTemplate(kind) {
    var mime = REPORT_TEMPLATE_MIME;
    var fallbackName = kind === 'material' ? '工程材料、构配件、设备报审表模板.docx' : '设备（开箱）进场检验记录模板.docx';
    try {
      var custom = reportCustomTemplate(kind);
      if (custom) { downloadBlob(base64ToBlob(custom.data, mime), custom.name || fallbackName); }
      else {
        var resp = await fetch(REPORT_TEMPLATE_PATHS[kind]);
        if (!resp.ok) throw new Error('模板读取失败（' + resp.status + '）');
        downloadBlob(await resp.blob(), fallbackName);
      }
      toast('已开始下载当前模板', 'info');
    } catch (err) { toast('下载模板失败：' + ((err && err.message) || '请稍后重试'), 'error'); }
  }
  function resetReportTemplate(kind) {
    if (!reportCustomTemplate(kind)) { toast('当前已经是系统模板', 'info'); return; }
    openConfirm({
      title: '恢复系统自带模板？', message: '将移除当前浏览器中保存的自定义模板并恢复系统模板。已生成并下载的报告文件不受影响。',
      tone: 'danger', icon: 'refresh', confirmText: '恢复系统模板', onConfirm: function () { delete db.reportTemplates[kind]; saveDb(); renderPage(); toast('已恢复系统自带模板', 'success'); }
    });
  }
  function renderReportTemplateHelpModal() {
    var matRow = 'm1_seq, m1_label, m1_maker, m1_cert, m1_qty, m1_note（m1…m9 依次替换数字）';
    var body = '<div class="modal-body" style="line-height:1.8">' +
      '<div class="issue-summary">' + icon('info', 16) + '<span>上传的 .docx 会用同名占位符自动替换。建议先点「下载当前模板」，直接在 Word/WPS 中改版式并保留 {…} 占位符，再上传。</span></div>' +
      '<h3>通用字段</h3><p><code>{projectName}</code> 工程名称 · <code>{reportNo}</code> 报告编号 · <code>{contractor}</code> 施工单位 · <code>{supervisionUnit}</code> 监理单位 · <code>{subcontractor}</code> 分包单位 · <code>{usePart}</code> 使用部位 · <code>{year}</code> {month} {day} · <code>{inspectionDate}</code> 验收日期 · <code>{acceptanceResult}</code> 验收结果</p>' +
      '<h3>材料报审表</h3><p><code>{materialSummary}</code> 材料汇总句段；<code>' + esc(matRow) + '</code>；照片占位可用 <code>{%photo1}</code> <code>{%photo2}</code> 与 <code>{#hasPhotos}…{/hasPhotos}</code>、<code>{^hasPhotos}…{/hasPhotos}</code>。</p>' +
      '<h3>设备（开箱）记录</h3><p><code>{deviceName}</code> 设备名称 · <code>{deviceNo}</code> 编号 · <code>{deviceSpec}</code> 规格型号 · <code>{manufacturer}</code> 制造厂名 · <code>{packingListNo}</code> 装箱单号 · <code>{receivedQty}</code> 收到件数 · <code>{supplier}</code> 供货单位 · <code>{subitem}</code> 分项工程名称。</p>' +
      '<p class="field-hint">上传限制：仅 .docx，文件≤2MB。自定义模板保存在当前浏览器并随 JSON 备份导出；清理浏览器数据会丢失。恢复系统模板：在模板卡片点“恢复系统模板”。</p>' +
    '</div><div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">知道了</button></div>';
    return modalBackdrop(modalHead('自定义报审模板格式', '保留 {字段} 占位符，上传后自动替换系统模板用于填写。') + body, 'wide');
  }

  function reportSubitemForReceipt(r) {
    var map = {
      '电气专业': '建筑电气工程', '给排水专业': '建筑给水排水及供暖工程', '暖通专业': '通风与空调工程',
      '消防专业': '消防工程', '智能化弱电专业': '智能化工程', '电梯专业': '电梯工程'
    };
    return (r && r.specialty && map[r.specialty]) || '建筑机电安装工程';
  }
  function reportProjectDefaults() {
    var p = getProject() || {};
    return {
      projectName: p.name || '',
      contractor: db.settings.companyName || '',
      supervisionUnit: p.supervisionUnit || '',
      subcontractor: p.subcontractor || '/',
      usePart: p.usePart || '1#楼'
    };
  }
  function reportMetaFromForm() {
    function val(id, fallback) {
      var el = document.getElementById(id);
      var v = el ? String(el.value || '').trim() : '';
      return v || fallback;
    }
    var dateVal = val('reportDate', todayISO());
    var parts = reportDateParts(dateVal);
    var pd = reportProjectDefaults();
    return {
      projectName: val('reportProjectName', pd.projectName),
      reportNo: val('reportNo', reportDefaultNo()),
      contractor: val('reportContractor', pd.contractor),
      supervisionUnit: val('reportSupervision', pd.supervisionUnit),
      subcontractor: val('reportSubcontractor', pd.subcontractor),
      usePart: val('reportUsePart', pd.usePart),
      acceptanceResult: val('reportAcceptanceResult', REPORT_DEFAULTS.acceptanceResult),
      year: parts.year, month: parts.month, day: parts.day,
      inspectionDate: parts.cn
    };
  }
  function reportSelectedReceipts() {
    var ids = Array.prototype.slice.call(document.querySelectorAll('[data-report-receipt]:checked')).map(function (el) { return el.value; });
    return ids.map(function (id) {
      return currentReceipts().filter(function (r) { return r.id === id; })[0];
    }).filter(Boolean);
  }
  function groupReportReceipts(receipts) {
    var groups = [], byKey = {};
    (receipts || []).forEach(function (r) {
      var name = String(r.name || '').trim() || '未命名材料';
      var key = docKey(name) || name;
      var g = byKey[key];
      if (!g) { g = { key: key, name: name, receipts: [], specGroups: [], makers: [], notes: [], qtyByUnit: {} }; byKey[key] = g; groups.push(g); }
      g.receipts.push(r);
      var spec = String(r.spec || '').trim() || '规格未填写';
      var sg = g.specGroups.filter(function (x) { return x.key === docKey(spec); })[0];
      if (!sg) { sg = { key: docKey(spec) || spec, spec: spec, receipts: [], qtyByUnit: {} }; g.specGroups.push(sg); }
      sg.receipts.push(r);
      var unit = String(r.unit || '').trim();
      g.qtyByUnit[unit] = (g.qtyByUnit[unit] || 0) + (Number(r.qty) || 0);
      sg.qtyByUnit[unit] = (sg.qtyByUnit[unit] || 0) + (Number(r.qty) || 0);
      var m = getMaterial(r.materialId) || {};
      var maker = stripOrderMeta(r.brand || m.brand || r.supplier || '');
      if (!maker || maker === '未填写') maker = '';
      if (maker && g.makers.indexOf(maker) === -1) g.makers.push(maker);
      // 报审资料备注栏留空：不写送货单号、订单编号或易混淆的批次号。
    });
    function qtyText(map) { return Object.keys(map).map(function (u) { return fmtQty(round2(map[u])) + (u ? ' ' + u : ''); }).join(' + '); }
    groups.forEach(function (g) {
      // 名称作为一项；其下每个不同规格单独一行（docxtemplater 的 linebreaks 会把 \n 渲染成换行）。
      g.label = g.name + (g.specGroups.length ? '\n' + g.specGroups.map(function (sg) { return '规格：' + sg.spec; }).join('\n') : '');
      g.specGroups.forEach(function (sg) { sg.qtyLabel = qtyText(sg.qtyByUnit); });
      g.qtyLabel = qtyText(g.qtyByUnit);
      g.makerLabel = g.makers.join('、') || '/';
      g.noteLabel = '';
    });
    return groups;
  }
  function syncReportGroupChecks() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-report-group-toggle]'), function (g) {
      var boxes = document.querySelectorAll('[data-report-receipt][data-report-group="' + g.getAttribute('data-report-group-toggle') + '"]');
      var checked = 0;
      Array.prototype.forEach.call(boxes, function (cb) { if (cb.checked) checked++; });
      g.checked = boxes.length > 0 && checked === boxes.length;
      g.indeterminate = checked > 0 && checked < boxes.length;
    });
  }
  function refreshReportPickCount() {
    var selected = reportSelectedReceipts();
    var n = selected.length;
    var el = document.getElementById('reportPickCount');
    if (el) el.textContent = String(n);
    var gel = document.getElementById('reportGroupCount');
    if (gel) gel.textContent = String(groupReportReceipts(selected).length);
    syncReportGroupChecks();
  }

  var REPORT_PHOTO_LIMIT = 2;
  var REPORT_PHOTO_MAX_BYTES = 6 * 1024 * 1024;
  var REPORT_PHOTO_MAX_W = 330;
  var REPORT_PHOTO_MAX_H = 255;
  function reportPhotoFit(width, height) {
    if (!width || !height) return [1, 1];
    var ratio = Math.min(REPORT_PHOTO_MAX_W / width, REPORT_PHOTO_MAX_H / height);
    return [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
  }
  function reportFileDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('照片读取失败')); };
      reader.readAsDataURL(file);
    });
  }
  function reportImageDimensions(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve({ width: img.naturalWidth || img.width || 1, height: img.naturalHeight || img.height || 1 }); };
      img.onerror = function () { reject(new Error('不是可读取的图片')); };
      img.src = dataUrl;
    });
  }
  function reportDataUrlBytes(dataUrl) {
    var b64 = String(dataUrl || '').split(',')[1] || '';
    var bin = atob(b64), n = bin.length, bytes = new Uint8Array(n);
    for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function reportPhotoAreaHtml() {
    var photos = state.reportPhotos || [];
    if (!photos.length) {
      return '<div class="report-photo-empty">' + icon('image', 22) + '<span>还没有上传进场验收照片。可以先生成无照片版，或点击“选择照片”上传 1–2 张现场照片；生成时会自动替换模板照片页中的两个照片位置。</span></div>';
    }
    return '<div class="report-photo-grid">' + photos.map(function (p, i) {
      return '<div class="report-photo-tile">' +
        '<img src="' + esc(p.dataUrl) + '" alt="' + esc(p.name || ('进场照片' + (i + 1))) + '">' +
        '<div class="report-photo-meta"><span>' + esc(p.name || ('照片 ' + (i + 1))) + ' · ' + p.width + '×' + p.height + '</span><button type="button" class="report-photo-remove" data-action="report-photo-remove" data-index="' + i + '">删除</button></div>' +
      '</div>';
    }).join('') + '</div>';
  }
  function refreshReportPhotoArea() {
    var area = document.getElementById('reportPhotoArea');
    if (area) area.innerHTML = reportPhotoAreaHtml();
    var count = document.getElementById('reportPhotoCount');
    if (count) count.textContent = String((state.reportPhotos || []).length);
    var clearBtn = document.getElementById('reportPhotoClear');
    if (clearBtn) clearBtn.hidden = !(state.reportPhotos || []).length;
  }
  async function addReportPhotos(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var room = REPORT_PHOTO_LIMIT - (state.reportPhotos || []).length;
    if (room <= 0) { toast('模板照片页最多替换 2 张照片，请先删除已有照片再添加', 'warn'); return; }
    var accepted = ['image/jpeg', 'image/png', 'image/webp'];
    var added = 0;
    for (var i = 0; i < files.length && state.reportPhotos.length < REPORT_PHOTO_LIMIT; i++) {
      var file = files[i];
      if (accepted.indexOf(file.type) === -1) { toast('仅支持 JPG / PNG / WebP 照片：' + file.name, 'warn'); continue; }
      if (file.size > REPORT_PHOTO_MAX_BYTES) { toast('单张照片建议不超过 6 MB：' + file.name, 'warn'); continue; }
      try {
        var dataUrl = await reportFileDataUrl(file);
        var dims = await reportImageDimensions(dataUrl);
        state.reportPhotos.push({
          name: file.name, type: file.type, size: file.size, dataUrl: dataUrl,
          bytes: reportDataUrlBytes(dataUrl), width: dims.width, height: dims.height,
          fit: reportPhotoFit(dims.width, dims.height)
        });
        added++;
      } catch (err) {
        toast('照片读取失败：' + ((err && err.message) || file.name), 'error');
      }
    }
    if (added) {
      refreshReportPhotoArea();
      toast('已添加 ' + added + ' 张进场照片，生成报审表时会自动替换模板照片页', 'success');
    }
    if (files.length > added && state.reportPhotos.length >= REPORT_PHOTO_LIMIT) {
      // A separate toast is intentional: the user may have selected more than the two photo slots.
      setTimeout(function () { toast('模板照片页只支持 2 张照片，超出部分未添加', 'info'); }, 80);
    }
  }
  function removeReportPhoto(index) {
    var i = Number(index);
    if (!isFinite(i) || i < 0 || i >= state.reportPhotos.length) return;
    state.reportPhotos.splice(i, 1);
    refreshReportPhotoArea();
    toast('已移除所选照片', 'info');
  }
  function clearReportPhotos() {
    if (!state.reportPhotos.length) return;
    state.reportPhotos = [];
    refreshReportPhotoArea();
    toast('已清空进场照片', 'info');
  }
  function renderReports() {
    var receipts = reportReceipts();
    var first = receipts[0] || null;
    var today = todayISO();
    var currentProject = getProject() || {};
    var pd = reportProjectDefaults();
    var firstReceiptId = receipts[0] ? receipts[0].id : '';
    var pickGroups = groupReportReceipts(receipts);
    var receiptRows = pickGroups.map(function (g, gi) {
      var children = g.receipts.map(function (r) {
        var supplier = r.supplier && r.supplier !== '未填写' ? r.supplier : '供应商未填写';
        return '<label class="report-receipt report-receipt-child">' +
          '<input type="checkbox" data-report-receipt data-report-group="' + gi + '" value="' + esc(r.id) + '"' + (r.id === firstReceiptId ? ' checked' : '') + '>' +
          '<span class="report-receipt-main"><strong>' + esc(r.spec || '无规格') + '</strong><small>' + esc(r.code || '') + ' · ' + esc(r.receiptNo || '') + '</small>' +
            '<em>' + esc(fmtDateOnly(r.deliveryDate || r.createdAt)) + ' · ' + esc(supplier) + (r.deliveryNo ? ' · 发货单 ' + esc(r.deliveryNo) : '') + '</em></span>' +
          '<span class="report-receipt-qty"><strong>' + esc(fmtQty(r.qty)) + '</strong><small>' + esc(r.unit || '') + '</small></span>' +
        '</label>';
      }).join('');
      return '<section class="report-name-group">' +
        '<div class="report-name-head"><label class="report-name-check"><input type="checkbox" data-report-group-toggle="' + gi + '"><strong>' + esc(g.name) + '</strong></label>' +
        '<span class="report-name-meta">' + g.specGroups.length + ' 种规格 · ' + g.receipts.length + ' 张入库单</span></div>' +
        '<div class="report-name-children">' + children + '</div></section>';
    }).join('');
    var deviceOptions = receipts.map(function (r) {
      return '<option value="' + esc(r.id) + '">' + esc(r.name) + ' · ' + esc(r.spec || '') + ' · ' + esc(r.receiptNo || '') + '</option>';
    }).join('');
    var subitem = first ? reportSubitemForReceipt(first) : '建筑机电安装工程';
    var customMaterialTpl = reportCustomTemplate('material');
    var customEquipmentTpl = reportCustomTemplate('equipment');
    var templateCards =
      '<div class="card report-tpl-card">' +
        '<span class="report-tpl-icon tone-orange">' + icon('fileText', 24) + '</span>' +
        '<div class="report-tpl-copy"><h3>工程材料、构配件、设备报审表</h3><p>' + (customMaterialTpl ? '当前：自定义模板 <strong>' + esc(customMaterialTpl.name) + '</strong>' : '系统模板 · 含进场验收记录、签认栏与照片页') + '</p></div>' +
        '<div class="report-tpl-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="upload-report-template" data-template="material">' + icon('upload', 14) + '上传自定义模板</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="download-report-template" data-template="material">' + icon('download', 14) + '下载当前模板</button>' +
          (customMaterialTpl ? '<button type="button" class="btn btn-ghost btn-sm" data-action="reset-report-template" data-template="material">恢复系统模板</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="card report-tpl-card">' +
        '<span class="report-tpl-icon tone-teal">' + icon('fileText', 24) + '</span>' +
        '<div class="report-tpl-copy"><h3>设备（开箱）进场检验记录</h3><p>' + (customEquipmentTpl ? '当前：自定义模板 <strong>' + esc(customEquipmentTpl.name) + '</strong>' : '系统模板 · 含检查记录、缺件表与签认栏') + '</p></div>' +
        '<div class="report-tpl-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="upload-report-template" data-template="equipment">' + icon('upload', 14) + '上传自定义模板</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="download-report-template" data-template="equipment">' + icon('download', 14) + '下载当前模板</button>' +
          (customEquipmentTpl ? '<button type="button" class="btn btn-ghost btn-sm" data-action="reset-report-template" data-template="equipment">恢复系统模板</button>' : '') +
        '</div>' +
      '</div>';
    var metaHtml =
      '<section class="card report-card">' +
        '<div class="report-card-head"><div><h2 class="report-card-title">' + icon('edit', 18) + '报审信息</h2><p>工程名称、监理单位与使用部位跟随当前项目（<strong>' + esc(currentProject.shortName || currentProject.name || '未选择') + '</strong>）；切换顶栏“当前项目”会自动更新。施工单位取“我的 → 所属单位”。</p></div></div>' +
        '<div class="report-meta-grid">' +
          '<label class="doc-inline-field"><span>工程名称（当前项目）</span><input id="reportProjectName" value="' + esc(pd.projectName) + '" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>报告编号</span><input id="reportNo" value="' + esc(reportDefaultNo()) + '" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>施工单位（所属单位）</span><input id="reportContractor" value="' + esc(pd.contractor) + '" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>监理（建设）单位（本项目）</span><input id="reportSupervision" value="' + esc(pd.supervisionUnit) + '" placeholder="请填写本项目监理单位" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>分包单位（本项目）</span><input id="reportSubcontractor" value="' + esc(pd.subcontractor) + '" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>使用部位（本项目）</span><input id="reportUsePart" value="' + esc(pd.usePart) + '" autocomplete="off"></label>' +
          '<label class="doc-inline-field"><span>进场 / 检查日期</span><input id="reportDate" type="date" value="' + esc(today) + '"></label>' +
          '<label class="doc-inline-field report-field-wide"><span>检查验收结果（材料进场验收记录）</span><textarea id="reportAcceptanceResult" rows="2">' + esc(REPORT_DEFAULTS.acceptanceResult) + '</textarea></label>' +
        '</div>' +
      '</section>';
    var photoHtml =
      '<section class="card report-card report-photo-card">' +
        '<div class="report-card-head"><div><h2 class="report-card-title">' + icon('image', 18) + '进场验收照片</h2><p>上传现场照片，自动替换《工程材料、构配件、设备报审表》照片页的两个照片位置；最多 2 张。</p></div><span class="report-step-badge teal">自动替换照片</span></div>' +
        '<div class="report-photo-toolbar">' +
          '<label class="btn btn-primary btn-sm report-photo-add">' + icon('upload', 15) + '选择照片<input type="file" id="reportPhotoInput" accept="image/jpeg,image/png,image/webp" multiple hidden></label>' +
          '<span class="report-photo-hint">支持 JPG / PNG / WebP，单张不超过 6 MB</span>' +
          '<span class="report-photo-count">已上传 <strong id="reportPhotoCount">' + (state.reportPhotos || []).length + '</strong> / 2 张</span>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="reportPhotoClear" data-action="report-photo-clear"' + ((state.reportPhotos || []).length ? '' : ' hidden') + '>清空照片</button>' +
        '</div>' +
        '<div id="reportPhotoArea">' + reportPhotoAreaHtml() + '</div>' +
      '</section>';
    var materialHtml =
      '<section class="card report-card">' +
        '<div class="report-card-head"><div><h2 class="report-card-title">' + icon('clipboard', 18) + '工程材料、构配件、设备报审表</h2><p>勾选属于同一批报审的入库单；同一材料名称作为一项，名称下按不同规格逐行列出；每份报审表最多 9 项，自动带入规格、生产厂家名称与进场数量（不写订单编号/送货单号等备注）。</p></div><span class="report-step-badge">材料报审</span></div>' +
        (receipts.length
          ? '<div class="report-toolbar"><span>可多选，已选 <strong id="reportPickCount">1</strong> 张入库单 · 按材料名称合并为 <strong id="reportGroupCount">1</strong> 项</span><span class="report-toolbar-actions"><button type="button" class="btn btn-secondary btn-sm" data-action="report-select-all">全选</button><button type="button" class="btn btn-secondary btn-sm" data-action="report-select-none">清空</button></span></div>' +
            '<div class="report-receipt-list">' + receiptRows + '</div>' +
            '<div class="report-action-row"><button type="button" class="btn btn-primary" data-action="generate-material-report">' + icon('download', 16) + '生成并下载《工程材料、构配件、设备报审表》</button><span>生成 .docx，盖章、签字与照片可直接在 Word 中补填</span></div>'
          : emptyState('truckIn', '还没有可报审的入库单', '先到“入库管理”上传收货单或手工入库，完成后即可在这里即时生成报审资料。', '<button type="button" class="btn btn-primary btn-sm" data-action="go" data-route="inbound">去入库管理</button>')) +
      '</section>';
    var equipmentHtml =
      '<section class="card report-card">' +
        '<div class="report-card-head"><div><h2 class="report-card-title">' + icon('wrench', 18) + '设备（开箱）进场检验记录</h2><p>按单件设备/材料生成一张开箱检验记录，CSCEC8B-JZ-DQ-017-001 原版版式；监理结论与签字栏留空。</p></div><span class="report-step-badge teal">设备开箱</span></div>' +
        (receipts.length
          ? '<div class="report-device-row">' +
              '<label class="doc-inline-field"><span>选择设备 / 材料入库单</span><select id="reportDevice">' + deviceOptions + '</select></label>' +
              '<label class="doc-inline-field"><span>分项工程名称</span><input id="reportSubitem" value="' + esc(subitem) + '" autocomplete="off"></label>' +
              '<button type="button" class="btn btn-primary" data-action="generate-equipment-report">' + icon('download', 16) + '生成并下载设备记录</button>' +
            '</div>'
          : '') +
      '</section>';
    return pageHead('报审资料', '把已入库的真实单据数据填入两套内置原版 Word 模板，即时生成可用于签字盖章的报审资料；不需要手工抄写。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="inbound">' + icon('truckIn', 15) + '返回入库管理</button>') +
      '<div class="report-template-grid">' + templateCards + '</div>' + metaHtml + photoHtml + materialHtml + equipmentHtml +
      '<div class="report-foot-note">' + icon('info', 15) + '<span>生成文件为 .docx（可直接用 Word / WPS 打开）。原模板中的示例照片与示例数据已清空；照片区保留空白位置，签章、监理审查意见和结论由项目现场补充。生成数据来自当前浏览器已入库的收货单。</span></div>' +
      '<div style="text-align:right;margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" data-action="report-template-help">' + icon('info', 14) + '模板占位符说明</button></div>' +
      '<input type="file" id="reportTemplateInput" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>';
  }
  function reportErrorText(err) {
    if (err && err.properties && err.properties.errors && err.properties.errors.length) {
      return err.properties.errors.slice(0, 2).map(function (e2) {
        return (e2.properties && (e2.properties.explanation || e2.properties.id)) || e2.message || '模板渲染失败';
      }).join('；');
    }
    return (err && err.message) || '请稍后重试';
  }
  function setReportButtonBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) {
      btn.dataset.reportOldHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = (label || '正在生成…');
    } else {
      btn.disabled = false;
      if (btn.dataset.reportOldHtml) { btn.innerHTML = btn.dataset.reportOldHtml; delete btn.dataset.reportOldHtml; }
    }
  }
  async function reportGenerateDocx(templatePath, data, filename, photos, templateKind) {
    var PizZipCtor = window.PizZip;
    var DocxtemplaterCtor = window.docxtemplater && (window.docxtemplater.default || window.docxtemplater);
    if (!PizZipCtor || !DocxtemplaterCtor) throw new Error('Word 文档生成组件未加载，请刷新页面后重试。');
    var customTpl = reportCustomTemplate(templateKind || (templatePath === REPORT_TEMPLATE_PATHS.material ? 'material' : 'equipment'));
    var ab;
    if (customTpl) ab = await base64ToBlob(customTpl.data, REPORT_TEMPLATE_MIME).arrayBuffer();
    else {
      var resp = await fetch(templatePath);
      if (!resp.ok) throw new Error('内置模板读取失败（' + resp.status + '）');
      ab = await resp.arrayBuffer();
    }
    var zip = new PizZipCtor(new Uint8Array(ab));
    var options = {
      paragraphLoop: true, linebreaks: true,
      nullGetter: function () { return ''; }
    };
    if ((templateKind || (templatePath === REPORT_TEMPLATE_PATHS.material ? 'material' : 'equipment')) === 'material') {
      var ImageModuleCtor = window.ImageModule;
      if (!ImageModuleCtor) throw new Error('照片替换组件未加载，请刷新页面后重试。');
      var photoMap = {};
      (photos || []).slice(0, REPORT_PHOTO_LIMIT).forEach(function (p, i) {
        var key = 'photo' + (i + 1);
        photoMap[key] = p;
        data[key] = key;
      });
      data.photo1 = photoMap.photo1 ? 'photo1' : null;
      data.photo2 = photoMap.photo2 ? 'photo2' : null;
      data.hasPhotos = !!(photoMap.photo1 || photoMap.photo2);
      options.modules = [new ImageModuleCtor({
        centered: true, fileType: 'docx',
        getImage: function (tagValue) { var p = photoMap[tagValue]; return p ? p.bytes : null; },
        getSize: function (img, tagValue) { var p = photoMap[tagValue]; return p ? p.fit : [1, 1]; }
      })];
    }
    var doc = new DocxtemplaterCtor(zip, options);
    doc.render(data);
    var blob = doc.getZip().generate({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      compression: 'DEFLATE'
    });
    downloadBlob(blob, filename);
    return blob;
  }
  async function generateMaterialReport(btn) {
    var selected = reportSelectedReceipts();
    if (!selected.length) { toast('请先勾选至少一张入库单，再生成材料报审表', 'warn'); return; }
    var groups = groupReportReceipts(selected);
    if (groups.length > 9) { toast('按材料名称合并后共 ' + groups.length + ' 项，一份报审表最多 9 项，请减少勾选数量后重试', 'warn'); return; }
    var meta = reportMetaFromForm();
    var data = Object.assign({}, meta);
    var names = groups.map(function (g) { return g.name; });
    data.materialSummary = (names.length <= 3 ? names.join('、') : names.slice(0, 3).join('、') + ' 等') + (names.length > 1 ? '，共 ' + groups.length + ' 项材料' : '');
    for (var i = 1; i <= 9; i++) {
      var g = groups[i - 1];
      if (!g) {
        ['seq', 'label', 'maker', 'cert', 'qty', 'note'].forEach(function (k) { data['m' + i + '_' + k] = ''; });
        continue;
      }
      data['m' + i + '_seq'] = String(i);
      data['m' + i + '_label'] = g.label;
      data['m' + i + '_maker'] = g.makerLabel;
      data['m' + i + '_cert'] = '/';
      data['m' + i + '_qty'] = g.qtyLabel;
      data['m' + i + '_note'] = g.noteLabel;
    }
    setReportButtonBusy(btn, true, '正在生成报审表…');
    try {
      await reportGenerateDocx(REPORT_TEMPLATE_PATHS.material, data, '工程材料、构配件、设备报审表-' + reportSafeFileName(meta.reportNo) + '.docx', (state.reportPhotos || []).slice(0, REPORT_PHOTO_LIMIT), 'material');
      toast('已生成并开始下载《工程材料、构配件、设备报审表》', 'success');
    } catch (err) {
      if (window.console && console.error) console.error('[机电云仓] 报审表生成失败', err);
      toast('报审表生成失败：' + reportErrorText(err), 'error');
    } finally { setReportButtonBusy(btn, false); }
  }
  async function generateEquipmentReport(btn) {
    var sel = document.getElementById('reportDevice');
    var rid = sel ? sel.value : '';
    var r = currentReceipts().filter(function (x) { return x.id === rid; })[0];
    if (!r) { toast('请先选择一张设备或材料入库单', 'warn'); return; }
    var m = getMaterial(r.materialId) || {};
    var meta = reportMetaFromForm();
    var subEl = document.getElementById('reportSubitem');
    var data = Object.assign({}, meta, {
      subitem: (subEl && subEl.value.trim()) || reportSubitemForReceipt(r),
      deviceName: r.name || '',
      deviceNo: r.incomingCode || r.code || r.receiptNo || '/',
      deviceSpec: r.spec || '/',
      manufacturer: stripOrderMeta(r.brand || m.brand || r.supplier || '') || '/',
      packingListNo: r.deliveryNo || '/',
      receivedQty: fmtQty(r.qty) + ' ' + (r.unit || ''),
      supplier: (r.supplier && r.supplier !== '未填写') ? r.supplier : '/'
    });
    setReportButtonBusy(btn, true, '正在生成设备记录…');
    try {
      await reportGenerateDocx(REPORT_TEMPLATE_PATHS.equipment, data, '设备（开箱）进场检验记录-' + reportSafeFileName(r.name) + '-' + reportSafeFileName(r.receiptNo) + '.docx', undefined, 'equipment');
      toast('已生成并开始下载《设备（开箱）进场检验记录》', 'success');
    } catch (err) {
      if (window.console && console.error) console.error('[机电云仓] 设备开箱记录生成失败', err);
      toast('设备记录生成失败：' + reportErrorText(err), 'error');
    } finally { setReportButtonBusy(btn, false); }
  }

  /* ---------- 收货单 / 发货单识别入库（本地 OCR + PDF 文本 + 自动匹配） ---------- */
  var DOC_FILE_LIMIT_BYTES = 10 * 1024 * 1024;
  var DOC_BATCH_MAX_FILES = 40;
  var DOC_FILE_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.tsv,.md,.xlsx,.xls,.xlsm,.docx,.zip';
  var ocrWorkerPromise = null;
  var paddleLibPromise = null;
  var paddleOcrPromise = null;
  var DOC_SAMPLE_DEFS = [
    { file: 'delivery-note-01.png', label: '示例-电缆发货单.png', name: '电缆发货单', sub: '匹配已有材料 · DQ-002' },
    { file: 'delivery-note-02.png', label: '示例-管材发货单.png', name: '管材发货单', sub: '匹配已有材料 · JS-004' },
    { file: 'receipt-new-materials-demo.png', label: '示例-新材收货单.png', name: '新材收货单', sub: '2 项未建档材料 · 自动新建' },
    { file: 'delivery-note-03.png', label: '示例-劳保发货单.png', name: '劳保发货单', sub: '匹配已有材料 · LB-003' },
    { file: 'materials-receipt-demo.xlsx', label: '示例-表格收货单.xlsx', name: 'Excel 表格收货单', sub: '品牌 / 专业 / 同名新规格 / 新专业' },
    { file: 'materials-receipt-demo.docx', label: '示例-Word收货单.docx', name: 'Word 文档收货单', sub: '表格品牌 / 同名新规格 / 新人防专业' }
  ];

  function docKey(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function docFileKind(file) {
    var name = String((file && file.name) || '').toLowerCase();
    var type = String((file && file.type) || '').toLowerCase();
    var ext = name.indexOf('.') !== -1 ? name.slice(name.lastIndexOf('.') + 1) : '';
    if (type.indexOf('image/') === 0 || ['jpg', 'jpeg', 'png', 'webp'].indexOf(ext) !== -1) return 'image';
    if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (['xlsx', 'xls', 'xlsm'].indexOf(ext) !== -1 || type.indexOf('spreadsheetml') !== -1 || type === 'application/vnd.ms-excel') return 'sheet';
    if (ext === 'docx' || type.indexOf('wordprocessingml') !== -1) return 'docx';
    if (type.indexOf('text/') === 0 || ['txt', 'csv', 'tsv', 'md'].indexOf(ext) !== -1) return 'text';
    return '';
  }
  function docKindLabel(kind) { return kind === 'batch' ? '批量单据' : kind === 'image' ? '图片单据' : kind === 'pdf' ? 'PDF 单据' : kind === 'sheet' ? 'Excel 表格' : kind === 'docx' ? 'Word 文档' : '文本单据'; }
  function docMimeFallback(kind) {
    if (kind === 'pdf') return 'application/pdf';
    if (kind === 'image') return 'image/png';
    if (kind === 'sheet') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (kind === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    return 'text/plain';
  }
  function makeDocDraft() {
    return {
      stage: 'upload', runId: 0, file: null, fileName: '', fileSize: 0, fileType: '', kind: '',
      previewUrl: '', progress: 0, statusText: '', rawText: '', result: null,
      supplier: '', orderNo: '', deliveryNo: '', deliveryDate: todayISO(), items: [], warnings: [],
      error: '', submitting: false
    };
  }
  function disposeDocDraft() {
    var d = state.docDraft;
    if (!d) return;
    if (d.previewUrl) { try { URL.revokeObjectURL(d.previewUrl); } catch (err) { /* 忽略 */ } }
    d.runId = (d.runId || 0) + 1;
    state.docDraft = null;
  }
  function isCurrentDocRun(d, runId) { return state.docDraft === d && d && d.runId === runId; }
  function openDocInbound() {
    withRole('warehouse', function () {
      disposeDocDraft();
      state.docDraft = makeDocDraft();
      openModal({ type: 'docInbound' });
    });
  }
  function resetDocUpload() {
    var d = state.docDraft;
    if (!d || d.submitting) return;
    var prevRun = d.runId || 0;
    disposeDocDraft();
    state.docDraft = makeDocDraft();
    state.docDraft.runId = prevRun + 1;
    renderModal();
  }
  function updateDocProgressUI() {
    var d = state.docDraft;
    if (!d) return;
    var fill = $('#docProgressFill');
    if (fill) fill.style.width = Math.max(0, Math.min(100, d.progress || 0)) + '%';
    var pct = $('#docProgressPercent');
    if (pct) pct.textContent = Math.round(d.progress || 0) + '%';
    var txt = $('#docProgressText');
    if (txt) txt.textContent = d.statusText || '正在识别…';
  }
  function setDocProgress(p, text) {
    var d = state.docDraft;
    if (!d || d.stage !== 'processing') return;
    if (typeof p === 'number' && isFinite(p)) d.progress = Math.min(100, Math.max(d.progress || 0, Math.round(p)));
    if (text) d.statusText = text;
    if (d.batchTotal > 1 && d.statusText && d.statusText.indexOf('批量') !== 0) d.statusText = '批量 ' + ((d.batchIndex || 0) + 1) + ' / ' + d.batchTotal + ' · ' + d.statusText;
    updateDocProgressUI();
  }
  function handleOcrLog(m) {
    m = m || {};
    var d = state.docDraft;
    if (!d || d.stage !== 'processing') return;
    var status = m.status || '';
    var p = typeof m.progress === 'number' ? m.progress : 0;
    if (status === 'recognizing text') {
      setDocProgress(45 + Math.round(p * 48), '正在识别单据文字…');
    } else if (status === 'loading language traineddata') {
      setDocProgress(15 + Math.round(p * 20), '正在加载中文识别模型…');
    } else if (status === 'initializing tesseract' || status === 'initializing api') {
      setDocProgress(12, '正在初始化识别引擎…');
    } else if (status === 'loading tesseract core') {
      setDocProgress(8, '正在加载识别引擎…');
    }
  }
  function getOcrWorker() {
    if (ocrWorkerPromise) return ocrWorkerPromise;
    if (!window.Tesseract || !window.Tesseract.createWorker) {
      return Promise.reject(new Error('本地识别组件未加载，请刷新页面后重试。'));
    }
    var base = new URL('./assets/vendor/tesseract/', location.href).href;
    ocrWorkerPromise = window.Tesseract.createWorker('chi_sim', 1, {
      workerPath: base + 'worker.min.js',
      langPath: base + 'lang/',
      corePath: base + 'core/',
      workerBlobURL: false,
      logger: handleOcrLog,
      errorHandler: function (err) { if (window.console && console.warn) console.warn('[机电云仓] OCR worker', err); }
    }, { tessedit_pageseg_mode: 4, preserve_interword_spaces: '1' });
    ocrWorkerPromise.catch(function () { ocrWorkerPromise = null; });
    return ocrWorkerPromise;
  }
  /* ---------- 拍照表格增强识别（PaddleOCR / ONNX，Tesseract 找不到明细时兜底） ---------- */
  function loadPaddleOcrLib() {
    if (window.GutenOcr) return Promise.resolve(window.GutenOcr);
    if (paddleLibPromise) return paddleLibPromise;
    paddleLibPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = './assets/vendor/paddle/guten-ocr.js';
      script.async = true;
      script.onload = function () {
        if (window.GutenOcr) resolve(window.GutenOcr);
        else { paddleLibPromise = null; reject(new Error('拍照增强识别组件加载失败。')); }
      };
      script.onerror = function () {
        paddleLibPromise = null;
        reject(new Error('拍照增强识别组件未加载，请确认本机服务正常后重试。'));
      };
      document.head.appendChild(script);
    });
    return paddleLibPromise;
  }
  function getPaddleOcr() {
    if (paddleOcrPromise) return paddleOcrPromise;
    var base = new URL('./assets/vendor/paddle/', location.href).href;
    paddleOcrPromise = loadPaddleOcrLib().then(function (lib) {
      var ort = lib.ort;
      try {
        ort.env.wasm.wasmPaths = base;
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
      } catch (err) { /* 使用库默认配置 */ }
      return lib.Ocr.create({
        models: {
          detectionPath: base + 'models/ch_PP-OCRv4_det_infer.onnx',
          recognitionPath: base + 'models/ch_PP-OCRv4_rec_infer.onnx',
          dictionaryPath: base + 'models/ppocr_keys_v1.txt'
        }
      });
    });
    paddleOcrPromise.catch(function () { paddleOcrPromise = null; });
    return paddleOcrPromise;
  }
  function readImageFileForPaddle(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          // 小图/截图放大 1.5 倍能显著提高表格小字的召回；大图保持原尺寸以免占用过多内存
          var scale = img.naturalWidth < 1400 ? 1.25 : 1;
          var w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
          var maxDim = Math.max(w, h);
          if (maxDim > 2600) { var ratio = 2600 / maxDim; w = Math.round(w * ratio); h = Math.round(h * ratio); }
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          var ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          var imageData = ctx.getImageData(0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve({ data: imageData.data, width: w, height: h });
        } catch (err) {
          try { URL.revokeObjectURL(url); } catch (e2) { /* 忽略 */ }
          reject(new Error('拍照图片预处理失败，请更换图片重试。'));
        }
      };
      img.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e2) { /* 忽略 */ }
        reject(new Error('无法读取这张图片，请确认文件未损坏。'));
      };
      img.src = url;
    });
  }
  function groupPaddleTexts(texts) {
    var groups = [];
    (texts || []).forEach(function (t) {
      var box = t && t.box;
      if (!box || !box.length) return;
      var xs = box.map(function (p) { return Number(p[0]) || 0; });
      var ys = box.map(function (p) { return Number(p[1]) || 0; });
      var minX = Math.min.apply(null, xs), minY = Math.min.apply(null, ys);
      var maxY = Math.max.apply(null, ys), cy = (minY + maxY) / 2, h = Math.max(8, maxY - minY);
      var g = null;
      for (var i = 0; i < groups.length; i++) {
        if (Math.abs(groups[i].cy - cy) <= Math.max(10, Math.min(groups[i].h, h) * 0.6)) { g = groups[i]; break; }
      }
      if (!g) { g = { cy: cy, h: h, items: [] }; groups.push(g); }
      g.items.push({ x: minX, text: String(t.text || '').trim() });
    });
    groups.sort(function (a, b) { return a.cy - b.cy; });
    return groups.map(function (g) {
      return g.items.sort(function (a, b) { return a.x - b.x; }).map(function (item) { return item.text; }).join(' ').trim();
    }).filter(Boolean).join('\n');
  }
  async function tryPaddlePhotoRecognition(file, d, runId) {
    try {
      if (!isCurrentDocRun(d, runId)) return { parsed: null };
      d.progress = Math.min(d.progress || 66, 66);
      setDocProgress(68, '普通识别未提取到明细，正在尝试拍照表格增强识别…');
      await new Promise(function (resolve) { setTimeout(resolve, 40); });
      var input = await readImageFileForPaddle(file);
      if (!isCurrentDocRun(d, runId)) return { parsed: null };
      setDocProgress(78, '正在加载拍照表格识别模型（首次约需几秒）…');
      var ocr = await getPaddleOcr();
      if (!isCurrentDocRun(d, runId)) return { parsed: null };
      setDocProgress(88, '正在按行列增强识别拍照表格…');
      await new Promise(function (resolve) { setTimeout(resolve, 30); });
      var rec = await ocr.detect(input);
      if (!isCurrentDocRun(d, runId)) return { parsed: null };
      var text = groupPaddleTexts(rec && rec.texts);
      var parsed = window.JYC_DOC.parse(text, {
        materials: currentMaterials(), companyName: db.settings.companyName,
        specialties: allSpecialties(), today: todayISO(), preferSpaceTable: true
      });
      if (parsed && parsed.items && parsed.items.length) {
        parsed.engine = 'paddle-photo';
        return { parsed: parsed };
      }
      return { parsed: null, error: '拍照增强识别没有找到可入库的明细行。' };
    } catch (err) {
      return { parsed: null, error: (err && err.message) || '拍照增强识别未完成。' };
    }
  }
  function grayscaleContrastCanvas(canvas) {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var w = canvas.width, h = canvas.height, n = w * h;
    var id = ctx.getImageData(0, 0, w, h), d = id.data;
    var hist = new Uint32Array(256), gray = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      var g = Math.round(0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]);
      gray[i] = g; hist[g]++;
    }
    var cut = Math.floor(n * 0.01), acc = 0, low = 0, high = 255;
    for (var v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cut) { low = v; break; } }
    acc = 0;
    for (var v2 = 255; v2 >= 0; v2--) { acc += hist[v2]; if (acc >= cut) { high = v2; break; } }
    var span = Math.max(1, high - low);
    for (var k = 0, j2 = 0; k < n; k++, j2 += 4) {
      var val = (gray[k] - low) * 255 / span;
      val = Math.max(0, Math.min(255, val));
      val = (val - 128) * 1.6 + 128;
      val = Math.max(0, Math.min(255, val));
      d[j2] = d[j2 + 1] = d[j2 + 2] = val; d[j2 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return canvas;
  }
  function readImageFileAsCanvas(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var tw = Math.min(2800, Math.max(1600, img.naturalWidth * 2));
          var th = Math.round(img.naturalHeight * tw / img.naturalWidth);
          if (th > 3600) { th = 3600; tw = Math.round(img.naturalWidth * th / img.naturalHeight); }
          var cv = document.createElement('canvas');
          cv.width = tw; cv.height = th;
          var ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tw, th);
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, tw, th);
          URL.revokeObjectURL(url);
          resolve(grayscaleContrastCanvas(cv));
        } catch (err) {
          try { URL.revokeObjectURL(url); } catch (e2) { /* 忽略 */ }
          reject(new Error('图片预处理失败，请更换图片重试。'));
        }
      };
      img.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e2) { /* 忽略 */ }
        reject(new Error('无法读取这张图片，请确认文件未损坏。'));
      };
      img.src = url;
    });
  }
  function groupPdfTextItems(items) {
    var groups = [];
    (items || []).forEach(function (it) {
      var s = String(it.str || '');
      if (!s.trim()) return;
      var x = it.transform ? it.transform[4] : 0, y = it.transform ? it.transform[5] : 0;
      var g = null;
      for (var i = 0; i < groups.length; i++) { if (Math.abs(groups[i].y - y) <= 2.8) { g = groups[i]; break; } }
      if (!g) { g = { y: y, xs: [] }; groups.push(g); }
      g.xs.push({ x: x, s: s.trim() });
    });
    groups.sort(function (a, b) { return b.y - a.y; });
    return groups.map(function (g) { return g.xs.sort(function (a, b) { return a.x - b.x; }).map(function (o) { return o.s; }).join(' '); });
  }
  function looksLikeDocumentText(text) {
    var t = String(text || '').replace(/\s+/g, '');
    if (t.length < 30) return false;
    return /(材料|品名|货物|名称|规格|数量|单位|合计|金额|收货|发货|送货)/.test(t) && /\d/.test(t);
  }
  async function extractPdfDocumentText(file, d, runId) {
    if (!window.pdfjsLib) throw new Error('PDF 解析组件未加载，请刷新页面后重试。');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./assets/vendor/pdf/pdf.worker.min.js', location.href).href;
    var buf = await file.arrayBuffer();
    var pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf), useWorkerFetch: false, isEvalSupported: false }).promise;
    var total = pdf.numPages, maxPages = Math.min(total, 3), parts = [];
    for (var p = 1; p <= maxPages; p++) {
      if (!isCurrentDocRun(d, runId)) return { aborted: true, text: '' };
      setDocProgress(10 + Math.round((p - 1) / maxPages * 15), total > 1 ? '正在读取 PDF 第 ' + p + ' / ' + maxPages + ' 页…' : '正在读取 PDF 文本层…');
      var page = await pdf.getPage(p);
      var tc = await page.getTextContent();
      var pageText = groupPdfTextItems(tc.items).join('\n');
      if (pageText && looksLikeDocumentText(pageText)) { parts.push(pageText); continue; }
      // 扫描版 PDF 没有可用文本层：把该页渲染成高分辨率图片后本地 OCR
      if (!isCurrentDocRun(d, runId)) return { aborted: true, text: '' };
      setDocProgress(28, total > 1 ? 'PDF 第 ' + p + ' 页为扫描图片，正在准备识别…' : '扫描版 PDF，正在准备文字识别…');
      var baseViewport = page.getViewport({ scale: 1 });
      var scale = Math.max(0.8, 2600 / baseViewport.width);
      var viewport = page.getViewport({ scale: scale });
      var cv = document.createElement('canvas');
      cv.width = Math.ceil(viewport.width); cv.height = Math.ceil(viewport.height);
      var ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      grayscaleContrastCanvas(cv);
      var worker = await getOcrWorker();
      if (!isCurrentDocRun(d, runId)) return { aborted: true, text: '' };
      var rec = await worker.recognize(cv);
      parts.push((rec && rec.data && rec.data.text) || '');
    }
    return { text: parts.join('\n'), pageCount: total, truncated: total > maxPages };
  }
  async function readPlainDocumentText(file) {
    var buf = await file.arrayBuffer();
    var text = new TextDecoder('utf-8').decode(buf);
    if (text.indexOf('\uFFFD') !== -1) {
      try { text = new TextDecoder('gbk').decode(buf); } catch (err) { /* 保留 UTF-8 结果 */ }
    }
    return text;
  }
  async function extractSpreadsheetText(file) {
    if (!window.XLSX || !window.XLSX.read) throw new Error('表格解析组件未加载，请刷新页面后重试。');
    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false });
    var parts = [];
    wb.SheetNames.forEach(function (name, idx) {
      var ws = wb.Sheets[name];
      if (!ws) return;
      var rows = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false });
      var lines = rows.map(function (row) {
        return row.map(function (cell) { return String(cell == null ? '' : cell).replace(/\r?\n/g, ' ').trim(); }).join('\t').replace(/\t+$/g, '');
      }).filter(function (line) { return line.replace(/\t/g, '').trim() !== ''; });
      if (!lines.length) return;
      parts.push('[工作表: ' + name + ']');
      Array.prototype.push.apply(parts, lines);
    });
    return parts.join('\n');
  }
  function docxHtmlToStructuredText(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    var lines = [];
    function cleanText(el) { return String((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim(); }
    function walk(node) {
      Array.prototype.forEach.call(node.children || [], function (el) {
        var tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'table') {
          Array.prototype.forEach.call(el.querySelectorAll('tr'), function (tr) {
            var vals = Array.prototype.filter.call(tr.children || [], function (c) { return c.tagName && /^(TD|TH)$/i.test(c.tagName); }).map(cleanText);
            var line = vals.join('\t');
            if (line.replace(/\t/g, '').trim()) lines.push(line);
          });
        } else if (/^(p|h1|h2|h3|h4|h5|h6|li)$/.test(tag)) {
          var t = cleanText(el);
          if (t) lines.push(t);
        } else if (tag && tag !== 'style' && tag !== 'script') {
          walk(el);
        }
      });
    }
    walk(doc.body || doc);
    return lines.join('\n');
  }
  async function extractDocxText(file) {
    if (!window.mammoth || !window.mammoth.convertToHtml) throw new Error('Word 文档解析组件未加载，请刷新页面后重试。');
    var buf = await file.arrayBuffer();
    var result = await window.mammoth.convertToHtml({ arrayBuffer: buf });
    return docxHtmlToStructuredText(result && result.value ? result.value : '');
  }
  function validateDocFile(file) {
    if (!file) return '未选择单据文件。';
    var kind = docFileKind(file);
    if (!kind) return '暂不支持该格式。请上传 JPG、PNG、WebP、PDF、TXT、CSV、Excel（.xlsx/.xls）或 Word（.docx）资料。';
    if (file.size > DOC_FILE_LIMIT_BYTES) return '单据文件不能超过 10MB，请压缩后重新上传。';
    if (!file.size) return '所选单据文件为空，请重新选择。';
    return '';
  }
  function startDocRecognition(file) {
    if (!state.docDraft) state.docDraft = makeDocDraft();
    var d = state.docDraft;
    if (d.submitting) return;
    var invalid = validateDocFile(file);
    if (invalid) { toast(invalid, 'warn'); return; }
    if (d.previewUrl) { try { URL.revokeObjectURL(d.previewUrl); } catch (err) { /* 忽略 */ } }
    d.runId = (d.runId || 0) + 1;
    var runId = d.runId;
    var kind = docFileKind(file);
    d.stage = 'processing'; d.kind = kind; d.file = file; d.fileName = file.name || ('单据.' + (kind === 'image' ? 'png' : kind));
    d.fileSize = file.size || 0; d.fileType = file.type || '';
    d.previewUrl = kind === 'image' ? URL.createObjectURL(file) : '';
    d.progress = 5; d.statusText = '正在读取单据…'; d.error = ''; d.rawText = '';
    d.result = null; d.items = []; d.warnings = []; d.supplier = ''; d.orderNo = ''; d.deliveryNo = '';
    d.deliveryDate = ''; d.submitting = false;
    renderModal();
    return (async function () {
      try {
        var text = '', meta = {};
        if (kind === 'image') {
          setDocProgress(8, '正在预处理图片…');
          var canvas = await readImageFileAsCanvas(file);
          if (!isCurrentDocRun(d, runId)) return;
          setDocProgress(20, '正在加载中文识别模型…');
          var worker = await getOcrWorker();
          if (!isCurrentDocRun(d, runId)) return;
          setDocProgress(45, '正在识别单据文字…');
          var rec = await worker.recognize(canvas);
          if (!isCurrentDocRun(d, runId)) return;
          text = (rec && rec.data && rec.data.text) || '';
          meta.ocr = true;
        } else if (kind === 'pdf') {
          setDocProgress(8, '正在读取 PDF 文本层…');
          var pdfRes = await extractPdfDocumentText(file, d, runId);
          if (pdfRes.aborted || !isCurrentDocRun(d, runId)) return;
          text = pdfRes.text || '';
          meta.pdf = pdfRes;
        } else if (kind === 'sheet') {
          setDocProgress(28, '正在读取 Excel 表格…');
          text = await extractSpreadsheetText(file);
          if (!isCurrentDocRun(d, runId)) return;
          meta.sheet = true;
        } else if (kind === 'docx') {
          setDocProgress(28, '正在读取 Word 文档与表格…');
          text = await extractDocxText(file);
          if (!isCurrentDocRun(d, runId)) return;
          meta.docx = true;
        } else {
          setDocProgress(30, '正在读取文本文件…');
          text = await readPlainDocumentText(file);
          if (!isCurrentDocRun(d, runId)) return;
          meta.text = true;
        }
        if (!text || !text.trim()) {
          d.stage = 'error';
          d.error = kind === 'pdf'
            ? '未能从这份 PDF 中读取到文字，可能是扫描页过于模糊或为纯图片加密文档。请换一份清晰单据，或改用手工录入。'
            : kind === 'sheet' || kind === 'docx'
              ? '未能从这份表格/文档中读取到内容。请确认文件未加密、不是纯图片，或改用标准表格（含材料名称、规格、数量列）后重新上传。'
              : '未从单据中读取到文字，请确认图片清晰、方向正确后重新上传，或改用手工录入。';
          d.progress = 0; d.statusText = '';
          renderModal();
          return;
        }
        setDocProgress(97, '正在匹配材料与专业…');
        var parsed = window.JYC_DOC.parse(text, { materials: currentMaterials(), companyName: db.settings.companyName, specialties: allSpecialties(), today: todayISO() });
        if (kind === 'image' && (!parsed.items || parsed.items.length === 0)) {
          var photoResult = await tryPaddlePhotoRecognition(file, d, runId);
          if (!isCurrentDocRun(d, runId)) return;
          if (photoResult && photoResult.parsed) {
            parsed = photoResult.parsed;
            parsed.warnings = ['已启用拍照表格增强识别；请核对识别出的名称、规格和数量，标红/提示的缺失字段需补填。'].concat(parsed.warnings || []);
          } else if (photoResult && photoResult.error) {
            parsed.warnings = (parsed.warnings || []).concat(['拍照表格增强识别未完成：' + photoResult.error + ' 可改用手工录入。']);
          }
        }
        if (!isCurrentDocRun(d, runId)) return;
        d.rawText = parsed.rawText || text;
        d.result = parsed;
        d.supplier = parsed.supplier || '';
        d.orderNo = parsed.orderNo || '';
        d.deliveryNo = parsed.deliveryNo || '';
        d.deliveryDate = parsed.deliveryDate || todayISO();
        d.items = parsed.items.map(function (it) {
          var specialty = it.specialty || (it.match === 'existing' && it.materialId ? specialtyOf(getMaterial(it.materialId)) : '通用辅材');
          if (window.JYC_DOC && window.JYC_DOC.canonicalSpecialty) specialty = window.JYC_DOC.canonicalSpecialty(specialty, allSpecialties());
          var match = it.match === 'existing' && it.materialId && getMaterial(it.materialId) ? 'existing' : (it.match === 'new-spec' ? 'new-spec' : 'new');
          return {
            id: it.id, name: it.name || '', spec: it.spec || '', unit: it.unit || '', qty: it.qty == null ? '' : it.qty,
            brand: it.brand || '',
            batch: it.batch || '', incomingCode: it.incomingCode || '', materialId: it.materialId || null,
            match: match, familyName: it.familyName || '', familyCount: it.familyCount || 0,
            matchMethod: it.matchMethod || '', matchScore: it.matchScore || 0,
            specialty: specialty, category: it.category || categoryOfSpecialty(specialty), specialtySource: it.specialtySource || '',
            originalSpecialty: specialty,
            price: it.price == null ? null : it.price, evidence: it.evidence || '', warning: it.warning || '', rawName: it.rawName || ''
          };
        });
        d.warnings = parsed.warnings.slice();
        if (meta.pdf && meta.pdf.truncated) d.warnings.unshift('这份 PDF 共 ' + meta.pdf.pageCount + ' 页，当前仅识别前 3 页；其余页请分批处理。');
        if ((kind === 'sheet' || kind === 'docx') && parsed.tableDetected === false) d.warnings.unshift('未识别到带「材料名称 + 数量」的表头行，已按文本方式尝试解析，请重点核对品牌、规格与专业。');
        d.progress = 100; d.statusText = '识别完成';
        d.stage = 'review';
        renderModal();
      } catch (err) {
        if (!isCurrentDocRun(d, runId)) return;
        d.stage = 'error';
        d.error = (err && err.message) ? err.message : '单据识别失败，请重试。';
        d.progress = 0; d.statusText = '';
        renderModal();
      }
    })();
  }
  function docMimeFromName(name) {
    var ext = String(name || '').toLowerCase().split('.').pop();
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (ext === 'xls') return 'application/vnd.ms-excel';
    if (ext === 'xlsm') return 'application/vnd.ms-excel.sheet.macroEnabled.12';
    if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (ext === 'csv') return 'text/csv';
    if (ext === 'tsv') return 'text/tab-separated-values';
    if (ext === 'md') return 'text/markdown';
    return 'text/plain';
  }
  async function expandDocFiles(fileList) {
    var expanded = [], skipped = [];
    for (var fi = 0; fi < fileList.length; fi++) {
      var file = fileList[fi];
      var fileName = String(file.name || '未命名单据');
      var isZip = /\.zip$/i.test(fileName) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
      if (!isZip) {
        var invalidSingle = validateDocFile(file);
        if (invalidSingle) skipped.push('「' + fileName + '」' + invalidSingle);
        else expanded.push(file);
        continue;
      }
      if (!window.PizZip) { skipped.push('「' + fileName + '」压缩包组件未加载，请刷新后重试。'); continue; }
      var zip;
      try { zip = new window.PizZip(new Uint8Array(await file.arrayBuffer())); }
      catch (err) { skipped.push('「' + fileName + '」压缩包无法读取：' + ((err && err.message) || '文件损坏或加密')); continue; }
      var paths = Object.keys(zip.files || {});
      var zipAdded = 0;
      for (var pi = 0; pi < paths.length; pi++) {
        var p = String(paths[pi] || '').replace(/\\/g, '/');
        var entry = zip.files[paths[pi]];
        if (!entry || entry.dir) continue;
        var base = p.split('/').pop();
        if (!base || p.indexOf('__MACOSX/') === 0 || base.charAt(0) === '.' || /^(thumbs\.db|desktop\.ini)$/i.test(base)) continue;
        if (!docFileKind({ name: base, type: '' })) { skipped.push('「' + fileName + ' → ' + base + '」格式不支持，已跳过'); continue; }
        var bytes;
        try { bytes = entry.asUint8Array(); } catch (err2) { skipped.push('「' + fileName + ' → ' + base + '」解压失败：' + ((err2 && err2.message) || '未知错误')); continue; }
        var f2 = new File([bytes], base, { type: docMimeFromName(base) });
        var invalidEntry = validateDocFile(f2);
        if (invalidEntry) { skipped.push('「' + fileName + ' → ' + base + '」' + invalidEntry); continue; }
        expanded.push(f2); zipAdded++;
      }
      if (!zipAdded && !skipped.length) skipped.push('「' + fileName + '」压缩包内没有可识别的图片/PDF/Word/Excel/文本单据。');
    }
    if (expanded.length > DOC_BATCH_MAX_FILES) {
      skipped.push('一次最多批量识别 ' + DOC_BATCH_MAX_FILES + ' 份，本批仅处理前 ' + DOC_BATCH_MAX_FILES + ' 份。');
      expanded = expanded.slice(0, DOC_BATCH_MAX_FILES);
    }
    return { files: expanded, skipped: skipped };
  }
  async function startDocBatchSelection(fileList) {
    var d = state.docDraft;
    if (!d || d.submitting) return;
    var token = { startedAt: Date.now() };
    d.batchToken = token;
    d.stage = 'processing'; d.progress = 2; d.statusText = '正在读取批量文件…';
    d.error = ''; d.items = []; d.warnings = []; d.batchTotal = 0; d.batchIndex = 0;
    renderModal();
    var expanded;
    try { expanded = await expandDocFiles(Array.prototype.slice.call(fileList || [])); }
    catch (err) { if (state.docDraft !== d || d.batchToken !== token) return; d.stage = 'error'; d.error = '批量文件读取失败：' + ((err && err.message) || '请稍后重试'); renderModal(); return; }
    if (state.docDraft !== d || d.batchToken !== token) return;
    if (!expanded.files.length) {
      d.stage = 'upload'; d.progress = 0; d.statusText = '';
      renderModal();
      toast(expanded.skipped[0] || '没有可识别的单据文件', 'warn');
      return;
    }
    if (expanded.skipped.length) toast('已忽略 ' + expanded.skipped.length + ' 项无法识别的内容，详见识别页提醒', 'warn');
    if (expanded.files.length === 1) {
      d.batchTotal = 0;
      await startDocRecognition(expanded.files[0]);
      if (state.docDraft === d && d.stage === 'review' && expanded.skipped.length) { d.warnings = (d.warnings || []).concat(expanded.skipped); renderModal(); }
      return;
    }
    await runDocBatch(d, expanded.files, expanded.skipped, token);
  }
  async function runDocBatch(d, files, extraWarnings, token) {
    var results = [];
    d.batchTotal = files.length;
    for (var i = 0; i < files.length; i++) {
      if (state.docDraft !== d || d.batchToken !== token) return;
      d.batchIndex = i;
      d.stage = 'processing';
      d.statusText = '批量识别第 ' + (i + 1) + ' / ' + files.length + ' 份';
      renderModal();
      await startDocRecognition(files[i]);
      if (state.docDraft !== d || d.batchToken !== token) return;
      results.push({
        fileName: d.fileName, fileSize: d.fileSize, fileType: d.fileType, kind: d.kind,
        rawText: d.rawText, result: d.result, items: (d.items || []).map(function (it) { return Object.assign({}, it); }),
        warnings: (d.warnings || []).slice(), supplier: d.supplier, orderNo: d.orderNo, deliveryNo: d.deliveryNo, deliveryDate: d.deliveryDate,
        stage: d.stage, error: d.error, file: files[i]
      });
      if (d.previewUrl) { try { URL.revokeObjectURL(d.previewUrl); } catch (err) { /* 忽略 */ } d.previewUrl = ''; }
    }
    if (state.docDraft !== d || d.batchToken !== token) return;
    var allItems = [], warnings = (extraWarnings || []).slice();
    results.forEach(function (r, ri) {
      if (r.stage === 'error') { warnings.push('「' + r.fileName + '」识别失败：' + r.error); return; }
      if (!r.items.length) warnings.push('「' + r.fileName + '」未识别到可入库的明细，请核对单据清晰度。');
      r.items.forEach(function (it) { var copy = Object.assign({}, it); copy.sourceIndex = ri; copy.sourceFileName = r.fileName; allItems.push(copy); });
      warnings = warnings.concat(r.warnings || []);
    });
    d.sources = results.map(function (r) { return { file: r.file, fileName: r.fileName, fileSize: r.fileSize, fileType: r.fileType, kind: r.kind, supplier: r.supplier, orderNo: r.orderNo, deliveryNo: r.deliveryNo, deliveryDate: r.deliveryDate }; });
    d.batchResults = results; d.items = allItems; d.warnings = warnings;
    d.file = null; d.fileName = '批量单据 · ' + files.length + ' 份'; d.fileSize = files.reduce(function (n, f) { return n + (f.size || 0); }, 0);
    d.kind = 'batch'; d.previewUrl = ''; d.rawText = '';
    d.supplier = (d.sources[0] && d.sources[0].supplier) || ''; d.orderNo = (d.sources[0] && d.sources[0].orderNo) || ''; d.deliveryNo = (d.sources[0] && d.sources[0].deliveryNo) || ''; d.deliveryDate = (d.sources[0] && d.sources[0].deliveryDate) || todayISO();
    d.progress = 100; d.statusText = '批量识别完成';
    if (allItems.length) { d.stage = 'review'; d.error = ''; }
    else { d.stage = 'error'; d.error = '没有从所选文件中识别到可入库的材料明细。' + warnings.slice(0, 3).join(' '); }
    renderModal();
  }
  function docSourcesFromDraft(d) {
    if (d && Array.isArray(d.sources) && d.sources.length) return d.sources;
    return d ? [{ file: d.file, fileName: d.fileName, fileSize: d.fileSize, fileType: d.fileType, kind: d.kind, supplier: d.supplier, orderNo: d.orderNo, deliveryNo: d.deliveryNo, deliveryDate: d.deliveryDate }] : [];
  }

  async function useDocSample(sample, label) {
    var d = state.docDraft;
    if (!d || d.submitting) return;
    if (d.stage === 'processing') return;
    try {
      var res = await fetch('./assets/samples/' + encodeURIComponent(sample));
      if (!res.ok) throw new Error('示例单据读取失败');
      var blob = await res.blob();
      var file = new File([blob], label || ('示例-' + sample), { type: blob.type || 'image/png' });
      startDocRecognition(file);
    } catch (err) {
      toast('示例单据加载失败：' + ((err && err.message) || '请稍后重试'), 'error');
    }
  }
  function docSpecialtyOptions(selected) {
    var list = allSpecialties();
    if (state.docDraft && state.docDraft.items) {
      state.docDraft.items.forEach(function (it) {
        if (it.specialty && list.indexOf(it.specialty) === -1) list.push(it.specialty);
        if (it.originalSpecialty && list.indexOf(it.originalSpecialty) === -1) list.push(it.originalSpecialty);
      });
    }
    if (selected && list.indexOf(selected) === -1) list.push(selected);
    return list.map(function (sp) {
      return '<option value="' + esc(sp) + '"' + (sp === selected ? ' selected' : '') + '>' + esc(sp) + (allSpecialties().indexOf(sp) === -1 ? '（将自动创建）' : '') + '</option>';
    }).join('');
  }
  function renderDocUploadStage(d) {
    var samples = DOC_SAMPLE_DEFS.map(function (s) {
      var isImage = /\.(png|jpe?g|webp)$/i.test(s.file);
      var thumb = isImage
        ? '<img src="./assets/samples/' + esc(s.file) + '" alt="" loading="lazy">'
        : '<span class="doc-sample-fileicon ' + (/\.xlsx?$/i.test(s.file) ? 'sheet' : 'docx') + '">' + icon('fileText', 24) + '</span>';
      return '<button type="button" class="doc-sample-btn" data-action="doc-use-sample" data-sample="' + esc(s.file) + '" data-label="' + esc(s.label) + '">' +
        '<span class="doc-sample-thumb">' + thumb + '</span>' +
        '<span class="doc-sample-copy"><strong>' + esc(s.name) + '</strong><span>' + esc(s.sub) + '</span></span>' +
        '<span class="doc-sample-go">' + icon('arrowRight', 15) + '</span></button>';
    }).join('');
    return '<div class="doc-upload-zone">' +
      '<span class="doc-upload-icon">' + icon('upload', 30) + '</span>' +
      '<h3>批量上传收货单 / 表格 / 文档</h3>' +
      '<p>系统会自动识别<strong>品牌、材料名称、规格、数量、单位、专业和供应商</strong>；已有专业、材料名称、规格自动归属，没有的自动建议新建。拍照的纸质表格在普通识别找不到明细时，会自动启用表格增强识别。</p>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="doc-upload">' + icon('upload', 17) + '选择单据文件（可多选 / ZIP 压缩包）</button>' +
      '<input id="docFileInput" type="file" accept="' + DOC_FILE_ACCEPT + '" multiple hidden>' +
      '<div class="doc-upload-meta"><span>' + icon('fileText', 13) + 'JPG / PNG / WebP / PDF / TXT / CSV / Excel / Word / ZIP</span><span>单文件不超过 10MB · 一次最多 ' + DOC_BATCH_MAX_FILES + ' 份</span></div>' +
      '<div class="doc-privacy">' + icon('shield', 14) + '文字识别在本机完成，单据不会上传到网络</div>' +
    '</div>' +
    '<div class="doc-flow-strip"><span><b>01</b>上传单据</span>' + icon('chevronRight', 13) + '<span><b>02</b>识别材料 · 专业 · 数量</span>' + icon('chevronRight', 13) + '<span><b>03</b>确认并一键入库</span></div>' +
    '<div class="doc-sample-head"><strong>没有现成资料？用示例体验自动识别</strong><span>图片/PDF 走 OCR，表格/Word 直接读表</span></div>' +
    '<div class="doc-sample-grid">' + samples + '</div>';
  }
  function renderDocProcessingStage(d) {
    var thumb = d.kind === 'image' && d.previewUrl
      ? '<img src="' + esc(d.previewUrl) + '" alt="">'
      : icon(d.kind === 'pdf' ? 'fileText' : 'fileText', 22);
    return '<div class="doc-processing">' +
      '<div class="doc-processing-file"><span class="doc-processing-fileicon">' + thumb + '</span><div><strong>' + esc(d.fileName) + '</strong><span>' + fmtFileSize(d.fileSize) + ' · ' + docKindLabel(d.kind) + '</span></div><span class="doc-working-chip"><span class="doc-spinner"></span>识别中</span></div>' +
      '<div class="doc-processing-visual">' + icon('fileText', 36) + '<div class="doc-scanline"></div></div>' +
      '<div class="doc-progress-head"><strong id="docProgressText">' + esc(d.statusText || '正在识别…') + '</strong><span id="docProgressPercent">' + Math.round(d.progress || 0) + '%</span></div>' +
      '<div class="doc-progress-track" role="progressbar" aria-label="单据识别进度"><span id="docProgressFill" style="width:' + Math.max(0, Math.min(100, d.progress || 0)) + '%"></span></div>' +
      '<div class="doc-progress-note">' + icon('shield', 14) + '<span>本地离线识别：图片、PDF、表格和文档都在本机处理。图片/扫描 PDF 首次识别需要加载约 20MB 中文模型，之后会自动复用。</span></div>' +
    '</div>';
  }
  function renderDocErrorStage(d) {
    return '<div class="doc-error-state">' +
      '<span class="doc-error-icon">' + icon('alert', 30) + '</span>' +
      '<h3>单据识别未完成</h3>' +
      '<p>' + esc(d.error || '识别失败，请重试。') + '</p>' +
      '<div class="doc-error-actions"><button type="button" class="btn btn-primary" data-action="doc-reset">' + icon('refresh', 16) + '重新选择单据</button></div>' +
    '</div>';
  }
  function renderDocReviewItem(it, idx) {
    var isExisting = it.match === 'existing' && it.materialId && getMaterial(it.materialId);
    var isNewSpec = it.match === 'new-spec' && !!it.familyName;
    var m = isExisting ? getMaterial(it.materialId) : null;
    var sp = (m ? (it.specialty || specialtyOf(m)) : it.specialty) || '通用辅材';
    var isNewSpecialty = allSpecialties().indexOf(sp) === -1;
    var cm = m ? categoryMeta(m) : categoryMeta({ category: it.category || categoryOfSpecialty(sp) });
    var disabled = state.docDraft && state.docDraft.submitting ? ' disabled' : '';
    var matchLabel = isExisting ? '已匹配已有材料' : isNewSpec ? '已有材料名称 · 新规格' : '未建档 · 将自动新建材料';
    var head = '<div class="doc-item-head">' +
      '<span class="doc-item-no">' + pad(idx + 1, 2) + '</span>' +
      '<span class="doc-match-tag ' + (isExisting ? 'existing' : (isNewSpec ? 'new-spec' : 'new')) + '">' + icon(isExisting ? 'checkCircle' : 'plus', 12) + matchLabel + '</span>' +
      specialtyBadge(sp) + (it.sourceFileName ? '<span class="doc-source-chip">' + esc(it.sourceFileName) + '</span>' : '') +
      '<button type="button" class="doc-item-remove" data-action="doc-remove-item" data-doc-row="' + idx + '" aria-label="移除第 ' + (idx + 1) + ' 项"' + disabled + '>' + icon('x', 15) + '</button>' +
    '</div>';
    if (isExisting) {
      var fuzzy = it.matchMethod && it.matchMethod.indexOf('fuzzy') !== -1 ? '<span class="doc-fuzzy-note">名称/规格相似度 ' + Math.round((it.matchScore || 0) * 100) + '% · 请核对材料</span>' : '';
      var unitHint = it.unit && it.unit !== m.unit ? '<span class="doc-fuzzy-note">识别单位「' + esc(it.unit) + '」与库存单位不同，请核对数量</span>' : '';
      var brandHint = it.brand && m.brand && docKey(it.brand) !== docKey(m.brand) ? '<span class="doc-fuzzy-note">单据品牌「' + esc(it.brand) + '」与材料档案品牌「' + esc(m.brand) + '」不同，将按本单品牌登记。</span>' : '';
      return '<div class="doc-item-card existing">' + head +
        '<div class="doc-item-existing"><span class="doc-item-mat-icon tone-' + cm.tone + '">' + icon(cm.icon, 20) + '</span>' +
          '<div class="doc-item-mat-copy"><strong>' + esc(m.name) + '</strong><span>' + esc(m.spec) + '</span><small>' + esc(m.code) + ' · 当前库存 ' + fmtQty(m.stock) + ' ' + esc(m.unit) + (m.brand ? ' · 品牌 ' + esc(m.brand) : '') + '</small>' + fuzzy + unitHint + brandHint + '</div>' +
        '</div>' +
        '<div class="doc-item-fields three">' +
          '<label class="doc-inline-field"><span>实收数量（' + esc(m.unit) + '）</span><input type="text" inputmode="decimal" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="qty" value="' + esc(it.qty) + '" placeholder="请输入数量"' + disabled + '></label>' +
          '<label class="doc-inline-field"><span>品牌（可校对）</span><input type="text" maxlength="30" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="brand" value="' + esc(it.brand || m.brand || '') + '" placeholder="如：云岭 / 施耐德"' + disabled + '></label>' +
          '<label class="doc-inline-field"><span>专业归属（按本单可调整）</span><select data-doc-row="' + idx + '" data-doc-field="specialty"' + disabled + '>' + docSpecialtyOptions(sp) + '</select></label>' +
        '</div>' +
        (it.warning ? '<div class="doc-item-warning">' + icon('alert', 13) + esc(it.warning) + '</div>' : '') +
        '<div class="doc-item-evidence"><span>识别原文</span>' + esc(it.evidence || '—') + '</div>' +
      '</div>';
    }
    var category = it.category || categoryOfSpecialty(sp);
    var parentNote = isNewSpec
      ? '<span class="doc-auto-category">' + icon('tag', 13) + '归属已有材料名称「' + esc(it.familyName) + '」 · 新建规格</span>'
      : '<span class="doc-auto-category">' + icon('plus', 13) + '确认后自动新建到 <strong>' + esc(category) + '</strong> · 编码自动生成</span>';
    var specialtyNote = isNewSpecialty ? '<span class="doc-new-specialty-note">' + icon('plus', 12) + '新专业 · 确认后自动创建「' + esc(sp) + '」</span>' : '';
    return '<div class="doc-item-card new">' + head +
      '<div class="doc-new-fields">' +
        '<label class="doc-inline-field doc-field-wide"><span>材料名称（自动识别，可校对）</span><input type="text" maxlength="40" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="name" value="' + esc(it.name) + '"' + disabled + '></label>' +
        '<label class="doc-inline-field doc-field-wide"><span>规格型号（自动识别，可校对）</span><input type="text" maxlength="80" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="spec" value="' + esc(it.spec) + '"' + disabled + '></label>' +
        '<label class="doc-inline-field"><span>品牌（自动识别，可校对）</span><input type="text" maxlength="30" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="brand" value="' + esc(it.brand) + '" placeholder="如：云岭 / 海康威视"' + disabled + '></label>' +
        '<label class="doc-inline-field"><span>实收数量</span><input type="text" inputmode="decimal" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="qty" value="' + esc(it.qty) + '" placeholder="请输入数量"' + disabled + '></label>' +
        '<label class="doc-inline-field"><span>单位</span><input type="text" maxlength="6" autocomplete="off" data-doc-row="' + idx + '" data-doc-field="unit" value="' + esc(it.unit) + '"' + disabled + '></label>' +
        '<label class="doc-inline-field"><span>专业归属（自动判定，可调整）</span><select data-doc-row="' + idx + '" data-doc-field="specialty"' + disabled + '>' + docSpecialtyOptions(sp) + '</select></label>' +
      '</div>' +
      (it.warning ? '<div class="doc-item-warning">' + icon('alert', 13) + esc(it.warning) + '</div>' : '') +
      '<div class="doc-new-foot">' + parentNote + specialtyNote + (it.incomingCode ? '<span>单据编码：' + esc(it.incomingCode) + '</span>' : '') + (it.batch ? '<span>批次：' + esc(it.batch) + '</span>' : '') + '</div>' +
      '<div class="doc-item-evidence"><span>识别原文</span>' + esc(it.evidence || '—') + '</div>' +
    '</div>';
  }
  function renderDocReviewStage(d) {
    var existingCount = d.items.filter(function (it) { return it.match === 'existing'; }).length;
    var newCount = d.items.length - existingCount;
    var newSpecCount = d.items.filter(function (it) { return it.match === 'new-spec'; }).length;
    var disabled = d.submitting ? ' disabled' : '';
    var warnHtml = d.warnings && d.warnings.length
      ? '<div class="doc-warning-box">' + icon('info', 15) + '<div><strong>请留意</strong>' + d.warnings.map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + '</div></div>'
      : '';
    var itemsHtml = d.items.length
      ? '<div class="doc-review-list">' + d.items.map(renderDocReviewItem).join('') + '</div>'
      : '<div class="doc-empty-result">' + icon('search', 26) + '<h3>没有识别到可入库的材料明细</h3><p>单据文字已经读取，但没有找到「材料名称 + 数量 + 单位」的完整行。请换一份更清晰的单据，或改用手工录入。</p><div class="doc-empty-actions"><button type="button" class="btn btn-secondary" data-action="doc-reset">重新上传</button><button type="button" class="btn btn-primary" data-action="open-receipt-form-manual">切换到手工录入</button></div></div>';
    var metaDisabled = d.submitting ? ' disabled' : '';
    var meta;
    if (d.sources && d.sources.length > 1) {
      meta = d.sources.map(function (src, si) {
        var sd = d.submitting ? ' disabled' : '';
        return '<div class="doc-meta-card">' +
          '<div class="doc-meta-head"><span>' + icon('fileText', 15) + '第 ' + (si + 1) + ' 份 · ' + esc(src.fileName) + '</span><span class="doc-source-chip">' + icon('bolt', 13) + docKindLabel(src.kind) + ' · ' + fmtFileSize(src.fileSize) + '</span></div>' +
          '<div class="doc-meta-grid">' +
            '<label class="doc-inline-field"><span>供货单位</span><input type="text" maxlength="40" autocomplete="off" data-doc-source-index="' + si + '" data-doc-source-key="supplier" value="' + esc(src.supplier) + '" placeholder="未识别到，可补充"' + sd + '></label>' +
            '<label class="doc-inline-field"><span>订单编号 <b>*</b></span><input type="text" maxlength="40" autocomplete="off" data-doc-source-index="' + si + '" data-doc-source-key="orderNo" value="' + esc(src.orderNo || '') + '" placeholder="入库登记必填，可补充"' + sd + '></label>' +
            '<label class="doc-inline-field"><span>发货单号</span><input type="text" maxlength="30" autocomplete="off" data-doc-source-index="' + si + '" data-doc-source-key="deliveryNo" value="' + esc(src.deliveryNo) + '" placeholder="未识别到，可补充"' + sd + '></label>' +
            '<label class="doc-inline-field"><span>到货日期</span><input type="date" data-doc-source-index="' + si + '" data-doc-source-key="deliveryDate" value="' + esc(src.deliveryDate) + '"' + sd + '></label>' +
          '</div>' +
        '</div>';
      }).join('');
    } else {
      meta = '<div class="doc-meta-card">' +
        '<div class="doc-meta-head"><span>' + icon('fileText', 15) + '单据信息</span><span class="doc-source-chip">' + icon('bolt', 13) + '自动识别 · 可在入库单中查看原单据</span></div>' +
        '<div class="doc-meta-grid">' +
          '<label class="doc-inline-field"><span>供货单位</span><input type="text" maxlength="40" autocomplete="off" data-doc-meta="supplier" value="' + esc(d.supplier) + '" placeholder="未识别到，可补充"' + metaDisabled + '></label>' +
          '<label class="doc-inline-field"><span>订单编号 <b>*</b></span><input type="text" maxlength="40" autocomplete="off" data-doc-meta="orderNo" value="' + esc(d.orderNo || '') + '" placeholder="入库登记必填，可补充"' + metaDisabled + '></label>' +
          '<label class="doc-inline-field"><span>发货单号</span><input type="text" maxlength="30" autocomplete="off" data-doc-meta="deliveryNo" value="' + esc(d.deliveryNo) + '" placeholder="未识别到，可补充"' + metaDisabled + '></label>' +
          '<label class="doc-inline-field"><span>到货日期</span><input type="date" data-doc-meta="deliveryDate" value="' + esc(d.deliveryDate) + '"' + metaDisabled + '></label>' +
        '</div>' +
      '</div>';
    }
    var summary = '<div class="doc-review-summary">' +
      '<div class="doc-review-file"><span class="doc-review-fileicon">' + (d.kind === 'image' && d.previewUrl ? '<img src="' + esc(d.previewUrl) + '" alt="">' : icon(d.kind === 'pdf' ? 'fileText' : 'fileText', 16)) + '</span><span class="doc-review-filecopy"><strong>' + esc(d.fileName) + '</strong><span>' + fmtFileSize(d.fileSize) + ' · ' + docKindLabel(d.kind) + '</span></span></div>' +
      '<div class="doc-review-counts"><strong>' + d.items.length + ' 项材料</strong><span class="doc-count existing">' + existingCount + ' 项匹配已有材料</span><span class="doc-count new">' + newCount + ' 项将自动新建</span>' + (newSpecCount ? '<span class="doc-count new-spec">' + newSpecCount + ' 项已有名称新规格</span>' : '') + '</div>' +
    '</div>';
    return '<div class="form-error" id="docReviewError" hidden></div>' + summary + warnHtml + meta +
      '<div class="doc-review-title"><strong>识别明细</strong><span>品牌、数量、专业与新建材料名称可直接校对；其余信息已自动填好</span></div>' + itemsHtml +
      '<div class="doc-review-tip">' + icon('shield', 14) + '<span>确认后：已有规格归并入库；已有名称缺规格时在其下新建规格；缺失专业自动创建。每项自动增加库存并生成入库单与流水，原资料归档到每张入库单。</span></div>';
  }
  function docReviewFooterHtml(d) {
    var disabled = d.submitting ? ' disabled' : '';
    return '<button type="button" class="btn btn-secondary" data-action="doc-reset"' + disabled + '>' + icon('refresh', 15) + '重新上传</button>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="doc-confirm"' + (d.submitting || !d.items.length ? ' disabled' : '') + '>' + (d.submitting ? '正在入库…' : icon('checkCircle', 17) + '确认并自动入库（' + d.items.length + ' 项）') + '</button>';
  }
  function renderDocInboundModal() {
    var d = state.docDraft || (state.docDraft = makeDocDraft());
    var sub = d.stage === 'review'
      ? '已完成自动识别，确认后一键入库。'
      : d.stage === 'processing'
        ? '正在本机识别单据，请稍候…'
        : '上传收货单、表格或文档，自动识别品牌、名称、规格、数量与专业。';
    var body, footer = '';
    if (d.stage === 'processing') {
      body = '<div class="modal-body doc-modal-body">' + renderDocProcessingStage(d) + '</div>';
      footer = '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button></div>';
    } else if (d.stage === 'error') {
      body = '<div class="modal-body doc-modal-body">' + renderDocErrorStage(d) + '</div>';
      footer = '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div>';
    } else if (d.stage === 'review') {
      body = '<div class="modal-body doc-modal-body">' + renderDocReviewStage(d) + '</div>';
      footer = '<div class="modal-foot">' + docReviewFooterHtml(d) + '</div>';
    } else {
      body = '<div class="modal-body doc-modal-body">' + renderDocUploadStage(d) + '</div>';
      footer = '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="button" class="btn btn-ghost" data-action="open-receipt-form-manual">' + icon('edit', 15) + '改为手工录入</button></div>';
    }
    return modalBackdrop(
      modalHead('收货单识别入库', sub) + body + footer,
      'doc-modal'
    );
  }
  function docShowError(message) {
    var el = $('#docReviewError');
    if (el) { el.textContent = message; el.hidden = false; try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) { /* 忽略 */ } }
    toast(message, 'error');
  }
  async function confirmDocInbound() {
    var d = state.docDraft;
    if (!d || d.stage !== 'review' || d.submitting) return;
    if (getCurrentUser().role !== 'warehouse') { docShowError('仅仓管员可办理入库，请先切换岗位。'); return; }
    if (!d.items.length) { docShowError('没有可入库的材料明细，请重新上传单据。'); return; }
    var normalized = [];
    for (var i = 0; i < d.items.length; i++) {
      var it = d.items[i];
      var qty = parseNum(it.qty);
      if (!isFinite(qty) || qty <= 0) { docShowError('第 ' + (i + 1) + ' 项「' + (it.name || '未命名材料') + '」的实收数量必须大于 0。'); return; }
      if (Math.abs(qty - round2(qty)) > 1e-9) { docShowError('第 ' + (i + 1) + ' 项实收数量最多保留两位小数。'); return; }
      var specialty = String(it.specialty || '').trim();
      if (!specialty) { docShowError('第 ' + (i + 1) + ' 项的专业归属不能为空，请选择专业。'); return; }
      if (window.JYC_DOC && window.JYC_DOC.canonicalSpecialty) specialty = window.JYC_DOC.canonicalSpecialty(specialty, allSpecialties());
      var brand = String(it.brand || '').trim();
      if (it.match === 'existing') {
        var material = it.materialId ? getMaterial(it.materialId) : null;
        if (!material) { docShowError('第 ' + (i + 1) + ' 项匹配的已有材料不存在，请重新识别或手工录入。'); return; }
        normalized.push({ source: it, sourceIndex: it.sourceIndex || 0, qty: round2(qty), existing: material, specialty: specialty, brand: brand || material.brand || '', category: material.category });
      } else {
        var name = String(it.name || '').trim();
        var spec = String(it.spec || '').trim();
        var unit = String(it.unit || '').trim();
        if (!name) { docShowError('第 ' + (i + 1) + ' 项的新材料名称不能为空。'); return; }
        if (!unit) { docShowError('第 ' + (i + 1) + ' 项的新材料单位不能为空。'); return; }
        var cat = it.category && db.categories.indexOf(it.category) !== -1 ? it.category : categoryOfSpecialty(specialty);
        normalized.push({ source: it, sourceIndex: it.sourceIndex || 0, qty: round2(qty), name: name, spec: spec || '规格待补充', unit: unit, specialty: specialty, brand: brand, category: cat });
      }
    }
    var sources = docSourcesFromDraft(d);
    var usedIndexes = [];
    normalized.forEach(function (n) { if (usedIndexes.indexOf(n.sourceIndex) === -1) usedIndexes.push(n.sourceIndex); });
    if (!sources.length || usedIndexes.some(function (si) { return !sources[si] || !sources[si].file; })) { docShowError('原始单据文件已丢失，请重新上传。'); return; }
    if (usedIndexes.some(function (si) { return !String((sources[si] || {}).orderNo || '').trim(); })) { docShowError('入库登记需要订单编号，请在每份单据的“订单编号”中填写后再确认入库。'); return; }
    d.submitting = true;
    renderModal();
    var backup = JSON.parse(JSON.stringify(db));
    try {
      var now = new Date(), nowIso = now.toISOString(), user = getCurrentUser();
      var attachmentsByIndex = {};
      for (var ai = 0; ai < usedIndexes.length; ai++) {
        var sidx = usedIndexes[ai];
        var src = sources[sidx];
        var fileId = uid('att');
        var attachment = { id: fileId, name: src.fileName || '收货单', type: src.fileType || (src.file && src.file.type) || docMimeFallback(src.kind), size: src.fileSize || (src.file && src.file.size) || 0, uploadedAt: nowIso, source: 'ocr' };
        await putAttachmentRecord({ id: fileId, name: attachment.name, type: attachment.type, size: attachment.size, blob: src.file, uploadedAt: nowIso });
        attachmentsByIndex[sidx] = attachment;
      }
      var createdReceipts = [], newMaterialCount = 0, newSpecialtyCount = 0;
      for (var j = 0; j < normalized.length; j++) {
        var n = normalized[j];
        var hadSpecialty = allSpecialties().indexOf(n.specialty) !== -1;
        n.specialty = ensureSpecialty(n.specialty);
        if (!hadSpecialty) newSpecialtyCount++;
        var si = n.sourceIndex || 0;
        var sourceInfo = sources[si] || sources[0];
        var attachmentForItem = attachmentsByIndex[si] || attachmentsByIndex[0];
        if (!sourceInfo || !attachmentForItem) throw new Error('原始单据与识别明细对应关系丢失，请重新上传。');
        var supplier = String(sourceInfo.supplier || '').trim() || '未填写';
        var deliveryNo = String(sourceInfo.deliveryNo || '').trim();
        var orderNo = String(sourceInfo.orderNo || '').trim();
      var deliveryDate = sourceInfo.deliveryDate || todayISO();
        var sourceFileName = sourceInfo.fileName || '收货单';
        var m = n.existing || null;
        if (!m) {
          var dup = currentMaterials().filter(function (x) { return docKey(x.name) === docKey(n.name) && docKey(x.spec || '') === docKey(n.spec) && x.unit === n.unit; })[0];
          if (dup) m = dup;
          else {
            var cat = n.category && db.categories.indexOf(n.category) !== -1 ? n.category : categoryOfSpecialty(n.specialty);
            m = {
              id: uid('mat'), code: nextMaterialCode(cat), name: n.name, spec: n.spec, category: cat, unit: n.unit,
              brand: n.brand || '', specialty: n.specialty, stock: 0, safetyStock: 0, location: '待分配',
              price: n.source.price != null && isFinite(Number(n.source.price)) ? round2(Number(n.source.price)) : 0,
              supplier: supplier, updatedAt: nowIso, createdBy: 'ocr'
            };
            m.projectId = db.currentProjectId; db.materials.push(m);
            newMaterialCount++;
          }
        }
        if (!m.brand && n.brand) m.brand = n.brand;
        var before = Number(m.stock) || 0;
        var after = round2(before + n.qty);
        m.stock = after; m.updatedAt = nowIso;
        var receiptId = uid('rcpt');
        var receiptNo = nextReceiptNo(now);
        var batch = String(n.source.batch || '').trim() || '—';
        var note = '文档识别入库 · ' + sourceFileName;
        var receipt = {
          projectId: db.currentProjectId,
          id: receiptId, receiptNo: receiptNo, materialId: m.id, code: m.code, name: m.name, spec: m.spec, unit: m.unit,
          brand: n.brand || m.brand || '', specialty: n.specialty, qty: n.qty, before: before, after: after,
          supplier: supplier, orderNo: orderNo, deliveryNo: deliveryNo, deliveryDate: deliveryDate, batch: batch, note: note,
          createdAt: nowIso, operatorId: user.id, operatorName: user.name, warehouseName: db.settings.warehouseName || '中心库',
          attachments: [attachmentForItem], status: 'completed', source: 'ocr', sourceDocName: sourceFileName,
          incomingCode: n.source.incomingCode || '', matchMethod: n.source.matchMethod || ''
        };
        var mv = addMovement({ type: 'in', materialId: m.id, qty: n.qty, before: before, after: after, at: nowIso, byId: user.id, byName: user.name, partner: supplier, batch: batch, note: note, receiptId: receiptId, receiptNo: receiptNo, specialty: n.specialty, brand: n.brand || m.brand || '' });
        receipt.movementId = mv ? mv.id : null;
        if (!Array.isArray(db.receipts)) db.receipts = [];
        db.receipts.unshift(receipt);
        createdReceipts.push(receipt);
      }
      if (!saveDb()) throw new Error('本机数据保存失败，请检查浏览器存储空间。');
      state.inboundSpecialty = '全部';
      var totalItems = createdReceipts.length;
      disposeDocDraft();
      state.modal = null;
      document.body.classList.remove('modal-open');
      var root = $('#modalRoot'); if (root) root.innerHTML = '';
      renderAll();
      toast('智能入库完成：已入库 ' + totalItems + ' 项' + (newMaterialCount ? '，自动新建 ' + newMaterialCount + ' 种材料' : '') + (newSpecialtyCount ? '、' + newSpecialtyCount + ' 个专业' : ''), 'success');
    } catch (err) {
      db = backup;
      if (state.docDraft === d) {
        d.submitting = false;
        renderModal();
        docShowError('入库失败：' + ((err && err.message) || '请稍后重试'));
      }
    }
  }

  function makeNewDraft(projectId) {
    var applicant = getUserByRole('applicant') || getCurrentUser();
    return {
      projectId: projectId || db.currentProjectId,
      usePart: '',
      purpose: '',
      team: applicant.team || '',
      urgency: 'normal',
      needDate: dateOnly(addDays(new Date(), 1)),
      remark: '',
      items: []
    };
  }
  function draftTotal(draft) {
    if (!draft) return 0;
    return draft.items.reduce(function (sum, row) {
      var m = getMaterial(row.materialId);
      return sum + (m ? Number(m.price) || 0 : 0) * (Number(row.qty) || 0);
    }, 0);
  }
  function draftDirty(draft) {
    if (!draft) return false;
    return !!(draft.usePart || draft.purpose || draft.remark || draft.urgency === 'urgent' || draft.items.length);
  }
  function cartItemRow(row, index) {
    var m = getMaterial(row.materialId);
    if (!m) return '';
    var qty = Number(row.qty) || 0;
    var over = qty > m.stock;
    return '<div class="cart-item">' +
      '<span class="cart-index">' + pad(index + 1, 2) + '</span>' +
      '<div class="cart-main">' +
        '<h3 class="cart-name">' + esc(m.name) + '</h3>' +
        '<div class="cart-spec">' + esc(m.spec) + '</div>' +
        '<div class="cart-meta"><span>' + esc(m.code) + '</span><span>库存 ' + fmtQty(m.stock) + ' ' + esc(m.unit) + '</span><span>' + esc(m.location) + '</span>' + (over ? '<span style="color:var(--red);font-weight:650">已超过当前库存</span>' : '') + '</div>' +
      '</div>' +
      '<div class="cart-buy">' +
        '<div class="cart-line-total">' + fmtMoney(qty * (Number(m.price) || 0)) + '</div>' +
        '<div class="cart-controls">' +
          '<div class="stepper">' +
            '<button type="button" data-action="cart-dec" data-id="' + esc(m.id) + '" aria-label="减少 ' + esc(m.name) + ' 数量">' + icon('minus', 15) + '</button>' +
            '<input type="text" inputmode="decimal" autocomplete="off" value="' + esc(fmtQty(qty)) + '" data-cart-qty="' + esc(m.id) + '" aria-label="' + esc(m.name) + ' 领用数量，单位 ' + esc(m.unit) + '">' +
            '<button type="button" data-action="cart-inc" data-id="' + esc(m.id) + '" aria-label="增加 ' + esc(m.name) + ' 数量">' + icon('plus', 15) + '</button>' +
          '</div>' +
          '<button type="button" class="cart-remove" data-action="cart-remove" data-id="' + esc(m.id) + '" aria-label="移除 ' + esc(m.name) + '">' + icon('trash', 16) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }
  function renderNewSummary(draft) {
    var applicant = getUserByRole('applicant') || getCurrentUser();
    var project = getProject(draft.projectId);
    var total = draftTotal(draft);
    var empty = draft.items.length === 0;
    return '<div class="card summary-card">' +
      '<h3 class="summary-title">' + icon('fileText', 17) + '申请摘要</h3>' +
      '<div class="summary-row"><span>申请人</span><strong>' + esc(applicant.name) + ' · ' + esc(applicant.title) + '</strong></div>' +
      '<div class="summary-row"><span>领用项目</span><strong>' + esc(project.shortName) + '</strong></div>' +
      '<div class="summary-row"><span>材料项数</span><strong>' + draft.items.length + ' 项</strong></div>' +
      '<div class="summary-row"><span>紧急程度</span><strong>' + (draft.urgency === 'urgent' ? '加急' : '普通') + '</strong></div>' +
      '<div class="summary-total"><span>预估金额</span><strong>' + fmtMoney(total) + '</strong></div>' +
      '<p class="summary-note">提交后进入审批流程，不预留库存；实际发放数量以仓库办理出库时为准。</p>' +
      '<div class="summary-actions">' +
        '<button type="submit" class="btn btn-primary btn-lg btn-block"' + (empty ? ' disabled' : '') + '>' + icon('checkCircle', 17) + '提交审批</button>' +
        '<button type="button" class="btn btn-ghost btn-sm btn-block" data-action="clear-draft">清空重填</button>' +
      '</div>' +
    '</div>';
  }
  function renderMobileSubmit(draft) {
    var project = getProject(draft.projectId);
    var empty = draft.items.length === 0;
    return '<div class="mobile-submit">' +
      '<div class="mobile-submit-info"><span>' + (empty ? '请先添加领用材料' : '已选 ' + draft.items.length + ' 项 · ' + esc(project.shortName)) + '</span><strong>' + fmtMoney(draftTotal(draft)) + '</strong></div>' +
      '<button type="submit" form="newRequestForm" class="btn"' + (empty ? ' disabled' : '') + '>提交审批' + icon('arrowRight', 16) + '</button>' +
    '</div>';
  }
  function renderNewRequest() {
    if (!state.newDraft) state.newDraft = makeNewDraft(db.currentProjectId);
    var draft = state.newDraft;
    var project = getProject(draft.projectId);
    var dateMin = dateOnly(new Date());
    var projectOptions = db.projects.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === draft.projectId ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
    var itemsHtml;
    if (!draft.items.length) {
      itemsHtml = '<div class="cart-empty">' +
        '<span class="cart-empty-icon">' + icon('boxes', 23) + '</span>' +
        '<strong>还没有添加领用材料</strong>' +
        '<p>从库存台账中选择本次需要领用的材料，再填写每项材料的领用数量。</p>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-picker">' + icon('plus', 15) + '选择材料</button>' +
      '</div>';
    } else {
      itemsHtml = '<div class="cart-list">' + draft.items.map(cartItemRow).join('') + '</div>';
    }

    return pageHead('新建领料申请', '填写领用信息并选择材料，提交后由项目技术负责人审批。', '<button type="button" class="btn btn-secondary btn-sm" data-action="cancel-new">取消</button>') +
      roleBanner('applicant') +
      '<form id="newRequestForm" novalidate>' +
        '<div class="new-layout">' +
          '<div class="new-main">' +
            '<section class="card form-card">' +
              '<div class="form-section-head"><div><h2 class="form-section-title"><span class="step-no">01</span>领用信息</h2><p class="form-section-sub">写清使用部位与施工用途，方便审批人判断领用必要性。</p></div></div>' +
              '<div class="form-grid">' +
                '<label class="field"><span class="field-label">领用项目 <b>*</b></span><select name="projectId">' + projectOptions + '</select></label>' +
                '<label class="field"><span class="field-label">使用部位 <b>*</b></span><input name="usePart" type="text" maxlength="40" autocomplete="off" placeholder="例如：A座五层强电间" value="' + esc(draft.usePart) + '"></label>' +
                '<label class="field"><span class="field-label">领用班组</span><input name="team" type="text" maxlength="30" autocomplete="off" placeholder="施工班组或专业队" value="' + esc(draft.team) + '"></label>' +
                '<label class="field"><span class="field-label">期望领用日期 <b>*</b></span><input name="needDate" type="date" min="' + dateMin + '" value="' + esc(draft.needDate) + '"></label>' +
                '<label class="field span-2"><span class="field-label">用途 / 施工内容 <b>*</b></span><textarea name="purpose" rows="2" maxlength="120" placeholder="例如：A座地下室强电桥架安装及电缆敷设前置施工">' + esc(draft.purpose) + '</textarea></label>' +
                '<div class="field span-2"><span class="field-label">紧急程度</span><div class="segmented" role="group" aria-label="紧急程度">' +
                  '<button type="button" class="segment' + (draft.urgency !== 'urgent' ? ' active' : '') + '" data-action="set-urgency" data-urgency="normal" aria-pressed="' + (draft.urgency !== 'urgent' ? 'true' : 'false') + '">' + icon('clock', 14) + '普通</button>' +
                  '<button type="button" class="segment' + (draft.urgency === 'urgent' ? ' active' : '') + '" data-action="set-urgency" data-urgency="urgent" aria-pressed="' + (draft.urgency === 'urgent' ? 'true' : 'false') + '">' + icon('bolt', 14) + '加急</button>' +
                '</div></div>' +
                '<label class="field span-2"><span class="field-label">备注（选填）</span><input name="remark" type="text" maxlength="100" autocomplete="off" placeholder="如：分批领用、现场联系人等" value="' + esc(draft.remark) + '"></label>' +
              '</div>' +
            '</section>' +
            '<section class="card form-card">' +
              '<div class="form-section-head"><div><h2 class="form-section-title"><span class="step-no">02</span>领用材料</h2><p class="form-section-sub">当前项目：' + esc(project.shortName) + '。可领数量以仓库实时库存为准。</p></div>' +
                '<button type="button" class="add-more" data-action="open-picker">' + icon('plus', 14) + '添加材料</button>' +
              '</div>' +
              '<div class="form-error" id="newRequestError" hidden></div>' +
              itemsHtml +
            '</section>' +
          '</div>' +
          '<aside class="new-aside">' + renderNewSummary(draft) + '</aside>' +
        '</div>' +
      '</form>' +
      renderMobileSubmit(draft);
  }

  /* ---------- 领料记录 ---------- */
  function recordMatches(r, query) {
    if (!query) return true;
    var q = query.trim().toLowerCase();
    if (!q) return true;
    var applicant = getUser(r.applicantId);
    var project = getProject(r.projectId);
    var text = [r.requestNo, r.purpose, r.usePart, r.team, applicant.name, project.name,
      r.items.map(function (it) { return [it.code, it.name, it.spec].join(' '); }).join(' ')].join(' ');
    return text.toLowerCase().indexOf(q) !== -1;
  }
  function recordsBaseList() {
    var list = state.recordsScope === 'all' ? db.requests.slice() : requestsInCurrentProject().slice();
    return list.filter(function (r) { return recordMatches(r, state.recordsQuery); }).sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }
  function filteredRecords() {
    return recordsBaseList().filter(function (r) { return state.recordsStatus === 'all' || r.status === state.recordsStatus; });
  }
  function renderRecordChips() {
    var base = recordsBaseList();
    var defs = [['all', '全部'], ['pending', '待审批'], ['approved', '待发料'], ['partial', '部分发料'], ['completed', '已发料'], ['rejected', '已驳回'], ['cancelled', '已取消']];
    return defs.map(function (d) {
      var count = d[0] === 'all' ? base.length : base.filter(function (r) { return r.status === d[0]; }).length;
      return '<button type="button" class="chip' + (state.recordsStatus === d[0] ? ' active' : '') + '" data-action="set-record-status" data-status="' + d[0] + '">' + d[1] + '<span class="chip-count">' + count + '</span></button>';
    }).join('');
  }
  function recordCard(r) {
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var items = r.items.slice(0, 3).map(function (it) {
      return '<span class="queue-item-chip">' + esc(it.name) + ' <b>×' + fmtQty(it.qtyRequested) + ' ' + esc(it.unit) + '</b></span>';
    }).join('');
    if (r.items.length > 3) items += '<span class="queue-item-chip">+' + (r.items.length - 3) + ' 项</span>';
    return '<article class="card record-card" data-action="open-request" data-id="' + esc(r.id) + '" role="button" tabindex="0" aria-label="查看领料单 ' + esc(r.requestNo) + '，' + esc(r.purpose) + '">' +
      '<div class="record-top"><span class="record-no"><span class="mono">' + esc(r.requestNo) + '</span>' + statusBadge(r.status) + urgencyBadge(r) + '</span><span style="color:var(--muted);font-size:10.5px;white-space:nowrap">' + relativeTime(r.createdAt) + '</span></div>' +
      '<h3 class="record-purpose">' + esc(r.purpose) + '</h3>' +
      '<div class="record-meta"><span>' + icon('building', 12) + esc(project.shortName) + '</span><span>' + icon('pin', 12) + esc(r.usePart) + '</span></div>' +
      '<div class="record-items">' + items + '</div>' +
      '<div class="record-foot"><span class="record-person">' + userAvatar(applicant, 'sm') + esc(applicant.name) + ' · ' + esc(r.team) + '</span><span class="record-amount"><span>申请金额</span>' + fmtMoney(requestTotal(r)) + '</span></div>' +
    '</article>';
  }
  function renderRecordsResults() {
    var list = filteredRecords();
    var meta = '<div class="result-bar"><span>共 <strong>' + list.length + '</strong> 张领料单</span><span>' + (state.recordsScope === 'all' ? '全部项目' : esc(getProject().shortName)) + '</span></div>';
    if (!list.length) {
      return meta + '<div class="card">' + emptyState('inbox', '没有符合条件的领料记录', '可以调整单号、材料名称或状态筛选；如果还没提交过申请，可从新建领料开始。', '<button type="button" class="btn btn-secondary btn-sm" data-action="clear-records-filters">清空筛选</button>') + '</div>';
    }
    return meta + '<div class="record-list">' + list.map(recordCard).join('') + '</div>';
  }
  function renderRecords() {
    var project = getProject();
    var scopeOptions =
      '<option value="current"' + (state.recordsScope === 'current' ? ' selected' : '') + '>当前项目</option>' +
      '<option value="all"' + (state.recordsScope === 'all' ? ' selected' : '') + '>全部项目</option>';
    return pageHead('领料记录', '每一次申请、审批与发料都有迹可循。当前范围：<strong>' + (state.recordsScope === 'all' ? '全部项目' : esc(project.shortName)) + '</strong>。') +
      '<div class="records-tool">' +
        '<div class="search-box">' + icon('search', 18) +
          '<input id="recordsSearch" type="search" value="' + esc(state.recordsQuery) + '" placeholder="搜索单号、用途、申请人或材料" autocomplete="off" aria-label="搜索领料记录">' +
          '<button type="button" class="search-clear" id="recordsClear" data-action="clear-records-search" aria-label="清空搜索"' + (state.recordsQuery ? '' : ' hidden') + '>' + icon('x', 16) + '</button>' +
        '</div>' +
        '<span class="select-wrap"><select id="recordScope" class="record-scope" aria-label="领料记录项目范围">' + scopeOptions + '</select>' + icon('chevronDown', 15) + '</span>' +
        '<button type="button" class="btn btn-secondary export-btn" data-action="export-records">' + icon('download', 16) + '导出 CSV</button>' +
      '</div>' +
      '<div class="chips-row" id="recordChips" aria-label="领料单状态筛选">' + renderRecordChips() + '</div>' +
      '<div id="recordsResults" style="margin-top:12px">' + renderRecordsResults() + '</div>';
  }
  function updateRecordsContent() {
    var chips = $('#recordChips');
    if (chips) chips.innerHTML = renderRecordChips();
    var results = $('#recordsResults');
    if (results) results.innerHTML = renderRecordsResults();
    var clear = $('#recordsClear');
    if (clear) clear.hidden = !state.recordsQuery;
  }

  /* ---------- 审批中心 ---------- */
  function approvalCard(r) {
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var canApprove = getCurrentUser().role === 'approver';
    var chips = r.items.map(function (it) {
      return '<span class="queue-item-chip">' + esc(it.name) + ' <b>×' + fmtQty(it.qtyRequested) + ' ' + esc(it.unit) + '</b></span>';
    }).join('');
    return '<article class="card queue-card" data-action="open-request" data-id="' + esc(r.id) + '" role="button" tabindex="0" aria-label="查看并审批 ' + esc(r.purpose) + '">' +
      '<div class="queue-head"><div class="queue-id"><span class="mono">' + esc(r.requestNo) + '</span>' + urgencyBadge(r) + statusBadge(r.status) + '</div><span class="queue-time">' + relativeTime(r.createdAt) + '提交</span></div>' +
      '<h3 class="queue-title">' + esc(r.purpose) + '</h3>' +
      '<div class="queue-meta">' +
        '<span>' + icon('building', 13) + esc(project.shortName) + '</span>' +
        '<span>' + icon('pin', 13) + esc(r.usePart) + '</span>' +
        '<span>' + icon('user', 13) + esc(applicant.name) + ' · ' + esc(r.team) + '</span>' +
        '<span>' + icon('calendar', 13) + '期望 ' + fmtDateOnly(r.needDate) + ' 前领用</span>' +
      '</div>' +
      '<div class="queue-items">' + chips + '</div>' +
      '<div class="queue-foot"><span class="queue-person">' + userAvatar(applicant, 'sm') + esc(applicant.name) + ' 提交</span><span class="queue-foot-spacer"></span>' +
        '<button type="button" class="btn ' + (canApprove ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-action="open-request" data-id="' + esc(r.id) + '">' + (canApprove ? '查看并审批' : '查看详情') + icon('chevronRight', 14) + '</button>' +
      '</div>' +
    '</article>';
  }
  function renderApprovals() {
    var list = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'pending'; }));
    var processed = requestsInCurrentProject().filter(function (r) { return !!r.approval; }).sort(function (a, b) {
      return new Date(b.approval.at).getTime() - new Date(a.approval.at).getTime();
    }).slice(0, 4);
    var queueHtml = list.length
      ? '<div class="queue-list">' + list.map(approvalCard).join('') + '</div>'
      : '<div class="card">' + emptyState('checkCircle', '当前项目的审批已全部处理', '新的领料申请提交后会出现在这里。审批通过的单据将自动进入仓库待发料队列。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="records">查看领料记录</button>') + '</div>';
    var processedHtml = '';
    if (processed.length) {
      processedHtml = '<div class="section-sep-title">最近已处理</div><section class="card panel"><div class="task-list">' + processed.map(homeTaskRow).join('') + '</div></section>';
    }
    return pageHead('审批中心', '当前项目：<strong>' + esc(getProject().shortName) + '</strong> · 加急申请优先展示，审批通过后自动转入待发料。') +
      roleBanner('approver') +
      queueHtml + processedHtml;
  }

  /* ---------- 发料作业 ---------- */
  function issueCard(r) {
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var progress = requestProgress(r);
    var lines = r.items.map(function (it) {
      var remaining = remainingQty(it);
      var done = remaining <= 0;
      return '<div class="issue-line' + (done ? ' done' : '') + '"><span class="issue-line-name">' + esc(it.name) + '</span><span class="issue-line-qty">' + (done ? '✓ ' : '') + '已发 <strong>' + fmtQty(it.qtyIssued) + '</strong> / ' + fmtQty(it.qtyApproved) + ' ' + esc(it.unit) + (remaining > 0 ? ' · 待发 ' + fmtQty(remaining) : '') + '</span></div>';
    }).join('');
    return '<article class="card queue-card" data-action="open-request" data-id="' + esc(r.id) + '" role="button" tabindex="0" aria-label="查看待发料单 ' + esc(r.purpose) + '">' +
      '<div class="queue-head"><div class="queue-id"><span class="mono">' + esc(r.requestNo) + '</span>' + urgencyBadge(r) + statusBadge(r.status) + '</div><span class="queue-time">' + relativeTime(r.updatedAt) + '更新</span></div>' +
      '<h3 class="queue-title">' + esc(r.purpose) + '</h3>' +
      '<div class="queue-meta">' +
        '<span>' + icon('building', 13) + esc(project.shortName) + '</span>' +
        '<span>' + icon('pin', 13) + esc(r.usePart) + '</span>' +
        '<span>' + icon('user', 13) + esc(applicant.name) + ' · ' + esc(r.team) + '</span>' +
      '</div>' +
      '<div class="queue-progress"><span class="progress-caption">已发完 ' + progress.doneLines + '/' + progress.totalLines + ' 项</span><div class="progress-track"><span class="progress-fill" style="width:' + Math.max(2, progress.percent) + '%"></span></div><span class="progress-pct">' + progress.percent + '%</span></div>' +
      '<div class="issue-lines">' + lines + '</div>' +
      '<div class="queue-foot"><span class="queue-person">' + userAvatar(applicant, 'sm') + esc(applicant.name) + ' 申请</span><span class="queue-foot-spacer"></span>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-issue" data-id="' + esc(r.id) + '">' + icon('truck', 14) + (r.status === 'partial' ? '继续发料' : '立即发料') + '</button>' +
      '</div>' +
    '</article>';
  }
  function renderIssueQueue() {
    var list = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'approved' || r.status === 'partial'; }));
    var html = list.length
      ? '<div class="queue-list">' + list.map(issueCard).join('') + '</div>'
      : '<div class="card">' + emptyState('truck', '当前项目没有待发料的领料单', '审批通过的申请会出现在这里，发料后系统会自动扣减库存并生成出库流水。', '<button type="button" class="btn btn-secondary btn-sm" data-action="go" data-route="inventory">查看库存台账</button>') + '</div>';
    return pageHead('发料作业', '当前项目：<strong>' + esc(getProject().shortName) + '</strong> · 优先处理加急与部分发料单据，确认实发数量后库存自动扣减。') +
      roleBanner('warehouse') + html;
  }

  /* ---------- 我的 ---------- */
  function renderMe() {
    var user = getCurrentUser();
    var project = getProject();
    var company = db.settings.companyName || '云岭建工机电安装工程有限公司';
    var roles = ['applicant', 'approver', 'warehouse'];
    var roleOptions = roles.map(function (role) {
      var u = getUserByRole(role);
      if (!u) return '';
      var active = role === db.currentRole;
      return '<button type="button" class="role-option' + (active ? ' active' : '') + '" data-action="set-role" data-role="' + role + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="role-option-avatar" style="--avatar-soft:' + esc(u.soft) + ';--avatar-color:' + esc(u.color) + '">' + esc(String(u.name).slice(0, 1)) + '</span>' +
        '<span class="role-option-copy"><span class="role-option-name">' + esc(u.name) + '</span><span class="role-option-role">' + roleLabel(role) + ' · ' + esc(u.title) + '</span></span>' +
        '<span class="role-option-check">' + icon('check', 12) + '</span>' +
      '</button>';
    }).join('');
    return pageHead('我的', '管理当前岗位、本机数据与安装选项。') +
      '<section class="profile-hero">' +
        userAvatar(user, 'lg') +
        '<div class="profile-hero-main">' +
          '<div class="profile-name-line"><h2 class="profile-name">' + esc(user.name) + '</h2><span class="profile-role-tag">' + roleLabel(user.role) + '岗位</span></div>' +
          '<div class="profile-title-line">' + esc(user.title) + '<span class="sep">·</span>' + esc(user.team) + '</div>' +
          '<div class="profile-contact"><span>' + icon('smartphone', 13) + esc(user.phone || '—') + '</span><span>' + icon('building', 13) + esc(company) + '</span></div>' +
        '</div>' +
        '<div class="profile-side"><span class="badge">' + icon('shield', 12) + '离线演示版</span><span>数据保存在当前浏览器</span></div>' +
      '</section>' +
      '<div class="profile-grid">' +
        '<div class="profile-col">' +
          '<section class="card panel">' +
            '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">岗位切换 <span class="badge badge-demo">演示模式</span></h2><p class="panel-sub">选择岗位后，页面上的可办操作会随之变化。</p></div></div>' +
            '<div class="role-grid">' + roleOptions + '</div>' +
            '<p class="demo-note">' + icon('info', 14) + '<span>演示流程：申请人张伟提交领料 → 审批人李强审批 → 仓管员王敏发料。切换岗位后可直接体验对应操作；正式使用时请接入统一登录与后端权限。</span></p>' +
          '</section>' +
          '<section class="card panel">' +
            '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">单位与仓库</h2><p class="panel-sub">当前本机工作空间</p></div></div>' +
            '<dl class="info-rows">' +
              '<div class="info-row"><dt>所属单位</dt><dd>' + esc(company) + '</dd></div>' +
              '<div class="info-row"><dt>使用部门</dt><dd>' + esc(db.settings.department || '物资设备部') + '</dd></div>' +
              '<div class="info-row"><dt>中心库</dt><dd>' + esc(db.settings.warehouseName || '昆明中心库') + '</dd></div>' +
              '<div class="info-row"><dt>当前项目</dt><dd>' + esc(project.name) + '</dd></div>' +
            '</dl>' +
            '<div style="margin-top:12px"><button type="button" class="btn btn-secondary btn-sm" data-action="open-project-create">' + icon('plus', 15) + ' 新建我的项目</button></div>' +
          '</section>' +
        '</div>' +
        '<div class="profile-col">' +
          licensePanelHtml() +
          '<section class="card panel">' +
            '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">数据与安装</h2><p class="panel-sub">备份、恢复与离线使用</p></div></div>' +
            '<div class="setting-list">' +
              '<button type="button" class="setting-row" data-action="export-backup"><span class="setting-icon">' + icon('download', 17) + '</span><span class="setting-copy"><strong>备份数据</strong><span>下载 JSON 备份，包含库存、入库单与发货单附件</span></span>' + icon('chevronRight', 16) + '</button>' +
              '<button type="button" class="setting-row" data-action="import-backup"><span class="setting-icon">' + icon('upload', 17) + '</span><span class="setting-copy"><strong>导入备份</strong><span>从本应用导出的 JSON 文件恢复数据</span></span>' + icon('chevronRight', 16) + '</button>' +
              '<button type="button" class="setting-row" data-action="install-app"><span class="setting-icon">' + icon('smartphone', 17) + '</span><span class="setting-copy"><strong>安装到桌面 / 手机</strong><span>作为独立应用打开，离线也能使用</span></span>' + icon('chevronRight', 16) + '</button>' +
              '<button type="button" class="setting-row" data-action="open-help"><span class="setting-icon">' + icon('info', 17) + '</span><span class="setting-copy"><strong>使用指南</strong><span>四步流程与各岗位操作说明</span></span>' + icon('chevronRight', 16) + '</button>' +
'<button type="button" class="setting-row danger" data-action="open-misupload-delete"><span class="setting-icon">' + icon('trash', 17) + '</span><span class="setting-copy"><strong>误传的删除入口</strong><span>删除误上传的入库单/附件，或误建的自定义项目（危险确认）</span></span>' + icon('chevronRight', 16) + '</button>' +
                            '<button type="button" class="setting-row danger" data-action="reset-demo"><span class="setting-icon">' + icon('refresh', 17) + '</span><span class="setting-copy"><strong>恢复演示数据</strong><span>清除本机修改并还原初始库存与示例单据</span></span>' + icon('chevronRight', 16) + '</button>' +
            '</div>' +
            '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
          '</section>' +
          '<section class="card panel about-card">' +
            '<span class="brand-mark" aria-hidden="true">仓</span>' +
            '<div class="about-copy"><strong>机电云仓 · 仓库材料领用</strong><span>面向机电施工单位的离线材料领用与库存台账应用。<br>数据仅保存在当前浏览器，不向外部服务器发送。</span></div>' +
            '<span class="version-chip">v' + APP_VERSION + '</span>' +
          '</section>' +
        '</div>' +
      '</div>';
  }

  /* ---------- 授权与试用 ---------- */
  function licenseMeta() {
    var ent = ENT;
    if (!ent) {
      return {
        badge: '未检测', badgeTone: 'badge-soft', chip: '', tone: 'trial', iconTone: 'expired',
        title: '授权状态未检测', desc: '请刷新页面后重试。',
        plan: '—', validity: '—', customer: '—',
        device: window.JYC_LICENSE ? window.JYC_LICENSE.deviceCode() : '—', issue: ''
      };
    }
    var device = ent.device || '—';
    if (ent.status === 'valid') {
      return {
        badge: '已授权', badgeTone: 'badge-ok', chip: ent.planLabel || '已授权', tone: 'valid', iconTone: 'valid',
        title: (ent.planLabel || '已授权') + ' · 授权有效',
        desc: (ent.customer ? '授权给 ' + ent.customer + '，' : '') + '有效期至 ' + ent.expires + '。',
        plan: ent.planLabel || '—', validity: '至 ' + ent.expires,
        customer: ent.customer || '—', device: device, issue: ent.licenseIssue || ''
      };
    }
    if (ent.status === 'trial') {
      return {
        badge: '试用中', badgeTone: 'badge-warn', chip: '试用剩 ' + ent.daysLeft + ' 天',
        tone: ent.daysLeft <= 2 ? 'danger' : 'trial', iconTone: 'trial',
        title: '试用期剩余 ' + ent.daysLeft + ' 天',
        desc: '试用截止 ' + fmtDateOnly(ent.expires) + '，到期后需输入授权码才能继续使用；到期不会删除本机数据。',
        plan: '试用版', validity: '至 ' + fmtDateOnly(ent.expires) + '（剩余 ' + ent.daysLeft + ' 天）',
        customer: '本机试用', device: device, issue: ent.licenseIssue || ''
      };
    }
    var expiredLicense = ent.status === 'expired';
    return {
      badge: expiredLicense ? '授权已到期' : '试用已到期', badgeTone: 'badge-danger',
      chip: expiredLicense ? '授权已到期' : '试用已到期', tone: 'danger', iconTone: 'expired',
      title: expiredLicense ? '授权已于 ' + ent.expires + ' 到期' : '试用期已结束',
      desc: '输入授权码即可恢复使用，本机数据不会丢失。',
      plan: expiredLicense ? (ent.planLabel || '—') : '试用版',
      validity: '已于 ' + fmtDateOnly(ent.expires) + ' 到期',
      customer: ent.customer || '—', device: device, issue: ent.licenseIssue || ''
    };
  }

  function licenseChipHtml() {
    var m = licenseMeta();
    if (!m.chip) return '';
    return '<button type="button" class="license-chip ' + m.tone + '" data-action="open-license" title="' + esc(m.title) + '">' +
      icon('shield', 15) + '<span>' + esc(m.chip) + '</span></button>';
  }

  function licensePanelHtml() {
    var m = licenseMeta();
    var isLicensed = !!(ENT && ENT.status === 'valid');
    var rows = '<div class="info-row"><dt>授权状态</dt><dd><span class="badge ' + m.badgeTone + '">' + esc(m.badge) + '</span></dd></div>';
    if (isLicensed) {
      rows += '<div class="info-row"><dt>授权单位</dt><dd>' + esc(m.customer) + '</dd></div>' +
        '<div class="info-row"><dt>授权版本</dt><dd>' + esc(m.plan) + '</dd></div>' +
        '<div class="info-row"><dt>有效期至</dt><dd>' + esc(m.validity) + '</dd></div>';
    } else {
      rows += '<div class="info-row"><dt>有效期</dt><dd>' + esc(m.validity) + '</dd></div>' +
        '<div class="info-row"><dt>版本</dt><dd>' + esc(m.plan) + '</dd></div>';
    }
    rows += '<div class="info-row"><dt>本机设备码</dt><dd><span class="device-code">' + esc(m.device) + '</span></dd></div>';
    var trialDays = (ENT && ENT.trialDays) || (window.JYC_LICENSE && window.JYC_LICENSE.TRIAL_DAYS) || 30;
    return '<section class="card panel license-panel">' +
      '<div class="panel-head"><div class="panel-title-wrap"><h2 class="panel-title">授权与试用 <span class="badge ' + m.badgeTone + '">' + esc(m.badge) + '</span></h2>' +
      '<p class="panel-sub">' + esc(m.title) + '。离线授权，数据只保存在本机浏览器。</p></div></div>' +
      '<dl class="info-rows">' + rows + '</dl>' +
      (m.issue ? '<div class="license-note warn">' + icon('alert', 14) + '<span>' + esc(m.issue) + '</span></div>' : '') +
      '<div class="license-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-license">' + (isLicensed ? '查看授权 / 更换授权码' : '输入授权码') + '</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="copy-device-code">复制设备码</button>' +
      '</div>' +
      '<div class="license-note">' + icon('info', 14) + '<span>' +
        (isLicensed
          ? '如需续期或更换授权码，把新授权码粘贴到激活窗口即可，原授权会被覆盖。'
          : '试用期 ' + trialDays + ' 天，期间功能不受限制；购买授权码后在激活窗口粘贴即可解除试用期限制。续期或换机请把设备码发给供应商。') +
      '</span></div>' +
    '</section>';
  }

  function renderLicenseModal() {
    var m = licenseMeta();
    var ent = ENT || {};
    var isLicensed = ent.status === 'valid';
    var isTrial = ent.status === 'trial';
    return modalBackdrop(
      modalHead('授权与激活', '离线授权：授权码在本机校验，不会上传任何数据。') +
      '<div class="modal-body">' +
        '<div class="license-status-box">' +
          '<span class="license-status-icon ' + m.iconTone + '">' + icon(isLicensed ? 'shield' : 'lock', 20) + '</span>' +
          '<div class="license-status-copy"><strong>' + esc(m.title) + '</strong><span>' + esc(m.desc) + '</span></div>' +
        '</div>' +
        (m.issue ? '<div class="license-note warn" style="margin-bottom:12px">' + icon('alert', 14) + '<span>' + esc(m.issue) + '</span></div>' : '') +
        '<dl class="info-rows">' +
          (isLicensed
            ? '<div class="info-row"><dt>授权编号</dt><dd>' + esc(ent.licenseId || '—') + '</dd></div>' +
              '<div class="info-row"><dt>授权单位</dt><dd>' + esc(ent.customer || '—') + '</dd></div>' +
              '<div class="info-row"><dt>授权版本</dt><dd>' + esc(ent.planLabel || '—') + '</dd></div>' +
              '<div class="info-row"><dt>有效期至</dt><dd>' + esc(ent.expires || '—') + '</dd></div>'
            : '<div class="info-row"><dt>试用截止</dt><dd>' + esc(fmtDateOnly(ent.expires)) + '</dd></div>') +
          '<div class="info-row"><dt>本机设备码</dt><dd><span class="license-device-line"><span class="device-code">' + esc(m.device) + '</span><button type="button" class="btn btn-ghost btn-sm" data-action="copy-device-code">复制</button></span></dd></div>' +
        '</dl>' +
        '<label class="license-field-label" for="licenseCodeInput">' + (isLicensed ? '更换授权码（可选）' : '输入授权码') + '</label>' +
        '<textarea id="licenseCodeInput" class="license-input" rows="3" placeholder="粘贴整段授权码（JY1. 开头，换行会自动忽略）" spellcheck="false" autocomplete="off"></textarea>' +
        '<p class="form-error" id="licenseError" role="alert" hidden></p>' +
        '<div class="license-note">' + icon('info', 14) + '<span>' +
          (isTrial
            ? '试用期内功能不受限制。到期前输入授权码即可无缝转为正式授权，本机数据不受影响。'
            : '购买、续期或更换设备时，把「本机设备码」发给供应商获取授权码。授权码默认不限设备，也可指定绑定单台设备。') +
        '</span></div>' +
      '</div>' +
      '<div class="modal-foot">' +
        '<button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button>' +
        '<button type="button" class="btn btn-primary" id="licenseActivateBtn" data-action="activate-license">激活授权</button>' +
      '</div>');
  }

  async function activateLicense(btn) {
    var input = $('#licenseCodeInput');
    var errBox = $('#licenseError');
    if (!input) return;
    if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
    var code = input.value.trim();
    if (!code) {
      if (errBox) { errBox.hidden = false; errBox.textContent = '请粘贴或输入授权码'; }
      input.focus();
      return;
    }
    if (!window.JYC_LICENSE) { toast('授权模块未加载，请刷新页面后重试', 'error'); return; }
    var label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '正在校验…'; }
    try {
      await window.JYC_LICENSE.activate(code);
      closeModal();
    } catch (err) {
      var msg = (err && err.message) || '授权码无效，请核对后重试';
      if (errBox) { errBox.hidden = false; errBox.textContent = msg; }
      toast(msg, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label || '激活授权'; }
    }
  }

  function copyDeviceCode() {
    var code = (ENT && ENT.device) || (window.JYC_LICENSE && window.JYC_LICENSE.deviceCode());
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        toast('设备码已复制：' + code, 'success');
      }, function () {
        toast('复制失败，请手动选择设备码复制', 'warn');
      });
    } else {
      toast('当前浏览器不支持自动复制，请手动选择设备码', 'warn');
    }
  }

  /* ---------- 轻提示 / 表单错误 ---------- */
  function toast(message, tone) {
    var root = $('#toastRoot');
    if (!root) return;
    var kind = tone || 'success';
    var iconName = kind === 'error' ? 'xCircle' : kind === 'warn' ? 'alert' : kind === 'info' ? 'info' : 'checkCircle';
    var el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.setAttribute('role', 'status');
    el.innerHTML = icon(iconName, 17) + '<span>' + esc(message) + '</span>';
    root.appendChild(el);
    while (root.children.length > 3) root.removeChild(root.firstElementChild);
    setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 230);
    }, 3000);
  }
  function showFormError(form, message) {
    if (form) {
      var box = form.querySelector('.form-error');
      if (box) {
        box.textContent = message;
        box.hidden = false;
        try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) { /* 忽略旧浏览器 */ }
      }
    }
    toast(message, 'error');
  }
  function clearFormError(form) {
    if (!form) return;
    $all('.form-error', form).forEach(function (el) { el.hidden = true; el.textContent = ''; });
  }

  /* ---------- 弹层基础 ---------- */
  function modalHead(title, sub) {
    return '<div class="modal-head"><div><h2 class="modal-title" id="modalTitle">' + title + '</h2>' +
      (sub ? '<p class="modal-sub">' + sub + '</p>' : '') +
      '</div><button type="button" class="modal-close" data-action="close-modal" aria-label="关闭弹窗">' + icon('x', 18) + '</button></div>';
  }
  function modalBackdrop(inner, cls) {
    return '<div class="modal-backdrop" data-action="backdrop-close"><div class="modal ' + (cls || '') + '" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">' + inner + '</div></div>';
  }
  function releaseModalObjectUrl(modal) {
    if (modal && modal.objectUrl) {
      try { URL.revokeObjectURL(modal.objectUrl); } catch (err) { /* 忽略 */ }
      modal.objectUrl = null;
    }
  }
  function openModal(modal) {
    if (state.modal && state.modal !== modal) releaseModalObjectUrl(state.modal);
    state.modal = modal;
    document.body.classList.add('modal-open');
    renderModal();
    setTimeout(function () {
      var root = $('#modalRoot');
      if (!root) return;
      var target = root.querySelector('.modal-close') || root.querySelector('button, input, select, textarea');
      if (target) { try { target.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ } }
    }, 40);
  }
  function closeModal() {
    if (state.modal && state.modal.returnTo === 'receiptForm' && state.receiptDraft) {
      state.modal = { type: 'receiptForm' };
      renderModal();
      return;
    }
    if (state.modal && state.modal.type === 'receiptForm') disposeReceiptDraft();
    if (state.modal && state.modal.type === 'docInbound') disposeDocDraft();
    releaseModalObjectUrl(state.modal);
    state.modal = null;
    var root = $('#modalRoot');
    if (root) root.innerHTML = '';
    if (!state.confirm) document.body.classList.remove('modal-open');
  }
  function renderModal() {
    var root = $('#modalRoot');
    if (!root) return;
    var m = state.modal;
    if (!m) { root.innerHTML = ''; document.body.classList.remove('modal-open'); return; }
    var html = '';
    var req = null;
    switch (m.type) {
      case 'request':
        req = getRequest(m.id);
        if (!req) { closeModal(); toast('未找到该领料单', 'warn'); return; }
        html = renderRequestModal(req);
        break;
      case 'review':
        req = getRequest(m.id);
        if (!req) { closeModal(); toast('未找到该领料单', 'warn'); return; }
        html = renderReviewModal(req, m.decision);
        break;
      case 'picker': html = renderPickerModal(m.mode || 'request'); break;
      case 'material':
        var mat = getMaterial(m.id);
        if (!mat) { closeModal(); toast('未找到该材料', 'warn'); return; }
        html = renderMaterialModal(mat);
        break;
      case 'stockIn':
        var matIn = getMaterial(m.id);
        if (!matIn) { closeModal(); toast('未找到该材料', 'warn'); return; }
        html = renderStockInModal(matIn);
        break;
      case 'stockAdjust':
        var matAdj = getMaterial(m.id);
        if (!matAdj) { closeModal(); toast('未找到该材料', 'warn'); return; }
        html = renderStockAdjustModal(matAdj);
        break;
      case 'newMaterial': html = renderNewMaterialModal(); break;
      case 'projectCreate': html = renderProjectCreateModal(); break;
      case 'misupload': html = renderMisuploadModal(); break;
      case 'reportTemplateHelp': html = renderReportTemplateHelpModal(); break;
      case 'receiptForm': html = renderReceiptFormModal(); break;
      case 'docInbound': html = renderDocInboundModal(); break;
      case 'receiptView':
        var receipt = getReceipt(m.id);
        if (!receipt) { closeModal(); toast('未找到该入库单', 'warn'); return; }
        html = renderReceiptViewModal(receipt);
        break;
      case 'attachment': html = renderAttachmentModal(m); break;
      case 'issue':
        req = getRequest(m.id);
        if (!req || (req.status !== 'approved' && req.status !== 'partial')) { closeModal(); toast('该领料单当前不可发料', 'info'); return; }
        html = renderIssueModal(req);
        break;
      case 'notifications': html = renderNotificationsModal(); break;
      case 'license': html = renderLicenseModal(); break;
      case 'help': html = renderHelpModal(); break;
      case 'installHelp': html = renderInstallHelpModal(); break;
      default: closeModal(); return;
    }
    root.innerHTML = html;
  }

  /* ---------- 申请详情 ---------- */
  function detailItem(it) {
    var remaining = it.qtyApproved == null ? null : Math.max(0, round2(it.qtyApproved - it.qtyIssued));
    return '<div class="detail-item">' +
      '<div class="detail-item-name">' + esc(it.name) + '</div>' +
      '<div class="detail-item-spec">' + esc(it.spec) + ' · ' + esc(it.code) + '</div>' +
      '<div class="detail-nums">' +
        '<div class="detail-num"><span>申请</span><strong>' + fmtQty(it.qtyRequested) + ' ' + esc(it.unit) + '</strong></div>' +
        '<div class="detail-num"><span>批准</span><strong>' + (it.qtyApproved == null ? '—' : fmtQty(it.qtyApproved) + ' ' + esc(it.unit)) + '</strong></div>' +
        '<div class="detail-num' + (it.qtyIssued > 0 ? ' issued' : '') + '"><span>已发</span><strong>' + fmtQty(it.qtyIssued) + ' ' + esc(it.unit) + '</strong></div>' +
        '<div class="detail-num' + (remaining > 0 ? ' pending' : '') + '"><span>待发</span><strong>' + (remaining == null ? '—' : fmtQty(remaining) + ' ' + esc(it.unit)) + '</strong></div>' +
      '</div>' +
    '</div>';
  }
  function requestFoot(r) {
    var me = getCurrentUser();
    var buttons = [];
    var note = '';
    var printBtn = '<button type="button" class="btn btn-secondary" data-action="print-request" data-id="' + esc(r.id) + '">' + icon('printer', 16) + '打印单据</button>';
    if (r.status === 'pending') {
      if (me.role === 'approver') {
        buttons.push('<button type="button" class="btn btn-danger" data-action="open-review" data-id="' + esc(r.id) + '" data-decision="reject">' + icon('xCircle', 16) + '驳回</button>');
        buttons.push('<button type="button" class="btn btn-primary" data-action="open-review" data-id="' + esc(r.id) + '" data-decision="approve">' + icon('check', 17) + '同意审批</button>');
      } else {
        if (me.role === 'applicant' && r.applicantId === me.id) {
          buttons.push('<button type="button" class="btn btn-danger" data-action="cancel-request" data-id="' + esc(r.id) + '">撤回申请</button>');
          note = '等待审批期间可撤回；下一步由项目技术负责人李强审批。';
        } else {
          note = '该申请正在等待项目技术负责人审批。';
        }
        buttons.push('<button type="button" class="btn btn-soft" data-action="switch-role-continue" data-role="approver" data-id="' + esc(r.id) + '">切换为审批人处理</button>');
      }
    } else if (r.status === 'approved' || r.status === 'partial') {
      if (me.role === 'warehouse') {
        buttons.push('<button type="button" class="btn btn-primary" data-action="open-issue" data-id="' + esc(r.id) + '">' + icon('truck', 16) + (r.status === 'partial' ? '继续发料' : '发料出库') + '</button>');
      } else {
        note = '审批已通过，等待仓管员核对库存并办理发料。';
        buttons.push('<button type="button" class="btn btn-soft" data-action="switch-role-continue" data-role="warehouse" data-id="' + esc(r.id) + '">切换为仓管员发料</button>');
      }
    } else if (r.status === 'completed') {
      note = '已完成全部发料，库存与流水已更新。';
    } else if (r.status === 'rejected') {
      note = '审批未通过，可修改后重新提交申请。';
    } else if (r.status === 'cancelled') {
      note = '申请人已撤回，本单不再流转。';
    }
    return (note ? '<div class="modal-note">' + note + '</div>' : '') + printBtn + buttons.join('');
  }
  function renderRequestModal(r) {
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var itemsHtml = r.items.map(detailItem).join('');
    var infoHtml =
      '<div class="detail-info-grid">' +
        '<div class="info-item"><div class="info-label">领用项目</div><div class="info-value">' + esc(project.name) + '</div></div>' +
        '<div class="info-item"><div class="info-label">使用部位</div><div class="info-value">' + esc(r.usePart) + '</div></div>' +
        '<div class="info-item"><div class="info-label">申请人 / 班组</div><div class="info-value">' + esc(applicant.name) + ' · ' + esc(r.team || applicant.team || '—') + '</div></div>' +
        '<div class="info-item"><div class="info-label">期望领用日期</div><div class="info-value">' + fmtDateOnly(r.needDate) + ' 前</div></div>' +
        (r.remark ? '<div class="info-item full"><div class="info-label">备注</div><div class="info-value">' + esc(r.remark) + '</div></div>' : '') +
      '</div>';
    var reviewHtml = '';
    if (r.approval) {
      var approved = r.approval.result === 'approved';
      reviewHtml = '<div class="detail-section"><h4 class="detail-section-title">审批结果</h4>' +
        '<div class="review-box ' + (approved ? 'approved' : 'rejected') + '">' + icon(approved ? 'checkCircle' : 'xCircle', 18) +
          '<div><strong>' + (approved ? '审批通过' : '审批驳回') + ' · ' + esc(r.approval.byName) + '</strong><p>' + esc(r.approval.comment) + '</p>' +
          '<div class="review-meta">' + fmtDateTime(r.approval.at) + '</div></div>' +
        '</div></div>';
    }
    var issuesHtml = '';
    if (r.issues.length) {
      issuesHtml = '<div class="detail-section"><h4 class="detail-section-title">发料记录 <span class="count">共 ' + r.issues.length + ' 次</span></h4><div class="detail-items">' +
        r.issues.map(function (iss, idx) {
          return '<div class="detail-item">' +
            '<div class="detail-item-name">' + icon('truck', 14) + ' 第 ' + (idx + 1) + ' 次发放 · ' + esc(iss.byName) + '</div>' +
            '<div class="detail-item-spec">' + fmtDateTime(iss.at) + '</div>' +
            '<div class="queue-items" style="margin-top:9px">' + iss.items.map(function (it) {
              return '<span class="queue-item-chip">' + esc(it.name) + ' <b>×' + fmtQty(it.qty) + ' ' + esc(it.unit) + '</b></span>';
            }).join('') + '</div>' +
            (iss.note ? '<div class="issue-note-box">' + esc(iss.note) + '</div>' : '') +
          '</div>';
        }).join('') + '</div></div>';
    }
    var timelineHtml = '<div class="detail-section"><h4 class="detail-section-title">流转记录</h4><div class="timeline">' +
      r.timeline.map(function (ev) {
        return '<div class="timeline-item" data-type="' + esc(ev.type) + '"><span class="timeline-dot"></span><div>' +
          '<div class="timeline-title">' + esc(ev.label) + '</div>' +
          (ev.note ? '<div class="timeline-note">' + esc(ev.note) + '</div>' : '') +
          '<div class="timeline-meta">' + esc(ev.by) + ' · ' + fmtDateTime(ev.at) + '</div>' +
        '</div></div>';
      }).join('') + '</div></div>';
    return modalBackdrop(
      modalHead('领料申请详情', '<span class="mono">' + esc(r.requestNo) + '</span> · ' + fmtDateTime(r.createdAt) + ' 提交') +
      '<div class="modal-body">' +
        '<div class="detail-purpose-head">' +
          '<div><p class="detail-purpose-label">施工用途</p><h3 class="detail-purpose">' + esc(r.purpose) + '</h3></div>' +
          '<div class="detail-purpose-badges">' + statusBadge(r.status) + urgencyBadge(r) + '</div>' +
        '</div>' +
        infoHtml +
        '<div class="detail-section"><h4 class="detail-section-title">领用材料 <span class="count">共 ' + r.items.length + ' 项</span></h4>' +
          '<div class="detail-items">' + itemsHtml + '</div>' +
          '<div class="detail-summary"><span>申请金额（参考）</span><strong>' + fmtMoney(requestTotal(r)) + '</strong></div>' +
        '</div>' +
        reviewHtml + issuesHtml + timelineHtml +
      '</div>' +
      '<div class="modal-foot">' + requestFoot(r) + '</div>', 'wide');
  }

  /* ---------- 审批弹层 ---------- */
  var REJECT_REASONS = ['超出本期用料计划', '领用数量与施工进度不符', '材料规格或用途填写有误', '当前库存不足，请核减数量'];
  function renderReviewModal(r, decision) {
    var reject = decision === 'reject';
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var reasons = reject ? '<div class="review-reasons">' + REJECT_REASONS.map(function (text) {
      return '<button type="button" class="reason-chip" data-action="fill-reason" data-text="' + esc(text) + '">' + esc(text) + '</button>';
    }).join('') + '</div>' : '';
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="reviewError" hidden></div>' +
        '<div class="review-intro"><strong>' + esc(r.purpose) + '</strong><span>' + esc(project.shortName) + ' · ' + esc(r.usePart) + ' · ' + esc(applicant.name) + ' 申请 · ' + r.items.length + ' 项材料 · ' + fmtMoney(requestTotal(r)) + '</span></div>' +
        '<div class="field">' +
          '<label class="field-label" for="reviewComment">' + (reject ? '驳回原因 <b>*</b>' : '审批意见（选填）') + '</label>' +
          '<textarea id="reviewComment" name="comment" rows="3" maxlength="240" placeholder="' + (reject ? '请填写明确的驳回原因，方便申请人修改后重新提交。' : '例如：同意领用，请按施工进度分批领用。') + '"></textarea>' +
        '</div>' +
        reasons +
        '<div class="help-tip">' + icon('info', 15) + '<span>' + (reject ? '驳回后申请人可修改申请并重新提交。' : '通过后将按申请数量进入待发料队列，由仓管员核对库存后发放。') + '</span></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="open-request" data-id="' + esc(r.id) + '">返回详情</button>' +
        '<button type="submit" class="btn ' + (reject ? 'btn-danger-solid' : 'btn-primary') + '">' + (reject ? '确认驳回' : icon('check', 16) + '确认通过') + '</button></div>';
    return modalBackdrop(
      modalHead(reject ? '驳回领料申请' : '审批领料申请', '<span class="mono">' + esc(r.requestNo) + '</span> · ' + esc(applicant.name) + ' 提交于 ' + fmtDateTime(r.createdAt)) +
      '<form id="reviewForm" class="modal-form" data-id="' + esc(r.id) + '" data-decision="' + (reject ? 'reject' : 'approve') + '">' + body + '</form>');
  }

  /* ---------- 选择材料弹层 ---------- */
  function renderPickerList() {
    var mode = (state.modal && state.modal.mode) || 'request';
    var list = currentMaterials().filter(function (m) { return materialMatches(m, state.pickerQuery); });
    list.sort(function (a, b) {
      if (mode === 'request') {
        var sa = a.stock > 0 ? 1 : 0, sb = b.stock > 0 ? 1 : 0;
        if (sa !== sb) return sb - sa;
      }
      return String(a.code).localeCompare(String(b.code));
    });
    if (!list.length) {
      return emptyState('search', '没有找到匹配的材料', '请更换关键词后重试。', '', true);
    }
    return list.map(function (m) {
      var cm = categoryMeta(m);
      var inDraft = !!(state.newDraft && state.newDraft.items.some(function (it) { return it.materialId === m.id; }));
      var receiptSelected = !!(mode === 'receipt' && state.receiptDraft && state.receiptDraft.materialId === m.id);
      var disabled = mode === 'receipt' ? receiptSelected : (mode === 'request' && (m.stock <= 0 || inDraft));
      var label = mode === 'request' ? (inDraft ? '已添加' : m.stock <= 0 ? '无库存' : '添加') : (receiptSelected ? '已选择' : '选择');
      var action = mode === 'request' ? 'pick-request-material' : (mode === 'receipt' ? 'pick-receipt-material' : 'pick-stock-in');
      return '<div class="picker-row">' +
        '<span class="picker-icon tone-' + cm.tone + '">' + icon(cm.icon, 18) + '</span>' +
        '<div class="picker-info"><div class="picker-name">' + esc(m.name) + '</div><div class="picker-spec">' + esc(m.spec) + ' · ' + esc(m.code) + '</div></div>' +
        '<div class="picker-side"><span class="picker-stock">库存 <strong>' + fmtQty(m.stock) + '</strong> ' + esc(m.unit) + '</span>' +
          '<button type="button" class="picker-add' + ((inDraft || receiptSelected) ? ' added' : '') + '" data-action="' + action + '" data-id="' + esc(m.id) + '"' + (disabled ? ' disabled' : '') + '>' + label + '</button></div>' +
      '</div>';
    }).join('');
  }
  function renderPickerModal(mode) {
    var isReceipt = mode === 'receipt';
    var title = isReceipt || mode === 'stockIn' ? '选择入库材料' : '选择领用材料';
    var sub = isReceipt ? '选择本次发货单到货的材料；每张入库单登记一种材料。' : (mode === 'stockIn' ? '选择需要办理入库的材料，再填写本次入库信息。' : '库存大于 0 的材料可添加；同一材料不能重复添加。');
    var body =
      '<div class="modal-body">' +
        '<div class="picker-search"><div class="search-box">' + icon('search', 18) +
          '<input id="pickerSearch" type="search" value="' + esc(state.pickerQuery) + '" placeholder="搜索材料名称、规格或编码" autocomplete="off" aria-label="搜索可添加材料">' +
          '<button type="button" class="search-clear" id="pickerClear" data-action="clear-picker-search" aria-label="清空搜索"' + (state.pickerQuery ? '' : ' hidden') + '>' + icon('x', 16) + '</button>' +
        '</div></div>' +
        '<div class="picker-list" id="pickerList">' + renderPickerList() + '</div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">' + (isReceipt ? '返回入库单' : '关闭') + '</button></div>';
    return modalBackdrop(modalHead(title, sub) + body);
  }

  /* ---------- 库存详情、入库、盘点、新增材料 ---------- */
  function movementRow(mv) {
    var type = mv.type === 'out' ? 'out' : mv.type === 'adjust' ? 'adjust' : 'in';
    var verb = type === 'out' ? '出库' : type === 'adjust' ? '盘点' : '入库';
    var iconName = type === 'out' ? 'truck' : type === 'adjust' ? 'refresh' : 'truckIn';
    var diff = 0;
    if (type === 'adjust') diff = round2(Number(mv.after) - Number(mv.before));
    var qtyText;
    if (type === 'in') qtyText = '+' + fmtQty(mv.qty);
    else if (type === 'out') qtyText = '-' + fmtQty(mv.qty);
    else qtyText = (diff >= 0 ? '+' : '-') + fmtQty(Math.abs(diff));
    var metaParts = [mv.byName || '', fmtDateTime(mv.at)];
    if (type === 'in' && mv.partner) metaParts.push(mv.partner);
    if (type === 'in' && mv.receiptNo) metaParts.push(mv.receiptNo);
    if (type === 'out' && mv.requestNo) metaParts.push(mv.requestNo);
    return '<div class="movement-row">' +
      '<span class="movement-icon ' + type + '">' + icon(iconName, 15) + '</span>' +
      '<div class="movement-copy"><div class="movement-title">' + verb + ' · ' + esc(mv.note || (type === 'out' ? '领料出库' : type === 'in' ? '库存入库' : '库存调整')) + '</div>' +
      '<div class="movement-meta">' + esc(metaParts.filter(Boolean).join(' · ')) + '</div></div>' +
      '<span class="movement-qty ' + type + '">' + qtyText + ' ' + esc(mv.unit) + '</span>' +
    '</div>';
  }
  function renderMaterialModal(m) {
    var cm = categoryMeta(m);
    var low = isLowStock(m);
    var siblings = currentMaterials().filter(function (x) { return x.id !== m.id && docKey(x.name) === docKey(m.name); });
    var familyHtml = siblings.length ? '<div class="info-item full"><div class="info-label">同名称的其他规格（' + (siblings.length + 1) + ' 种）</div><div class="info-value mat-family-list">' + siblings.slice(0, 8).map(function (x) { return '<span>' + esc(x.spec) + ' <small>' + esc(x.code) + '</small></span>'; }).join('') + '</div></div>' : '';
    var moves = db.movements.filter(function (mv) { return mv.materialId === m.id; }).sort(function (a, b) {
      return new Date(b.at).getTime() - new Date(a.at).getTime();
    }).slice(0, 6);
    var info =
      '<div class="info-grid">' +
        '<div class="info-item"><div class="info-label">安全库存</div><div class="info-value">' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '</div></div>' +
        '<div class="info-item"><div class="info-label">库位</div><div class="info-value">' + esc(m.location || '待分配') + '</div></div>' +
        '<div class="info-item"><div class="info-label">参考单价</div><div class="info-value">' + fmtMoney(m.price) + ' / ' + esc(m.unit) + '</div></div>' +
        '<div class="info-item"><div class="info-label">库存金额（参考）</div><div class="info-value">' + fmtMoney((Number(m.price) || 0) * (Number(m.stock) || 0)) + '</div></div>' +
        '<div class="info-item"><div class="info-label">品牌 / 厂牌</div><div class="info-value">' + esc(m.brand || '未登记') + '</div></div>' +
        '<div class="info-item"><div class="info-label">供应商</div><div class="info-value">' + esc(m.supplier || '—') + '</div></div>' +
        '<div class="info-item"><div class="info-label">最近更新</div><div class="info-value">' + fmtDateTime(m.updatedAt) + '</div></div>' +
        familyHtml +
      '</div>';
    var body =
      '<div class="modal-body">' +
        '<div class="mat-detail-head"><span class="mat-detail-icon tone-' + cm.tone + '">' + icon(cm.icon, 23) + '</span>' +
          '<div class="mat-detail-meta"><div class="mat-detail-code">' + esc(m.code) + ' · ' + esc(m.category) + ' · ' + esc(specialtyOf(m)) + '</div><h3 class="mat-detail-name">' + esc(m.name) + '</h3><p class="mat-detail-spec">' + esc(m.spec) + '</p></div>' +
        '</div>' +
        '<div class="stock-spotlight' + (low ? ' low' : '') + '">' +
          '<div><span class="stock-spotlight-label">当前库存</span><div class="stock-spotlight-main"><strong>' + fmtQty(m.stock) + '</strong><small>' + esc(m.unit) + '</small></div></div>' +
          '<div class="stock-spotlight-side"><span>安全库存</span><strong>' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '</strong><span class="status">' + icon(low ? 'alert' : 'checkCircle', 13) + (low ? '低于或等于安全库存' : '库存状态充足') + '</span></div>' +
        '</div>' +
        (low ? '<div class="low-alert">' + icon('alert', 16) + '<span>当前库存已' + (m.stock < m.safetyStock ? '低于' : '触及') + '安全库存 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '，建议及时补库。</span></div>' : '') +
        info +
        '<div class="detail-section"><h4 class="detail-section-title">最近库存流水 <span class="count">最近 ' + moves.length + ' 条</span></h4>' +
          (moves.length ? '<div class="movement-list">' + moves.map(movementRow).join('') + '</div>' : emptyState('history', '暂无库存流水', '入库或发料后流水会显示在这里。', '', true)) +
        '</div>' +
      '</div>';
    var foot;
    if (getCurrentUser().role === 'warehouse') {
      foot = '<button type="button" class="btn btn-danger" data-action="confirm-delete-material" data-id="' + esc(m.id) + '">' + icon('trash', 16) + '删除材料</button>' +
        '<button type="button" class="btn btn-secondary" data-action="open-stock-adjust" data-id="' + esc(m.id) + '">' + icon('refresh', 16) + '库存盘点</button>' +
        '<button type="button" class="btn btn-primary" data-action="open-receipt-form-for" data-id="' + esc(m.id) + '">' + icon('truckIn', 16) + '发货单入库</button>';
    } else {
      foot = '<button type="button" class="btn btn-soft" data-action="switch-role-continue" data-role="warehouse">切换为仓管员办理</button>';
    }
    return modalBackdrop(modalHead('材料详情', '<span class="mono">' + esc(m.code) + '</span> · ' + esc(m.category)) + body + '<div class="modal-foot">' + foot + '</div>');
  }
  function renderStockInModal(m) {
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="stockInError" hidden></div>' +
        '<div class="issue-summary">' + icon('info', 16) + '<span>当前库存 <strong>' + fmtQty(m.stock) + ' ' + esc(m.unit) + '</strong> · 安全库存 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '。入库后将自动生成库存流水。</span></div>' +
        '<div class="form-grid">' +
          '<label class="field"><span class="field-label">入库数量（' + esc(m.unit) + '）<b>*</b></span><input name="qty" type="text" inputmode="decimal" autocomplete="off" placeholder="请输入本次入库数量"></label>' +
          '<label class="field"><span class="field-label">供应商 / 来源</span><input name="partner" type="text" maxlength="40" autocomplete="off" value="' + esc(m.supplier || '') + '" placeholder="采购供应商或退料来源"></label>' +
          '<label class="field"><span class="field-label">批次号</span><input name="batch" type="text" maxlength="30" autocomplete="off" placeholder="如：YL-2026-1217"></label>' +
          '<label class="field"><span class="field-label">备注</span><input name="note" type="text" maxlength="80" autocomplete="off" placeholder="采购到货入库、退料入库等"></label>' +
        '</div>' +
        '<p class="field-hint" style="margin:12px 0 0">入库数量须大于 0，最多保留两位小数；确认后库存立即增加。</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + icon('check', 16) + '确认入库</button></div>';
    return modalBackdrop(
      modalHead('材料入库', '<span class="mono">' + esc(m.code) + '</span> · ' + esc(m.name) + ' · ' + esc(m.spec)) +
      '<form id="stockInForm" class="modal-form" data-id="' + esc(m.id) + '">' + body + '</form>');
  }
  function renderStockAdjustModal(m) {
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="stockAdjustError" hidden></div>' +
        '<div class="issue-summary">' + icon('info', 16) + '<span>账面库存 <strong>' + fmtQty(m.stock) + ' ' + esc(m.unit) + '</strong> · 安全库存 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '。请输入实盘数量，系统会自动计算盘盈或盘亏。</span></div>' +
        '<div class="form-grid">' +
          '<label class="field span-2"><span class="field-label">实盘数量（' + esc(m.unit) + '）<b>*</b></span><input name="actual" type="text" inputmode="decimal" autocomplete="off" value="' + esc(fmtQty(m.stock)) + '"></label>' +
          '<label class="field span-2"><span class="field-label">盘点说明 <b>*</b></span><input name="note" type="text" maxlength="80" autocomplete="off" placeholder="如：月末盘点、账实核对差异说明"></label>' +
        '</div>' +
        '<p class="field-hint" style="margin:12px 0 0">盘点差异会生成一条“盘点”类型的库存流水，库存数量以本次实盘为准。</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + icon('check', 16) + '确认盘点</button></div>';
    return modalBackdrop(
      modalHead('库存盘点', '<span class="mono">' + esc(m.code) + '</span> · ' + esc(m.name) + ' · ' + esc(m.spec)) +
      '<form id="stockAdjustForm" class="modal-form" data-id="' + esc(m.id) + '">' + body + '</form>');
  }
  /* ---------- 自建项目（公开版新增） ---------- */
  function renderProjectCreateModal() {
    var approver = getUserByRole('approver') || db.users[0] || {};
    var managerOptions = db.users.filter(function (u) { return u.role === 'approver' || u.role === 'warehouse'; }).map(function (u) {
      return '<option value="' + esc(u.id) + '"' + (u.id === approver.id ? ' selected' : '') + '>' + esc(u.name) + ' · ' + esc(u.title || roleLabel(u.role)) + '</option>';
    }).join('');
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="projectCreateError" hidden></div>' +
        '<div class="form-grid">' +
          '<label class="field span-2"><span class="field-label">项目名称 <b>*</b></span><input id="newProjectName" name="name" type="text" maxlength="60" autocomplete="off" placeholder="如：某某酒店机电安装工程"></label>' +
          '<label class="field"><span class="field-label">项目简称 <b>*</b></span><input id="newProjectShort" name="shortName" type="text" maxlength="20" autocomplete="off" placeholder="如：某某酒店项目"></label>' +
          '<label class="field"><span class="field-label">项目编号</span><input name="code" type="text" maxlength="30" autocomplete="off" placeholder="如：JD-2027-01（可留空）"></label>' +
          '<label class="field span-2"><span class="field-label">项目地址 / 区域</span><input name="address" type="text" maxlength="80" autocomplete="off" placeholder="选填"></label>' +
          '<label class="field"><span class="field-label">监理（建设）单位</span><input name="supervisionUnit" type="text" maxlength="80" autocomplete="off" placeholder="选填，可用于报审资料"></label>' +
          '<label class="field"><span class="field-label">默认使用部位</span><input name="usePart" type="text" maxlength="40" autocomplete="off" placeholder="如：1#楼（选填）"></label>' +
          '<label class="field"><span class="field-label">分包单位</span><input name="subcontractor" type="text" maxlength="80" autocomplete="off" placeholder="选填"></label>' +
          '<label class="field"><span class="field-label">项目负责人 / 审批人</span><select name="managerId">' + managerOptions + '</select></label>' +
        '</div>' +
        '<p class="field-hint" style="margin:12px 0 0">项目会保存在当前浏览器，可随时在顶部“当前项目”切换。新项目的领料记录为空；库存为当前仓库的共享库存，可用于项目领料。</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + icon('plus', 16) + '创建并切换到该项目</button></div>';
    return modalBackdrop(modalHead('新建我的项目', '创建后自动切换到新项目，开始你自己的领料记录。') + '<form id="newProjectForm" class="modal-form">' + body + '</form>');
  }
  function submitNewProject(form) {
    clearFormError(form);
    var name = (form.elements.name.value || '').trim();
    var shortName = (form.elements.shortName.value || '').trim();
    var code = (form.elements.code.value || '').trim();
    if (name.length < 2) { showFormError(form, '请填写项目名称（至少 2 个字）'); form.elements.name.focus(); return; }
    if (shortName.length < 2) { showFormError(form, '请填写项目简称（至少 2 个字）'); form.elements.shortName.focus(); return; }
    if (db.projects.some(function (p) { return p.name === name; })) { showFormError(form, '已有同名项目，请直接切换或在简称中区分'); form.elements.name.focus(); return; }
    if (db.projects.some(function (p) { return p.shortName === shortName; })) { showFormError(form, '项目简称已被使用，请换一个更易区分的简称'); form.elements.shortName.focus(); return; }
    var now = new Date();
    if (!code) code = 'MY-' + now.getFullYear() + '-' + pad(now.getMonth() + 1, 2) + '-' + pad(now.getDate(), 2);
    if (db.projects.some(function (p) { return p.code === code; })) code = code + '-' + (db.projects.length + 1);
    var managerId = form.elements.managerId.value || (getUserByRole('approver') || {}).id || (db.users[0] || {}).id || '';
    var project = {
      id: uid('project'), name: name, shortName: shortName, code: code,
      address: (form.elements.address.value || '').trim() || '未填写',
      managerId: managerId, status: '施工中',
      supervisionUnit: (form.elements.supervisionUnit.value || '').trim(),
      usePart: (form.elements.usePart.value || '').trim() || '项目现场',
      subcontractor: (form.elements.subcontractor.value || '').trim() || '/'
    };
    db.projects.push(project);
    db.currentProjectId = project.id;
    state.recordsScope = 'current';
    state.recordsStatus = 'all';
    state.newDraft = makeNewDraft(project.id);
    saveDb();
    closeModal();
    renderAll();
    toast('已创建项目并切换到「' + shortName + '」', 'success');
  }

  function renderNewMaterialModal() {
    var defaultCategory = db.categories[0];
    var categoryOptions = db.categories.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    var unitOptions = UNITS.map(function (u) { return '<option value="' + esc(u) + '">' + esc(u) + '</option>'; }).join('');
    var defaultSp = defaultSpecialtyForCategory(defaultCategory);
    var specialtyOptions = allSpecialties().map(function (sp) { return '<option value="' + esc(sp) + '"' + (sp === defaultSp ? ' selected' : '') + '>' + esc(sp) + '</option>'; }).join('');
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="newMaterialError" hidden></div>' +
        '<div class="form-grid">' +
          '<label class="field"><span class="field-label">材料类别 <b>*</b></span><select id="matCategory" name="category">' + categoryOptions + '</select></label>' +
          '<label class="field"><span class="field-label">材料编码 <b>*</b></span><input id="matCode" name="code" type="text" maxlength="16" autocomplete="off" data-auto="true" value="' + esc(nextMaterialCode(defaultCategory)) + '" placeholder="如 DQ-011"></label>' +
          '<label class="field span-2"><span class="field-label">材料名称 <b>*</b></span><input name="name" type="text" maxlength="40" autocomplete="off" placeholder="如：铜芯聚氯乙烯绝缘电线"></label>' +
          '<label class="field span-2"><span class="field-label">规格型号 <b>*</b></span><input name="spec" type="text" maxlength="60" autocomplete="off" placeholder="如：BV 4mm² 蓝色 100m/卷"></label>' +
          '<label class="field"><span class="field-label">品牌 / 厂牌</span><input name="brand" type="text" maxlength="30" autocomplete="off" placeholder="如：云岭 / 施耐德"></label>' +
          '<label class="field"><span class="field-label">专业归属</span><select id="matSpecialty" name="specialty">' + specialtyOptions + '</select></label>' +
          '<label class="field"><span class="field-label">计量单位 <b>*</b></span><select name="unit">' + unitOptions + '</select></label>' +
          '<label class="field"><span class="field-label">参考单价（元）</span><input name="price" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>' +
          '<label class="field"><span class="field-label">期初库存</span><input name="stock" type="text" inputmode="decimal" autocomplete="off" value="0"></label>' +
          '<label class="field"><span class="field-label">安全库存</span><input name="safetyStock" type="text" inputmode="decimal" autocomplete="off" value="0"></label>' +
          '<label class="field"><span class="field-label">库位</span><input name="location" type="text" maxlength="20" autocomplete="off" placeholder="如：K区-01-02"></label>' +
          '<label class="field"><span class="field-label">供应商</span><input name="supplier" type="text" maxlength="40" autocomplete="off" placeholder="选填"></label>' +
        '</div>' +
        '<p class="field-hint" style="margin:12px 0 0">新增材料会立即进入库存台账；专业默认按类别带出，也可在表单中调整。期初库存大于 0 时会自动生成“期初入库”流水。</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + icon('plus', 16) + '新增材料</button></div>';
    return modalBackdrop(
      modalHead('新增材料档案', '补充库存台账中还没有的材料品类。') +
      '<form id="newMaterialForm" class="modal-form">' + body + '</form>');
  }

  /* ---------- 发货单入库：草稿、表单、入库单与附件预览 ---------- */
  function makeReceiptDraft(initialMaterialId) {
    var m = initialMaterialId ? getMaterial(initialMaterialId) : null;
    return {
      materialId: m ? m.id : null,
      qty: m ? '1' : '',
      supplier: m ? (m.supplier || '') : '',
      brand: m ? (m.brand || '') : '',
      specialty: m ? specialtyOf(m) : '',
      orderNo: '',
      deliveryNo: '',
      deliveryDate: todayISO(),
      batch: '',
      note: '',
      files: []
    };
  }
  function disposeReceiptDraft() {
    if (!state.receiptDraft) return;
    (state.receiptDraft.files || []).forEach(function (f) {
      if (f.url) { try { URL.revokeObjectURL(f.url); } catch (err) { /* 忽略 */ } }
    });
    state.receiptDraft = null;
  }
  function openReceiptForm(initialMaterialId) {
    withRole('warehouse', function () {
      disposeReceiptDraft();
      state.receiptDraft = makeReceiptDraft(initialMaterialId);
      openModal({ type: 'receiptForm' });
    });
  }
  function openReceiptPicker() {
    if (!state.receiptDraft) state.receiptDraft = makeReceiptDraft();
    state.pickerQuery = '';
    openModal({ type: 'picker', mode: 'receipt', returnTo: 'receiptForm' });
  }
  function pickReceiptMaterial(id) {
    var m = getMaterial(id);
    if (!m) return;
    if (!state.receiptDraft) state.receiptDraft = makeReceiptDraft();
    var old = state.receiptDraft.materialId ? getMaterial(state.receiptDraft.materialId) : null;
    state.receiptDraft.materialId = m.id;
    if (!state.receiptDraft.qty) state.receiptDraft.qty = '1';
    if (!state.receiptDraft.supplier || (old && state.receiptDraft.supplier === (old.supplier || ''))) state.receiptDraft.supplier = m.supplier || '';
    state.receiptDraft.specialty = specialtyOf(m);
    state.receiptDraft.brand = m.brand || '';
    openModal({ type: 'receiptForm' });
  }
  function receiptDraftAfterStock() {
    var d = state.receiptDraft;
    if (!d || !d.materialId) return null;
    var m = getMaterial(d.materialId);
    var qty = parseNum(d.qty);
    if (!m || !isFinite(qty) || qty <= 0) return null;
    return round2((Number(m.stock) || 0) + qty);
  }
  function updateReceiptStockPreview() {
    var el = $('#receiptAfterStock');
    if (!el) return;
    var d = state.receiptDraft;
    var m = d && d.materialId ? getMaterial(d.materialId) : null;
    var after = receiptDraftAfterStock();
    el.textContent = m && after != null ? fmtQty(m.stock) + ' → ' + fmtQty(after) + ' ' + m.unit : '选择材料并填写数量后自动计算';
  }
  function receiptDraftFileRow(f) {
    var isImage = String(f.type || '').indexOf('image/') === 0;
    var thumb = isImage && f.url
      ? '<img src="' + esc(f.url) + '" alt="">'
      : icon(isImage ? 'fileText' : 'fileText', 16);
    return '<div class="receipt-file-row">' +
      '<span class="receipt-file-icon">' + thumb + '</span>' +
      '<div class="receipt-file-copy"><strong>' + esc(f.name) + '</strong><span>' + fmtFileSize(f.size) + ' · ' + (isImage ? '图片' : 'PDF') + '</span></div>' +
      '<button type="button" class="receipt-file-remove" data-action="remove-receipt-file" data-key="' + esc(f.key) + '" aria-label="移除 ' + esc(f.name) + '">' + icon('x', 15) + '</button>' +
    '</div>';
  }
  function renderReceiptFormModal() {
    var d = state.receiptDraft || (state.receiptDraft = makeReceiptDraft());
    var m = d.materialId ? getMaterial(d.materialId) : null;
    var cm = m ? categoryMeta(m) : { icon: 'boxes', tone: 'gray' };
    var materialHtml;
    if (m) {
      var defaultSpecialty = specialtyOf(m);
      materialHtml = '<div class="receipt-material-box">' +
        '<span class="receipt-material-icon tone-' + cm.tone + '">' + icon(cm.icon, 20) + '</span>' +
        '<div class="receipt-material-copy"><strong>' + esc(m.name) + '</strong><span>' + esc(m.spec) + ' · ' + esc(m.code) + '</span><span>当前库存 ' + fmtQty(m.stock) + ' ' + esc(m.unit) + ' · 库位 ' + esc(m.location || '未分配') + '</span><span class="material-default-specialty">' + icon('shield', 12) + '材料档案默认专业：' + specialtyBadge(defaultSpecialty) + '</span></div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="open-receipt-picker">更换材料</button>' +
      '</div>';
    } else {
      materialHtml = '<div class="receipt-material-empty">' +
        '<span class="cart-empty-icon">' + icon('boxes', 22) + '</span>' +
        '<strong>选择本次到货的材料</strong><p>每张入库单登记一种材料，支持选择库存中已有的任意材料。</p>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-receipt-picker">' + icon('plus', 15) + '选择入库材料</button>' +
      '</div>';
    }
    var files = d.files || [];
    var uploadZone = '<div class="upload-zone' + (files.length ? ' has-files' : '') + '">' +
      '<span class="upload-zone-icon">' + icon(files.length ? 'checkCircle' : 'upload', 20) + '</span>' +
      '<div class="upload-zone-copy"><strong>' + (files.length ? '已选择 ' + files.length + ' 份发货单' : '上传发货单') + ' <b>*</b></strong><span>' + (files.length ? '可继续补充，最多 ' + FILE_LIMIT_COUNT + ' 份；确认入库后将原文件归档。' : '支持 JPG、PNG、WebP、PDF，单个不超过 6 MB，最多 3 份。') + '</span></div>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="receipt-upload">' + icon(files.length ? 'plus' : 'upload', 15) + (files.length ? '继续上传' : '选择文件') + '</button>' +
    '</div>' +
    '<input type="file" id="receiptFiles" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" multiple hidden>' +
    (files.length ? '<div class="receipt-file-list">' + files.map(receiptDraftFileRow).join('') + '</div>' : '');
    var after = receiptDraftAfterStock();
    var manualSpecialties = allSpecialties();
    var specialtyValue2 = m ? (manualSpecialties.indexOf(d.specialty) !== -1 ? d.specialty : specialtyOf(m)) : '';
    var specialtyOptions2 = manualSpecialties.map(function (sp) {
      return '<option value="' + esc(sp) + '"' + (sp === specialtyValue2 ? ' selected' : '') + '>' + esc(sp) + '</option>';
    }).join('');
    var specialtyField = '<label class="field"><span class="field-label">专业归属 <span class="auto-mini">自动</span></span>' +
      '<select name="specialty"' + (m ? '' : ' disabled') + '>' + (m ? specialtyOptions2 : '<option value="">选择材料后自动归属</option>') + '</select>' +
      '<span class="field-hint">已按材料档案自动带出，可按本次实际用途调整。</span></label>';
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="receiptError" hidden></div>' +
        '<div class="issue-summary">' + icon('info', 16) + '<span>提交后将自动增加库存、生成入库流水，并把发货单原文件与入库单关联保存。发货单是入库必传凭证。</span></div>' +
        '<div class="receipt-form-title">01 发货单凭证 <b>*</b></div>' +
        uploadZone +
        '<div class="receipt-form-title">02 入库材料与到货信息</div>' +
        materialHtml +
        '<div class="form-grid">' +
          '<label class="field"><span class="field-label">实收数量' + (m ? '（' + esc(m.unit) + '）' : '') + ' <b>*</b></span><input id="receiptQty" name="qty" type="text" inputmode="decimal" autocomplete="off" placeholder="' + (m ? '请输入本次实收数量' : '请先选择材料') + '" value="' + esc(d.qty || '') + '"' + (m ? '' : ' disabled') + '></label>' +
          '<label class="field"><span class="field-label">品牌 / 厂牌</span><input name="brand" type="text" maxlength="30" autocomplete="off" placeholder="如：云岭 / 施耐德" value="' + esc(d.brand || '') + '"></label>' +
          specialtyField +
          '<label class="field"><span class="field-label">供应商 / 发货单位</span><input name="supplier" type="text" maxlength="40" autocomplete="off" placeholder="发货单上的供货单位" value="' + esc(d.supplier || '') + '"></label>' +
          '<label class="field"><span class="field-label">订单编号 <b>*</b></span><input name="orderNo" type="text" maxlength="40" autocomplete="off" placeholder="入库登记必填，如：WZCG-202604140038" value="' + esc(d.orderNo || '') + '"></label>' +
          '<label class="field"><span class="field-label">发货单号</span><input name="deliveryNo" type="text" maxlength="30" autocomplete="off" placeholder="如：FH-2026-1218-01" value="' + esc(d.deliveryNo || '') + '"></label>' +
          '<label class="field"><span class="field-label">到货日期</span><input name="deliveryDate" type="date" value="' + esc(d.deliveryDate || todayISO()) + '"></label>' +
          '<label class="field"><span class="field-label">材料批次号</span><input name="batch" type="text" maxlength="30" autocomplete="off" placeholder="如：YL-2026-1218" value="' + esc(d.batch || '') + '"></label>' +
          '<label class="field span-2"><span class="field-label">入库备注</span><input name="note" type="text" maxlength="80" autocomplete="off" placeholder="如：采购到货、项目现场退料" value="' + esc(d.note || '') + '"></label>' +
        '</div>' +
        '<div class="receipt-stock-preview"><span>' + icon('history', 15) + '入库后库存</span><strong id="receiptAfterStock">' + (m && after != null ? fmtQty(m.stock) + ' → ' + fmtQty(after) + ' ' + esc(m.unit) : '选择材料并填写数量后自动计算') + '</strong></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="cancel-receipt">取消</button><button type="submit" class="btn btn-primary">' + icon('bolt', 16) + '确认并自动入库</button></div>';
    return modalBackdrop(
      modalHead('发货单入库', '上传发货单并核对到货信息，确认后自动完成入库。') +
      '<form id="receiptForm" class="modal-form" novalidate>' + body + '</form>', 'wide');
  }
  function attachmentRow(att, receiptId) {
    var attName = String(att.name || '货单');
    var attType = String(att.type || '').toLowerCase();
    var isPdf = attType === 'application/pdf' || /\.pdf$/i.test(attName);
    var isImage = attType.indexOf('image/') === 0 || /\.(png|jpe?g|webp)$/i.test(attName);
    var isSheet = /\.xlsx?m?$/i.test(attName) || attType.indexOf('spreadsheetml') !== -1 || attType.indexOf('ms-excel') !== -1;
    var isWord = /\.docx$/i.test(attName) || attType.indexOf('wordprocessingml') !== -1;
    var kindText = isPdf ? 'PDF' : isImage ? '图片' : isSheet ? 'Excel 表格' : isWord ? 'Word 文档' : '文本资料';
    var iconName = isPdf || isSheet || isWord ? 'fileText' : isImage ? 'image' : 'fileText';
    var viewLabel = isPdf || isImage ? '查看发货单' : '查看资料';
    return '<div class="attachment-row">' +
      '<span class="attachment-row-icon">' + icon(iconName) + '</span>' +
      '<div class="attachment-row-copy"><strong>' + esc(attName) + '</strong><span>' + kindText + ' · ' + fmtFileSize(att.size) + (att.sample ? ' · 内置示例' : '') + '</span></div>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="preview-attachment" data-receipt-id="' + esc(receiptId) + '" data-attachment-id="' + esc(att.id) + '">' + icon('search', 14) + viewLabel + '</button>' +
    '</div>';
  }
  function renderReceiptViewModal(r) {
    var m = getMaterial(r.materialId) || { category: '', spec: '' };
    var cm = categoryMeta(m);
    var receiptSpecialty = r.specialty || specialtyOf(m);
    var attachments = r.attachments || [];
    var attHtml = attachments.length
      ? '<div class="attachment-list">' + attachments.map(function (att) { return attachmentRow(att, r.id); }).join('') + '</div>'
      : '<div class="low-alert">' + icon('alert', 16) + '<span>本入库单没有关联发货单附件。</span></div>';
    var body =
      '<div class="modal-body">' +
        '<div class="detail-purpose-head"><div><p class="detail-purpose-label">入库材料</p><h3 class="detail-purpose">' + esc(r.name) + '</h3></div><div class="detail-purpose-badges"><span class="badge status-completed">' + icon('checkCircle', 12) + '已自动入库</span>' + specialtyBadge(receiptSpecialty) + (r.source === 'ocr' ? '<span class="badge badge-soft">' + icon('fileText', 12) + '文档识别入库</span>' : '') + '</div></div>' +
        '<div class="stock-spotlight"><div><span class="stock-spotlight-label">本次入库数量</span><div class="stock-spotlight-main"><strong>+' + fmtQty(r.qty) + '</strong><small>' + esc(r.unit) + '</small></div></div>' +
          '<div class="stock-spotlight-side"><span>库存变化</span><strong>' + fmtQty(r.before) + ' → ' + fmtQty(r.after) + ' ' + esc(r.unit) + '</strong><span class="status">' + icon('checkCircle', 13) + '已自动写入库存台账</span></div></div>' +
        '<div class="detail-info-grid" style="margin-top:13px">' +
          '<div class="info-item"><div class="info-label">材料编码 / 规格</div><div class="info-value">' + esc(r.code) + ' · ' + esc(r.spec) + '</div></div>' +
          '<div class="info-item"><div class="info-label">专业归属</div><div class="info-value">' + specialtyBadge(receiptSpecialty) + '</div></div>' +
          '<div class="info-item"><div class="info-label">品牌 / 厂牌</div><div class="info-value">' + esc(r.brand || (m && m.brand) || '未登记') + '</div></div>' +
          '<div class="info-item"><div class="info-label">供应商 / 发货单位</div><div class="info-value">' + esc(r.supplier || '—') + '</div></div>' +
          '<div class="info-item"><div class="info-label">订单编号</div><div class="info-value">' + esc(r.orderNo || '未填写') + '</div></div>' +
          '<div class="info-item"><div class="info-label">发货单号</div><div class="info-value">' + esc(r.deliveryNo || '未填写') + '</div></div>' +
          '<div class="info-item"><div class="info-label">到货日期</div><div class="info-value">' + fmtDateOnly(r.deliveryDate) + '</div></div>' +
          '<div class="info-item"><div class="info-label">材料批次号</div><div class="info-value">' + esc(r.batch || '—') + '</div></div>' +
          '<div class="info-item"><div class="info-label">入库仓库</div><div class="info-value">' + esc(r.warehouseName || db.settings.warehouseName || '中心库') + '</div></div>' +
          '<div class="info-item"><div class="info-label">经办人</div><div class="info-value">' + esc(r.operatorName || '—') + '</div></div>' +
          '<div class="info-item"><div class="info-label">入库时间</div><div class="info-value">' + fmtDateTime(r.createdAt) + '</div></div>' +
          (r.note ? '<div class="info-item full"><div class="info-label">入库备注</div><div class="info-value">' + esc(r.note) + '</div></div>' : '') +
        '</div>' +
        '<div class="detail-section"><h4 class="detail-section-title">发货单附件 <span class="count">' + attachments.length + ' 份</span></h4>' + attHtml + '</div>' +
        '<div class="issue-summary" style="margin-top:14px">' + icon('shield', 16) + '<span>本入库单已自动完成：库存增加 ' + fmtQty(r.qty) + ' ' + esc(r.unit) + '，归属 ' + esc(receiptSpecialty) + '，并生成入库流水；无需再次审核或手工记账。</span></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="open-material" data-id="' + esc(r.materialId) + '">' + icon('boxes', 16) + '查看材料台账</button><button type="button" class="btn btn-danger" data-action="confirm-delete-receipt" data-id="' + esc(r.id) + '">' + icon('trash', 16) + '误传？删除入库单</button><button type="button" class="btn btn-primary" data-action="close-modal">完成</button></div>';
    return modalBackdrop(modalHead('入库单详情', '<span class="mono">' + esc(r.receiptNo) + '</span> · ' + fmtDateTime(r.createdAt) + ' 自动入库') + body, 'wide');
  }

  function renderAttachmentModal(m) {
    var meta = m.meta || {};
    var metaName = String(meta.name || '单据');
    var metaType = String(meta.type || '').toLowerCase();
    var isPdf = metaType === 'application/pdf' || /\.pdf$/i.test(metaName);
    var isImage = metaType.indexOf('image/') === 0 || /\.(png|jpe?g|webp)$/i.test(metaName);
    var preview = isPdf
      ? '<iframe class="attachment-frame" src="' + esc(m.url) + '" title="发货单 PDF 预览"></iframe>'
      : isImage
        ? '<img class="attachment-image" src="' + esc(m.url) + '" alt="' + esc(metaName) + '">'
        : '<div class="attachment-file-preview">' + icon('fileText', 46) + '<strong>' + esc(metaName) + '</strong><span>' + (/\.xlsx?m?$/i.test(metaName) ? 'Excel 表格' : /\.docx$/i.test(metaName) ? 'Word 文档' : '文本资料') + ' · ' + fmtFileSize(meta.size) + '</span><p>该格式不在应用内直接渲染，请下载原文件或在新窗口中使用对应软件打开。</p></div>';
    return modalBackdrop(
      modalHead(isPdf || isImage ? '发货单预览' : '原始资料', '<span class="mono">' + esc(metaName) + '</span> · ' + fmtFileSize(meta.size)) +
      '<div class="modal-body"><div class="attachment-preview">' + preview + '</div></div>' +
      '<div class="modal-foot"><a class="btn btn-secondary" href="' + esc(m.url) + '" target="_blank" rel="noopener">' + icon('arrowUpRight', 16) + '新窗口打开</a><a class="btn btn-secondary" href="' + esc(m.url) + '" download="' + esc(meta.name || '发货单') + '">' + icon('download', 16) + '下载原文件</a><button type="button" class="btn btn-primary" data-action="close-modal">关闭</button></div>',
      'wide');
  }

  /* ---------- 发料弹层 ---------- */
  function renderIssueModal(r) {
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var initialCount = 0;
    var rows = r.items.map(function (it, idx) {
      var m = getMaterial(it.materialId);
      var remaining = remainingQty(it);
      var stock = m ? Math.max(0, Number(m.stock) || 0) : 0;
      var full = remaining <= 0;
      var defQty = Math.min(remaining, stock);
      if (defQty > 0) initialCount += 1;
      return '<div class="issue-edit-item' + (full ? ' full' : '') + '">' +
        '<div class="issue-edit-head">' +
          '<div><h3 class="issue-edit-name">' + esc(it.name) + '</h3><div class="issue-edit-spec">' + esc(it.spec) + ' · ' + esc(it.code) + '</div></div>' +
          '<label class="issue-edit-qty"><span class="field-label">本次实发（' + esc(it.unit) + '）</span><input type="text" inputmode="decimal" autocomplete="off" class="issue-qty" data-material-id="' + esc(it.materialId) + '" value="' + (full ? '0' : esc(fmtQty(defQty))) + '" aria-label="' + esc(it.name) + '本次实发数量"' + (full ? ' disabled' : '') + '></label>' +
        '</div>' +
        '<div class="issue-edit-meta"><span>已发 <b>' + fmtQty(it.qtyIssued) + '</b> / 批准 <b>' + fmtQty(it.qtyApproved) + '</b> ' + esc(it.unit) + '</span><span>待发 <b>' + fmtQty(remaining) + '</b></span><span>库存 <b>' + fmtQty(stock) + '</b></span>' +
          (stock < remaining ? '<span class="warn">库存不足，最多可发 ' + fmtQty(stock) + ' ' + esc(it.unit) + '</span>' : '') +
        '</div>' +
      '</div>';
    }).join('');
    var body =
      '<div class="modal-body">' +
        '<div class="form-error" id="issueError" hidden></div>' +
        '<div class="issue-summary">' + icon('info', 16) + '<span>请核对实物规格与数量。本次实发数量提交后将立即扣减库存，并写入领料单流转记录。</span></div>' +
        '<div class="review-intro"><strong>' + esc(r.purpose) + '</strong><span>' + esc(project.shortName) + ' · ' + esc(r.usePart) + ' · ' + esc(applicant.name) + ' · 期望 ' + fmtDateOnly(r.needDate) + ' 前领用</span></div>' +
        '<div class="issue-edit-list">' + rows + '</div>' +
        '<label class="field" style="margin-top:13px"><span class="field-label">发料备注（选填）</span><input id="issueNote" type="text" maxlength="100" autocomplete="off" placeholder="如：分批发料原因、领料人已当面清点等"></label>' +
        '<div class="issue-total-bar"><span>本次实发 <strong id="issueSelectedCount">' + initialCount + ' 项</strong></span><span>发料人：' + esc(getCurrentUser().name) + '</span></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + icon('checkCircle', 16) + '确认发料</button></div>';
    return modalBackdrop(
      modalHead(r.status === 'partial' ? '继续发料' : '发料出库', '<span class="mono">' + esc(r.requestNo) + '</span> · ' + esc(project.shortName)) +
      '<form id="issueForm" class="modal-form" data-id="' + esc(r.id) + '">' + body + '</form>', 'wide');
  }
  function updateIssueCount() {
    var label = $('#issueSelectedCount');
    if (!label) return;
    var count = 0;
    $all('#issueForm .issue-qty').forEach(function (input) {
      if (input.disabled) return;
      var n = parseNum(input.value);
      if (isFinite(n) && n > 0) count += 1;
    });
    label.textContent = count + ' 项';
  }

  /* ---------- 提醒与帮助 ---------- */
  function renderNotificationsModal() {
    var low = lowStockMaterials();
    var c = taskCounts();
    var pending = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'pending'; })).slice(0, 3);
    var queue = sortReviewQueue(requestsInCurrentProject().filter(function (r) { return r.status === 'approved' || r.status === 'partial'; })).slice(0, 3);
    var groups = '';
    if (low.length) {
      groups += '<div class="notif-group"><h3 class="notif-group-title">' + icon('alert', 14) + '库存预警 · ' + low.length + '</h3>' +
        low.slice(0, 4).map(function (m) {
          return '<button type="button" class="notif-item" data-action="open-material" data-id="' + esc(m.id) + '">' +
            '<span class="notif-item-icon tone-red">' + icon(categoryMeta(m).icon, 16) + '</span>' +
            '<span class="notif-item-copy"><span class="notif-item-title">' + esc(m.name) + '</span><span class="notif-item-sub">' + esc(m.code) + ' · 库存 ' + fmtQty(m.stock) + ' ' + esc(m.unit) + ' / 安全库存 ' + fmtQty(m.safetyStock) + ' ' + esc(m.unit) + '</span></span>' + icon('chevronRight', 16) +
          '</button>';
        }).join('') + '</div>';
    }
    if (pending.length) {
      groups += '<div class="notif-group"><h3 class="notif-group-title">' + icon('approval', 14) + '待审批 · ' + c.pending + '</h3>' +
        pending.map(function (r) {
          return '<button type="button" class="notif-item" data-action="open-request" data-id="' + esc(r.id) + '">' +
            '<span class="notif-item-icon tone-amber">' + icon('clipboard', 16) + '</span>' +
            '<span class="notif-item-copy"><span class="notif-item-title">' + esc(r.purpose) + '</span><span class="notif-item-sub">' + esc(r.requestNo) + ' · ' + esc(getUser(r.applicantId).name) + ' 提交 · ' + relativeTime(r.createdAt) + '</span></span>' + icon('chevronRight', 16) +
          '</button>';
        }).join('') + '</div>';
    }
    if (queue.length) {
      groups += '<div class="notif-group"><h3 class="notif-group-title">' + icon('truck', 14) + '待发料 · ' + c.queue + '</h3>' +
        queue.map(function (r) {
          return '<button type="button" class="notif-item" data-action="open-request" data-id="' + esc(r.id) + '">' +
            '<span class="notif-item-icon tone-blue">' + icon('truck', 16) + '</span>' +
            '<span class="notif-item-copy"><span class="notif-item-title">' + esc(r.purpose) + '</span><span class="notif-item-sub">' + esc(r.requestNo) + ' · ' + esc(r.usePart) + ' · ' + esc(STATUS_META[r.status].label) + '</span></span>' + icon('chevronRight', 16) +
          '</button>';
        }).join('') + '</div>';
    }
    if (!groups) groups = emptyState('checkCircle', '暂时没有新的提醒', '库存充足，当前项目也没有待处理和待发料的单据。', '', true);
    return modalBackdrop(modalHead('消息提醒', '库存预警与当前项目的待办事项。') + '<div class="modal-body">' + groups + '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div>');
  }
  function renderHelpModal() {
    var steps = [
      ['提交领料申请', '由申请人填写领用项目、使用部位、施工用途并添加材料。提交前可调整每项数量，提交后生成「待审批」单据。'],
      ['项目技术负责人审批', '切换到审批人李强，在「审批中心」核对用途与数量，同意或填写原因驳回。通过后单据自动进入待发料队列。'],
      ['上传发货单并自动入库', '切换到仓管员王敏，进入「入库管理」点击上传发货单。选择到货材料并填写实收数量，发货单为必传凭证；确认后自动增加库存、生成入库流水并保存发货单原件。'],
      ['仓库核对并发料', '切换到仓管员王敏，在「发料作业」核对库存后填写本次实发数量。确认后自动扣减库存并生成出库流水；库存不足时可部分发料。'],
      ['查询、导出与打印', '在「领料记录」搜索、按状态筛选并导出 CSV；打开任意单据详情可打印申请单或出库单。部分发料可继续补发直至完成。']
    ];
    return modalBackdrop(
      modalHead('使用指南', '演示版包含申请、审批、发货单入库、发料、库存与记录的全流程。') +
      '<div class="modal-body">' +
        '<p class="help-lead">「机电云仓」面向机电施工单位仓库的日常领料场景，移动端与桌面端自适应，所有数据保存在当前浏览器。</p>' +
        '<div class="help-steps">' + steps.map(function (s, i) {
          return '<div class="help-step"><span class="help-step-num">' + (i + 1) + '</span><div><strong>' + s[0] + '</strong><p>' + s[1] + '</p></div></div>';
        }).join('') + '</div>' +
        '<div class="help-tip">' + icon('info', 15) + '<span>「我的」页面可在申请人、审批人、仓管员之间切换身份体验完整演示流程。请定期使用「备份数据」导出 JSON 文件（包含入库单及发货单附件），避免清理浏览器数据造成丢失。</span></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">知道了</button></div>');
  }
  function renderInstallHelpModal() {
    var fileMode = location.protocol === 'file:';
    return modalBackdrop(
      modalHead('安装到桌面 / 手机', '安装后可以像原生 APP 一样从桌面或主屏幕独立打开。') +
      '<div class="modal-body">' +
        (fileMode ? '<div class="help-tip" style="margin:0 0 13px">' + icon('alert', 15) + '<span>当前通过本地文件（file://）打开。请先双击应用文件夹中的「启动应用.bat」，再用 Edge 或 Chrome 打开提示的本地地址，才能使用安装与离线缓存功能。</span></div>' : '') +
        '<ol class="install-steps">' +
          '<li><strong>启动本地服务：</strong>双击「启动应用.bat」，或用命令行执行 <span class="mono">node server.mjs</span>，浏览器会自动打开 <span class="mono">http://127.0.0.1:4173</span>。</li>' +
          '<li><strong>Edge / Chrome 电脑端：</strong>点击地址栏右侧的安装图标；或打开浏览器菜单 →「应用」→「将此站点作为应用安装」。</li>' +
          '<li><strong>Android：</strong>在 Chrome 菜单中点击「添加到主屏幕」或「安装应用」。</li>' +
          '<li><strong>iPhone / iPad：</strong>在 Safari 中点击「分享」→「添加到主屏幕」。</li>' +
        '</ol>' +
        '<div class="help-tip">' + icon('shield', 15) + '<span>本应用不上传任何数据；安装后的离线缓存与本地业务数据均保存在当前设备。若正在无痕窗口中，安装提示可能不可用。</span></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div>');
  }

  /* ---------- 确认弹层 ---------- */
  function renderConfirm() {
    var root = $('#confirmRoot');
    if (!root) return;
    var c = state.confirm;
    if (!c) { root.innerHTML = ''; return; }
    var iconName = c.icon || 'info';
    var preview = c.previewUser ? '<div class="role-switch-preview">' + userAvatar(c.previewUser) +
      '<div><strong>' + esc(c.previewUser.name) + ' · ' + roleLabel(c.previewUser.role) + '</strong><span>' + esc(c.previewUser.title) + ' · ' + esc(c.previewUser.team) + '</span></div></div>' : '';
    root.innerHTML = '<div class="confirm-backdrop" data-action="confirm-backdrop">' +
      '<div class="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle">' +
        '<span class="confirm-icon ' + (c.tone === 'danger' ? 'danger' : '') + '">' + icon(iconName, 23) + '</span>' +
        '<h2 class="confirm-title" id="confirmTitle">' + esc(c.title || '请确认') + '</h2>' +
        '<p class="confirm-text">' + esc(c.message || '').replace(/\n/g, '<br>') + '</p>' + preview +
        '<div class="confirm-actions">' +
          '<button type="button" class="btn btn-secondary" data-action="close-confirm">' + esc(c.cancelText || '取消') + '</button>' +
          '<button type="button" class="btn ' + (c.tone === 'danger' ? 'btn-danger-solid' : 'btn-primary') + '" data-action="confirm-ok">' + esc(c.confirmText || '确认') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
    setTimeout(function () {
      var btn = root.querySelector('[data-action="close-confirm"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ } }
    }, 30);
  }
  function openConfirm(cfg) {
    state.confirm = cfg || {};
    document.body.classList.add('modal-open');
    renderConfirm();
  }
  function closeConfirm() {
    state.confirm = null;
    var root = $('#confirmRoot');
    if (root) root.innerHTML = '';
    if (!state.modal) document.body.classList.remove('modal-open');
  }
  function handleConfirmOk() {
    var c = state.confirm;
    if (!c) return;
    closeConfirm();
    if (typeof c.onConfirm === 'function') {
      try {
        var result = c.onConfirm();
        if (result && typeof result.then === 'function') {
          result.catch(function (err) {
            if (window.console && console.error) console.error(err);
            toast((err && err.message) ? err.message : '操作失败，请重试', 'error');
          });
        }
      } catch (err) {
        if (window.console && console.error) console.error(err);
        toast('操作失败，请重试', 'error');
      }
    }
  }

  /* ---------- 角色与业务入口 ---------- */
  function setRole(role) {
    if (!getUserByRole(role)) return;
    if (db.currentRole === role) return;
    db.currentRole = role;
    saveDb();
    renderAll();
    toast('已切换为' + roleLabel(role) + ' · ' + getCurrentUser().name, 'info');
  }
  function withRole(role, fn) {
    if (getCurrentUser().role === role) { if (typeof fn === 'function') fn(); return; }
    var target = getUserByRole(role);
    if (!target) return;
    openConfirm({
      title: '切换为' + roleLabel(role) + '身份？',
      message: '此操作需由' + roleLabel(role) + '（' + target.name + ' · ' + target.title + '）完成。演示版可在本机切换岗位，切换后将直接继续本次操作。',
      confirmText: '切换并继续',
      tone: 'primary',
      icon: 'lock',
      previewUser: target,
      onConfirm: function () {
        db.currentRole = role;
        saveDb();
        renderAll();
        toast('已切换为' + roleLabel(role) + ' · ' + target.name, 'info');
        if (typeof fn === 'function') fn();
      }
    });
  }
  function openRequest(id) { openModal({ type: 'request', id: id }); }
  function openMaterial(id) { openModal({ type: 'material', id: id }); }
  function openReceiptView(id) {
    var receipt = getReceipt(id);
    if (!receipt) { toast('未找到该入库单', 'warn'); return; }
    openModal({ type: 'receiptView', id: id });
  }
  function openReviewModal(id, decision) {
    var r = getRequest(id);
    if (!r) return;
    if (r.status !== 'pending') { toast('该申请已处理，无需重复审批', 'info'); return; }
    openModal({ type: 'review', id: id, decision: decision === 'reject' ? 'reject' : 'approve' });
  }
  function openIssueModal(id) {
    var r = getRequest(id);
    if (!r) return;
    if (r.status !== 'approved' && r.status !== 'partial') { toast('该领料单当前不可发料', 'info'); return; }
    openModal({ type: 'issue', id: id });
  }
  function openStockIn(id) { openReceiptForm(id); }
  function openStockAdjust(id) { openModal({ type: 'stockAdjust', id: id }); }

  function addDraftMaterial(id) {
    var m = getMaterial(id);
    if (!m || !state.newDraft) return;
    if (state.newDraft.items.some(function (row) { return row.materialId === id; })) { toast('该材料已在领用清单中', 'info'); return; }
    if (Number(m.stock) <= 0) { toast('该材料当前没有库存', 'warn'); return; }
    state.newDraft.items.push({ materialId: id, qty: 1 });
    closeModal();
    renderPage();
    toast('已添加：' + m.name + '，请填写领用数量', 'success');
  }
  function setDraftQty(id, qty) {
    if (!state.newDraft) return;
    var row = state.newDraft.items.filter(function (it) { return it.materialId === id; })[0];
    if (row) row.qty = qty;
  }
  function bumpCartQty(id, dir) {
    var m = getMaterial(id);
    var row = state.newDraft && state.newDraft.items.filter(function (it) { return it.materialId === id; })[0];
    if (!m || !row) return;
    var current = Number(row.qty) || 0;
    if (dir > 0) {
      if (current >= m.stock) { toast('已达到当前库存上限（' + fmtQty(m.stock) + ' ' + m.unit + '）', 'warn'); return; }
      row.qty = round2(Math.min(m.stock, current + 1));
    } else {
      if (current <= 0.01) { toast('数量必须大于 0，如需移除请点击删除', 'info'); return; }
      row.qty = round2(Math.max(0.01, current - 1));
    }
    renderPage();
  }
  function commitCartQty(input) {
    var id = input.dataset.cartQty;
    var m = getMaterial(id);
    var row = state.newDraft && state.newDraft.items.filter(function (it) { return it.materialId === id; })[0];
    if (!m || !row) return;
    var num = parseNum(input.value);
    if (!isFinite(num) || num <= 0) {
      toast('领用数量必须大于 0', 'error');
      renderPage();
      return;
    }
    num = round2(num);
    if (num > m.stock) {
      toast('「' + m.name + '」当前库存仅 ' + fmtQty(m.stock) + ' ' + m.unit + '，请调整数量', 'warn');
      renderPage();
      return;
    }
    row.qty = num;
    renderPage();
  }
  function removeDraftMaterial(id) {
    if (!state.newDraft) return;
    state.newDraft.items = state.newDraft.items.filter(function (it) { return it.materialId !== id; });
    renderPage();
  }
  function resetDraft() {
    state.newDraft = makeNewDraft(db.currentProjectId);
  }
  function resetUiFilters() {
    state.inventoryQuery = '';
    state.inventoryCategory = '全部';
    state.inventoryOnlyLow = false;
    state.recordsQuery = '';
    state.recordsStatus = 'all';
    state.recordsScope = 'current';
    state.pickerQuery = '';
    state.inboundSpecialty = '全部';
  }
  function handleReceiptFiles(fileList) {
    if (!state.receiptDraft) state.receiptDraft = makeReceiptDraft();
    var d = state.receiptDraft;
    var files = Array.prototype.slice.call(fileList || []);
    var messages = [];
    files.forEach(function (file) {
      if (d.files.length >= FILE_LIMIT_COUNT) {
        messages.push('每张入库单最多上传 ' + FILE_LIMIT_COUNT + ' 份发货单');
        return;
      }
      if (!isAllowedAttachment(file)) {
        messages.push('「' + file.name + '」格式不支持，仅支持 JPG、PNG、WebP、PDF');
        return;
      }
      if (file.size <= 0) {
        messages.push('「' + file.name + '」是空文件，请重新选择');
        return;
      }
      if (file.size > FILE_LIMIT_BYTES) {
        messages.push('「' + file.name + '」超过 6 MB，请压缩后重新选择');
        return;
      }
      if (d.files.some(function (f) { return f.name === file.name && f.size === file.size; })) {
        messages.push('「' + file.name + '」已在发货单列表中');
        return;
      }
      d.files.push({ key: uid('file'), file: file, name: file.name, size: file.size, type: attachmentMime(file), url: URL.createObjectURL(file) });
    });
    if (messages.length) toast(messages[0], 'error');
    renderModal();
  }
  function removeReceiptFile(key) {
    if (!state.receiptDraft) return;
    var removed = null;
    state.receiptDraft.files = state.receiptDraft.files.filter(function (f) {
      if (f.key === key) { removed = f; return false; }
      return true;
    });
    if (removed && removed.url) { try { URL.revokeObjectURL(removed.url); } catch (err) { /* 忽略 */ } }
    renderModal();
  }
  async function previewAttachment(receiptId, attachmentId) {
    var receipt = getReceipt(receiptId);
    if (!receipt) return;
    var att = (receipt.attachments || []).filter(function (a) { return a.id === attachmentId; })[0];
    if (!att) return;
    if (att.src) {
      openModal({ type: 'attachment', meta: att, url: att.src });
      return;
    }
    try {
      var record = await getAttachmentRecord(att.id);
      if (!record || !record.blob) {
        toast('发货单原文件不在本机，可能来自未包含附件的旧备份', 'warn');
        return;
      }
      var objectUrl = URL.createObjectURL(record.blob);
      openModal({ type: 'attachment', meta: att, url: objectUrl, objectUrl: objectUrl });
    } catch (err) {
      toast('读取发货单失败：' + ((err && err.message) || '请检查浏览器附件存储权限'), 'error');
    }
  }
  function navigate(route) {
    if (ROUTES.indexOf(route) === -1) route = 'home';
    if (location.hash === '#' + route) {
      state.route = route;
      closeConfirm();
      closeModal();
      window.scrollTo(0, 0);
      renderAll();
    } else {
      location.hash = route;
    }
  }

  /* ---------- 提交：新建申请 ---------- */
  function submitNewRequest() {
    if (getCurrentUser().role !== 'applicant') {
      withRole('applicant', submitNewRequest);
      return;
    }
    var form = $('#newRequestForm');
    if (!form || !state.newDraft) return;
    clearFormError(form);
    var d = state.newDraft;
    ['projectId', 'usePart', 'purpose', 'team', 'needDate', 'remark'].forEach(function (name) {
      var field = form.elements[name];
      if (field) d[name] = field.value;
    });
    var project = db.projects.filter(function (p) { return p.id === d.projectId; })[0];
    if (!project) { showFormError(form, '请选择领用项目'); return; }
    if (!d.usePart || d.usePart.trim().length < 2) { showFormError(form, '请填写具体的使用部位（至少 2 个字）'); return; }
    if (!d.purpose || d.purpose.trim().length < 2) { showFormError(form, '请填写用途或施工内容（至少 2 个字）'); return; }
    if (!d.needDate) { showFormError(form, '请选择期望领用日期'); return; }
    if (d.needDate < todayISO()) { showFormError(form, '期望领用日期不能早于今天'); return; }
    if (!d.items.length) { showFormError(form, '请至少添加一项领用材料'); return; }
    for (var i = 0; i < d.items.length; i++) {
      var row = d.items[i];
      var m = getMaterial(row.materialId);
      if (!m) { showFormError(form, '领用清单中有材料已不存在，请移除后重试'); return; }
      var qty = parseNum(row.qty);
      if (!isFinite(qty) || qty <= 0) { showFormError(form, '「' + m.name + '」的领用数量必须大于 0'); return; }
      qty = round2(qty);
      if (qty > m.stock) { showFormError(form, '「' + m.name + '」当前库存仅 ' + fmtQty(m.stock) + ' ' + m.unit + '，请核减后重试'); return; }
      row.qty = qty;
    }
    var now = new Date(), nowStr = now.toISOString();
    var user = getCurrentUser();
    var request = {
      id: uid('req'),
      requestNo: nextRequestNo(now),
      projectId: d.projectId,
      applicantId: user.id,
      team: (d.team || user.team || '').trim(),
      usePart: d.usePart.trim(),
      purpose: d.purpose.trim(),
      urgency: d.urgency === 'urgent' ? 'urgent' : 'normal',
      needDate: d.needDate,
      remark: (d.remark || '').trim(),
      createdAt: nowStr,
      status: 'pending',
      items: d.items.map(function (row) {
        var m = getMaterial(row.materialId);
        return {
          materialId: m.id, code: m.code, name: m.name, spec: m.spec, unit: m.unit, unitPrice: m.price,
          qtyRequested: round2(row.qty), qtyApproved: null, qtyIssued: 0
        };
      }),
      approval: null,
      issues: [],
      timeline: [{ type: 'submitted', label: '提交领料申请', at: nowStr, byId: user.id, by: user.name, note: '等待项目技术负责人审批' }],
      updatedAt: nowStr
    };
    db.requests.unshift(request);
    db.currentProjectId = d.projectId;
    saveDb();
    state.newDraft = makeNewDraft(db.currentProjectId);
    state.recordsScope = 'current';
    state.recordsStatus = 'all';
    state.recordsQuery = '';
    toast('领料申请已提交，等待审批', 'success');
    navigate('records');
  }

  /* ---------- 审批 / 撤回 / 发料 / 库存 ---------- */
  function submitReview(form) {
    if (getCurrentUser().role !== 'approver') { toast('仅审批人可处理审批', 'warn'); return; }
    var r = getRequest(form.dataset.id);
    if (!r) { toast('未找到该领料单', 'warn'); return; }
    if (r.status !== 'pending') { toast('该申请已处理，无需重复审批', 'info'); return; }
    var decision = form.dataset.decision === 'reject' ? 'reject' : 'approve';
    var textarea = $('#reviewComment', form);
    var comment = textarea ? textarea.value.trim() : '';
    clearFormError(form);
    if (decision === 'reject' && comment.length < 2) {
      showFormError(form, '请填写明确的驳回原因（至少 2 个字）');
      if (textarea) textarea.focus();
      return;
    }
    if (!comment) comment = '同意领用。';
    var now = new Date().toISOString();
    var user = getCurrentUser();
    var approved = decision === 'approve';
    r.approval = { result: approved ? 'approved' : 'rejected', byId: user.id, byName: user.name, at: now, comment: comment };
    r.status = approved ? 'approved' : 'rejected';
    if (approved) {
      r.items.forEach(function (it) { if (it.qtyApproved == null) it.qtyApproved = it.qtyRequested; });
      r.timeline.push({ type: 'approved', label: '审批通过', at: now, byId: user.id, by: user.name, note: comment });
    } else {
      r.timeline.push({ type: 'rejected', label: '审批驳回', at: now, byId: user.id, by: user.name, note: comment });
    }
    r.updatedAt = now;
    saveDb();
    state.modal = { type: 'request', id: r.id };
    renderAll();
    toast(approved ? '审批已通过，已转入待发料' : '申请已驳回', approved ? 'success' : 'info');
  }
  function openCancelRequest(id) {
    var r = getRequest(id);
    if (!r || r.status !== 'pending') { toast('该申请当前无法撤回', 'info'); return; }
    var me = getCurrentUser();
    if (me.role !== 'applicant' || r.applicantId !== me.id) { toast('只能撤回本人提交的待审批申请', 'warn'); return; }
    openConfirm({
      title: '撤回这张领料申请？', message: '撤回后，' + r.requestNo + ' 将不再进入审批流程，状态变为“已取消”。\n如需领用，可以重新填写并提交。',
      tone: 'danger', icon: 'alert', confirmText: '确认撤回',
      onConfirm: function () {
        var now = isoNow();
        r.status = 'cancelled';
        r.updatedAt = now;
        r.timeline.push({ type: 'cancelled', label: '申请人撤回', at: now, byId: me.id, by: me.name, note: '申请人主动撤回申请' });
        saveDb();
        renderAll();
        toast('申请已撤回', 'info');
      }
    });
  }
  function addMovement(entry) {
    var m = getMaterial(entry.materialId);
    if (!m) return null;
    var mv = {
      id: uid('mv'),
      type: entry.type,
      materialId: m.id,
      code: m.code, name: m.name, spec: m.spec, unit: m.unit,
      specialty: entry.specialty || specialtyOf(m),
      brand: entry.brand || m.brand || '',
      qty: entry.qty,
      delta: entry.delta,
      before: entry.before, after: entry.after,
      at: entry.at || isoNow(),
      byId: entry.byId, byName: entry.byName,
      partner: entry.partner || '', batch: entry.batch || '',
      note: entry.note || '',
      requestId: entry.requestId || null,
      requestNo: entry.requestNo || null,
      receiptId: entry.receiptId || null,
      receiptNo: entry.receiptNo || null
    };
    db.movements.push(mv);
    return mv;
  }
  async function submitReceipt(form) {
    if (getCurrentUser().role !== 'warehouse') { showFormError(form, '仅仓管员可办理发货单入库'); return; }
    var d = state.receiptDraft;
    if (!d) { showFormError(form, '入库单草稿已失效，请重新新建'); return; }
    clearFormError(form);
    // 从表单读取最新输入，避免浏览器自动填充或按键尚未失焦造成遗漏
    ['qty', 'supplier', 'brand', 'specialty', 'orderNo', 'deliveryNo', 'deliveryDate', 'batch', 'note'].forEach(function (name) {
      var field = form.elements[name];
      if (field) d[name] = field.value;
    });
    var m = d.materialId ? getMaterial(d.materialId) : null;
    if (!m) { showFormError(form, '请先选择本次入库的材料'); return; }
    var specialty = allSpecialties().indexOf(d.specialty) !== -1 ? d.specialty : specialtyOf(m);
    d.specialty = specialty;
    if (!d.files || !d.files.length) { showFormError(form, '请上传发货单后再完成入库（必填）'); return; }
    var qty = parseNum(d.qty);
    if (!isFinite(qty) || qty <= 0) { showFormError(form, '请输入大于 0 的实收数量'); var qInput = $('#receiptQty'); if (qInput) qInput.focus(); return; }
    if (Math.abs(qty - round2(qty)) > 1e-9) { showFormError(form, '实收数量最多保留两位小数'); var qInput2 = $('#receiptQty'); if (qInput2) qInput2.focus(); return; }
    qty = round2(qty);
    var orderNo = (d.orderNo || '').trim();
    if (!orderNo) { showFormError(form, '请填写订单编号（入库登记必填）'); var oInput = form.elements.orderNo; if (oInput) oInput.focus(); return; }
    var now = new Date(), nowIso = now.toISOString();
    var user = getCurrentUser();
    var receiptId = uid('rcpt');
    var attachments = [];
    try {
      for (var i = 0; i < d.files.length; i++) {
        var f = d.files[i];
        var fileId = uid('att');
        await putAttachmentRecord({ id: fileId, name: f.name, type: f.type, size: f.size, blob: f.file, uploadedAt: nowIso });
        attachments.push({ id: fileId, name: f.name, type: f.type, size: f.size, uploadedAt: nowIso });
      }
    } catch (err) {
      showFormError(form, '发货单附件保存失败，本次未入库：' + ((err && err.message) || '请检查浏览器存储空间'));
      return;
    }
    var before = Number(m.stock) || 0;
    var after = round2(before + qty);
    m.stock = after;
    m.updatedAt = nowIso;
    var supplier = (d.supplier || '').trim() || m.supplier || '未填写';
    var brand = (d.brand || '').trim() || m.brand || '';
    if (!m.brand && brand) m.brand = brand;
    var batch = (d.batch || '').trim() || '—';
    var note = (d.note || '').trim() || '发货单到货入库';
    var deliveryNo = (d.deliveryNo || '').trim();
    var deliveryDate = d.deliveryDate || todayISO();
    var receipt = {
          projectId: db.currentProjectId,
      id: receiptId,
      receiptNo: nextReceiptNo(now),
      materialId: m.id, code: m.code, name: m.name, spec: m.spec, unit: m.unit,
      brand: brand, specialty: specialty,
      qty: qty, before: before, after: after,
      supplier: supplier, orderNo: orderNo, deliveryNo: deliveryNo, deliveryDate: deliveryDate,
      batch: batch, note: note,
      createdAt: nowIso, operatorId: user.id, operatorName: user.name,
      warehouseName: db.settings.warehouseName || '中心库',
      attachments: attachments, status: 'completed'
    };
    var mv = addMovement({ type: 'in', materialId: m.id, qty: qty, before: before, after: after, at: nowIso, byId: user.id, byName: user.name, partner: supplier, batch: batch, note: note, receiptId: receiptId, receiptNo: receipt.receiptNo, specialty: specialty, brand: brand });
    receipt.movementId = mv ? mv.id : null;
    if (!Array.isArray(db.receipts)) db.receipts = [];
    db.receipts.unshift(receipt);
    saveDb();
    disposeReceiptDraft();
    state.modal = { type: 'receiptView', id: receipt.id };
    state.inboundSpecialty = '全部';
    renderAll();
    toast('入库完成：' + m.name + ' +' + fmtQty(qty) + ' ' + m.unit + ' · 归属' + specialty, 'success');
  }
  function submitIssue(form) {
    if (getCurrentUser().role !== 'warehouse') { showFormError(form, '仅仓管员可办理发料'); return; }
    var r = getRequest(form.dataset.id);
    if (!r || (r.status !== 'approved' && r.status !== 'partial')) { showFormError(form, '该领料单当前不可发料'); return; }
    clearFormError(form);
    var inputs = $all('.issue-qty', form);
    var chosen = [];
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      if (input.disabled) continue;
      var it = r.items.filter(function (x) { return x.materialId === input.dataset.materialId; })[0];
      if (!it) continue;
      var raw = String(input.value == null ? '' : input.value).trim();
      var qty = raw === '' ? 0 : parseNum(raw);
      if (!isFinite(qty) || qty < 0) { showFormError(form, '「' + it.name + '」的实发数量格式不正确'); return; }
      if (Math.abs(qty - round2(qty)) > 1e-9) { showFormError(form, '「' + it.name + '」的实发数量最多保留两位小数'); return; }
      qty = round2(qty);
      var remaining = remainingQty(it);
      if (qty > remaining + 1e-9) { showFormError(form, '「' + it.name + '」本次实发不能超过待发数量 ' + fmtQty(remaining) + ' ' + it.unit); return; }
      var m = getMaterial(it.materialId);
      if (!m) { showFormError(form, '材料档案不存在，请刷新后重试'); return; }
      if (qty > Number(m.stock) + 1e-9) { showFormError(form, '「' + m.name + '」库存仅剩 ' + fmtQty(m.stock) + ' ' + m.unit + '，请调整本次实发数量'); return; }
      if (qty > 0) chosen.push({ it: it, material: m, qty: qty });
    }
    if (!chosen.length) { showFormError(form, '请至少填写一项大于 0 的实发数量'); return; }
    var now = isoNow();
    var user = getCurrentUser();
    var noteInput = $('#issueNote', form);
    var note = noteInput ? noteInput.value.trim() : '';
    if (!note) note = '按实际核对数量发放。';
    chosen.forEach(function (row) {
      var before = Number(row.material.stock) || 0;
      var after = round2(before - row.qty);
      row.material.stock = Math.max(0, after);
      row.material.updatedAt = now;
      row.it.qtyIssued = round2((Number(row.it.qtyIssued) || 0) + row.qty);
      addMovement({
        type: 'out', materialId: row.material.id, qty: row.qty, before: before, after: row.material.stock,
        at: now, byId: user.id, byName: user.name, partner: '', batch: '',
        note: '领料单 ' + r.requestNo + ' 发料出库', requestId: r.id, requestNo: r.requestNo
      });
    });
    var allDone = r.items.every(function (it) { return it.qtyApproved != null && it.qtyIssued + 1e-9 >= it.qtyApproved; });
    r.issues.push({
      id: uid('iss'), byId: user.id, byName: user.name, at: now, note: note,
      items: chosen.map(function (row) {
        return { materialId: row.it.materialId, code: row.it.code, name: row.it.name, spec: row.it.spec, unit: row.it.unit, qty: row.qty };
      })
    });
    r.status = allDone ? 'completed' : 'partial';
    r.updatedAt = now;
    r.timeline.push({ type: 'issued', label: allDone ? '发料完成' : '部分发料', at: now, byId: user.id, by: user.name, note: note });
    saveDb();
    closeModal();
    renderAll();
    toast(allDone ? '发料完成，库存已自动扣减' : '已部分发料，剩余数量待补发', allDone ? 'success' : 'info');
  }
  function submitStockIn(form) {
    showFormError(form, '入库必须上传发货单，请使用“发货单入库”流程');
  }
  function submitStockAdjust(form) {
    if (getCurrentUser().role !== 'warehouse') { showFormError(form, '仅仓管员可办理库存盘点'); return; }
    var m = getMaterial(form.dataset.id);
    if (!m) { showFormError(form, '未找到材料档案'); return; }
    clearFormError(form);
    var actual = parseNum(form.elements.actual.value);
    var note = (form.elements.note.value || '').trim();
    if (!isFinite(actual) || actual < 0) { showFormError(form, '实盘数量必须为大于或等于 0 的数字'); form.elements.actual.focus(); return; }
    if (Math.abs(actual - round2(actual)) > 1e-9) { showFormError(form, '实盘数量最多保留两位小数'); form.elements.actual.focus(); return; }
    if (note.length < 2) { showFormError(form, '请填写盘点说明（至少 2 个字）'); form.elements.note.focus(); return; }
    actual = round2(actual);
    var before = Number(m.stock) || 0;
    var diff = round2(actual - before);
    var now = isoNow();
    var user = getCurrentUser();
    if (Math.abs(diff) < 1e-9) {
      state.modal = { type: 'material', id: m.id };
      renderAll();
      toast('盘点无差异，库存数量未变', 'info');
      return;
    }
    m.stock = actual;
    m.updatedAt = now;
    addMovement({ type: 'adjust', materialId: m.id, qty: Math.abs(diff), delta: diff, before: before, after: actual, at: now, byId: user.id, byName: user.name, partner: '库存盘点', batch: '—', note: note });
    saveDb();
    state.modal = { type: 'material', id: m.id };
    renderAll();
    toast('盘点完成：' + (diff > 0 ? '盘盈 ' : '盘亏 ') + fmtQty(Math.abs(diff)) + ' ' + m.unit, 'success');
  }
  function submitNewMaterial(form) {
    if (getCurrentUser().role !== 'warehouse') { showFormError(form, '仅仓管员可新增材料档案'); return; }
    clearFormError(form);
    var category = (form.elements.category.value || '').trim();
    var code = (form.elements.code.value || '').trim().toUpperCase();
    var name = (form.elements.name.value || '').trim();
    var spec = (form.elements.spec.value || '').trim();
    var brand = (form.elements.brand && form.elements.brand.value || '').trim();
    var specialty = (form.elements.specialty && form.elements.specialty.value || '').trim();
    var unit = (form.elements.unit.value || '').trim();
    if (db.categories.indexOf(category) === -1) { showFormError(form, '请选择材料类别'); return; }
    if (!/^[A-Z0-9_-]{2,16}$/.test(code)) { showFormError(form, '材料编码应为 2–16 位字母、数字、短横线或下划线'); form.elements.code.focus(); return; }
    if (currentMaterials().some(function (m) { return String(m.code).toUpperCase() === code; })) { showFormError(form, '材料编码「' + code + '」已存在，请更换'); form.elements.code.focus(); return; }
    if (name.length < 2) { showFormError(form, '请填写材料名称（至少 2 个字）'); form.elements.name.focus(); return; }
    if (!spec) { showFormError(form, '请填写规格型号'); form.elements.spec.focus(); return; }
    if (UNITS.indexOf(unit) === -1) { showFormError(form, '请选择计量单位'); return; }
    if (allSpecialties().indexOf(specialty) === -1) specialty = defaultSpecialtyForCategory(category);
    var price = parseNum(form.elements.price.value || '0');
    var stock = parseNum(form.elements.stock.value || '0');
    var safety = parseNum(form.elements.safetyStock.value || '0');
    if (!isFinite(price) || price < 0) { showFormError(form, '参考单价必须为大于或等于 0 的数字'); form.elements.price.focus(); return; }
    if (!isFinite(stock) || stock < 0) { showFormError(form, '期初库存必须为大于或等于 0 的数字'); form.elements.stock.focus(); return; }
    if (!isFinite(safety) || safety < 0) { showFormError(form, '安全库存必须为大于或等于 0 的数字'); form.elements.safetyStock.focus(); return; }
    price = round2(price); stock = round2(stock); safety = round2(safety);
    var location = (form.elements.location.value || '').trim() || '待分配';
    var supplier = (form.elements.supplier.value || '').trim() || '未填写';
    var now = isoNow(), user = getCurrentUser();
    var m = {
      id: uid('mat'), code: code, name: name, spec: spec, category: category, unit: unit,
      brand: brand, specialty: specialty,
      stock: stock, safetyStock: safety, location: location, price: price, supplier: supplier, updatedAt: now
    };
    m.projectId = db.currentProjectId; db.materials.push(m);
    if (stock > 0) {
      addMovement({ type: 'in', materialId: m.id, qty: stock, before: 0, after: stock, at: now, byId: user.id, byName: user.name, partner: supplier, batch: '—', note: '新增材料期初入库', brand: brand });
    }
    saveDb();
    state.modal = { type: 'material', id: m.id };
    renderAll();
    toast('材料档案已新增，并同步到库存台账', 'success');
  }

  /* ---------- 误传删除入口（公开版新增）：必须二次危险确认，不能自动删除 ---------- */
  function deleteAttachmentRecords(ids) {
    if (!ids.length || !('indexedDB' in window)) return Promise.resolve();
    return attachmentTx('readwrite', function (store) {
      var first = null;
      ids.forEach(function (id) { var req = store.delete(id); if (!first) first = req; });
      return first;
    });
  }
  function renderMisuploadModal() {
    var receipts = currentReceipts().slice().sort(function (a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); });
    var customProjects = db.projects.filter(function (p) { return !isBuiltinProject(p); });
    var receiptHtml = receipts.length ? receipts.map(function (r) {
      var n = (r.attachments || []).length;
      return '<div style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--border, #e8edf2)">' +
        '<div style="flex:1;min-width:0"><strong style="display:block;font-size:13px">' + esc(r.receiptNo) + ' · ' + esc(r.name) + '</strong>' +
        '<span style="display:block;font-size:11px;color:#738396;margin-top:3px">+' + fmtQty(r.qty) + ' ' + esc(r.unit) + ' · ' + esc(r.supplier || '—') + ' · ' + fmtDateOnly(r.deliveryDate) + ' · 附件 ' + n + ' 份</span></div>' +
        '<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete-receipt" data-id="' + esc(r.id) + '">' + icon('trash', 14) + '删除</button></div>';
    }).join('') : '<div class="empty">当前项目没有已上传的入库单。</div>';
    var projectHtml = customProjects.length ? customProjects.map(function (p) {
      var mc = db.materials.filter(function (m) { return m.projectId === p.id; }).length;
      var rc = db.requests.filter(function (r) { return r.projectId === p.id; }).length;
      var ic = db.receipts.filter(function (r) { return r.projectId === p.id; }).length;
      return '<div style="display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--border, #e8edf2)">' +
        '<div style="flex:1;min-width:0"><strong style="display:block;font-size:13px">' + esc(p.shortName) + ' · ' + esc(p.name) + '</strong>' +
        '<span style="display:block;font-size:11px;color:#738396;margin-top:3px">' + mc + ' 种材料 · ' + rc + ' 张领料单 · ' + ic + ' 张入库单</span></div>' +
        '<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete-project" data-id="' + esc(p.id) + '">' + icon('trash', 14) + '删除项目</button></div>';
    }).join('') : '<div class="empty">没有自定义项目；演示项目不可删除。</div>';
    var body = '<div class="modal-body">' +
      '<div class="issue-summary">' + icon('alert', 16) + '<span>误传/误建删除入口：数据平时永久保存在本机，不会自动清理。这里的手动删除不可撤销，必须二次确认；删除前建议先到“我的 → 备份数据”。</span></div>' +
      '<div class="detail-section"><h4 class="detail-section-title">已上传的入库单 / 发货单附件 <span class="count">' + receipts.length + ' 项</span></h4>' + receiptHtml + '</div>' +
      '<div class="detail-section"><h4 class="detail-section-title">误建的自定义项目 <span class="count">' + customProjects.length + ' 个</span></h4>' + projectHtml + '</div>' +
      '<p class="field-hint" style="margin:12px 0 0">删除入库单会同时删除发货单附件并回滚对应的入库数量；如果库存已被领用导致无法回滚，会阻止删除并提示原因。演示项目（p1/p2/p3）不能删除。</p>' +
    '</div>' +
    '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div>';
    return modalBackdrop(modalHead('误传的删除入口', '删除错误上传的单据或误建项目；仅手动触发，危险操作。') + body, 'wide');
  }
  function confirmDeleteReceipt(id) {
    var r = getReceipt(id); if (!r) { toast('未找到该入库单', 'warn'); return; }
    var m = getMaterial(r.materialId);
    if (m && Number(m.stock) + 1e-9 < Number(r.qty)) { toast('当前库存不足以回滚 ' + fmtQty(r.qty) + ' ' + r.unit + '，先处理已领用数量后再删除', 'error'); return; }
    openConfirm({
      title: '危险：永久删除误传的入库单？',
      message: '将永久删除入库单 ' + r.receiptNo + '（' + r.name + '，+' + fmtQty(r.qty) + ' ' + r.unit + '），\n同时删除 ' + (r.attachments || []).length + ' 份发货单附件，并把库存回滚 ' + fmtQty(r.qty) + ' ' + r.unit + '。\n此操作不可撤销，系统不会自动恢复！建议先到“我的 → 备份数据”导出备份。',
      tone: 'danger', icon: 'trash', confirmText: '永久删除并回滚库存', cancelText: '保留数据'
    , onConfirm: function () { return performDeleteReceipt(id); } });
  }
  async function performDeleteReceipt(id) {
    var r = getReceipt(id); if (!r) return;
    var m = getMaterial(r.materialId);
    if (m) { m.stock = round2(Math.max(0, Number(m.stock) - Number(r.qty))); m.updatedAt = isoNow(); }
    db.movements = (db.movements || []).filter(function (mv) { return mv.receiptId !== id && mv.id !== r.movementId; });
    db.receipts = (db.receipts || []).filter(function (x) { return x.id !== id; });
    await deleteAttachmentRecords((r.attachments || []).map(function (a) { return a.id; }).filter(Boolean));
    saveDb(); state.modal = { type: 'misupload' }; renderAll(); toast('已永久删除入库单并回滚库存', 'success');
  }
  function confirmDeleteCustomProject(id) {
    var p = getProject(id); if (!p || isBuiltinProject(p)) { toast('演示项目不可删除', 'warn'); return; }
    var mc = db.materials.filter(function (m) { return m.projectId === id; }).length;
    var rc = db.requests.filter(function (r) { return r.projectId === id; }).length;
    var ic = db.receipts.filter(function (r) { return r.projectId === id; }).length;
    openConfirm({
      title: '危险：永久删除整个自定义项目？',
      message: '将永久删除项目「' + p.shortName + '」及它的 ' + mc + ' 种材料、' + rc + ' 张领料单、' + ic + ' 张入库单和所有发货单附件。\n此操作不可撤销，系统不会自动恢复！其他项目和演示数据不会受影响；建议先备份数据。',
      tone: 'danger', icon: 'trash', confirmText: '永久删除该项目', cancelText: '保留项目'
    , onConfirm: function () { return performDeleteCustomProject(id); } });
  }
  async function performDeleteCustomProject(id) {
    var p = getProject(id); if (!p || isBuiltinProject(p)) return;
    var mats = db.materials.filter(function (m) { return m.projectId === id; }).map(function (m) { return m.id; });
    var receipts = db.receipts.filter(function (r) { return r.projectId === id; });
    var attIds = [];
    receipts.forEach(function (r) { (r.attachments || []).forEach(function (a) { if (a.id) attIds.push(a.id); }); });
    db.projects = db.projects.filter(function (x) { return x.id !== id; });
    db.materials = db.materials.filter(function (m) { return m.projectId !== id; });
    db.receipts = db.receipts.filter(function (r) { return r.projectId !== id; });
    db.requests = db.requests.filter(function (r) { return r.projectId !== id; });
    db.movements = (db.movements || []).filter(function (mv) { return mats.indexOf(mv.materialId) === -1; });
    if (db.currentProjectId === id) db.currentProjectId = db.projects[0].id;
    if (state.newDraft && state.newDraft.projectId === id) state.newDraft = makeNewDraft(db.currentProjectId);
    await deleteAttachmentRecords(attIds);
    saveDb(); state.modal = { type: 'misupload' }; renderAll(); toast('已永久删除自定义项目及关联数据', 'success');
  }

  /* ---------- 单个材料删除（1.7.3 新增）：仅限无单据、无流水、零库存的材料，二次危险确认 ---------- */
  function materialDeleteBlockers(m) {
    var reasons = [];
    if (Number(m.stock) > 0.005) reasons.push('当前库存还有 ' + fmtQty(m.stock) + ' ' + (m.unit || ''));
    var rc = (db.receipts || []).filter(function (r) { return r.materialId === m.id; }).length;
    if (rc) reasons.push('关联 ' + rc + ' 张入库单');
    var qc = (db.requests || []).filter(function (r) { return (r.items || []).some(function (it) { return it.materialId === m.id; }); }).length;
    if (qc) reasons.push('关联 ' + qc + ' 张领料单');
    var mc = (db.movements || []).filter(function (mv) { return mv.materialId === m.id; }).length;
    if (mc) reasons.push('有 ' + mc + ' 条库存流水');
    if (state.newDraft && (state.newDraft.items || []).some(function (x) { return x.materialId === m.id; })) reasons.push('领料单草稿中已选用');
    return reasons;
  }
  function confirmDeleteMaterial(id) {
    var m = getMaterial(id);
    if (!m) { toast('未找到该材料，请刷新页面后重试', 'warn'); return; }
    var reasons = materialDeleteBlockers(m);
    if (reasons.length) {
      toast('不能删除该材料：' + reasons.join('、') + '。请先删除对应单据或处理库存后再试', 'error');
      return;
    }
    openConfirm({
      title: '危险：永久删除材料档案？',
      message: '将永久删除材料 ' + m.code + '「' + m.name + '」（' + m.spec + '）。\n该材料当前无入库单、无领料单、无库存流水，库存为 0。\n此操作不可撤销，系统不会自动恢复！建议先到“我的 → 备份数据”导出备份。',
      tone: 'danger', icon: 'trash', confirmText: '永久删除该材料', cancelText: '保留材料'
    , onConfirm: function () { return performDeleteMaterial(id); } });
  }
  function performDeleteMaterial(id) {
    var m = getMaterial(id); if (!m) return;
    var reasons = materialDeleteBlockers(m);
    if (reasons.length) { toast('不能删除该材料：' + reasons.join('、'), 'error'); return; }
    db.materials = db.materials.filter(function (x) { return x.id !== id; });
    saveDb();
    state.modal = null;
    renderAll();
    toast('已永久删除材料「' + m.name + '」', 'success');
  }

  /* ---------- 导出 / 导入 / 重置 / 打印 ---------- */
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 1200);
  }
  function fileStamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2) + '-' + pad(d.getHours(), 2) + pad(d.getMinutes(), 2);
  }
  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var s = String(reader.result || '');
        var comma = s.indexOf(',');
        resolve(comma >= 0 ? s.slice(comma + 1) : '');
      };
      reader.onerror = function () { reject(reader.error || new Error('附件读取失败')); };
      reader.readAsDataURL(blob);
    });
  }
  function base64ToBlob(base64, type) {
    var bin = atob(String(base64 || ''));
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type || 'application/octet-stream' });
  }
  async function exportBackup() {
    var snapshot = JSON.parse(JSON.stringify(db));
    var packed = [];
    var seen = {};
    var receipts = snapshot.receipts || [];
    for (var i = 0; i < receipts.length; i++) {
      var attachments = receipts[i].attachments || [];
      for (var j = 0; j < attachments.length; j++) {
        var att = attachments[j];
        if (!att || !att.id || att.src || seen[att.id]) continue;
        seen[att.id] = true;
        try {
          var record = await getAttachmentRecord(att.id);
          if (record && record.blob) {
            packed.push({
              id: att.id, name: record.name || att.name, type: record.type || att.type,
              size: record.size || att.size, data: await blobToBase64(record.blob)
            });
          }
        } catch (err) { /* 附件读取失败不阻断其余数据备份 */ }
      }
    }
    if (packed.length) snapshot.backupAttachments = packed;
    var blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, '机电云仓-数据备份-' + fileStamp() + '.json');
    toast(packed.length ? '备份文件已开始下载（含 ' + packed.length + ' 份发货单附件）' : '备份文件已开始下载', 'success');
  }
  function csvCell(value) {
    var s = value == null ? '' : String(value);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportRecordsCSV() {
    var list = filteredRecords();
    if (!list.length) { toast('当前筛选条件下没有记录可导出', 'info'); return; }
    var header = ['申请单号', '状态', '项目', '使用部位', '施工用途', '申请人', '领用班组', '材料编码', '材料名称', '规格型号', '单位', '申请数量', '批准数量', '已发数量', '待发数量', '参考单价', '申请金额（参考）', '紧急程度', '申请时间', '审批结果', '审批人', '审批时间', '审批意见', '发料次数', '最近发料时间'];
    var rows = [];
    list.forEach(function (r) {
      var project = getProject(r.projectId), applicant = getUser(r.applicantId);
      var approveLabel = r.approval ? (r.approval.result === 'approved' ? '通过' : '驳回') : '未审批';
      r.items.forEach(function (it) {
        var remaining = it.qtyApproved == null ? '' : fmtQty(Math.max(0, round2(it.qtyApproved - it.qtyIssued)));
        rows.push([
          r.requestNo, STATUS_META[r.status] ? STATUS_META[r.status].label : r.status, project.name, r.usePart, r.purpose, applicant.name, r.team || '',
          it.code, it.name, it.spec, it.unit, fmtQty(it.qtyRequested), it.qtyApproved == null ? '' : fmtQty(it.qtyApproved), fmtQty(it.qtyIssued), remaining,
          fmtMoneyPlain(it.unitPrice), fmtMoneyPlain((Number(it.unitPrice) || 0) * (Number(it.qtyRequested) || 0)),
          r.urgency === 'urgent' ? '加急' : '普通', fmtDateTime(r.createdAt), approveLabel, r.approval ? r.approval.byName : '',
          r.approval ? fmtDateTime(r.approval.at) : '', r.approval ? r.approval.comment : '', r.issues.length, r.issues.length ? fmtDateTime(r.issues[r.issues.length - 1].at) : ''
        ]);
      });
    });
    var csv = '\ufeff' + [header].concat(rows).map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), '机电云仓-领料记录-' + fileStamp() + '.csv');
    toast('已导出 ' + list.length + ' 张领料单（按材料明细展开）', 'success');
  }
  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () { toast('备份文件读取失败', 'error'); };
    reader.onload = function () {
      var incoming;
      try { incoming = JSON.parse(String(reader.result || '')); }
      catch (err) { toast('导入失败：文件不是有效的 JSON 备份', 'error'); return; }
      if (!isValidDb(incoming)) { toast('导入失败：备份内容不完整或版本不兼容', 'error'); return; }
      var backupAttachments = Array.isArray(incoming.backupAttachments) ? incoming.backupAttachments.slice() : [];
      delete incoming.backupAttachments;
      try { incoming = normalizeDb(incoming); } catch (err2) { toast('导入失败：' + err2.message, 'error'); return; }
      openConfirm({
        title: '导入并覆盖本机数据？',
        message: '该备份包含 ' + incoming.materials.length + ' 种材料、' + incoming.requests.length + ' 张领料单、' + (incoming.receipts || []).length + ' 张入库单' + (backupAttachments.length ? '，以及 ' + backupAttachments.length + ' 份发货单附件' : '') + '。\n导入后将覆盖当前浏览器中的全部数据，且不可撤销。',
        tone: 'danger', icon: 'upload', confirmText: '覆盖并导入',
        onConfirm: async function () {
          if (backupAttachments.length) {
            var metaById = {};
            (incoming.receipts || []).forEach(function (r) {
              (r.attachments || []).forEach(function (a) { metaById[a.id] = a; });
            });
            try {
              for (var k = 0; k < backupAttachments.length; k++) {
                var packed = backupAttachments[k];
                if (!packed || !packed.id || !packed.data) continue;
                var meta = metaById[packed.id] || {};
                var blob = base64ToBlob(packed.data, meta.type || packed.type);
                await putAttachmentRecord({ id: packed.id, name: meta.name || packed.name || '发货单', type: meta.type || packed.type || blob.type, size: blob.size, blob: blob, uploadedAt: isoNow() });
              }
            } catch (err) {
              toast('发货单附件恢复不完整：' + ((err && err.message) || '存储空间不足'), 'warn');
            }
          }
          db = incoming;
          saveDb();
          resetUiFilters();
          state.newDraft = makeNewDraft(db.currentProjectId);
          disposeReceiptDraft();
          disposeDocDraft();
          closeModal();
          renderAll();
          toast('数据导入成功', 'success');
        }
      });
    };
    reader.readAsText(file, 'utf-8');
  }
  function resetDemo() {
    openConfirm({
      title: '恢复演示数据？',
      message: '当前本机上的领料单、库存流水、自定义材料和岗位选择将被清除，并还原为初始演示数据。\n此操作不可撤销，建议先备份当前数据。',
      tone: 'danger', icon: 'refresh', confirmText: '恢复演示数据',
      onConfirm: function () {
        clearAttachmentStore().catch(function () { /* 忽略附件清理失败，数据仍可重置 */ });
        disposeReceiptDraft();
        disposeDocDraft();
        db = makeSeed();
        saveDb();
        state.newDraft = makeNewDraft(db.currentProjectId);
        resetUiFilters();
        closeModal();
        renderAll();
        toast('已恢复演示数据', 'success');
      }
    });
  }
  function printRequest(id) {
    var r = getRequest(id);
    if (!r) return;
    var project = getProject(r.projectId);
    var applicant = getUser(r.applicantId);
    var title = r.issues.length ? '材料领用出库单' : '材料领用申请单';
    var status = STATUS_META[r.status] ? STATUS_META[r.status].label : r.status;
    var rows = r.items.map(function (it, i) {
      return '<tr><td class="c">' + (i + 1) + '</td><td class="c">' + esc(it.code) + '</td><td>' + esc(it.name) + '</td><td>' + esc(it.spec) + '</td><td class="c">' + esc(it.unit) + '</td>' +
        '<td class="r">' + fmtQty(it.qtyRequested) + '</td><td class="r">' + (it.qtyApproved == null ? '—' : fmtQty(it.qtyApproved)) + '</td><td class="r">' + fmtQty(it.qtyIssued) + '</td>' +
        '<td class="r">' + fmtMoneyPlain(it.unitPrice) + '</td><td class="r">' + fmtMoneyPlain((Number(it.unitPrice) || 0) * (Number(it.qtyRequested) || 0)) + '</td></tr>';
    }).join('');
    var approverName = r.approval ? r.approval.byName : '—';
    var issuerName = r.issues.length ? r.issues[r.issues.length - 1].byName : '—';
    var printArea = $('#printArea');
    if (!printArea) { toast('当前浏览器不支持直接打印', 'warn'); return; }
    printArea.innerHTML =
      '<div class="pr-head"><div><div class="pr-company">' + esc(db.settings.companyName || '云岭建工机电安装工程有限公司') + '</div><div class="pr-org">' + esc(db.settings.department || '物资设备部') + ' · ' + esc(db.settings.warehouseName || '昆明中心库') + '</div></div>' +
        '<div class="pr-code">单据编号：' + esc(r.requestNo) + '<br>申请日期：' + fmtDateTime(r.createdAt) + '<br>打印时间：' + fmtDateTime(new Date()) + '</div></div>' +
      '<h1 class="pr-title">' + title + '</h1>' +
      '<div class="pr-status"><span>' + esc(status) + '</span></div>' +
      '<div class="pr-meta">' +
        '<div><b>领用项目</b><span>' + esc(project.name) + '</span></div>' +
        '<div><b>使用部位</b><span>' + esc(r.usePart) + '</span></div>' +
        '<div><b>申请人</b><span>' + esc(applicant.name) + '（' + esc(r.team || applicant.team || '—') + '）</span></div>' +
        '<div><b>期望日期</b><span>' + fmtDateOnly(r.needDate) + ' 前</span></div>' +
        '<div><b>审批人</b><span>' + esc(approverName) + '</span></div>' +
        '<div><b>仓库发料</b><span>' + esc(issuerName) + '</span></div>' +
        '<div style="grid-column:1/-1"><b>施工用途</b><span>' + esc(r.purpose) + '</span></div>' +
        (r.remark ? '<div style="grid-column:1/-1"><b>备注</b><span>' + esc(r.remark) + '</span></div>' : '') +
      '</div>' +
      '<table class="pr-table"><colgroup><col style="width:5%"><col style="width:10%"><col style="width:18%"><col style="width:22%"><col style="width:6%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:9%"><col style="width:9%"></colgroup>' +
        '<thead><tr><th>序号</th><th>材料编码</th><th>材料名称</th><th>规格型号</th><th>单位</th><th>申请</th><th>批准</th><th>实发</th><th>单价（元）</th><th>金额（元）</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table>' +
      '<div class="pr-total"><span>申请金额（参考）：</span><strong>¥' + fmtMoneyPlain(requestTotal(r)) + '</strong></div>' +
      '<div class="pr-sign"><div>申请人签字：' + esc(applicant.name) + '</div><div>审批人签字：' + esc(approverName) + '</div><div>仓库发料人：' + esc(issuerName) + '</div><div>领用人签字：</div></div>' +
      '<div class="pr-note">说明：1. 领用人领料时请核对材料名称、规格型号、实发数量并签字确认；2. 实发数量以仓库发料记录为准，部分发料的单据可在补发后继续打印；3. 本单据由“机电云仓”生成，申请金额为参考金额，不作为结算依据。</div>' +
      '<div class="pr-foot"><span>' + esc(db.settings.companyName || '') + ' · 机电云仓</span><span>' + esc(r.requestNo) + '</span></div>';
    try { window.print(); } catch (err) { toast('打印未完成，请检查浏览器打印权限', 'warn'); }
  }

  /* ---------- 安装到设备 ---------- */
  async function handleInstallApp() {
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    if (standalone) { toast('当前已在独立应用模式下运行', 'info'); return; }
    if (deferredInstallPrompt) {
      var promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try {
        promptEvent.prompt();
        var choice = await promptEvent.userChoice;
        toast(choice && choice.outcome === 'accepted' ? '已开始安装机电云仓' : '已取消安装', choice && choice.outcome === 'accepted' ? 'success' : 'info');
      } catch (err) {
        openModal({ type: 'installHelp' });
      }
    } else {
      openModal({ type: 'installHelp' });
    }
  }
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    var register = function () {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        if (window.console && console.warn) console.warn('[机电云仓] 离线缓存注册失败', err);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  /* ---------- 事件处理 ---------- */
  function handleClick(e) {
    var target = e.target;
    var actionEl = target && target.closest ? target.closest('[data-action]') : null;
    if (!actionEl) return;
    var action = actionEl.dataset.action;
    if (action === 'backdrop-close') { if (target === actionEl) closeModal(); return; }
    if (action === 'confirm-backdrop') { if (target === actionEl) closeConfirm(); return; }
    if (actionEl.disabled) return;
    e.preventDefault();
    switch (action) {
      case 'go': navigate(actionEl.dataset.route || 'home'); break;
      case 'upload-report-template':
        state.reportTemplateKind = actionEl.dataset.template === 'equipment' ? 'equipment' : 'material';
        var rtplInput = $('#reportTemplateInput'); if (rtplInput) { rtplInput.value = ''; rtplInput.click(); }
        break;
      case 'download-report-template': downloadReportTemplate(actionEl.dataset.template === 'equipment' ? 'equipment' : 'material'); break;
      case 'reset-report-template': resetReportTemplate(actionEl.dataset.template === 'equipment' ? 'equipment' : 'material'); break;
      case 'report-template-help': openModal({ type: 'reportTemplateHelp' }); break;
      case 'report-select-all':
        Array.prototype.forEach.call(document.querySelectorAll('[data-report-receipt]'), function (cb) { cb.checked = true; });
        refreshReportPickCount();
        break;
      case 'report-select-none':
        Array.prototype.forEach.call(document.querySelectorAll('[data-report-receipt]'), function (cb) { cb.checked = false; });
        refreshReportPickCount();
        break;
      case 'generate-material-report':
        generateMaterialReport(actionEl);
        break;
      case 'generate-equipment-report':
        generateEquipmentReport(actionEl);
        break;
      case 'report-photo-remove':
        removeReportPhoto(actionEl.dataset.index);
        break;
      case 'report-photo-clear':
        clearReportPhotos();
        break;
      case 'open-low-stock':
        state.inventoryOnlyLow = true; state.inventoryCategory = '全部'; state.inventoryQuery = '';
        navigate('inventory'); break;
      case 'open-notifications': openModal({ type: 'notifications' }); break;
      case 'open-request': openRequest(actionEl.dataset.id); break;
      case 'open-material': openMaterial(actionEl.dataset.id); break;
      case 'open-picker':
        state.pickerQuery = '';
        openModal({ type: 'picker', mode: 'request' }); break;
      case 'pick-request-material': addDraftMaterial(actionEl.dataset.id); break;
      case 'open-add-material':
        withRole('warehouse', function () { openModal({ type: 'newMaterial' }); }); break;
      case 'open-doc-inbound': openDocInbound(); break;
      case 'open-receipt-form-manual':
        disposeDocDraft();
        openReceiptForm();
        break;
      case 'open-receipt-form': openReceiptForm(); break;
      case 'open-receipt-form-for': openReceiptForm(actionEl.dataset.id); break;
      case 'open-receipt-view': openReceiptView(actionEl.dataset.id); break;
      case 'open-receipt-picker': openReceiptPicker(); break;
      case 'pick-receipt-material': pickReceiptMaterial(actionEl.dataset.id); break;
      case 'receipt-upload': { var rf = $('#receiptFiles'); if (rf) rf.click(); break; }
      case 'remove-receipt-file': removeReceiptFile(actionEl.dataset.key); break;
      case 'cancel-receipt': closeModal(); break;
      case 'doc-upload': { var df = $('#docFileInput'); if (df) df.click(); break; }
      case 'doc-use-sample': useDocSample(actionEl.dataset.sample, actionEl.dataset.label); break;
      case 'doc-reset': resetDocUpload(); break;
      case 'doc-remove-item':
        if (state.docDraft && !state.docDraft.submitting) {
          var removeIdx = Number(actionEl.dataset.docRow);
          if (removeIdx >= 0 && removeIdx < state.docDraft.items.length) {
            state.docDraft.items.splice(removeIdx, 1);
            renderModal();
          }
        }
        break;
      case 'doc-confirm':
        confirmDocInbound().catch(function (err) { docShowError('入库失败：' + ((err && err.message) || '请稍后重试')); });
        break;
      case 'preview-attachment': previewAttachment(actionEl.dataset.receiptId, actionEl.dataset.attachmentId); break;
      case 'open-stock-in-picker': openReceiptForm(); break;
      case 'pick-stock-in': openReceiptForm(actionEl.dataset.id); break;
      case 'open-stock-in': openReceiptForm(actionEl.dataset.id); break;
      case 'open-stock-adjust': withRole('warehouse', function () { openStockAdjust(actionEl.dataset.id); }); break;
      case 'open-issue': withRole('warehouse', function () { openIssueModal(actionEl.dataset.id); }); break;
      case 'open-review': withRole('approver', function () { openReviewModal(actionEl.dataset.id, actionEl.dataset.decision); }); break;
      case 'set-role': setRole(actionEl.dataset.role); break;
      case 'switch-role-continue': setRole(actionEl.dataset.role); break;
      case 'set-urgency':
        if (state.newDraft) { state.newDraft.urgency = actionEl.dataset.urgency === 'urgent' ? 'urgent' : 'normal'; renderPage(); }
        break;
      case 'cart-inc': bumpCartQty(actionEl.dataset.id, 1); break;
      case 'cart-dec': bumpCartQty(actionEl.dataset.id, -1); break;
      case 'cart-remove': removeDraftMaterial(actionEl.dataset.id); break;
      case 'cancel-new': {
        if (!draftDirty(state.newDraft)) { resetDraft(); navigate('home'); break; }
        openConfirm({
          title: '放弃本次领用申请？', message: '已填写的领用信息和材料清单不会保存。', tone: 'danger', icon: 'alert', confirmText: '放弃并退出',
          onConfirm: function () { resetDraft(); navigate('home'); }
        });
        break;
      }
      case 'clear-draft':
        if (!draftDirty(state.newDraft)) { toast('当前表单还是空的', 'info'); break; }
        openConfirm({
          title: '清空并重填？', message: '已填写的领用信息和材料清单将被清空。', tone: 'danger', icon: 'refresh', confirmText: '清空重填',
          onConfirm: function () { resetDraft(); renderPage(); toast('已清空，可重新填写', 'info'); }
        });
        break;
      case 'cancel-request': openCancelRequest(actionEl.dataset.id); break;
      case 'fill-reason': {
        var ta = $('#reviewComment');
        if (ta) { ta.value = actionEl.dataset.text || ''; ta.focus(); var err = $('#reviewError'); if (err) err.hidden = true; }
        break;
      }
      case 'set-inbound-specialty': state.inboundSpecialty = actionEl.dataset.specialty || '全部'; renderPage(); break;
      case 'toggle-low': state.inventoryOnlyLow = !state.inventoryOnlyLow; renderPage(); break;
      case 'set-inventory-category': state.inventoryCategory = actionEl.dataset.category || '全部'; renderPage(); break;
      case 'clear-inventory-search':
        state.inventoryQuery = ''; renderPage();
        (function () { var el = $('#inventorySearch'); if (el) el.focus(); })();
        break;
      case 'clear-inventory-filters':
        state.inventoryQuery = ''; state.inventoryCategory = '全部'; state.inventoryOnlyLow = false; renderPage(); break;
      case 'clear-picker-search': {
        var ps = $('#pickerSearch'); if (ps) { ps.value = ''; ps.focus(); }
        state.pickerQuery = '';
        var pl = $('#pickerList'); if (pl) pl.innerHTML = renderPickerList();
        var pc = $('#pickerClear'); if (pc) pc.hidden = true;
        break;
      }
      case 'set-record-status': state.recordsStatus = actionEl.dataset.status || 'all'; renderPage(); break;
      case 'clear-records-search':
        state.recordsQuery = ''; updateRecordsContent();
        (function () { var el = $('#recordsSearch'); if (el) el.focus(); })();
        break;
      case 'clear-records-filters':
        state.recordsQuery = ''; state.recordsStatus = 'all'; state.recordsScope = 'current'; renderPage(); break;
      case 'export-records': exportRecordsCSV(); break;
      case 'export-backup':
        exportBackup().catch(function (err) { toast('备份失败：' + ((err && err.message) || '请稍后重试'), 'error'); });
        break;
      case 'import-backup': { var fi = $('#importFile'); if (fi) fi.click(); break; }
      case 'install-app': handleInstallApp(); break;
      case 'open-project-create': openModal({ type: 'projectCreate' }); break;
      case 'open-misupload-delete': openModal({ type: 'misupload' }); break;
      case 'confirm-delete-receipt': confirmDeleteReceipt(actionEl.dataset.id); break;
      case 'confirm-delete-project': confirmDeleteCustomProject(actionEl.dataset.id); break;
      case 'confirm-delete-material': confirmDeleteMaterial(actionEl.dataset.id); break;
      case 'open-help': openModal({ type: 'help' }); break;
      case 'open-license': openModal({ type: 'license' }); break;
      case 'activate-license': activateLicense(actionEl); break;
      case 'copy-device-code': copyDeviceCode(); break;
      case 'reset-demo': resetDemo(); break;
      case 'print-request': printRequest(actionEl.dataset.id); break;
      case 'close-modal': closeModal(); break;
      case 'close-confirm': closeConfirm(); break;
      case 'confirm-ok': handleConfirmOk(); break;
      default: break;
    }
  }

  function handleInput(e) {
    var t = e.target;
    if (!t || !t.tagName) return;
    if (t.id === 'inventorySearch') {
      state.inventoryQuery = t.value;
      updateInventoryResults();
      return;
    }
    if (t.id === 'pickerSearch') {
      state.pickerQuery = t.value;
      var pl = $('#pickerList');
      if (pl) pl.innerHTML = renderPickerList();
      var pc = $('#pickerClear');
      if (pc) pc.hidden = !t.value;
      return;
    }
    if (t.id === 'recordsSearch') {
      state.recordsQuery = t.value;
      updateRecordsContent();
      return;
    }
    if (t.id === 'matCode') { t.dataset.auto = 'false'; return; }
    if (t.id === 'reviewComment') { var re = $('#reviewError'); if (re) re.hidden = true; return; }
    if (t.classList && t.classList.contains('issue-qty')) { updateIssueCount(); return; }
    if (t.closest && t.closest('#receiptForm') && state.receiptDraft) {
      if (t.name && ['qty', 'supplier', 'brand', 'specialty', 'orderNo', 'deliveryNo', 'deliveryDate', 'batch', 'note'].indexOf(t.name) !== -1) {
        state.receiptDraft[t.name] = t.value;
        if (t.name === 'qty') updateReceiptStockPreview();
      }
      var rerr = $('#receiptError'); if (rerr) rerr.hidden = true;
      return;
    }
    if (state.docDraft && t.hasAttribute && t.hasAttribute('data-doc-source-index') && t.hasAttribute('data-doc-source-key')) {
      var dsi = Number(t.getAttribute('data-doc-source-index'));
      var dsrc = state.docDraft.sources && state.docDraft.sources[dsi];
      if (dsrc && !state.docDraft.submitting) { dsrc[t.getAttribute('data-doc-source-key')] = t.value; var derrS = $('#docReviewError'); if (derrS) derrS.hidden = true; }
      return;
    }
    if (state.docDraft && t.hasAttribute && t.hasAttribute('data-doc-meta')) {
      state.docDraft[t.getAttribute('data-doc-meta')] = t.value;
      var derr = $('#docReviewError'); if (derr) derr.hidden = true;
      return;
    }
    if (state.docDraft && t.hasAttribute && t.hasAttribute('data-doc-row') && t.hasAttribute('data-doc-field')) {
      var docRow = state.docDraft.items[Number(t.getAttribute('data-doc-row'))];
      if (docRow && !state.docDraft.submitting) {
        docRow[t.getAttribute('data-doc-field')] = t.value;
        if (t.getAttribute('data-doc-field') === 'specialty' && docRow.match !== 'existing') docRow.category = categoryOfSpecialty(t.value);
        var derr2 = $('#docReviewError'); if (derr2) derr2.hidden = true;
      }
      return;
    }
    if (t.closest && t.closest('#newRequestForm') && state.newDraft) {
      if (t.name && Object.prototype.hasOwnProperty.call(state.newDraft, t.name)) state.newDraft[t.name] = t.value;
      var err = $('#newRequestError'); if (err) err.hidden = true;
    }
  }

  function handleChange(e) {
    var t = e.target;
    if (!t || !t.tagName) return;
    if (t.matches && t.matches('[data-report-group-toggle]')) {
      var rg = t.getAttribute('data-report-group-toggle');
      Array.prototype.forEach.call(document.querySelectorAll('[data-report-receipt][data-report-group="' + rg + '"]'), function (cb) { cb.checked = t.checked; });
      refreshReportPickCount();
      return;
    }
    if (t.matches && t.matches('[data-report-receipt]')) {
      refreshReportPickCount();
      return;
    }
    if (t.id === 'reportPhotoInput') {
      var photoFiles = Array.prototype.slice.call(t.files || []);
      t.value = '';
      if (photoFiles.length) addReportPhotos(photoFiles).catch(function (err) { toast('照片读取失败：' + ((err && err.message) || '请重试'), 'error'); });
      return;
    }
    if (t.id === 'reportDevice') {
      var reportRec = currentReceipts().filter(function (r) { return r.id === t.value; })[0];
      var reportSub = document.getElementById('reportSubitem');
      if (reportRec && reportSub) reportSub.value = reportSubitemForReceipt(reportRec);
      return;
    }
    if (t.id === 'reportSupervision' || t.id === 'reportUsePart' || t.id === 'reportSubcontractor' || t.id === 'reportProjectName') {
      var reportProject = getProject();
      if (reportProject) {
        if (t.id === 'reportSupervision') reportProject.supervisionUnit = t.value.trim();
        else if (t.id === 'reportUsePart') reportProject.usePart = t.value.trim();
        else if (t.id === 'reportSubcontractor') reportProject.subcontractor = t.value.trim() || '/';
        else if (t.id === 'reportProjectName' && t.value.trim()) reportProject.name = t.value.trim();
        saveDb();
      }
      return;
    }
    if (t.id === 'reportContractor') {
      if (t.value.trim()) { db.settings.companyName = t.value.trim(); saveDb(); }
      return;
    }
    if (t.id === 'projectSelect') {
      if (t.value === '__new') { t.value = db.currentProjectId; openModal({ type: 'projectCreate' }); return; }
      if (!db.projects.some(function (p) { return p.id === t.value; })) return;
      db.currentProjectId = t.value;
      if (state.route === 'new' && state.newDraft) state.newDraft.projectId = t.value;
      saveDb();
      state.recordsStatus = 'all';
      renderAll();
      toast('已切换至「' + getProject().shortName + '」', 'info');
      return;
    }
    if (t.id === 'recordScope') {
      state.recordsScope = t.value === 'all' ? 'all' : 'current';
      renderPage();
      return;
    }
    if (t.id === 'matCategory') {
      var codeField = $('#matCode');
      if (codeField && codeField.dataset.auto === 'true') codeField.value = nextMaterialCode(t.value);
      var matSpSel = $('#matSpecialty');
      if (matSpSel) matSpSel.value = defaultSpecialtyForCategory(t.value);
      return;
    }
    if (t.id === 'importFile') {
      var file = t.files && t.files[0];
      t.value = '';
      if (file) handleImportFile(file);
      return;
    }
    if (t.id === 'receiptFiles') {
      var receiptFiles = Array.prototype.slice.call(t.files || []);
      t.value = '';
      if (receiptFiles.length) handleReceiptFiles(receiptFiles);
      return;
    }
    if (t.id === 'reportTemplateInput') {
      var rtpl = (t.files || [])[0]; t.value = '';
      if (rtpl) importReportTemplateFromFile(state.reportTemplateKind || 'material', rtpl).catch(function (err2) { toast('模板上传失败：' + ((err2 && err2.message) || '请检查文件后重试'), 'error'); });
      return;
    }
    if (t.id === 'docFileInput') {
      var docFiles = Array.prototype.slice.call(t.files || []);
      t.value = '';
      if (docFiles.length) startDocBatchSelection(docFiles);
      return;
    }
    if (state.docDraft && t.getAttribute && t.getAttribute('data-doc-field') === 'specialty') {
      var changeIdx = Number(t.getAttribute('data-doc-row'));
      var changeRow = state.docDraft.items[changeIdx];
      if (changeRow && !state.docDraft.submitting) {
        changeRow.specialty = t.value;
        if (changeRow.match !== 'existing') changeRow.category = categoryOfSpecialty(t.value);
        renderModal();
      }
      return;
    }
    if (t.dataset && t.dataset.cartQty) { commitCartQty(t); return; }
    if (t.closest && t.closest('#newRequestForm') && t.name === 'projectId' && state.newDraft) {
      state.newDraft.projectId = t.value;
      renderPage();
      return;
    }
    if (t.id === 'reviewComment') { var re = $('#reviewError'); if (re) re.hidden = true; return; }
  }

  function handleSubmit(e) {
    var form = e.target;
    if (!form || !form.id) return;
    var handled = ['newRequestForm', 'reviewForm', 'issueForm', 'stockInForm', 'stockAdjustForm', 'newMaterialForm', 'receiptForm', 'newProjectForm'];
    if (handled.indexOf(form.id) === -1) return;
    e.preventDefault();
    if (form.id === 'newRequestForm') submitNewRequest();
    else if (form.id === 'reviewForm') submitReview(form);
    else if (form.id === 'issueForm') submitIssue(form);
    else if (form.id === 'stockInForm') submitStockIn(form);
    else if (form.id === 'stockAdjustForm') submitStockAdjust(form);
    else if (form.id === 'newMaterialForm') submitNewMaterial(form);
    else if (form.id === 'newProjectForm') submitNewProject(form);
    else if (form.id === 'receiptForm') {
      submitReceipt(form).catch(function (err) {
        if (window.console && console.error) console.error(err);
        showFormError(form, '入库失败：' + ((err && err.message) || '请稍后重试'));
      });
    }
  }

  function handleKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.id === 'licenseCodeInput') {
      var licenseBtn = $('#licenseActivateBtn');
      if (licenseBtn && !licenseBtn.disabled) { e.preventDefault(); licenseBtn.click(); }
      return;
    }
    if (e.key === 'Escape') {
      if (state.confirm) { closeConfirm(); return; }
      if (state.modal) { closeModal(); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  }

  function bindEvents() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('hashchange', function () {
      var hashRoute = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
      if (ROUTES.indexOf(hashRoute) === -1) {
        hashRoute = 'home';
        try { history.replaceState(null, '', '#home'); } catch (err) { /* 忽略 */ }
      }
      state.route = hashRoute;
      closeConfirm();
      if (state.modal) releaseModalObjectUrl(state.modal);
      if (state.modal && (state.modal.type === 'receiptForm' || state.modal.returnTo === 'receiptForm')) disposeReceiptDraft();
      if (state.modal && state.modal.type === 'docInbound') disposeDocDraft();
      state.modal = null;
      var root = $('#modalRoot');
      if (root) root.innerHTML = '';
      document.body.classList.remove('modal-open');
      window.scrollTo(0, 0);
      renderAll();
    });
    window.addEventListener('jyc-license-change', function (e) {
      ENT = (e && e.detail) || null;
      if (ENT && ENT.blocked) return; // 到期遮罩由授权模块接管
      renderAll();
      if (ENT && ENT.status === 'valid') {
        toast('已激活' + (ENT.planLabel || '') + '授权，有效期至 ' + ENT.expires, 'success');
      }
    });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
    window.addEventListener('appinstalled', function () {
      deferredInstallPrompt = null;
      toast('机电云仓已安装到设备', 'success');
    });
    window.addEventListener('afterprint', function () {
      var area = $('#printArea');
      if (area) area.innerHTML = '';
    });
  }

  init();

  function init() {
    db = loadDb();
    if (!db || !isValidDb(db)) db = makeSeed();
    saveDb();
    state.newDraft = makeNewDraft(db.currentProjectId);
    var hashRoute = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    state.route = ROUTES.indexOf(hashRoute) !== -1 ? hashRoute : 'home';
    if (!hashRoute || ROUTES.indexOf(hashRoute) === -1) {
      try { history.replaceState(null, '', '#home'); } catch (err) { /* 某些本地文件环境可能不允许 */ }
    }
    $('#app').innerHTML =
      '<aside class="sidebar" id="sidebar" aria-label="主导航"></aside>' +
      '<div class="app-main">' +
        '<header class="topbar" id="topbar"></header>' +
        '<main class="page" id="page" tabindex="-1"></main>' +
      '</div>' +
      '<nav class="bottom-nav" id="bottomNav" aria-label="移动端主导航"></nav>';
    bindEvents();
    registerServiceWorker();
    window.JYC_EXPORT_BACKUP = function () { return exportBackup(); };
    if (window.JYC_LICENSE && window.JYC_LICENSE.ready) {
      window.JYC_LICENSE.ready.then(function (ent) {
        ENT = ent || null;
        if (ENT && ENT.blocked) return; // 到期后由授权遮罩页接管
        renderAll();
        if (ENT && ENT.status === 'trial' && ENT.daysLeft <= 2) {
          setTimeout(function () {
            toast('试用期剩余 ' + ENT.daysLeft + ' 天，到期后输入授权码即可继续使用', 'warn');
          }, 700);
        }
      }).catch(function () {
        ENT = null;
        renderAll();
      });
    } else {
      renderAll();
    }
    if (loadNotice) {
      setTimeout(function () { toast(loadNotice, 'warn'); }, 500);
    }
  }
})();
