import { describe, expect, test } from 'vitest';
import { halves, mileCard, playerCard, teamCard } from '../src/cards';
import { emptyPlayer, type Entry, type Game, type Player, type Sum } from '../src/model';
import type { Res } from '../src/play';
import * as T from '../src/stats';

const P = (id: string, name: string, x: Partial<Player> = {}) => ({ ...emptyPlayer, id, name, ...x }) as Player, R = (id: string) => ({ id, pid: id, name: id, no: '', pos: '', guest: false }) as Entry;
const G = (date: string, by: Record<string, object>, pas: Record<string, Res[]> = {}, us = 3, them = 1) => ({ id: date, date, time: '10:00', opp: '藍鯨隊', status: 'done', roster: Object.keys(by).map(R), live: { sum: { us: [us], them: [them], by, pas, n: 0 } as unknown as Sum } }) as unknown as Game;
const kid = P('a', '王小宇', { no: '7', pos: ['投手'], throws: '右', bats: '左右', grade: '五年級', school: '秘密國小' }), hot = { pa: 3, ab: 2, h: 1, bb: 1, tb: 2, h2: 1, obd: 3, rbi: 2, pn: 20, ps: 12, po: 4, pk: 2 }, cold = { pa: 4, ab: 4, h: 0, obd: 4, k: 3, r: 1 };
const card = (list: Game[], x: object = {}) => { const c = playerCard({ p: kid, team: '範例隊', span: 2026, list, miles: T.miles(list, 'a'), hide: false, ...x }); if (c.k !== 'player') throw 0; return c; };

describe('分享圖的內容', () => {
  const L = [G('2026-10-01', { a: hot }, { a: ['H2', 'BB', 'K'] })];
  test('球員卡', () => expect(card(L)).toMatchObject({ name: '王小宇', no: '7', info: ['投手', '右投，左右開弓'], figs: [['.500', '打擊率'], ['.667', '上壘率'], ['1.000', '長打率']], line: '1 場 3 打席，1 支安打、2 分打點', tip: '最近一場，對 藍鯨隊', chips: [{ t: '二安', on: true }, { t: '保送', on: true }, { t: '三振', on: false }] }));
  test('投球', () => expect(card(L, { pitch: true })).toMatchObject({ figs: [['1.1', '投球局數'], ['2', '三振'], ['60%', '好球率']], line: '投球 1 場，共 20 球', tip: '最近達成' }));
  test('數字不好看時改放次數和里程碑，不放大低打擊率', () => { const c = card([G('2026-10-01', { a: cold }, { a: ['K', 'K', 'K', 'GO'] })]); expect(c.figs).toEqual([['1', '出賽'], ['1', '得分']]); expect(c.tip).toBe('最近達成'); expect(JSON.stringify(c)).not.toMatch(/三振|\.000|打擊率/); });
  test('遮字時沒有全名；年級和學校一律不放', () => {
    const m = T.miles(L, 'a').out[0], all = (hide: boolean) => JSON.stringify([card(L, { hide }), mileCard({ p: kid, team: '範例隊', m, hide }), teamCard({ team: '範例隊', span: 2026, list: L, players: [kid], hide })]);
    expect(all(true)).not.toContain('王小宇'); expect(all(true).match(/王○宇/g)!.length).toBeGreaterThan(2); expect(all(false)).toContain('王小宇'); expect(all(false)).not.toMatch(/五年級|秘密/);
  });
  test('里程碑', () => { expect(['第一支全壘打', '投手第一次三振', '累計安打 10 支', '累計投手三振 25 次'].map(halves)).toEqual([['第一支', '全壘打！'], ['投手第一次', '三振！'], ['累計安打', '10 支！'], ['累計投手三振', '25 次！']]); expect(mileCard({ p: kid, team: 'x', m: { t: '第一支安打', g: L[0] }, hide: false })).toMatchObject({ when: '10/1 對 藍鯨隊', line: '2 打數 1 安打，1 次保送，2 分打點' }); expect(mileCard({ p: kid, team: 'x', m: { t: '第一次出賽', g: G('2026-10-01', { a: { pa: 2, ab: 2, k: 2, obd: 2 } }) }, hide: false })).toMatchObject({ line: '' }); });
  test('球隊戰績：最近三場由新到舊，隱藏的球員不列', () => { const list = [1, 2, 3, 4].map(i => G(`2026-10-0${i}`, { a: hot, b: { ...hot, h: 9 } }, {}, i, 2)), c = teamCard({ team: 'x', span: 2026, list, players: [kid, P('b', '李阿哲', { status: 'hidden' })], hide: false }); expect(c).toMatchObject({ win: 2, lose: 1, tie: 1, line: '總得分 10，總失分 8', tops: [['安打', '王小宇', '4 支'], ['打點', '王小宇', '8 分'], ['投手三振', '王小宇', '8 次']] }); expect(c.k === 'team' && c.games.map(g => g.d)).toEqual(['10/4', '10/3', '10/2']); });
});
