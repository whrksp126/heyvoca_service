"""
해커스 토익 기출 보카 120권(toeic_clean.json) → 사전 보강 + 서점 단어장 120권 (작업 #30).
import_bimil_voca.py 와 같은 구조·DB 처리. 표제어·순서·뜻·품사는 사람이 확정한 값 그대로 쓴다.

데이터 폴더(--data): toeic_clean.json(입력), zipf.json(선택, {word: zipf|null}),
  plan.json / batches/in|out|final / new_tilde_meanings.json / new_example_ids.json

단계:
  prep   : voca·뜻 매칭, 옛 해커스 단어장 예문 자동 재사용(auto_ex), 나머지 batches/in/bNN.json (DB 변경 없음)
  apply  : 기본 dry-run(롤백), --apply 일 때만 커밋. 재실행 안전.
           서점 단어장은 (book_nm, source) 로 찾는다. 끝에 옛 해커스 서점 단어장(bookstore 96~215)만 hide='Y'.
           옛 admin_voca_book/map 행은 삭제하지 않는다.
  --skip-missing-examples : final 결과 없는 항목은 예문 없이 진행(개발 검증용, 커밋과 함께 쓰면 거부)

사용법(stdin 실행):
  docker exec -i -w /app heyvoca_back_local python3 - prep  --data /tmp/hackers < scripts/import_hackers_toeic.py
  docker exec -i -w /app heyvoca_back_local python3 - apply --data /tmp/hackers [--apply] < scripts/import_hackers_toeic.py
"""

import argparse
import glob
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime

sys.path.insert(0, '/app')

from sqlalchemy import text  # noqa: E402

from app import create_app, db  # noqa: E402
from app.services.sentence_puzzle import sentence_hash  # noqa: E402

BOOK_SOURCE = '해커스 토익 기출 보카'
OLD_SOURCE = '해커스 토익 기초 보카'
OLD_STORE_RANGE = (96, 215)
KIND_COLOR = {
    'basic': {"main": "#5CD97C", "sub": "#5CD97C4d", "background": "#EFFFEE"},
    'core': {"main": "#FFB85C", "sub": "#FFB85C4d", "background": "#FFF7EF"},
    's800': {"main": "#6B8AFF", "sub": "#6B8AFF4d", "background": "#EFF2FF"},
    's900': {"main": "#FF70D4", "sub": "#FF70D44d", "background": "#FFEEFA"},
}
EXAMPLES_PER_ITEM = 2
BATCH_SIZE = 50
TAG_OPEN = '<strong class="target-word">'
TAG_CLOSE = '</strong>'
CEFR_BY_ZIPF = [(4.75, 'A1'), (4.3, 'A2'), (3.9, 'B1'), (3.47, 'B2'), (3.03, 'C1'), (-99, 'C2')]
WORD_ZIPF = {}

def norm_gloss(s):
    """뜻 비교용 정규화 — 공백·문장부호·물결표 제거."""
    return re.sub(r'[\s~.,·;:!?\'"]+', '', s or '')


def split_glosses(meaning):
    """'A, B / C' → ['A','B','C']. 괄호·대괄호 안의 쉼표·슬래시는 나누지 않는다.
    슬래시는 앞뒤 공백이 있는 ' / ' 만 구분자로 본다('응답/대응하다'는 한 뜻)."""
    out, buf, depth = [], '', 0
    i = 0
    while i < len(meaning):
        ch = meaning[i]
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if depth == 0 and (ch == ',' or meaning[i:i + 3] == ' / '):
            out.append(buf)
            buf = ''
            i += 3 if ch == ' ' else 1
            continue
        buf += ch
        i += 1
    out.append(buf)
    return [re.sub(r'\s+', ' ', g).strip() for g in out if g.strip()]


def phrase_pos(head, gloss):
    if head in PHRASE_NOUN:
        return 'NOUN'
    if head in PHRASE_ADJ:
        return 'ADJ'
    return 'VERB' if gloss.endswith('다') else 'ADV'


