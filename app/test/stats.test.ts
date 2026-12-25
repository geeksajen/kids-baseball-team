import { describe, expect, test } from 'vitest';
import { POS, type Entry, type Game, type GameStatus, type PlayEv, type Sum } from '../src/model';
import { batter, begin, guess, key, replay, summary, sum, who, type Res } from '../src/play';
import * as T from '../src/stats';

const entry = (id: string, pid: string | null, x: Partial<Entry> = {}): Entry => ({ id, pid, name: pid ?? '學長', no: '', pos: '', guest: !pid, ...x });
const game = (date: string, roster: Entry[], s: Partial<Sum> | null, x: Partial<Game> = {}): Game => ({
  id: `g${date}`, date, time: '10:00', meet: '', opp: '藍鯨隊', venue: '球場', type: '友誼賽', side: '未定', mins: 90, need: 9, note: '', status: 'done' as GameStatus, moved: false, roster, pids: [], at: null as never, rev: 'x',
  live: { first: true, all: false, t0: 0, end: 1, order: [], pos: {}, ...(s && { sum: { us: [0], them: [0], by: {}, pas: {}, n: 0, ...s } }) }, ...x,
});
const A = T.isP('a'), all = () => true;

describe('期間', () => {
  test('學年是 9/1 到隔年 8/31', () => { expect(['2026-08-31', '2026-09-01', '2026-12-31', '2027-01-01', '2027-08-31', '2027-09-01'].map(T.termOf)).toEqual([2025, 2026, 2026, 2026, 2026, 2027]); expect(T.spanName(2026)).toBe('115 學年度'); expect(T.spanName('all')).toBe('生涯'); });
  test('只計入已結束且有記錄的；取消、記錄中、沒記錄的都不算', () => {
    const s = { by: { r: { pa: 1, ab: 1, h: 1, tb: 1, obd: 1 } } }, R = [entry('r', 'a')], L = [game('2026-10-01', R, s), game('2026-08-31', R, s), game('2026-10-02', R, s, { status: 'cancel' }), game('2026-10-03', R, s, { status: 'live' }), game('2026-10-04', R, null), game('2026-10-05', R, null, { live: undefined })];
    expect(T.inSpan(L, 2026).map(g => g.date)).toEqual(['2026-10-01']); expect(T.inSpan(L, 'all').map(g => g.date)).toEqual(['2026-08-31', '2026-10-01']); expect(T.total(T.inSpan(L, 'all'), A)).toMatchObject({ g: 2, h: 2 });
    expect(T.spans(L, '2027-09-01')).toEqual([2027, 2026, 2025, 'all']); expect(T.spans([], '2026-12-25')).toEqual([2026, 'all']);
  });
});

describe('合計', () => {
  test('比率的顯示', () => { expect([T.avg(1, 3), T.avg(3, 3), T.avg(0, 4), T.avg(0, 0), T.avg(5, 16)]).toEqual(['.333', '1.000', '.000', '–', '.313']); expect([T.per(7, 2), T.per(1, 0), T.pct(2, 3), T.pct(0, 0)]).toEqual(['3.5', '–', '67%', '–']); });
  test('依名單的 pid 連到球員，每場的名單編號不同也算同一人；學長計入全隊', () => {
    const L = [game('2026-10-01', [entry('x1', 'a'), entry('x2', 'b'), entry('x3', null)], { by: { x1: { pa: 2, ab: 2, h: 1, tb: 2, h2: 1, obd: 2 }, x2: {}, x3: { pa: 1, obd: 1, bb: 1 } }, pas: { x1: ['H2', 'K'], x3: ['BB'] } }), game('2026-10-08', [entry('y9', 'a'), entry('x1', 'b')], { by: { y9: { pa: 1, obd: 1, hp: 1, pn: 9, po: 4, pr: 2 }, x1: { r: 1 } } })];
    expect(T.total(L, A)).toMatchObject({ g: 2, pg: 1, pa: 3, ab: 2, h: 1, on: 2, obd: 3, tb: 2, pn: 9, po: 4 }); expect(T.total(L, T.isP('b'))).toMatchObject({ g: 2, pa: 0, r: 1, pg: 0 }); expect(T.total(L, all)).toMatchObject({ g: 2, pa: 4, on: 3 }); expect(T.total(L, r => !r.pid)).toMatchObject({ g: 1, bb: 1 }); expect(T.results(L[0], A)).toEqual(['H2', 'K']);
  });
  test('在名單上但沒上場，不算出賽', () => { const g = game('2026-10-01', [entry('r', 'a')], { by: {} }); expect(T.played(g, A)).toBe(false); expect(T.total([g], A).g).toBe(0); });
  test('戰績', () => { const R = [entry('r', 'a')], s = T.scores([game('2026-10-01', R, { us: [1, 2], them: [0, 2] }), game('2026-10-02', R, { us: [1], them: [4] }), game('2026-10-03', R, { us: [2], them: [2] })]); expect(s.map(x => [x.us, x.them])).toEqual([[3, 2], [1, 4], [2, 2]]); expect(T.record(s)).toEqual({ win: 1, lose: 1, tie: 1 }); });
  test('亮點：並列全部列出，沒有人有就不顯示', () => { const row = (h: number, pa: number) => ({ t: { ...T.total([], all), h, pa } }), L = [row(2, 4), row(3, 5), row(3, 9)]; expect(T.best(L, t => t.h)).toEqual([L[1], L[2]]); expect(T.best(L, t => t.sb)).toEqual([]); expect(T.best(L, t => t.h, t => t.pa < 5)).toEqual([L[0]]); });
});

