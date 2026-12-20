/* 机电云仓 · 演示数据种子（所有日期均相对首次打开时间生成） */
(function () {
  'use strict';

  var CATEGORIES = ['电气材料', '给排水材料', '暖通材料', '消防材料', '五金辅材', '劳保用品'];
  var SPECIALTY_BY_CATEGORY = {
    '电气材料': '电气专业',
    '给排水材料': '给排水专业',
    '暖通材料': '暖通专业',
    '消防材料': '消防专业',
    '五金辅材': '通用辅材',
    '劳保用品': '公共劳保'
  };

  var USERS = [
    { id: 'u_zhang', name: '张伟', role: 'applicant', title: '电气施工员', team: '电气施工一班', phone: '138 8821 1024', color: '#315BDF', soft: '#EAF0FF' },
    { id: 'u_chen', name: '陈浩', role: 'applicant', title: '给排水班组长', team: '给排水施工一班', phone: '139 8872 6051', color: '#0E8F83', soft: '#E4F7F4' },
    { id: 'u_li', name: '李强', role: 'approver', title: '项目技术负责人', team: '项目管理部', phone: '137 0066 2188', color: '#7357D9', soft: '#F0EDFF' },
    { id: 'u_wang', name: '王敏', role: 'warehouse', title: '仓库管理员', team: '物资设备部', phone: '136 7721 9036', color: '#0C9B6E', soft: '#E7F8F0' }
  ];

  var PROJECTS = [
    { id: 'p1', name: '云岭智造产业园一期机电安装工程', shortName: '云岭产业园项目', code: 'YL-2026-JD-01', address: '昆明市经开区信息产业基地', managerId: 'u_li', status: '施工中', supervisionUnit: '云南云岭工程监理有限公司', usePart: '1#楼', subcontractor: '/' },
    { id: 'p2', name: '滇中新区综合楼机电改造工程', shortName: '滇中综合楼项目', code: 'DZ-2026-JD-03', address: '滇中新区空港经济区', managerId: 'u_li', status: '施工中', supervisionUnit: '滇中新区建设工程监理有限公司', usePart: '综合楼', subcontractor: '/' },
    { id: 'p3', name: '曲靖新能源电池厂房机电安装工程', shortName: '曲靖厂房项目', code: 'QJ-2026-JD-02', address: '曲靖市国家级经济技术开发区', managerId: 'u_li', status: '施工中', supervisionUnit: '曲靖市建设工程监理有限公司', usePart: '主厂房', subcontractor: '/' }
  ];

  var MATERIAL_DEFS = [
    { code: 'DQ-001', name: '低烟无卤交联电力电缆', spec: 'WDZ-YJY-0.6/1kV 4×25+1×16', category: '电气材料', unit: '米', stock: 860, safetyStock: 200, location: 'A区-01-03', price: 86.5, supplier: '云岭线缆有限公司' },
    { code: 'DQ-002', name: '铜芯聚氯乙烯绝缘电线', spec: 'BV 2.5mm² 红色 100m/卷', category: '电气材料', unit: '卷', stock: 46, safetyStock: 15, location: 'A区-01-05', price: 238, supplier: '云岭线缆有限公司' },
    { code: 'DQ-003', name: '热镀锌焊接钢管', spec: 'SC50×3.5mm 6m/根', category: '电气材料', unit: '根', stock: 118, safetyStock: 30, location: 'A区-02-01', price: 98, supplier: '春城管业有限公司' },
    { code: 'DQ-004', name: '热浸镀锌电缆桥架', spec: '200×100mm 含盖板 2m/节', category: '电气材料', unit: '节', stock: 86, safetyStock: 30, location: 'A区-02-04', price: 126, supplier: '滇峰电气设备有限公司' },
    { code: 'DQ-005', name: '动力配电箱', spec: 'XL-21 明装 380V 含断路器', category: '电气材料', unit: '台', stock: 6, safetyStock: 3, location: 'B区-01-01', price: 1850, supplier: '滇峰电气设备有限公司' },
    { code: 'DQ-006', name: '铜接线端子', spec: 'DT-25 镀锡', category: '电气材料', unit: '个', stock: 480, safetyStock: 100, location: 'C区-01-02', price: 4.2, supplier: '滇峰电气设备有限公司' },
    { code: 'DQ-007', name: '冷缩电缆终端头', spec: '10kV 三芯户内 25-50mm²', category: '电气材料', unit: '套', stock: 9, safetyStock: 6, location: 'C区-01-05', price: 268, supplier: '滇峰电气设备有限公司' },
    { code: 'DQ-008', name: 'LED免维护工矿灯', spec: '150W IP65 220V 吊装', category: '电气材料', unit: '盏', stock: 18, safetyStock: 20, location: 'C区-02-03', price: 285, supplier: '云岭照明科技有限公司' },
    { code: 'DQ-009', name: '86型五孔暗装插座', spec: '250V 10A 白色', category: '电气材料', unit: '个', stock: 220, safetyStock: 60, location: 'C区-02-06', price: 12.5, supplier: '滇峰电气设备有限公司' },
    { code: 'DQ-010', name: 'PVC阻燃接线盒', spec: '86型 暗装', category: '电气材料', unit: '个', stock: 680, safetyStock: 150, location: 'C区-03-01', price: 1.8, supplier: '滇峰电气设备有限公司' },

    { code: 'JS-001', name: 'PPR冷水管', spec: 'dn32 PN1.6 4m/根', category: '给排水材料', unit: '根', stock: 95, safetyStock: 30, location: 'D区-01-01', price: 22.5, supplier: '春城管业有限公司' },
    { code: 'JS-002', name: 'PPR热熔90°弯头', spec: 'dn32 PN1.6', category: '给排水材料', unit: '个', stock: 360, safetyStock: 80, location: 'D区-01-04', price: 3.2, supplier: '春城管业有限公司' },
    { code: 'JS-003', name: '黄铜螺纹闸阀', spec: 'DN50 PN16 内螺纹', category: '给排水材料', unit: '个', stock: 6, safetyStock: 8, location: 'D区-02-02', price: 148, supplier: '滇峰阀业有限公司' },
    { code: 'JS-004', name: '热镀锌钢管', spec: 'DN100×4.0mm 6m/根', category: '给排水材料', unit: '根', stock: 42, safetyStock: 15, location: 'D区-02-04', price: 388, supplier: '春城管业有限公司' },
    { code: 'JS-005', name: '沟槽式卡箍', spec: 'DN100 PN16 球墨铸铁', category: '给排水材料', unit: '个', stock: 66, safetyStock: 20, location: 'D区-03-01', price: 16.8, supplier: '春城管业有限公司' },
    { code: 'JS-006', name: '潜水排污泵', spec: '50WQ15-15-1.5 380V', category: '给排水材料', unit: '台', stock: 4, safetyStock: 2, location: 'E区-01-01', price: 1860, supplier: '滇峰泵业有限公司' },
    { code: 'JS-007', name: 'PVC-U排水管', spec: 'dn110×3.2mm 4m/根', category: '给排水材料', unit: '根', stock: 36, safetyStock: 12, location: 'D区-04-01', price: 48, supplier: '春城管业有限公司' },

    { code: 'NT-001', name: '镀锌钢板矩形风管', spec: 'δ=0.75mm 1000×400', category: '暖通材料', unit: '平方米', stock: 130, safetyStock: 40, location: 'F区-01-02', price: 128, supplier: '西南通风设备有限公司' },
    { code: 'NT-002', name: '橡塑保温板', spec: 'B1级 δ=25mm 10m²/卷', category: '暖通材料', unit: '卷', stock: 8, safetyStock: 10, location: 'F区-02-01', price: 186, supplier: '西南通风设备有限公司' },
    { code: 'NT-003', name: '手动对开多叶调节阀', spec: '1000×400 镀锌', category: '暖通材料', unit: '个', stock: 7, safetyStock: 4, location: 'F区-02-04', price: 320, supplier: '西南通风设备有限公司' },
    { code: 'NT-004', name: '卧式暗装风机盘管', spec: 'FP-102WA 中静压', category: '暖通材料', unit: '台', stock: 16, safetyStock: 6, location: 'G区-01-01', price: 890, supplier: '云岭暖通设备有限公司' },
    { code: 'NT-005', name: '镀锌风管法兰角钢', spec: 'L40×4 6m/根', category: '暖通材料', unit: '根', stock: 74, safetyStock: 20, location: 'F区-03-02', price: 58, supplier: '西南通风设备有限公司' },

    { code: 'XF-001', name: '热镀锌消防钢管', spec: 'DN65×3.75mm 6m/根', category: '消防材料', unit: '根', stock: 58, safetyStock: 20, location: 'G区-02-02', price: 168, supplier: '云安消防设备有限公司' },
    { code: 'XF-002', name: '湿式报警阀', spec: 'ZSFZ DN150 1.6MPa', category: '消防材料', unit: '套', stock: 2, safetyStock: 2, location: 'H区-01-01', price: 2450, supplier: '云安消防设备有限公司' },
    { code: 'XF-003', name: '下垂型洒水喷头', spec: 'ZSTZ 15-68℃ K=80', category: '消防材料', unit: '个', stock: 420, safetyStock: 100, location: 'H区-01-03', price: 6.5, supplier: '云安消防设备有限公司' },
    { code: 'XF-004', name: '室内消火栓箱', spec: '800×650×240 含DN65栓口', category: '消防材料', unit: '套', stock: 12, safetyStock: 5, location: 'H区-02-01', price: 680, supplier: '云安消防设备有限公司' },

    { code: 'GJ-001', name: '不锈钢焊条', spec: 'E308L Φ2.5 5kg/包', category: '五金辅材', unit: '包', stock: 24, safetyStock: 8, location: 'I区-01-02', price: 138, supplier: '云岭机电物资有限公司' },
    { code: 'GJ-002', name: '树脂切割片', spec: 'Φ350 增强型', category: '五金辅材', unit: '片', stock: 20, safetyStock: 30, location: 'I区-01-04', price: 9.8, supplier: '云岭机电物资有限公司' },
    { code: 'GJ-003', name: '镀锌膨胀螺栓', spec: 'M10×100', category: '五金辅材', unit: '套', stock: 500, safetyStock: 100, location: 'I区-02-01', price: 1.25, supplier: '云岭机电物资有限公司' },
    { code: 'GJ-004', name: 'PVC电工绝缘胶带', spec: '18mm×20m 黑色', category: '五金辅材', unit: '卷', stock: 130, safetyStock: 40, location: 'I区-02-04', price: 3.5, supplier: '云岭机电物资有限公司' },
    { code: 'GJ-005', name: '热镀锌全螺纹丝杆', spec: 'M10 3m/根', category: '五金辅材', unit: '根', stock: 68, safetyStock: 20, location: 'I区-03-01', price: 22, supplier: '云岭机电物资有限公司' },

    { code: 'LB-001', name: 'ABS安全帽', spec: 'V型 黄色 印字', category: '劳保用品', unit: '顶', stock: 38, safetyStock: 20, location: 'J区-01-01', price: 22, supplier: '建工劳保用品有限公司' },
    { code: 'LB-002', name: '12kV绝缘手套', spec: '橡胶 双', category: '劳保用品', unit: '双', stock: 16, safetyStock: 8, location: 'J区-01-03', price: 68, supplier: '建工劳保用品有限公司' },
    { code: 'LB-003', name: 'KN95防尘口罩', spec: '折叠式 带呼吸阀', category: '劳保用品', unit: '只', stock: 260, safetyStock: 100, location: 'J区-01-05', price: 2.8, supplier: '建工劳保用品有限公司' },
    { code: 'LB-004', name: '荧光反光背心', spec: '荧光黄 均码', category: '劳保用品', unit: '件', stock: 52, safetyStock: 20, location: 'J区-02-02', price: 18, supplier: '建工劳保用品有限公司' }
  ];

  var REQUEST_DEFS = [
    {
      id: 'req_seed_001', status: 'completed', applicantId: 'u_zhang', projectId: 'p1', ageMin: 7200,
      usePart: 'B座制冷机房', purpose: '冷冻水管道支架安装及阀门保温', urgency: 'normal', needOffsetDays: 2,
      approval: { afterMin: 32, comment: '同意领用，余料请及时办理退库。' },
      issue: { afterMin: 95, note: '按批准数量一次发放。' },
      items: [['NT-002', 6, 6], ['GJ-005', 20, 20]]
    },
    {
      id: 'req_seed_002', status: 'rejected', applicantId: 'u_chen', projectId: 'p1', ageMin: 4320,
      usePart: 'C区给排水立管', purpose: '立管检修阀门更换', urgency: 'normal', needOffsetDays: 1,
      reject: { afterMin: 26, comment: '申请数量超出本月用料计划，且当前库存不足，请核减后重新申报。' },
      items: [['JS-003', 10, 0]]
    },
    {
      id: 'req_seed_003', status: 'completed', applicantId: 'u_zhang', projectId: 'p1', ageMin: 2880,
      usePart: 'A座屋面', purpose: '屋面防雷接地及等电位联结', urgency: 'normal', needOffsetDays: 2,
      approval: { afterMin: 22, comment: '同意，按防雷接地施工图领用。' },
      issue: { afterMin: 75, note: '一次发放，余料随完工退库。' },
      items: [['DQ-004', 12, 12], ['DQ-006', 40, 40]]
    },
    {
      id: 'req_seed_004', status: 'cancelled', applicantId: 'u_zhang', projectId: 'p1', ageMin: 1440,
      usePart: 'A座四层', purpose: '临时照明灯具增补', urgency: 'normal', needOffsetDays: 1,
      cancel: { afterMin: 40, note: '施工顺序调整，暂不领用。' },
      items: [['DQ-008', 6, 0]]
    },
    {
      id: 'req_seed_005', status: 'completed', applicantId: 'u_chen', projectId: 'p2', ageMin: 5760,
      usePart: '综合楼三层东区', purpose: '自动喷水灭火系统支管改造', urgency: 'normal', needOffsetDays: 2,
      approval: { afterMin: 25, comment: '同意，请结合停水窗口组织施工。' },
      issue: { afterMin: 70, note: '按批准数量发放。' },
      items: [['XF-001', 6, 6], ['XF-003', 24, 24]]
    },
    {
      id: 'req_seed_006', status: 'completed', applicantId: 'u_chen', projectId: 'p1', ageMin: 1560,
      usePart: 'A座地下室', purpose: '消防喷淋分支管及末端试水装置安装', urgency: 'urgent', needOffsetDays: 1,
      approval: { afterMin: 20, comment: '同意，加急办理，保障消防水系统试压节点。' },
      issue: { afterMin: 60, note: '加急发料，已核对规格与数量。' },
      items: [['XF-003', 60, 60], ['XF-001', 8, 8]]
    },
    {
      id: 'req_seed_007', status: 'completed', applicantId: 'u_zhang', projectId: 'p1', ageMin: 300,
      usePart: 'A座五层', purpose: '照明、插座及开关面板安装', urgency: 'normal', needOffsetDays: 1,
      approval: { afterMin: 18, comment: '同意领用。' },
      issue: { afterMin: 45, note: '一次发放，已清点。' },
      items: [['DQ-008', 10, 10], ['DQ-009', 36, 36], ['DQ-002', 2, 2], ['GJ-004', 12, 12]]
    },
    {
      id: 'req_seed_008', status: 'partial', applicantId: 'u_chen', projectId: 'p1', ageMin: 240,
      usePart: 'D区地下室', purpose: '给水干管及沟槽连接安装', urgency: 'urgent', needOffsetDays: 1,
      approval: { afterMin: 22, comment: '同意，优先保障干管施工。' },
      issue: { afterMin: 65, note: '镀锌钢管库存仅余 42 根，本次先发 8 根，其余到货后补发。' },
      items: [['JS-004', 12, 8], ['JS-005', 30, 30], ['JS-001', 16, 16]]
    },
    {
      id: 'req_seed_009', status: 'approved', applicantId: 'u_zhang', projectId: 'p1', ageMin: 180,
      usePart: 'A座地下室', purpose: '强电桥架敷设及电缆敷设前置安装', urgency: 'urgent', needOffsetDays: 1,
      approval: { afterMin: 35, comment: '同意领用，电缆请按米数限额发放。' },
      items: [['DQ-001', 120, 0], ['DQ-004', 24, 0], ['GJ-003', 80, 0]]
    },
    {
      id: 'req_seed_010', status: 'pending', applicantId: 'u_chen', projectId: 'p1', ageMin: 45,
      usePart: 'C区给排水主管', purpose: '给水立管续接及支管预留', urgency: 'urgent', needOffsetDays: 1,
      items: [['JS-001', 20, 0], ['JS-002', 40, 0], ['JS-003', 4, 0], ['JS-007', 6, 0]]
    },
    {
      id: 'req_seed_011', status: 'pending', applicantId: 'u_zhang', projectId: 'p1', ageMin: 18,
      usePart: 'A座地下室', purpose: '电气配管及接线盒预埋', urgency: 'normal', needOffsetDays: 1,
      items: [['DQ-003', 24, 0], ['DQ-010', 80, 0], ['GJ-003', 60, 0]]
    },
    {
      id: 'req_seed_012', status: 'pending', applicantId: 'u_zhang', projectId: 'p2', ageMin: 8,
      usePart: '综合楼三层西区', purpose: '空调送风管改造及阀门安装', urgency: 'normal', needOffsetDays: 1,
      items: [['NT-001', 35, 0], ['NT-003', 2, 0], ['NT-005', 12, 0]]
    }
  ];

  var EXTRA_INBOUNDS = [
    { code: 'DQ-002', qty: 30, ageMin: 2880, partner: '云岭线缆有限公司', batch: 'YL-2026-1128', note: '采购到货入库', deliveryNo: 'FH-YL-001', sample: 'delivery-note-01.png', sampleName: '发货单-FH-YL-001.png' },
    { code: 'JS-004', qty: 20, ageMin: 1440, partner: '春城管业有限公司', batch: 'CC-2026-1205', note: '采购到货补库', deliveryNo: 'FH-CC-001', sample: 'delivery-note-02.png', sampleName: '发货单-FH-CC-001.png' },
    { code: 'LB-003', qty: 200, ageMin: 4320, partner: '建工劳保用品有限公司', batch: 'LB-2026-1109', note: '劳保用品集中采购入库', deliveryNo: 'FH-JG-001', sample: 'delivery-note-03.png', sampleName: '发货单-FH-JG-001.png' }
  ];
  var SAMPLE_SIZES = { 'delivery-note-01.png': 129388, 'delivery-note-02.png': 125960, 'delivery-note-03.png': 124973 };

  function iso(date) { return new Date(date).toISOString(); }

  function pad(num, len) {
    var s = String(num);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function dateOnly(date) {
    var d = new Date(date);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }

  function compactDate(date) {
    var d = new Date(date);
    return '' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2);
  }

  function addDays(date, days) {
    var d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  }

  function build(nowInput) {
    var now = nowInput ? new Date(nowInput) : new Date();
    function ago(minutes) { return new Date(now.getTime() - minutes * 60000); }

    var users = USERS.map(function (u) { return Object.assign({}, u); });
    var projects = PROJECTS.map(function (p) { return Object.assign({}, p); });
    var userById = {};
    users.forEach(function (u) { userById[u.id] = u; });

    var materials = MATERIAL_DEFS.map(function (m) {
      return {
        id: 'mat_' + m.code,
        code: m.code,
        name: m.name,
        spec: m.spec,
        category: m.category,
        specialty: SPECIALTY_BY_CATEGORY[m.category] || '通用辅材',
        unit: m.unit,
        stock: m.stock,
        safetyStock: m.safetyStock,
        location: m.location,
        price: m.price,
        supplier: m.supplier,
        updatedAt: iso(now)
      };
    });
    var materialByCode = {};
    materials.forEach(function (m) { materialByCode[m.code] = m; });

    var requests = REQUEST_DEFS.map(function (def) {
      var applicant = userById[def.applicantId];
      var created = ago(def.ageMin);
      var approvalResult = def.approval ? 'approved' : (def.reject ? 'rejected' : null);
      var approvalAt = def.approval ? new Date(created.getTime() + def.approval.afterMin * 60000) : (def.reject ? new Date(created.getTime() + def.reject.afterMin * 60000) : null);
      var items = def.items.map(function (row) {
        var m = materialByCode[row[0]];
        var qty = row[1];
        var issued = row[2] || 0;
        return {
          materialId: m.id,
          code: m.code,
          name: m.name,
          spec: m.spec,
          unit: m.unit,
          unitPrice: m.price,
          qtyRequested: qty,
          qtyApproved: approvalResult === 'approved' ? qty : null,
          qtyIssued: issued
        };
      });

      var timeline = [{
        type: 'submitted',
        label: '提交领料申请',
        at: iso(created),
        byId: applicant.id,
        by: applicant.name,
        note: '等待项目技术负责人审批'
      }];

      var approval = null;
      if (approvalResult) {
        var isApproved = approvalResult === 'approved';
        approval = {
          result: approvalResult,
          byId: 'u_li',
          byName: '李强',
          at: iso(approvalAt),
          comment: isApproved ? def.approval.comment : def.reject.comment
        };
        timeline.push({
          type: isApproved ? 'approved' : 'rejected',
          label: isApproved ? '审批通过' : '审批驳回',
          at: iso(approvalAt),
          byId: 'u_li',
          by: '李强',
          note: approval.comment
        });
      }

      var issues = [];
      if (def.issue) {
        var issueAt = new Date(created.getTime() + def.issue.afterMin * 60000);
        var issueItems = items.filter(function (it) { return it.qtyIssued > 0; }).map(function (it) {
          return {
            materialId: it.materialId,
            code: it.code,
            name: it.name,
            spec: it.spec,
            unit: it.unit,
            qty: it.qtyIssued
          };
        });
        var fullyIssued = items.every(function (it) { return it.qtyIssued >= it.qtyApproved; });
        var issue = {
          id: 'iss_seed_' + def.id.slice(-3),
          byId: 'u_wang',
          byName: '王敏',
          at: iso(issueAt),
          note: def.issue.note,
          items: issueItems
        };
        issues.push(issue);
        timeline.push({
          type: 'issued',
          label: fullyIssued ? '发料完成' : '部分发料',
          at: iso(issueAt),
          byId: 'u_wang',
          by: '王敏',
          note: issue.note
        });
      }

      if (def.cancel) {
        timeline.push({
          type: 'cancelled',
          label: '申请人撤回',
          at: iso(new Date(created.getTime() + def.cancel.afterMin * 60000)),
          byId: applicant.id,
          by: applicant.name,
          note: def.cancel.note
        });
      }

      var r = {
        id: def.id,
        requestNo: '',
        projectId: def.projectId,
        applicantId: applicant.id,
        team: applicant.team,
        usePart: def.usePart,
        purpose: def.purpose,
        urgency: def.urgency || 'normal',
        needDate: dateOnly(addDays(created, def.needOffsetDays)),
        remark: def.remark || '',
        createdAt: iso(created),
        status: def.status,
        items: items,
        approval: approval,
        issues: issues,
        timeline: timeline,
        updatedAt: timeline.length ? timeline[timeline.length - 1].at : iso(created)
      };
      return r;
    });

    // 生成单号：LL-YYYYMMDD-NNN（按自然日顺序编号）
    var dayCounters = {};
    requests.slice().sort(function (a, b) {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }).forEach(function (r) {
      var key = compactDate(new Date(r.createdAt));
      dayCounters[key] = (dayCounters[key] || 0) + 1;
      r.requestNo = 'LL-' + key + '-' + pad(dayCounters[key], 3);
    });

    // 由发料记录反推期初库存，确保每条流水的 before/after 与当前库存闭合
    var outEvents = [];
    requests.forEach(function (r) {
      r.issues.forEach(function (issue) {
        issue.items.forEach(function (it) {
          outEvents.push({
            materialId: it.materialId,
            type: 'out',
            qty: it.qty,
            at: issue.at,
            byId: issue.byId,
            byName: issue.byName,
            partner: '',
            batch: '',
            note: '领料单 ' + r.requestNo,
            requestId: r.id,
            requestNo: r.requestNo
          });
        });
      });
    });

    var inEvents = EXTRA_INBOUNDS.map(function (e, index) {
      var m = materialByCode[e.code];
      return {
        materialId: m.id,
        code: m.code,
        sourceKey: 'seed_in_' + index,
        type: 'in',
        qty: e.qty,
        at: iso(ago(e.ageMin)),
        byId: 'u_wang',
        byName: '王敏',
        partner: e.partner,
        batch: e.batch,
        note: e.note
      };
    });

    var initialAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 12, 9, 0, 0);
    var templates = [];
    materials.forEach(function (m) {
      var outQty = outEvents.filter(function (e) { return e.materialId === m.id; }).reduce(function (s, e) { return s + e.qty; }, 0);
      var inQty = inEvents.filter(function (e) { return e.materialId === m.id; }).reduce(function (s, e) { return s + e.qty; }, 0);
      var initialQty = m.stock + outQty - inQty;
      if (initialQty < 0) initialQty = 0;
      templates.push({
        materialId: m.id,
        type: 'in',
        qty: initialQty,
        at: iso(initialAt),
        byId: 'u_wang',
        byName: '王敏',
        partner: '期初建账',
        batch: '—',
        note: '期初库存建账'
      });
    });
    templates = templates.concat(inEvents, outEvents);

    var movementSeq = 0;
    var movements = [];
    materials.forEach(function (m) {
      var list = templates.filter(function (e) { return e.materialId === m.id; }).sort(function (a, b) {
        return new Date(a.at).getTime() - new Date(b.at).getTime();
      });
      var running = 0;
      list.forEach(function (e) {
        var before = running;
        var after = e.type === 'in' ? running + e.qty : running - e.qty;
        running = after;
        movements.push(Object.assign({}, e, {
          id: 'mv_seed_' + pad(++movementSeq, 4),
          materialId: m.id,
          code: m.code,
          name: m.name,
          spec: m.spec,
          unit: m.unit,
          before: before,
          after: after
        }));
      });
      if (Math.abs(running - m.stock) > 0.0001) {
        // 种子数据自检：出现偏差时以流水结存为准，避免出现对不上账的演示数据
        m.stock = running;
      }
      if (list.length) m.updatedAt = list[list.length - 1].at;
    });

    movements.sort(function (a, b) { return new Date(a.at).getTime() - new Date(b.at).getTime(); });

    // 演示入库单：每笔采购到货入库对应一张已自动完成的入库单，并附带内置示例发货单
    var receipts = [];
    var receiptDayCounters = {};
    EXTRA_INBOUNDS.map(function (e, index) {
      return { e: e, index: index, at: ago(e.ageMin), mv: movements.filter(function (mv) { return mv.sourceKey === 'seed_in_' + index; })[0] };
    }).sort(function (a, b) { return new Date(a.at).getTime() - new Date(b.at).getTime(); }).forEach(function (item, seq) {
      var e = item.e, mv = item.mv, m = materialByCode[e.code];
      var date = new Date(item.at);
      var dayKey = compactDate(date);
      receiptDayCounters[dayKey] = (receiptDayCounters[dayKey] || 0) + 1;
      var rid = 'rcpt_seed_' + pad(seq + 1, 3);
      var rno = 'RK-' + dayKey + '-' + pad(receiptDayCounters[dayKey], 3);
      if (mv) { mv.receiptId = rid; mv.receiptNo = rno; }
      receipts.push({
        id: rid,
        receiptNo: rno,
        materialId: m.id,
        code: m.code,
        name: m.name,
        spec: m.spec,
        unit: m.unit,
        specialty: m.specialty,
        qty: e.qty,
        before: mv ? mv.before : 0,
        after: mv ? mv.after : 0,
        supplier: e.partner,
        deliveryNo: e.deliveryNo,
        deliveryDate: dateOnly(date),
        batch: e.batch,
        note: e.note,
        createdAt: item.at.toISOString(),
        operatorId: 'u_wang',
        operatorName: '王敏',
        warehouseName: '昆明中心库',
        attachments: [{
          id: 'att_seed_' + pad(seq + 1, 3),
          name: e.sampleName,
          type: 'image/png',
          size: SAMPLE_SIZES[e.sample] || 0,
          src: './assets/samples/' + e.sample,
          sample: true
        }],
        movementId: mv ? mv.id : null,
        status: 'completed'
      });
    });

    return {
      schemaVersion: 1,
      seededAt: iso(now),
      currentRole: 'applicant',
      currentProjectId: 'p1',
      categories: CATEGORIES.slice(),
      settings: {
        companyName: '云岭建工机电安装工程有限公司',
        department: '物资设备部',
        warehouseName: '昆明中心库',
        systemName: '机电云仓',
        version: '1.2.0'
      },
      users: users,
      projects: projects,
      materials: materials,
      requests: requests,
      movements: movements,
      receipts: receipts
    };
  }

  window.JYC_SEED = {
    build: build,
    CATEGORIES: CATEGORIES,
    USERS: USERS,
    PROJECTS: PROJECTS
  };
})();
