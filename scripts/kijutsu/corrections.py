# 本試験の計算・記述式のデータの直し（2026年12月24日、過去問の本と1年ずつ照らして見つけたもの）
#   もとの Word 文書（土地計算マニュアル・論点編）に残っている誤りを、読み込んだあとに直す。
#   build_data.py が JSON を書く前に呼ぶので、データを作り直しても誤りは戻らない。
#   Word のほうを先に直したときは、直しずみとして何もしない。どちらでもない文字のときは止まる（場所を確かめるため）。
import re


def _key(s):
    """'50.2[+]3[ENG][STO]A' → ['50.2', '[+]', '3', '[ENG]', '[STO]', 'A']"""
    return [t.strip() for t in re.split(r'(\[[^\]]*\])', s) if t.strip()]


def _step(sec, o_has):
    hit = [s for s in sec['steps'] if o_has in s['o']]
    assert len(hit) == 1, (sec['title'], o_has, len(hit))
    return hit[0]


def _sub(obj, field, old, new):
    v = obj[field]
    if old in v:
        obj[field] = v.replace(old, new)
    else:
        assert new in v, (field, old, v)


def _subkey(step, old, new):
    s = ''.join(step['k'])
    if old in s:
        step['k'] = _key(s.replace(old, new))
    else:
        assert new in s, (old, s)


def _task(it, pt):
    return next(t for t in it['tasks'] if t['pt'] == pt)


# 面積：点の順（答案に書く座標で一周）と、申請書に書く地積（宅地以外で10㎡を超えるものは1㎡未満切り捨て）
#   年度: [(名前, 一周する点, 申請書の地積 または None＝面積と同じ)]
AREAS = {
    'H17': [('(イ)部分', 'HGRS', None)],
    'H22': [('(B)', 'CKLG', None), ('(C)', 'KDEFL', None)],
    'H23': [('申請地', 'CDHJKI', 113)],
    'H25': [('(イ)', 'BCDEF', 141), ('(ロ)', 'ABFG', None)],
    'H27': [('(イ)', 'ABCDEF', None), ('(ロ)', 'FEHG', 361)],
    'H28': [('(イ)', 'JGHI', 230), ('(ロ)', 'ABGJ', 46)],
    'H29': [('(イ)', 'HBCDI', None), ('(ロ)', 'AHIE', None)],
    'H30': [('(イ)', 'KDCBJ', 244), ('(ロ)', 'EKJI', None)],
    'R1': [('(イ)', 'AEGF', None), ('(ロ)', 'FGHCD', None), ('(ハ)', 'EBHG', None)],
    'R2': [('(ロ)', 'BEGH', None)],
    'R3': [('(イ)', 'IJLK', None), ('(ロ)', 'KLDCB', None), ('(ハ)', 'FJIH', None)],
    'R4': [('(イ)', 'IDCJ', None), ('(ロ)', 'AIJGH', 357), ('(ハ)', 'EAHF', None)],
    'R5': [('(イ)', 'HGFJI', None), ('(ロ)', 'BCGH', None)],
    'R6': [('(ロ)', 'BDP', None)],
}
# もとからある面積の「申請書の地積」
REG = {'H18': {'(ロ)': 32}, 'H26': {'(イ)': 314, '(ロ)': 67}}
# 与えられた点のうち、もとの文書に書かれていなかったもの（面積を出すのに要る）
MORE_PTS = {
    'H22': {'E': (531.51, 504.65)},
    'H23': {'I': (312.05, 313.06)},
    'H25': {},
    'H27': {'B': (475.50, 427.50), 'C': (430.00, 427.50), 'D': (430.00, 493.00), 'F': (500.00, 493.00)},
    'H28': {'H': (333.88, 280.15)},
    'H30': {'C': (-50721.79, -14857.95), 'J': (-50731.33, -14879.66), 'K': (-50720.07, -14878.87)},
    'R1': {'A': (300.00, 300.00), 'B': (302.00, 318.00), 'C': (289.22, 318.00)},
    'R2': {'F': (8.93, 7.23)},
    'R4': {'A': (298.21, 273.89), 'F': (289.14, 272.74), 'G': (279.30, 279.15), 'H': (286.41, 274.52)},
}
NOTE_ROUND = '※ 面積は、答案に書く座標（小数点以下第3位を四捨五入した値）で計算し、小数点以下第3位から先は切り捨てる。'


