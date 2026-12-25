import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocFromCache, getDocs, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { addTo, entry, guest } from '../src/games';
import { emptyPlayer, mask, type Ask, type Game, type GameForm, type LogEntry, type Player } from '../src/model';
import * as ops from '../src/ops';

let env: RulesTestEnvironment, tid: string;
const as = (id: string, p: 'google.com' | 'anonymous') => env.authenticatedContext(id, { firebase: { sign_in_provider: p, identities: {} } }).firestore() as unknown as Firestore;
const goog = (id: string) => as(id, 'google.com'), anon = (id: string) => as(id, 'anonymous'), visitor = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
const kid = { ...emptyPlayer, name: '王小宇', no: '7' }, mom = { uid: 'mom', nick: '小宇媽媽', tid: '' }, boss = { uid: 'boss', nick: '管理員', tid: '' }, coach = { uid: 'coach', nick: '陳教練', tid: '' };
const read = async (db: Firestore, id: string) => ({ id, ...(await getDoc(doc(db, 'teams', tid, 'players', id))).data() }) as Player;
const add = (f = kid) => ops.addPlayer(goog('boss'), boss, f);
const user = (uid: string, nick: string) => ops.setNick(goog(uid), uid, nick);
const askOf = (w: ops.Who, pid: string) => ({ id: `${w.uid}_${pid || 'coach'}`, uid: w.uid, nick: w.nick, pid }) as Ask;
const kidOf = async (_: string, pid: string) => { await user('mom', mom.nick); await ops.ask(goog('mom'), mom, pid); await ops.approve(goog('boss'), boss, askOf(mom, pid)); };
const hire = async () => { await user('coach', coach.nick); await ops.ask(goog('coach'), coach, ''); await ops.approve(goog('boss'), boss, askOf(coach, '')); };

beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-kbt', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
afterAll(() => env.cleanup());
beforeEach(async () => { await env.clearFirestore(); tid = await ops.setup(goog('boss'), 'boss', '管理員', '範例隊'); mom.tid = boss.tid = coach.tid = tid; });

test('遮住名字：第二個字，重複遮結果相同', () => { expect(['王小宇', '小宇', '王小宇（小）', '歐陽小宇', '宇', '支援學長 A', '已刪除球員'].map(mask)).toEqual(['王○宇', '小○', '王○宇（小）', '歐○小宇', '○', '支援學長 A', '已刪除球員']); expect(mask(mask('小宇媽媽'))).toBe('小○媽媽'); });

