import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Diamond, GearSix, MusicNotes, SpeakerHigh, Vibrate, Carrot, Tray, BookOpen, Trophy, Timer, Gift, MagnifyingGlass } from '@phosphor-icons/react'
import {
  Button, IconButton, Modal, Card, CARD_TONES, Tabs, Toggle, ListRow, Pill, Badge, ProgressBar, EmptyState, StampBadge,
} from '../components'
import { feel, sfx, vibe, bgm, unlockAudio, useFeelSettings, setSetting, useCountUp, FlyToTarget, bounceArrive } from '../lib/feel'
import HomeMock from './HomeMock'
import { WaterScene } from './streak/FarmScene'
import { UNIT_STYLE } from './home/scale'
import { useOverlay } from '../overlay'

const SWATCHES = [
  ['바탕', '--hv-bg', 'bg-[var(--hv-bg)]'],
  ['도장', '--hv-stamp', 'bg-[var(--hv-stamp)]'],
  ['모달·시트', '--hv-sheet', 'bg-[var(--hv-sheet)]'],
  ['그룹 카드', '--hv-card', 'bg-[var(--hv-card)]'],
  ['카드 2', '--hv-card-2', 'bg-[var(--hv-card-2)]'],
  ['테두리', '--hv-line', 'bg-[var(--hv-line)]'],
  ['구분선', '--hv-line-2', 'bg-[var(--hv-line-2)]'],
  ['본문', '--hv-ink', 'bg-[var(--hv-ink)]'],
  ['보조', '--hv-ink-2', 'bg-[var(--hv-ink-2)]'],
  ['비활성', '--hv-ink-3', 'bg-[var(--hv-ink-3)]'],
  ['아이콘', '--hv-icon', 'bg-[var(--hv-icon)]'],
  ['그림 외곽', '--hv-outline', 'bg-[var(--hv-outline)]'],
  ['핑크 면', '--hv-pink-face', 'bg-[var(--hv-pink-face)]'],
  ['핑크 하이라이트', '--hv-pink-hi', 'bg-[var(--hv-pink-hi)]'],
  ['핑크 외곽', '--hv-pink-edge', 'bg-[var(--hv-pink-edge)]'],
  ['핑크 바닥', '--hv-pink-base', 'bg-[var(--hv-pink-base)]'],
  ['연핑크 면', '--hv-soft-face', 'bg-[var(--hv-soft-face)]'],
  ['연핑크 바닥', '--hv-soft-base', 'bg-[var(--hv-soft-base)]'],
  ['당근(보상 숫자)', '--hv-carrot', 'bg-[var(--hv-carrot)]'],
  ['정답', '--hv-good', 'bg-[var(--hv-good)]'],
  ['오답', '--hv-bad', 'bg-[var(--hv-bad)]'],
  ['카드 핑크', '--hv-pink-card', 'bg-[var(--hv-pink-card)]'],
  ['카드 라일락', '--hv-lilac-card', 'bg-[var(--hv-lilac-card)]'],
  ['카드 민트', '--hv-mint-card', 'bg-[var(--hv-mint-card)]'],
  ['카드 하늘', '--hv-sky-card', 'bg-[var(--hv-sky-card)]'],
  ['카드 피치', '--hv-peach-card', 'bg-[var(--hv-peach-card)]'],
]
const TONE_LABEL = { pink: '핑크', lilac: '라일락', mint: '민트', sky: '하늘', peach: '피치' }

function WaterPreview() {
  const [k, setK] = useState(0)
  return (
    <div id="water-preview" style={{ ...UNIT_STYLE, background: '#FDF8EF' }} onClick={() => setK((x) => x + 1)}>
      <WaterScene key={k} from={2} stage={3} />
    </div>
  )
}

