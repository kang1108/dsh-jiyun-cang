#!/usr/bin/env node
/**
 * 机电云仓 · 零依赖本地静态服务器
 * 用法：
 *   node server.mjs                启动并自动打开 http://127.0.0.1:4173
 *   node server.mjs --no-open      不自动打开浏览器
 *   node server.mjs --port 5000    指定端口
 *   node server.mjs --host 0.0.0.0 允许局域网访问（手机同一 Wi-Fi 下可访问）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

function argValue(name) {
  const withEq = args.find((arg) => arg.startsWith(name + '='));
  if (withEq) return withEq.slice(name.length + 1);
  const idx = args.indexOf(name);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return null;
}

if (args.includes('--help') || args.includes('-h')) {
  console.log('机电云仓本地服务器\n\n用法：node server.mjs [--port 4173] [--host 127.0.0.1] [--no-open]');
  process.exit(0);
}

const hostArg = argValue('--host') || '127.0.0.1';
const portArg = Number(argValue('--port') || 4173);
const noOpen = args.includes('--no-open');
const preferredPort = Number.isInteger(portArg) && portArg > 0 && portArg < 65536 ? portArg : 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  if (body) res.end(body);
  else res.end();
}

function errorPage(status, message) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${status}</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f4f7;color:#152033;font-family:'Microsoft YaHei',sans-serif"><div style="text-align:center;padding:24px"><div style="font-size:48px;font-weight:800;color:#ef6820">${status}</div><p style="color:#7a8496">${message}</p><a href="./" style="color:#ef6820">返回机电云仓首页</a></div></body></html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' }, 'Method Not Allowed');
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    } catch {
      send(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad Request');
      return;
    }

    if (pathname === '/' || pathname === '') pathname = '/index.html';
    const normalized = path.posix.normalize(pathname);
    const relative = normalized.replace(/^\/+/, '');
    const target = path.resolve(ROOT, relative);
    const rootWithSep = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
    if (target !== ROOT && !target.startsWith(rootWithSep)) {
      send(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
      return;
    }

    let stat;
    try {
      stat = await fs.promises.stat(target);
    } catch {
      send(res, 404, { 'Content-Type': 'text/html; charset=utf-8' }, errorPage(404, '没有找到这个页面，可能是链接写错了。'));
      return;
    }
    if (stat.isDirectory()) {
      if (!pathname.endsWith('/')) {
        send(res, 302, { Location: pathname + '/' }, '');
        return;
      }
      const indexFile = path.join(target, 'index.html');
      try {
        stat = await fs.promises.stat(indexFile);
      } catch {
        send(res, 404, { 'Content-Type': 'text/html; charset=utf-8' }, errorPage(404, '目录下没有默认首页。'));
        return;
      }
    }
    const filePath = stat.isDirectory() ? path.join(target, 'index.html') : target;
    const ext = path.extname(filePath).toLowerCase();
    const isServiceWorker = path.basename(filePath) === 'sw.js';
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    };
    if (isServiceWorker) headers['Service-Worker-Allowed'] = '/';

    if (req.method === 'HEAD') {
      send(res, 200, headers);
      return;
    }
    const data = await fs.promises.readFile(filePath);
    send(res, 200, headers, data);
  } catch (err) {
    console.error('[机电云仓] 请求处理失败：', err);
    if (!res.headersSent) send(res, 500, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Internal Server Error');
    else res.end();
  }
});

function localAddresses(port) {
  const result = [];
  if (hostArg === '0.0.0.0' || hostArg === '::') {
    const interfaces = os.networkInterfaces();
    for (const list of Object.values(interfaces)) {
      for (const item of list || []) {
        if (item.family === 'IPv4' && !item.internal) result.push(`http://${item.address}:${port}`);
      }
    }
  }
  return result;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } else if (process.platform === 'darwin') {
    const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } else {
    const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  }
}

function listen(port, attemptsLeft) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      console.warn(`端口 ${port} 已被占用，尝试 ${port + 1} ...`);
      setTimeout(() => listen(port + 1, attemptsLeft - 1), 60);
    } else {
      console.error('启动失败：' + (err.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请用 --port 指定其他端口。` : err.message));
      process.exitCode = 1;
    }
  });
  server.listen(port, hostArg, () => {
    const browserHost = hostArg === '0.0.0.0' || hostArg === '::' ? '127.0.0.1' : hostArg;
    const url = `http://${browserHost}:${port}/`;
    const lan = localAddresses(port);
    console.log('\n  机电云仓 · 仓库材料领用管理');
    console.log('  ─────────────────────────────────');
    console.log(`  本机访问：${url}`);
    if (lan.length) {
      console.log('  局域网访问（手机与电脑同一 Wi-Fi）：');
      lan.forEach((item) => console.log('    ' + item));
      console.log('  提示：手机安装到主屏幕通常需要 HTTPS；局域网 HTTP 可直接在浏览器中使用。');
    }
    console.log('  按 Ctrl+C 停止服务。\n');
    if (!noOpen) setTimeout(() => openBrowser(url), 350);
  });
}

process.on('SIGINT', () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); });
process.on('SIGTERM', () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); });

listen(preferredPort, 15);
