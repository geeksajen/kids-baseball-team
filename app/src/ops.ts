import { arrayRemove, arrayUnion, collection, deleteField, doc, getDoc, getDocs, query, serverTimestamp, Timestamp, where, type DocumentReference, type Firestore } from 'firebase/firestore';
import { sim, type Snap } from './sim';
import { deleteDoc, getDocsFromServer, setDoc, updateDoc, writeBatch } from './store';
import { mask, pubOf, type Ask, type Entry, type Game, type GameData, type GameForm, type League, type LogEntry, type PlayEv, type Player, type PlayerData, type PlayerForm, type Schedule, type Staff, type Team } from './model';
import { plan } from './league';

/* 所有寫入資料庫的動作。每個動作要附帶的紀錄與限制，都和 firestore.rules 對應。
   tid 是目前的球隊，每支球隊的資料各自放在 teams/{tid} 底下 */
export interface Who { uid: string; nick: string; tid: string }
const D = (db: Firestore, w: { tid: string }, ...p: string[]) => doc(db, 'teams', w.tid, ...p);
const C = (db: Firestore, w: { tid: string }, ...p: string[]) => collection(db, 'teams', w.tid, ...p);

/* ---------- 管理員與球隊 ---------- */
/** 全新的系統：第一位登入的人成為管理員，並建立第一支球隊 */
export const setup = async (db: Firestore, uid: string, name: string, team: string) => {
  const b = writeBatch(db), t = doc(collection(db, 'teams'));
  b.set(doc(db, 'public/app'), { at: serverTimestamp() }); b.set(doc(db, 'public/moved'), { at: serverTimestamp() });
  b.set(doc(db, 'admins', uid), { name }); b.set(doc(db, 'users', uid), { nick: name });
  b.set(t, { name: team, mins: 90, need: 9, hide: false, at: serverTimestamp() });
  await b.commit(); return t.id;
};
export const addTeam = async (db: Firestore, name: string) => { const t = doc(collection(db, 'teams')); await setDoc(t, { name, mins: 90, need: 9, hide: false, at: serverTimestamp() }); return t.id; };
export const setTeam = (db: Firestore, tid: string, t: Partial<Team>) => updateDoc(doc(db, 'teams', tid), t);
export const setNick = (db: Firestore, uid: string, nick: string) => setDoc(doc(db, 'users', uid), { nick });
export const addAdmin = (db: Firestore, uid: string, name: string) => setDoc(doc(db, 'admins', uid), { name });
export const dropAdmin = (db: Firestore, uid: string) => deleteDoc(doc(db, 'admins', uid));

/* ---------- 申請與審核 ---------- */
/** pid 是空字串時申請當教練，否則是認領小孩 */
export const ask = (db: Firestore, w: Who, pid: string) => setDoc(D(db, w, 'asks', `${w.uid}_${pid || 'coach'}`), { uid: w.uid, nick: w.nick, pid, at: serverTimestamp() });
export const dropAsk = (db: Firestore, w: { tid: string }, id: string) => deleteDoc(D(db, w, 'asks', id));
export const approve = async (db: Firestore, w: Who, a: Ask) => {
  const b = writeBatch(db);
  if (a.pid) b.set(D(db, w, 'parents', a.uid), { nick: a.nick, kids: arrayUnion(a.pid) }, { merge: true });
  else b.set(D(db, w, 'staff', a.uid), { name: a.nick, title: '教練', status: 'active' } satisfies Staff);
  b.delete(D(db, w, 'asks', a.id)); await b.commit();
};
export const setStaff = (db: Firestore, w: Who, uid: string, s: Partial<Staff>) => updateDoc(D(db, w, 'staff', uid), s);
export const dropParent = (db: Firestore, w: Who, uid: string) => deleteDoc(D(db, w, 'parents', uid));

