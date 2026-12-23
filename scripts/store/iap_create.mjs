#!/usr/bin/env node
/**
 * iap_create.mjs — 보석 소모성 상품 3개를 App Store Connect 와 Google Play 에 만든다(1.2.0).
 *
 * 사용:
 *   node iap_create.mjs status              두 스토어 상태·가격 조회(조회 전용)
 *   node iap_create.mjs apple [--yes]       App Store 상품 생성(심사 제출은 하지 않는다)
 *   node iap_create.mjs play [--yes]        Play 상품 생성 + 구매 옵션 활성화
 *
 * 자격(env): ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH(선택), PLAY_SA_JSON(선택) — asc.mjs·play.mjs 와 같다.
 *
 * 다시 실행해도 이미 있는 것은 건너뛴다. 아래 3개 ID 밖의 상품에는 쓰기를 하지 않는다.
 * 상품 ID 는 한 번 만들면 삭제해도 다시 쓸 수 없다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = 'com.ghmate.heyvoca';
const ASC = 'https://api.appstoreconnect.apple.com';
const PLAY = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const TERRITORIES = ['KOR', 'JPN']; // 기존 gems_* 와 같게
const SHOT = process.env.IAP_REVIEW_SHOT || path.join(HERE, 'screenshots/2026-12-ko/ios-69/04.png');
const REVIEW_NOTE = "Gem pack consumed in the app's shop for word books and study items";

const PRODUCTS = [
  { id: 'com.heyvoca.gems_100', gems: '100', krw: 990 },
  { id: 'com.heyvoca.gems_550', gems: '550', krw: 4900 },
  { id: 'com.heyvoca.gems_1200', gems: '1,200', krw: 9900 },
];
// 일본어 현지화는 기존 상품에 있을 때만 넣는다(실행 시 조회).
const TEXT = {
  ko: (g) => ({ name: `보석 ${g}개`, description: `헤이보카에서 쓸 수 있는 보석 ${g}개` }),
  ja: (g) => ({ name: `ジェム ${g}個`, description: `ヘイボカで使えるジェム${g}個` }),
};
const REF_PRODUCT = 'com.heyvoca.gems_10';

const YES = process.argv.includes('--yes');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function request(url, token, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { /* noop */ }
  if (!res.ok) {
    const detail = json?.errors?.map((e) => `${e.title}: ${e.detail}`).join(' / ') || json?.error?.message || text.slice(0, 300);
    const err = new Error(`${res.status} ${init.method || 'GET'} ${url}\n  ${detail}`);
    err.status = res.status;
    throw err;
  }
  return json;
}
const orNull = (p) => p.catch((e) => { if (e.status === 404) return null; throw e; });

