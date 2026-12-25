import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
// @ts-expect-error 抓取程式是沒有型別的純 JavaScript
import { readPage } from '../../league/parse.mjs';
import { choices, cleanUrl, HOST, LEAGUE_URL, match, plan, preview, readSchedule, result, teams } from '../src/league';
import type { Game, League, Schedule } from '../src/model';
import * as ops from '../src/ops';

// 虛構隊伍，排版和聯盟網頁相同：合併的日期、空白的日期、壞掉的巢狀表格、跨年
const row = (d: string, no: string, t: string, a: string, sa: string, b: string, sb: string, v = '甲球場', n = '') => `<tr><td></td>${d}<td>${no}</td><td data-value='0.5'>${t}</td><td>${a}</td><td>${sa}</td><td>${b}</td><td>${sb}</td><td>${v}</td><td>${n}</td><td></td></tr>`;
const table = (rows: string) => `<!DOCTYPE html><style>td{}</style><body><table><tr><td colspan='11'>某聯盟 2026年U12第五季秋季賽程 (Schedule)</td></tr><tr><td></td>${['日期', '編號', '時間', '對戰組合', '分數', '對戰組合', '分數', '地點', '備註'].map(x => `<td>${x}</td>`).join('')}<td></td></tr>${rows}<tr><td colspan='11'></td></tr></table>`;
const page = (rows: string) => `<html><div data-code="${'<p>別的嵌入</p>'.replace(/</g, '&lt;')}"></div><div data-code="${table(rows).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"></div>`;
const ROWS = row("<td rowspan='3'>11/14(六)</td>", '1', '8:00', '藍鯨隊', '3', '黑熊隊', '10', '甲球場', '原8/22') + row('', '2', '09:30', "<div><table cellpadding='0'><tr><td>黑熊隊</td></tr></table></div>", '5', '飛鷹 &amp; 友', '5') + row('', '3', '11:00', '藍鯨隊', '', '飛鷹 &amp; 友', '')
  + row('<td>12/26(六)</td>', 'G1', '8:00', '黑熊隊', '', '藍鯨隊', '', '乙球場') + row('<td></td>', 'G2', '14:00', '黑熊隊', '', '飛鷹 &amp; 友', '') + row('<td>1/9(六)</td>', 'G3', '8:00', '藍鯨隊', '', '黑熊隊', '') + row('<td>待定</td>', 'G4', '', '藍鯨隊', '', '黑熊隊', '');
const load = (rows = ROWS) => readSchedule({ url: LEAGUE_URL, ...readPage(page(rows)), checked: '2026-12-01T00:00:00Z', error: '' })!;
const T = { name: '範例隊', mins: 90, need: 9, hide: false }, C: League = { team: '黑熊隊', lead: 45 }, NOW = '2026-12-01';
const run = (d: Schedule, games: Game[] = [], c = C) => plan(d, c, T, games, NOW);
const swap = (d: Schedule, no: string, x: object): Schedule => ({ ...d, games: d.games.map(g => g.no === no ? { ...g, ...x } : g) });

describe('讀懂聯盟網頁', () => {
  test('合併、空白日期、巢狀表格、跨年', () => {
    const d = load(); expect(d.season).toBe('2026-U12-5');
    expect(d.games.map(g => [g.no, g.date, g.time, g.a, g.sa, g.b, g.sb].join())).toEqual(['1,2026-11-14,08:00,藍鯨隊,3,黑熊隊,10', '2,2026-11-14,09:30,黑熊隊,5,飛鷹 & 友,5', '3,2026-11-14,11:00,藍鯨隊,,飛鷹 & 友,',
      'G1,2026-12-26,08:00,黑熊隊,,藍鯨隊,', 'G2,2026-12-26,14:00,黑熊隊,,飛鷹 & 友,', 'G3,2027-01-09,08:00,藍鯨隊,,黑熊隊,']);
    expect(d.games[0].note).toBe('原8/22'); expect(teams(d)).toHaveLength(3);
  });
  test('版面改了就報錯，不會變成空的賽程', () => { expect(() => readPage('<html></html>')).toThrow(); expect(() => readPage(page(''))).toThrow(); });
  test('檔案格式不對就不採用', () => { expect(readSchedule({})).toBeNull(); expect(readSchedule(null)).toBeNull(); expect(readSchedule({ ...load(), games: [{ no: '../x' }] })!.games).toEqual([]); });
  test('網址', () => { expect(cleanUrl('https://www.武士.net/賽程/u12賽程表')).toBe(LEAGUE_URL); expect(cleanUrl('https://example.com/')).toBe(''); expect(cleanUrl(HOST.replace('.net/', '.net.evil.com/'))).toBe(''); expect(cleanUrl('亂打')).toBe(''); });
});

