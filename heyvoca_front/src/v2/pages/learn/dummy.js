// 학습 화면 더미 단어 — 더미 모드(?mock=…)에서만 쓴다. 실제는 POST /v2/study/sessions 의 words.
// 단어 모양은 서버(services/v2/learn_words.py)와 같다:
//   { id, word, reading?, ipa, pos, meaning, language, distractors?, ex: { en, ko, enChunks, koChunks, enExtra, koExtra } }

const W = {
  happy: { word: 'happy', ipa: '/ˈhæpi/', pos: '형용사', meaning: '행복한, 기쁜',
    ex: { en: 'I am happy to see you.', ko: '너를 만나서 행복해.', enChunks: ['I am happy', 'to see', 'you.'], koChunks: ['너를', '만나서', '행복해.'], enExtra: ['sad'], koExtra: ['슬퍼.'] } },
  family: { word: 'family', ipa: '/ˈfæməli/', pos: '명사', meaning: '가족',
    ex: { en: 'My family lives in Seoul.', ko: '우리 가족은 서울에 산다.', enChunks: ['My family', 'lives', 'in Seoul.'], koChunks: ['우리 가족은', '서울에', '산다.'], enExtra: ['works'], koExtra: ['부산에'] } },
  window: { word: 'window', ipa: '/ˈwɪndoʊ/', pos: '명사', meaning: '창문',
    ex: { en: 'Please open the window.', ko: '창문 좀 열어 주세요.', enChunks: ['Please', 'open', 'the window.'], koChunks: ['창문 좀', '열어', '주세요.'], enExtra: ['close'], koExtra: ['닫아'] } },
  early: { word: 'early', ipa: '/ˈɜːrli/', pos: '부사', meaning: '일찍, 이른',
    ex: { en: 'I wake up early every day.', ko: '나는 매일 일찍 일어난다.', enChunks: ['I wake up', 'early', 'every day.'], koChunks: ['나는', '매일', '일찍', '일어난다.'], enExtra: ['late'], koExtra: ['늦게'] } },
  kitchen: { word: 'kitchen', ipa: '/ˈkɪtʃɪn/', pos: '명사', meaning: '부엌',
    ex: { en: 'Mom is cooking in the kitchen.', ko: '엄마가 부엌에서 요리하고 계신다.', enChunks: ['Mom is cooking', 'in', 'the kitchen.'], koChunks: ['엄마가', '부엌에서', '요리하고 계신다.'], enExtra: ['bedroom.'], koExtra: ['방에서'] } },
  weather: { word: 'weather', ipa: '/ˈweðər/', pos: '명사', meaning: '날씨',
    ex: { en: 'The weather is nice today.', ko: '오늘 날씨가 좋다.', enChunks: ['The weather', 'is nice', 'today.'], koChunks: ['오늘', '날씨가', '좋다.'], enExtra: ['bad'], koExtra: ['나쁘다.'] } },
  answer: { word: 'answer', ipa: '/ˈænsər/', pos: '동사', meaning: '대답하다',
    ex: { en: 'Please answer the question.', ko: '질문에 대답해 주세요.', enChunks: ['Please', 'answer', 'the question.'], koChunks: ['질문에', '대답해', '주세요.'], enExtra: ['ask'], koExtra: ['물어'] } },
  travel: { word: 'travel', ipa: '/ˈtrævl/', pos: '동사', meaning: '여행하다',
    ex: { en: 'We travel by train.', ko: '우리는 기차로 여행한다.', enChunks: ['We', 'travel', 'by train.'], koChunks: ['우리는', '기차로', '여행한다.'], enExtra: ['bus.'], koExtra: ['버스로'] } },
  remember: { word: 'remember', ipa: '/rɪˈmembər/', pos: '동사', meaning: '기억하다',
    ex: { en: 'I remember your name.', ko: '나는 네 이름을 기억해.', enChunks: ['I', 'remember', 'your name.'], koChunks: ['나는', '네 이름을', '기억해.'], enExtra: ['forget'], koExtra: ['잊었어.'] } },
  borrow: { word: 'borrow', ipa: '/ˈbɑːroʊ/', pos: '동사', meaning: '빌리다',
    ex: { en: 'Can I borrow your pen?', ko: '네 펜 좀 빌려도 될까?', enChunks: ['Can I', 'borrow', 'your pen?'], koChunks: ['네 펜 좀', '빌려도', '될까?'], enExtra: ['buy'], koExtra: ['사도'] } },
  decide: { word: 'decide', ipa: '/dɪˈsaɪd/', pos: '동사', meaning: '결정하다',
    ex: { en: 'I decided to study English.', ko: '나는 영어를 공부하기로 결정했다.', enChunks: ['I decided', 'to study', 'English.'], koChunks: ['나는', '영어를', '공부하기로', '결정했다.'], enExtra: ['math.'], koExtra: ['포기했다.'] } },
  invite: { word: 'invite', ipa: '/ɪnˈvaɪt/', pos: '동사', meaning: '초대하다',
    ex: { en: 'She invited me to her party.', ko: '그녀가 나를 파티에 초대했다.', enChunks: ['She invited me', 'to', 'her party.'], koChunks: ['그녀가', '나를', '파티에', '초대했다.'], enExtra: ['school.'], koExtra: ['학교에'] } },
  library: { word: 'library', ipa: '/ˈlaɪbreri/', pos: '명사', meaning: '도서관',
    ex: { en: 'I read books at the library.', ko: '나는 도서관에서 책을 읽는다.', enChunks: ['I read books', 'at', 'the library.'], koChunks: ['나는', '도서관에서', '책을', '읽는다.'], enExtra: ['park.'], koExtra: ['공원에서'] } },
  hungry: { word: 'hungry', ipa: '/ˈhʌŋɡri/', pos: '형용사', meaning: '배고픈',
    ex: { en: 'I am very hungry now.', ko: '나는 지금 무척 배고프다.', enChunks: ['I am', 'very hungry', 'now.'], koChunks: ['나는', '지금', '무척', '배고프다.'], enExtra: ['full'], koExtra: ['졸리다.'] } },
  carry: { word: 'carry', ipa: '/ˈkæri/', pos: '동사', meaning: '나르다, 들고 가다',
    ex: { en: 'Can you carry this box?', ko: '이 상자 좀 들어 줄 수 있니?', enChunks: ['Can you', 'carry', 'this box?'], koChunks: ['이 상자 좀', '들어', '줄 수 있니?'], enExtra: ['open'], koExtra: ['열어'] } },
  apple: { word: 'apple', ipa: '/ˈæpl/', pos: '명사', meaning: '사과',
    ex: { en: 'I eat an apple every morning.', ko: '나는 매일 아침 사과를 먹는다.', enChunks: ['I eat', 'an apple', 'every morning.'], koChunks: ['나는', '매일 아침', '사과를', '먹는다.'], enExtra: ['night.'], koExtra: ['저녁'] } },
  angry: { word: 'angry', ipa: '/ˈæŋɡri/', pos: '형용사', meaning: '화난' },
  tired: { word: 'tired', ipa: '/ˈtaɪərd/', pos: '형용사', meaning: '피곤한' },
  busy: { word: 'busy', ipa: '/ˈbɪzi/', pos: '형용사', meaning: '바쁜' },
  quiet: { word: 'quiet', ipa: '/ˈkwaɪət/', pos: '형용사', meaning: '조용한' },
  bright: { word: 'bright', ipa: '/braɪt/', pos: '형용사', meaning: '밝은' },
  dangerous: { word: 'dangerous', ipa: '/ˈdeɪndʒərəs/', pos: '형용사', meaning: '위험한' },
}
Object.entries(W).forEach(([k, w]) => { w.id = k; w.language = 'en' })
export const WORDS = W

const pick = (keys) => keys.map((k) => W[k])
// 단어 학습 10개 · 신규 단어 5개(더미)
export const DUMMY_REVIEW = pick(['happy', 'family', 'window', 'kitchen', 'weather', 'apple', 'early', 'answer', 'travel', 'remember'])
export const DUMMY_NEW = pick(['decide', 'invite', 'library', 'hungry', 'carry'])
// 사지선다 보기용 다른 단어
export const DUMMY_POOL = Object.values(W)