// ── App Store Connect ────────────────────────────────────────────────
function ascToken() {
  const kid = process.env.ASC_KEY_ID;
  const iss = process.env.ASC_ISSUER_ID;
  if (!kid || !iss) throw new Error('ASC_KEY_ID, ASC_ISSUER_ID env 가 필요합니다.');
  const keyPath = process.env.ASC_KEY_PATH || path.join(os.homedir(), '.appstoreconnect/private_keys', `AuthKey_${kid}.p8`);
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'ES256', kid, typ: 'JWT' })}.${b64({ iss, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' })}`;
  const sig = crypto.createSign('SHA256').update(head)
    .sign({ key: fs.readFileSync(keyPath, 'utf8'), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${sig}`;
}
const asc = (p, init) => request(p.startsWith('http') ? p : ASC + p, ascToken(), init);
const post = (p, data, included) => asc(p, { method: 'POST', body: JSON.stringify({ data, ...(included ? { included } : {}) }) });

async function ascProducts() {
  const app = (await asc(`/v1/apps?filter[bundleId]=${PKG}&limit=1`)).data[0];
  const list = await asc(`/v1/apps/${app.id}/inAppPurchasesV2?limit=200`);
  return new Map(list.data.map((d) => [d.attributes.productId, d]));
}

async function krPricePoint(iapId, krw) {
  let next = `/v2/inAppPurchases/${iapId}/pricePoints?filter[territory]=KOR&limit=200`;
  while (next) {
    const r = await asc(next);
    const hit = r.data.find((x) => Number(x.attributes.customerPrice) === krw);
    if (hit) return hit.id;
    next = r.links?.next;
  }
  throw new Error(`KOR 가격 포인트 ${krw} 없음`);
}

async function appleCreate(p, existing, locales) {
  let iap = existing.get(p.id);
  if (!iap) {
    iap = (await post('/v2/inAppPurchases', {
      type: 'inAppPurchases',
      attributes: { name: TEXT.ko(p.gems).name, productId: p.id, inAppPurchaseType: 'CONSUMABLE', reviewNote: REVIEW_NOTE },
      relationships: { app: { data: { type: 'apps', id: (await asc(`/v1/apps?filter[bundleId]=${PKG}&limit=1`)).data[0].id } } },
    })).data;
    console.log(`  ${p.id} 생성 id=${iap.id}`);
  } else console.log(`  ${p.id} 이미 있음 — 빠진 항목만 채움`);
  const id = iap.id;

  const have = new Set((await asc(`/v2/inAppPurchases/${id}/inAppPurchaseLocalizations`)).data.map((x) => x.attributes.locale));
  for (const locale of locales) {
    if (have.has(locale)) continue;
    await post('/v1/inAppPurchaseLocalizations', {
      type: 'inAppPurchaseLocalizations',
      attributes: { locale, ...TEXT[locale](p.gems) },
      relationships: { inAppPurchaseV2: { data: { type: 'inAppPurchases', id } } },
    });
    console.log(`    현지화 ${locale}`);
  }

  // 가격 일정은 없으면 404 이거나 manualPrices 가 비어 있다.
  const prices = await orNull(asc(`/v1/inAppPurchasePriceSchedules/${id}/manualPrices?limit=1`));
  if (!prices?.data?.length) {
    const pointId = await krPricePoint(id, p.krw);
    await post('/v1/inAppPurchasePriceSchedules', {
      type: 'inAppPurchasePriceSchedules',
      relationships: {
        inAppPurchase: { data: { type: 'inAppPurchases', id } },
        baseTerritory: { data: { type: 'territories', id: 'KOR' } },
        manualPrices: { data: [{ type: 'inAppPurchasePrices', id: '${p1}' }] },
      },
    }, [{
      type: 'inAppPurchasePrices',
      id: '${p1}',
      attributes: { startDate: null },
      relationships: {
        inAppPurchaseV2: { data: { type: 'inAppPurchases', id } },
        inAppPurchasePricePoint: { data: { type: 'inAppPurchasePricePoints', id: pointId } },
      },
    }]);
    console.log(`    가격 KOR ${p.krw}`);
  }

  const av = await orNull(asc(`/v2/inAppPurchases/${id}/inAppPurchaseAvailability`));
  if (!av?.data) {
    await post('/v1/inAppPurchaseAvailabilities', {
      type: 'inAppPurchaseAvailabilities',
      attributes: { availableInNewTerritories: true },
      relationships: {
        inAppPurchase: { data: { type: 'inAppPurchases', id } },
        availableTerritories: { data: TERRITORIES.map((t) => ({ type: 'territories', id: t })) },
      },
    });
    console.log(`    판매 국가 ${TERRITORIES.join(',')}`);
  }

  const shot = await orNull(asc(`/v2/inAppPurchases/${id}/appStoreReviewScreenshot`));
  const delivered = shot?.data?.attributes?.assetDeliveryState?.state;
  if (!shot?.data || delivered === 'AWAITING_UPLOAD') {
    // 업로드가 중간에 끊긴 예약은 지우고 다시 만든다(이 스크립트가 만든 상품에 한함).
    if (shot?.data) await asc(`/v1/inAppPurchaseAppStoreReviewScreenshots/${shot.data.id}`, { method: 'DELETE' });
    const buf = fs.readFileSync(SHOT);
    const r = (await post('/v1/inAppPurchaseAppStoreReviewScreenshots', {
      type: 'inAppPurchaseAppStoreReviewScreenshots',
      attributes: { fileName: 'shop.png', fileSize: buf.length },
      relationships: { inAppPurchaseV2: { data: { type: 'inAppPurchases', id } } },
    })).data;
    for (const op of r.attributes.uploadOperations) {
      const res = await fetch(op.url, {
        method: op.method,
        headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])),
        body: buf.subarray(op.offset, op.offset + op.length),
      });
      if (!res.ok) throw new Error(`스크린샷 업로드 실패 ${res.status}`);
    }
    await asc(`/v1/inAppPurchaseAppStoreReviewScreenshots/${r.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ data: {
        type: 'inAppPurchaseAppStoreReviewScreenshots',
        id: r.id,
        attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(buf).digest('hex') },
      } }),
    });
    console.log('    심사 스크린샷');
  }
}

