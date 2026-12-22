import { openExternalUrl } from '../../../utils/osFunction'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useSettings } from '../../api'
import { saveSettings } from '../../api/settings'
import { Toggle } from '../common/Sheet'
import { useFeelSettings, setSetting, feel as fx } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import { WIDGET_KINDS, getWidgetKind } from '../../lib/widget'
import { DailyNewSheet, NotifySheet, ThemeSheet, AccountSheet, LabSheet, LangSheet, LANGS, Flag, WidgetSheet, LicenseSheet, NewOrderSheet, NEW_ORDERS, QuizSheet, QUIZ_DIRS } from './SettingSheets'
import { getNativeEnv } from '../../../utils/nativeBridge'
import tileMusic from '../../assets/hv/settings/tile_music@2x.webp'
import tileSpeaker from '../../assets/hv/settings/tile_speaker@2x.webp'
import tilePhone from '../../assets/hv/settings/tile_phone@2x.webp'
import sprout from '../../assets/hv/settings/sprout@2x.webp'
import gradcap from '../../assets/hv/settings/gradcap@2x.webp'
import sprigLeft from '../../assets/hv/settings/sprig_left@2x.webp'
import sprigRight from '../../assets/hv/settings/sprig_right@2x.webp'
import sceneProps from '../../assets/hv/settings/scene_props@2x.webp'
import groundEdge from '../../assets/hv/settings/ground_edge@2x.webp'
import groundTile from '../../assets/hv/settings/ground_tile@2x.webp'

const CARD = 'var(--c-FFFBF0,#FFFBF0)'
const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const HEAD = 'var(--c-FCEDCE,#FCEDCE)'
const LINE = 'var(--c-E6DCC9,#E6DCC9)'
const SUB = 'var(--c-8C7466,#8C7466)'
// 하단 땅은 그림(테마와 무관) — 땅 색·그 위 글자는 테마를 타지 않는 고정색
const SAND = '#F5CE93'
const THEME = { cream: '기본 크림', blossom: '봄 벚꽃', mint: '새싹 민트', sky: '맑은 하늘', night: '밤 농장' }

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

/** 크림 카드 — 테두리 + 아래 두께층(눌리지 않는 판) */
function Panel({ children, style }) {
  return (
    <div className="relative" style={{ paddingBottom: u(4), ...style }}>
      <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(16), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
      <div className="relative overflow-hidden" style={{ borderRadius: u(16), background: CARD, border: `${u(2)} solid ${EDGE}` }}>{children}</div>
    </div>
  )
}

/**
 * 효과음·배경음·진동 카드 — 카드 전체가 켜고 끄는 버튼.
 * 꺼짐: 그림을 흐리게(회색) + 대각선 취소선, 글자도 흐리게.
 */
function ToggleCard({ tile, label, on, onChange }) {
  const { pressed, handlers } = usePress(() => { onChange(!on); fx.toggle(!on) }, { minMs: 70, silent: true })
  const d = 4 // 눌림은 윗면만 내려가게(바깥 크기 고정)
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} {...handlers}
      className="relative block select-none touch-manipulation"
      style={{ width: u(106) }}>
      <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(d), borderRadius: u(16), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
      <span className="relative flex flex-col items-center" style={{ marginBottom: u(d), transform: `translateY(${pressed ? u(3) : 0})`, transition: 'transform 80ms', padding: `${u(14)} 0 ${u(12)}`, borderRadius: u(16), background: on ? CARD : 'var(--c-F4EEE5,#F4EEE5)', border: `${u(2)} solid ${EDGE}` }}>
        <span className="relative" style={{ width: u(46), height: u(46) }}>
          <Img src={tile} w={46} style={{ filter: on ? 'none' : 'grayscale(1) opacity(.45)', transition: 'filter .15s' }} />
          {!on && (
            <svg viewBox="0 0 46 46" aria-hidden className="absolute inset-0" style={{ width: u(46), height: u(46) }}>
              <path d="M7 7 L39 39" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="7" strokeLinecap="round" />
              <path d="M7 7 L39 39" stroke="var(--c-C0574A,#C0574A)" strokeWidth="3.6" strokeLinecap="round" />
            </svg>
          )}
        </span>
        <span className="whitespace-nowrap" style={{ marginTop: u(8), fontSize: u(15), color: on ? INK : 'var(--c-B3A497,#B3A497)' }}>{label}</span>
      </span>
    </button>
  )
}

