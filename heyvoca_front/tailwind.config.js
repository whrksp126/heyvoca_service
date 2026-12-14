/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class', // class 기반 다크모드 활성화
  content: ['./src/**/*.{js,jsx,ts,tsx}'], // TailwindCSS 적용 경로 지정
  theme: {
    extend: {
      spacing: {
        'header': '55px',
        'bottom-nav': '60px',
      },
      height: {
        'header': '55px',
        'bottom-nav': '60px',
      },
      colors: {
        // v2(햄도쿠 스타일) 팔레트 — 정본 src/v2/styles/tokens.css (.hv-root 안에서만 값이 있음)
        hv: {
          bg: 'var(--hv-bg)', stamp: 'var(--hv-stamp)', sheet: 'var(--hv-sheet)',
          card: 'var(--hv-card)', 'card-2': 'var(--hv-card-2)',
          line: 'var(--hv-line)', 'line-2': 'var(--hv-line-2)',
          ink: 'var(--hv-ink)', 'ink-2': 'var(--hv-ink-2)', 'ink-3': 'var(--hv-ink-3)',
          icon: 'var(--hv-icon)', outline: 'var(--hv-outline)',
          dim: 'var(--hv-dim)', carrot: 'var(--hv-carrot)',
          good: 'var(--hv-good)', bad: 'var(--hv-bad)',
          pink: { face: 'var(--hv-pink-face)', hi: 'var(--hv-pink-hi)', edge: 'var(--hv-pink-edge)', base: 'var(--hv-pink-base)' },
          soft: { face: 'var(--hv-soft-face)', hi: 'var(--hv-soft-hi)', edge: 'var(--hv-soft-edge)', base: 'var(--hv-soft-base)' },
          'pink-card': 'var(--hv-pink-card)', 'lilac-card': 'var(--hv-lilac-card)', 'mint-card': 'var(--hv-mint-card)',
          'sky-card': 'var(--hv-sky-card)', 'peach-card': 'var(--hv-peach-card)',
        },
        primary: {
          main: {
            600: 'var(--primary-main-600)',
            500: 'var(--primary-main-500)',
            400: 'var(--primary-main-400)',
            300: 'var(--primary-main-300)',
            200: 'var(--primary-main-200)',
            100: 'var(--primary-main-100)',
            50: 'var(--primary-main-50)',
            dark: 'var(--primary-main-dark)',
          }
        },
        secondary: {
          blue: {
            600: 'var(--secondary-blue-600)',
            500: 'var(--secondary-blue-500)',
            400: 'var(--secondary-blue-400)',
            300: 'var(--secondary-blue-300)',
            200: 'var(--secondary-blue-200)',
            100: 'var(--secondary-blue-100)',
            50: 'var(--secondary-blue-50)',
            dark: 'var(--secondary-blue-dark)',
          },
          purple: {
            600: 'var(--secondary-purple-600)',
            500: 'var(--secondary-purple-500)',
            400: 'var(--secondary-purple-400)',
            300: 'var(--secondary-purple-300)',
            200: 'var(--secondary-purple-200)',
            100: 'var(--secondary-purple-100)',
            50: 'var(--secondary-purple-50)',
            dark: 'var(--secondary-purple-dark)',
          },
          yellow: {
            600: 'var(--secondary-yellow-600)',
            500: 'var(--secondary-yellow-500)',
            400: 'var(--secondary-yellow-400)',
            300: 'var(--secondary-yellow-300)',
            200: 'var(--secondary-yellow-200)',
            100: 'var(--secondary-yellow-100)',
            50: 'var(--secondary-yellow-50)',
            dark: 'var(--secondary-yellow-dark)',
          },
          mint: {
            600: 'var(--secondary-mint-600)',
            500: 'var(--secondary-mint-500)',
            400: 'var(--secondary-mint-400)',
            300: 'var(--secondary-mint-300)',
            200: 'var(--secondary-mint-200)',
            100: 'var(--secondary-mint-100)',
            50: 'var(--secondary-mint-50)',
            dark: 'var(--secondary-mint-dark)',
          },
        },
        status: {
          success: {
            600: 'var(--status-success-600)',
            500: 'var(--status-success-500)',
            400: 'var(--status-success-400)',
            300: 'var(--status-success-300)',
            200: 'var(--status-success-200)',
            100: 'var(--status-success-100)',
            50: 'var(--status-success-50)',
            dark: 'var(--status-success-dark)',
          },
          error: {
            600: 'var(--status-error-600)',
            500: 'var(--status-error-500)',
            400: 'var(--status-error-400)',
            300: 'var(--status-error-300)',
            200: 'var(--status-error-200)',
            100: 'var(--status-error-100)',
            50: 'var(--status-error-50)',
            dark: 'var(--status-error-dark)',
          }
        },
        layout: {
          black: 'var(--layout-black)',
          white: 'var(--layout-white)',
          gray: {
            500: 'var(--layout-gray-500)',
            400: 'var(--layout-gray-400)',
            300: 'var(--layout-gray-300)',
            200: 'var(--layout-gray-200)',
            100: 'var(--layout-gray-100)',
            50: 'var(--layout-gray-50)',
            dark: 'var(--layout-gray-dark)',
          }
        },
        border: {
          DEFAULT: '#dddddd',
          dark: '#222222'
        },
        // ── 당근 농장 V2 신규 토큰 (시안 13절) ────────────────────
        // 성장 단계. 예: text-crop-sprout / bg-crop-carrot
        // 코드의 leaf=기획안 새싹, 코드의 plant=기획안 이파리라는 이름 어긋남이 있어
        // V2 는 crop 네임스페이스에서만 시안 이름을 쓰고 MEMORY_STATE_* 는 그대로 둔다.
        crop: {
          seed: 'var(--crop-seed)',
          sprout: 'var(--crop-sprout)',
          leaf: 'var(--crop-leaf)',
          carrot: 'var(--crop-carrot)',
          golden: 'var(--crop-golden)',
        },
        // 건강 상태 6종. golden 만 신규, 나머지는 기존 토큰 재사용값이다.
        health: {
          fresh: 'var(--health-fresh)',
          thirsty: 'var(--health-thirsty)',
          wilted: 'var(--health-wilted)',
          critical: 'var(--health-critical)',
          rotten: 'var(--health-rotten)',
          golden: 'var(--health-golden)',
        },
        // 농장 자연색 8종. canvas/sky/ink/line 은 html.dark 에서 자동 전환된다.
        farm: {
          canvas: 'var(--farm-canvas)',
          ink: 'var(--farm-ink)',
          line: 'var(--farm-line)',
          sky: {
            100: 'var(--farm-sky-100)',
            200: 'var(--farm-sky-200)',
          },
          grass: {
            500: 'var(--farm-grass-500)',
            300: 'var(--farm-grass-300)',
          },
          soil: {
            400: 'var(--farm-soil-400)',
            600: 'var(--farm-soil-600)',
          },
        },
        // 연속 학습 1주 달력 색 — all/part 는 html.dark 에서 낮춘 톤으로 자동 전환된다.
        // 예: bg-streak-all / bg-streak-part
        streak: {
          all: 'var(--streak-all)',
          part: 'var(--streak-part)',
        },
      },
      fontFamily: {
        hv: ['Jua', 'M PLUS Rounded 1c', 'Hiragino Maru Gothic ProN', 'Hiragino Sans', 'Yu Gothic', 'Apple SD Gothic Neo', 'sans-serif'],
        sans: [
          'Pretendard Variable',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          'Roboto',
          'Helvetica Neue',
          'Segoe UI',
          'Apple SD Gothic Neo',
          'Noto Sans KR',
          'Malgun Gothic',
          'Noto Sans JP',
          'Hiragino Sans',
          'Yu Gothic',
          'sans-serif'
        ],
      },
      keyframes: {
        modalShow: {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' }
        }
      },
      animation: {
        'modal-show': 'modalShow 0.3s ease-out forwards'
      }
    },
  },
  plugins: [],
};
