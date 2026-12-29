#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const SPLASH_SPECS = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
];

const ICON_SPECS = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432],
];

const BURGER_SVG = `
  <ellipse cx="60" cy="103" rx="34" ry="4.5" fill="rgba(28,25,23,0.22)"/>
  <path d="M24 85h72v4.5a8.5 8.5 0 0 1-8.5 8.5h-55A8.5 8.5 0 0 1 24 89.5V85z" fill="#E8893A"/>
  <path d="M27 92.5h66a4.5 4.5 0 0 1-4.5 4.5h-57A4.5 4.5 0 0 1 27 92.5z" fill="#C96822" opacity="0.48"/>
  <rect x="20" y="72.5" width="80" height="13" rx="6.5" fill="#7C2D12"/>
  <path d="M31 76l4.5 5.5M49 75.5l4.5 6M67 75.5l4.5 6M84 76l4 5" stroke="#451A03" stroke-width="2.3" stroke-linecap="round" opacity="0.55"/>
  <rect x="26" y="64" width="68" height="4.2" rx="2.1" fill="#EF4444"/>
  <path d="M22 67.2h76v3.2c0 1.4-1.2 2.4-2.6 2.2-5-.8-7.8 5.2-12 5.2-4 0-5.4-5-10.6-5-5.6 0-7.6 8-12.4 8-5 0-6.8-8-12.8-8-6 0-8.6 4.4-14.6 3.2-4.2-.8-6-3.4-11-3.4z" fill="#FACC15"/>
  <path d="M19 61c3.4-4.2 7.2-4.2 10.6 0s7.2 4.2 10.6 0 7.2-4.2 10.6 0 7.2 4.2 10.6 0 7.2-4.2 10.6 0 7.2 4.2 10.6 0 7.2-4.2 10.6 0c2 2.2 4.8 1.8 7.6 0v4.4H19z" fill="#65A30D"/>
  <path d="M22 59c0-20 17-29.5 38-29.5S98 39 98 59z" fill="#F59E4B"/>
  <path d="M29 51c3.5-10.5 13-17 25-18" fill="none" stroke="#FDBA74" stroke-width="3" stroke-linecap="round" opacity="0.72"/>
  <g fill="#FFF7ED">
    <ellipse cx="43" cy="43.5" rx="2.5" ry="1.3" transform="rotate(-20 43 43.5)"/>
    <ellipse cx="59" cy="37" rx="2.5" ry="1.3"/>
    <ellipse cx="74" cy="44.5" rx="2.5" ry="1.3" transform="rotate(20 74 44.5)"/>
    <ellipse cx="52.5" cy="50" rx="2.5" ry="1.3" transform="rotate(10 52.5 50)"/>
    <ellipse cx="67" cy="50.5" rx="2.5" ry="1.3" transform="rotate(-10 67 50.5)"/>
  </g>
`;

const RIDER_SVG = `
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M22 46h22M18 58h14" stroke="#FB923C" stroke-width="4.5" opacity="0.85"/>
    <circle cx="38" cy="82" r="14" stroke="#FFF7ED" stroke-width="6"/>
    <circle cx="38" cy="82" r="4" fill="#F97316" stroke="none"/>
    <circle cx="86" cy="82" r="14" stroke="#FFF7ED" stroke-width="6"/>
    <circle cx="86" cy="82" r="4" fill="#F97316" stroke="none"/>
    <path d="M38 82l14-24h22l12 24" stroke="#FFF7ED" stroke-width="5.5"/>
    <path d="M68 42h13l7 16" stroke="#F97316" stroke-width="5.5"/>
    <rect x="33" y="42" width="22" height="15" rx="4" fill="#F97316" stroke="#FFF7ED" stroke-width="3.2"/>
    <circle cx="62" cy="34" r="5.5" fill="#FFF7ED" stroke="none"/>
  </g>
`;

function buildSplashHtml(app, dark, w, h) {
  const shortSide = Math.min(w, h);
  const badgePx = Math.round(Math.max(76, Math.min(136, shortSide * 0.165)));
  const titlePx = Math.round(Math.max(20, Math.min(36, shortSide * 0.044)));
  const subPx = Math.round(Math.max(11, Math.min(16, shortSide * 0.021)));
  const bg = dark || app === 'rider' ? '#0C0A09' : '#FAFAF9';
  const fg = dark || app === 'rider' ? '#FAFAF9' : '#1C1917';
  const sub = dark || app === 'rider' ? '#A8A29E' : '#78716C';
  const aura = dark || app === 'rider' ? 'rgba(249,115,22,0.22)' : 'rgba(249,115,22,0.14)';
  const crestBg =
    app === 'customer'
      ? 'linear-gradient(145deg, #EA580C 0%, #F97316 100%)'
      : 'linear-gradient(145deg, #292524 0%, #1C1917 100%)';
  const crestBorder = app === 'rider' ? '2px solid rgba(249,115,22,0.55)' : 'none';
  const subtitle = app === 'customer' ? 'Fresh & Hot \u2022 Delivered Fast' : 'Live Dispatch & Delivery';
  const rolePill =
    app === 'rider'
      ? `<span style="padding:3px 9px;border-radius:999px;background:#F97316;color:#18181B;font-size:${Math.max(10, Math.round(subPx * 0.82))}px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;">RIDER</span>`
      : '';
  return `<!doctype html><html><body style="margin:0;width:100vw;height:100vh;overflow:hidden;display:flex;align-items:center;justify-content:center;background:${bg};font-family:'Segoe UI',Inter,system-ui,sans-serif;position:relative;">
    <div style="position:absolute;width:${badgePx * 3.1}px;height:${badgePx * 3.1}px;border-radius:50%;background:radial-gradient(circle, ${aura} 0%, transparent 70%);"></div>
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:${Math.round(badgePx * 0.16)}px;text-align:center;">
      <div style="width:${badgePx}px;height:${badgePx}px;border-radius:${Math.round(badgePx * 0.27)}px;background:${crestBg};border:${crestBorder};box-shadow:0 ${Math.round(badgePx * 0.12)}px ${Math.round(badgePx * 0.34)}px rgba(234,88,12,0.28);display:grid;place-items:center;">
        <svg viewBox="0 0 120 120" width="${Math.round(badgePx * 0.78)}" height="${Math.round(badgePx * 0.78)}">${app === 'customer' ? BURGER_SVG : RIDER_SVG}</svg>
      </div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:4px;">
        <span style="font-size:${titlePx}px;font-weight:800;letter-spacing:-0.025em;color:${fg};line-height:1;">FastFood</span>
        ${rolePill}
      </div>
      <div style="font-size:${subPx}px;font-weight:600;color:${sub};letter-spacing:0.01em;">${subtitle}</div>
    </div>
  </body></html>`;
}

