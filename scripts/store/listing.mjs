#!/usr/bin/env node
/**
 * listing.mjs — 스토어 문구(이름·부제·설명·키워드·프로모션·새로운 기능 / Play 제목·짧은·자세한 설명) 올리기.
 *
 * 문구 원본은 마크다운 한 파일(--copy). '### 제목' 아래 첫 ``` 블록을 그 항목 값으로 읽는다.
 *   App Store: 이름, 부제, 프로모션 텍스트, 설명, 키워드, 새로운 기능
 *   Play:      이름(=제목), 짧은 설명, 설명(=자세한 설명 — App Store 설명과 같은 글)
 *
 * 사용:
 *   node listing.mjs show  --copy <md>                 읽은 값과 길이만(쓰기 없음)
 *   node listing.mjs apple --copy <md> [--yes]          편집 가능한 iOS 버전(ko) + 앱 정보(ko)
 *   node listing.mjs play  --copy <md> [--yes]          ko-KR 스토어 등록정보
 * 자격은 screenshots.mjs 와 같다(ASC_KEY_ID·ASC_ISSUER_ID·ASC_KEY_PATH, PLAY_SA_JSON).
 * `--yes` 없으면 바꿀 내용만 출력한다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const YES = argv.includes('--yes');
const die = (m) => { console.error(m); process.exit(1); };

// ---------- 문구 읽기 ----------
function readCopy(file) {
  const md = fs.readFileSync(file, 'utf8');
  const out = {};
  const re = /^###\s+([^\n(]+?)\s*(?:\([^\n]*\))?\s*(?:—[^\n]*)?\n+```\n([\s\S]*?)\n```/gm;
  let m;
  while ((m = re.exec(md))) { const k = m[1].trim(); if (!(k in out)) out[k] = m[2].trim(); }
  const need = ['이름', '부제', '프로모션 텍스트', '설명', '키워드', '새로운 기능', '짧은 설명'];
  const miss = need.filter((k) => !out[k]);
  if (miss.length) die(`문구 파일에 없는 항목: ${miss.join(', ')}`);
  return out;
}
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const LIMIT = { 이름: 30, 부제: 30, '프로모션 텍스트': 170, 설명: 4000, '새로운 기능': 4000, '짧은 설명': 80 };
function check(c) {
  for (const [k, n] of Object.entries(LIMIT)) if ([...c[k]].length > n) die(`${k} ${[...c[k]].length}자 — 한도 ${n}자`);
  if (bytes(c['키워드']) > 100) die(`키워드 ${bytes(c['키워드'])}바이트 — 한도 100바이트`);
}

// ---------- App Store ----------
const ASC = 'https://api.appstoreconnect.apple.com';
const BUNDLE_ID = process.env.ASC_BUNDLE_ID || 'com.ghmate.heyvoca';
function ascToken() {
  const kid = process.env.ASC_KEY_ID; const iss = process.env.ASC_ISSUER_ID;
  if (!kid || !iss) die('ASC_KEY_ID / ASC_ISSUER_ID env 가 필요합니다.');
  const keyPath = process.env.ASC_KEY_PATH || path.join(os.homedir(), '.appstoreconnect', 'private_keys', `AuthKey_${kid}.p8`);
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'ES256', kid, typ: 'JWT' })}.${b64({ iss, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' })}`;
  const sig = crypto.createSign('SHA256').update(head).sign({ key: fs.readFileSync(keyPath, 'utf8'), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${sig}`;
}
async function asc(p, init = {}) {
  const res = await fetch(p.startsWith('http') ? p : ASC + p, { ...init, headers: { Authorization: `Bearer ${ascToken()}`, 'Content-Type': 'application/json' } });
  const t = await res.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (_) { /* noop */ }
  if (!res.ok) throw new Error(`ASC ${res.status} ${p}\n  ${j?.errors?.map((e) => `${e.title}: ${e.detail}`).join(' / ') || t.slice(0, 300)}`);
  return j;
}
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];