/* ---------- 球員 ---------- */
const form = (p: PlayerForm): PlayerForm => ({ name: p.name, no: p.no, school: p.school, grade: p.grade, throws: p.throws, bats: p.bats, pos: p.pos, type: p.type, status: p.status, isNew: p.isNew });
const strip = ({ id: _, ...d }: Player) => d;
/** 公開名單和球員資料一起更新；隱藏的球員不公開 */
const pub = (pid: string, p: PlayerForm | null) => ({ m: { [pid]: p && p.status !== 'hidden' ? pubOf(p) : deleteField() } });

export const addPlayer = async (db: Firestore, w: Who, f: PlayerForm) => {
  const p = doc(C(db, w, 'players')), l = doc(C(db, w, 'log')), b = writeBatch(db), data = { ...form(f), at: serverTimestamp(), upd: serverTimestamp(), rev: l.id };
  b.set(p, data); b.set(D(db, w, 'pub/roster'), pub(p.id, f), { merge: true });
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `新增球員 ${f.name}`, pid: p.id, before: null, after: data });
  await b.commit(); return p.id;
};
export const editPlayer = async (db: Firestore, w: Who, old: Player, f: PlayerForm, what = `修改 ${f.name} 的資料`) => {
  const l = doc(C(db, w, 'log')), b = writeBatch(db), data = { ...form(f), at: old.at, upd: serverTimestamp(), rev: l.id };
  b.set(D(db, w, 'players', old.id), data); b.set(D(db, w, 'pub/roster'), pub(old.id, f), { merge: true });
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what, pid: old.id, before: strip(old), after: data });
  await b.commit();
};
/** 永久刪除：連同過去名單、稱呼、認領和修改紀錄裡的個人資料一起清除 */
export const deletePlayer = async (db: Firestore, w: Who, p: Player) => {
  const b = writeBatch(db);
  b.delete(D(db, w, 'players', p.id)); b.set(D(db, w, 'pub/roster'), pub(p.id, null), { merge: true }); b.set(D(db, w, 'purge', w.uid), { pid: p.id });
  await b.commit(); await finishPurge(db, w);
};
/** 清理到一半斷線時，下次開啟會再呼叫一次接著做完。回傳是否有東西要清 */
export const finishPurge = async (db: Firestore, w: Who) => {
  const mark = await getDoc(D(db, w, 'purge', w.uid));
  if (!mark.exists()) return false;
  const pid = mark.data().pid as string;
  for (const d of (await getDocs(query(C(db, w, 'games'), where('pids', 'array-contains', pid)))).docs) {
    const g = { id: d.id, ...d.data() } as Game;
    await editGame(db, w, g, { roster: g.roster.map(r => r.pid === pid ? { ...r, pid: null, name: '已刪除球員', no: '' } : r) }, '清除已刪除球員').done;
  }
  for (const d of (await getDocs(query(C(db, w, 'parents'), where('kids', 'array-contains', pid)))).docs) await ((d.data().kids as string[]).length > 1 ? updateDoc(d.ref, { kids: arrayRemove(pid) }) : deleteDoc(d.ref));
  for (const d of (await getDocs(query(C(db, w, 'asks'), where('pid', '==', pid)))).docs) await deleteDoc(d.ref);
  const alias = await getDoc(D(db, w, 'aliases/main'));
  if (alias.exists()) await setDoc(alias.ref, { map: Object.fromEntries(Object.entries(alias.data().map as Record<string, string[]>).filter(([, v]) => !v.includes(pid))) });
  const logs = [...(await getDocs(query(C(db, w, 'log'), where('pid', '==', pid)))).docs, ...(await getDocs(query(C(db, w, 'log'), where('pids', 'array-contains', pid)))).docs];
  for (let i = 0; i < logs.length; i += 5) { const b = writeBatch(db); logs.slice(i, i + 5).forEach(d => b.delete(d.ref)); await b.commit(); }
  await deleteDoc(mark.ref);
  return true;
};
export const restore = (db: Firestore, w: Who, now: Player, e: LogEntry) => editPlayer(db, w, now, e.before as PlayerData, `還原 ${(e.before as PlayerData).name} 的資料`);