describe('比對', () => {
  test('只挑自己的比賽，比分站在自己這邊', () => {
    const p = run(load()); expect(p.create.map(g => [g.id, g.opp, g.status, g.meet, result(g)].join())).toEqual(['lg-2026-U12-5-1,藍鯨隊,done,,10：3 勝', 'lg-2026-U12-5-2,飛鷹 & 友,done,,5：5 和', 'lg-2026-U12-5-G1,藍鯨隊,draft,07:15,', 'lg-2026-U12-5-G2,飛鷹 & 友,draft,13:15,', 'lg-2026-U12-5-G3,藍鯨隊,draft,07:15,']);
    expect(run(load(), p.create)).toEqual({ create: [], update: [], gone: [] });
  });
  const all = run(load()).create, g1 = all[2], rest = all.filter(g => g !== g1);
  test('改期：名單和備註保留，集合時間跟著移動，回到籌備中', () => {
    const mine: Game = { ...g1, status: 'set', note: '帶水', roster: [{ id: 'a', pid: 'p', name: '小宇', no: '7', pos: '投手', guest: false }] };
    const p = run(swap(load(), 'G1', { date: '2027-01-02', time: '10:00', venue: '丙球場' }), [...rest, mine]); expect(p.update).toHaveLength(1);
    const v = preview([mine], p)[0]; expect(v).toMatchObject({ date: '2027-01-02', time: '10:00', venue: '丙球場', meet: '09:15', status: 'draft', moved: true, note: '帶水', roster: mine.roster });
  });
  test('隊務自己改過的不會被蓋回去', () => expect(run(load(), [...rest, { ...g1, time: '08:30', venue: '丁球場' }]).update).toEqual([]));
  test('公布比分後自動結束', () => expect(run(swap(load(), 'G1', { sa: 2, sb: 4 }), all).update[0]).toMatchObject({ what: '聯盟公布比分', x: { status: 'done', moved: false, lg: { us: 2, them: 4 } } }));
  test('取消的比賽不會自己恢復', () => expect(run(swap(load(), 'G1', { venue: '丙球場' }), [...rest, { ...g1, status: 'cancel' }]).update[0].x.status).toBeUndefined());
  test('先前手動建立的接上，不重複', () => { const { lg: _, ...old } = g1, p = run(load(), [...rest, { ...old, id: 'manual', meet: '07:00' }]); expect(p.create).toEqual([]); expect(p.update).toMatchObject([{ g: { id: 'manual' }, what: '連結聯盟賽程' }]); expect(p.update[0].x.moved).toBeUndefined(); });
  test('同一天對同一隊兩場，不會接錯', () => {
    const { lg: _, ...old } = g1, d = load(); d.games.push({ ...d.games[3], no: 'G9', time: '15:00' });
    const p = run(d, [...rest, { ...old, id: 'manual' }]); expect(p.update.map(u => u.x.lg!.no)).toEqual(['G1']); expect(p.create.map(g => g.lg!.no)).toEqual(['G9']);
  });
  test('從賽程消失只提醒', () => { const d = load(); d.games = d.games.filter(g => g.no !== 'G1'); expect(run(d, all)).toEqual({ create: [], update: [], gone: [g1.id] }); });
  test('找不到隊名或換季時不動舊比賽', () => { expect(run(load(), all, { team: '改名隊', lead: 0 })).toEqual({ create: [], update: [], gone: [] }); expect(run({ ...load(), season: '2027-U12-6' }, all).gone).toEqual([]); });
});