def has_placeholder(meaning, head):
    return '~' in meaning or bool(re.search(r'(^|[^A-Za-z])[AB]([^A-Za-z]|$)', meaning)) or '/' in meaning


_CONN = None   # heyvoca_dict 엔진 연결(raw SQL 은 RoutingSession 이 기본 바인드로 보내므로 직접 연결)


def q(sql, **kw):
    return _CONN.execute(text(sql), kw)


def find_voca(word):
    """표제어 매칭 — 대소문자 구분 일치 우선, 없으면 대소문자 무시 일치(사전은 2026-09 대소문자 병합으로
    'Mark'·'Lack' 처럼 대문자 표제 하나만 남은 단어가 있다)."""
    rows = q("SELECT id, word FROM voca WHERE word = :w", w=word).fetchall()
    exact = [r for r in rows if r[1] == word]
    pick = exact or rows
    return (pick[0][0], pick[0][1]) if pick else (None, None)


def load_meanings(voca_id):
    return [dict(id=r[0], meaning=r[1], pos=r[2]) for r in q(
        "SELECT m.id, m.meaning, m.pos FROM voca_meaning m JOIN voca_meaning_map mm ON mm.meaning_id = m.id "
        "WHERE mm.voca_id = :v ORDER BY m.id", v=voca_id)]


def load_candidates(voca_id, limit=6):
    rows = q(
        "SELECT e.id, e.exam_en, e.exam_ko, p.skip_reason, m.cefr FROM voca_example e "
        "JOIN voca_example_map x ON x.example_id = e.id "
        "JOIN voca_example_puzzle p ON p.example_id = e.id "
        "LEFT JOIN voca_example_meta m ON m.example_id = e.id "
        "WHERE x.voca_id = :v AND e.exam_en LIKE :t AND e.exam_ko LIKE :t ORDER BY e.id",
        v=voca_id, t=f'%{TAG_OPEN}%').fetchall()
    out = []
    for eid, en, ko, skip, cefr in rows:
        if skip is not None or en.count(TAG_OPEN) != 1 or ko.count(TAG_OPEN) != 1:
            continue
        n = len(re.sub(r'<[^>]+>', '', en).split())
        if not 5 <= n <= 18:
            continue
        out.append({'id': eid, 'en': to_brackets(en), 'ko': to_brackets(ko), 'cefr': cefr})
    # 토익 단어장에 어울리는 길이(8~14단어)를 앞으로
    out.sort(key=lambda c: (0 if 8 <= len(c['en'].split()) <= 14 else 1, c['id']))
    return out[:limit]


def to_brackets(s):
    return re.sub(r'<strong class="target-word">(.*?)</strong>', r'[[\1]]', s)


def matched_gloss(voca_meanings, gloss):
    k = norm_gloss(gloss['meaning'])
    same = [m for m in voca_meanings if norm_gloss(m['meaning']) == k]
    for m in same:
        if m['pos'] == gloss['pos']:
            return m['id']
    for m in same:
        if m['pos'] in (None, 'X') or gloss['pos'] in ('ADV', 'ADJ', 'VERB', 'NOUN') and len(same) == 1:
            return m['id']
    return None



# ---------------------------------------------------------------- prep
def build_items(data):
    d = json.load(open(os.path.join(data, 'toeic_clean.json'), encoding='utf-8'))
    items = []
    for bk in d['books']:
        for no, w in enumerate(bk['words'], 1):
            glosses = []
            for s in w['senses']:
                for m in s['meanings']:
                    glosses.append({'pos': s['pos'] or 'X', 'meaning': m})
            items.append({
                'key': f"{bk['kind']}{bk['day']:02d}-{no:02d}", 'kind': bk['kind'], 'day': bk['day'], 'no': no,
                'book_name': bk['bookstore_name'], 'word': w['word'], 'src_no': w.get('no'),
                'pdf_page': w.get('pdf_page'),
                'item_kind': 'collocation' if ' ' in w['word'] else 'word',
                'pdf_senses': w['senses'], 'glosses': glosses,
            })
    return items


