#!/usr/bin/env node
/**
 * 1.2.0 스토어 스크린샷 합성 — slides.json + src/ 캡처 → PNG.
 *   PLAYWRIGHT_DIR=<playwright-core 가 있는 node_modules 의 상위 폴더> node build.mjs
 *     ios-69/ 1320x2868 · ios-65/ 1284x2778 · play-phone/ 1080x1920 · play-feature/feature.png 1024x500 · contact.png
 * 원본(src/*.png)은 iOS 시뮬레이터(iPhone 18 Pro) 더미 모드(HV_MOCK=veteran, veteran-ja) 캡처다(실사용자 데이터 없음).
 * 아이패드 세트는 없다 — 앱이 아이폰 전용이다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const dir = path.dirname(fileURLToPath(import.meta.url));
const slides = JSON.parse(fs.readFileSync(path.join(dir, 'slides.json'), 'utf8'));
const { chromium } = process.env.PLAYWRIGHT_DIR
  ? createRequire(path.join(process.env.PLAYWRIGHT_DIR, 'x.js'))('playwright-core')
  : await import('playwright-core');

// 폰은 화면 전체가 보이게 — 폭은 남는 높이와 원본 비율(1206x2622)로 정한다(늘이거나 자르지 않는다).
const SIZES = [
  { out: 'ios-69', W: 1320, H: 2868, w: 440, headTop: 50, phoneTop: 218, bottom: 26 },
  { out: 'ios-65', W: 1284, H: 2778, w: 428, headTop: 48, phoneTop: 212, bottom: 26 },
  { out: 'play-phone', W: 1080, H: 1920, w: 432, headTop: 30, phoneTop: 170, bottom: 18, h1: 40 },
];
const url = (f) => pathToFileURL(path.join(dir, f)).href;
const ready = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

for (const s of SIZES) {
  const k = s.W / s.w;
  const page = await b.newPage({ viewport: { width: s.w, height: s.H / k }, deviceScaleFactor: k });
  fs.mkdirSync(path.join(dir, s.out), { recursive: true });
  for (const [i, sl] of slides.entries()) {
    await page.goto(url('template.html'));
    const pw = Math.floor((s.H / k - s.phoneTop - s.bottom - 14) * 1206 / 2622) + 14;
    await page.evaluate(({ sl, s, h, pw }) => {
      const st = document.documentElement.style;
      Object.entries({ '--w': `${s.w}px`, '--h': `${h}px`, '--bg': sl.bg, '--em': sl.em, '--headTop': `${s.headTop}px`, '--phoneTop': `${s.phoneTop}px`, '--pw': `${pw}px`, '--h1': `${s.h1 || 44}px` }).forEach(([n, v]) => st.setProperty(n, v));
      document.getElementById('t').innerHTML = sl.title;
      document.getElementById('s').textContent = sl.sub;
      document.getElementById('img').src = `src/${sl.src}`;
    }, { sl, s, h: s.H / k, pw });
    await page.evaluate(ready);
    const file = path.join(dir, s.out, `${String(i + 1).padStart(2, '0')}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  await page.close();
}

const f = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
fs.mkdirSync(path.join(dir, 'play-feature'), { recursive: true });
await f.goto(url('feature.html'));
await f.evaluate(ready);
await f.screenshot({ path: path.join(dir, 'play-feature', 'feature.png') });

// 한 장 미리보기 — 아이폰 + Play + 피처 그래픽
const img = (p, w) => `<img src="${p}?t=${Date.now()}" style="width:${w}px;display:block">`;
const row = (name, label) => `<h2>${label}</h2><div>${slides.map((_, i) => img(`${name}/${String(i + 1).padStart(2, '0')}.png`, 300)).join('')}</div>`;
const sheet = path.join(dir, '.contact.html');
fs.writeFileSync(sheet, `<meta charset="utf-8"><style>body{margin:0;padding:24px;background:#fff;font:20px sans-serif;width:1860px}div{display:flex;gap:12px}</style>${row('ios-69', 'iPhone 6.9')}${row('play-phone', 'Google Play')}<h2>Feature graphic</h2>${img('play-feature/feature.png', 1024)}`);
const c = await b.newPage({ viewport: { width: 1908, height: 600 } });
await c.goto(url('.contact.html'));
await c.evaluate(ready);
await c.screenshot({ path: path.join(dir, 'contact.png'), fullPage: true });
fs.unlinkSync(sheet);
await b.close();
