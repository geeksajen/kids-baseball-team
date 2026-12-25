import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { emptyPlayer, type Ask, POS, type Entry, type Game, type Live, type PlayEv } from '../src/model';
import * as ops from '../src/ops';
import { batter, begin, bench, fresh, guess, ip, key, place, replay, summary, sum, tally, who, type Res } from '../src/play';

const roster: Entry[] = [...POS, '', ''].map((pos, i) => ({ id: `r${i + 1}`, pid: null, name: `球員${i + 1}`, no: String(i + 1), pos, guest: false }));
const G = (first = true, all = false, ro = roster) => ({ roster: ro, live: begin(ro, first, all, 0) as Live });
/* 模擬多支手機：先用自己看到的局面產生紀錄，再送到伺服器 */
let N = 0;
const ev = (k: PlayEv['k'], x: object, uid = 'a', at: number | null = ++N): PlayEv => ({ id: `e${++N}`, k, uid, nick: uid, t: N, ts: at === null ? null : { seconds: at, nanoseconds: 0 } as never, x: x as never });
class Phone {
  constructor(public g: ReturnType<typeof G>, public seen: PlayEv[], public uid = 'a') {}
  get r() { return replay(this.g, this.seen); }
  get p() { return this.r.p; }
  put(k: PlayEv['k'], x: object = {}) { const e = ev(k, { key: key(this.p), ...x }, this.uid); this.seen.push(e); return e; }
  ab(res: Res, d?: (number | null)[]) { return this.put('ab', { rid: batter(this.p), res, d: d ?? guess(this.p, res) }); }
  pit(r: string, end?: string, n = 0) { return this.put('p', { r, rid: who(this.p, '投手'), ...(end ? { end, n } : {}) }); }
}
const score = (x: Phone) => `${sum(x.p.us)}:${sum(x.p.them)}`;

describe('一個人記錄', () => {
  test('打擊、得分、打點、換局', () => {
    const a = new Phone(G(), []); a.ab('H1'); a.ab('H2'); a.ab('HR'); expect(score(a)).toBe('3:0'); expect(tally(a.p, 'r3')).toMatchObject({ hr: 1, rbi: 3, r: 1, tb: 4 });
    a.ab('K'); a.ab('GO'); a.ab('FO'); expect(a.p).toMatchObject({ i: 1, bat: false, outs: 0, n: 6 }); expect(batter(a.p)).toBe('r7'); expect(a.r.skip).toEqual([]);
  });
  test('投球：四壞、三振、界外不會三振、雙殺不會超過三出局', () => {
    const a = new Phone(G(false), []); for (let i = 0; i < 4; i++) a.pit('ball'); a.pit('strike'); a.pit('foul'); a.pit('foul'); expect(a.p.c).toEqual([0, 2]); a.pit('strike'); expect(a.p.outs).toBe(1);
    a.pit('play', 'h', 2); a.pit('play', 'out'); a.pit('play', 'dp'); expect(a.p).toMatchObject({ bat: true, i: 1 }); expect(tally(a.p, 'r1')).toMatchObject({ pn: 11, pbb: 1, pk: 1, ph: 1, pr: 2, po: 3 }); expect(ip(3)).toBe('1'); expect(ip(5)).toBe('1.2'); expect(score(a)).toBe('0:2');
  });
  test('盜壘、跑壘出局、前面有人不能前進', () => {
    const a = new Phone(G(), []); a.ab('H1'); a.put('run', { b: 1, how: 'sb' }); expect(a.p.b).toEqual([null, 'r1', null]); a.ab('BB'); a.put('run', { b: 1, how: 'sb' }); expect(a.r.skip[0].why).toContain('前面的壘包有人');
    a.put('run', { b: 2, how: 'home' }); expect(score(a)).toBe('1:0'); a.put('run', { b: 1, how: 'out' }); expect(a.p.outs).toBe(1); expect(tally(a.p, 'r1')).toMatchObject({ sb: 1, r: 1 });
  });
  test('拖拉推進：前面讓位、不能退回和超越', () => { expect(place([1, 2, null, null], 0, 2)).toEqual([2, 3, null, null]); expect(place([1, 2, 3, null], 2, 4)).toEqual([1, 2, 4, null]); expect(typeof place([1, 2, null, null], 1, 1)).toBe('string'); expect(typeof place([1, 2, 3, null], 2, 1)).toBe('string'); expect(place([1, 2, 3, 4], 0, 4)).toEqual([4, 4, 4, 4]); });
  test('代打接手守位和棒次，換投手，指定打擊不列投手', () => {
    const a = new Phone(G(), []); a.put('sub', { a: 'r10', c: 'r1', pos: '投手' }); expect(batter(a.p)).toBe('r10'); expect(who(a.p, '投手')).toBe('r10'); expect(bench(a.p, roster).map(r => r.id)).toEqual(['r1', 'r11']);
    a.put('sub', { a: 'r2', c: 'r10', pos: '投手', from: '捕手' }); expect([who(a.p, '投手'), who(a.p, '捕手')]).toEqual(['r2', 'r10']);
    const dh = roster.map(r => r.id === 'r10' ? { ...r, pos: '指定打擊' } : r); expect(begin(dh, true, false, 0).order).not.toContain('r1'); expect(begin(roster, true, true, 0).order).toHaveLength(11);
  });
  test('輪流打的代跑不影響棒次', () => { const a = new Phone(G(true, true), []); a.ab('H1'); a.put('sub', { a: 'r9', c: 'r1', pos: '', b: 1, from: '右外野' }); expect(a.p.b[0]).toBe('r9'); expect(a.p.order).toHaveLength(11); });
  test('復原可以一路退回，包含換局；更正和用球數', () => {
    const a = new Phone(G(), []), s: string[] = []; for (const x of ['H1', 'K', 'K', 'K'] as Res[]) { s.push(key(a.p)); a.ab(x); } expect(a.p.bat).toBe(false);
    while (s.length) { a.put('undo', { t: a.r.ok.at(-1)!.id }); expect(key(a.p)).toBe(s.pop()); }
    const h = a.ab('H1'); a.ab('H1'); a.put('fix', { t: h.id, res: 'E', rbi: 0 }); expect(tally(a.p, 'r1')).toMatchObject({ pa: 1, ab: 1 }); expect(tally(a.p, 'r1').h).toBeUndefined(); expect(a.p.b).toEqual(['r2', 'r1', null]);
    const b = new Phone(G(false), []); b.pit('ball'); b.put('count', { rid: 'r1', to: 20 }); b.put('count', { rid: 'r1', to: 20 }); expect(tally(b.p, 'r1').pn).toBe(20);
  });
  test('總結', () => { const a = new Phone(G(), []); a.ab('H2'); a.ab('H2'); const s = summary(a.p, roster); expect(s).toMatchObject({ us: [1], pas: { r1: ['H2'], r2: ['H2'] }, by: { r1: { r: 1 }, r3: {} } }); expect(s.by.r11).toBeUndefined(); expect(JSON.parse(JSON.stringify(s))).toEqual(s); });
});

