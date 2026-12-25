import { describe, expect, test } from 'vitest';
import { addTo, front, lined, played, readNumbers, stage, todo, another, assign, entry, guest, holes, lastLineup, move, readChain, readNotice, split, weekend } from '../src/games';
import { emptyPlayer, POS, type Entry, type Game, type Player } from '../src/model';

const P = (id: string, name: string, no: string, x: Partial<Player> = {}) => ({ ...emptyPlayer, id, name, no, ...x }) as Player;
const NOW = new Date(2026, 11, 24, 10);

describe('教練公告', () => {
  test.each([
    ['1/1 11:00 vs 飛鷹隊 在河堤棒球場', '11:00', undefined], ['1/1 2:00 vs 飛鷹隊', '14:00', undefined], ['1/1 9:30 vs A隊', '09:30', undefined], ['1/1 早上6:00 vs A隊', '06:00', undefined],
    ['1/1 下午3點半 vs A隊', '15:30', undefined], ['1/1 晚上7點 vs A隊', '19:00', undefined], ['1/1 中午12:00 vs A隊', '12:00', undefined], ['1/1 10:15集合 11:00 vs A隊', '11:00', '10:15'],
    ['1/1 1:30 vs A隊 集合時間 1:00', '13:30', '13:00'], ['1/1 11:00 vs A隊 10:40集合', '11:00', '10:40'], ['1/1 2點15分 vs A隊', '14:15', undefined],
  ])('%s', (s, time, meet) => { const r = readNotice(s, NOW); expect([r.date, r.time, r.meet]).toEqual(['2027-01-01', time, meet]); });
  test('對手和地點', () => expect(readNotice('1/1 11:00 vs 飛鷹隊 在河堤棒球場，可以到的請接龍', NOW)).toMatchObject({ opp: '飛鷹隊', venue: '河堤棒球場' }));
  test('看不懂就留空', () => expect(readNotice('明天見', NOW)).toEqual({}));
  test('週末按鈕，週日時不出現已過的週六', () => {
    expect(weekend(NOW).map(x => x[1])).toEqual(['2026-12-26', '2026-12-27', '2027-01-02', '2027-01-03']);
    expect(weekend(new Date(2026, 11, 27)).map(x => x[0])).toEqual(['這週日', '下週六', '下週日']);
  });
});

describe('接龍', () => {
  const A = [P('p2', '阿哲', '12'), P('p4', '安安', '21'), P('p7', '樂樂', '16'), P('p9', '小恩', '27'), P('p10', '阿德', '33'), P('px', '離隊的', '99', { status: 'left' })];
  const txt = '1/1 11:00 vs 藍鯨隊 可以到的請接龍\n1. 小恩\n2. 哲爸 +1\n3. 樂樂媽 +1\n4. 德德阿嬤\n5. 安安 這次不能到';
  test('對上、需要選擇、略過', () => expect(readChain(txt, A, { 哲爸: ['p2'] }).map(x => [x.st, x.ids.join()])).toEqual([['skip', ''], ['ok', 'p9'], ['ok', 'p2'], ['ok', 'p7'], ['ask', ''], ['skip', '']]));
  test('記住的稱呼、背號、兄弟檔', () => {
    expect(readChain('德德阿嬤', A, { 德德阿嬤: ['p10'] })[0].ids).toEqual(['p10']);
    expect(readChain('#21 可以', A, {})[0].ids).toEqual(['p4']);
    expect(readChain('安安樂樂 +2', A, {})[0]).toMatchObject({ st: 'ok', ids: ['p7', 'p4'].sort((a, b) => a < b ? -1 : 1) });
    expect(readChain('安安家 +2', A, {})[0].st).toBe('ask');
  });
  test('離隊的不會對上，特殊稱呼不會出錯', () => { expect(readChain('離隊的\nconstructor\n+1', A, { 離隊的: ['px'] }).map(x => x.ids)).toEqual([[], [], []]); });
});

