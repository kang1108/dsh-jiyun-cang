/* 机电云仓 · Service Worker（v1.7.8 试用期 30 天） */
'use strict';
const CACHE_PREFIX='jdyc-shell-';
const CACHE_VERSION='1.7.9-public';
const CACHE_NAME=CACHE_PREFIX+CACHE_VERSION;
const APP_SHELL=[
  "./index.html",
  "./assets/vendor/pdf/pdf.worker.min.js",
  "./assets/templates/equipment-inspection-template.docx",
  "./assets/vendor/tesseract/worker.min.js",
  "./assets/vendor/tesseract/core/tesseract-core-lstm.wasm.js",
  "./assets/vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js",
  "./assets/vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "./assets/vendor/tesseract/lang/chi_sim.traineddata.gz",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./assets/samples/delivery-note-01.png",
  "./assets/samples/delivery-note-02.png",
  "./assets/samples/delivery-note-03.png",
  "./assets/samples/receipt-new-materials-demo.png",
  "./assets/samples/materials-receipt-demo.xlsx",
  "./assets/samples/materials-receipt-demo.docx",
  "./assets/templates/material-approval-template.docx",
  "./assets/icons.js",
  "./assets/styles.css",
  "./assets/license.css",
  "./assets/license.js",
  "./assets/doc-parser.js",
  "./assets/seed.js",
  "./assets/vendor/docx/pizzip.min.js",
  "./assets/vendor/docx/docxtemplater.min.js",
  "./manifest.webmanifest",
  "./assets/vendor/docx/imagemodule.js",
  "./assets/vendor/mammoth/mammoth.browser.min.js",
  "./assets/vendor/tesseract/tesseract.min.js",
  "./assets/vendor/pdf/pdf.min.js",
  "./assets/vendor/xlsx/xlsx.full.min.js",
  "./assets/app.js",
  "./icons/icon-192.png"
];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(APP_SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);if(u.origin!==location.origin)return;if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html')));return;}e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(res=>{const cp=res.clone();caches.open(CACHE_NAME).then(c=>c.put(e.request,cp));return res;})));});