def old_book_examples(book_name, voca_id, cache):
    """옛 해커스 단어장(같은 이름)에서 같은 voca 의 예문 id(ord 순, 최대 2개). 연결 0개면 []."""
    if book_name not in cache:
        cache[book_name] = q("SELECT id FROM admin_voca_book WHERE book_nm = :n AND source = :s",
                             n=book_name, s=OLD_SOURCE).scalar()
    bid = cache[book_name]
    if not bid:
        return []
    return [r[0] for r in q(
        "SELECT x.example_id FROM admin_voca_book_map m JOIN admin_voca_book_map_example x ON x.map_id = m.id "
        "WHERE m.book_id = :b AND m.voca_id = :v ORDER BY m.id, x.ord LIMIT :n",
        b=bid, v=voca_id, n=EXAMPLES_PER_ITEM).fetchall()]


def cmd_prep(data):
    items = build_items(data)
    stats = Counter()
    cache, new_words = {}, {}
    for it in items:
        vid, vword = find_voca(it['word'])
        it['voca_id'], it['voca_word'] = vid, vword
        stats['voca_existing' if vid else 'voca_new'] += 1
        if vid and vword != it['word']:
            stats['voca_case_diff'] += 1
        if not vid:
            new_words[it['word']] = None
        vm = load_meanings(vid) if vid else []
        for g in it['glosses']:
            g['meaning_id'] = matched_gloss(vm, g)
            stats['gloss_reuse' if g['meaning_id'] else 'gloss_new'] += 1
        it['auto_ex'] = old_book_examples(it['book_name'], vid, cache) if vid else []
        if it['auto_ex']:
            stats['auto_ex_items'] += 1
            it['candidates'] = []
        else:
            it['candidates'] = load_candidates(vid) if vid else []
    json.dump(items, open(os.path.join(data, 'plan.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    todo = [it for it in items if not it['auto_ex']]
    bdir = os.path.join(data, 'batches', 'in')
    os.makedirs(bdir, exist_ok=True)
    for i in range(0, len(todo), BATCH_SIZE):
        batch = [{
            'key': it['key'], 'word': it['word'], 'kind': it['item_kind'],
            'meanings': [f"({g['pos']}) {g['meaning']}" for g in it['glosses']],
            'candidates': [{'id': c['id'], 'en': c['en'], 'ko': c['ko']} for c in it['candidates']],
        } for it in todo[i:i + BATCH_SIZE]]
        json.dump(batch, open(os.path.join(bdir, f'b{i // BATCH_SIZE:02d}.json'), 'w', encoding='utf-8'),
                  ensure_ascii=False, indent=1)
    stats['items'] = len(items)
    stats['batch_items'] = len(todo)
    stats['batch_files'] = (len(todo) + BATCH_SIZE - 1) // BATCH_SIZE
    stats['batch_with_candidates'] = sum(1 for it in todo if it['candidates'])
    stats['voca_new_unique'] = len(new_words)
    print(json.dumps(stats, ensure_ascii=False))
    singles = sorted(w for w in new_words if ' ' not in w)
    print('신규 단일어', len(singles), singles)
    case = [(it['key'], it['word'], it['voca_word']) for it in items if it['voca_id'] and it['voca_word'] != it['word']]
    print('대소문자 다른 매칭:', case)


# ---------------------------------------------------------------- apply
PUNCT_EDGE = re.compile(r"^[^\w']+|[^\w']+$")


def tokens_of(en_br):
    """[[ ]] 표시 영어 → (tokens, target_idx). 문장부호 제거·원문 대소문자 유지
    (db/local-puzzle-work/tok_build.py 와 같은 규칙)."""
    marked = re.sub(r'\[\[(.*?)\]\]', lambda m: ' \x01' + m.group(1).replace(' ', ' \x01') + ' ', en_br)
    out, tgt = [], []
    for raw in marked.split():
        is_t = raw.startswith('\x01')
        raw = raw.lstrip('\x01')
        w = PUNCT_EDGE.sub('', raw)
        if not w:
            continue
        if is_t:
            tgt.append(len(out))
        out.append(w)
    return out, tgt


def to_tags(s):
    return re.sub(r'\[\[(.*?)\]\]', lambda m: TAG_OPEN + m.group(1) + TAG_CLOSE, s)


def load_outputs(data):
    res = {}
    for f in sorted(glob.glob(os.path.join(data, 'batches', 'final', 'b*.json'))):
        for r in json.load(open(f, encoding='utf-8')):
            res[r['key']] = r
    return res


def ensure_voca(it, now, stats):
    if it.get('voca_id'):
        return it['voca_id']
    vid, _ = find_voca(it['word'])
    if vid:
        return vid
    single = ' ' not in it['word']
    q("INSERT INTO voca (word, pronunciation, verb_forms, level, is_active) VALUES (:w, NULL, NULL, NULL, 1)",
      w=it['word'])
    vid = q("SELECT LAST_INSERT_ID()").scalar()
    stats['voca_insert'] += 1
    if single:
        zipf = WORD_ZIPF.get(it['word'])
        cefr = next(c for t, c in CEFR_BY_ZIPF if zipf >= t) if zipf else 'C2'
        q("INSERT INTO voca_label (voca_id, cefr, cefr_source, freq_zipf, pos, pos_wordnet, lemma, sense_count, updated_at) "
          "VALUES (:v, :c, :s, :z, :pos, NULL, :l, :n, :t)",
          v=vid, c=cefr, s='freq-est' if zipf else 'no-freq', z=zipf, pos=it['glosses'][0]['pos'],
          l=it['word'], n=len(it['pdf_senses']), t=now)
        stats['voca_label_insert'] += 1
    return vid


def ensure_meaning(vid, g, stats, tilde, it):
    if g.get('meaning_id'):
        return g['meaning_id']
    mid = matched_gloss(load_meanings(vid), g)
    if mid:
        return mid
    q("INSERT INTO voca_meaning (meaning, pos) VALUES (:m, :p)", m=g['meaning'], p=g['pos'])
    mid = q("SELECT LAST_INSERT_ID()").scalar()
    q("INSERT INTO voca_meaning_map (voca_id, meaning_id) VALUES (:v, :m)", v=vid, m=mid)
    stats['meaning_insert'] += 1
    if has_placeholder(g['meaning'], it['word']):
        tilde.append({'meaning_id': mid, 'word': it['word'], 'pos': g['pos'], 'meaning': g['meaning']})
    # 유사 뜻 개념 그룹 1단계 규칙(정규화 동일 문자열): 같은 문자열 뜻이 속한 그룹에 붙인다
    k = norm_gloss(g['meaning'])
    if len(k) >= 2:
        cids = [r[0] for r in q(
            "SELECT DISTINCT c.concept_id FROM voca_meaning m JOIN voca_meaning_concept c ON c.meaning_id = m.id "
            "WHERE m.meaning = :m AND m.id <> :id", m=g['meaning'], id=mid)]
        for cid in cids:
            q("INSERT IGNORE INTO voca_meaning_concept (meaning_id, concept_id) VALUES (:m, :c)", m=mid, c=cid)
        stats['concept_link' if cids else 'concept_none'] += 1
    return mid


def ensure_example(vid, ex, stats, new_ids, now):
    en, ko = to_tags(ex['new'][0]), to_tags(ex['new'][1])
    row = q("SELECT e.id FROM voca_example e JOIN voca_example_map x ON x.example_id = e.id "
            "WHERE x.voca_id = :v AND e.exam_en = :en", v=vid, en=en).fetchone()
    if row:
        eid = row[0]
    else:
        q("INSERT INTO voca_example (exam_en, exam_ko) VALUES (:en, :ko)", en=en, ko=ko)
        eid = q("SELECT LAST_INSERT_ID()").scalar()
        q("INSERT INTO voca_example_map (voca_id, example_id) VALUES (:v, :e)", v=vid, e=eid)
        stats['example_insert'] += 1
    new_ids.append(eid)
    toks, tgt = tokens_of(ex['new'][0])
    exists = q("SELECT 1 FROM voca_example_puzzle WHERE example_id = :e", e=eid).fetchone()
    if not exists:
        q("INSERT INTO voca_example_puzzle (example_id, sentence_hash, tokens, target_idx, first_form, alt_orders, "
          "distractors, listen_distractors, skip_reason, updated_at) VALUES (:e, :h, :t, :ti, :f, :a, :d, :l, :s, :now)",
          e=eid, h=sentence_hash(en), t=json.dumps(toks, ensure_ascii=False), ti=json.dumps(tgt),
          f=ex.get('first') or (toks[0] if toks else None), a=json.dumps(ex.get('alt_orders') or [], ensure_ascii=False),
          d=json.dumps(ex.get('distractors') or [], ensure_ascii=False),
          l=json.dumps(ex.get('listen_distractors') or [], ensure_ascii=False), s=ex.get('skip'), now=now)
        stats['puzzle_insert'] += 1
    return eid


def cmd_apply(data, apply, skip_missing):
    global WORD_ZIPF
    zp = os.path.join(data, 'zipf.json')
    if os.path.exists(zp):
        WORD_ZIPF = json.load(open(zp, encoding='utf-8'))
    items = json.load(open(os.path.join(data, 'plan.json'), encoding='utf-8'))
    outs = load_outputs(data)
    missing = [it['key'] for it in items if not it['auto_ex'] and it['key'] not in outs]
    if missing and not skip_missing:
        print('하위 워커 결과 없음:', len(missing), missing[:10])
        sys.exit(1)
    now = datetime.now().replace(microsecond=0)
    stats, tilde, new_ex_ids = Counter(), [], []
    if missing:
        stats['skipped_example_items'] = len(missing)
    for it in items:
        vid = ensure_voca(it, now, stats)
        it['_vid'] = vid
        it['_mids'] = [ensure_meaning(vid, g, stats, tilde, it) for g in it['glosses']]
        eids = []
        if it['auto_ex']:
            eids = [int(e) for e in it['auto_ex']]
            stats['example_auto'] += len(eids)
        elif it['key'] in outs:
            for ex in outs[it['key']]['ex']:
                if 'use' in ex:
                    eids.append(int(ex['use']))
                    stats['example_reuse'] += 1
                else:
                    eids.append(ensure_example(vid, ex, stats, new_ex_ids, now))
        it['_eids'] = eids

    # 서점 단어장 120권 — (book_nm, source) 로 찾아 매핑을 통째로 다시 만든다(재실행 안전)
    books = {}
    for it in items:
        books.setdefault((it['kind'], it['day']), []).append(it)
    for (kind, day), its in sorted(books.items()):
        name = its[0]['book_name']
        bid = q("SELECT id FROM admin_voca_book WHERE book_nm = :n AND source = :s", n=name, s=BOOK_SOURCE).scalar()
        if bid:
            q("UPDATE admin_voca_book SET word_count = :c, updated_at = :t WHERE id = :b", c=len(its), t=now, b=bid)
            q("DELETE FROM admin_voca_book_map WHERE book_id = :b", b=bid)   # 참조 테이블은 FK CASCADE
        else:
            q("INSERT INTO admin_voca_book (book_nm, language, source, category, username, word_count, updated_at) "
              "VALUES (:n, '영어', :s, 'TOEIC', '관리자', :c, :t)", n=name, s=BOOK_SOURCE, c=len(its), t=now)
            bid = q("SELECT LAST_INSERT_ID()").scalar()
            stats['book_insert'] += 1
        for it in sorted(its, key=lambda x: x['no']):
            meanings = [g['meaning'] for g in it['glosses']]
            exs = []
            for e in it['_eids']:
                r = q("SELECT exam_en, exam_ko FROM voca_example WHERE id = :e", e=e).fetchone()
                exs.append({'origin': r[0], 'meaning': r[1]})
            q("INSERT INTO admin_voca_book_map (voca_id, book_id, level, voca_meanings, voca_examples) "
              "VALUES (:v, :b, NULL, :m, :x)", v=it['_vid'], b=bid,
              m=json.dumps(meanings, ensure_ascii=False), x=json.dumps(exs, ensure_ascii=False))
            map_id = q("SELECT LAST_INSERT_ID()").scalar()
            for o, mid in enumerate(dict.fromkeys(it['_mids'])):
                q("INSERT INTO admin_voca_book_map_meaning (map_id, meaning_id, ord) VALUES (:a, :m, :o)", a=map_id, m=mid, o=o)
            for o, eid in enumerate(dict.fromkeys(it['_eids'])):
                q("INSERT INTO admin_voca_book_map_example (map_id, example_id, ord) VALUES (:a, :e, :o)", a=map_id, e=eid, o=o)
            stats['map_insert'] += 1
        store = q("SELECT id FROM bookstore WHERE admin_voca_book_id = :b", b=bid).scalar()
        if store:
            q("UPDATE bookstore SET name = :n, updated_at = :t WHERE id = :s", n=name, t=now, s=store)
        else:
            q("INSERT INTO bookstore (name, downloads, category, category_id, color, gem, hide, level_id, book_id, "
              "admin_voca_book_id, created_at, updated_at) VALUES (:n, 0, 'TOEIC', 16, :c, 10, 'N', NULL, NULL, :b, :t, :t)",
              n=name, c=json.dumps(KIND_COLOR[kind]), b=bid, t=now)
            stats['bookstore_insert'] += 1

    # 옛 해커스 서점 단어장 숨김 — id 96~215 중 source 가 옛 해커스인 것만(다른 TOEIC 은 건드리지 않음)
    res = q("UPDATE bookstore s JOIN admin_voca_book b ON b.id = s.admin_voca_book_id "
            "SET s.hide = 'Y', s.updated_at = :t WHERE s.id BETWEEN :lo AND :hi AND b.source = :src AND s.hide <> 'Y'",
            t=now, lo=OLD_STORE_RANGE[0], hi=OLD_STORE_RANGE[1], src=OLD_SOURCE)
    stats['old_store_hidden'] = res.rowcount

    json.dump(tilde, open(os.path.join(data, 'new_tilde_meanings.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(sorted(set(new_ex_ids)), open(os.path.join(data, 'new_example_ids.json'), 'w'), ensure_ascii=False)
    print(json.dumps(stats, ensure_ascii=False), '새 자리표시어 뜻', len(tilde))
    return apply


def main():
    ap = argparse.ArgumentParser(description='해커스 토익 기출 보카 사전 보강 + 서점 단어장 (dry-run 기본)')
    ap.add_argument('cmd', choices=('prep', 'apply'))
    ap.add_argument('--data', default='/tmp/hackers')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--skip-missing-examples', action='store_true', help='개발용: final 없는 항목은 예문 없이 진행(커밋 금지)')
    a = ap.parse_args()
    if a.apply and a.skip_missing_examples:
        sys.exit('--skip-missing-examples 는 --apply 와 함께 쓸 수 없다')
    global _CONN
    app = create_app()
    with app.app_context():
        _CONN = db.get_engine(app, bind='dict').connect()
        trans = _CONN.begin()
        try:
            if a.cmd == 'prep':
                cmd_prep(a.data)
            else:
                cmd_apply(a.data, a.apply, a.skip_missing_examples)
            if a.cmd == 'apply' and a.apply:
                trans.commit()
                print('커밋 완료')
            else:
                trans.rollback()
                if a.cmd == 'apply':
                    print('dry-run — 롤백(반영하려면 --apply)')
        except Exception:
            trans.rollback()
            raise
        finally:
            _CONN.close()


if __name__ == '__main__':
    main()