function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-hv text-[22px] text-hv-ink">{title}</h2>
      <div className="rounded-2xl border-2 border-hv-line bg-hv-sheet/90 p-4">{children}</div>
    </section>
  )
}
const Row = ({ children, className = '' }) => <div className={`flex flex-wrap items-center gap-3 ${className}`}>{children}</div>
const Cap = ({ children }) => <p className="mb-1.5 mt-3 text-[12px] text-hv-ink-2 first:mt-0">{children}</p>

export default function DevPreview() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const ov = useOverlay()
  const [modal, setModal] = useState(null)
  const [tab, setTab] = useState('words')
  const [tog, setTog] = useState(true)
  const [progress, setProgress] = useState(0.4)
  const [score, setScore] = useState(0)
  const [gems, setGems] = useState(120)
  const [bounceKey, setBounceKey] = useState(0)
  const [fly, setFly] = useState(null)
  const [combo, setCombo] = useState(3)
  const gemRef = useRef(null)
  const flyBtn = useRef(null)
  const settings = useFeelSettings()
  const shownScore = useCountUp(score, { duration: 700 })
  const shownGems = useCountUp(gems, { duration: 400, from: 120 })

  if (params.get('frame') === 'home') {
    return <div className="flex min-h-full justify-center"><HomeMock /></div>
  }

  const center = (el) => {
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  const startFly = () => {
    if (!flyBtn.current || !gemRef.current) return
    setFly({ from: center(flyBtn.current), to: center(gemRef.current) })
  }

  return (
    <div className="mx-auto w-full max-w-[720px] px-5 pb-24 pt-8">
      <h1 className="font-hv text-[30px] text-hv-ink">헤이보카 v2 컴포넌트 시트</h1>
      <p className="mt-1 text-[13px] text-hv-ink-2">/v2/dev · P1 기반 · 임시 합성음 · 모든 값은 REDESIGN_PLAN §9</p>

      <Section title="학습 뒤 물 주기 장면">
        <WaterPreview />
      </Section>
      <Section title="팔레트 적용 실제 화면 (홈 · G009 구조)">
        <div className="flex justify-center overflow-x-auto">
          <div className="overflow-hidden rounded-[28px] border-4 border-hv-ink shadow-[0_8px_20px_rgba(90,56,72,.25)]">
            <HomeMock />
          </div>
        </div>
        <p className="mt-2 text-center text-[12px] text-hv-ink-2">캡처용: /v2/dev?frame=home</p>
      </Section>

      <Section title="토큰 견본">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {SWATCHES.map(([name, v, cls]) => (
            <div key={v} className="overflow-hidden rounded-xl border-2 border-hv-line bg-white">
              <div className={`h-10 ${cls}`} />
              <div className="px-2 py-1 text-[11px] leading-tight text-hv-ink-2">{name}<br /><span className="text-hv-ink-3">{v}</span></div>
            </div>
          ))}
        </div>
        <Cap>타이포 (주아체)</Cap>
        <p className="font-hv text-[48px] leading-none text-hv-carrot">3일 연속 · 128</p>
        <p className="mt-2 font-hv text-[22px]">페이지 제목 22 — 안녕, 헤이보카 ひらがな</p>
        <p className="mt-1 font-hv text-[17px]">카드 제목 17 · 큰 버튼 라벨 20</p>
        <p className="hv-body mt-1 text-[14px] leading-[1.45]">본문 14 (Pretendard) — He runs a small carrot farm. 그는 작은 당근 농장을 운영한다.</p>
        <p className="mt-1 text-[12px] text-hv-ink-2">보조 12 — 안내문</p>
      </Section>

      <Section title="Button (젤리)">
        {['primary', 'secondary'].map((v) => (
          <div key={v}>
            <Cap>{v} · sm / md / lg</Cap>
            <Row>
              {['sm', 'md', 'lg'].map((s) => <Button key={s} variant={v} size={s}>{s === 'sm' ? '시작' : '확인'}</Button>)}
              <Button variant={v} size="md" icon={<Carrot size={20} weight="fill" />}>아이콘</Button>
            </Row>
            <Cap>{v} · 눌림(강제 표시) / 비활성</Cap>
            <Row>
              <Button variant={v} forcePressed>눌림</Button>
              <Button variant={v} disabled>비활성</Button>
            </Row>
          </div>
        ))}
        <Cap>누르는 동안 scale 0.88 + 바닥층 줄어듦, 뗄 때 실행 (아래: 누르면 카운트)</Cap>
        <PressCounter />
      </Section>

      <Section title="IconButton · Badge · Pill">
        <Row>
          <IconButton label="보석" badge={<Badge count={3} />}><Diamond size={22} weight="bold" /></IconButton>
          <IconButton label="설정"><GearSix size={22} weight="bold" /></IconButton>
          <IconButton label="눌림" forcePressed><MagnifyingGlass size={22} weight="bold" /></IconButton>
          <IconButton label="비활성" disabled><Gift size={22} weight="bold" /></IconButton>
          <IconButton label="점" badge={<Badge dot />}><BookOpen size={22} weight="bold" /></IconButton>
          <IconButton label="새로" badge={<Badge label="NEW" />}><Trophy size={22} weight="bold" /></IconButton>
        </Row>
        <Cap>Pill</Cap>
        <Row>
          <Pill icon={<Timer size={18} weight="bold" className="text-hv-icon" />}>02:11:15</Pill>
          <Pill tone="pink" icon={<Diamond size={18} weight="fill" className="text-hv-icon" />}>120</Pill>
          <Pill tone="good">정착</Pill>
          <Pill tone="dark">다지는 중</Pill>
        </Row>
      </Section>

      <Section title="Card (파스텔 5색)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {CARD_TONES.map((t) => (
            <Card key={t} tone={t} tag={t === 'pink' ? 'NEW' : null} onClick={() => {}} className="p-4">
              <p className="font-hv text-[17px]">{TONE_LABEL[t]}</p>
              <p className="text-[12px] text-hv-ink-2">누를 수 있는 카드</p>
            </Card>
          ))}
          <Card tone="plain" className="p-4"><p className="font-hv text-[17px]">그룹 카드</p><p className="text-[12px] text-hv-ink-2">기본(비활성)</p></Card>
        </div>
      </Section>

      <Section title="Tabs · Toggle · ListRow">
        <Tabs value={tab} onChange={setTab} items={[
          { key: 'words', label: '단어장', icon: <BookOpen size={20} weight="bold" /> },
          { key: 'items', label: '아이템', icon: <Gift size={20} weight="bold" /> },
        ]} />
        <p className="mt-2 text-[12px] text-hv-ink-2">선택: {tab} (전환 즉시)</p>
        <Cap>Toggle</Cap>
        <Row>
          <Toggle checked={tog} onChange={setTog} label="알림" />
          <Toggle checked={false} onChange={() => {}} label="꺼짐" />
          <Toggle checked disabled onChange={() => {}} label="비활성" />
          <Toggle variant="icon" icon={<MusicNotes size={24} weight="bold" />} checked={settings.music} onChange={(v) => setSetting('music', v)} label="음악" />
          <Toggle variant="icon" icon={<SpeakerHigh size={24} weight="bold" />} checked={settings.sfx} onChange={(v) => setSetting('sfx', v)} label="효과음" />
          <Toggle variant="icon" icon={<Vibrate size={24} weight="bold" />} checked={settings.vibe} onChange={(v) => setSetting('vibe', v)} label="진동" />
        </Row>
        <Cap>ListRow</Cap>
        <div className="rounded-2xl border-2 border-hv-line bg-hv-card">
          <ListRow icon={<MusicNotes size={20} weight="bold" />} label="배경 음악" sub="앱이 켜져 있는 동안" right={<Toggle checked={settings.music} onChange={(v) => setSetting('music', v)} />} />
          <div className="mx-3 h-px bg-hv-line-2" />
          <ListRow icon={<Trophy size={20} weight="bold" />} label="업적" sub="누를 수 있는 행" onClick={() => {}} right={<Badge inline count={2} />} />
        </div>
      </Section>

      <Section title="ProgressBar · EmptyState · StampBadge">
        <ProgressBar value={progress} label={`${Math.round(progress * 100)}%`} />
        <Row className="mt-2">
          <Button size="sm" variant="secondary" onClick={() => setProgress((p) => Math.max(0, p - 0.2))}>-20%</Button>
          <Button size="sm" onClick={() => setProgress((p) => Math.min(1, p + 0.2))}>+20%</Button>
        </Row>
        <ProgressBar value={0.7} tone="good" height="h-3" className="mt-3" />
        <ProgressBar value={0.5} tone="carrot" height="h-3" className="mt-3" />
        <Cap>StampBadge</Cap>
        <Row>
          <StampBadge level={4} />
          <StampBadge label="정답!" tone="good" />
          <StampBadge label="오답!" tone="red" size={72} />
          <StampBadge level={9} tone="pink" size={64} sub="기억왕" />
        </Row>
        <Cap>EmptyState</Cap>
        <EmptyState icon={<Tray size={32} weight="bold" />} title="아직 단어장이 없어요" desc="서점에서 단어장을 담아 오면 여기에 나타나요." action={<Button size="sm">서점 가기</Button>} />
      </Section>

      <Section title="Modal">
        <Row>
          <Button onClick={() => setModal('pop')}>팝 모달</Button>
          <Button variant="secondary" onClick={() => setModal('fade')}>이벤트 모달</Button>
        </Row>
        <Modal open={modal === 'pop'} onClose={() => setModal(null)} title="게임 방법"
          footer={<><Button block onClick={() => setModal('over')}>모달 위 모달</Button><Button block variant="secondary" onClick={() => setModal(null)}>알겠어요!</Button></>}>
          딤은 즉시, 팝은 scale 0.75 → 1.04 → 1 (170ms). 닫히면 바로 사라져요.
        </Modal>
        <Modal open={modal === 'over'} onClose={() => setModal('pop')} title="위에 뜬 모달">딤이 한 겹 더 깔려요.</Modal>
        <Modal open={modal === 'fade'} onClose={() => setModal(null)} motion="fade" title="새 이벤트" footer={<Button block onClick={() => setModal(null)}>받기</Button>}>
          scale 0.85 → 1 + 페이드 (150ms)
        </Modal>
      </Section>

      <Section title="오버레이 시스템 (스택 · 뒤로가기로 닫힘)">
        <Row>
          <Button size="sm" onClick={() => ov.openModal(<p>모달 위에 모달이 쌓여요.</p>, { title: '스택 모달' })}>모달</Button>
          <Button size="sm" variant="secondary" onClick={() => ov.openSheet(({ close }) => (
            <div><p>손잡이를 잡고 아래로 끌면 닫혀요.</p><div className="mt-4 flex gap-2"><Button size="sm" onClick={() => ov.openModal('시트 위 모달', { title: '위에 모달' })}>모달 열기</Button><Button size="sm" variant="secondary" onClick={close}>닫기</Button></div></div>
          ), { title: '바텀시트' })}>바텀시트</Button>
          <Button size="sm" onClick={() => ov.openFullSheet(<p className="pt-2">오른쪽에서 밀려 들어오는 풀시트예요.</p>, { title: '풀시트' })}>풀시트(오른쪽)</Button>
          <Button size="sm" variant="secondary" onClick={() => ov.openFullSheet(<p className="pt-2">아래에서 올라오는 풀시트예요.</p>, { title: '풀시트', from: 'bottom' })}>풀시트(아래)</Button>
          <Button size="sm" onClick={() => ov.toast('토스트예요')}>토스트</Button>
        </Row>
        <Cap>개발 플래그: 로그인 후 /v2 로 보냄 (현재 {localStorage.getItem('hv2') === '1' ? '켜짐' : '꺼짐'})</Cap>
        <Row>
          <Button size="sm" variant="secondary" onClick={() => { localStorage.removeItem('hv2'); navigate('/home') }}>v2 진입 끄기</Button>
          <Button size="sm" onClick={() => navigate('/v2')}>/v2 홈으로</Button>
        </Row>
      </Section>

      <Section title="소리 · 진동 · BGM">
        <Cap>효과음(소리+진동 같이) — 설정 토글이 꺼져 있으면 해당 항목은 나지 않음</Cap>
        <Row>
          <Button size="sm" onClick={() => {}}>톡(탭)</Button>
          <Button size="sm" onClick={() => { sfx.correct(); vibe.correct() }}>정답</Button>
          <Button size="sm" variant="secondary" onClick={() => { sfx.wrong(); vibe.wrong() }}>오답</Button>
          <Button size="sm" onClick={() => feel.reward()}>보상</Button>
          <Button size="sm" onClick={() => { sfx.levelup(); vibe.levelup() }}>레벨업</Button>
          <Button size="sm" variant="secondary" onClick={() => sfx.modalOpen()}>모달 열림</Button>
        </Row>
        <Cap>콤보 단계 {combo}</Cap>
        <Row>
          <Button size="sm" variant="secondary" onClick={() => setCombo((c) => Math.max(1, c - 1))}>-</Button>
          <Button size="sm" onClick={() => feel.combo(combo)}>콤보 재생</Button>
          <Button size="sm" variant="secondary" onClick={() => setCombo((c) => Math.min(10, c + 1))}>+</Button>
          <Button size="sm" variant="secondary" onClick={() => vibe.burst()}>큰 터짐 진동</Button>
          <Button size="sm" variant="secondary" onClick={() => vibe.stamp()}>도장 진동</Button>
        </Row>
        <Cap>BGM (싱글턴 — 이 페이지 밖으로 나가도 끊기지 않음)</Cap>
        <Row>
          <Button size="sm" onClick={() => { unlockAudio(); bgm.start() }}>재생</Button>
          <Button size="sm" variant="secondary" onClick={() => bgm.stop()}>정지</Button>
        </Row>
      </Section>

      <Section title="카운트업 · 날아가는 보상">
        <Row>
          <Pill tone="plain"><span className="text-[12px] text-hv-ink-2">점수</span><span className="font-hv text-[20px] text-hv-carrot">+{shownScore}</span></Pill>
          <Button size="sm" onClick={() => setScore((s) => s + 120)}>+120 카운트업</Button>
          <Button size="sm" variant="secondary" onClick={() => setScore(0)}>0 으로</Button>
        </Row>
        <Row className="mt-4 justify-between">
          <div ref={flyBtn} className="inline-block">
            <Button onClick={startFly} icon={<Carrot size={20} weight="fill" />}>보석 3개 받기</Button>
          </div>
          <motion.div key={bounceKey} {...(bounceKey ? bounceArrive : {})} ref={gemRef} className="inline-block">
            <Pill tone="pink" icon={<Diamond size={18} weight="fill" className="text-hv-icon" />}>{shownGems}</Pill>
          </motion.div>
        </Row>
        {fly && (
          <FlyToTarget from={fly.from} to={fly.to} count={3} onDone={() => setFly(null)}
            onArrive={() => { setGems((g) => g + 1); setBounceKey((k) => k + 1); feel.reward() }}>
            <Diamond size={40} weight="fill" className="text-hv-pink-edge drop-shadow" />
          </FlyToTarget>
        )}
      </Section>
    </div>
  )
}

function PressCounter() {
  const [n, setN] = useState(0)
  return (
    <Row>
      <Button size="lg" onClick={() => setN((x) => x + 1)}>눌러 보기</Button>
      <span className="font-hv text-[22px] text-hv-carrot">{n}</span>
    </Row>
  )
}