describe('公開與私密', () => {
  test('沒登入看得到球隊、比賽和遮住的名單，看不到全名和其他資料', async () => {
    const pid = await add(), g = goog('boss'), x = ops.addGame(g, boss, FORM); await x.done; await ops.editGame(g, boss, { id: x.id, ...(await getDoc(doc(g, 'teams', tid, 'games', x.id))).data() } as Game, { roster: [entry(await read(g, pid))] }, '名單').done;
    for (const v of [visitor(), anon('x'), goog('stranger')]) {
      const out = JSON.stringify([(await getDocs(collection(v, 'teams'))).docs.map(d => d.data()), (await getDoc(doc(v, 'teams', tid, 'pub/roster'))).data(), (await getDocs(collection(v, 'teams', tid, 'games'))).docs.map(d => d.data())]);
      expect(out).toContain('王○宇'); expect(out).not.toContain('grade'); expect(out).not.toContain('王小宇');
      for (const c of ['players', 'log', 'staff', 'parents', 'asks', 'purge', 'aliases']) await assertFails(getDocs(collection(v, 'teams', tid, c)));
      for (const c of ['admins', 'users', 'players', 'staff', 'members', 'games']) await assertFails(getDocs(collection(v, c)));
      await assertFails(getDoc(doc(v, 'teams', tid, 'players', pid))); await assertFails(ops.addPlayer(v, { uid: 'x', nick: 'x', tid }, kid)); await assertFails(ops.addTeam(v, '假球隊')); await assertFails(ops.setTeam(v, tid, { name: '亂改' }));
      await assertFails(setDoc(doc(v, 'teams', tid, 'pub/roster'), { m: {} })); await assertFails(setDoc(doc(v, 'teams', tid, 'staff/x'), { name: 'x', title: '教練', status: 'active' })); await assertFails(ops.addAdmin(v, 'x', 'x')); await assertFails(setDoc(doc(v, 'teams', tid, 'other/x'), { a: 1 }));
    }
  });
  test('第一位管理員只能建立一次；不能只寫一部分', async () => {
    await assertFails(ops.setup(goog('eve'), 'eve', '冒充', 'x')); await env.clearFirestore();
    await assertFails(ops.setup(anon('x'), 'x', 'x', 'x')); await assertFails(setDoc(doc(goog('x'), 'admins/x'), { name: 'x' })); await assertFails(setDoc(doc(goog('x'), 'public/app'), { at: serverTimestamp() }));
  });
  test('球員資料和公開名單一起更新，隱藏後不公開', async () => {
    const pid = await add(), g = goog('boss'), m = async () => (await getDoc(doc(visitor(), 'teams', tid, 'pub/roster'))).data()!.m; expect((await m())[pid]).toMatchObject({ name: '王○宇', no: '7' });
    await ops.editPlayer(g, boss, await read(g, pid), { ...kid, no: '8' }); expect((await m())[pid].no).toBe('8'); const two = await add({ ...kid, name: '李阿哲' });
    await ops.editPlayer(g, boss, await read(g, pid), { ...kid, status: 'hidden' }); expect(Object.keys(await m())).toEqual([two]);
  });
});

describe('多支球隊', () => {
  test('教練要管理員核准，只管得到自己的球隊；可以帶好幾隊', async () => {
    const g = goog('coach'), pid = await add(); await user('coach', coach.nick); await assertFails(ops.addPlayer(g, coach, kid)); await ops.ask(g, coach, ''); await assertFails(ops.approve(g, coach, askOf(coach, '')));
    await assertSucceeds(ops.approve(goog('boss'), boss, askOf(coach, ''))); await assertSucceeds(ops.editPlayer(g, coach, await read(g, pid), { ...kid, no: '9' })); await assertSucceeds(ops.setTeam(g, tid, { mins: 80 })); await assertSucceeds(ops.setLeague(g, coach, { team: 'A', lead: 45 }));
    const t2 = await ops.addTeam(goog('boss'), '第二隊'), c2 = { ...coach, tid: t2 }, b2 = { ...boss, tid: t2 };
    await assertFails(getDocs(collection(g, 'teams', t2, 'players'))); await assertFails(ops.addPlayer(g, c2, kid)); await assertFails(ops.setTeam(g, t2, { name: 'x' })); await assertFails(ops.addGame(g, c2, FORM).done);
    await ops.ask(g, c2, ''); await ops.approve(goog('boss'), b2, askOf(coach, '')); await assertSucceeds(ops.addPlayer(g, c2, kid)); await assertSucceeds(ops.addPlayer(g, coach, kid));
    await assertFails(ops.addTeam(g, '教練自己開')); await assertFails(ops.setTeam(g, tid, { hide: true })); await assertFails(ops.setLeagueUrl(g, 'https://www.xn--zqsx34b.net/a')); await assertFails(ops.addAdmin(g, 'coach', 'x')); await assertFails(ops.setStaff(g, coach, 'coach', { title: '隊務' }));
  });
  test('停用後立刻失去權限；沒申請的人不能直接加；管理員不能移除自己', async () => {
    await hire(); const b = goog('boss'); await ops.setStaff(b, boss, 'coach', { status: 'off' }); await assertFails(getDocs(collection(goog('coach'), 'teams', tid, 'log')));
    await assertFails(setDoc(doc(b, 'teams', tid, 'staff/none'), { name: 'x', title: '教練', status: 'active' })); await assertFails(ops.dropAdmin(b, 'boss'));
    await assertSucceeds(ops.addAdmin(b, 'coach', '陳教練')); await assertSucceeds(getDocs(collection(goog('coach'), 'teams', tid, 'log'))); await assertSucceeds(ops.dropAdmin(b, 'coach')); await assertFails(ops.addAdmin(b, 'nobody', 'x'));
  });
});

