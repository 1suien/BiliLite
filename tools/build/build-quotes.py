#!/usr/bin/env python3
"""生成 0.4.115 扩充名句（app/src/data/quotes-extra.ts 的 4889 句）。

数据来源
-------
- m-ric/english_historical_quotes（HuggingFace，MIT 许可）：
  https://huggingface.co/datasets/m-ric/english_historical_quotes
  24,022 行，字段 {quote, author, category[]}；用 parquet 分片下载（2MB）。
- 现有 quotes.ts 里的 111 句手工名句保持原样（id 不变、收藏不丢）。
- 新增 4889 句为数据集清洗后的英文原句 + 机器翻译中文（Google translate 公共接口，仅供参考）。
  作者译名同样机器翻译；主题标签按 category 关键词映射成中文。

用法（需要联网 + pyarrow）：
    pip install --target /tmp/pylib pyarrow
    python3 tools/build/build-quotes.py            # 约 1-2 分钟
    python3 tools/build/build-quotes.py --dry      # 只清洗筛选，不翻译不写文件

注意：翻译结果缓存到 /tmp/author_zh.json、/tmp/quotes2_zh.json；重复运行会复用缓存。
"""
import concurrent.futures
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'app/src/data/quotes-extra.ts')
DATASET = 'm-ric/english_historical_quotes'
PARQUET_URL = (
    'https://huggingface.co/datasets/m-ric/english_historical_quotes/resolve/'
    'refs%2Fconvert%2Fparquet/default/train/0000.parquet'
)
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
TARGET_TOTAL = 5000
CAP_PER_AUTHOR = 14
DRY = '--dry' in sys.argv

TAG_MAP = {
    'inspirational': '励志', 'motivational': '励志', 'success': '成功', 'failure': '失败',
    'love': '爱', 'romantic': '爱', 'dating': '爱', 'relationship': '爱', 'valentinesday': '爱',
    'friendship': '友情', 'family': '家庭', 'parenting': '家庭', 'mom': '家庭', 'mothersday': '家庭',
    'dad': '家庭', 'fathersday': '家庭', 'home': '生活', 'marriage': '婚姻', 'wedding': '婚姻',
    'humor': '幽默', 'funny': '幽默', 'smile': '幽默',
    'life': '人生', 'men': '人生', 'women': '人生', 'teen': '人生', 'attitude': '心态',
    'good': '品格', 'great': '伟大', 'best': '最好', 'respect': '自尊', 'trust': '信任',
    'poetry': '诗意', 'movies': '艺术', 'art': '艺术', 'music': '音乐', 'design': '艺术',
    'architecture': '艺术', 'beauty': '美', 'dreams': '梦想', 'imagination': '想象',
    'happiness': '幸福', 'thankful': '感恩', 'thanksgiving': '感恩', 'positive': '积极',
    'death': '生死', 'sad': '悲伤', 'movingon': '释怀', 'anger': '情绪', 'jealousy': '情绪',
    'wisdom': '智慧', 'truth': '真理', 'knowledge': '知识', 'intelligence': '智慧',
    'fear': '恐惧', 'courage': '勇气', 'strength': '力量', 'hope': '希望', 'patience': '耐心',
    'change': '改变', 'future': '未来', 'experience': '经验', 'age': '岁月', 'time': '时间',
    'freedom': '自由', 'faith': '信仰', 'god': '信仰', 'religion': '信仰', 'christmas': '节日',
    'easter': '节日', 'newyears': '节日', 'birthday': '节日', 'anniversary': '节日',
    'learning': '学习', 'education': '学习', 'teacher': '学习', 'graduation': '学习',
    'science': '科学', 'technology': '科技', 'computers': '科技', 'medical': '健康',
    'health': '健康', 'fitness': '健康', 'diet': '健康', 'food': '生活', 'travel': '旅行',
    'nature': '自然', 'environmental': '自然', 'gardening': '自然', 'pet': '生活',
    'work': '工作', 'business': '商业', 'money': '金钱', 'finance': '金钱', 'legal': '社会',
    'war': '战争', 'peace': '和平', 'power': '权力', 'politics': '政治', 'government': '政治',
    'patriotism': '家国', 'society': '社会', 'history': '历史', 'famous': '人生',
    'alone': '独处', 'communication': '表达', 'sports': '运动', 'cool': '个性',
    'amazing': '励志', 'forgiveness': '宽容', 'equality': '平等', 'sympathy': '共情',
    'saintpatricksday': '节日', 'memorialday': '纪念', 'car': '生活', 'morning': '生活',
}