describe('多人同時記錄', () => {
  const merge = (g: ReturnType<typeof G>, ...lists: PlayEv[][]) => { let t = 1e6; return replay(g, lists.flat().map(e => ({ ...e, ts: { seconds: ++t, nanoseconds: 0 } as never }))); };
  test('兩人同時記同一打席，只算一次；結果相同就不提醒', () => {
    const g = G(), base = [...new Phone(g, []).seen], a = new Phone(g, [...base], 'a'), b = new Phone(g, [...base], 'b'); a.ab('H1'); b.ab('H1');
    const r = merge(g, a.seen, b.seen); expect(r.p.n).toBe(1); expect(r.skip).toEqual([]);
    const c = new Phone(g, [], 'c'); c.ab('E'); const r2 = merge(g, a.seen, c.seen); expect(r2.p.n).toBe(1); expect(tally(r2.p, 'r1').h).toBe(1); expect(r2.skip).toHaveLength(1);
  });
  test('兩人同時按同一球只算一球，看到後再按算下一球', () => {
    const g = G(false), a = new Phone(g, [], 'a'), b = new Phone(g, [], 'b'); a.pit('ball'); b.pit('ball'); const r = merge(g, a.seen, b.seen); expect(r.p.c).toEqual([1, 0]);
    const c = new Phone(g, [...a.seen], 'c'); c.pit('ball'); expect(merge(g, c.seen).p.c).toEqual([2, 0]);
  });
  test('離線的人補傳：重複的略過，後面沒人記的接上', () => {
    const g = G(), on = new Phone(g, [], 'on'), off = new Phone(g, [], 'off'); on.ab('H1'); on.ab('K'); for (const x of ['H1', 'K', 'BB', 'H2'] as Res[]) off.ab(x);
    const r = merge(g, on.seen, off.seen); expect(r.p.n).toBe(4); expect(r.skip).toEqual([]); expect(key(r.p)).toBe(key(off.p)); expect(sum(r.p.us)).toBe(1);
  });
  test('離線的人和線上記的不同時，線上的為準，離線的列出來不遺失', () => { const g = G(), on = new Phone(g, [], 'on'), off = new Phone(g, [], 'off'); on.ab('H1'); on.ab('H1'); on.ab('H1'); off.ab('K'); off.ab('BB'); const r = merge(g, on.seen, off.seen); expect(key(r.p)).toBe(key(on.p)); expect(r.skip).toHaveLength(2); });
  test('換人和記錄打席同時發生，兩個都算', () => { const g = G(), a = new Phone(g, [], 'a'), b = new Phone(g, [], 'b'); a.put('sub', { a: 'r10', c: 'r9', pos: '右外野' }); b.ab('H1'); const r = merge(g, a.seen, b.seen); expect(r.skip).toEqual([]); expect(r.p.n).toBe(1); expect(who(r.p, '右外野')).toBe('r10'); });
  test('兩人同時按復原，只復原一筆', () => { const g = G(), s = new Phone(g, []); s.ab('H1'); s.ab('K'); const a = new Phone(g, [...s.seen]), b = new Phone(g, [...s.seen]), t = s.r.ok.at(-1)!.id; const u = [a.put('undo', { t }), b.put('undo', { t })]; expect(merge(g, s.seen, u).p.n).toBe(1); });
  test('任何順序收到，每支手機算出來都一樣；未上傳的排最後', () => {
    const g = G(), a = new Phone(g, []); for (const x of ['H1', 'BB', 'H2', 'K', 'GO', 'FO'] as Res[]) a.ab(x); a.pit('ball'); a.pit('play', 'h', 1);
    const want = JSON.stringify(a.p); for (let i = 0; i < 20; i++) expect(JSON.stringify(replay(g, [...a.seen].sort(() => Math.random() - 0.5)).p)).toBe(want);
    const pend = ev('ab', {}, 'z', null); expect(replay(g, [pend, ...a.seen]).skip.map(s => s.e.id)).toEqual([pend.id]);
  });
  test('壞掉的紀錄不會讓比賽壞掉', () => {
    const g = G(), a = new Phone(g, []); const k = key(a.p); for (const x of [{}, { key: k }, { key: k, rid: 'r1', res: 'constructor', d: [1, null, null, null] }, { key: k, rid: 'r1', res: 'H1', d: [1, 2, null, null] }, { key: k, rid: 'r1', res: 'H1', d: [9, null, null, null] }, { key: k, rid: 'r1', res: 'H1', d: 'x' }]) a.seen.push(ev('ab', x));
    for (const kk of ['run', 'p', 'sub', 'join', 'count', 'score', 'fix', 'undo', 'ask', 'no', 'zzz'] as PlayEv['k'][]) a.seen.push(ev(kk, {})); a.ab('H1'); expect(a.p.n).toBe(1); expect(a.p.us).toEqual([0]);
  });
  test('更正建議：採用或不用之後就消失', () => { const g = G(), a = new Phone(g, []), h = a.ab('H1'), q = a.put('ask', { t: h.id, res: 'E', rbi: 0 }); expect(a.r.asks).toHaveLength(1); const b = new Phone(g, [...a.seen]); b.put('no', { t: q.id }); expect(b.r.asks).toEqual([]); a.put('fix', { t: h.id, res: 'E', rbi: 0, ask: q.id }); expect(a.r.asks).toEqual([]); });
});

