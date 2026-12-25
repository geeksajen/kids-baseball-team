import { Timestamp } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { emptyPlayer, type Game, type PlayEv } from '../src/model';
import { replay, sum, summary } from '../src/play';
import { build, pastOf, play, type Snap } from '../src/sim';

const NAMES = ['王小宇', '李阿哲', '陳小杰', '林安安', '張大樹', '吳小辰', '周樂樂', '黃凱凱', '許小恩', '蔡小米', '鄭小安', '謝小風'];
const players = NAMES.map((name, i) => ({ ...emptyPlayer, id: `p${i}`, name, no: String(i + 1), pos: i === 3 ? ['投手'] : [], at: 0, rev: '' })) as Snap['players'];
const G = (id: string, us: number | null, them: number | null, x: object = {}) => ({ id, date: '2026-10-17', time: '14:00', meet: '', opp: '藍鯨隊', venue: '社區棒球場', type: '聯賽', side: '未定', mins: 90, need: 9, note: '', status: 'set', moved: false, roster: [], pids: [], at: 0, rev: 'r', lg: { season: '', no: id, date: '', time: '', venue: '', opp: '', us, them }, ...x }) as unknown as Snap['games'][0];
const again = (g: ReturnType<typeof play>) => replay(g.game, g.evs.map(e => ({ ...e, ts: Timestamp.fromMillis(e.ts) }) as PlayEv));

describe('模擬比賽', () => {
  test('比分和聯盟公布的一樣，每一筆都是合理的記錄，總結和重算相同', () => {
    for (const [us, them] of [[0, 17], [17, 6], [2, 7], [1, 10], [0, 0], [25, 0], [3, 3]]) for (const k of ['a', 'b', 'c']) {
      const g = play(G(`${k}${us}-${them}`, us, them), players), r = again(g), s = g.game.live.sum!;
      expect([sum(s.us), sum(s.them), r.skip.length]).toEqual([us, them, 0]); expect(summary(r.p, g.game.roster)).toEqual(s); expect([s.us.length, s.them.length]).toEqual([5, 5]);
    }
  });
  test('沒有比分的隨機產生；重新整理結果一樣；打者都輪得到，有兩位以上投手', () => {
    const a = play(G('x', null, null), players), b = play(G('x', null, null), players), s = a.game.live.sum!; expect(a).toEqual(b);
    expect(a.game.roster.length).toBeGreaterThanOrEqual(10); expect(a.game.roster.every(r => s.by[r.id].pa)).toBe(true); expect(Object.values(s.by).filter(t => t.pn).length).toBeGreaterThan(1);
  });
  test('球員不夠時用支援補到 9 人；原本排好的名單照用', () => {
    expect(play(G('y', 1, 2), players.slice(0, 2)).game.roster.filter(r => r.guest)).toHaveLength(7);
    const own = play(G('z', 1, 2), players).game.roster.map((r, i) => ({ ...r, id: `k${i}` })); expect(play(G('z', 1, 2, { roster: own }), players).game.roster).toEqual(own);
  });
});
test('只模擬過去、沒取消、沒記錄過的比賽，其他照原樣；比賽裡沒有全名', () => {
  const live = { first: true, all: true, t0: 0, end: 1, order: [], pos: {} }, games = [G('g1', 1, 2), G('g2', 0, 0, { status: 'cancel' }), G('g3', 0, 0, { status: 'done', live }), G('g4', null, null, { date: '2026-12-30' })], now = new Date('2026-12-25T10:10:00');
  expect(pastOf(games as unknown as Game[], now).map(g => g.id)).toEqual(['g1']);
  const s: Snap = { tid: 't', me: '管理員', team: { name: '範例少棒隊', mins: 90, need: 9 } as Snap['team'], players, games, league: null, url: '', evs: { g3: [{ id: 'e1', k: 'half', uid: 'u', nick: '範○', t: 1, ts: 1, x: {} }] } }, before = JSON.stringify(s), out = new Map(build(s, now));
  expect(JSON.stringify(s)).toBe(before);
  expect(['g1', 'g2', 'g3', 'g4', 'sim-now'].map(g => out.get(`teams/t/games/${g}`)!.status)).toEqual(['done', 'cancel', 'done', 'set', 'set']); expect(out.has('teams/t/games/g3/ev/e1')).toBe(true);
  expect(out.get('teams/t/games/sim-now')).toMatchObject({ date: '2026-12-25', time: '10:30' });
  const pub = JSON.stringify([...out].filter(([p]) => /games|pub/.test(p))); expect(NAMES.every(n => !pub.includes(n))).toBe(true);
});