def fix_pastcalc(items):
    """手順・問題文・答えの点の直し（点の一覧 pts を作る前に呼ぶ）"""
    by = {it['id']: it for it in items}

    # H17：B→D の方向角は、電卓の値（丸めない D 点）では 5.712…°
    it = by['H17']
    for sec in it['sections']:
        for st in sec['steps']:
            if '5°42′38″' in st['o']:
                st['o'] = 'B→D の方向角 5.712…°'

    # H18：(ロ)は隅切りのある道路部分で、点は9つ。R 点の答えも足す
    it = by['H18']
    _sub(_task(it, '求積'), 'desc', '(ロ)四角形', '(ロ)道路部分（C・D・E・A・P・Q・R・S・T の9点）')
    for a in it['answer']['areas']:
        if a['label'] == '(ロ)': a['v'] = 32.58
    if not any(p['pt'] == 'R' for p in it['answer']['pts']):
        it['answer']['pts'].append({'pt': 'R', 'x': 121.89, 'y': 119.89})

    # H21：HD を出すのに M 点を使っていた（M−D は 19.25m）。H 点を y に入れておき、H−D で 12.50m
    it = by['H21']
    st = _step(it['sections'][1], 'H＝500.27')
    if ''.join(st['k']).endswith('[=]'):
        st['k'] += ['[STO]', 'y']
        st['o'] += '　y へ'
    _subkey(_step(it['sections'][2], 'HD＝12.5'), '[ALPHA]M[−][ALPHA]D', '[ALPHA]y[−][ALPHA]D')
    st = _step(it['sections'][3], 'K（J と同じ')
    st['o'] = 'K＝509.07＋491.51 i（J と同じX座標の直線との交点）'
    if not any(p['pt'] == 'K' for p in it['answer']['pts']):
        it['answer']['pts'].append({'pt': 'K', 'x': 509.07, 'y': 491.51})

    # H22：移動量の書き誤り
    _sub(_step(by['H22']['sections'][1], '移動量＝'), 'o', '320.0039…', '320.039…')

    # H23：M 点の観測角は 324°2′29″（20′ ではない）
    it = by['H23']
    _sub(_task(it, 'A・M'), 'desc', '324°20′29″', '324°02′29″')
    _subkey(_step(it['sections'][1], 'M点＝309.668'), '324[°′″]20[°′″]29', '324[°′″]2[°′″]29')

    # H24：I 点と J 点の名前が逆。I＝(−8032.59, −2528.12)、J＝(−8024.82, −2520.67)
    it = by['H24']
    if next(g for g in it['given'] if g['v'] == 'x')['pt'] == 'J点':
        sw = str.maketrans('IJ', 'JI')
        for g in it['given']: g['pt'] = g['pt'].translate(sw)
        for t in it['tasks']: t['desc'] = t['desc'].translate(sw)
        for sec in it['sections']:
            for v in sec['vars']: v['pt'] = v['pt'].translate(sw)
            for st in sec['steps']: st['o'] = st['o'].translate(sw)

    # H26：(イ)の 314.47㎡ は、四捨五入した座標に入れ直してから計算した値
    it = by['H26']
    sec = it['sections'][2]
    if not sec['vars']:
        sec['vars'] = [{'v': 'x', 'pt': 'V点', 'val': '236.35＋178.39 i'}, {'v': 'y', 'pt': 'W点', 'val': '236.44＋198.85 i'},
                       {'v': 'D', 'pt': 'D点', 'val': '240.38＋194.83 i'}, {'v': 'E', 'pt': 'E点', 'val': '239.31＋179.85 i'}]
        sec['steps'].insert(0, {'k': _key('236.35[+]178.39[ENG][STO]x') + ['ほか3点も同様'], 'o': 'V・W・D・E を、四捨五入した値に入れ直す'})

    # H28：後視 A101 の読みが 0°01′00″ なので、足す角は 168°09′00″ − 0°01′00″ ＝ 168°08′00″
    it = by['H28']
    _sub(_task(it, 'D'), 'desc', '観測角 168°09′01″・距離 5.18m', '観測角は A101 が 0°01′00″、D が 168°09′00″・距離 5.18m')
    _subkey(_step(it['sections'][0], 'D＝335.610'), '168[°′″]9[°′″]1[°′″]', '168[°′″]8[°′″]')
    it['note'] = '後視の読みが 0°00′00″ ではなく 0°01′00″ の年。D の観測角から後視の読みを引いた 168°08′00″ を、後視方向角に足す。'

    # R1・R5：面積の切り捨て
    st = _step(by['R1']['sections'][2], '(イ)四角形＝112.5')
    _sub(st, 'o', '112.52', '112.51')
    _sub(_step(by['R1']['sections'][2], '(ロ)(ハ)は座標法'), 'o', '(ロ)(ハ)は座標法', '(ロ)18.72 ㎡／(ハ)82.78 ㎡')
    _sub(_step(by['R5']['sections'][2], '1番4＝25.6'), 'o', '25.62', '25.61')
    for a in by['R5']['answer']['areas']:
        if a['label'] == '1番4': a['v'] = 25.61

    # R2：G 点の途中の値
    _sub(_step(by['R2']['sections'][1], 'G＝14.34'), 'o', '14.341…＋12.639…', '14.340…＋12.640…')

    # R4：B 点の Y 座標は 274.90
    it = by['R4']
    for g in it['given']:
        if g['pt'] == 'B点': g['y'] = 274.9
    sec = it['sections'][1]
    for v in sec['vars']: v['val'] = v['val'].replace('274.91', '274.9')
    _subkey(next(s for s in sec['steps'] if s['o'] == 'B点'), '274.91', '274.9')

    # R6：(イ)は B・P・I・H の四角形。I 点と H 点を入れ直してから計算する
    it = by['R6']
    if not any(g['pt'] == 'I点' for g in it['given']):
        it['given'] += [{'v': 'C', 'pt': 'I点', 'x': 21.83, 'y': 60.9}, {'v': 'A', 'pt': 'H点', 'x': 21.83, 'y': 54.17}]
        sec = it['sections'][2]
        sec['vars'] = [{'v': 'B', 'pt': 'B点', 'val': '27.39＋54.17 i'}, {'v': 'D', 'pt': 'D点', 'val': '30＋60.78 i'}, {'v': 'M', 'pt': 'P点', 'val': '27.49＋60.82 i'},
                       {'v': 'C', 'pt': 'I点', 'val': '21.83＋60.9 i'}, {'v': 'A', 'pt': 'H点', 'val': '21.83＋54.17 i'}]
        sec['steps'].insert(0, {'k': _key('27.39[+]54.17[ENG][STO]B') + ['ほか4点も同様'], 'o': 'B・D・P（四捨五入した値）と I・H を記憶（C点・J点は上書き）'})
        _step(sec, '辺 HB')['o'] = '辺 HB＝5.56／HI＝6.73／PI＝5.66／PB＝6.65／DB＝7.11／DP＝2.51'
        _step(sec, '(ロ)三角形')['o'] = '(ロ)三角形＝8.34 ㎡'


