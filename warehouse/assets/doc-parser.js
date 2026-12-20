/* =========================================================
   机电云仓 · 收货单 / 发货单 / 表格 / 文档文字解析器
   输入：OCR 文本、PDF 文本、TXT/CSV、Excel/Word 表格转换后的文本
   输出：供应商、单据号、日期、材料明细（品牌/名称/规格/数量/专业）
   匹配层级：专业 → 材料名称 → 规格；已有则归属，没有则建议新建
   纯函数、无外部依赖；可同时在浏览器与 Node 中运行
   ========================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.JYC_DOC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var UNIT_TOKENS = ['平方米', '立方米', '公斤', '千克', '厘米', '毫米', '米', '根', '个', '套', '台', '卷', '节', '片', '包', '顶', '双', '只', '件', '吨', '盒', '箱', '桶', '组', '块', '张', '把', '支', '条', '盘', '袋', '瓶', '罐', '对', '副', '捆'].sort(function (a, b) { return b.length - a.length; });
  var UNIT_SYNONYMS = {
    '平方米': ['平方米', '㎡', 'm²', 'm2', '平方'],
    '立方米': ['立方米', 'm³', 'm3', '立方'],
    '米': ['米', 'm'],
    '公斤': ['公斤', 'kg'], '千克': ['千克', 'kg'], '毫米': ['毫米', 'mm'], '厘米': ['厘米', 'cm'],
    '个': ['个', '只'], '只': ['只', '个'], '双': ['双', '付'], '副': ['副', '件'], '盒': ['盒'], '箱': ['箱'], '袋': ['袋'], '瓶': ['瓶'], '罐': ['罐'], '桶': ['桶'], '卷': ['卷'], '包': ['包'], '根': ['根'], '套': ['套'], '台': ['台'], '节': ['节'], '片': ['片'], '块': ['块'], '张': ['张'], '把': ['把'], '支': ['支'], '条': ['条'], '吨': ['吨'], '组': ['组'], '对': ['对'], '盘': ['盘'], '顶': ['顶'], '件': ['件'], '捆': ['捆']
  };
  var SPECIALTY_RULES = [
    { name: '智能化弱电专业', words: ['综合布线', '电子巡更', '会议系统', '信息发布', '视频监控', '防盗报警', '弱电', '智能化', '网线', '光纤', '光缆', '交换机', '路由器', '摄像机', '摄像头', '监控', '门禁', '考勤', '停车', '广播', '配线架', '机柜', '信息插座', '六类'] },
    { name: '电梯专业', words: ['电梯', '扶梯', '曳引机', '轿厢', '层门', '对重', '电梯导轨', '电梯钢丝绳'] },
    { name: '人防专业', words: ['人防', '防护门', '密闭门', '防爆波', '人防门', '滤毒罐', '防毒通道'] },
    { name: '钢结构专业', words: ['钢结构', '钢构件', '钢梁', '钢柱', '檩条', '钢屋架', '压型钢板', '彩钢板'] },
    { name: '装饰装修专业', words: ['装饰', '装修', '吊顶', '石膏板', '瓷砖', '地板', '乳胶漆', '涂料', '龙骨', '踢脚线', '幕墙', '石材', '墙砖'] },
    { name: '市政专业', words: ['市政', '检查井', '雨水井', '污水井', '井盖', '路缘石', '沥青', '混凝土管', '涵管'] },
    { name: '公共劳保', words: ['安全帽', '绝缘手套', '手套', '防尘口罩', '口罩', '反光背心', '劳保', '防护', '安全鞋', '安全带', '防毒面具', '耳塞', '工作服'] },
    { name: '消防专业', words: ['消防', '喷淋', '喷头', '消火栓', '灭火器', '灭火装置', '七氟丙烷', '气体灭火', '泄压口', '烟感', '温感', '报警阀', '排烟阀', '防火阀', '排烟风机', '疏散指示', '应急照明'] },
    { name: '暖通专业', words: ['风管', '风机盘管', '空调', '冷水机组', '制冷', '冷媒', '保温', '新风', '排风', '风阀', '风口', '百叶', '散流器', '消声器', '静压箱', '风幕', '冷却塔', '暖通', '风管机', '风机'] },
    { name: '给排水专业', words: ['给水', '排水', 'ppr', 'pvc-u', 'upvc', '闸阀', '水表', '潜水泵', '排污泵', '水泵', '地漏', '卫生洁具', '淋浴', '蹲便', '坐便', '沟槽', '卡箍', '雨水', '污水', '给排水'] },
    { name: '电气专业', words: ['电缆', '电线', '配电', '开关', '插座', '桥架', '接线', '灯具', '工矿灯', '应急灯', '母线', '断路器', '接触器', '变压器', '电表', '避雷', '接地', '端子', '穿线', 'jdg', 'kbg', 'wdz', 'yjv', 'bvr', 'bv', 'led', '电气'] },
    { name: '通用辅材', words: ['螺栓', '焊条', '切割片', '胶带', '丝杆', '五金', '螺丝', '膨胀', '法兰', '支架', '型钢', '角钢', '槽钢', '焊丝', '钻头', '砂轮', '管卡'] }
  ];
  var SPECIALTY_TO_CATEGORY = {
    '电气专业': '电气材料', '给排水专业': '给排水材料', '暖通专业': '暖通材料', '消防专业': '消防材料',
    '通用辅材': '五金辅材', '公共劳保': '劳保用品',
    '智能化弱电专业': '电气材料', '电梯专业': '五金辅材', '人防专业': '五金辅材',
    '钢结构专业': '五金辅材', '装饰装修专业': '五金辅材', '市政专业': '五金辅材'
  };
  var SPECIALTY_ALIASES = {
    '强电': '电气专业', '强电专业': '电气专业', '电气': '电气专业',
    '给水': '给排水专业', '排水': '给排水专业', '给水排水': '给排水专业', '水暖': '给排水专业', '水电': '给排水专业',
    '暖通空调': '暖通专业', '通风空调': '暖通专业', '通风': '暖通专业', '空调': '暖通专业',
    '消防工程': '消防专业',
    '弱电': '智能化弱电专业', '弱电专业': '智能化弱电专业', '弱电智能化': '智能化弱电专业', '智能化': '智能化弱电专业',
    '智能建筑': '智能化弱电专业', '智能化系统': '智能化弱电专业', '智能化弱电': '智能化弱电专业', '智能弱电': '智能化弱电专业',
    '电梯': '电梯专业', '电梯工程': '电梯专业',
    '人防': '人防专业', '人防工程': '人防专业',
    '钢结构': '钢结构专业', '钢构': '钢结构专业',
    '装饰': '装饰装修专业', '装修': '装饰装修专业', '装饰装修': '装饰装修专业', '装修工程': '装饰装修专业',
    '市政': '市政专业', '市政工程': '市政专业',
    '通用': '通用辅材', '辅材': '通用辅材', '五金辅材': '通用辅材', '劳保': '公共劳保', '劳保用品': '公共劳保'
  };
  var MATERIAL_NAME_LEXICON = [
    '柜式七氟丙烷灭火装置', '悬挂式七氟丙烷灭火装置', '七氟丙烷灭火装置', '七氟丙烷灭火剂', '七氟丙烷',
    '泄压口', '气体灭火控制器', '气体灭火系统', '灭火器', '灭火器箱', '室内消火栓', '室外消火栓', '消火栓箱',
    '湿式报警阀', '干式报警阀', '水流指示器', '末端试水装置', '消防水泵接合器', '下垂型洒水喷头', '直立型洒水喷头',
    '烟感探测器', '温感探测器', '火灾报警控制器', '手动报警按钮', '声光报警器', '消防排烟风机', '排烟风机', '防火阀', '排烟防火阀',
    '消防应急照明灯', '疏散指示灯', '消防水带', '消防水枪', '消防软管卷盘', '消防泵', '稳压泵', '气压罐'
  ];

  function compact(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  function normLines(text) {
    return String(text == null ? '' : text).replace(/\r/g, '\n').replace(/\u00a0/g, ' ').split('\n').map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); }).filter(Boolean);
  }
  function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  function num(s) { var n = Number(String(s).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function stripPipes(s) { return String(s || '').replace(/[|｜]/g, ' '); }

  function canonicalSpecialty(raw, existing) {
    var s = String(raw == null ? '' : raw).replace(/\s+/g, '').replace(/^[:：]+|[:：]+$/g, '');
    if (!s) return '';
    s = s.replace(/^(?:所属专业|专业名称|专业类别|专业)[:：]?/, '');
    if (!s) return '';
    if (existing && existing.length) {
      for (var i = 0; i < existing.length; i++) {
        if (compact(String(existing[i])).toLowerCase() === s.toLowerCase()) return existing[i];
      }
    }
    if (SPECIALTY_ALIASES[s]) return SPECIALTY_ALIASES[s];
    var noSuffix = s.replace(/专业$/, '');
    if (SPECIALTY_ALIASES[noSuffix]) return SPECIALTY_ALIASES[noSuffix];
    if (/(专业|辅材|劳保)$/.test(s)) return s;
    if (s.length <= 10 && !/[，,;；\/]/.test(s)) return s + '专业';
    return s;
  }
  function correctMaterialName(raw) {
    var s = cleanName(raw || '');
    if (!s) return '';
    var key = normalizeNameKey(s);
    if (!key) return s;
    for (var i = 0; i < MATERIAL_NAME_LEXICON.length; i++) {
      var term = MATERIAL_NAME_LEXICON[i];
      if (normalizeNameKey(term) === key) return term;
    }
    var best = '', bestScore = 0;
    for (var j = 0; j < MATERIAL_NAME_LEXICON.length; j++) {
      var t = MATERIAL_NAME_LEXICON[j];
      var tk = normalizeNameKey(t);
      if (Math.abs(tk.length - key.length) > 1) continue;
      var sc = similarity(tk, key);
      if (sc > bestScore) { bestScore = sc; best = t; }
    }
    if (best) {
      var threshold = best.length <= 4 ? 0.62 : 0.72;
      if (bestScore >= threshold) return best;
    }
    return s;
  }
  function normalizeNameKey(s) { return compact(s).toLowerCase(); }
  function normalizeSpecKey(s) {
    return compact(s).toLowerCase()
      .replace(/[×✕✖*]/g, 'x')
      .replace(/[²]/g, '2').replace(/[³]/g, '3')
      .replace(/㎡/g, 'm2').replace(/㎜/g, 'mm').replace(/㎝/g, 'cm')
      .replace(/mm[eE]\d+/g, 'mm2')
      .replace(/[φΦøØ]/g, 'φ')
      .replace(/[–—－]/g, '-');
  }
  function cleanBrand(raw) {
    var s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim()
      .replace(/^(?:品牌|厂牌|商标|生产厂家|制造商|厂家)(?:名称)?[:：]?\s*/i, '')
      .replace(/^[\s:：·\-—_]+|[\s:：·\-—_]+$/g, '');
    if (!s || /^(—|-|无|暂无|未填写|待定|不详|n\/a|none|\/)$/i.test(s)) return '';
    if (/(品牌|厂牌|规格|型号|单位|数量|金额|备注|合计)/.test(s)) return '';
    return s.slice(0, 30);
  }
  function extractBrandFromText(text, knownBrands) {
    var raw = String(text == null ? '' : text);
    var c = compact(raw);
    var m = c.match(/(?:品牌|厂牌|商标|生产厂家|制造商|厂家)(?:名称)?[:：]?([\u4e00-\u9fffA-Za-z0-9·+（）()]{2,24})/);
    if (m) {
      var val = cleanBrand(m[1].replace(/(规格型号|规格|型号|单位|数量|金额|备注).*$/, ''));
      if (val) return val;
    }
    if (knownBrands && knownBrands.length) {
      for (var i = 0; i < knownBrands.length; i++) {
        var b = String(knownBrands[i] || '');
        if (b.length >= 2 && c.toLowerCase().indexOf(compact(b).toLowerCase()) !== -1) return b;
      }
    }
    return '';
  }
  function extractExplicitSpecialtyText(text) {
    var c = compact(text);
    var m = c.match(/(?:所属专业|专业名称|专业类别|专业)[:：]([\u4e00-\u9fffA-Za-z0-9+·]{2,18})/);
    if (!m) return '';
    var v = m[1];
    if (/^(名称|类别|品牌|材料|规格|型号|单位|数量|备注|技术)/.test(v)) return '';
    return v;
  }

  function cleanupCompany(value) {
    var s = String(value || '').replace(/\s+/g, '').replace(/^[（(]?(?:盖章|公章)[）)]?/g, '').replace(/^[:：]/, '');
    s = s.replace(/(收货单位|收货仓库|发货人|收货人|联系人|联系电话|电话|地址|日期|盖章|单据编号|单据号|订单编号|订单号).*$/g, '');
    s = s.replace(/^[|｜\-—_·'"“”‘’]+|[|｜\-—_·'"“”‘’]+$/g, '');
    if (s.length < 4 || s.length > 40) return '';
    if (/收货单位|收货仓库|客户名称|客户单位|客户地址|购货单位|买方|本图片|内置演示|仅供演示|盖章/.test(s)) return '';
    return s;
  }
  function extractSupplier(raw, lines, opts) {
    opts = opts || {};
    var recipient = compact(opts.companyName || '');
    var labelled = [];
    var candidates = [];
    lines.slice(0, 22).forEach(function (line, idx) {
      var c = compact(line);
      var m = c.match(/(?:供应商|供货单位|发货单位|销货单位|供货商|销售方|供方)(?:名称)?[：:]?(.{2,40}?)(?=收货单位|收货仓库|发货人|收货人|联系人|联系电话|电话|地址|日期|盖章|单据编号|单据号|订单编号|订单号|$)/);
      if (m) {
        var v = cleanupCompany(m[1]);
        if (v) labelled.push({ value: v, index: idx });
      }
      if (/收货单位|收货仓库|客户名称|客户单位|客户地址|购货单位|买方|本图片|内置演示|仅供演示/.test(line) || (recipient && compact(line).indexOf(recipient) !== -1)) return;
      var re = /[\u4e00-\u9fa5A-Za-z0-9（）()·]{2,30}?(?:有限责任公司|股份有限公司|有限公司|集团有限公司|集团|公司|商行|经营部|厂)/g;
      var mm;
      while ((mm = re.exec(line)) !== null) {
        var rawVal = cleanupCompany(mm[0]);
        if (rawVal) candidates.push({ value: rawVal, index: idx, score: 3 + (idx <= 6 ? 2 : 0) + (rawVal.length >= 6 ? 1 : 0) });
      }
      // OCR 常把中文逐字用空格分开：按 | / 多个空格切段、去掉段内空白后再找公司名
      line.split(/[|｜]|\s{2,}/).forEach(function (seg) {
        var cs = compact(seg);
        if (cs.indexOf(recipient) !== -1 && recipient) return;
        if (/收货单位|收货仓库|客户名称|客户单位|客户地址|购货单位|买方|本图片|内置演示|仅供演示/.test(cs)) return;
        var re2 = /[\u4e00-\u9fa5A-Za-z0-9（）()·]{2,30}?(?:有限责任公司|股份有限公司|有限公司|集团有限公司|集团|公司|商行|经营部|厂)/g;
        var m2;
        while ((m2 = re2.exec(cs)) !== null) {
          var v2 = cleanupCompany(m2[0]);
          if (v2) candidates.push({ value: v2, index: idx, score: 2 + (idx <= 6 ? 2 : 0) + (v2.length >= 6 ? 1 : 0) });
        }
      });
    });
    var all = labelled.concat(candidates);
    // 过滤误带上的抬头字符或收货方
    all.forEach(function (x) {
      if (/^[发受]/.test(x.value) && x.value.length > 4) x.value = x.value.replace(/^[发受]/, '');
      if (recipient && compact(x.value) === recipient) x.score -= 5;
    });
    all = all.filter(function (x) { return x.value && x.value.length >= 4 && x.value.length <= 40 && !(recipient && compact(x.value) === recipient); });
    all.sort(function (a, b) { return b.score - a.score || a.index - b.index; });
    return all.length ? all[0].value : '';
  }
  function extractOrderNo(flat) {
    var m = flat.match(/(?:订单编号|订单号|采购订单编号|采购订单号|采购单号|采购编号)[^A-Za-z0-9]{0,8}([A-Za-z0-9][A-Za-z0-9\-_/]{2,30})/i);
    return m ? m[1].toUpperCase() : '';
  }
  function extractDocNo(flat) {
    var m = flat.match(/(?:单据编号|单据号|发货单号|收货单号|送货单号|入库单号|单号)[^A-Za-z0-9]{0,8}([A-Za-z0-9][A-Za-z0-9\-_/]{2,30})/i);
    if (!m) m = flat.match(/(?:订单编号|订单号|采购订单编号|采购订单号|采购单号|采购编号)[^A-Za-z0-9]{0,8}([A-Za-z0-9][A-Za-z0-9\-_/]{2,30})/i);
    return m ? m[1].toUpperCase() : '';
  }
  function extractDate(flat) {
    var re = /(\d{4})[年\-\/.](\d{1,2})[月\-\/.](\d{1,2})日?/;
    var m = flat.match(new RegExp('(?:发货日期|到货日期|收货日期|送货日期|开单日期|单据日期|日期)[^0-9]{0,8}' + re.source));
    if (!m) m = flat.match(re);
    if (!m) return '';
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (!(y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
    return y + '-' + pad(mo) + '-' + pad(d);
  }
  function extractBatch(text) {
    var rawText = String(text || '');
    var m = compact(rawText).match(/(?:批次号?|批号)[：:]?([A-Za-z0-9\-_/]{3,30})/i);
    if (m) return m[1];
    var re = /(?:^|[^A-Za-z0-9])([A-Z]{1,5}[-_]?[0-9]{4,}(?:[-_][A-Za-z0-9]+)*)/i;
    m = rawText.match(re) || compact(rawText).match(re);
    if (!m) {
      m = rawText.match(/(?:^|\s)([\u4e00-\u9fa5A-Za-z]{1,4}[-_]?[0-9]{4,}(?:[-_][A-Za-z0-9]+)*)/);
    }
    return m ? m[1] : '';
  }
  function extractIncomingCode(text) {
    var rawText = String(text || '');
    var m = rawText.match(/(?:物料编码|材料编码|物料编号|货号|料号|编码|[编瘦]码)[：:]?\s*([A-Za-z0-9][A-Za-z0-9_/-]{1,24})/i);
    if (!m) {
      m = compact(rawText).match(/(?:物料编码|材料编码|物料编号|货号|料号|编码|[编瘦]码)[：:]?([A-Za-z0-9]{1,8}[-_][A-Za-z0-9-]{1,20})/i);
    }
    return m ? m[1].replace(/[-_/]+$/, '').toUpperCase() : '';
  }
  function extractAmount(text) {
    var line = String(text || '');
    var matches = line.match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}/g);
    if (!matches || !matches.length) return null;
    return num(matches[matches.length - 1]);
  }
  function unitFamily(unit) {
    if (!unit) return [];
    return UNIT_SYNONYMS[unit] || [unit];
  }
  function isNoiseLine(line) {
    var c = compact(line);
    if (!c) return true;
    if (/(材料名称|规格型号|规格及型号|批次号|单位数量|数量金额|金额合计|合计金额|合计大写|总计|小计|税额|价税合计|材料名称规格|品名规格)/.test(c)) return true;
    if (/(收货单位|收货仓库|联系电话|发货日期|到货日期|收货日期|发货单位.*盖章|供应商.*发货|本图片|内置演示|仅供演示|签字|签收|加盖|说明：|备注：|DELIVERYNOTE)/i.test(c)) return true;
    return false;
  }
  function isNameLike(line) {
    var c = compact(line);
    if (!c || c.length < 2 || c.length > 30) return false;
    if (/[<>{}[\]\\=+~`^]/.test(c)) return false;
    var cjk = (c.match(/[\u4e00-\u9fff]/g) || []).length;
    if (cjk < 2 || cjk / c.length < 0.45) return false;
    if (/^(材料名称|规格型号|批次号|单位|数量|金额|合计|总计|序号|备注)/.test(c)) return false;
    if (/(材料名称|规格型号|批次号|单位数量|金额|合计|总计|收货单位|收货仓库|发货单位|本图片|内置演示|签字|签收|备注|说明)/.test(c)) return false;
    if (/(编码|货号|料号)[：:]?[A-Za-z]{1,6}[-_]?[0-9]{2,7}/i.test(c)) return false;
    if (/\d{4,}/.test(c)) return false;
    if (!/[\u4e00-\u9fa5]/.test(c)) return false;
    if (findQtyUnit(line).qty != null) return false;
    if (/[¥￥]/.test(c)) return false;
    return true;
  }
  function findQtyUnit(line, preferredUnit) {
    var text = String(line || '');
    var found = [];
    UNIT_TOKENS.forEach(function (unit) {
      var u = escapeRegExp(unit);
      var re1 = new RegExp(u + '\\s*[:：]?\\s*(\\d+(?:\\.\\d+)?)', 'g');
      var re2 = new RegExp('(^|[^0-9A-Za-z.])?(\\d+(?:\\.\\d+)?)\\s*' + u, 'g');
      var m;
      while ((m = re1.exec(text)) !== null) {
        var q = num(m[1]);
        if (q != null && q > 0) found.push({ qty: q, unit: unit, index: m.index, end: m.index + m[0].length, raw: m[0], pattern: 1 });
      }
      while ((m = re2.exec(text)) !== null) {
        var q2 = num(m[2]);
        if (q2 != null && q2 > 0) found.push({ qty: q2, unit: unit, index: m.index + (m[1] ? m[1].length : 0), end: m.index + m[0].length, raw: m[0].trim(), pattern: 2 });
      }
    });
    // 去掉被更长单位包含的候选（例如“平方米”里识别出的“米”）
    found = found.filter(function (a) {
      return !found.some(function (b) { return b !== a && b.unit.length > a.unit.length && b.index <= a.index && b.end >= a.end; });
    });
    if (preferredUnit) {
      var fam = unitFamily(preferredUnit).map(function (s) { return s.toLowerCase(); });
      var pref = found.filter(function (x) { return fam.indexOf(x.unit.toLowerCase()) !== -1; });
      if (pref.length) found = pref;
    }
    if (!found.length) return { qty: null, unit: '', raw: '', index: -1 };
    found.sort(function (a, b) { return b.index - a.index; });
    return found[0];
  }
  function findQtyInLines(lines, anchorIdx, preferredUnit) {
    var order = [anchorIdx, anchorIdx + 1, anchorIdx - 1];
    for (var k = 0; k < 2; k++) {
      for (var j = 0; j < order.length; j++) {
        var idx = order[j];
        if (idx < 0 || idx >= lines.length) continue;
        var q = findQtyUnit(lines[idx], preferredUnit);
        if (q.qty != null) return { qty: q.qty, unit: q.unit, raw: q.raw, lineIndex: idx, preferredMatched: k === 0 };
      }
    }
    return null;
  }
  function compactLower(s) { return compact(s).toLowerCase(); }
  function levenshtein(a, b) {
    a = String(a || ''); b = String(b || '');
    var m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    var prev = new Array(n + 1), cur = new Array(n + 1), i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      var t = prev; prev = cur; cur = t;
    }
    return prev[n];
  }
  function similarity(a, b) {
    a = compactLower(a); b = compactLower(b);
    if (!a || !b) return 0;
    var d = levenshtein(a, b);
    return 1 - d / Math.max(a.length, b.length);
  }
  function inferSpecialty(text) {
    var c = compactLower(text);
    var best = null, bestScore = 0;
    SPECIALTY_RULES.forEach(function (rule) {
      var score = 0;
      rule.words.forEach(function (w) {
        if (c.indexOf(w) !== -1) score += w.length * (w.length >= 3 ? 1.5 : 1);
      });
      if (score > bestScore) { bestScore = score; best = rule.name; }
    });
    return best || '通用辅材';
  }
  function categoryForSpecialty(specialty) { return SPECIALTY_TO_CATEGORY[specialty] || '五金辅材'; }
  function cleanName(s) {
    return stripPipes(s).replace(/^[\s:：,，.。;；、\-—_]+|[\s:：,，.。;；、\-—_]+$/g, '').replace(/\s+/g, ' ').replace(/^(?:材料名称|品名|物料名称)[:：]?/g, '').trim().slice(0, 40);
  }
  function guessNameFromLine(line, incomingCode, batch, qtyRaw, amountRaw) {
    var c = compact(line);
    // OCR 常把序号和名称粘在一起（如“2防雨百叶…”）；没有标点的 1-2 位序号也剥掉，
    // 但保留 "304不锈钢板" 这类本身以数字开头的材料名称。
    c = c.replace(/^\d{1,2}(?:[.、)）]\s*)?(?=[\u4e00-\u9fff])/, '').replace(/^\d{1,3}[.、)）]/, '');
    if (incomingCode) c = c.replace(new RegExp('(?:物料编码|材料编码|物料编号|货号|料号|编码)?' + escapeRegExp(incomingCode), 'i'), '');
    c = c.replace(/(?:物料编码|材料编码|物料编号|货号|料号|编码|[编瘦]码)[：:]?/i, '');
    if (incomingCode) c = c.replace(new RegExp(escapeRegExp(incomingCode), 'i'), '');
    if (batch) c = c.replace(batch, '');
    if (qtyRaw) c = c.replace(escapeRegExp(compact(qtyRaw)), '');
    if (amountRaw) c = c.replace(escapeRegExp(compact(amountRaw)), '');
    c = c.replace(/[|｜]/g, '');
    // 名称后面紧跟描述词/参数时，先在描述词处截断，避免把“开口尺寸：…”读进名称
    var cut = c.search(/(?:开口尺寸|外形尺寸|公称尺寸|有效尺寸|尺寸|规格|型号|参数|材质|技术要求|要求|做法|颜色|厚度|壁厚|长度|宽度|高度|备注|说明|内衬|含|配|带|按)/);
    if (cut >= 2) {
      var pre = c.slice(0, cut);
      if ((pre.match(/[\u4e00-\u9fff]/g) || []).length >= 2) return cleanName(pre);
    }
    // 规格/型号起始：字母+数字，或数字+常见工程单位，或 数字×数字
    var m = c.match(/[A-Za-z]{1,7}[-_]?[A-Za-z0-9]*\d|[0-9]+(?:\.[0-9]+)?(?:mm|kV|MPa|kW|kg|m|V|A|W|℃|°|%)|[0-9]+[×xX*][0-9]+|(?:DN|dn|Φ|φ|δ)[0-9]/);
    var name = '';
    if (m && m.index >= 2) name = c.slice(0, m.index);
    if (!name || compact(name).length < 2) {
      // 兜底：去掉数字和规格字符后取连续中文串
      var cn = c.replace(/[A-Za-z0-9_\-./×xX*+°℃²³Φφδ%~]+/g, ' ');
      var chunks = cn.split(/\s+/).filter(function (x) { return x.length >= 2; });
      name = chunks.length ? chunks.slice(0, 3).join('') : c.slice(0, 24);
    }
    return cleanName(name);
  }
  function isDescriptionLike(line) {
    var c = compact(line);
    if (!c) return false;
    if (/(?:开口尺寸|外形尺寸|公称尺寸|有效尺寸|尺寸|规格|型号|参数|材质|技术要求|颜色|厚度|壁厚|长度|宽度|高度|备注|说明|要求|做法|内衬|缩小|放大|详见|参见)/.test(c)) return true;
    if (/^(?:带|按|含|配|满足|采用|刷|涂|镀|浸|内外|双面|单面)/.test(c)) return true;
    return false;
  }
  function looksLikeMaterialName(name) {
    var c = compact(name);
    if (!c || c.length < 2 || c.length > 30) return false;
    if ((c.match(/[\u4e00-\u9fff]/g) || []).length < 2) return false;
    if (isDescriptionLike(c)) return false;
    return /(百叶|风口|风管|风阀|风机|风幕|消声器|静压箱|散流器|阀|泵|水管|钢管|铜管|管材|管件|电缆|电线|母线|桥架|线槽|开关|插座|配电箱|配电柜|控制箱|灯具|灯泡|灯带|变压器|电机|仪表|传感器|探测器|报警器|按钮|模块|灭火器|消火栓|喷头|水带|水枪|灭火装置|七氟丙烷|泄压口|防火门|防火板|防火泥|堵料|钢板|铁板|铝板|镀锌板|彩钢板|型钢|角钢|槽钢|螺栓|螺母|螺钉|螺丝|垫片|法兰|支架|吊架|吊杆|卡箍|卡子|焊条|焊丝|胶带|胶水|油漆|涂料|水泥|砂浆|混凝土|砖|石材|瓷砖|石膏板|龙骨|吊顶|地板|门|窗|玻璃|锁|合页|铰链|拉手|保温棉|保温板|橡塑|密封胶条|胶条|软管|接头|弯头|三通|四通|变径|堵头|滤网|防虫网|格栅|网格|管卡|安全帽|手套|口罩|工作服|反光背心|劳保|水表|地漏|蹲便器|坐便器|洗手盆|淋浴器|便器|水箱|过滤器|滤芯|切割片|砂轮|钻头|砂纸|润滑油|润滑脂|玻璃胶|密封胶|发泡剂|防水卷材|止水带|井盖|检查井|雨水井|路缘石|沥青|电缆头|接线端子|断路器|接触器|继电器|避雷带|接地线|膨胀螺栓|自攻钉|铆钉|射钉|轴承|皮带|链条|滤袋|水嘴|龙头|减压阀|安全阀|止回阀|球阀|蝶阀|闸阀|截止阀|调节阀|平衡阀|温控阀|电动阀|电磁阀|排气阀|排污阀|疏水阀|压力表|温度计|流量计|液位计|散热器|暖气片|地暖管|分集水器|壁挂炉|锅炉|换热器|冷却塔|冷水机组|空调箱|新风机组|风机盘管|室内机|室外机|多联机|热泵|太阳能|集热器|消防泵|喷淋泵|稳压泵|气压罐|灭火毯|消防沙|消防服|逃生面具|担架|急救箱|洗涤盆|拖把池|蹲便|坐便|淋浴|电缆桥架|配电|控制柜|配电盘|照明|应急灯|指示牌|标志牌|标识牌)/i.test(c);
  }
  function deriveSpec(line, ctx) {
    ctx = ctx || {};
    var c = compact(line);
    c = c.replace(/^\d{1,2}(?:[.、)）]\s*)?(?=[\u4e00-\u9fff])/, '').replace(/^\d{1,3}[.、)）]/, '');
    if (ctx.incomingCode) c = c.replace(new RegExp('(?:物料编码|材料编码|物料编号|货号|料号|编码)?' + escapeRegExp(ctx.incomingCode), 'i'), '');
    c = c.replace(/(?:物料编码|材料编码|物料编号|货号|料号|编码|[编瘦]码)[：:]?/i, '');
    if (ctx.incomingCode) c = c.replace(new RegExp(escapeRegExp(ctx.incomingCode), 'i'), '');
    if (ctx.batch) c = c.replace(ctx.batch, '');
    c = c.replace(/[\u4e00-\u9fa5A-Za-z]{1,4}[-_]?20\d{2}[-_]\d{3,}[A-Za-z0-9-]*/g, ' ');
    if (ctx.qtyRaw) c = c.replace(escapeRegExp(compact(ctx.qtyRaw)), '');
    if (ctx.amountRaw) c = c.replace(escapeRegExp(compact(ctx.amountRaw)), '');
    c = c.replace(/\d{4}[年\-\/.]\d{1,2}[月\-\/.]\d{1,2}日?/g, '');
    c = c.replace(/[|｜]/g, ' ');
    if (ctx.name) {
      var nameC = compact(ctx.name).toLowerCase();
      var low = c.toLowerCase();
      var namePos = low.indexOf(nameC);
      if (namePos >= 0) c = c.slice(0, namePos) + c.slice(namePos + nameC.length);
    }
    c = c.replace(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}/g, ' ');
    c = c.replace(/^[\s:：,，.。;；、\-—_]+|[\s:：,，.。;；、\-—_]+$/g, '').replace(/\s+/g, ' ');
    return c.slice(0, 80);
  }
  function existingMatchScore(m, name) {
    var n = compactLower(name), mn = compactLower(m.name);
    if (!n || !mn) return 0;
    var score = similarity(n, mn);
    // 材料名完全一致 / 主要连续片段匹配时增加权重
    if (n === mn) return 1;
    if (n.length >= 4 && (mn.indexOf(n) !== -1 || n.indexOf(mn) !== -1)) score = Math.max(score, 0.9);
    return score;
  }

  /* ---------- 表格行解析（Excel / Word / TSV / CSV） ---------- */
  function detectDelimiter(line) {
    var s = String(line || '');
    if (s.indexOf('\t') !== -1) return '\t';
    if (s.indexOf('|') !== -1 && s.split('|').length >= 3) return '|';
    if (s.indexOf(',') !== -1 && s.split(',').length >= 3) return ',';
    if (s.indexOf(';') !== -1 && s.split(';').length >= 3) return ';';
    return '';
  }
  function splitDelimitedRow(line, delim) {
    var s = String(line == null ? '' : line);
    if (delim === '|') s = s.replace(/^\s*\|/, '').replace(/\|\s*$/, '');
    if (delim === '\t' || delim === '|') return s.split(delim).map(function (x) { return x.trim(); });
    var out = [], cur = '', quote = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '"') {
        if (quote && s[i + 1] === '"') { cur += '"'; i++; }
        else quote = !quote;
      } else if (ch === delim && !quote) {
        out.push(cur.trim()); cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out.map(function (x) { return x.replace(/^"(.*)"$/, '$1').trim(); });
  }
  function mapHeaderCells(cells) {
    var map = { name: -1, spec: -1, brand: -1, unit: -1, qty: -1, batch: -1, code: -1, specialty: -1, price: -1, amount: -1 };
    (cells || []).forEach(function (cell, i) {
      var c = compact(cell).toLowerCase();
      if (!c) return;
      if (map.name < 0 && /(材料名称|物料名称|产品名称|货物名称|品名|名称)/.test(c) && !/(规格|型号|品牌|单位|数量|专业|供应商|备注|联系人|电话)/.test(c)) map.name = i;
      else if (map.spec < 0 && /(规格型号|规格|型号|规格参数)/.test(c)) map.spec = i;
      else if (map.brand < 0 && /(品牌|厂牌|商标|生产厂家|制造商|厂家)/.test(c)) map.brand = i;
      else if (map.unit < 0 && /(单位|计量单位)/.test(c)) map.unit = i;
      else if (map.qty < 0 && /(数量|实收数量|入库数量|到货数量|收货数量|qty)/.test(c)) map.qty = i;
      else if (map.batch < 0 && /(批次|批号)/.test(c)) map.batch = i;
      else if (map.code < 0 && /(材料编码|物料编码|物料编号|材料编号|货号|料号|编码)/.test(c)) map.code = i;
      else if (map.specialty < 0 && /(专业|所属部门|使用系统)/.test(c)) map.specialty = i;
      else if (map.price < 0 && /(单价|含税单价|unitprice)/.test(c)) map.price = i;
      else if (map.amount < 0 && /(金额|小计|总价|合计金额|amount)/.test(c)) map.amount = i;
    });
    return map;
  }
  function isMappedTableHeader(map) {
    return map && map.name >= 0 && map.qty >= 0 && (map.spec >= 0 || map.unit >= 0 || map.brand >= 0 || map.code >= 0);
  }
  function parseNumCell(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    var s = String(value == null ? '' : value).replace(/[，,￥¥\s]/g, '');
    var m = s.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  }
  function cleanSpecCell(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().replace(/^(?:规格型号|规格|型号)[:：]?\s*/, '').slice(0, 100);
  }
  function parseStructuredTableRows(rawLines) {
    var rows = [], current = null, mappedHeaders = 0, seenRows = {};
    for (var li = 0; li < rawLines.length && rows.length < 500; li++) {
      var line = String(rawLines[li] == null ? '' : rawLines[li]).replace(/\r$/, '').trim();
      if (!line) continue;
      if (/^\[(?:工作表|sheet|表格)[:：]/i.test(line)) { current = null; continue; }
      var delim = detectDelimiter(line);
      if (!delim) continue;
      var cells = splitDelimitedRow(line, delim);
      var map = mapHeaderCells(cells);
      if (isMappedTableHeader(map)) { current = map; mappedHeaders++; continue; }
      if (!current || current.name >= cells.length || current.qty >= cells.length) continue;
      var rawName = cleanName(cells[current.name]);
      if (!rawName) continue;
      if (/^(合计|总计|小计|备注|制表|审核|批准|供应商|供应商名称|单据编号|材料名称|品名|物料名称|产品名称)$/.test(rawName.replace(/\s+/g, ''))) continue;
      var qtyCell = cells[current.qty] || '';
      var qtyInfo = findQtyUnit(qtyCell);
      var qty = parseNumCell(qtyCell);
      if (qty == null || qty <= 0) continue;
      if (qtyInfo.qty != null) qty = qtyInfo.qty;
      var unit = current.unit >= 0 && cells[current.unit] ? compact(cells[current.unit]).replace(/[，,；;]/g, '') : '';
      if (!unit) {
        unit = (qtyInfo.unit || '') || (qtyCell.match(/[\u4e00-\u9fa5]{1,3}$/) || [''])[0];
        if (/^(数量|金额|小计|合计)$/.test(unit)) unit = '';
      }
      var rawSpec = current.spec >= 0 ? cleanSpecCell(cells[current.spec]) : '';
      var brand = current.brand >= 0 ? cleanBrand(cells[current.brand]) : '';
      var batch = current.batch >= 0 ? String(cells[current.batch] || '').replace(/\s+/g, '') : '';
      var incomingCode = current.code >= 0 ? String(cells[current.code] || '').toUpperCase().replace(/^(?:材料编码|物料编码|物料编号|材料编号|货号|料号|编码)[:：]?\s*/, '') : '';
      var specialtyRaw = current.specialty >= 0 ? String(cells[current.specialty] || '').trim() : '';
      var price = current.price >= 0 ? parseNumCell(cells[current.price]) : null;
      var amount = current.amount >= 0 ? parseNumCell(cells[current.amount]) : null;
      var key = normalizeNameKey(rawName) + '|' + normalizeSpecKey(rawSpec) + '|' + qty + '|' + compact(unit) + '|' + li;
      if (seenRows[key]) continue;
      seenRows[key] = true;
      rows.push({
        rawName: rawName, rawSpec: rawSpec, brand: brand, unit: unit, qty: qty, batch: batch || '',
        incomingCode: incomingCode, specialtyRaw: specialtyRaw, price: price, amount: amount,
        evidence: compact(line).slice(0, 160), source: 'table'
      });
    }
    return { rows: rows, headers: mappedHeaders };
  }

  /* ---------- 拍照表格：Paddle OCR 行文本（空格分列，无 \\t）的二次解析 ---------- */
  function mapLooseHeader(cells) {
    var map = { name: -1, spec: -1, brand: -1, unit: -1, qty: -1, batch: -1, code: -1, specialty: -1, price: -1, amount: -1 };
    (cells || []).forEach(function (cell, i) {
      var t = compact(cell).toLowerCase();
      if (!t || /^(序号|序|项次|no\.?|no)$/.test(t)) return;
      if (map.name < 0 && /(材料名称|产品名称|物料名称|货物名称|品名)/.test(t)) map.name = i;
      else if (map.spec < 0 && /(规格型号|型号|规格)/.test(t)) map.spec = i;
      else if (map.brand < 0 && /(品牌|厂牌|商标|生产厂家|制造商)/.test(t)) map.brand = i;
      else if (map.unit < 0 && /(单位|计量单位)/.test(t)) map.unit = i;
      else if (map.qty < 0 && (/量/.test(t) && t.length <= 4) && !/单位|重量/.test(t)) map.qty = i;
      else if (map.batch < 0 && /(批次|批号)/.test(t)) map.batch = i;
      else if (map.code < 0 && /(材料编码|物料编码|编码|货号|料号)/.test(t)) map.code = i;
      else if (map.specialty < 0 && /专业/.test(t)) map.specialty = i;
      else if (map.price < 0 && /单价/.test(t)) map.price = i;
      else if (map.amount < 0 && /(金额|小计|金额|合计)/.test(t)) map.amount = i;
    });
    return map;
  }
  function isLooseHeader(map) {
    if (!map) return false;
    var mapped = ['name', 'spec', 'brand', 'unit', 'qty', 'batch', 'code', 'specialty', 'price', 'amount'].filter(function (k) { return map[k] >= 0; }).length;
    return map.name >= 0 && map.qty >= 0 && mapped >= 3;
  }
  function parseSpaceTableRows(rawLines) {
    var rows = [], header = null, headerCount = 0;
    for (var li = 0; li < rawLines.length && rows.length < 300; li++) {
      var line = String(rawLines[li] == null ? '' : rawLines[li]).replace(/\r$/, '').trim();
      if (!line) continue;
      var tokens = line.split(/\s+/).filter(Boolean);
      var hm = mapLooseHeader(tokens);
      if (isLooseHeader(hm)) { header = hm; headerCount++; continue; }
      if (!header) continue;
      var head = compact(line);
      if (/^(备注|说明|签收|合计|总计|送货人|收货人|经办人|制表|审核)/.test(head)) {
        if (rows.length) break;
        continue;
      }
      var rowText = line.replace(/^\s*\d{1,3}\s*[.、)）]?\s*/, '').replace(/^[A-Za-z]{1,2}\s+(?=[\u4e00-\u9fff])/, '').replace(/^[|｜]\s*/, '').trim();
      if (!rowText) continue;
      var qty = null, unit = '', core = '';
      var trimmed = rowText.replace(/[。）)】\]\s]+$/g, '');
      var trailingUnit = '';
      for (var ut = 0; ut < UNIT_TOKENS.length; ut++) {
        if (trimmed.slice(-UNIT_TOKENS[ut].length) === UNIT_TOKENS[ut]) { trailingUnit = UNIT_TOKENS[ut]; break; }
      }
      if (trailingUnit) {
        var beforeUnit = trimmed.slice(0, -trailingUnit.length).trim();
        var beforeQty = beforeUnit.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*$/);
        unit = trailingUnit;
        if (beforeQty) { qty = Number(beforeQty[1]); core = beforeUnit.slice(0, beforeQty.index).trim(); }
        else core = beforeUnit;
      } else {
        var qInfo = findQtyUnit(rowText);
        if (qInfo && qInfo.qty != null) {
          qty = qInfo.qty; unit = qInfo.unit;
          core = rowText.slice(0, qInfo.index).trim();
        } else {
          var mq = trimmed.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*$/);
          if (mq) { qty = Number(mq[1]); core = trimmed.slice(0, mq.index).trim(); }
          else core = trimmed;
        }
      }
      core = core.replace(/[|｜]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!core) continue;
      if (!qty && !unit) continue;
      // Paddle 的行文本把名称和型号放在同一行：型号从第一个字母/数字型号 token 开始
      var specIdx = core.search(/[A-Za-z][A-Za-z0-9()（）\-./:+×*°]*\d?[A-Za-z0-9()（）\-./:+×*°]*/);
      var rawName = specIdx > 0 ? core.slice(0, specIdx).trim() : (specIdx === 0 ? '' : core);
      var rawSpec = specIdx >= 0 ? core.slice(specIdx).trim() : '';
      rawName = cleanName(rawName);
      if (!rawName || !/[\u4e00-\u9fff]/.test(rawName) || compact(rawName).length < 2) continue;
      rawSpec = cleanSpecCell(rawSpec).replace(/\/\s*(\d)\s*[-:：]\s*(\d)(?=\s|$)/g, '/$1.$2');
      // 七氟丙烷柜式装置 GQQ 系列：照片/OCR 常把 /2.5 读成 /25
      if (/^GQQ\s*\d+\s*\/25$/i.test(rawSpec)) rawSpec = rawSpec.replace(/\/25$/i, '/2.5');
      rows.push({
        rawName: rawName, rawSpec: rawSpec, brand: '', unit: unit, qty: qty, batch: '', incomingCode: '',
        specialtyRaw: '', price: null, amount: null, evidence: head.slice(0, 160), source: 'ocr-space-table'
      });
    }
    return { rows: rows, headers: headerCount };
  }

  function classifyParsedRow(row, ctx) {
    ctx = ctx || {};
    var materials = ctx.materials || [];
    var knownSpecialties = ctx.specialties || [];
    var rawName = correctMaterialName(row.rawName || row.name || '');
    var rawSpec = cleanSpecCell(row.rawSpec || row.spec || '');
    if (rawSpec === '规格待补充') rawSpec = '';
    var rowBrand = cleanBrand(row.brand || '');
    var nameKey = normalizeNameKey(rawName);
    var specKey = normalizeSpecKey(rawSpec);
    var rawQty = row.qty == null || row.qty === '' ? null : Number(row.qty);
    if (!isFinite(rawQty)) rawQty = null;

    function makeExisting(m, method, score) {
      var item = {
        id: 'row_', rawName: rawName || m.name, rawSpec: rawSpec || m.spec, brand: rowBrand || m.brand || '',
        name: m.name, spec: m.spec, unit: m.unit, qty: rawQty,
        price: rawQty && row.amount != null ? round2(Number(row.amount) / rawQty) : (row.price != null ? Number(row.price) : null),
        amount: row.amount != null ? Number(row.amount) : null,
        batch: row.batch || '', incomingCode: row.incomingCode || '',
        materialId: m.id, match: 'existing', matchMethod: method, matchScore: score,
        specialty: m.specialty || (row.specialtyRaw ? canonicalSpecialty(row.specialtyRaw, knownSpecialties) : '通用辅材') || '通用辅材',
        category: m.category || categoryForSpecialty(m.specialty || '通用辅材'),
        specialtySource: 'material', evidence: row.evidence || '', warning: ''
      };
      if (row.unit && m.unit && row.unit !== m.unit) {
        var fam = unitFamily(m.unit).map(function (x) { return x.toLowerCase(); });
        if (fam.indexOf(String(row.unit).toLowerCase()) === -1) item.warning = '单据单位为「' + row.unit + '」，与库存单位「' + m.unit + '」不同，请核对数量。';
      }
      if (rawQty == null) item.warning = '已识别到该材料，但未能读出数量，请补充实收数量。';
      return item;
    }

    // 1）仓库材料编码最可靠
    if (row.incomingCode) {
      var codeKey = compactLower(row.incomingCode);
      for (var ci = 0; ci < materials.length; ci++) {
        if (materials[ci].code && compactLower(materials[ci].code) === codeKey) return makeExisting(materials[ci], 'code', 1);
      }
    }

    // 2）同名材料：按规格找已有规格；没有对应规格则在同名材料下新建规格
    var family = materials.filter(function (m) { return normalizeNameKey(m.name) === nameKey; });
    if (family.length) {
      var chosen = null, chosenScore = 0, chosenMethod = '';
      if (specKey) {
        for (var fi = 0; fi < family.length; fi++) {
          if (normalizeSpecKey(family[fi].spec) === specKey) { chosen = family[fi]; chosenScore = 1; chosenMethod = 'name+spec'; break; }
        }
      } else if (family.length === 1) {
        chosen = family[0]; chosenScore = 1; chosenMethod = 'name-only';
      }
      if (chosen) return makeExisting(chosen, chosenMethod, chosenScore);

      // 同名但规格不同（或未读出规格）：在已有材料名称下创建新规格
      var parent = family[0];
      var newSpec = rawSpec || '规格待补充';
      var parentSpecialty = parent.specialty || (row.specialtyRaw ? canonicalSpecialty(row.specialtyRaw, knownSpecialties) : inferSpecialty(parent.name + ' ' + newSpec));
      var ns = {
        id: 'row_', rawName: rawName, rawSpec: rawSpec, brand: rowBrand || parent.brand || '',
        name: parent.name, spec: newSpec, unit: row.unit || parent.unit, qty: rawQty,
        price: rawQty && row.amount != null ? round2(Number(row.amount) / rawQty) : (row.price != null ? Number(row.price) : null),
        amount: row.amount != null ? Number(row.amount) : null, batch: row.batch || '', incomingCode: row.incomingCode || '',
        materialId: null, match: 'new-spec', matchMethod: 'name+new-spec', matchScore: 1,
        specialty: parentSpecialty || '通用辅材', category: parent.category || categoryForSpecialty(parentSpecialty || '通用辅材'),
        familyName: parent.name, familyMaterialId: parent.id, familyCount: family.length,
        specialtySource: 'parent', evidence: row.evidence || '', warning: ''
      };
      if (!rawSpec) ns.warning = '同名称已有 ' + family.length + ' 个规格，但未识别到本次规格，已按新规格处理，请核对。';
      else if (row.unit && parent.unit && row.unit !== parent.unit) {
        var f2 = unitFamily(parent.unit).map(function (x) { return x.toLowerCase(); });
        if (f2.indexOf(String(row.unit).toLowerCase()) === -1) ns.warning = '单据单位为「' + row.unit + '」，与已有规格单位「' + parent.unit + '」不同，请核对。';
      }
      if (rawQty == null) ns.warning = '未能读出数量，请补充实收数量。';
      return ns;
    }

    // 3）没有同名材料：先做少量 OCR 错字的相似名称回退，再建议新建材料名称
    if (nameKey) {
      var best = null, bestNameScore = 0, bestSpecScore = 0, bestCombined = 0;
      materials.forEach(function (m) {
        var nsc = similarity(nameKey, normalizeNameKey(m.name));
        if (nsc < 0.55) return;
        var ssc = specKey ? similarity(specKey, normalizeSpecKey(m.spec)) : 0;
        var combined = specKey ? (nsc * 0.68 + ssc * 0.32) : nsc;
        if (combined > bestCombined) { bestCombined = combined; best = m; bestNameScore = nsc; bestSpecScore = ssc; }
      });
      if (best && bestNameScore >= 0.58) {
        if (!specKey || bestSpecScore >= 0.55) return makeExisting(best, specKey ? 'fuzzy-name+spec' : 'fuzzy-name', Math.round(bestCombined * 100) / 100);
        if (bestNameScore >= 0.8 && specKey) {
          // 名称高度相近但规格不同：按已有材料名称的新规格处理
          var fs = {
            id: 'row_', rawName: rawName, rawSpec: rawSpec, brand: rowBrand || best.brand || '',
            name: best.name, spec: rawSpec, unit: row.unit || best.unit, qty: rawQty,
            price: rawQty && row.amount != null ? round2(Number(row.amount) / rawQty) : (row.price != null ? Number(row.price) : null),
            amount: row.amount != null ? Number(row.amount) : null, batch: row.batch || '', incomingCode: row.incomingCode || '',
            materialId: null, match: 'new-spec', matchMethod: 'fuzzy-name+new-spec', matchScore: Math.round(bestNameScore * 100) / 100,
            specialty: best.specialty || '通用辅材', category: best.category || categoryForSpecialty(best.specialty || '通用辅材'),
            familyName: best.name, familyMaterialId: best.id, familyCount: 1, specialtySource: 'parent',
            evidence: row.evidence || '', warning: '材料名称与「' + best.name + '」高度相近，已作为该名称的新规格，请核对。'
          };
          return fs;
        }
      }
    }

    // 4）全新材料名称：专业优先取文档“专业”列，其次按材料名称/规格推断
    var explicit = row.specialtyRaw ? canonicalSpecialty(row.specialtyRaw, knownSpecialties) : '';
    var specialty = explicit || inferSpecialty(rawName + ' ' + rawSpec);
    var category = categoryForSpecialty(specialty);
    var newItem = {
      id: 'row_', rawName: rawName, rawSpec: rawSpec, brand: rowBrand,
      name: rawName, spec: rawSpec || '规格待补充', unit: row.unit || '', qty: rawQty,
      price: rawQty && row.amount != null ? round2(Number(row.amount) / rawQty) : (row.price != null ? Number(row.price) : null),
      amount: row.amount != null ? Number(row.amount) : null, batch: row.batch || '', incomingCode: row.incomingCode || '',
      materialId: null, match: 'new', matchMethod: row.source === 'table' ? 'table-new' : 'text-heuristic', matchScore: 0,
      specialty: specialty, category: category, specialtySource: explicit ? 'document' : 'inferred',
      evidence: row.evidence || '', warning: ''
    };
    if (!newItem.unit) newItem.warning = '未识别到计量单位，请补充。';
    else if (!rawSpec) newItem.warning = '未识别到规格，建议补充规格型号。';
    if (rawQty == null) newItem.warning = '未能读出数量，请补充实收数量。';
    return newItem;
  }

  function parse(text, opts) {
    opts = opts || {};
    var raw = String(text == null ? '' : text).replace(/\r/g, '\n').replace(/\u00a0/g, ' ');
    var lines = normLines(raw);
    var flat = compact(raw);
    var materials = Array.isArray(opts.materials) ? opts.materials : [];
    var warnings = [];
    var supplier = extractSupplier(raw, lines, opts);
    var deliveryNo = extractDocNo(flat);
    var orderNo = extractOrderNo(flat);
    var deliveryDate = extractDate(flat);
    var items = [];
    var usedMaterialIds = {};
    var usedLines = {};

    // ---------- 1）优先匹配已有材料（编码优先，其次名称） ----------
    materials.forEach(function (m) {
      if (!m || !m.code || !m.name) return;
      var codeKey = compactLower(m.code);
      var nameKey = compactLower(m.name);
      var codeIdx = -1, nameIdx = -1;
      for (var i = 0; i < lines.length; i++) {
        var lc = compactLower(lines[i]);
        if (codeIdx === -1 && lc.indexOf(codeKey) !== -1) codeIdx = i;
        if (nameIdx === -1 && lc.indexOf(nameKey) !== -1) nameIdx = i;
      }
      if (codeIdx === -1 && nameIdx === -1) return;
      var method = codeIdx !== -1 ? 'code' : 'exact-name';
      var anchor = codeIdx !== -1 ? codeIdx : nameIdx;
      var q = findQtyInLines(lines, anchor, m.unit);
      // 同名材料可能在文件名/页眉出现；如果在本行找不到数量，再在周围查找数量
      if (!q) {
        for (var k = Math.max(0, anchor - 1); k <= Math.min(lines.length - 1, anchor + 2); k++) {
          var qq = findQtyUnit(lines[k], m.unit);
          if (qq.qty != null) { q = { qty: qq.qty, unit: qq.unit, raw: qq.raw, lineIndex: k, preferredMatched: true }; break; }
        }
      }
      var qty = q ? q.qty : null;
      var qtyLine = q ? q.lineIndex : anchor;
      var ctxLine = lines[qtyLine] || lines[anchor] || '';
      // 数量行若没有批次号，尝试从相邻行取批次
      var batch = extractBatch(ctxLine);
      if (!batch) {
        for (var b = Math.max(0, anchor - 1); b <= Math.min(lines.length - 1, anchor + 1); b++) {
          var bb = extractBatch(lines[b]);
          if (bb) { batch = bb; break; }
        }
      }
      var amount = extractAmount(ctxLine);
      var item = {
        id: 'row_' + (items.length + 1),
        rawName: '', rawSpec: '',
        name: m.name, spec: m.spec, unit: m.unit,
        qty: qty, price: null, amount: amount,
        batch: batch || '', incomingCode: '',
        materialId: m.id, match: 'existing', matchMethod: method, matchScore: method === 'code' ? 1 : 1,
        specialty: m.specialty || '通用辅材', category: m.category || categoryForSpecialty(m.specialty || '通用辅材'),
        evidence: compact(ctxLine).slice(0, 140),
        warning: ''
      };
      if (q && q.unit && q.unit !== m.unit) {
        var fam = unitFamily(m.unit).map(function (x) { return x.toLowerCase(); });
        if (fam.indexOf(q.unit.toLowerCase()) === -1) item.warning = '单据单位为「' + q.unit + '」，与库存单位「' + m.unit + '」不同，请核对数量。';
      }
      if (qty == null) item.warning = '已识别到该材料，但未能读出数量，请补充实收数量。';
      if (item.warning) warnings.push(m.name + '：' + item.warning);
      items.push(item);
      usedMaterialIds[m.id] = true;
      usedLines[anchor] = true; usedLines[qtyLine] = true;
      if (nameIdx !== -1) usedLines[nameIdx] = true;
    });

    // ---------- 2）识别发货单上尚未建档的材料明细 ----------
    for (var li = 0; li < lines.length; li++) {
      if (usedLines[li]) continue;
      var line = lines[li];
      if (isNoiseLine(line)) continue;
      var qtyInfo = findQtyUnit(line);
      if (qtyInfo.qty == null) continue;
      var lc = compactLower(line);
      if (Object.keys(usedMaterialIds).length) {
        // 已被已有材料覆盖的行（或同一行包含其编码）不重复创建
        var hasKnown = materials.some(function (m) { return (m.code && lc.indexOf(compactLower(m.code)) !== -1) || lc.indexOf(compactLower(m.name)) !== -1; });
        if (hasKnown) continue;
      }
      var incomingCode = extractIncomingCode(line);
      if (!incomingCode && li + 1 < lines.length) incomingCode = extractIncomingCode(lines[li + 1]);
      var batch = extractBatch(line);
      var amount = extractAmount(line);
      var prevName = '';
      for (var pj = li - 1; pj >= Math.max(0, li - 2); pj--) {
        if (usedLines[pj]) continue;
        if (isNameLike(lines[pj])) { prevName = cleanName(lines[pj]); break; }
      }
      var name;
      if (prevName) name = prevName;
      else name = guessNameFromLine(line, incomingCode, batch, qtyInfo.raw, amount != null ? String(amount) : '');
      if (!name || compact(name).length < 2) continue;
      // 对没有编码、且 OCR 名称有少量错字的情况，尝试相似名称回退
      var best = null, bestScore = 0;
      materials.forEach(function (m) {
        if (usedMaterialIds[m.id]) return;
        if (qtyInfo.unit && m.unit && m.unit !== qtyInfo.unit && unitFamily(m.unit).map(function (x) { return x.toLowerCase(); }).indexOf(qtyInfo.unit.toLowerCase()) === -1) return;
        var sc = existingMatchScore(m, name);
        if (sc > bestScore) { bestScore = sc; best = m; }
      });
      if (best && bestScore >= 0.58) {
        var fam2 = unitFamily(best.unit).map(function (x) { return x.toLowerCase(); });
        var eItem = {
          id: 'row_' + (items.length + 1), rawName: name, rawSpec: '',
          name: best.name, spec: best.spec, unit: best.unit, qty: qtyInfo.qty, price: null, amount: amount,
          batch: batch || '', incomingCode: incomingCode || '', materialId: best.id, match: 'existing', matchMethod: 'fuzzy-name', matchScore: Math.round(bestScore * 100) / 100,
          specialty: best.specialty || '通用辅材', category: best.category || '电气材料',
          evidence: compact(line).slice(0, 140), warning: ''
        };
        if (qtyInfo.unit && best.unit && fam2.indexOf(qtyInfo.unit.toLowerCase()) === -1) eItem.warning = '单据单位为「' + qtyInfo.unit + '」，与库存单位「' + best.unit + '」不同，请核对数量。';
        if (eItem.warning) warnings.push(best.name + '：' + eItem.warning);
        items.push(eItem);
        usedMaterialIds[best.id] = true; usedLines[li] = true;
        continue;
      }
      var parsedSpec = deriveSpec(line, { name: name, incomingCode: incomingCode, batch: batch, qtyRaw: qtyInfo.raw, amountRaw: amount != null ? String(amount) : '' });
      if (!parsedSpec) parsedSpec = '规格待补充';
      var specialty = inferSpecialty(name + ' ' + parsedSpec);
      var category = categoryForSpecialty(specialty);
      var newItem = {
        id: 'row_' + (items.length + 1), rawName: name, rawSpec: parsedSpec,
        name: name, spec: parsedSpec, unit: qtyInfo.unit, qty: qtyInfo.qty,
        price: amount && qtyInfo.qty ? round2(amount / qtyInfo.qty) : null,
        amount: amount, batch: batch || '', incomingCode: incomingCode || '',
        materialId: null, match: 'new', matchMethod: 'text-heuristic', matchScore: 0,
        specialty: specialty, category: category,
        evidence: compact(line).slice(0, 140), warning: ''
      };
      items.push(newItem);
      usedLines[li] = true;
    }

    // 保留文档中的出现顺序：编码匹配的顺序按原材料表，需要按证据所在行重新排序
    items.forEach(function (it, i) { it._order = i; });
    // 用 evidence 在原文中的大致位置排序，无法定位的保持原顺序
    items.sort(function (a, b) {
      var ai = flat.indexOf(compact(a.evidence).slice(0, 14));
      var bi = flat.indexOf(compact(b.evidence).slice(0, 14));
      if (ai < 0) ai = 1e9 + a._order; if (bi < 0) bi = 1e9 + b._order;
      return ai - bi;
    });
    items.forEach(function (it, i) { it.id = 'row_' + (i + 1); delete it._order; });

    if (!items.length) warnings.push('未识别到可入库的材料明细。请确认单据清晰、包含材料名称与数量，或改用手工录入。');
    if (!deliveryDate) { deliveryDate = opts.today || ''; }
    if (!supplier) warnings.push('未识别到供货单位，可在确认页补充。');
    if (!deliveryNo) warnings.push('未识别到单据编号，可在确认页补充。');
    if (!orderNo) warnings.push('未识别到订单编号，请在确认页补充（入库登记必填）。');

    return {
      supplier: supplier, orderNo: orderNo, deliveryNo: deliveryNo, deliveryDate: deliveryDate,
      items: items, warnings: warnings, rawText: raw
    };
  }

  function parseV2(text, opts) {
    opts = opts || {};
    var raw = String(text == null ? '' : text).replace(/\r/g, '\n').replace(/\u00a0/g, ' ');
    var rawLines = raw.split('\n').filter(function (l) { return l.trim() !== ''; });
    var lines = normLines(raw);
    var flat = compact(raw);
    var materials = Array.isArray(opts.materials) ? opts.materials : [];
    var knownSpecialties = Array.isArray(opts.specialties) ? opts.specialties.slice() : [];
    var knownBrands = [];
    materials.forEach(function (m) { if (m && m.brand && knownBrands.indexOf(m.brand) === -1) knownBrands.push(m.brand); });
    var warnings = [];
    var supplier = extractSupplier(raw, lines, opts);
    var deliveryNo = extractDocNo(flat);
    var orderNo = extractOrderNo(flat);
    var deliveryDate = extractDate(flat);
    var docSpecialtyRaw = extractExplicitSpecialtyText(raw);
    var docSpecialty = docSpecialtyRaw ? canonicalSpecialty(docSpecialtyRaw, knownSpecialties) : '';
    var items = [];
    var usedLines = {};
    var usedMaterialIds = {};

    // ---------- 1）表格 / 文档：按列解析，支持品牌、专业列与同名多规格 ----------
    var table = parseStructuredTableRows(rawLines);
    if (!table.rows.length && opts.preferSpaceTable) {
      var looseTable = parseSpaceTableRows(rawLines);
      if (looseTable.rows.length) table = looseTable;
    }
    if (table.rows.length) {
      table.rows.forEach(function (row) {
        if (!row.specialtyRaw && docSpecialty) row.specialtyRaw = docSpecialty;
        var item = classifyParsedRow(row, { materials: materials, specialties: knownSpecialties });
        items.push(item);
      });
      // 同一材料名称的多个规格共享单位；OCR 漏掉单位列时从同名称行补全
      var unitsByName = {};
      items.forEach(function (it) {
        if (!it.unit || !it.name) return;
        if (!unitsByName[it.name]) unitsByName[it.name] = {};
        unitsByName[it.name][it.unit] = true;
      });
      items.forEach(function (it) {
        if (it.unit || !it.name || !unitsByName[it.name]) return;
        var units = Object.keys(unitsByName[it.name]);
        if (units.length === 1) {
          it.unit = units[0];
          if (it.warning && /未识别到计量单位/.test(it.warning)) it.warning = '';
        }
      });
    } else {
      // ---------- 2）OCR / PDF 文本：先按仓库编码锁定已有 SKU ----------
      materials.forEach(function (m) {
        if (!m || !m.code || !m.name) return;
        var codeKey = compactLower(m.code);
        var codeIdx = -1;
        for (var i = 0; i < lines.length; i++) {
          if (compactLower(lines[i]).indexOf(codeKey) !== -1) { codeIdx = i; break; }
        }
        if (codeIdx === -1 || usedMaterialIds[m.id]) return;
        var anchor = codeIdx;
        var q = findQtyInLines(lines, anchor, m.unit);
        if (!q) {
          for (var k = Math.max(0, anchor - 1); k <= Math.min(lines.length - 1, anchor + 2); k++) {
            var qq = findQtyUnit(lines[k], m.unit);
            if (qq.qty != null) { q = { qty: qq.qty, unit: qq.unit, raw: qq.raw, lineIndex: k }; break; }
          }
        }
        var qty = q ? q.qty : null;
        var qtyLine = q ? q.lineIndex : anchor;
        var ctxLine = lines[qtyLine] || lines[anchor] || '';
        var batch = extractBatch(ctxLine);
        if (!batch) {
          for (var b = Math.max(0, anchor - 1); b <= Math.min(lines.length - 1, anchor + 1); b++) {
            var bb = extractBatch(lines[b]); if (bb) { batch = bb; break; }
          }
        }
        var amount = extractAmount(ctxLine);
        var brand = extractBrandFromText(ctxLine, knownBrands) || extractBrandFromText(lines[anchor] || '', knownBrands) || m.brand || '';
        var item = {
          id: 'row_', rawName: '', rawSpec: '', brand: brand,
          name: m.name, spec: m.spec, unit: m.unit, qty: qty, price: null, amount: amount,
          batch: batch || '', incomingCode: m.code, materialId: m.id, match: 'existing', matchMethod: 'code', matchScore: 1,
          specialty: m.specialty || '通用辅材', category: m.category || categoryForSpecialty(m.specialty || '通用辅材'),
          specialtySource: 'material', evidence: compact(ctxLine).slice(0, 160), warning: ''
        };
        if (q && q.unit && q.unit !== m.unit) {
          var fam = unitFamily(m.unit).map(function (x) { return x.toLowerCase(); });
          if (fam.indexOf(q.unit.toLowerCase()) === -1) item.warning = '单据单位为「' + q.unit + '」，与库存单位「' + m.unit + '」不同，请核对数量。';
        }
        if (qty == null) item.warning = '已识别到该材料，但未能读出数量，请补充实收数量。';
        items.push(item); usedMaterialIds[m.id] = true;
        usedLines[anchor] = true; usedLines[qtyLine] = true;
      });

      // ---------- 3）其余明细行：名称 + 规格 + 品牌 → 已有规格 / 同名新规格 / 新名称 ----------
      for (var li = 0; li < lines.length; li++) {
        if (usedLines[li]) continue;
        var line = lines[li];
        if (isNoiseLine(line)) continue;
        var qtyInfo = findQtyUnit(line);
        if (qtyInfo.qty == null) continue;
        var incomingCode = extractIncomingCode(line);
        if (!incomingCode && li + 1 < lines.length) incomingCode = extractIncomingCode(lines[li + 1]);
        if (incomingCode) {
          var codeHz = materials.filter(function (m) { return compactLower(m.code) === compactLower(incomingCode); })[0];
          if (codeHz && usedMaterialIds[codeHz.id]) continue;
        }
        var batch = extractBatch(line);
        var amount = extractAmount(line);
        var prevName = '', prevNotes = [];
        for (var pj = li - 1; pj >= Math.max(0, li - 3); pj--) {
          if (usedLines[pj]) continue;
          if (!isNameLike(lines[pj])) continue;
          var pv = cleanName(lines[pj]);
          if (isDescriptionLike(pv)) { prevNotes.unshift(pv); continue; }
          prevName = pv; break;
        }
        var selfName = guessNameFromLine(line, incomingCode, batch, qtyInfo.raw, amount != null ? String(amount) : '');
        var name = '';
        if (looksLikeMaterialName(selfName)) name = selfName;
        else if (prevName) name = prevName;
        else name = selfName;
        if (!name || compact(name).length < 2) continue;
        var rawSpec = deriveSpec(line, { name: name, incomingCode: incomingCode, batch: batch, qtyRaw: qtyInfo.raw, amountRaw: amount != null ? String(amount) : '' });
        if (prevNotes.length) rawSpec = (rawSpec ? rawSpec + '；' : '') + prevNotes.join('；');
        var brand = extractBrandFromText(line, knownBrands);
        if (!brand && li - 1 >= 0) brand = extractBrandFromText(lines[li - 1], knownBrands);
        var rawRow = {
          rawName: name, rawSpec: rawSpec, brand: brand || '', unit: qtyInfo.unit, qty: qtyInfo.qty,
          batch: batch || '', incomingCode: incomingCode || '', specialtyRaw: docSpecialty || '',
          price: null, amount: amount, evidence: compact(line).slice(0, 160), source: 'ocr'
        };
        var item2 = classifyParsedRow(rawRow, { materials: materials, specialties: knownSpecialties });
        items.push(item2);
        usedLines[li] = true;
        if (item2.match === 'existing' && item2.materialId) usedMaterialIds[item2.materialId] = true;
      }
    }

    // 保持文档中出现的顺序
    items.forEach(function (it, i) { it._order = i; });
    items.sort(function (a, b) {
      var ai = flat.indexOf(compact(a.evidence).slice(0, 14));
      var bi = flat.indexOf(compact(b.evidence).slice(0, 14));
      if (ai < 0) ai = 1e9 + a._order; if (bi < 0) bi = 1e9 + b._order;
      return ai - bi;
    });
    items.forEach(function (it, i) {
      it.id = 'row_' + (i + 1); delete it._order;
      if (it.warning) warnings.push(it.name + '：' + it.warning);
    });

    if (!items.length) warnings.push('未识别到可入库的材料明细。请确认单据清晰、包含材料名称与数量，或改用手工录入。');
    if (!deliveryDate) deliveryDate = opts.today || '';
    if (!supplier) warnings.push('未识别到供货单位，可在确认页补充。');
    if (!deliveryNo) warnings.push('未识别到单据编号，可在确认页补充。');
    if (!orderNo) warnings.push('未识别到订单编号，请在确认页补充（入库登记必填）。');

    return {
      supplier: supplier, orderNo: orderNo, deliveryNo: deliveryNo, deliveryDate: deliveryDate,
      items: items, warnings: warnings, rawText: raw,
      tableDetected: table.rows.length > 0, tableHeaders: table.headers
    };
  }

  return {
    parse: parseV2,
    inferSpecialty: inferSpecialty,
    categoryForSpecialty: categoryForSpecialty,
    canonicalSpecialty: canonicalSpecialty,
    normalizeSpecKey: normalizeSpecKey,
    parseStructuredTableRows: parseStructuredTableRows,
    classifyParsedRow: classifyParsedRow,
    findQtyUnit: findQtyUnit,
    extractDocNo: extractDocNo,
    extractOrderNo: extractOrderNo,
    extractDate: extractDate,
    extractSupplier: extractSupplier,
    extractBatch: extractBatch,
    similarity: similarity
  };
});
