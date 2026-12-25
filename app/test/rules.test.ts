import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocFromCache, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { addTo, entry, guest } from '../src/games';
import { emptyPlayer, newCode, sha256, type Game, type GameForm, type LogEntry, type Player } from '../src/model';
import * as ops from '../src/ops';

let env: RulesTestEnvironment, pass: string;
const anon = (id: string) => env.authenticatedContext(id, { firebase: { sign_in_provider: 'anonymous', identities: {} } }).firestore() as unknown as Firestore;
const goog = (id: string) => env.authenticatedContext(id, { firebase: { sign_in_provider: 'google.com', identities: {} } }).firestore() as unknown as Firestore;
const TEAM = { name: '範例隊', mins: 90, need: 9 };
const kid = { ...emptyPlayer, name: '小宇', no: '7', isNew: true };
const mom = { uid: 'mom', nick: '小宇媽媽' }, boss = { uid: 'boss', nick: '管理員' };
const read = async (db: Firestore, id: string) => ({ id, ...(await getDoc(doc(db, 'players', id))).data() }) as Player;

beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-kbt', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  pass = await ops.createTeam(goog('boss'), 'boss', TEAM, '管理員');
  await ops.join(anon('mom'), 'mom', '小宇媽媽', pass);
  await ops.join(anon('eve'), 'eve', '訪客', pass);
});

describe('建立球隊', () => {
  test('只能建立一次', () => assertFails(ops.createTeam(goog('eve2'), 'eve2', TEAM, '冒充')));
  test('匿名不能建立', async () => { await env.clearFirestore(); await assertFails(ops.createTeam(anon('x'), 'x', TEAM, 'x')); });
  test('不能只寫一部分', async () => { await env.clearFirestore(); await assertFails(setDoc(doc(goog('x'), 'staff/x'), { name: 'x', role: 'admin', title: '', status: 'active' })); await assertFails(setDoc(doc(goog('x'), 'public/app'), { at: serverTimestamp() })); });
});

describe('通行碼', () => {
  test('沒有通行碼什麼都看不到', async () => {
    await ops.addPlayer(anon('mom'), mom, kid, true);
    for (const db of [anon('out'), env.unauthenticatedContext().firestore() as unknown as Firestore]) {
      for (const p of ['league/main', 'team/main', 'secrets/gate', 'staff/boss', 'members/mom']) await assertFails(getDoc(doc(db, p)));
      for (const c of ['games', 'aliases', 'purge', 'league', 'players', 'staff', 'log', 'links', 'private', 'members', 'requests']) await assertFails(getDocs(collection(db, c)));
      await assertFails(getDocs(query(collection(db, 'players'), where('status', 'in', ['active', 'left']))));
    }
  });
  test('錯的通行碼不能加入', () => assertFails(ops.join(anon('out'), 'out', '路人', 'AAAAAAAA')));
  test('更換後舊裝置失效，重新輸入才能看，家庭連結不變', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true);
    const next = await ops.setPass(goog('boss'));
    await assertFails(getDoc(doc(db, 'players', id)));
    await assertFails(ops.addPlayer(db, mom, kid, false));
    await assertSucceeds(ops.join(db, 'mom', '小宇媽媽', next));
    await assertSucceeds(ops.editPlayer(db, mom, await read(db, id), { ...kid, no: '8' }));
  });
  test('只有管理員能更換，而且必須是 8 碼', async () => {
    await assertFails(ops.setPass(anon('mom')));
    await assertFails(setDoc(doc(goog('boss'), 'secrets/gate'), { pass: '2468' }));
  });
  test('家庭與訪客讀不到目前的通行碼，隊務可以', async () => {
    await assertFails(getDoc(doc(anon('mom'), 'secrets/gate')));
    await assertSucceeds(getDoc(doc(goog('boss'), 'secrets/gate')));
  });
  test('不能替別人的裝置加入', () => assertFails(ops.join(anon('eve'), 'mom', 'x', pass)));
});

