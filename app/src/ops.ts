import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';
import { newCode, sha256, type LogEntry, type Player, type PlayerForm, type Staff, type Team } from './model';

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
export const unclaim = (db: Firestore, uid: string, pid: string) => deleteDoc(doc(db, 'members', uid, 'kids', pid));
export const reissue = async (db: Firestore, w: Who, p: Player) => {
  const old = await getDoc(doc(db, 'private', p.id)), code = newCode(), hash = await sha256(code), b = writeBatch(db);
  b.set(doc(db, 'private', p.id), { hash });
  b.set(doc(db, 'links', hash), { pid: p.id });
  if (old.exists()) b.delete(doc(db, 'links', old.data().hash));
  b.set(doc(collection(db, 'log')), { uid: w.uid, nick: w.nick, at: serverTimestamp(), what: `重發 ${p.name} 的家庭連結`, pid: p.id, before: null, after: null });
  await b.commit();
  return code;
};
/** 永久刪除：連同修改紀錄裡的個人資料一起清除 */
export const deletePlayer = async (db: Firestore, p: Player) => {
  const old = await getDoc(doc(db, 'private', p.id));
  const main = writeBatch(db);
  main.delete(doc(db, 'players', p.id));
  main.delete(doc(db, 'private', p.id));
  if (old.exists()) main.delete(doc(db, 'links', old.data().hash));
  await main.commit();
  const logs = await getDocs(query(collection(db, 'log'), where('pid', '==', p.id)));
  for (let i = 0; i < logs.docs.length; i += 10) {
    const b = writeBatch(db);
    logs.docs.slice(i, i + 10).forEach(d => b.delete(d.ref));
    await b.commit();
  }
};
export const restore = (db: Firestore, w: Who, now: Player, e: LogEntry) => editPlayer(db, w, now, e.before!, `還原 ${e.before!.name} 的資料`);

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