def clean(s):
    s = str(s or '').strip()
    s = s.replace('\u201c', '').replace('\u201d', '')
    s = s.replace('\u2018', "'").replace('\u2019', "'")
    s = re.sub(r'\s+', ' ', s)
    return s.strip().strip('"').strip()


def key(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = re.sub(r'[^a-z0-9 ]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def ok_text(s):
    if len(s) < 20 or len(s) > 200:
        return False
    if '\n' in s or '\r' in s:
        return False
    if any(ord(ch) > 127 for ch in s):
        return False
    if re.search(r'http|www\.|\[|\]|\{|\}|\||<|>', s):
        return False
    # 数据集里少数行把换行/句间空格丢了，粘在一起的（如 "meI will"）直接不要
    if re.search(r'[,;:!?][A-Za-z]', s):
        return False
    if re.search(r'[a-z](?:I|A)\s', s):
        return False
    # 其余小写→大写相邻视为专有名词（McGovern / DeMille / iPod / McDonald's 等）
    for m in re.finditer(r'[a-z][A-Z]', s):
        word = s[: m.end()].split(' ')[-1]
        if not re.match(r"^(Mc|Mac|De|Di|Da|Du|Le|La|Van|Von|San|Santa|O'|D'|L'|i[A-Z]|e[A-Z])", word):
            return False
    return True


def ok_author(a):
    if not a or len(a) > 40:
        return False
    if re.search(r'[0-9]{3,}|http|\.com|\[|\]|\{|\}|\<|\>', a, re.I):
        return False
    if re.match(r'^(unknown|anonymous|author|editor)', a, re.I):
        return False
    return True


def tag_of(cats):
    for c in cats or []:
        zh = TAG_MAP.get(str(c).lower())
        if zh:
            return zh
    return '人生'


def load_dataset():
    """下载 m-ric parquet 分片并读成行列表（有 /tmp/q_mr.json 缓存则直接用）。"""
    cache = '/tmp/q_mr.json'
    if os.path.exists(cache):
        return json.load(open(cache, encoding='utf-8'))
    try:
        import pyarrow.parquet as pq
    except Exception:
        try:
            sys.path.insert(0, '/tmp/pylib')
            import pyarrow.parquet as pq
        except Exception:
            sys.exit('需要 pyarrow：pip install --target /tmp/pylib pyarrow')
    pqf = '/tmp/mric.parquet'
    if not os.path.exists(pqf):
        print('下载数据集（约 2MB）…')
        req = urllib.request.Request(PARQUET_URL, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=120) as r, open(pqf, 'wb') as f:
            f.write(r.read())
    rows = pq.read_table(pqf).to_pylist()
    json.dump(rows, open(cache, 'w', encoding='utf-8'), ensure_ascii=False)
    return rows


def read_existing():
    src = open(os.path.join(ROOT, 'app/src/data/quotes.ts'), encoding='utf-8').read()
    out = []
    for m in re.finditer(r"^\s*\['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\],?\s*$", src, re.M):
        out.append(m.groups())
    return out


def translate_batch(texts):
    data = urllib.parse.urlencode([('q', t) for t in texts]).encode()
    req = urllib.request.Request(
        'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN',
        data=data,
        headers={'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded'},
    )
    last = None
    for attempt in range(6):
        try:
            r = urllib.request.urlopen(req, timeout=40)
            out = json.loads(r.read().decode('utf-8'))
            if isinstance(out, list) and len(out) == len(texts):
                return [str(x).strip() for x in out]
            raise RuntimeError('bad len ' + str(len(out) if isinstance(out, list) else type(out)))
        except Exception as e:
            last = e
            time.sleep(1.0 + attempt * 1.2)
    raise RuntimeError('translate failed: ' + repr(last))


def main():
    raw = read_existing()
    print('原有名句', len(raw))
    rows = load_dataset()
    seen = set(key(clean(e[0])) for e in raw)
    cands = []
    for d in rows:
        q = clean(d.get('quote'))
        a = clean(d.get('author'))
        if not ok_text(q) or not ok_author(a):
            continue
        k = key(q)
        if k in seen:
            continue
        seen.add(k)
        cands.append({'en': q, 'by': a, 'cats': d.get('category') or []})
    print('m-ric 可用候选', len(cands))
    need = TARGET_TOTAL - len(raw)

    author_cnt = Counter(x['by'] for x in cands)
    pool = sorted(cands, key=lambda x: (-author_cnt[x['by']], x['en']))
    picked = []
    per = defaultdict(int)
    for x in pool:
        if len(picked) >= need:
            break
        if per[x['by']] >= CAP_PER_AUTHOR:
            continue
        per[x['by']] += 1
        picked.append(x)
    if len(picked) < need:
        for x in pool:
            if len(picked) >= need:
                break
            if x not in picked:
                picked.append(x)
    print('选出新增', len(picked))
    if len(picked) != need:
        sys.exit('候选不足：%d < %d' % (len(picked), need))
    if DRY:
        for x in picked[:10]:
            print(' ', x['en'][:80], '|', x['by'], '|', x['cats'][:2])
        return

    # 作者翻译（复用旧缓存）
    authors = sorted(set(x['by'] for x in picked))
    cache_a = '/tmp/author_zh.json'
    author_zh = json.load(open(cache_a, encoding='utf-8')) if os.path.exists(cache_a) else {}
    todo = [a for a in authors if a not in author_zh]
    print('作者', len(authors), '待翻译', len(todo))
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        try:
            out = translate_batch(chunk)
        except Exception as e:
            print('作者翻译失败，保留原名', e)
            out = chunk
        for a, z in zip(chunk, out):
            author_zh[a] = z
    json.dump(author_zh, open(cache_a, 'w', encoding='utf-8'), ensure_ascii=False)

    # 正文翻译（按字符数/条数分批，4 线程）
    texts = [x['en'] for x in picked]
    cache_q = '/tmp/quotes2_zh.json'
    zh_cache = json.load(open(cache_q, encoding='utf-8')) if os.path.exists(cache_q) else {}
    todo = [(i, t) for i, t in enumerate(texts) if t not in zh_cache]
    print('正文', len(texts), '待翻译', len(todo))

    def make_batches(items, maxc=2200, maxn=24):
        cur, cl, out = [], 0, []
        for it in items:
            t = it[1]
            if cur and (cl + len(t) > maxc or len(cur) >= maxn):
                out.append(cur)
                cur, cl = [], 0
            cur.append(it)
            cl += len(t)
        if cur:
            out.append(cur)
        return out

    groups = make_batches(todo)

    def work(g):
        try:
            out = translate_batch([t for _, t in g])
        except Exception as e:
            print('批次翻译失败，保留原文', e)
            out = [t for _, t in g]
        for (_, t), z in zip(g, out):
            zh_cache[t] = z

    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        list(ex.map(work, groups))
    print('翻译完成', round(time.time() - t0, 1), 's')
    json.dump(zh_cache, open(cache_q, 'w', encoding='utf-8'), ensure_ascii=False)

    out = []
    for x in picked:
        out.append([x['en'], zh_cache.get(x['en'], x['en']), author_zh.get(x['by'], x['by']), tag_of(x['cats'])])
    assert len(out) == need
    json.dump(out, open('/tmp/quotes_new.json', 'w', encoding='utf-8'), ensure_ascii=False)

    head = f"""/**
 * 名句扩充数据（本机定制 0.4.115）
 *
 * 来源：公开英文名言数据集 m-ric/english_historical_quotes（HuggingFace，MIT 许可）；
 * 英文原句清洗后保留，作者为机器翻译的中文译名，中文整句为本机机器翻译（仅供参考）。
 * 每条：[英文原句, 中文翻译（机器翻译）, 作者/出处, 主题标签]。
 * 由 tools/build/build-quotes.py 生成；条数固定 {need}（加上 quotes.ts 原有 {len(raw)} 句共 {TARGET_TOTAL} 句）。
 */
export const EXTRA_RAW: [string, string, string, string][] = [
"""
    body = ',\n'.join('  ' + json.dumps(row, ensure_ascii=False) for row in out)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(head + body + ',\n]\n')
    print('已写入', OUT, len(out), '条')


if __name__ == '__main__':
    main()