/** 효과음·배경음·진동 세 카드 — 설정 화면과 학습 더보기에서 같이 쓴다. */
export function FeelToggles({ style }) {
  const feel = useFeelSettings()
  return (
    <div className="flex justify-center" style={{ gap: u(12), ...style }}>
      <ToggleCard tile={tileSpeaker} label="효과음" on={feel.sfx} onChange={(v) => setSetting('sfx', v)} />
      <ToggleCard tile={tileMusic} label="배경음" on={feel.music} onChange={(v) => setSetting('music', v)} />
      <ToggleCard tile={tilePhone} label="진동" on={feel.vibe} onChange={(v) => setSetting('vibe', v)} />
    </div>
  )
}

const Chevron = () => (
  <svg viewBox="0 0 10 16" aria-hidden style={{ width: u(8), height: u(13) }}>
    <path d="M2 2 L8 8 L2 14" stroke="var(--c-A8968A,#A8968A)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** 목록 한 줄 — 누르면 배경이 살짝 어두워진다 */
function Row({ title, sub, value, extra, onPress, last }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 80 })
  return (
    <button type="button" {...handlers} className="relative flex w-full select-none touch-manipulation items-center text-left"
      style={{ minHeight: u(sub ? 52 : 46), padding: `${u(6)} ${u(14)} ${u(6)} ${u(14)}`, background: pressed ? 'rgba(180,150,110,.12)' : 'transparent' }}>
      <span className="flex min-w-0 flex-1 flex-col" style={{ marginLeft: u(4) }}>
        <span style={{ fontSize: u(16.5), lineHeight: 1.2, color: INK }}>{title}</span>
        {sub && <span className="hv-body truncate" style={{ marginTop: u(2), fontSize: u(12), color: SUB }}>{sub}</span>}
      </span>
      <span className="hv-body flex shrink-0 items-center" style={{ gap: u(6), fontSize: u(15.5), color: 'var(--c-6E5A4E,#6E5A4E)' }}>
        {value}{extra}<Chevron />
      </span>
      {!last && <span aria-hidden className="absolute bottom-0" style={{ left: u(14), right: u(14), height: u(1.5), background: LINE }} />}
    </button>
  )
}

/** 스위치만 있는 줄 — 누르면 바로 켜고 끈다 */
function SwitchRow({ title, sub, on, onChange, last }) {
  return (
    <div className="relative flex w-full items-center" style={{ minHeight: u(sub ? 52 : 46), padding: `${u(6)} ${u(14)}` }}>
      <span className="flex min-w-0 flex-1 flex-col" style={{ marginLeft: u(4) }}>
        <span style={{ fontSize: u(16.5), lineHeight: 1.2, color: INK }}>{title}</span>
        {sub && <span className="hv-body truncate" style={{ marginTop: u(2), fontSize: u(12), color: SUB }}>{sub}</span>}
      </span>
      <Toggle on={on} onChange={onChange} label={title} />
      {!last && <span aria-hidden className="absolute bottom-0" style={{ left: u(14), right: u(14), height: u(1.5), background: LINE }} />}
    </div>
  )
}

function SectionHead({ title, right }) {
  return (
    <div className="flex items-center justify-between" style={{ height: u(34), padding: `0 ${u(14)}`, background: HEAD, borderBottom: `${u(1.5)} solid ${LINE}` }}>
      <span style={{ fontSize: u(16), color: INK }}>{title}</span>
      {right}
    </div>
  )
}

const GoogleG = () => (
  <svg viewBox="0 0 48 48" aria-hidden style={{ width: u(16), height: u(16) }}>
    <path fill="var(--c-EA4335,#EA4335)" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="var(--c-4285F4,#4285F4)" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="var(--c-FBBC05,#FBBC05)" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="var(--c-34A853,#34A853)" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
)

