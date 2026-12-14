// 그림 시트 생성: node gen.mjs hey_ref|icons_ui [--force]  (키는 heyvoca_admin/.env 의 OPENAI_API_KEY, 출력 안 함)
import fs from 'node:fs'; import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const ENV = process.env.HV_ENV || path.join(here, '../../../../../heyvoca_admin/.env');
const KEY = (fs.readFileSync(ENV, 'utf8').match(/^OPENAI_API_KEY=(.*)$/m) || [])[1]?.replace(/["']/g, '').trim();
const MODEL = process.env.IMG_MODEL || 'gpt-image-2.6-sunburst';
const OUT = path.join(here, 'out'); fs.mkdirSync(OUT, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(path.join(here, 'jobs.json'), 'utf8'));
const id = process.argv[2]; const force = process.argv.includes('--force');
const job = jobs.sheets[id]; if (!job) throw new Error('job 없음: ' + id); if (!KEY) throw new Error('OPENAI_API_KEY 없음');
const file = path.join(OUT, `_sheet_${id}.png`);
if (!force && fs.existsSync(file)) { console.log('skip', id); process.exit(0); }
const prompt = `${jobs[job.style || 'style']} ${job.prompt}`; const quality = process.env.IMG_QUALITY || 'medium';
let res;
if (!job.refs.length) { // 참조 없음 → 텍스트만으로 생성
  res = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, prompt, size: '1536x1024', background: 'transparent', quality }) });
} else {
  const fd = new FormData();
  fd.append('model', MODEL); fd.append('prompt', prompt); fd.append('size', '1536x1024');
  fd.append('background', 'transparent'); fd.append('quality', quality);
  for (const r of job.refs) {
    const p = r.startsWith('@') ? path.join(OUT, `_sheet_${r.slice(1)}.png`) : path.join(here, r);
    fd.append('image[]', new Blob([fs.readFileSync(p)], { type: 'image/png' }), path.basename(p));
  }
  res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: fd });
}
const j = await res.json(); if (!res.ok) throw new Error(j.error?.message || res.status);
if (j.usage) fs.appendFileSync(path.join(here, 'usage.log'), JSON.stringify({ job: id, model: MODEL, size: '1536x1024', quality: process.env.IMG_QUALITY || 'medium', usage: j.usage }) + '\n');
fs.writeFileSync(file, Buffer.from(j.data[0].b64_json, 'base64')); console.log('ok', id);
