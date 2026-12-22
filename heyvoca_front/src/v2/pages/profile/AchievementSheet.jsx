import { useEffect, useRef } from 'react'
import { useQuery } from '../../api'
import { v1Get } from '../../api/client'
import { SheetFrame } from '../common/Sheet'
import { INK, outlined } from '../home/HomeParts'
import { u } from '../home/scale'
import gemImg from '../../assets/hv/profile/ic_gem@2x.webp'

const badgeUrls = import.meta.glob('../../assets/hv/profile/badge_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const badgeSrc = (c) => badgeUrls[`../../assets/hv/profile/badge_${c}@2x.webp`]
const RIBBON = { red: 'var(--c-C9504D,#C9504D)', purple: 'var(--c-8E5CC4,#8E5CC4)', orange: 'var(--c-D57728,#D57728)', blue: 'var(--c-3F86C4,#3F86C4)', yellow: 'var(--c-C79A1C,#C79A1C)', green: 'var(--c-5A9A3A,#5A9A3A)' }
const SUB = 'var(--c-8C7466,#8C7466)'
const LINE = 'var(--c-E6DCC9,#E6DCC9)'

/** 한 업적의 레벨표 — 이룬 단계는 체크, 다음 목표는 강조 */
function Table({ item, rows, focus }) {
  const ref = useRef(null)
  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: 'start' }) }, [focus])
  const tone = RIBBON[item.badge] || 'var(--c-B07040,#B07040)'
  return (
    <section ref={ref} style={{ paddingTop: u(14), scrollMarginTop: u(4) }}>
      <div className="flex items-center" style={{ gap: u(10) }}>
        <img src={badgeSrc(item.badge)} alt="" draggable={false} style={{ width: u(46), filter: item.lv <= 0 ? 'grayscale(1) opacity(.5)' : 'none' }} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span style={{ fontSize: u(18) }}>{item.name}</span>
          <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{item.lv <= 0 ? '아직 시작 전이에요' : item.lv >= rows.length ? '모든 단계를 이뤘어요' : `지금 Lv.${item.lv} · 다음 ${rows[item.lv]?.goal || ''}`}</span>
        </div>
        <span className="shrink-0" style={{ fontSize: u(15), ...outlined(tone, 3.5) }}>{Math.min(item.lv, rows.length)} / {rows.length}</span>
      </div>
      <div className="overflow-hidden" style={{ marginTop: u(10), borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E6D8C2,#E6D8C2)` }}>
        {rows.map((r, i) => {
          const done = r.level <= item.lv
          const next = r.level === item.lv + 1
          return (
            <div key={r.level} className="flex items-center" style={{ gap: u(10), padding: `${u(10)} ${u(12)}`, background: next ? 'var(--c-FFF3DE,#FFF3DE)' : 'transparent', borderBottom: i === rows.length - 1 ? 'none' : `${u(1.2)} solid ${LINE}` }}>
              <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(26), height: u(26), background: done ? tone : next ? 'var(--c-FFFFFF,#FFFFFF)' : 'var(--c-F1E8DA,#F1E8DA)', border: `${u(1.5)} solid ${done ? tone : next ? tone : 'var(--c-E2D4BE,#E2D4BE)'}`, fontSize: u(11.5), color: done ? '#fff' : next ? tone : 'var(--c-A8968A,#A8968A)' }}>
                {done ? (
                  <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(13), height: u(13) }}><path d="M3 8.5 L6.5 12 L13 4.5" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
                ) : r.level}
              </span>
              <span className="hv-body min-w-0 flex-1" style={{ fontSize: u(14.5), color: done ? 'var(--c-9C8574,#9C8574)' : INK, textDecoration: done ? 'line-through' : 'none', fontWeight: next ? 700 : 500 }}>{r.goal}</span>
              {r.reward > 0 && (
                <span className="flex shrink-0 items-center" style={{ gap: u(3), opacity: done ? 0.5 : 1 }}>
                  <img src={gemImg} alt="" style={{ width: u(16) }} />
                  <span className="hv-body tabular-nums" style={{ fontSize: u(13), color: INK, fontWeight: 700 }}>{r.reward}</span>
                </span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/**
 * 업적 달성 기준 — 기존 업적(초대왕·출석왕·노력왕·끈기왕·독서왕·암기왕)의 단계별 목표와 보상 보석.
 * focus 가 있으면 그 업적으로 바로 내려간다.
 */
export default function AchievementSheet({ items = [], focus, close }) {
  const { data, loading } = useQuery(['v1', 'achievement-criteria'], () => v1Get('/mainpage/achievement_criteria'), { staleTime: 600000 })
  return (
    <SheetFrame title="업적 달성 기준" close={close} maxHeight="86dvh">
      <p className="hv-body text-center break-keep" style={{ fontSize: u(13), color: SUB }}>단계를 이룰 때마다 보석을 받아요</p>
      {loading && <p className="hv-body text-center" style={{ marginTop: u(30), fontSize: u(14), color: SUB }}>불러오는 중…</p>}
      {data && items.map((it) => {
        const rows = data[it.name] || []
        return rows.length ? <Table key={it.key} item={it} rows={rows} focus={focus === it.key} /> : null
      })}
    </SheetFrame>
  )
}