/* ---------- 比賽 ---------- */
const pidsOf = (r: Entry[]) => [...new Set(r.flatMap(x => x.pid ?? []))];
/** 比賽是公開的，所以存進去的名字一律遮住；畫面上再依球員資料換回全名 */
const hideNames = (r: Entry[]) => r.map(({ was: _, ...x }) => ({ ...x, name: mask(x.name) }));
const body = ({ id: _, ...d }: Game): GameData => ({ ...d, roster: hideNames(d.roster) });
/** 資料庫裡現在的內容。球員改過名字時，舊名單還是原本的名字 */
const stored = (g: Game): GameData => ({ ...body(g), roster: g.roster.map(({ was, ...x }) => ({ ...x, name: was ?? mask(x.name) })) });
// 建立時間用手機的時間：若等伺服器決定，還沒確認前接著改名單會因為時間對不上而整批被退回。
export const addGame = (db: Firestore, w: Who, f: GameForm) => {
  const g = doc(C(db, w, 'games')), l = doc(C(db, w, 'log')), b = writeBatch(db);
  const data = { ...f, status: 'draft', moved: false, roster: [], pids: [], at: Timestamp.now(), rev: l.id };
  b.set(g, data);
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `建立比賽（對 ${f.opp}）`, gid: g.id, pids: [], before: null, after: data });
  return { id: g.id, done: b.commit() };
};
/** 立刻回傳修改後的比賽供畫面使用，done 是資料庫確認的結果 */
export const editGame = (db: Firestore, w: Who, old: Game, x: Partial<GameData>, what: string) => {
  const l = doc(C(db, w, 'log')), b = writeBatch(db), data: GameData = { ...body(old), ...x, at: old.at, rev: l.id };
  data.roster = hideNames(data.roster); data.pids = pidsOf(data.roster); if (!data.live) delete data.live;
  b.set(D(db, w, 'games', old.id), data);
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `${what}（對 ${data.opp}）`, gid: old.id, pids: [...new Set([...old.pids, ...data.pids])], before: stored(old), after: data });
  return { game: { id: old.id, ...data } as Game, done: b.commit() };
};
/** 模擬模式要用的原始資料副本 */
export const snap = async (db: Firestore, w: Who, team: Team, players: Player[], games: Game[], league: League | null, url: string): Promise<Snap> => {
  const evs: Snap['evs'] = {}, ms = (t?: Timestamp) => t?.toMillis?.() ?? Date.now();
  for (const g of games) if (g.live) evs[g.id] = (await getDocs(C(db, w, 'games', g.id, 'ev'))).docs.map(d => { const e = d.data() as Omit<PlayEv, 'id'>; return { ...e, id: d.id, ts: e.ts ? ms(e.ts) : e.t }; });
  return { tid: w.tid, me: w.nick, team, players: players.map(({ upd: _, ...p }) => ({ ...p, at: ms(p.at) })), games: games.map(g => ({ id: g.id, ...stored(g), at: ms(g.at) })), league, url, evs };
};
/** 自己建立的比賽才能刪除。逐筆記錄（ev）留著，還原後就會接回來 */
export const canDrop = (g: Game) => !g.lg && g.status !== 'live';
export const dropGame = (db: Firestore, w: Who, g: Game) => {
  const b = writeBatch(db), before = stored(g);
  b.delete(D(db, w, 'games', g.id));
  b.set(D(db, w, 'log', `del_${g.rev}`), { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `刪除比賽（對 ${g.opp}）`, gid: g.id, pids: g.pids, before, after: null });
  return { before, done: b.commit() };
};
export const undropGame = (db: Firestore, w: Who, id: string, old: GameData) => {
  const l = doc(C(db, w, 'log')), b = writeBatch(db), data = { ...old, rev: l.id };
  b.set(D(db, w, 'games', id), data); b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `還原刪除的比賽（對 ${old.opp}）`, gid: id, pids: old.pids, before: null, after: data });
  return b.commit();
};
/* ---------- 比賽中的記錄 ---------- */
let clock = 0;
/** 新增一筆紀錄。離線時先存在手機，連上網後依序補傳 */
export const addPlay = (db: Firestore, w: Who, gid: string, k: PlayEv['k'], x: PlayEv['x']) => {
  const r = doc(C(db, w, 'games', gid, 'ev')), t = clock = Math.max(Date.now(), clock + 1);
  return { ev: { id: r.id, k, uid: w.uid, nick: mask(w.nick), t, ts: null, x } as PlayEv, done: setDoc(r, { k, uid: w.uid, nick: mask(w.nick), t, ts: serverTimestamp(), x }) };
};
export const setClaim = (db: Firestore, w: Who, gid: string, key: string, on: boolean) => { const r = D(db, w, 'games', gid, 'claims', key); return on ? setDoc(r, { uid: w.uid, nick: mask(w.nick) }) : deleteDoc(r); };