describe('教練整理的名單', () => {
  const st = (l: ReturnType<typeof readChain>) => l.map(x => [x.name, x.st]), list = '1.王小宇 2.李阿哲 3.陳小杰\n4.林安安5.張大樹 6.吳小辰\n7.周樂樂 8.黃凱凱\n10.許小恩 11.何阿德12.高小光 13.鄭小海';
  test('一行好幾位、編號黏在名字後面', () => { const r = readChain(list, [], {}); expect(r.map(x => x.name).join()).toBe('王小宇,李阿哲,陳小杰,林安安,張大樹,吳小辰,周樂樂,黃凱凱,許小恩,何阿德,高小光,鄭小海'); expect(r.every(x => x.st === 'new' && !x.no)).toBe(true); });
  test.each(['（1）王小宇 （2）李阿哲', '1、王小宇 2、李阿哲', '①王小宇②李阿哲', '1. 王 小宇\n2. 李阿哲', '出賽名單\n1.王小宇 2.李阿哲', '王小宇\n李阿哲'])('其他寫法 %#', t => expect(readChain(t, [], {}).filter(x => x.st === 'new').map(x => x.name)).toEqual(['王小宇', '李阿哲']));
  test('沒有編號，用頓號隔開', () => expect(st(readChain('王小宇、李阿哲、陳小杰', [], {}))).toEqual([['王小宇', 'new'], ['李阿哲', 'new'], ['陳小杰', 'new']]));
  test('帶背號', () => expect(readChain('1.王小宇 #7 2.李阿哲(12) 3.陳小杰 5號', [P('x', '別人', '7')], {}).map(x => [x.name, x.no, x.st])).toEqual([['王小宇', '7', 'new'], ['李阿哲', '12', 'new'], ['陳小杰', '5', 'new']]));
  test('家長的稱呼、招呼語不會變成球員', () => expect(readChain('大家好\n1. 哲爸 +1\n2. 小宇媽\n3. 德德阿嬤\n4. 小安家\n謝謝教練', [], {}).some(x => x.st === 'new')).toBe(false));
  test('登錄過的直接對上；改過名字的靠記住的本名', () => { expect(readChain('1.王小宇 2.李阿哲', [P('a', '王小宇', ''), P('b', '阿哲', '')], { 李阿哲: ['b'] }).map(x => [x.st, x.ids.join()])).toEqual([['ok', 'a'], ['ok', 'b']]); });
  test('只有部分相同時要確認', () => expect(readChain('1.王小宇', [P('a', '小宇', '')], {})[0]).toMatchObject({ st: 'ask', ids: ['a'] }));
  test('同名：名單重複、球員重複、離隊', () => {
    expect(st(readChain('1.王小宇 2.王小宇', [], {}))).toEqual([['王小宇', 'new'], ['王小宇', 'same']]);
    expect(st(readChain('1.王小宇 2.王小宇', [P('a', '王小宇', '')], {}))).toEqual([['王小宇', 'ok'], ['王小宇', 'same']]);
    const two = [P('a', '王小宇', ''), P('b', '王小宇（2）', '')];
    expect(readChain('1.王小宇', two, { 王小宇: ['a'] })[0]).toMatchObject({ st: 'same', mates: ['a', 'b'], ids: [] });
    expect(readChain('1.王小宇（2）', two, {})[0]).toMatchObject({ st: 'ok', ids: ['b'] });
    expect(readChain('1.王小宇 2.王小宇', two, {}).map(x => x.ids.join())).toEqual(['a', 'b']);
    expect(readChain('1.王小宇', [P('a', '王小宇', '', { status: 'left' })], {})[0]).toMatchObject({ st: 'same', mates: ['a'] });
    expect(readChain('1.王小宇', [P('a', '小宇', ''), P('b', '王小宇', '')], { 王小宇: ['a'] })[0]).toMatchObject({ st: 'same', mates: ['a', 'b'] });
    expect([another('王小宇', ['王小宇']), another('王小宇', ['王小宇（2）'])]).toEqual(['王小宇（2）', '王小宇（3）']);
  });
});

describe('名單', () => {
  const ro = () => POS.map((_, i) => ({ id: `r${i}`, pid: `p${i}`, name: `球員${i}`, no: '', pos: '', guest: false }) as Entry);
  test('連續點九次排滿並結束', () => {
    let r = ro(), spot: string | null = '投手';
    for (let i = 0; i < 9; i++) { const x = assign(r, r.find(e => !e.pos)!.id, spot!); r = x.roster; spot = x.next; }
    expect(spot).toBeNull(); expect(new Set(r.map(e => e.pos)).size).toBe(9);
  });
  test('互換、換下、取消', () => {
    let r = assign(assign(ro(), 'r0', '投手').roster, 'r1', '捕手').roster;
    r = assign(r, 'r1', '投手').roster; expect([r[0].pos, r[1].pos]).toEqual(['捕手', '投手']);
    r = assign(r, 'r2', '投手').roster; expect([r[1].pos, r[2].pos]).toEqual(['', '投手']);
    expect(assign(r, 'r2', '投手').roster[2].pos).toBe('');
  });
  test('不重複加入；調整棒次', () => {
    const a = P('p1', '小宇', '7'), r = addTo(addTo([], [entry(a), guest('學長')]), [entry(a), guest('學長'), guest('學長B')]);
    expect(r.map(x => x.name)).toEqual(['小宇', '學長', '學長B']); expect(move(r, r[2].id, 0).map(x => x.name)).toEqual(['學長B', '小宇', '學長']);
  });
  test('接下來與過去的比賽', () => {
    const G = (id: string, date: string, status: string) => ({ id, date, time: '10:00', status }) as Game;
    const { up, old } = split([G('a', '2027-01-09', 'draft'), G('b', '2027-01-02', 'set'), G('c', '2026-12-01', 'draft'), G('d', '2027-01-03', 'cancel')], '2026-12-24');
    expect(up.map(g => g.id)).toEqual(['b', 'a']); expect(old.map(g => g.id)).toEqual(['d', 'c']);
  });
});