describe('建立比賽的選項', () => {
  const G = (opp: string, venue: string) => ({ opp, venue }) as Game, c = choices(load(), '黑熊隊', [G('藍鯨隊', '新球場'), G('山貓隊', '甲球場'), G('黑熊隊', '新球場')]);
  test('聯盟隊伍排前面，不含自己；以前填過的接在後面，不重複', () => { expect(c.opp.league).not.toContain('黑熊隊'); expect(c.opp.league).toContain('藍鯨隊'); expect(c.opp.past).toEqual(['山貓隊']); expect(c.venue.league[0]).toBe('甲球場'); expect(c.venue.past).toEqual(['新球場']); });
  test('沒有聯盟賽程時只有以前填過的', () => expect(choices(null, '', [G('山貓隊', '新球場')])).toEqual({ opp: { league: [], past: ['山貓隊'] }, venue: { league: [], past: ['新球場'] } }));
  test('簡稱只有一個符合時才對應', () => { const o = { league: ['親子勇士白', '親子勇士藍', '新北光芒'], past: [] }; expect(['光芒', '親子勇士', '新 北光芒', '別隊'].map(x => match(o, x))).toEqual(['新北光芒', '親子勇士', '新北光芒', '別隊']); });
});

describe('寫入與權限', () => {
  let env: RulesTestEnvironment, tid: string;
  const as = (id: string, p: 'google.com' | 'anonymous') => env.authenticatedContext(id, { firebase: { sign_in_provider: p, identities: {} } }).firestore() as unknown as Firestore;
  const boss = { uid: 'boss', nick: '管理員', tid: '' }, mom = { uid: 'mom', nick: '媽媽', tid: '' }, B = () => as('boss', 'google.com'), M = () => as('mom', 'google.com');
  beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-league', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
  afterAll(() => env.cleanup());
  beforeEach(async () => { await env.clearFirestore(); tid = boss.tid = mom.tid = await ops.setup(B(), 'boss', '管理員', T.name); await ops.setNick(M(), 'mom', '媽媽'); });
  const games = async () => (await getDocs(collection(B(), 'teams', tid, 'games'))).docs.map(d => ({ id: d.id, ...d.data() }) as Game);
  test('匯入、重複執行、改期', async () => {
    const db = B(); expect(await ops.syncLeague(db, boss, load(), C, T)).toBe(5); expect(await ops.syncLeague(db, boss, load(), C, T)).toBe(0); expect(await games()).toHaveLength(5);
    expect(await ops.syncLeague(db, boss, swap(load(), 'G1', { venue: '丙球場' }), C, T)).toBe(1); expect((await games()).find(g => g.lg!.no === 'G1')!.venue).toBe('丙球場');
  });
  test('兩支手機同時匯入也不會重複', async () => { await Promise.allSettled([ops.syncLeague(B(), boss, load(), C, T), ops.syncLeague(B(), boss, load(), C, T)]); await ops.syncLeague(B(), boss, load(), C, T); expect(await games()).toHaveLength(5); });
  test('網址只有管理員能改，家長不能設定隊伍；沒登入也看得到', async () => {
    const out = env.unauthenticatedContext().firestore() as unknown as Firestore, conf = (db: Firestore) => doc(db, 'teams', tid, 'conf/league');
    await assertFails(ops.setLeagueUrl(M(), LEAGUE_URL)); await assertSucceeds(ops.setLeagueUrl(B(), LEAGUE_URL)); await assertFails(ops.setLeague(M(), mom, C)); await assertSucceeds(ops.setLeague(B(), boss, C));
    await assertSucceeds(getDoc(doc(out, 'public/league'))); await assertSucceeds(getDoc(conf(out))); await assertFails(ops.syncLeague(M(), mom, load(), C, T)); await assertFails(deleteDoc(conf(M())));
    for (const url of ['https://example.com/', 'http://www.xn--zqsx34b.net/', 'https://www.xn--zqsx34b.net/a b', `${HOST}?x=<`]) await assertFails(setDoc(doc(B(), 'public/league'), { url }));
    await assertFails(setDoc(doc(B(), 'public/league'), { url: LEAGUE_URL, team: '黑熊隊' })); await assertSucceeds(ops.setLeague(B(), boss, null));
  });
});