async function apple() {
  const existing = await ascProducts();
  const ref = existing.get(REF_PRODUCT);
  const refLocales = (await asc(`/v2/inAppPurchases/${ref.id}/inAppPurchaseLocalizations`)).data.map((x) => x.attributes.locale);
  const locales = ['ko', ...(refLocales.includes('ja') ? ['ja'] : [])];
  console.log(`App Store: 현지화 ${locales.join(',')}`);
  if (!YES) { console.log(PRODUCTS.map((p) => `  ${p.id} ${existing.has(p.id) ? '있음' : '만들 예정'}`).join('\n')); return; }
  for (const p of PRODUCTS) await appleCreate(p, existing, locales);
}

async function appleStatus() {
  const all = await ascProducts();
  console.log('App Store');
  for (const p of PRODUCTS) {
    const iap = all.get(p.id);
    if (!iap) { console.log(`  ${p.id} 없음`); continue; }
    const id = iap.id;
    const loc = (await asc(`/v2/inAppPurchases/${id}/inAppPurchaseLocalizations`)).data
      .map((x) => `${x.attributes.locale}:${x.attributes.name}(${x.attributes.state})`);
    const prices = [];
    for (const [t, kind] of [['KOR', 'manualPrices'], ['JPN', 'automaticPrices']]) {
      const r = await orNull(asc(`/v1/inAppPurchasePriceSchedules/${id}/${kind}?filter[territory]=${t}&include=inAppPurchasePricePoint`));
      const pt = r?.included?.find((x) => x.type === 'inAppPurchasePricePoints')?.attributes;
      prices.push(`${t}=${pt?.customerPrice ?? '?'}(정산 ${pt?.proceeds ?? '?'})`);
    }
    const av = await orNull(asc(`/v2/inAppPurchases/${id}/inAppPurchaseAvailability`));
    const terr = av?.data ? (await asc(`/v1/inAppPurchaseAvailabilities/${av.data.id}/availableTerritories?limit=200`)).data.map((x) => x.id) : [];
    const shot = await orNull(asc(`/v2/inAppPurchases/${id}/appStoreReviewScreenshot`));
    console.log(`  ${p.id} id=${id} state=${iap.attributes.state} ${prices.join(' ')} 국가=${terr.join(',')} 스크린샷=${shot?.data?.attributes?.assetDeliveryState?.state ?? '없음'} ${loc.join(' ')}`);
  }
}