describe('沿用上一場', () => {
  const ps = [P('a', '王小宇', '7'), P('b', '李阿哲', '9'), P('c', '陳小杰', '', { status: 'left' }), P('d', '高學長', '', { type: 'guest' })], g = (id: string, date: string, x: object = {}) => ({ id, date, time: '09:00', status: 'done', roster: [], ...x }) as unknown as Game;
  const full = [{ ...entry(ps[1]), pos: '捕手', no: '99' }, { ...entry(ps[0]), pos: '投手' }, { ...entry(ps[2]), pos: '一壘' }, entry(ps[3]), guest('支援學長 A')];
  test('帶最近一場，保留棒次和守位；用現在的背號；不帶離隊的人和學長', () => {
    const r = lastLineup(g('n', '2027-01-09'), [g('x', '2027-01-01', { roster: [entry(ps[0])] }), g('y', '2027-01-02', { roster: full })], ps)!;
    expect(r.game.id).toBe('y'); expect(r.roster.map(x => [x.pid, x.pos, x.no])).toEqual([['b', '捕手', '9'], ['a', '投手', '7']]); expect(r.roster.some(x => full.some(f => f.id === x.id))).toBe(false);
  });
  test('不看之後的、取消的、沒有名單的比賽，也不看自己', () => { const n = g('n', '2027-01-09', { roster: full }); expect(lastLineup(n, [n, g('z', '2027-02-01', { roster: full }), g('c', '2027-01-02', { status: 'cancel', roster: full }), g('e', '2027-01-03')], ps)).toBeNull(); });
  test('還沒排的守位', () => expect(holes({ roster: full })).toEqual(POS.filter(p => !['投手', '捕手', '一壘'].includes(p))));
});

describe('首頁依時間改變內容', () => {
  const g = (x: object = {}) => ({ id: 'a', status: 'set', date: '2027-01-09', time: '10:30', meet: '09:45', mins: 90, roster: [], ...x }) as unknown as Game, at = (d: number, h = 8, m = 0, x: object = {}) => stage(g(x), new Date(2027, 0, d, h, m)).at;
  test('前幾天', () => expect([5, 6, 7, 8].map(d => at(d, 23, 59))).toEqual(['far', 'near', 'near', 'eve']));
  test('當天：開打前 1 小時或集合時間，取早的', () => { expect([at(9, 9, 29), at(9, 9, 30), at(9, 10, 40), at(9, 12, 30), at(9, 12, 31)]).toEqual(['today', 'gather', 'gather', 'gather', 'past']); expect([at(9, 8, 59, { meet: '09:00' }), at(9, 9, 0, { meet: '09:00' }), at(9, 9, 29, { meet: '' })]).toEqual(['today', 'gather', 'today']); });
  test('比賽中和結束以狀態為準', () => expect([at(5, 8, 0, { status: 'live' }), at(9, 8, 0, { status: 'done' })]).toEqual(['live', 'over']));
  test('同一天兩場：第一場結束後換第二場，都打完才顯示結果，隔天換下一場', () => {
    const a = g({ status: 'done' }), b = g({ id: 'b', time: '14:00', meet: '' }), c = g({ id: 'c', date: '2027-01-16' }), T = (d: number, h: number) => new Date(2027, 0, d, h);
    expect(front([a, b, c], T(9, 12))?.id).toBe('b'); expect(front([a, { ...b, status: 'done' }, c], T(9, 17))?.id).toBe('b'); expect(front([a, c], T(10, 8))?.id).toBe('c'); expect(front([], T(9, 8))).toBeUndefined();
  });
  test('守位排好了；人數不到 9 位時每人都有位置就算', () => { const r = (n: number, k = n) => ({ roster: Array.from({ length: n }, (_, i) => ({ ...guest(`人${i}`), pos: i < k ? POS[i] : '' })) }); expect([r(0), r(12, 9), r(12, 8), r(7), r(7, 6)].map(lined)).toEqual([false, true, false, true, false]); });
  test('比分以聯盟公布的為準', () => { const live = { sum: { us: [1, 2], them: [0, 1] } }; expect(played(g({ live }))).toEqual([3, 1]); expect(played(g({ live, lg: { us: 4, them: 1 } }))).toEqual([4, 1]); expect(played(g())).toBeNull(); });
});