describe('里程碑', () => {
  const R = [entry('r', 'a')], g = (d: string, x: object) => game(d, R, { by: { r: x } });
  test('不管輸入順序，依比賽日期找出達成的那場；一場跨過好幾個目標都列出', () => {
    const m = T.miles([g('2026-11-01', { pa: 6, h: 6, tb: 7, h2: 1, rbi: 1 }), g('2026-10-01', { pa: 4, h: 4, tb: 4, sb: 1 })], 'a');
    expect(m.out.map(x => [x.t, x.g.date.slice(5)])).toEqual([['累計上壘 10 次', '11-01'], ['累計安打 10 支', '11-01'], ['累計安打 5 支', '11-01'], ['第一分打點', '11-01'], ['第一支長打', '11-01'], ['第一次盜壘', '10-01'], ['第一支安打', '10-01'], ['第一次出賽', '10-01']]);
    expect(m.goal).toEqual({ left: 3, at: 5, what: '出賽', unit: '場' });
  });
  test('沒出賽過就沒有；取消的比賽不算；全部達成後沒有下一個目標', () => { expect(T.miles([], 'a')).toEqual({ out: [], goal: null }); expect(T.miles([{ ...g('2026-10-01', { h: 1 }), status: 'cancel' }], 'a').out).toEqual([]); const L = Array.from({ length: 50 }, (_, i) => g(`2026-10-${10 + i}`, {})); expect(T.miles(L, 'a').goal).toBeNull(); });
});

/* 用比賽引擎隨機打幾場，再直接從逐筆記錄獨立計算一次，兩邊要相同 */
test('和逐筆記錄直接計算的結果相同，更正也算進去', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = <X,>(a: X[]) => a[Math.floor(rnd() * a.length)], RES: Res[] = ['H1', 'H2', 'H3', 'HR', 'BB', 'HP', 'E', 'FC', 'K', 'GO', 'FO', 'SH', 'Q'];
  const want: Record<string, Record<string, number>> = {}, add = (pid: string, k: string, v = 1) => { (want[pid] ??= {})[k] = (want[pid][k] ?? 0) + v; }, games: Game[] = [];
  for (let n = 0; n < 6; n++) {
    const roster = POS.map((pos, i) => entry(`${n}-${(i + n) % 9}`, i === 8 ? null : `p${i}`, { pos })), pid = (id: string) => roster.find(r => r.id === id)!.pid ?? 'guest', live = begin(roster, n % 2 === 0, false, 0), evs: PlayEv[] = [];
    const put = (k: PlayEv['k'], x: object) => evs.push({ id: `e${n}-${evs.length}`, k, uid: 'a', nick: 'a', t: evs.length, ts: { seconds: evs.length, nanoseconds: 0 } as never, x: x as never }), now = () => replay({ live, roster }, evs).p;
    for (let i = 0; i < 90; i++) {
      const p = now(), k = key(p);
      if (p.bat) { const res = pick(RES), rid = batter(p); put('ab', { key: k, rid, res, d: guess(p, res) }); }
      else { const r = pick(['ball', 'strike', 'foul', 'play']), end = pick(['h', 'out', 'e']); put('p', { key: k, rid: who(p, '投手'), r, ...(r === 'play' && { end, n: end === 'h' ? 1 : 0 }) }); }
    }
    const first = evs.find(e => e.k === 'ab')!; put('fix', { t: first.id, res: 'HR', rbi: 1 });
    const r = replay({ live, roster }, evs); expect(r.skip).toEqual([]);
    for (const e of r.p.log) { for (const x of e.runs) add(pid(x), 'r'); if (e.k === 'ab') { add(pid(e.rid), 'pa'); if (/^H\d|HR/.test(e.res!)) { add(pid(e.rid), 'h'); add(pid(e.rid), 'on'); } else if (e.res === 'BB' || e.res === 'HP') add(pid(e.rid), 'on'); if (!['BB', 'HP', 'SH', 'Q'].includes(e.res!)) add(pid(e.rid), 'ab'); if (e.rbi) add(pid(e.rid), 'rbi', e.rbi); } if (e.k === 'p') { add(pid(e.rid), 'pn'); if (e.end === 'k') add(pid(e.rid), 'pk'); if (e.o) add(pid(e.rid), 'po', e.o); } }
    games.push(game(`2026-10-1${n}`, roster, summary(r.p, roster), { live: { ...live, sum: summary(r.p, roster) } }));
  }
  for (const [id, x] of Object.entries(want)) expect(T.total(games, r => (r.pid ?? 'guest') === id)).toMatchObject({ g: 6, ...x });
  const t = T.total(games, all); for (const k of ['pa', 'h', 'r', 'pn'] as const) expect(t[k]).toBe(Object.values(want).reduce((a, x) => a + (x[k] ?? 0), 0)); expect(t.r).toBe(sum(T.scores(games).map(x => x.us)));
});
test('總結比較不管欄位順序', () => { expect(T.same({ a: 1, b: { c: [1, 2], d: 0 } }, { b: { d: 0, c: [1, 2] }, a: 1 })).toBe(true); expect(T.same({ a: [1, 2] }, { a: [2, 1] })).toBe(false); expect(T.same({ a: 1 }, { a: 1, b: 2 })).toBe(false); expect(T.same({}, undefined)).toBe(false); expect(T.same([], {})).toBe(false); });