/* ---------- 聯盟賽程 ---------- */
/** 網址由管理員設定，所有球隊共用；選哪一隊由各隊教練設定 */
export const setLeagueUrl = (db: Firestore, url: string) => setDoc(doc(db, 'public/league'), { url });
export const setLeague = (db: Firestore, w: Who, l: League | null) => l ? setDoc(D(db, w, 'conf/league'), l) : deleteDoc(D(db, w, 'conf/league'));
/** 把聯盟賽程寫進比賽。先向伺服器讀最新資料，兩位隊務同時開啟時，慢的那一位會被規則擋下 */
export const syncLeague = async (db: Firestore, w: Who, d: Schedule, l: League, team: Team) => {
  const now = (await getDocsFromServer(C(db, w, 'games'))).docs.map(x => ({ id: x.id, ...x.data() }) as Game), p = plan(d, l, team, now);
  for (const { id, ...g } of p.create) {
    const log = doc(C(db, w, 'log')), b = writeBatch(db), data = { ...g, at: serverTimestamp(), rev: log.id };
    b.set(D(db, w, 'games', id), data);
    b.set(log, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: '匯入聯盟賽程', gid: id, pids: [], before: null, after: data });
    await b.commit();
  }
  for (const u of p.update) await editGame(db, w, u.g, u.x, u.what).done;
  return p.create.length + p.update.length;
};
/** 讀不到時（例如離線）當作沒有記住任何稱呼，仍可用名字比對 */
export const aliases = async (db: Firestore, w: Who): Promise<Record<string, string[]>> => { try { return (await getDoc(D(db, w, 'aliases/main'))).data()?.map ?? {}; } catch { return {}; } };
export const learnAlias = (db: Firestore, w: Who, map: Record<string, string[]>) => setDoc(D(db, w, 'aliases/main'), { map }, { merge: true });

