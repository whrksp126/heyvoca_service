#!/usr/bin/env node
// v2 화면 테마 색 생성기.
//
//   node scripts/v2-theme-colors.mjs rewrite   # src/v2 의 하드코딩 색 '#RRGGBB' → 'var(--c-RRGGBB,#RRGGBB)' (한 번, 새 색을 넣은 뒤 다시 돌려도 됨)
//   node scripts/v2-theme-colors.mjs css       # src/v2/styles/themes.css 생성 (테마별 --c-* 값)
//
// 원리: 기본(크림) 화면의 색 하나하나를 테마 규칙으로 옮긴다.
//   - 밝은 테마(벚꽃·민트·하늘): 채도 낮은 색(바탕·카드·테두리·갈색 글자)만 테마 색상환으로 돌리고,
//     또렷한 강조색(주황 버튼·정답 초록·오답 빨강·보석)은 그대로 둔다 → 기본 크림과 같은 톤·대비.
//   - 밤 농장: 밝은 면은 남색 계열의 어두운 면으로, 어두운 갈색 글자는 크림색 글자로 밝기를 뒤집는다.
//     또렷한 강조색은 그대로.
//   - 글자색(color:)에 쓰인 흰색은 버튼 위 글자라 어느 테마에서도 흰색으로 둔다(바꾸지 않음).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/v2')
const OUT = path.join(ROOT, 'styles/themes.css')

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'assets') walk(p, out) }
    else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(p)
  }
  return out
}