/** 학습 가이드 버튼 — 민트 판 + 양쪽 꽃 장식 */
function GuideButton({ onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  const d = 5
  return (
    <div className="relative" style={{ width: u(343) }}>
      <button type="button" aria-label="헤이보카 학습 가이드" {...handlers}
        className="relative block w-full select-none touch-manipulation"
        style={{ height: u(50) }}>
        <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(d), borderRadius: u(16), background: 'var(--c-A9CDB5,#A9CDB5)', border: `${u(2)} solid var(--c-8FB59C,#8FB59C)` }} />
        <span className="relative flex items-center justify-center"
          style={{ height: `calc(100% - ${u(d)})`, borderRadius: u(16), background: 'var(--c-D6EEDD,#D6EEDD)', border: `${u(2)} solid var(--c-93BBA0,#93BBA0)`, boxShadow: `inset 0 ${u(2)} 0 rgba(255,255,255,.6)`, gap: u(8), filter: pressed ? 'brightness(.95)' : 'none', transform: `translateY(${pressed ? u(4) : 0})`, transition: 'transform 80ms' }}>
          <Img src={gradcap} w={30} />
          <span style={{ fontSize: u(17), color: INK }}>헤이보카 학습 가이드 (튜토리얼)</span>
          <Img src={sprout} w={24} />
        </span>
      </button>
      <Img src={sprigLeft} w={30} className="absolute" style={{ left: u(4), bottom: u(-4) }} />
      <Img src={sprigRight} w={22} className="absolute" style={{ right: u(-2), top: u(-8) }} />
    </div>
  )
}

/**
 * 설정 풀시트 — 홈 우측 상단 설정 버튼으로 오른쪽에서 들어온다.
 * 효과음·배경음·진동은 기기 저장(lib/feel/settings), 나머지는 /v2/settings(지금은 더미).
 */
/** 앱이면 앱 버전, 웹이면 '웹' */
const appVersion = () => {
  const env = getNativeEnv()
  return env.isApp && env.version ? `v${env.version}${env.build ? ` (${env.build})` : ''}` : '웹 버전'
}