describe('權限', () => {
  let env: RulesTestEnvironment, gid: string, tid: string;
  const as = (id: string, p: 'google.com' | 'anonymous') => env.authenticatedContext(id, { firebase: { sign_in_provider: p, identities: {} } }).firestore() as unknown as Firestore;
  const B = () => as('boss', 'google.com'), M = (id = 'mom') => as(id, 'google.com'), boss = { uid: 'boss', nick: '管理員', tid: '' }, mom = { uid: 'mom', nick: '媽媽', tid: '' }, dad = { uid: 'dad', nick: '爸爸', tid: '' };
  const game = async () => ({ id: gid, ...(await getDoc(doc(B(), 'teams', tid, 'games', gid))).data() }) as Game, start = async () => { const g = await game(); await ops.editGame(B(), boss, g, { status: 'live', live: begin(g.roster, true, false, 1) }, '比賽開始').done; };
  beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-play', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
  afterAll(() => env.cleanup());
  beforeEach(async () => {
    await env.clearFirestore(); tid = await ops.setup(B(), 'boss', '管理員', '範例隊'); boss.tid = mom.tid = dad.tid = tid;
    const pid = await ops.addPlayer(B(), boss, { ...emptyPlayer, name: '小宇' }); for (const [w, d] of [[mom, M()], [dad, M('dad')]] as const) { await ops.setNick(d, w.uid, w.nick); await ops.ask(d, w, pid); await ops.approve(B(), boss, { id: `${w.uid}_${pid}`, uid: w.uid, nick: w.nick, pid } as Ask); }
    const x = ops.addGame(B(), boss, { date: '2027-01-02', time: '14:00', meet: '', opp: '藍鯨隊', venue: '球場', type: '友誼賽', side: '未定', mins: 90, need: 9, note: '' }); await x.done; gid = x.id; await ops.editGame(B(), boss, await game(), { roster, status: 'set' }, '名單').done;
  });
  test('開賽前不能記；開賽後審核過的家長都能記，外人只能看；寫入後不能改或刪', async () => {
    await assertFails(ops.addPlay(M(), mom, gid, 'half', {}).done); await start(); const r = ops.addPlay(M(), mom, gid, 'half', { key: 'x' }); await assertSucceeds(r.done);
    const ref = doc(B(), 'teams', tid, 'games', gid, 'ev', r.ev.id); await assertFails(updateDoc(ref, { k: 'ra' })); await assertFails(deleteDoc(ref));
    const out = as('out', 'anonymous'); const visitor = env.unauthenticatedContext().firestore() as unknown as Firestore; await assertSucceeds(getDocs(collection(visitor, 'teams', tid, 'games', gid, 'ev'))); await assertSucceeds(getDocs(collection(visitor, 'teams', tid, 'games', gid, 'claims'))); await assertFails(ops.addPlay(as('else', 'google.com'), { uid: 'else', nick: 'x', tid }, gid, 'half', {}).done); await assertFails(ops.addPlay(out, { uid: 'out', nick: 'x', tid }, gid, 'half', {}).done);
    await assertFails(ops.addPlay(M(), dad, gid, 'half', {}).done); expect((await getDocs(collection(M('dad'), 'teams', tid, 'games', gid, 'ev'))).size).toBe(1);
  });
  test('家長只能復原和更正自己的，隊務都可以；結束後仍能補傳', async () => {
    await start(); const t = ops.addPlay(M(), mom, gid, 'half', {}); await t.done;
    for (const k of ['undo', 'fix'] as const) { await assertFails(ops.addPlay(M('dad'), dad, gid, k, { t: t.ev.id }).done); await assertSucceeds(ops.addPlay(M(), mom, gid, k, { t: t.ev.id }).done); await assertSucceeds(ops.addPlay(B(), boss, gid, k, { t: t.ev.id }).done); }
    await assertSucceeds(ops.addPlay(M('dad'), dad, gid, 'ask', { t: t.ev.id }).done); await assertFails(ops.addPlay(M('dad'), dad, gid, 'no', { t: t.ev.id }).done);
    const g = await game(); await ops.editGame(B(), boss, g, { status: 'done', live: { ...g.live!, end: 2, sum: summary(replay(g, []).p, g.roster) } }, '比賽結束').done; await assertSucceeds(ops.addPlay(M(), mom, gid, 'half', {}).done);
  });
  test('認領先到先得，家長不能開始比賽', async () => {
    await assertFails(ops.editGame(M(), mom, await game(), { status: 'live', live: begin(roster, true, false, 1) }, '開始').done);
    await assertSucceeds(ops.setClaim(M(), mom, gid, 'pitch', true)); await assertFails(ops.setClaim(M('dad'), dad, gid, 'pitch', true)); await assertFails(ops.setClaim(M('dad'), dad, gid, 'pitch', false)); await assertSucceeds(ops.setClaim(M(), mom, gid, 'pitch', false)); await assertSucceeds(ops.setClaim(M('dad'), dad, gid, 'pitch', true)); await assertSucceeds(ops.setClaim(B(), boss, gid, 'pitch', false));
  });
});

describe('選錯先攻後攻', () => {
  test('還沒記錄或只換過守備才能改；已經復原的記錄不影響，也不會列成沒採用', () => {
    const g = G(true), x = new Phone(g, []); expect(fresh(x.r)).toBe(true); const a = x.ab('K'); expect(fresh(x.r)).toBe(false); x.seen.push(ev('undo', { t: a.id })); expect(fresh(x.r)).toBe(true);
    const r = replay({ ...g, live: begin(roster, false, false, 0) }, x.seen); expect(r.skip).toEqual([]); expect(fresh(r)).toBe(true); expect(r.p).toMatchObject({ first: false, bat: false, i: 1, outs: 0 });
  });
  test('同時記的重複復原，還是會說明', () => { const x = new Phone(G(), []), a = x.ab('K'); x.seen.push(ev('undo', { t: a.id }), ev('undo', { t: a.id })); expect(x.r.skip).toHaveLength(1); });
});