// ── rewrite ────────────────────────────────────────────────────────────
const HEX = /(?<![\w-])#([0-9A-Fa-f]{6}|fff|FFF)(?![0-9A-Za-z_-])/g
function rewrite() {
  let files = 0, n = 0, kept = 0
  for (const f of walk(ROOT)) {
    if (f.includes('DevPreview')) continue
    const src = fs.readFileSync(f, 'utf8')
    let changed = false
    const outSrc = src.replace(HEX, (m, h, off, s) => {
      // 이미 var(--c-…,#…) 안의 폴백이면 그대로
      const before = s.slice(Math.max(0, off - 16), off)
      if (/var\(--c-[0-9A-F]{6},$/.test(before)) return m
      // 주석 줄은 건드리지 않는다
      const lineStart = s.lastIndexOf('\n', off) + 1
      const line = s.slice(lineStart, off)
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return m
      const H = (h.length === 3 ? h.split('').map(c => c + c).join('') : h).toUpperCase()
      // 글자색으로 쓰인 흰색(버튼 위 글자)은 테마와 무관
      if (H === 'FFFFFF' && /(?:\bcolor\s*[:=]\s*\{?\s*|\bcolor\s*:\s*[^,;}]*\?\s*|\bcolor\s*:\s*[^,;}]*:\s*)['"`]?$/.test(line)) { kept++; return m }
      changed = true; n++
      return `var(--c-${H},#${H})`
    })
    if (changed) { fs.writeFileSync(f, outSrc); files++ }
  }
  console.log(`rewrite: ${n}개 색 / ${files}개 파일 (흰 글자 ${kept}개 유지)`)
}

// ── 색 변환 (OKLCH) ─────────────────────────────────────────────────────
const toLin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
function hexToOklch(H) {
  const [r, g, b] = [0, 2, 4].map(i => toLin(parseInt(H.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 }
}
function oklchToHex({ L, C, h }) {
  // 색역을 벗어나면 채도를 줄여 맞춘다
  const steps = []
  for (let c = C; c > 0; c -= 0.004) steps.push(c)
  steps.push(0)
  for (const c of steps) {
    const A = c * Math.cos(h * Math.PI / 180), B = c * Math.sin(h * Math.PI / 180)
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(toSrgb)
    if (rgb.every(v => v >= -0.001 && v <= 1.001)) {
      return rgb.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
    }
  }
  return '000000'
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

const VIVID = 0.085   // 이보다 채도가 높으면 강조색 — 테마가 바뀌어도 그대로

const THEMES = {
  // 밝은 테마: 채도 낮은 색의 색상만 테마 쪽으로 돌린다(밝기·채도 유지 → 크림과 같은 대비)
  blossom: { hue: 8, chroma: 1.15 },
  mint: { hue: 158, chroma: 1.0 },
  sky: { hue: 248, chroma: 1.1 },
}
function lightTheme(H, t) {
  const c = hexToOklch(H)
  if (c.C >= VIVID) return null
  if (c.C < 0.006) return null // 회색·순백은 그대로
  return oklchToHex({ L: c.L, C: c.C * t.chroma, h: t.hue })
}
// 밤 농장: 밝기를 뒤집는다. 면은 남색, 글자는 따뜻한 크림
function nightTheme(H) {
  const c = hexToOklch(H)
  if (c.C >= VIVID && c.L < 0.86) return dimVivid(c)
  if (c.L >= 0.74) {
    // 밝은 면(카드·바탕·연한 파스텔) → 어두운 면. 파스텔은 색상을 살린다
    const pastel = c.C > 0.03
    const L = (pastel ? 0.31 : 0.29) + (1 - c.L) * 0.6
    return oklchToHex({ L, C: pastel ? Math.min(c.C * 0.9, 0.07) : 0.035, h: pastel ? c.h : 272 })
  }
  if (c.L <= 0.6) {
    // 어두운 글자·아이콘 → 밝은 크림 글자
    const L = clamp(1.04 - c.L * 0.5, 0.74, 0.95)
    return oklchToHex({ L, C: Math.min(c.C, 0.05) * 0.7, h: c.C > 0.02 ? c.h : 80 })
  }
  // 중간 밝기(옅은 글자·테두리)
  const L = clamp(1.08 - c.L * 0.62, 0.6, 0.72)
  return oklchToHex({ L, C: Math.min(c.C, 0.04) * 0.6, h: c.C > 0.02 ? c.h : 270 })
}
function dimVivid(c) {
  // 또렷한 강조색은 그대로 — 아주 밝은 노랑 계열만 살짝 낮춘다
  return null
}

function collect() {
  const set = new Set()
  for (const f of walk(ROOT)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/var\(--c-([0-9A-F]{6}),/g)) set.add(m[1])
  return [...set].sort()
}

// tokens.css 의 --hv-* 변수와 바탕 무늬(--hv-page 등)도 같은 규칙으로
const TOKEN_VARS = {
  '--hv-bg': 'FCF4F6', '--hv-stamp': 'F6E8ED', '--hv-sheet': 'FFF5FA', '--hv-card': 'FFF9FC', '--hv-card-2': 'FFFCFE',
  '--hv-line': 'F3DAE6', '--hv-line-2': 'F8E9F0', '--hv-ink': '5A3848', '--hv-ink-2': '8E6B7D', '--hv-ink-3': 'BC9FAE',
  '--hv-icon': 'B26E90', '--hv-outline': '6B3F55', '--hv-soft-face': 'FFE3F5', '--hv-soft-hi': 'FFF3FB',
  '--hv-soft-edge': 'F4C2DF', '--hv-soft-base': 'F4C2DF',
}
const NIGHT_PAGE = { page: '1E2233', rgb: '30, 34, 51', seed: '2C3249', seedIn: '262B3F', sprout: '2A3A40', dot: '2A2F44' }

function css() {
  const hexes = collect()
  let out = `/* 자동 생성 — scripts/v2-theme-colors.mjs css. 손으로 고치지 말 것.\n   기본(크림)은 각 색의 원래 값(var 폴백)을 쓴다. */\n`
  for (const [name, t] of Object.entries(THEMES)) {
    const lines = []
    for (const H of hexes) { const v = lightTheme(H, t); if (v && v !== H) lines.push(`--c-${H}:#${v}`) }
    for (const [k, H] of Object.entries(TOKEN_VARS)) { const v = lightTheme(H, t); if (v) lines.push(`${k}:#${v}`) }
    out += `:root[data-hv-theme='${name}']{${lines.join(';')}}\n`
  }
  const lines = []
  for (const H of hexes) { const v = nightTheme(H); if (v && v !== H) lines.push(`--c-${H}:#${v}`) }
  for (const [k, H] of Object.entries(TOKEN_VARS)) { const v = nightTheme(H); if (v) lines.push(`${k}:#${v}`) }
  lines.push('--hv-on-dark:#1E2233', '--hv-glass-rgb:58, 64, 88', `--hv-page:#${NIGHT_PAGE.page}`, `--hv-page-rgb:${NIGHT_PAGE.rgb}`, `--hv-pat-seed:#${NIGHT_PAGE.seed}`,
    `--hv-pat-seed-in:#${NIGHT_PAGE.seedIn}`, `--hv-pat-sprout:#${NIGHT_PAGE.sprout}`, `--hv-pat-dot:#${NIGHT_PAGE.dot}`)
  out += `:root[data-hv-theme='night']{color-scheme:dark;${lines.join(';')}}\n`
  fs.writeFileSync(OUT, out)
  console.log(`css: 색 ${hexes.length}개 → ${OUT}`)
}

const cmd = process.argv[2]
if (cmd === 'rewrite') rewrite()
else if (cmd === 'css') css()
else { rewrite(); css() }