export default function SettingsPage({ close }) {
  const ov = useOverlay()
  const st = useSettings().data
  const sheet = (C, title) => () => ov.openSheet(({ close: c }) => <C close={c} />, { title, bare: true })
  const soon = (m = '곧 열려요') => () => ov.toast(m)

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      {/* 머리글 — 고정, 아래 내용만 스크롤 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} ${u(6)}` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22), color: INK }}>설정</h1>
        </div>
      </div>
      <div className="relative min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden">
      <div className="relative mx-auto flex min-h-full flex-col items-center">

        {/* 효과음·배경음·진동 */}
        <FeelToggles style={{ marginTop: u(16) }} />

        {/* 일반 */}
        <Panel style={{ width: u(343), marginTop: u(14) }}>
          <SectionHead title="일반" />
          <SwitchRow title="실전 예문 학습" sub="홈에 실전 예문 버튼을 보여 줘요" on={st?.study?.sentence === true} onChange={(v) => { saveSettings({ study: { sentence: v } }).catch(() => ov.toast('저장하지 못했어요')) }} />
          <Row title="학습 언어" value={LANGS.find((l) => l.id === (st?.learning_lang || 'en'))?.name || '영어'} extra={<Flag id={st?.learning_lang || 'en'} w={26} />} onPress={sheet(LangSheet, '학습 언어')} />
          <Row title="알림 설정" sub="학습 유도 알림 · 혜택 · 이벤트" value={st?.notify?.study || st?.notify?.marketing ? '켜짐' : '꺼짐'} onPress={sheet(NotifySheet, '알림 설정')} />
          <Row title="화면 테마" value={THEME[st?.theme] || '기본 크림'} onPress={sheet(ThemeSheet, '화면 테마')} />
          <Row title="홈 화면 위젯" value={WIDGET_KINDS.find((w) => w.id === getWidgetKind())?.name} onPress={sheet(WidgetSheet, '홈 화면 위젯')} last />
        </Panel>

        {/* 학습 — 신규 단어 학습 · 단어 학습 설정을 한 판에 */}
        <Panel style={{ width: u(343), marginTop: u(12) }}>
          <SectionHead title="학습" />
          <Row title="신규 학습 단어 개수" value={`하루 ${st?.daily_new ?? 5}개`} onPress={sheet(DailyNewSheet, '신규 학습 단어 개수')} />
          <Row title="새 단어 순서" value={NEW_ORDERS.find((o) => o.id === (st?.study?.new_order || 'random'))?.short} onPress={sheet(NewOrderSheet, '새 단어 고르는 순서')} />
          <Row title="단어 학습 문제 유형" sub={`듣기 문제 ${st?.study?.quiz_listen === false ? '꺼짐' : '켜짐'} · 자동 읽기 ${st?.study?.auto_speak === false ? '꺼짐' : '켜짐'}`}
            value={QUIZ_DIRS.find((o) => o.id === (st?.study?.quiz_dir || 'mix'))?.short} onPress={sheet(QuizSheet, '문제 유형')} last />
        </Panel>

        {/* 실험실 — 먼저 떠올려 보기 */}
        <Panel style={{ width: u(343), marginTop: u(12) }}>
          <SectionHead title="실험실" />
          <Row title="먼저 떠올려 보기" sub="보기를 보기 전에 답을 먼저 떠올려 봐요" value={st?.lab?.recall_first ? '켜짐' : '꺼짐'} onPress={sheet(LabSheet, '실험실')} last />
        </Panel>

        {/* 계정 */}
        <Panel style={{ width: u(343), marginTop: u(12) }}>
          <SectionHead title="계정" />
          <Row title="진행 상황 저장"
            value={st?.account?.linked ? `${st?.account?.provider === 'apple' ? 'Apple' : 'Google'} 연동됨` : '연동 안 됨'}
            extra={st?.account?.provider === 'google' && st?.account?.linked ? <GoogleG /> : null}
            onPress={sheet(AccountSheet, '계정')} last />
        </Panel>

        {/* 기타 */}
        <Panel style={{ width: u(343), marginTop: u(12) }}>
          <SectionHead title="기타" />
          <Row title="라이선스" sub="소리·글꼴·사전 데이터·오픈소스 출처" onPress={sheet(LicenseSheet, '라이선스')} last />
        </Panel>

        <div style={{ marginTop: u(16) }}><GuideButton onPress={soon('학습 가이드는 곧 열려요')} /></div>

        <div className="flex-1" style={{ minHeight: u(6) }} />

        {/* 하단 농장 — 레이어: 소품(캐릭터·텃밭·우체통) / 땅 가장자리 띠(가로 반복) / 땅 무늬(타일 반복) */}
        <div className="relative w-full" style={{ marginTop: u(0) }}>
          <div className="relative z-[1] mx-auto" style={{ width: u(370), marginBottom: u(-40) }}>
            <Img src={sceneProps} w={370} className="block" />
            <span className="absolute text-center" style={{ left: u(5), width: u(64), top: u(38), fontSize: u(9.5), lineHeight: 1.25, color: '#6A4430' }}>
              여기는<br />보카 농장
            </span>
          </div>
          <div aria-hidden style={{ height: u(34), backgroundImage: `url(${groundEdge})`, backgroundRepeat: 'repeat-x', backgroundSize: `auto ${u(34)}`, backgroundPosition: 'center bottom' }} />
          <div className="relative flex flex-col items-center"
            style={{ backgroundColor: SAND, backgroundImage: `url(${groundTile})`, backgroundRepeat: 'repeat', backgroundSize: `${u(300)} auto`, backgroundPosition: 'center top', paddingTop: u(10), paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(14)})` }}>
            <div className="hv-body flex items-center" style={{ gap: u(10), fontSize: u(14.5), fontWeight: 500, color: '#5B4338' }}>
              <button type="button" onClick={() => openExternalUrl('mailto:ceo@ghmate.com?subject=%5B%ED%97%A4%EC%9D%B4%EB%B3%B4%EC%B9%B4%5D%20%EB%AC%B8%EC%9D%98')}>고객지원</button>
              <span style={{ color: '#B8976A' }}>|</span>
              <button type="button" onClick={() => openExternalUrl('https://heyvoca.ghmate.com/privacy-policy')}>개인정보처리방침</button>
              <span style={{ color: '#B8976A' }}>|</span>
              <button type="button" onClick={() => openExternalUrl('https://heyvoca.ghmate.com/terms-of-service')}>이용약관</button>
            </div>
            <span className="hv-body" style={{ marginTop: u(4), fontSize: u(13.5), color: '#6E5546' }}>{appVersion()}</span>
          </div>
        </div>
      </div>
      </div>
    </div>
  )
}