describe('家長認領', () => {
  test('教練核准後才看得到全名，仍然不能修改資料', async () => {
    const pid = await add(), db = goog('mom'); await hire(); await user('mom', mom.nick); await assertSucceeds(ops.ask(db, mom, pid)); await assertFails(getDoc(doc(db, 'teams', tid, 'players', pid)));
    await assertFails(ops.approve(db, mom, askOf(mom, pid))); await assertFails(setDoc(doc(db, 'teams', tid, 'parents/mom'), { nick: 'x', kids: [pid] })); await assertSucceeds(ops.approve(goog('coach'), coach, askOf(mom, pid)));
    expect((await getDocs(query(collection(db, 'teams', tid, 'players'), where('status', 'in', ['active', 'left'])))).docs[0].data().name).toBe('王小宇'); await assertFails(ops.editPlayer(db, mom, await read(db, pid), { ...kid, no: '1' }));
    const two = await add({ ...kid, name: '王大宇' }); await ops.ask(db, mom, two); await ops.approve(goog('coach'), coach, askOf(mom, two)); expect((await getDoc(doc(db, 'teams', tid, 'parents/mom'))).data()!.kids).toEqual([pid, two]);
    await assertSucceeds(ops.dropParent(goog('coach'), coach, 'mom')); await assertFails(getDoc(doc(db, 'teams', tid, 'players', pid)));
  });
  test('不能冒名、替別人申請，或認領不存在的球員；自己能取消；教練的申請只有管理員能處理', async () => {
    const pid = await add(), db = goog('mom'); await hire(); await user('mom', mom.nick); await assertFails(ops.ask(db, { ...mom, nick: '教練' }, pid)); await assertFails(ops.ask(db, { ...mom, uid: 'eve' }, pid)); await assertFails(ops.ask(db, mom, 'nope')); await assertFails(ops.ask(anon('mom'), mom, pid));
    await ops.ask(db, mom, pid); await assertFails(ops.dropAsk(goog('eve'), mom, `mom_${pid}`)); await assertSucceeds(ops.dropAsk(db, mom, `mom_${pid}`));
    await ops.ask(db, mom, ''); await assertFails(ops.dropAsk(goog('coach'), coach, 'mom_coach')); await assertFails(ops.approve(goog('coach'), coach, askOf(mom, ''))); await assertSucceeds(ops.dropAsk(goog('boss'), boss, 'mom_coach'));
  });
});

test('資料格式不對、沒有附紀錄會被拒絕', async () => {
  for (const bad of [{ name: '' }, { name: '一二三四五六七八九十一' }, { no: 'abc' }, { no: '1234' }, { school: '高中' }, { pos: ['教練'] }]) await assertFails(add({ ...kid, ...bad } as typeof kid));
  const pid = await add(), g = goog('boss'); await assertFails(updateDoc(doc(g, 'teams', tid, 'players', pid), { no: '9' })); const e = (await getDocs(collection(g, 'teams', tid, 'log'))).docs[0]; await assertFails(updateDoc(e.ref, { what: 'x' })); await assertFails(deleteDoc(e.ref));
  await assertFails(addDoc(collection(g, 'teams', tid, 'log'), { uid: 'boss', nick: '冒名', at: serverTimestamp(), what: 'x', pid, before: null, after: null }));
});