async function apple(c) {
  const app = (await asc(`/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=1`)).data[0];
  const vers = (await asc(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=5`)).data;
  const v = vers.find((x) => EDITABLE.includes(x.attributes.appStoreState || x.attributes.appVersionState));
  if (!v) die('편집 가능한 iOS 버전이 없습니다 — 먼저 asc.mjs prepare 로 버전을 만드세요.');
  console.log(`iOS 버전 ${v.attributes.versionString} (${v.attributes.appStoreState})`);
  const vl = (await asc(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?limit=20`)).data.find((l) => l.attributes.locale === 'ko');
  if (!vl) die('ko 버전 현지화가 없습니다.');
  const infos = (await asc(`/v1/apps/${app.id}/appInfos`)).data;
  const info = infos.find((i) => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'WAITING_FOR_REVIEW'].includes(i.attributes.appStoreState || i.attributes.state)) || infos[0];
  const il = (await asc(`/v1/appInfos/${info.id}/appInfoLocalizations?limit=20`)).data.find((l) => l.attributes.locale === 'ko');
  const vAttr = { description: c['설명'], keywords: c['키워드'], promotionalText: c['프로모션 텍스트'], whatsNew: c['새로운 기능'] };
  const iAttr = { name: c['이름'], subtitle: c['부제'] };
  console.log(`  앱 정보(${info.attributes.appStoreState || info.attributes.state}): 이름 "${il?.attributes.name}" → "${iAttr.name}", 부제 "${il?.attributes.subtitle}" → "${iAttr.subtitle}"`);
  console.log(`  버전 문구: 설명 ${[...vAttr.description].length}자, 키워드 ${bytes(vAttr.keywords)}B, 프로모션 ${[...vAttr.promotionalText].length}자, 새로운 기능 ${[...vAttr.whatsNew].length}자`);
  if (!YES) { console.log('(계획만 — --yes 로 실행)'); return; }
  await asc(`/v1/appStoreVersionLocalizations/${vl.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'appStoreVersionLocalizations', id: vl.id, attributes: vAttr } }) });
  await asc(`/v1/appInfoLocalizations/${il.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'appInfoLocalizations', id: il.id, attributes: iAttr } }) });
  console.log('  올림');
}

// ---------- Google Play ----------
const PKG = process.env.PLAY_PKG || 'com.ghmate.heyvoca';
const PLAY = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
let tok = null;
async function playToken() {
  if (tok) return tok;
  const sa = JSON.parse(fs.readFileSync(process.env.PLAY_SA_JSON || path.join(os.homedir(), 'other', 'secrets', 'play', 'service-account.json'), 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(head).sign(sa.private_key).toString('base64url');
  const r = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${sig}` }) })).json();
  if (!r.access_token) die(`Play 토큰 실패: ${r.error_description || r.error}`);
  return (tok = r.access_token);
}
async function play(u, init = {}) {
  const res = await fetch(PLAY + u, { ...init, headers: { Authorization: `Bearer ${await playToken()}`, 'Content-Type': 'application/json' } });
  const t = await res.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (_) { /* noop */ }
  if (!res.ok) throw new Error(`Play ${res.status} ${u}\n  ${j?.error?.message || t.slice(0, 300)}`);
  return j;
}
async function playListing(c) {
  const edit = await play(`/applications/${PKG}/edits`, { method: 'POST', body: '{}' });
  try {
    const cur = await play(`/applications/${PKG}/edits/${edit.id}/listings/ko-KR`).catch(() => null);
    const next = { language: 'ko-KR', title: c['이름'], shortDescription: c['짧은 설명'], fullDescription: c['설명'] };
    console.log(`Play ko-KR: 제목 "${cur?.title}" → "${next.title}", 짧은 설명 ${[...next.shortDescription].length}자, 자세한 설명 ${[...next.fullDescription].length}자`);
    if (!YES) { console.log('(계획만 — --yes 로 실행)'); await play(`/applications/${PKG}/edits/${edit.id}`, { method: 'DELETE' }); return; }
    await play(`/applications/${PKG}/edits/${edit.id}/listings/ko-KR`, { method: 'PUT', body: JSON.stringify(next) });
    await play(`/applications/${PKG}/edits/${edit.id}:commit?changesNotSentForReview=true`, { method: 'POST' });
    console.log('  올림(심사 전송은 하지 않음 — 다음 제출 때 함께)');
  } catch (e) {
    await play(`/applications/${PKG}/edits/${edit.id}`, { method: 'DELETE' }).catch(() => {});
    throw e;
  }
}

const file = opt('copy');
if (!file || !['show', 'apple', 'play'].includes(cmd)) die('사용: node listing.mjs show|apple|play --copy <md> [--yes]');
const copy = readCopy(file);
check(copy);
if (cmd === 'show') for (const [k, v] of Object.entries(copy)) console.log(`[${k}] ${[...v].length}자 ${bytes(v)}B\n${v.split('\n')[0]}…`);
else if (cmd === 'apple') await apple(copy);
else await playListing(copy);