function buildIconHtml(app, mode, size) {
  const artwork = app === 'customer' ? BURGER_SVG : RIDER_SVG;
  const bg = app === 'customer' ? 'linear-gradient(145deg, #EA580C 0%, #F97316 100%)' : 'linear-gradient(145deg, #292524 0%, #18181B 100%)';
  if (mode === 'foreground') {
    return `<!doctype html><html><body style="margin:0;width:100vw;height:100vh;background:transparent;display:grid;place-items:center;">
      <svg viewBox="0 0 120 120" width="${Math.round(size * 0.58)}" height="${Math.round(size * 0.58)}">${artwork}</svg>
    </body></html>`;
  }
  const radius = mode === 'round' ? '50%' : `${Math.round(size * 0.24)}px`;
  const pad = Math.round(size * 0.04);
  return `<!doctype html><html><body style="margin:0;width:100vw;height:100vh;background:transparent;display:grid;place-items:center;">
    <div style="width:${size - pad * 2}px;height:${size - pad * 2}px;border-radius:${radius};background:${bg};display:grid;place-items:center;box-sizing:border-box;border:${app === 'rider' ? `${Math.max(2, Math.round(size * 0.03))}px solid #F97316` : 'none'};">
      <svg viewBox="0 0 120 120" width="${Math.round(size * 0.68)}" height="${Math.round(size * 0.68)}">${artwork}</svg>
    </div>
  </body></html>`;
}

async function main() {
  if (!fs.existsSync(EDGE_PATH)) {
    throw new Error(`Edge binary not found at ${EDGE_PATH}`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-edge-cdp-'));
  const edge = spawn(EDGE_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=9337',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let ws;
  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch('http://127.0.0.1:9337/json/list');
        const list = await res.json();
        const page = list.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    if (!wsUrl) throw new Error('Could not connect to Edge DevTools');

    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    ws.addEventListener('message', (evt) => {
      const data = JSON.parse(String(evt.data));
      if (data.id && pending.has(data.id)) {
        const { resolve, reject } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) reject(new Error(data.error.message));
        else resolve(data.result);
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    const renderPng = async (html, w, h, transparent, outPath) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send('Emulation.setDefaultBackgroundColorOverride', {
        color: transparent ? { r: 0, g: 0, b: 0, a: 0 } : { r: 255, g: 255, b: 255, a: 1 },
      });
      const frame = await send('Page.getFrameTree');
      await send('Page.setDocumentContent', { frameId: frame.frameTree.frame.id, html });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    };

    let count = 0;
    for (const app of ['customer', 'rider']) {
      const resDir = path.join(ROOT, 'apps', app, 'android', 'app', 'src', 'main', 'res');
      for (const [folder, w, h] of SPLASH_SPECS) {
        await renderPng(buildSplashHtml(app, app === 'rider', w, h), w, h, false, path.join(resDir, folder, 'splash.png'));
        count++;
        if (app === 'customer') {
          const nightFolder = folder.replace('drawable', 'drawable-night');
          await renderPng(buildSplashHtml('customer', true, w, h), w, h, false, path.join(resDir, nightFolder, 'splash.png'));
          count++;
        }
      }
      for (const [folder, launcherPx, fgPx] of ICON_SPECS) {
        await renderPng(buildIconHtml(app, 'square', launcherPx), launcherPx, launcherPx, true, path.join(resDir, folder, 'ic_launcher.png'));
        await renderPng(buildIconHtml(app, 'round', launcherPx), launcherPx, launcherPx, true, path.join(resDir, folder, 'ic_launcher_round.png'));
        await renderPng(buildIconHtml(app, 'foreground', fgPx), fgPx, fgPx, true, path.join(resDir, folder, 'ic_launcher_foreground.png'));
        count += 3;
      }
    }
    console.log(`Generated ${count} Android splash and launcher PNG assets cleanly.`);
  } finally {
    try { ws?.close(); } catch {}
    try { edge.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
