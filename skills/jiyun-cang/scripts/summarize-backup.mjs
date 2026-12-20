#!/usr/bin/env node
/**
 * Read-only summary of a 机电云仓 backup exported by the app.
 * Usage: node summarize-backup.mjs <backup.json> [--project <id|shortName|name>] [--json]
 */
import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const json = argv.includes('--json');
let projectArg = null;
let file = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--json') continue;
  if (argv[i] === '--project') { projectArg = argv[++i] || null; continue; }
  if (!file) file = argv[i];
}
if (!file) {
  console.error('用法：node summarize-backup.mjs <机电云仓备份.json> [--project <项目ID/简称/名称>] [--json]');
  process.exit(2);
}
let data;
try { data = JSON.parse(readFileSync(file, 'utf8')); }
catch (err) { console.error('读取备份失败：' + (err && err.message ? err.message : String(err))); process.exit(1); }
if (!data || !Array.isArray(data.projects) || !Array.isArray(data.materials) || !Array.isArray(data.requests)) {
  console.error('这不是有效的机电云仓备份：缺少 projects、materials 或 requests。');
  process.exit(1);
}
const builtin = new Set(['p1', 'p2', 'p3']);
const users = new Map((data.users || []).map(u => [u.id, u]));
const round = n => Math.round((Number(n) || 0) * 100) / 100;
const fmt = n => String(round(n));
function scoped(rows, p) {
  return (rows || []).filter(x => builtin.has(p.id) ? !x.projectId : x.projectId === p.id);
}
function summarize(p) {
  const materials = scoped(data.materials, p);
  const receipts = scoped(data.receipts, p);
  const requests = (data.requests || []).filter(r => r.projectId === p.id);
  const low = materials.filter(m => Number(m.stock) <= Number(m.safetyStock));
  const pending = requests.filter(r => r.status === 'pending');
  const queue = requests.filter(r => r.status === 'approved' || r.status === 'partial');
  const status = {};
  for (const r of requests) status[r.status || 'unknown'] = (status[r.status || 'unknown'] || 0) + 1;
  return {
    id: p.id, name: p.name, shortName: p.shortName, code: p.code || '',
    materials: materials.length, lowStock: low.length,
    requests: requests.length, pending: pending.length, waitingIssue: queue.length,
    receipts: receipts.length,
    attachments: receipts.reduce((n, r) => n + ((r.attachments || []).length), 0),
    statuses: status,
    lowItems: low.slice().sort((a, b) => (Number(a.stock) / Math.max(1, Number(a.safetyStock))) - (Number(b.stock) / Math.max(1, Number(b.safetyStock)))).map(m => ({
      code: m.code, name: m.name, stock: Number(m.stock), safetyStock: Number(m.safetyStock), unit: m.unit
    })),
    pendingItems: pending.map(r => ({
      requestNo: r.requestNo, applicant: (users.get(r.applicantId) || {}).name || r.applicantId || '',
      createdAt: r.createdAt || '', usePart: r.usePart || '', purpose: r.purpose || '',
      items: (r.items || []).length
    })),
    waitingItems: queue.map(r => ({ requestNo: r.requestNo, status: r.status, createdAt: r.createdAt || '' }))
  };
}
const summaries = data.projects.map(summarize);
let project = null;
if (projectArg) {
  project = data.projects.find(p => p.id === projectArg || p.shortName === projectArg || p.name === projectArg)
    || data.projects.find(p => String(p.shortName).includes(projectArg) || String(p.name).includes(projectArg));
  if (!project) { console.error('找不到项目：' + projectArg + '。可选：' + data.projects.map(p => p.shortName).join('、')); process.exit(1); }
}
const current = data.projects.find(p => p.id === data.currentProjectId) || data.projects[0] || null;
const selected = project ? summarize(project) : null;
const output = { file, currentProjectId: data.currentProjectId || null, projects: summaries, selected };
if (json) { console.log(JSON.stringify(output, null, 2)); process.exit(0); }
console.log('机电云仓备份摘要');
console.log('文件：' + file);
console.log('当前项目：' + (current ? current.shortName + '（' + current.id + '）' : '—'));
console.log('');
console.log('| 项目 | 材料 | 库存预警 | 领料单 | 待审批 | 待发料 | 入库单 | 附件 |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const s of summaries) {
  console.log(`| ${s.shortName} (${s.id}) | ${s.materials} | ${s.lowStock} | ${s.requests} | ${s.pending} | ${s.waitingIssue} | ${s.receipts} | ${s.attachments} |`);
}
const s = selected || (current ? summaries.find(x => x.id === current.id) : null);
if (s) {
  console.log('');
  console.log('当前查看项目：' + s.shortName + '（' + s.name + '）');
  if (s.lowItems.length) {
    console.log('库存预警：');
    for (const it of s.lowItems.slice(0, 30)) console.log(`- ${it.code} ${it.name}：库存 ${fmt(it.stock)} ${it.unit} / 安全库存 ${fmt(it.safetyStock)} ${it.unit}`);
    if (s.lowItems.length > 30) console.log(`- …另有 ${s.lowItems.length - 30} 项`);
  } else console.log('库存预警：无');
  if (s.pendingItems.length) {
    console.log('待审批：');
    for (const r of s.pendingItems.slice(0, 30)) console.log(`- ${r.requestNo} · ${r.applicant} · ${r.usePart} · ${r.items} 项材料 · ${r.createdAt}`);
  } else console.log('待审批：无');
  if (s.waitingItems.length) console.log('待发料：' + s.waitingItems.slice(0, 30).map(r => r.requestNo + '(' + r.status + ')').join('、'));
}