def fix_areas(items):
    """面積の答えと、点を一周する手順を足す（点の一覧 pts を作ったあとに呼ぶ）"""
    for it in items:
        have = {p['n'] for p in it['pts']}
        for n, (x, y) in MORE_PTS.get(it['id'], {}).items():
            if n not in have: it['pts'].append({'n': n, 'x': x, 'y': y})
        P = {p['n']: (p['x'], p['y']) for p in it['pts']}
        P.update({p['pt']: (p['x'], p['y']) for p in it['answer']['pts']})
        A = it['answer']['areas']
        for a in A:
            r = REG.get(it['id'], {}).get(a['label'])
            if r: a['reg'] = r
        new = []
        for lab, poly, reg in AREAS.get(it['id'], []):
            if any(a['label'] == lab for a in A): continue
            z = [P[c] for c in poly]
            s = round(abs(sum(round(z[i][0] * 100) * round(z[i - 1][1] * 100) - round(z[i - 1][0] * 100) * round(z[i][1] * 100) for i in range(len(z)))))
            v = s // 200 / 100  # 1/100㎡未満を切り捨て（座標を整数にして計算し、小数の誤差を出さない）
            a = {'label': lab, 'v': v}
            if reg is not None:
                assert int(v) == reg, (it['id'], lab, v, reg)
                a['reg'] = reg
            A.append(a); new.append((lab, poly, v))
        if new and not any('求積' in s['title'] and s['steps'] for s in it['sections']):
            it['sections'].append({'title': '①②③④⑤⑥⑦⑧⑨'[len(it['sections'])] + ' 求積', 'vars': [], 'notes': [NOTE_ROUND],
                                   'steps': [{'k': _key('[OPTN][4][OPTN][2]') + ['…（' + '→'.join(poly) + ' を一周）…'] + _key('[=][÷]2[=]'), 'o': f'{lab}＝{v:.2f} ㎡'} for lab, poly, v in new]})


def fix_kijutsu(years):
    """土地の表示欄に、行の説明だけで中身がなかった2年を埋める"""
    by = {y['id']: y for y in years}
    fill = {
        'L-H28': ['分筆前　40番2　畑　276', '分筆後　(イ)40番2　③230　原因「③32番1に一部合併」', '分筆して合筆される部分　(ロ) 符号のみ　46　原因「40番2から分割して32番1に合併する部分」',
                  '合筆前　32番1　畑　351', '合筆後　32番1　③398　原因「③40番2から一部合併」'],
        'L-R2': ['分筆前　32番5　宅地　140.80', '分筆後　(イ)32番5　③107.73　原因「③32番4に一部合併」', '分筆して合筆される部分　(ロ) 符号のみ　33.12　原因「32番5から分割して32番4に合併する部分」',
                 '合筆前　32番4　宅地　123.00', '合筆後　32番4　③156.12　原因「③32番5から一部合併」/123.00 ＋ 33.12 ＝ 156.12（実測の156.53ではない）'],
    }
    for yid, rows in fill.items():
        tbl = next(s for s in by[yid]['secs'] if s['h'] == '土地の表示欄')['items'][0]['tbl']
        assert len(tbl) == 6, yid
        for r, txt in zip(tbl[1:], rows): r[1] = txt.split('/')
