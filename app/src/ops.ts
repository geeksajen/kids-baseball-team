import { collection, deleteDoc, doc, getDoc, getDocs, getDocsFromServer, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';
import { newCode, sha256, type Entry, type Game, type GameData, type GameForm, type League, type LogEntry, type PlayEv, type Player, type PlayerData, type PlayerForm, type Schedule, type Staff, type Team } from './model';
import { plan } from './league';

/* 所有寫入資料庫的動作。每個動作要附帶的紀錄與限制，都和 firestore.rules 對應。 */
export interface Who { uid: string; nick: string }

export const createTeam = async (db: Firestore, uid: string, team: Team, name: string) => {
  const b = writeBatch(db), pass = newCode();
  b.set(doc(db, 'public/app'), { at: serverTimestamp() });
  b.set(doc(db, 'team/main'), team);
  b.set(doc(db, 'secrets/gate'), { pass });
  b.set(doc(db, 'staff', uid), { name, role: 'admin', title: '', status: 'active' } satisfies Staff);
  await b.commit();
  return pass;
};
export const join = (db: Firestore, uid: string, nick: string, pass: string) => setDoc(doc(db, 'members', uid), { nick, pass });
export const setPass = async (db: Firestore) => { const pass = newCode(); await setDoc(doc(db, 'secrets/gate'), { pass }); return pass; };
export const setTeam = (db: Firestore, t: Team) => setDoc(doc(db, 'team/main'), t);

const form = (p: PlayerForm): PlayerForm => ({ name: p.name, no: p.no, school: p.school, grade: p.grade, throws: p.throws, bats: p.bats, pos: p.pos, type: p.type, status: p.status, isNew: p.isNew });
const strip = ({ id: _, ...d }: Player) => d;

/** 新增球員，同時產生家庭短碼。mineToo：把球員加入這支手機的「我的小孩」 */
export const addPlayer = async (db: Firestore, w: Who, f: PlayerForm, mineToo: boolean) => {
  const p = doc(collection(db, 'players')), l = doc(collection(db, 'log')), code = newCode(), hash = await sha256(code), b = writeBatch(db);
  const data = { ...form(f), at: serverTimestamp(), upd: serverTimestamp(), rev: l.id };
  b.set(p, data);
  b.set(doc(db, 'private', p.id), { hash });
  b.set(doc(db, 'links', hash), { pid: p.id });
  if (mineToo) b.set(doc(db, 'members', w.uid, 'kids', p.id), { code });
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `新增球員 ${f.name}`, pid: p.id, before: null, after: data });
  await b.commit();
  return { id: p.id, code };
};
export const editPlayer = async (db: Firestore, w: Who, old: Player, f: PlayerForm, what = `修改 ${f.name} 的資料`) => {
  const l = doc(collection(db, 'log')), b = writeBatch(db);
  const data = { ...form(f), at: old.at, upd: serverTimestamp(), rev: l.id };
  b.set(doc(db, 'players', old.id), data);
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what, pid: old.id, before: strip(old), after: data });
  await b.commit();
};
/** 用短碼把球員加入這支手機；找不到時回傳 null */
export const claim = async (db: Firestore, uid: string, code: string) => {
  const link = await getDoc(doc(db, 'links', await sha256(code)));
  if (!link.exists()) return null;
  const pid = link.data().pid as string;
  await setDoc(doc(db, 'members', uid, 'kids', pid), { code });
  return pid;
};
/** 家長直接認領還沒有人認領的球員。同時換上新的家庭連結，之後可以轉給另一位家長 */
export const adopt = async (db: Firestore, w: Who, p: Player) => {
  const code = newCode(), hash = await sha256(code), b = writeBatch(db);
  b.set(doc(db, 'private', p.id), { hash });
  b.set(doc(db, 'links', hash), { pid: p.id });
  b.set(doc(db, 'members', w.uid, 'kids', p.id), { code });
  b.set(doc(db, 'owners', p.id), { uid: w.uid, nick: w.nick, at: serverTimestamp() });
  b.set(doc(collection(db, 'log')), { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `認領 ${p.name}`, pid: p.id, before: null, after: null });
  await b.commit();
  return code;
};
/** 用家庭連結加入或自己登錄的家長，也補記為已認領 */
export const own = (db: Firestore, w: Who, pid: string) => setDoc(doc(db, 'owners', pid), { uid: w.uid, nick: w.nick, at: serverTimestamp() });
export const disown = async (db: Firestore, uid: string, pid: string) => { const b = writeBatch(db); b.delete(doc(db, 'owners', pid)); b.delete(doc(db, 'members', uid, 'kids', pid)); await b.commit(); };
export const unclaim = (db: Firestore, uid: string, pid: string) => deleteDoc(doc(db, 'members', uid, 'kids', pid));
/** 換一組新的家庭連結，舊的全部失效。owned：同時取消目前的認領 */
export const reissue = async (db: Firestore, w: Who, p: Player, owned = false, what = `重發 ${p.name} 的家庭連結`) => {
  const old = await getDoc(doc(db, 'private', p.id)), code = newCode(), hash = await sha256(code), b = writeBatch(db);
  b.set(doc(db, 'private', p.id), { hash });
  b.set(doc(db, 'links', hash), { pid: p.id });
  if (old.exists()) b.delete(doc(db, 'links', old.data().hash));
  if (owned) b.delete(doc(db, 'owners', p.id));
  b.set(doc(collection(db, 'log')), { uid: w.uid, nick: w.nick, at: serverTimestamp(), what, pid: p.id, before: null, after: null });
  await b.commit();
  return code;
};
/** 永久刪除：連同過去名單、接龍稱呼和修改紀錄裡的個人資料一起清除 */
export const deletePlayer = async (db: Firestore, w: Who, p: Player, owned = false) => {
  const old = await getDoc(doc(db, 'private', p.id));
  const b = writeBatch(db);
  b.delete(doc(db, 'players', p.id));
  b.delete(doc(db, 'private', p.id));
  if (old.exists()) b.delete(doc(db, 'links', old.data().hash));
  if (owned) b.delete(doc(db, 'owners', p.id));
  b.set(doc(db, 'purge', w.uid), { pid: p.id });
  await b.commit();
  await finishPurge(db, w);
};
/** 清理到一半斷線時，下次管理員開啟會再呼叫一次接著做完。回傳是否有東西要清 */
export const finishPurge = async (db: Firestore, w: Who) => {
  const mark = await getDoc(doc(db, 'purge', w.uid));
  if (!mark.exists()) return false;
  const pid = mark.data().pid as string;
  const games = await getDocs(query(collection(db, 'games'), where('pids', 'array-contains', pid)));
  for (const d of games.docs) {
    const g = { id: d.id, ...d.data() } as Game;
    await editGame(db, w, g, { roster: g.roster.map(r => r.pid === pid ? { ...r, pid: null, name: '已刪除球員', no: '' } : r) }, '清除已刪除球員').done;
  }
  const alias = await getDoc(doc(db, 'aliases/main'));
  if (alias.exists()) {
    const map = Object.fromEntries(Object.entries(alias.data().map as Record<string, string[]>).filter(([, v]) => !v.includes(pid)));
    await setDoc(alias.ref, { map });
  }
  const logs = [...(await getDocs(query(collection(db, 'log'), where('pid', '==', pid)))).docs, ...(await getDocs(query(collection(db, 'log'), where('pids', 'array-contains', pid)))).docs];
  for (let i = 0; i < logs.length; i += 5) {
    const b = writeBatch(db);
    logs.slice(i, i + 5).forEach(d => b.delete(d.ref));
    await b.commit();
  }
  await deleteDoc(mark.ref);
  return true;
};
export const restore = (db: Firestore, w: Who, now: Player, e: LogEntry) => editPlayer(db, w, now, e.before as PlayerData, `還原 ${(e.before as PlayerData).name} 的資料`);