const FORM: GameForm = { date: '2027-01-02', time: '14:00', meet: '13:15', opp: '藍鯨隊', venue: '社區棒球場', type: '友誼賽', side: '未定', mins: 90, need: 9, note: '' };
describe('比賽與出賽名單', () => {
  const game = async (db: Firestore, id: string) => ({ id, ...(await getDoc(doc(db, 'teams', tid, 'games', id))).data() }) as Game;
  const make = async () => { const g = goog('boss'), x = ops.addGame(g, boss, FORM); await x.done; return { g, id: x.id }; };
  test('隊務能建立和修改，家長只能看', async () => {
    await kidOf('mom', await add());
    const { g, id } = await make(), m = goog('mom');
    expect((await game(m, id)).opp).toBe('藍鯨隊');
    await assertFails(ops.addGame(m, mom, FORM).done);
    await assertFails(ops.editGame(m, mom, await game(m, id), { status: 'cancel' }, '取消').done);
    await assertSucceeds(ops.editGame(g, boss, await game(g, id), { status: 'cancel' }, '取消').done);
    await assertFails(deleteDoc(doc(g, 'teams', tid, 'games', id)));
    await assertFails(getDoc(doc(m, 'teams', tid, 'aliases/main')));
    await assertFails(ops.learnAlias(m, mom, { x: ['y'] }));
  });
  test('自己建立的比賽能刪除和還原；聯盟同步的、進行中的、家長都不行；一定要留紀錄', async () => {
    const pid = await add(); await kidOf('mom', pid); const { g, id } = await make(), L = (rev: string) => doc(g, 'teams', tid, 'log', `del_${rev}`);
    await ops.editGame(g, boss, await game(g, id), { roster: [entry(await read(g, pid)), guest('支援學長 A')] }, '名單').done; const old = await game(g, id);
    await assertFails(ops.dropGame(goog('mom'), mom, old).done); await assertFails(deleteDoc(doc(g, 'teams', tid, 'games', id)));
    await assertFails(ops.dropGame(g, boss, { ...old, note: '和資料庫不同' }).done);
    const shown = { ...old, roster: old.roster.map(r => r.pid ? { ...r, name: '王小宇', was: r.name } : r) }, d = ops.dropGame(g, boss, shown); await assertSucceeds(d.done);
    expect((await getDoc(doc(g, 'teams', tid, 'games', id))).exists()).toBe(false); expect(JSON.stringify((await getDoc(L(old.rev))).data())).not.toContain('王小宇');
    await assertFails(ops.undropGame(goog('mom'), mom, id, d.before)); await assertSucceeds(ops.undropGame(g, boss, id, d.before));
    const back = await game(g, id); expect({ ...back, rev: '' }).toEqual({ ...old, rev: '' }); await assertSucceeds(ops.dropGame(g, boss, back).done); await ops.undropGame(g, boss, id, d.before);
    const live = ops.editGame(g, boss, await game(g, id), { status: 'live', live: { first: true, all: false, t0: 1, end: null, order: [], pos: {} } }, '開始'); await live.done; await assertFails(ops.dropGame(g, boss, await game(g, id)).done);
    await ops.editGame(g, boss, await game(g, id), { status: 'cancel', lg: { season: 's', no: '1', date: FORM.date, time: FORM.time, venue: 'x', opp: 'y', us: null, them: null } }, '連結').done; await assertFails(ops.dropGame(g, boss, await game(g, id)).done);
  });
  test('連續快速修改都會存到，紀錄可以還原', async () => {
    const { g, id } = await make(); let cur = await game(g, id); const all: Promise<void>[] = [];
    for (let i = 0; i < 9; i++) { const r = ops.editGame(g, boss, cur, { roster: addTo(cur.roster, [guest(`學長${i}`)]) }, '加入'); cur = r.game; all.push(r.done); }
    await Promise.all(all);
    const now = await game(visitor(), id); expect(now.roster.length).toBe(9);
    const e = (await getDoc(doc(g, 'teams', tid, 'log', now.rev))).data() as LogEntry;
    await assertSucceeds(ops.editGame(g, boss, now, e.before as Game, '還原').done);
    expect((await game(g, id)).roster.length).toBe(8);
  });
  test('建立後不等伺服器確認，立刻加名單也不會被退回', async () => {
    const g = goog('boss'), x = ops.addGame(g, boss, FORM), unsub = onSnapshot(doc(g, 'teams', tid, 'games', x.id), () => {}), now = await getDocFromCache(doc(g, 'teams', tid, 'games', x.id));
    await assertSucceeds(ops.editGame(g, boss, { id: x.id, ...now.data({ serverTimestamps: 'estimate' }) } as Game, { roster: [guest('學長')] }, '加入').done); unsub(); expect((await game(g, x.id)).roster).toHaveLength(1);
  });
  test('兩位隊務同時修改時，後送出的舊版本會被擋，不會蓋掉別人', async () => {
    const { g, id } = await make(), old = await game(g, id);
    await ops.editGame(g, boss, old, { note: '先改' }, '修改').done;
    await assertFails(ops.editGame(g, boss, old, { note: '用舊資料改' }, '修改').done);
  });
  test('格式不對會被拒絕', async () => {
    for (const bad of [{ date: '1/2' }, { time: '下午' }, { opp: '' }, { mins: 5 }, { type: '其他' }]) await assertFails(ops.addGame(goog('boss'), boss, { ...FORM, ...bad }).done);
  });
  test('球員改名後，以前的名單照樣能修改', async () => {
    const pid = await add(), { g, id } = await make(); await ops.editGame(g, boss, await game(g, id), { roster: [entry(await read(g, pid))] }, '名單').done; await ops.editPlayer(g, boss, await read(g, pid), { ...kid, name: '陳小宇' });
    const now = await game(g, id), shown = { ...now, roster: now.roster.map(r => ({ ...r, name: '陳小宇', was: r.name })) }; await assertSucceeds(ops.editGame(g, boss, shown, { note: 'x' }, 'x').done); expect((await game(g, id)).roster).toEqual([{ ...now.roster[0], name: '陳○宇' }]);
  });
  test('永久刪除球員後，到處都沒有名字', async () => {
    const pid = await add(), { g, id } = await make(), p = await read(g, pid); await kidOf('mom', pid); await ops.ask(goog('mom'), mom, pid);
    await ops.editGame(g, boss, await game(g, id), { roster: [entry(p), guest('支援學長 A')] }, '勾選名單').done; await ops.editGame(g, boss, await game(g, id), { note: 'x' }, '小宇相關修改').done; await ops.learnAlias(g, boss, { 小宇媽: [pid], 哲爸: ['other'] });
    await assertFails(deleteDoc(doc(g, 'teams', tid, 'log', (await game(g, id)).rev))); await assertSucceeds(ops.deletePlayer(g, boss, p));
    const now = await game(g, id); expect(now.roster.map(r => r.name)).toEqual(['已刪除球員', '支援學長 A']); expect(now.pids).toEqual([]);
    await env.withSecurityRulesDisabled(async c => { for (const n of ['players', 'pub', 'log', 'games', 'aliases', 'purge', 'parents', 'asks']) (await c.firestore().collection(`teams/${tid}/${n}`).get()).forEach(d => expect(JSON.stringify([d.id, d.data()])).not.toMatch(/小宇|王○宇/)); });
  });
});