describe('球員與家庭連結', () => {
  test('家長登錄後能修改，其他人不能', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true), p = await read(db, id);
    await assertFails(ops.editPlayer(anon('eve'), { uid: 'eve', nick: '訪客' }, p, { ...p, name: '亂改' }));
    await assertSucceeds(ops.editPlayer(db, mom, p, { ...p, no: '17' }));
    expect((await read(anon('eve'), id)).no).toBe('17');
  });
  test('另一位家長用短碼加入後也能修改', async () => {
    const { id, code } = await ops.addPlayer(anon('mom'), mom, kid, true), db = anon('eve');
    expect(await ops.claim(db, 'eve', code)).toBe(id);
    await assertSucceeds(ops.editPlayer(db, { uid: 'eve', nick: '訪客' }, await read(db, id), { ...kid, no: '9' }));
  });
  test('猜的短碼沒有用，也不能列出短碼', async () => {
    const { id } = await ops.addPlayer(anon('mom'), mom, kid, true), db = anon('eve');
    expect(await ops.claim(db, 'eve', newCode())).toBeNull();
    await assertFails(setDoc(doc(db, 'members/eve/kids', id), { code: 'AAAAAAAA' }));
    await assertFails(getDocs(collection(db, 'links')));
    await assertFails(getDoc(doc(db, 'private', id)));
    await assertFails(getDoc(doc(db, 'members/mom/kids', id)));
  });
  test('重發後舊短碼與舊裝置都失效，新短碼可用', async () => {
    const db = anon('mom'), { id, code } = await ops.addPlayer(db, mom, kid, true);
    const next = await ops.reissue(goog('boss'), boss, await read(goog('boss'), id));
    await assertFails(ops.editPlayer(db, mom, await read(db, id), { ...kid, no: '1' }));
    expect(await ops.claim(anon('eve'), 'eve', code)).toBeNull();
    await assertFails(setDoc(doc(db, 'members/mom/kids', id), { code }));
    expect(await ops.claim(db, 'mom', next)).toBe(id);
    await assertSucceeds(ops.editPlayer(db, mom, await read(db, id), { ...kid, no: '1' }));
  });
  test('家長不能重發、隱藏、刪除，或改成支援球員', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true), p = await read(db, id);
    await assertFails(setDoc(doc(db, 'private', id), { hash: await sha256('AAAAAAAA') }));
    await assertFails(ops.editPlayer(db, mom, p, { ...p, status: 'hidden' }));
    await assertFails(ops.editPlayer(db, mom, p, { ...p, type: 'guest' }));
    await assertFails(ops.editPlayer(db, mom, p, { ...p, isNew: false }));
    await assertFails(deleteDoc(doc(db, 'players', id)));
    await assertSucceeds(ops.editPlayer(db, mom, p, { ...p, status: 'left' }));
  });
  test('隱藏的球員只有隊務看得到，家長不能自行取消', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true), p = await read(db, id);
    await ops.editPlayer(goog('boss'), boss, p, { ...p, status: 'hidden' });
    await assertFails(getDoc(doc(db, 'players', id)));
    await assertFails(getDocs(collection(db, 'players')));
    expect((await getDocs(query(collection(db, 'players'), where('status', 'in', ['active', 'left'])))).size).toBe(0);
    expect((await getDocs(collection(goog('boss'), 'players'))).size).toBe(1);
    await assertFails(ops.editPlayer(db, mom, await read(goog('boss'), id), { ...p, status: 'active' }));
  });
  test('資料格式不對會被拒絕', async () => {
    for (const bad of [{ name: '' }, { name: '一二三四五六七八九十一' }, { no: 'abc' }, { no: '1234' }, { school: '高中' }, { pos: ['教練'] }]) await assertFails(ops.addPlayer(anon('mom'), mom, { ...kid, ...bad } as typeof kid, true));
  });
  test('不能搶用別人的球員建立連結', async () => {
    const { id } = await ops.addPlayer(anon('mom'), mom, kid, true), db = anon('eve'), h = await sha256('BBBBBBBB'), b = writeBatch(db);
    b.set(doc(db, 'private', id), { hash: h }); b.set(doc(db, 'links', h), { pid: id });
    await assertFails(b.commit());
  });
});