export const askStaff = (db: Firestore, uid: string, name: string) => setDoc(doc(db, 'requests', uid), { name, at: serverTimestamp() });
export const approve = async (db: Firestore, uid: string, name: string) => {
  const b = writeBatch(db);
  b.set(doc(db, 'staff', uid), { name, role: 'staff', title: '', status: 'active' } satisfies Staff);
  b.delete(doc(db, 'requests', uid));
  await b.commit();
};
export const reject = (db: Firestore, uid: string) => deleteDoc(doc(db, 'requests', uid));
export const setStaff = (db: Firestore, uid: string, s: Partial<Staff>) => updateDoc(doc(db, 'staff', uid), s);
export const rename = async (db: Firestore, uid: string, nick: string, staff: boolean, pass: string) => {
  if (staff) await updateDoc(doc(db, 'staff', uid), { name: nick });
  if (pass) await setDoc(doc(db, 'members', uid), { nick, pass });
};

/* ---------- 比賽 ---------- */
const pidsOf = (r: Entry[]) => [...new Set(r.flatMap(x => x.pid ?? []))];
const body = ({ id: _, ...d }: Game): GameData => d;
// 建立時間用手機的時間：若等伺服器決定，還沒確認前接著改名單會因為時間對不上而整批被退回。
// oldRules 是主控台還沒更新規則時的舊做法
export const addGame = (db: Firestore, w: Who, f: GameForm, oldRules = false) => {
  const g = doc(collection(db, 'games')), l = doc(collection(db, 'log')), b = writeBatch(db);
  const data = { ...f, status: 'draft', moved: false, roster: [], pids: [], at: oldRules ? serverTimestamp() : Timestamp.now(), rev: l.id };
  b.set(g, data);
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `建立比賽（對 ${f.opp}）`, gid: g.id, pids: [], before: null, after: data });
  return { id: g.id, done: b.commit() };
};
/** 立刻回傳修改後的比賽供畫面使用，done 是資料庫確認的結果 */
export const editGame = (db: Firestore, w: Who, old: Game, x: Partial<GameData>, what: string) => {
  const l = doc(collection(db, 'log')), b = writeBatch(db), data: GameData = { ...body(old), ...x, at: old.at, rev: l.id };
  data.pids = pidsOf(data.roster); if (!data.live) delete data.live;
  b.set(doc(db, 'games', old.id), data);
  b.set(l, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `${what}（對 ${data.opp}）`, gid: old.id, pids: [...new Set([...old.pids, ...data.pids])], before: body(old), after: data });
  return { game: { id: old.id, ...data } as Game, done: b.commit() };
};
/* ---------- 比賽中的記錄 ---------- */
let clock = 0;
/** 新增一筆紀錄。離線時先存在手機，連上網後依序補傳 */
export const addPlay = (db: Firestore, w: Who, gid: string, k: PlayEv['k'], x: PlayEv['x']) => {
  const r = doc(collection(db, 'games', gid, 'ev')), t = clock = Math.max(Date.now(), clock + 1);
  return { ev: { id: r.id, k, uid: w.uid, nick: w.nick, t, ts: null, x } as PlayEv, done: setDoc(r, { k, uid: w.uid, nick: w.nick, t, ts: serverTimestamp(), x }) };
};
export const setClaim = (db: Firestore, w: Who, gid: string, key: string, on: boolean) => { const r = doc(db, 'games', gid, 'claims', key); return on ? setDoc(r, { uid: w.uid, nick: w.nick }) : deleteDoc(r); };

