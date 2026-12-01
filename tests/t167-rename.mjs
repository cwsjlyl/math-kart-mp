import { chromium } from '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const ROOT = '/workspace/edu-games/math-kart-mp';
const OUT = path.join(ROOT, 'refs/t167-rename');
const PORT = 4288;
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = '/usr/bin/google-chrome-stable';

const FORBIDDEN = ['乘數衝鋒車', '乘法衝鋒車', '乘法賽車', '拓海', 'AE86', 'ae86'];
const REQUIRED_TITLE = 'Multiple Kart';

fs.mkdirSync(OUT, { recursive: true });

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', ROOT], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let ready = false;
    const onData = (buf) => {
      const s = buf.toString();
      if (!ready && (s.includes('Serving HTTP') || s.includes(String(PORT)))) {
        ready = true;
        resolve(child);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', reject);
    setTimeout(() => {
      if (!ready) {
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
    deviceScaleFactor: view.dpr || 2,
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
  await page.waitForSelector('.garage-header h1', { timeout: 15000 });
  await page.waitForTimeout(700);
  return { context, page };
}

async function visibleTextScan(page) {
  return page.evaluate((forbidden) => {
    const title = document.title;
    const h1 = document.querySelector('.garage-header h1')?.textContent?.trim() || '';
    const appName = document.querySelector('meta[name="application-name"]')?.content || '';
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content || '';
    const bodyText = document.body ? document.body.innerText : '';
    const hits = forbidden.filter((s) => title.includes(s) || h1.includes(s) || bodyText.includes(s) || appName.includes(s) || appleTitle.includes(s));
    const drivers = [...document.querySelectorAll('#start-modal [data-driver] .name')].map((el) => el.textContent.trim());
    const karts = [...document.querySelectorAll('#start-modal [data-style] .name')].map((el) => el.textContent.trim());
    return { title, h1, appName, appleTitle, hits, drivers, karts };
  }, FORBIDDEN);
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
  await page.waitForTimeout(500);
}

async function screenshot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function scrollIntoView(page, selector) {
  await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  await page.waitForTimeout(250);
}

async function main() {
  const server = await startServer();
  const browser = await launchBrowser();
  const views = [
    { id: 'desktop', w: 1280, h: 800, touch: false, mobile: false, dpr: 1 },
    { id: 'phone-port', w: 390, h: 844, touch: true, mobile: true, dpr: 2 },
    { id: 'phone-land', w: 844, h: 390, touch: true, mobile: true, dpr: 2 },
    { id: 'ipad-land', w: 1024, h: 768, touch: true, mobile: false, dpr: 2 }
  ];
  let catalog = null;
  try {
    for (const view of views) {
      const { context, page } = await openPage(browser, view);
      try {
        const p1 = await visibleTextScan(page);
        record(`p1-title-${view.id}`, p1.title === REQUIRED_TITLE, JSON.stringify({ title: p1.title, appName: p1.appName, appleTitle: p1.appleTitle }));
        record(`p1-h1-${view.id}`, p1.h1 === REQUIRED_TITLE, JSON.stringify({ h1: p1.h1 }));
        record(`p1-no-forbidden-${view.id}`, p1.hits.length === 0, p1.hits.join('|'));
        await screenshot(page, `garage-p1-${view.id}.png`);

        await goGaragePage2(page, view.touch);
        const p2 = await visibleTextScan(page);
        if (!catalog) catalog = { drivers: p2.drivers, karts: p2.karts };
        record(`p2-h1-${view.id}`, p2.h1 === REQUIRED_TITLE, JSON.stringify({ h1: p2.h1 }));
        record(`p2-no-forbidden-${view.id}`, p2.hits.length === 0, p2.hits.join('|'));
        record(`p2-no-takumi-ae86-${view.id}`, !p2.drivers.includes('拓海') && !p2.drivers.includes('拓水') && !p2.karts.includes('AE86') && !p2.karts.includes('EE88'), JSON.stringify({ drivers: p2.drivers, karts: p2.karts }));
        await screenshot(page, `garage-p2-karts-${view.id}.png`);

        const driverGrid = await page.$('#start-modal [data-driver]');
        if (driverGrid) {
          await scrollIntoView(page, '.driver-grid, #start-modal [data-driver]');
          await screenshot(page, `garage-p2-drivers-${view.id}.png`);
        }
        const errors = page.__mkPageErrors || [];
        record(`no-js-error-${view.id}`, errors.length === 0, errors.join(' | '));
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }

  const report = {
    time: new Date().toISOString(),
    catalog,
    results,
    passed: results.filter((r) => r.pass).length,
    failed: results.filter((r) => !r.pass).length
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n${report.passed} passed, ${report.failed} failed`);
  console.log('drivers:', catalog && catalog.drivers);
  console.log('karts:', catalog && catalog.karts);
  if (report.failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