describe('家長認領', () => {
  const eve = { uid: 'eve', nick: '訪客' }, add = async () => { const g = goog('boss'), { id, code } = await ops.addPlayer(g, boss, { ...kid, isNew: false }, false); return { p: await read(g, id), code }; };
  test('沒有人認領時可以直接認領並補資料，之後別人不能再認領或修改', async () => {
    const { p, code } = await add(), db = anon('mom'); await assertFails(ops.editPlayer(db, mom, p, { ...p, no: '8' }));
    const mine = await ops.adopt(db, mom, p); await assertSucceeds(ops.editPlayer(db, mom, p, { ...p, no: '8' }));
    await assertFails(ops.adopt(anon('eve'), eve, p)); await assertFails(ops.editPlayer(anon('eve'), eve, await read(db, p.id), { ...p, no: '9' }));
    await assertFails(setDoc(doc(anon('eve'), 'members/eve/kids', p.id), { code })); expect(await ops.claim(anon('eve'), 'eve', mine)).toBe(p.id);
    await assertFails(deleteDoc(doc(anon('eve'), 'owners', p.id)));
  });
  test('外人、隱藏的球員、只寫一部分都不行', async () => {
    const { p } = await add(), db = anon('mom'); await assertFails(ops.adopt(anon('out'), { uid: 'out', nick: 'x' }, p)); await assertFails(getDocs(collection(anon('out'), 'owners')));
    await assertFails(ops.own(db, mom, p.id)); await assertFails(setDoc(doc(db, 'private', p.id), { hash: await sha256('AAAAAAAA') }));
    await assertFails(addDoc(collection(db, 'log'), { uid: 'mom', nick: '小宇媽媽', at: serverTimestamp(), what: 'x', pid: p.id, before: null, after: null }));
    await ops.editPlayer(goog('boss'), boss, p, { ...p, status: 'hidden' }); await assertFails(ops.adopt(db, mom, p));
  });
  test('隊務取消後原本的手機失效，可以重新認領；自己也能取消', async () => {
    const { p } = await add(), db = anon('mom'); await ops.adopt(db, mom, p); await assertSucceeds(ops.reissue(goog('boss'), boss, p, true, '取消認領'));
    await assertFails(ops.editPlayer(db, mom, p, { ...p, no: '8' })); await assertFails(ops.own(db, mom, p.id));
    await assertSucceeds(ops.adopt(anon('eve'), eve, p)); await assertSucceeds(ops.disown(anon('eve'), 'eve', p.id)); await assertSucceeds(ops.adopt(db, mom, p));
  });
  test('自己登錄或用連結加入的，會補記認領；隊務自己也能認領', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true); await assertSucceeds(ops.own(db, mom, id)); await assertFails(ops.adopt(anon('eve'), eve, await read(db, id)));
    const { p } = await add(); await assertSucceeds(ops.adopt(goog('boss'), boss, p));
    await assertSucceeds(ops.deletePlayer(goog('boss'), boss, p, true)); expect((await getDoc(doc(db, 'owners', p.id))).exists()).toBe(false); expect((await getDocs(query(collection(goog('boss'), 'log'), where('pid', '==', p.id)))).size).toBe(0);
  });
});