describe('貼上背號', () => {
  const ps = [P('a', '王小宇', ''), P('b', '李阿哲', ''), P('c', '張大樹', ''), P('d', '陳小杰（大）', ''), P('e', '陳小杰（小）', '')], R = (t: string) => { const r = readNumbers(t, ps); return r.ok.map(x => x.id + x.no).join(' '); };
  test.each([
    ['7 王小宇\n12 李阿哲', 'a7 b12'], ['王小宇 7\n李阿哲 12', 'a7 b12'], ['王小宇 7號、李阿哲12號', 'a7 b12'], ['7號王小宇 12號李阿哲', 'a7 b12'], ['#7王小宇，＃１２李阿哲', 'a7 b12'], ['王小宇（7）\n李阿哲(12)', 'a7 b12'], ['7\t王小宇\n12\t李阿哲', 'a7 b12'],
    ['1.王小宇 7\n2.李阿哲 12\n3.張大樹 3', 'a7 b12 c3'], ['1、王小宇 7、2、李阿哲 12', 'a7 b12'], ['1.王小宇 7 2.李阿哲 12', 'a7 b12'], ['1 王小宇 7\n2 李阿哲 1', 'a7 b1'], ['王小宇 7 李阿哲 12 張大樹 3', 'a7 b12 c3'], ['7.王小宇\n12.李阿哲', 'a7 b12'], ['王小宇 背號：7', 'a7'], ['王小宇 00', 'a00'], ['陳小杰（大）8', 'd8'], ['7 小隊長王小宇', 'a7'],
  ])('%j', (t, want) => expect(R(t)).toBe(want));
  test('只有順序編號時不當成背號', () => { expect(readNumbers('1.王小宇 2.李阿哲 3.張大樹', ps)).toMatchObject({ ok: [], seq: true }); expect(R('#1 王小宇\n#2 李阿哲')).toBe('a1 b2'); });
  test('對不上的列出來，不亂猜', () => { const r = readNumbers('5 陳小杰\n8 林安安\n王小宇 7\n王小宇 9\n李阿哲', ps); expect(r.ok).toEqual([{ id: 'a', no: '7' }]); expect(r.bad).toEqual(['5 陳小杰：有 2 位可能是這個人', '8 林安安：找不到這位球員', '王小宇 9：前面已經寫了 7 號', '李阿哲：沒有背號']); });
});

describe('比賽列表的提示', () => {
  const ro = (n: number, k = 0) => Array.from({ length: n }, (_, i) => ({ ...guest(`人${i}`), pos: i < k ? POS[i] : '' })), g = (x: object = {}) => ({ id: 'a', status: 'draft', moved: false, date: '2027-01-09', time: '10:30', meet: '09:45', mins: 90, need: 9, roster: [], ...x }) as unknown as Game;
  const T = (d: number, h = 8) => new Date(2027, 0, d, h), see = (x: object, d: number, h = 8, staff = true) => { const r = todo(g(x), staff, T(d, h)); return r && `${r.t}|${r.c}`; };
  test('缺人：3 天內才醒目', () => expect([see({}, 1), see({}, 6), see({ roster: ro(7) }, 1), see({ roster: ro(7), status: 'set' }, 8)]).toEqual(['還沒選人|', '還沒選人|warn', '還差 2 人|', '還差 2 人|warn']));
  test('守位到集合後才提醒', () => expect([see({ roster: ro(9) }, 9, 8), see({ roster: ro(9) }, 9, 10), see({ roster: ro(9), status: 'set' }, 9, 8), see({ roster: ro(9), status: 'set' }, 9, 10), see({ roster: ro(9, 9), status: 'set' }, 9, 10)]).toEqual(['可以確定了|ok', '守位沒排完|warn', null, '守位沒排完|warn', null]));
  test('過了時間沒有記錄；延期、取消、比賽中照原本顯示', () => { expect([see({ roster: ro(9) }, 9, 14), see({}, 12)]).toEqual(['沒有記錄|', '沒有記錄|']); expect([see({ moved: true }, 8), see({ status: 'cancel' }, 8), see({ status: 'live' }, 9), see({ status: 'done' }, 9)]).toEqual([null, null, null, null]); });
  test('家長和沒登入的人只在 3 天內看到還差幾人', () => expect([see({}, 8, 8, false), see({ roster: ro(7) }, 8, 8, false), see({ roster: ro(7) }, 1, 8, false), see({ roster: ro(9) }, 8, 8, false), see({}, 12, 8, false)]).toEqual([null, '還差 2 人|warn', null, null, null]));
});
