import { chromium } from '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const ROOT = '/workspace/edu-games/math-kart-mp';
const OUT = '/workspace/math-kart-test-screenshots/t126';
const BASE = 'http://127.0.0.1:4173/';
const CHROME = '/usr/bin/google-chrome-stable';

fs.mkdirSync(OUT, { recursive: true });

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-m', 'http.server', '4173', '--bind', '127.0.0.1', '--directory', ROOT], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let ready = false;
    const onData = (buf) => {
      const s = buf.toString();
      if (!ready && (s.includes('Serving HTTP') || s.includes('4173'))) {
        ready = true;
        resolve(child);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', reject);
    setTimeout(() => {
      if (!ready) {
        // probe anyway
        http.get(BASE, (res) => { ready = true; resolve(child); }).on('error', () => {
          if (!ready) reject(new Error('http.server did not start'));
        });
      }
    }, 400);
  });
}

async function launchBrowser() {
  return chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--hide-scrollbars',
      '--disable-gpu'
    ]
  });
}

async function openPage(browser, view) {
  const context = await browser.newContext({
    viewport: { width: view.w, height: view.h },
    deviceScaleFactor: view.dpr || 1,
    hasTouch: !!view.touch,
    isMobile: !!view.mobile,
    locale: 'zh-HK'
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => {
    if (!page.__mkPageErrors) page.__mkPageErrors = [];
    page.__mkPageErrors.push(String(err));
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#start-modal', { timeout: 30000 });
  await page.waitForTimeout(800);
  return { context, page };
}

async function visibleInViewport(page, selector) {
  return page.$eval(selector, (el) => {
    if (!el || el.hidden) return { ok: false, reason: 'missing-or-hidden' };
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return { ok: false, reason: 'css-hidden' };
    }
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const inset = 2;
    const fully = r.width > 0 && r.height > 0 && r.left >= -inset && r.top >= -inset && r.right <= vw + inset && r.bottom <= vh + inset;
    const mostly = r.width > 0 && r.height > 0 && r.left < vw && r.right > 0 && r.top < vh && r.bottom > 0
      && (Math.min(r.right, vw) - Math.max(r.left, 0)) >= Math.min(r.width, 24)
      && (Math.min(r.bottom, vh) - Math.max(r.top, 0)) >= Math.min(r.height, 16);
    return { ok: fully || mostly, fully, r: { x: r.x, y: r.y, w: r.width, h: r.height }, vw, vh };
  });
}

async function goGaragePage2(page, touch) {
  const next = page.locator('#garage-next-btn');
  await next.waitFor({ state: 'visible', timeout: 15000 });
  if (touch) {
    const box = await next.boundingBox();
    if (!box) throw new Error('next btn no box');
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    await next.click();
  }
  await page.waitForFunction(() => {
    const actions = document.getElementById('garage-actions');
    return actions && !actions.hidden;
  }, { timeout: 10000 });
}

async function fillName(page, name = '測試車手') {
  await page.fill('#player-name-input', name);
}

async function netSnapshot(page) {
  return page.evaluate(() => {
    const net = window.__mkNet;
    const lobby = document.getElementById('lobby-modal');
    const start = document.getElementById('start-modal');
    const banner = document.getElementById('net-reconnect-banner');
    const garage = document.getElementById('garage-status');
    const lobbyBanner = document.getElementById('lobby-net-banner');
    return {
      raceMode: window.__mkGetRaceMode ? window.__mkGetRaceMode() : null,
      gameState: window.__mkGetGameState ? window.__mkGetGameState() : null,
      connected: !!(net && net.connected),
      ready: !!(net && net.isReady && net.isReady()),
      reconnecting: !!(net && net.isReconnecting && net.isReconnecting()),
      roomCode: net && net.roomCode,
      mySlot: net && net.mySlot,
      isHost: !!(net && net.isHost),
      lobbyVisible: !!(lobby && lobby.style.display === 'flex'),
      garageVisible: !!(start && start.style.display === 'flex'),
      bannerVisible: !!(banner && banner.classList.contains('show')),
      bannerText: banner ? banner.textContent : '',
      garageStatus: garage ? garage.textContent : '',
      lobbyBanner: lobbyBanner ? lobbyBanner.textContent : '',
      attempts: net ? net._reconnectAttempts : null
    };
  });
}

async function screenshot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function runLayoutAndSolo(browser) {
  const views = [
    { id: 'desktop', w: 1280, h: 800, touch: false, mobile: false },
    { id: 'phone-port', w: 390, h: 844, touch: true, mobile: true },
    { id: 'phone-land', w: 844, h: 390, touch: true, mobile: true },
    { id: 'ipad-port', w: 768, h: 1024, touch: true, mobile: false },
    { id: 'ipad-land', w: 1024, h: 768, touch: true, mobile: false }
  ];
  for (const view of views) {
    const { context, page } = await openPage(browser, view);
    try {
      await screenshot(page, `garage-p1-${view.id}.png`);
      await goGaragePage2(page, view.touch);
      await page.waitForTimeout(400);
      await screenshot(page, `garage-p2-${view.id}.png`);
      const ids = ['#garage-prev-btn', '#start-btn', '#create-room-btn', '#join-room-btn', '#room-code-input'];
      const vis = {};
      let allOk = true;
      for (const id of ids) {
        vis[id] = await visibleInViewport(page, id);
        if (!vis[id].ok) allOk = false;
      }
      record(`garage-p2-layout-${view.id}`, allOk, JSON.stringify(vis));
      const errors = page.__mkPageErrors || [];
      record(`garage-p2-no-js-error-${view.id}`, errors.length === 0, errors.join(' | '));

      if (view.id === 'desktop' || view.id === 'phone-port' || view.id === 'ipad-land') {
        const startBtn = page.locator('#start-btn');
        if (view.touch) {
          const box = await startBtn.boundingBox();
          await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        } else {
          await startBtn.click();
        }
        await page.waitForFunction(() => document.getElementById('hud') && document.getElementById('hud').style.display === 'block', { timeout: 20000 });
        await page.waitForTimeout(1200);
        const snap = await netSnapshot(page);
        const bannerHidden = !snap.bannerVisible;
        const solo = snap.raceMode === 'solo';
        await screenshot(page, `solo-race-${view.id}.png`);
        record(`solo-no-reconnect-banner-${view.id}`, bannerHidden && solo, JSON.stringify({ raceMode: snap.raceMode, bannerVisible: snap.bannerVisible, gameState: snap.gameState }));
        const hudBtn = await visibleInViewport(page, '#back-garage-hud-btn');
        record(`solo-hud-visible-${view.id}`, hudBtn.ok, JSON.stringify(hudBtn));
        const errors2 = page.__mkPageErrors || [];
        record(`solo-no-js-error-${view.id}`, errors2.length === 0, errors2.join(' | '));
      }
    } finally {
      await context.close();
    }
  }
}

async function waitForLobbyReady(page, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const snap = await netSnapshot(page);
    if (snap.lobbyVisible && snap.connected && snap.roomCode && /^\d{4}$/.test(snap.roomCode) && !snap.reconnecting) {
      return snap;
    }
    await page.waitForTimeout(250);
  }
  return netSnapshot(page);
}

async function runReconnect(browser) {
  const { context, page } = await openPage(browser, { w: 1280, h: 800, touch: false, mobile: false });
  const events = [];
  page.on('websocket', (ws) => {
    events.push({ t: Date.now(), ev: 'ws-open', url: ws.url() });
    ws.on('close', () => events.push({ t: Date.now(), ev: 'ws-close', url: ws.url() }));
    ws.on('socketerror', (e) => events.push({ t: Date.now(), ev: 'ws-error', err: String(e) }));
  });
  try {
    await goGaragePage2(page, false);
    await fillName(page, '測試車手');
    await page.click('#create-room-btn');
    const lobby = await waitForLobbyReady(page, 25000);
    record('create-room-connected', lobby.connected && lobby.lobbyVisible && lobby.isHost, JSON.stringify({ connected: lobby.connected, lobby: lobby.lobbyVisible, code: lobby.roomCode, banner: lobby.lobbyBanner }));
    if (!lobby.connected) {
      record('brief-offline-reconnect', false, '未能開房，跳過重連測試');
      record('long-offline-formal-disconnect', false, '未能開房，跳過重連測試');
      await screenshot(page, 'lobby-create-failed.png');
      fs.writeFileSync(path.join(OUT, 'websocket-events.json'), JSON.stringify(events, null, 2));
      return;
    }
    const roomCode = lobby.roomCode;
    const slot = lobby.mySlot;
    await screenshot(page, 'lobby-connected.png');

    // Brief offline < 10s via setOffline (blocks WebSocket)
    const t0 = Date.now();
    await context.setOffline(true);
    await page.waitForTimeout(600);
    const midOff = await netSnapshot(page);
    await screenshot(page, 'lobby-reconnecting-brief-offline.png');
    record('brief-offline-starts-reconnect-not-formal',
      midOff.reconnecting && midOff.bannerVisible && midOff.lobbyVisible && !midOff.garageVisible && midOff.raceMode === 'multi' && midOff.roomCode === roomCode,
      JSON.stringify(midOff));
    await page.waitForTimeout(2500);
    const stillBuf = await netSnapshot(page);
    const elapsed = Date.now() - t0;
    record('brief-offline-still-in-room-under-10s',
      stillBuf.reconnecting && stillBuf.lobbyVisible && !stillBuf.garageVisible && stillBuf.raceMode === 'multi' && elapsed < 10000,
      JSON.stringify({ elapsed, ...stillBuf }));

    await context.setOffline(false);
    const recovered = await page.waitForFunction(() => {
      const net = window.__mkNet;
      return net && net.connected && !net.isReconnecting();
    }, { timeout: 8000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(400);
    const after = await netSnapshot(page);
    await screenshot(page, 'lobby-recovered.png');
    record('brief-offline-recovered-same-room',
      recovered && after.connected && !after.reconnecting && !after.bannerVisible && after.lobbyVisible && after.raceMode === 'multi' && after.roomCode === roomCode && after.mySlot === slot,
      JSON.stringify(after));

    // Long offline > 10s -> formal disconnect
    const t1 = Date.now();
    await context.setOffline(true);
    await page.waitForTimeout(600);
    const longStart = await netSnapshot(page);
    await screenshot(page, 'lobby-reconnecting-long-offline.png');
    record('long-offline-starts-quiet-reconnect',
      longStart.reconnecting && longStart.lobbyVisible && longStart.raceMode === 'multi' && !longStart.garageVisible,
      JSON.stringify(longStart));

    // At ~8s should still be buffering
    const waitMore = Math.max(0, 8000 - (Date.now() - t1));
    await page.waitForTimeout(waitMore);
    const at8 = await netSnapshot(page);
    record('long-offline-still-buffering-at-8s',
      at8.reconnecting && at8.lobbyVisible && at8.raceMode === 'multi' && !at8.garageVisible,
      JSON.stringify({ elapsed: Date.now() - t1, ...at8 }));

    await page.waitForFunction(() => {
      const mode = window.__mkGetRaceMode && window.__mkGetRaceMode();
      const start = document.getElementById('start-modal');
      const net = window.__mkNet;
      return mode === 'solo' && start && start.style.display === 'flex' && net && !net.connected && !net.isReconnecting();
    }, { timeout: 8000 }).then(() => true).catch(() => false);
    const formalElapsed = Date.now() - t1;
    const formal = await netSnapshot(page);
    await screenshot(page, 'lobby-formal-disconnect.png');
    record('long-offline-formal-disconnect-after-10s',
      formalElapsed >= 9500 && formal.raceMode === 'solo' && formal.garageVisible && !formal.lobbyVisible && !formal.bannerVisible && !formal.connected && !formal.reconnecting,
      JSON.stringify({ formalElapsed, ...formal }));
    record('formal-disconnect-shows-status',
      /中斷/.test(formal.garageStatus || ''),
      formal.garageStatus);

    fs.writeFileSync(path.join(OUT, 'websocket-events.json'), JSON.stringify(events, null, 2));
  } finally {
    try { await context.setOffline(false); } catch (_) {}
    await context.close();
  }
}

async function runStubTiming(browser) {
  // Deterministic 10s window with subscribe stub, after a real room is up.
  const { context, page } = await openPage(browser, { w: 1280, h: 800, touch: false, mobile: false });
  try {
    await goGaragePage2(page, false);
    await fillName(page, '計時車手');
    await page.click('#create-room-btn');
    const lobby = await waitForLobbyReady(page, 25000);
    if (!lobby.connected) {
      record('stub-brief-drop-recovers', false, '未能開房');
      record('stub-long-drop-formal', false, '未能開房');
      return;
    }
    await page.evaluate(() => {
      const net = window.__mkNet;
      window.__mkBlockSub = false;
      if (net.__mkSubPatched) return;
      net.__mkSubPatched = true;
      const orig = net._subscribe.bind(net);
      net._subscribe = async function (code, opts) {
        if (window.__mkBlockSub) {
          const err = new Error('SUBSCRIBE_FAILED');
          err.code = 'SUBSCRIBE_FAILED';
          err.status = 'TIMED_OUT';
          await new Promise((r) => setTimeout(r, 60));
          throw err;
        }
        return orig(code, opts);
      };
    });

    await page.evaluate(() => { window.__mkBlockSub = true; window.__mkNet.simulateTransportDrop('CLOSED'); });
    await page.waitForTimeout(300);
    const t0 = Date.now();
    const drop = await netSnapshot(page);
    await screenshot(page, 'stub-reconnecting.png');
    record('stub-drop-shows-quiet-banner', drop.reconnecting && drop.bannerVisible && drop.lobbyVisible && drop.raceMode === 'multi', JSON.stringify(drop));

    await page.waitForTimeout(2500);
    await page.evaluate(() => { window.__mkBlockSub = false; window.__mkNet._scheduleReconnect(0); });
    const rec = await page.waitForFunction(() => window.__mkNet && window.__mkNet.connected && !window.__mkNet.isReconnecting(), { timeout: 6000 }).then(() => true).catch(() => false);
    const after = await netSnapshot(page);
    const elapsed = Date.now() - t0;
    await screenshot(page, 'stub-recovered.png');
    record('stub-brief-drop-recovers', rec && after.connected && after.lobbyVisible && after.roomCode === lobby.roomCode && elapsed < 10000, JSON.stringify({ elapsed, ...after }));

    await page.evaluate(() => { window.__mkBlockSub = true; window.__mkNet.simulateTransportDrop('CLOSED'); });
    const t1 = Date.now();
    await page.waitForTimeout(8500);
    const at8 = await netSnapshot(page);
    record('stub-still-buffering-near-8s', at8.reconnecting && at8.lobbyVisible && at8.raceMode === 'multi', JSON.stringify({ elapsed: Date.now() - t1, ...at8 }));
    await page.waitForFunction(() => {
      const mode = window.__mkGetRaceMode && window.__mkGetRaceMode();
      const start = document.getElementById('start-modal');
      return mode === 'solo' && start && start.style.display === 'flex';
    }, { timeout: 8000 }).then(() => true).catch(() => false);
    const formalElapsed = Date.now() - t1;
    const formal = await netSnapshot(page);
    await screenshot(page, 'stub-formal-disconnect.png');
    record('stub-long-drop-formal',
      formalElapsed >= 9500 && formalElapsed <= 16000 && formal.raceMode === 'solo' && formal.garageVisible && !formal.lobbyVisible && !formal.bannerVisible,
      JSON.stringify({ formalElapsed, ...formal }));
  } finally {
    await context.close();
  }
}

const server = await startServer();
let browser;
let failed = false;
try {
  // confirm server
  await new Promise((resolve, reject) => {
    http.get(BASE, (res) => { res.resume(); resolve(); }).on('error', reject);
  });
  browser = await launchBrowser();
  await runLayoutAndSolo(browser);
  await runReconnect(browser);
  await runStubTiming(browser);
} catch (err) {
  failed = true;
  record('runner', false, String(err && err.stack || err));
} finally {
  if (browser) await browser.close();
  if (server) {
    server.kill('SIGTERM');
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  hongKongTimeLabel: 'Asia/Hong_Kong',
  results,
  passed: results.filter((r) => r.pass).length,
  failed: results.filter((r) => !r.pass).length,
  total: results.length
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${report.passed}/${report.total} passed, ${report.failed} failed`);
process.exit(report.failed || failed ? 1 : 0);