describe('修改紀錄', () => {
  test('沒有附紀錄就不能修改', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true);
    await assertFails(updateDoc(doc(db, 'players', id), { no: '5' }));
    await assertFails(updateDoc(doc(goog('boss'), 'players', id), { no: '5' }));
  });
  test('紀錄不能冒名、造假、修改或刪除', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true), p = await read(db, id);
    await assertFails(ops.editPlayer(db, { uid: 'mom', nick: '教練' }, p, { ...p, no: '5' }));
    await assertFails(ops.editPlayer(db, mom, { ...p, name: '假的' }, { ...p, no: '5' }));
    await assertFails(addDoc(collection(db, 'log'), { uid: 'mom', nick: '小宇媽媽', at: serverTimestamp(), what: '亂寫', pid: id, before: null, after: null }));
    await assertFails(getDocs(collection(db, 'log')));
    await assertFails(updateDoc(doc(goog('boss'), 'log', p.rev), { what: 'x' }));
    await assertFails(deleteDoc(doc(goog('boss'), 'log', p.rev)));
  });
  test('隊務能還原', async () => {
    const db = anon('mom'), { id } = await ops.addPlayer(db, mom, kid, true);
    await ops.editPlayer(db, mom, await read(db, id), { ...kid, name: '打錯' });
    const g = goog('boss'), now = await read(g, id), e = { id: now.rev, ...(await getDoc(doc(g, 'log', now.rev))).data() } as LogEntry;
    await assertSucceeds(ops.restore(g, boss, now, e));
    expect((await read(g, id)).name).toBe('小宇');
  });
  test('永久刪除後不留任何個人資料，短碼也失效', async () => {
    const db = anon('mom'), { id, code } = await ops.addPlayer(db, mom, kid, true);
    await ops.editPlayer(db, mom, await read(db, id), { ...kid, no: '8' });
    await assertSucceeds(ops.deletePlayer(goog('boss'), boss, await read(goog('boss'), id)));
    await env.withSecurityRulesDisabled(async c => { for (const n of ['players', 'private', 'links', 'log']) expect((await c.firestore().collection(n).get()).size).toBe(0); });
    expect(await ops.claim(db, 'mom', code)).toBeNull();
  });
});

describe('隊務與管理員', () => {
  const invite = async () => { const c = goog('coach'); await ops.join(c, 'coach', '教練', pass); await ops.askStaff(c, 'coach', '教練'); await ops.approve(goog('boss'), 'coach', '教練'); return c; };
  test('申請後由管理員核准', async () => {
    const c = await invite();
    const { id } = await ops.addPlayer(anon('mom'), mom, kid, true);
    await assertSucceeds(ops.editPlayer(c, { uid: 'coach', nick: '教練' }, await read(c, id), { ...kid, isNew: false }));
    await assertSucceeds(ops.reissue(c, { uid: 'coach', nick: '教練' }, await read(c, id)));
    await assertFails(ops.deletePlayer(c, { uid: 'coach', nick: '教練' }, await read(c, id)));
    await assertFails(ops.setPass(c));
    await assertFails(ops.setTeam(c, TEAM));
    await assertFails(ops.setStaff(c, 'coach', { role: 'admin' }));
    await assertFails(ops.setStaff(c, 'boss', { status: 'off' }));
  });
  test('匿名不能申請，沒申請的人不能被加入，也不能自己核准', async () => {
    await assertFails(ops.askStaff(anon('mom'), 'mom', '媽媽'));
    await assertFails(setDoc(doc(goog('boss'), 'staff/mom'), { name: 'x', role: 'staff', title: '', status: 'active' }));
    const c = goog('coach'); await ops.join(c, 'coach', '教練', pass); await ops.askStaff(c, 'coach', '教練');
    await assertFails(ops.approve(c, 'coach', '教練'));
  });
  test('停用後立刻失去權限', async () => {
    const c = await invite(); await ops.setStaff(goog('boss'), 'coach', { status: 'off' });
    await assertFails(getDocs(collection(c, 'log')));
    await assertSucceeds(getDoc(doc(c, 'team/main')));
  });
  test('管理員不能改自己的身分，所以至少留一位', async () => {
    await assertFails(ops.setStaff(goog('boss'), 'boss', { role: 'staff' }));
    await assertFails(ops.setStaff(goog('boss'), 'boss', { status: 'off' }));
    await assertFails(deleteDoc(doc(goog('boss'), 'staff/boss')));
    await assertSucceeds(ops.setStaff(goog('boss'), 'boss', { name: '新稱呼' }));
  });
});