describe('從只有一支球隊的舊版搬過來', () => {
  const seed = async () => {
    await env.clearFirestore(); const at = Timestamp.now(), P = { ...kid, at, upd: at, rev: 'r'.repeat(20) }, G = { ...FORM, status: 'live', moved: false, roster: [{ id: 'a', pid: 'p1', name: '王小宇', no: '7', pos: '投手', guest: false }], pids: ['p1'], at, rev: 'l'.repeat(20), live: { first: true, all: false, t0: 1, end: null, order: ['a'], pos: { a: '投手' } } };
    await env.withSecurityRulesDisabled(async c => { const f = c.firestore(); for (const [k, v] of Object.entries({ 'public/app': { at }, 'public/league': { url: 'https://www.xn--zqsx34b.net/a' }, 'team/main': { name: '舊球隊', mins: 80, need: 9 }, 'secrets/gate': { pass: 'AAAAAAAA' }, 'staff/boss': { name: '管理員', role: 'admin', title: '', status: 'active' }, 'staff/c1': { name: '教練甲', role: 'staff', title: '教練', status: 'active' }, 'members/m1': { nick: 'x', pass: 'AAAAAAAA' }, 'members/m1/kids/p1': { code: 'x' }, 'players/p1': P, 'players/p2': { ...P, name: '隱藏的人', status: 'hidden' }, 'games/g1': G, 'games/g1/ev/e1': { k: 'half', uid: 'm1', nick: '小宇媽媽', t: 1, ts: at, x: { key: 'k' } }, 'log/x1': { uid: 'boss', nick: '管理員', at, what: 'x', pid: 'p1', before: null, after: P }, 'aliases/main': { map: { 小宇媽: ['p1'] } }, 'league/main': { team: 'A', lead: 45 } })) await f.doc(k).set(v); });
    tid = boss.tid = ops.OLD_TID;
  };
  test('只有舊管理員能搬；內容完整、公開部分遮住名字；之後照常修改，舊資料可以刪除', async () => {
    await seed(); const g = goog('boss'); for (const v of [visitor(), goog('eve'), goog('c1'), anon('m1')]) { await assertFails(getDocs(collection(v, 'players'))); await assertFails(setDoc(doc(v, 'public/moved'), { at: serverTimestamp() })); await assertFails(setDoc(doc(v, 'teams/main'), { name: 'x', mins: 90, need: 9, hide: false, at: serverTimestamp() })); }
    const d = await ops.oldData(g); await ops.migrate(g, 'boss', d);
    const v = visitor(), pub = JSON.stringify([(await getDoc(doc(v, 'teams/main/pub/roster'))).data(), (await getDoc(doc(v, 'teams/main/games/g1'))).data(), (await getDocs(collection(v, 'teams/main/games/g1/ev'))).docs.map(x => x.data()), (await getDoc(doc(v, 'teams/main'))).data()]); expect(pub).toContain('舊球隊'); expect(pub).toContain('王○宇'); expect(pub).toContain('小○媽媽'); expect(pub).not.toMatch(/小宇|隱/);
    expect((await read(g, 'p1')).name).toBe('王小宇'); await assertSucceeds(ops.editPlayer(g, boss, await read(g, 'p1'), { ...kid, no: '8' })); await assertSucceeds(ops.addPlay(g, boss, 'g1', 'half', {}).done); await assertSucceeds(ops.editGame(g, boss, { id: 'g1', ...(await getDoc(doc(g, 'teams/main/games/g1'))).data() } as Game, { note: 'y' }, 'x').done);
    await assertSucceeds(getDocs(collection(goog('c1'), 'teams/main/players'))); await assertFails(setDoc(doc(g, 'teams/main/log/x1'), { what: '改' })); await assertFails(getDocs(collection(goog('c1'), 'players')));
    expect(await ops.clearOld(g)).toBeGreaterThan(10); await env.withSecurityRulesDisabled(async c => { for (const n of ['players', 'games', 'games/g1/ev', 'log', 'staff', 'members', 'members/m1/kids', 'secrets', 'team']) expect((await c.firestore().collection(n).get()).size).toBe(0); });
    await assertSucceeds(ops.addTeam(g, '新球隊')); expect((await read(g, 'p1')).no).toBe('8');
  });
  test('搬到一半斷掉可以重來', async () => { await seed(); const g = goog('boss'), d = await ops.oldData(g); await assertSucceeds(setDoc(doc(g, 'teams/main/players/p1'), { half: true })); await ops.migrate(g, 'boss', d); expect((await read(g, 'p1')).name).toBe('王小宇'); });
});