/* ---------- 備份，以及把舊版（只有一支球隊）的資料搬到新架構 ---------- */
type Row = { id: string } & Record<string, unknown>;
const all = async (db: Firestore, ...p: [string, ...string[]]): Promise<Row[]> => (await getDocsFromServer(collection(db, ...p))).docs.map(d => ({ id: d.id, ...d.data() }));
const withEv = async (db: Firestore, games: Row[], ...p: string[]) => { const out: Record<string, Row[]> = {}; for (const g of games) if (g.live) out[g.id] = await all(db, ...([...p, 'games', g.id, 'ev'] as unknown as [string, ...string[]])); return out; };
export const backup = async (db: Firestore) => {
  if (sim) throw { code: 'sim' }; // 避免把假資料當成備份
  const teams = await all(db, 'teams'), out: Record<string, unknown> = {};
  for (const t of teams) {
    const x: Record<string, unknown> = { team: t };
    for (const c of ['players', 'games', 'staff', 'parents', 'aliases', 'conf', 'log']) x[c] = c === 'conf' ? (await getDoc(doc(db, 'teams', t.id, 'conf/league'))).data() ?? null : c === 'aliases' ? (await getDoc(doc(db, 'teams', t.id, 'aliases/main'))).data() ?? null : await all(db, 'teams', t.id, c);
    x.plays = await withEv(db, x.games as Row[], 'teams', t.id); out[t.id] = x;
  }
  return { teams: out, admins: await all(db, 'admins') };
};
export const oldData = async (db: Firestore) => {
  const out: Record<string, Row[]> = {}; for (const c of ['team', 'players', 'games', 'log', 'aliases', 'league', 'staff']) out[c] = await all(db, c);
  return { ...out, plays: await withEv(db, out.games) } as Record<string, Row[]> & { plays: Record<string, Row[]> };
};
export const OLD_TID = 'main';
/** 搬移舊資料。可以重複執行，最後核對數量相同才標記完成；舊資料不會刪除 */
export const migrate = async (db: Firestore, uid: string, d: Awaited<ReturnType<typeof oldData>>) => {
  const T = ['teams', OLD_TID], todo: [DocumentReference, Record<string, unknown>][] = [], put = (x: Row | Record<string, unknown>, ...p: string[]) => { const { id: _, ...v } = x; todo.push([doc(db, p[0], ...p.slice(1)), v]); };
  const t = d.team[0], me = d.staff.find(x => x.id === uid); if (!t || !me) throw new Error('找不到舊資料');
  put({ nick: me.name }, 'users', uid);
  for (const s of d.staff) { if (s.role === 'admin' && s.status === 'active') put({ name: s.name }, 'admins', s.id); else put({ name: s.name, title: s.title === '教練' ? '教練' : '隊務', status: s.status }, ...T, 'staff', s.id); }
  put({ name: t.name, mins: t.mins, need: t.need, hide: false, at: Timestamp.now() }, ...T);
  for (const p of d.players) put(p, ...T, 'players', p.id);
  put({ m: Object.fromEntries((d.players as unknown as Player[]).filter(p => p.status !== 'hidden').map(p => [p.id, pubOf(p)])) }, ...T, 'pub', 'roster');
  for (const g of d.games) { put({ ...g, roster: hideNames(g.roster as Entry[]) }, ...T, 'games', g.id); for (const e of d.plays[g.id] ?? []) put({ ...e, nick: mask(e.nick as string) }, ...T, 'games', g.id, 'ev', e.id); }
  for (const l of d.log) put(l, ...T, 'log', l.id);
  for (const a of d.aliases) put(a, ...T, 'aliases', a.id);
  for (const l of d.league) put(l, ...T, 'conf', 'league');
  for (let i = 0; i < todo.length; i += 100) { const b = writeBatch(db); todo.slice(i, i + 100).forEach(([r, v]) => b.set(r, v)); await b.commit(); }
  for (const c of ['players', 'games', 'log']) if ((await all(db, 'teams', OLD_TID, c)).length !== d[c].length) throw new Error(`${c} 數量不符`);
  await setDoc(doc(db, 'public/moved'), { at: serverTimestamp() });
};
/** 刪除搬移後留下的舊資料，回傳刪了幾筆 */
export const clearOld = async (db: Firestore) => {
  let n = 0; const refs: DocumentReference[] = [], add = async (...p: [string, ...string[]]) => { const s = await getDocsFromServer(collection(db, ...p)); refs.push(...s.docs.map(x => x.ref)); return s.docs.map(x => x.id); };
  for (const g of await add('games')) { await add('games', g, 'ev'); await add('games', g, 'claims'); }
  for (const m of await add('members')) await add('members', m, 'kids');
  for (const c of ['team', 'secrets', 'requests', 'links', 'private', 'owners', 'players', 'log', 'purge', 'aliases', 'league', 'staff'] as const) await add(c);
  for (let i = 0; i < refs.length; i += 100) { const b = writeBatch(db); refs.slice(i, i + 100).forEach(r => b.delete(r)); await b.commit(); n += Math.min(100, refs.length - i); }
  return n;
};