describe('比賽與出賽名單', () => {
  const FORM: GameForm = { date: '2027-01-02', time: '14:00', meet: '13:15', opp: '藍鯨隊', venue: '社區棒球場', type: '友誼賽', side: '未定', mins: 90, need: 9, note: '' };
  const game = async (db: Firestore, id: string) => ({ id, ...(await getDoc(doc(db, 'games', id))).data() }) as Game;
  const make = async () => { const g = goog('boss'), x = ops.addGame(g, boss, FORM); await x.done; return { g, id: x.id }; };
  test('隊務能建立和修改，家長只能看', async () => {
    const { g, id } = await make(), m = anon('mom');
    expect((await game(m, id)).opp).toBe('藍鯨隊');
    await assertFails(ops.addGame(m, mom, FORM).done);
    await assertFails(ops.editGame(m, mom, await game(m, id), { status: 'cancel' }, '取消').done);
    await assertSucceeds(ops.editGame(g, boss, await game(g, id), { status: 'cancel' }, '取消').done);
    await assertFails(deleteDoc(doc(g, 'games', id)));
    await assertFails(getDoc(doc(m, 'aliases/main')));
    await assertFails(ops.learnAlias(m, { x: ['y'] }));
  });
  test('連續快速修改都會存到，紀錄可以還原', async () => {
    const { g, id } = await make(); let cur = await game(g, id); const all: Promise<void>[] = [];
    for (let i = 0; i < 9; i++) { const r = ops.editGame(g, boss, cur, { roster: addTo(cur.roster, [guest(`學長${i}`)]) }, '加入'); cur = r.game; all.push(r.done); }
    await Promise.all(all);
    const now = await game(anon('mom'), id); expect(now.roster.length).toBe(9);
    const e = (await getDoc(doc(g, 'log', now.rev))).data() as LogEntry;
    await assertSucceeds(ops.editGame(g, boss, now, e.before as Game, '還原').done);
    expect((await game(g, id)).roster.length).toBe(8);
  });
  test('建立後不等伺服器確認，立刻加名單也不會被退回', async () => {
    const g = goog('boss'), x = ops.addGame(g, boss, FORM), unsub = onSnapshot(doc(g, 'games', x.id), () => {}), now = await getDocFromCache(doc(g, 'games', x.id));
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
  test('永久刪除球員後，名單、稱呼和比賽紀錄都沒有名字', async () => {
    const { id: pid } = await ops.addPlayer(anon('mom'), mom, kid, true), { g, id } = await make(), p = await read(g, pid);
    await ops.editGame(g, boss, await game(g, id), { roster: [entry(p), guest('學長')] }, '勾選名單').done;
    await ops.editGame(g, boss, await game(g, id), { note: 'x' }, `小宇相關修改`).done;
    await ops.learnAlias(g, { 小宇媽: [pid], 哲爸: ['other'] });
    await assertFails(deleteDoc(doc(g, 'log', (await game(g, id)).rev)));
    await assertSucceeds(ops.deletePlayer(g, boss, p));
    const now = await game(g, id); expect(now.roster.map(r => r.name)).toEqual(['已刪除球員', '學長']); expect(now.pids).toEqual([]);
    await env.withSecurityRulesDisabled(async c => {
      for (const n of ['players', 'private', 'links', 'log', 'games', 'aliases', 'purge']) (await c.firestore().collection(n).get()).forEach(d => expect(JSON.stringify([d.id, d.data()])).not.toContain('小宇'));
      expect(Object.keys((await c.firestore().doc('aliases/main').get()).data()!.map)).toEqual(['哲爸']);
      expect((await c.firestore().collection('log').get()).size).toBe(1);
    });
  });
});