// ── Google Play ──────────────────────────────────────────────────────
async function playToken() {
  const sa = JSON.parse(fs.readFileSync(process.env.PLAY_SA_JSON || path.join(os.homedir(), 'other/secrets/play/service-account.json'), 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(head).sign(sa.private_key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${sig}` }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`토큰 발급 실패: ${j.error_description || j.error}`);
  return j.access_token;
}

const playGet = (token, id) => orNull(request(`${PLAY}/applications/${PKG}/oneTimeProducts/${id}`, token));

async function play() {
  const token = await playToken();
  const ref = await playGet(token, REF_PRODUCT);
  const refOpt = ref.purchaseOptions[0];
  const locales = ['ko', ...(ref.listings.some((l) => l.languageCode.startsWith('ja')) ? ['ja'] : [])];
  const langCode = { ko: 'ko-KR', ja: 'ja-JP' };
  console.log(`Play: 현지화 ${locales.join(',')}`);
  for (const p of PRODUCTS) {
    let cur = await playGet(token, p.id);
    if (!YES) { console.log(`  ${p.id} ${cur ? '있음' : '만들 예정'}`); continue; }
    if (!cur) {
      // KR 가격에서 나라별 가격을 환산한다. 국가 목록·판매 여부는 기존 상품을 그대로 따른다.
      const conv = await request(`${PLAY}/applications/${PKG}/pricing:convertRegionPrices`, token, {
        method: 'POST', body: JSON.stringify({ price: { currencyCode: 'KRW', units: String(p.krw) } }),
      });
      const configs = refOpt.regionalPricingAndAvailabilityConfigs.map(({ regionCode, availability }) => {
        const price = regionCode === 'KR' ? { currencyCode: 'KRW', units: String(p.krw) } : conv.convertedRegionPrices[regionCode]?.price;
        if (!price) throw new Error(`${regionCode} 환산 가격 없음`);
        return { regionCode, price, availability };
      });
      const body = {
        packageName: PKG,
        productId: p.id,
        listings: locales.map((l) => {
          const t = TEXT[l](p.gems);
          return { languageCode: langCode[l], title: t.name, description: t.description };
        }),
        purchaseOptions: [{
          purchaseOptionId: refOpt.purchaseOptionId,
          buyOption: refOpt.buyOption,
          regionalPricingAndAvailabilityConfigs: configs,
          ...(refOpt.newRegionsConfig ? { newRegionsConfig: {
            usdPrice: conv.convertedOtherRegionsPrice.usdPrice,
            eurPrice: conv.convertedOtherRegionsPrice.eurPrice,
            availability: refOpt.newRegionsConfig.availability,
          } } : {}),
          ...(refOpt.taxAndComplianceSettings ? { taxAndComplianceSettings: refOpt.taxAndComplianceSettings } : {}),
        }],
        ...(ref.taxAndComplianceSettings ? { taxAndComplianceSettings: ref.taxAndComplianceSettings } : {}),
      };
      const qs = new URLSearchParams({ allowMissing: 'true', updateMask: 'listings,purchaseOptions', 'regionsVersion.version': conv.regionVersion.version });
      // 생성 경로는 소문자 onetimeproducts 다(조회는 oneTimeProducts).
      cur = await request(`${PLAY}/applications/${PKG}/onetimeproducts/${p.id}?${qs}`, token, { method: 'PATCH', body: JSON.stringify(body) });
      console.log(`  ${p.id} 생성`);
    } else console.log(`  ${p.id} 이미 있음`);
    const opt = cur.purchaseOptions[0];
    if (opt.state !== 'ACTIVE') {
      await request(`${PLAY}/applications/${PKG}/oneTimeProducts/${p.id}/purchaseOptions:batchUpdateStates`, token, {
        method: 'POST',
        body: JSON.stringify({ requests: [{ activatePurchaseOptionRequest: { packageName: PKG, productId: p.id, purchaseOptionId: opt.purchaseOptionId } }] }),
      });
      console.log('    활성화');
    }
  }
}

async function playStatus() {
  const token = await playToken();
  console.log('Google Play');
  for (const p of PRODUCTS) {
    const cur = await playGet(token, p.id);
    if (!cur) { console.log(`  ${p.id} 없음`); continue; }
    for (const o of cur.purchaseOptions || []) {
      const cfg = o.regionalPricingAndAvailabilityConfigs || [];
      const money = (c) => { const x = cfg.find((y) => y.regionCode === c)?.price; return x ? `${Number(x.units || 0) + (x.nanos || 0) / 1e9} ${x.currencyCode}` : '-'; };
      console.log(`  ${p.id} ${o.purchaseOptionId} ${o.state} legacy=${!!o.buyOption?.legacyCompatible} 여러개=${!!o.buyOption?.multiQuantityEnabled} KR=${money('KR')} JP=${money('JP')} US=${money('US')} 국가=${cfg.filter((c) => c.availability === 'AVAILABLE').length}/${cfg.length} ${(cur.listings || []).map((l) => `${l.languageCode}:${l.title}`).join(' ')}`);
    }
  }
}

const cmd = process.argv[2] || 'status';
const run = { apple, play, status: async () => { await appleStatus(); await playStatus(); } }[cmd];
if (!run) { console.error('사용: status | apple [--yes] | play [--yes]'); process.exit(1); }
run().catch((e) => { console.error(e.message || e); process.exit(1); });