/* ---------- 聯盟賽程 ---------- */
export const setLeague = async (db: Firestore, url: string, l: League | null) => {
  const b = writeBatch(db); b.set(doc(db, 'public/league'), { url });
  if (l) b.set(doc(db, 'league/main'), l); else b.delete(doc(db, 'league/main'));
  await b.commit();
};
/** 把聯盟賽程寫進比賽。先向伺服器讀最新資料，兩位隊務同時開啟時，慢的那一位會被規則擋下 */
export const syncLeague = async (db: Firestore, w: Who, d: Schedule, l: League, team: Team) => {
  const now = (await getDocsFromServer(collection(db, 'games'))).docs.map(x => ({ id: x.id, ...x.data() }) as Game), p = plan(d, l, team, now);
  for (const { id, ...g } of p.create) {
    const log = doc(collection(db, 'log')), b = writeBatch(db), data = { ...g, at: serverTimestamp(), rev: log.id };
    b.set(doc(db, 'games', id), data);
    b.set(log, { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: '匯入聯盟賽程', gid: id, pids: [], before: null, after: data });
    await b.commit();
  }
  for (const u of p.update) await editGame(db, w, u.g, u.x, u.what).done;
  return p.create.length + p.update.length;
};
/** 讀不到時（例如離線）當作沒有記住任何稱呼，仍可用暱稱比對 */
export const aliases = async (db: Firestore): Promise<Record<string, string[]>> => { try { return (await getDoc(doc(db, 'aliases/main'))).data()?.map ?? {}; } catch { return {}; } };
export const learnAlias = (db: Firestore, map: Record<string, string[]>) => setDoc(doc(db, 'aliases/main'), { map }, { merge: true });
