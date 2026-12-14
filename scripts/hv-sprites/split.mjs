// 시트 → webp(@2x): node split.mjs hey_ref   (격자 칸마다 투명 여백 trim, 같은 배율, 바닥 기준 유지 아님 — 개별 trim)
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const here = path.dirname(new URL(import.meta.url).pathname);
const jobs = JSON.parse(fs.readFileSync(path.join(here, 'jobs.json'), 'utf8'));
const id = process.argv[2]; const job = jobs.sheets[id]; const MAX = +(process.env.MAX || 512);
const dirName = id === 'hey_ref' ? 'hey' : id === 'icons_ui' ? 'icons' : id;
const HV = path.join(here, '../../heyvoca_front/src/v2/assets/hv'); const dir = path.join(HV, dirName); fs.mkdirSync(dir, { recursive: true });
// 반투명 글로우 제거(알파 < 40 → 0)
const raw0 = await sharp(path.join(here, 'out', `_sheet_${id}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 3; i < raw0.data.length; i += 4) if (raw0.data[i] < 40) { raw0.data[i] = 0; raw0.data[i - 1] = 0; raw0.data[i - 2] = 0; raw0.data[i - 3] = 0; }
const sheet = await sharp(raw0.data, { raw: raw0.info }).png().toBuffer(); const { width, height } = await sharp(sheet).metadata();
const cw = Math.floor(width / job.cols), ch = Math.floor(height / job.rows);
const mf = path.join(HV, 'manifest.json'); const manifest = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {};
manifest[dirName] = {};
const cells = [];
for (let i = 0; i < job.keys.length; i++) {
  const c = i % job.cols, r = Math.floor(i / job.cols);
  const cell = await sharp(sheet).extract({ left: c * cw, top: r * ch, width: cw, height: ch }).png().toBuffer();
  const { data, info } = await sharp(cell).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).toBuffer({ resolveWithObject: true });
  cells.push({ key: job.keys[i], data, w: info.width, h: info.height });
}
const k = Math.min(1, MAX / Math.max(...cells.map(c => Math.max(c.w, c.h)))); // 같은 배율
for (const c of cells) {
  const rel = `${dirName}/${c.key}@2x.webp`;
  await sharp(c.data).resize(Math.max(1, Math.round(c.w * k)), Math.max(1, Math.round(c.h * k))).webp({ quality: 90, alphaQuality: 100 }).toFile(path.join(HV, rel));
  manifest[dirName][c.key] = rel; console.log(rel, Math.round(c.w * k) + 'x' + Math.round(c.h * k));
}
fs.writeFileSync(mf, JSON.stringify(manifest, null, 2) + '\n');
