// 시트 → webp(@2x): node split.mjs hey_ref   (격자 칸마다 투명 여백 trim, 같은 배율, 바닥 기준 유지 아님 — 개별 trim)
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const here = path.dirname(new URL(import.meta.url).pathname);
const jobs = JSON.parse(fs.readFileSync(path.join(here, 'jobs.json'), 'utf8'));
const id = process.argv[2]; const job = jobs.sheets[id]; const MAX = +(process.env.MAX || 512);
const dirName = job.dir || (id === 'hey_ref' ? 'hey' : id === 'icons_ui' ? 'icons' : id);
const HV = path.join(here, '../../heyvoca_front/src/v2/assets/hv'); const dir = path.join(HV, dirName); fs.mkdirSync(dir, { recursive: true });
// 반투명 글로우 제거(알파 < 40 → 0)
const raw0 = await sharp(path.join(here, 'out', `_sheet_${id}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 3; i < raw0.data.length; i += 4) if (raw0.data[i] < 40) { raw0.data[i] = 0; raw0.data[i - 1] = 0; raw0.data[i - 2] = 0; raw0.data[i - 3] = 0; }
const sheet = await sharp(raw0.data, { raw: raw0.info }).png().toBuffer(); const { width, height } = await sharp(sheet).metadata();
const cw = Math.floor(width / job.cols), ch = Math.floor(height / job.rows);
const mf = path.join(HV, 'manifest.json'); const manifest = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {};
manifest[dirName] = manifest[dirName] || {}; if (dirName === 'hey') manifest.hey_deprecated = true; // 기존 키는 유지, 같은 키만 덮어쓰기
const cells = [];
// 시트 전체에서 덩어리(군집) 검출 → 중심이 속한 칸에 배정(칸 경계를 넘는 그림·옆 칸 조각 문제 해결)
const raw = await sharp(sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const S = 4, gw = Math.ceil(width / S), gh = Math.ceil(height / S), R = 5;
let m = new Uint8Array(gw * gh);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (raw.data[(y * width + x) * 4 + 3] > 40) m[Math.floor(y / S) * gw + Math.floor(x / S)] = 1;
const d = new Uint8Array(gw * gh); // 팽창
for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (m[y * gw + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) d[yy * gw + xx] = 1; }
const lab = new Int32Array(gw * gh), comps = [];
for (let i = 0; i < gw * gh; i++) if (d[i] && !lab[i]) {
  const id = comps.length + 1, st = [i]; lab[i] = id; const c = { id, n: 0, sx: 0, sy: 0 };
  while (st.length) { const p = st.pop(); if (m[p]) { c.n++; c.sx += p % gw; c.sy += Math.floor(p / gw); } for (const q of [p - 1, p + 1, p - gw, p + gw]) if (q >= 0 && q < gw * gh && d[q] && !lab[q] && !((q % gw === 0 && p % gw === gw - 1) || (p % gw === 0 && q % gw === gw - 1))) { lab[q] = id; st.push(q); } }
  c.cx = c.sx / c.n * S; c.cy = c.sy / c.n * S; comps.push(c);
}
for (let i = 0; i < job.keys.length; i++) {
  const c0 = i % job.cols, r0 = Math.floor(i / job.cols);
  if (job.boxes?.[job.keys[i]]) { const [l, t, w, h] = job.boxes[job.keys[i]]; const ex = await sharp(sheet).extract({ left: l, top: t, width: w, height: h }).png().toBuffer(); const { data, info } = await sharp(ex).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).toBuffer({ resolveWithObject: true }); cells.push({ key: job.keys[i], data, w: info.width, h: info.height }); continue; }
  const mine = comps.filter(c => Math.floor(c.cx / cw) === c0 && Math.floor(c.cy / ch) === r0);
  const big = Math.max(...mine.map(c => c.n)); const keep = new Set(mine.filter(c => c.n > big * 0.02).map(c => c.id));
  const out = Buffer.from(raw.data); // 선택된 덩어리 밖 픽셀 투명화
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 4; if (!keep.has(lab[Math.floor(y / S) * gw + Math.floor(x / S)]) || out[o + 3] < 40) out[o + 3] = 0; }
  const { data, info } = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer().then(b => sharp(b).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).toBuffer({ resolveWithObject: true }));
  cells.push({ key: job.keys[i], data, w: info.width, h: info.height });
}
const k = Math.min(1, MAX / Math.max(...cells.map(c => Math.max(c.w, c.h)))); // 같은 배율
for (const c of cells) {
  const kk = job.max ? Math.min(1, job.max[c.key] / Math.max(c.w, c.h)) : k;
  const rel = `${dirName}/${c.key}@2x.webp`;
  let out = sharp(c.data).resize(Math.max(1, Math.round(c.w * kk)), Math.max(1, Math.round(c.h * kk)));
  if (job.squareLeft?.includes(c.key) && c.h > c.w) out = sharp(await out.png().toBuffer()).extend({ right: Math.round(c.h * kk) - Math.round(c.w * kk), background: { r: 0, g: 0, b: 0, alpha: 0 } }); // 왼쪽 잘린 면을 캔버스 왼쪽에 붙인다
  if (job.padTop?.[c.key]) out = sharp(await out.png().toBuffer()).extend({ top: job.padTop[c.key], background: { r: 0, g: 0, b: 0, alpha: 0 } }); // Hero.jsx 로고 글자가 명판 가운데 오도록
  await out.webp({ quality: 90, alphaQuality: 100 }).toFile(path.join(HV, rel));
  manifest[dirName][c.key] = rel; console.log(rel, Math.round(c.w * kk) + 'x' + Math.round(c.h * kk));
}
fs.writeFileSync(mf, JSON.stringify(manifest, null, 2) + '\n');
