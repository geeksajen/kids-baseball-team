import { onAuthStateChanged, onIdTokenChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where, type DocumentData, type Query } from 'firebase/firestore';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { anonymous, auth, db } from './firebase';
import { plan, preview, readSchedule, type Plan } from './league';
import { byNo, sha256, type Game, type GameData, type League, type Owner, type Player, type Schedule, type Staff, type Team } from './model';
import { claim, editGame, finishPurge, join, own, syncLeague, type Who } from './ops';

/* 這支手機記得的東西：進場資料，以及孩子的短碼（資料庫只有雜湊值，查不回來） */
const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式不能存，仍可使用 */ } };
export const me = { get: () => load<{ nick: string; pass: string } | null>('kbt-me', null), set: (v: { nick: string; pass: string }) => save('kbt-me', v) };
export const codes = {
  get: () => load<Record<string, string>>('kbt-codes', {}),
  add: (pid: string, code: string) => save('kbt-codes', { ...codes.get(), [pid]: code }),
  drop: (pid: string) => { const c = codes.get(); delete c[pid]; save('kbt-codes', c); },
};
/* 群組連結帶著通行碼：#p=通行碼，或接在其他頁面後面，例如 #game-編號&p=通行碼。讀完就從網址拿掉；# 後面不會傳給網站主機 */
const takePass = () => { const m = location.hash.match(/[#&]p=([A-Z0-9]{8})(?=&|$)/i); if (m) { const h = location.hash.replace(m[0], ''); history.replaceState(null, '', location.pathname + location.search + (h && (h.startsWith('#') ? h : `#${h.slice(1)}`))); } return m ? m[1].toUpperCase() : ''; };
const first = takePass();
export const passLink = (base: string, pass: string, page = '') => `${base}#${page}${pass && `${page && '&'}p=${pass}`}`;
/** 從連結直接進來、還沒填稱呼的人 */
export const NONAME = '家長';
export const forget = () => { localStorage.removeItem('kbt-me'); localStorage.removeItem('kbt-codes'); };

type Phase = 'loading' | 'error' | 'setup' | 'gate' | 'in';
export interface Session {
  phase: Phase; user: User | null; google: boolean; staff: Staff | null; isStaff: boolean; isAdmin: boolean;
  member: { nick: string; pass: string } | null; who: Who; team: Team | null; players: Player[] | null; kids: string[];
  canEdit: (id: string) => boolean; games: Game[] | null; oldRules: boolean; oldLive: boolean; league: LeagueState;
  /** 已經有人認領的球員。null 是讀取中，或主控台的規則還沒更新 */
  owners: Record<string, Owner> | null;
  /** 目前的通行碼，用來產生群組連結 */
  pass: string;
}
/** old：主控台的規則還沒更新。url 是設定的網址，data 是最近一次抓到的賽程（網址不符時為 null） */
export interface LeagueState { old: boolean; ready: boolean; url: string; conf: League | null; data: Schedule | null; feed: Schedule | null; gone: string[]; failed: boolean }
export const Ctx = createContext<Session>(null as unknown as Session);
export const useS = () => useContext(Ctx);

/** 監聽一份文件。undefined 是讀取中，null 是不存在，'denied' 是沒有權限 */
export function useDocData<T>(path: string | null, key = ''): T | null | undefined | 'denied' {
  const [v, set] = useState<{ k: string; d: T | null | 'denied' }>(), k = `${path}|${key}`;
  useEffect(() => {
    if (!path) return;
    // 還沒被伺服器確認的寫入先不算數，否則會搶先去讀還沒有權限的資料
    return onSnapshot(doc(db, path), { includeMetadataChanges: true }, s => { if (!s.metadata.hasPendingWrites) set({ k, d: s.exists() ? (s.data() as T) : null }); }, () => set({ k, d: 'denied' }));
  }, [path, k]);
  return v?.k === k ? v.d : undefined;
}
export function useList<T>(make: (() => Query<DocumentData>) | null, key: string): (T & { id: string })[] | null {
  const [v, set] = useState<{ k: string; d: (T & { id: string })[] }>();
  useEffect(() => {
    if (!make) return;
    return onSnapshot(make(), s => set({ k: key, d: s.docs.map(d => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as T) })) }), e => { console.warn(key, e.code); set({ k: key, d: [] }); });
    // key 已經代表查詢內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !make]);
  return v?.k === key ? v.d : null;
}

/** 目前仍有效的家庭連結；隊務重發時會立刻失效 */
function useKids(uid: string, on: boolean) {
  const kids = useList<{ code: string }>(on ? () => collection(db, 'members', uid, 'kids') as unknown as Query<DocumentData> : null, `kids|${uid}|${on}`);
  const [ok, set] = useState<Record<string, boolean>>({}), sig = (kids ?? []).map(k => k.id + k.code).join();
  useEffect(() => {
    let dead = false; const off: (() => void)[] = []; set({});
    for (const k of kids ?? []) void sha256(k.code).then(h => {
      if (!dead) off.push(onSnapshot(doc(db, 'links', h), s => set(o => ({ ...o, [k.id]: s.data()?.pid === k.id })), () => set(o => ({ ...o, [k.id]: false }))));
    });
    return () => { dead = true; off.forEach(f => f()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (kids ?? []).map(k => k.id).filter(id => ok[id]);
}

/* 還沒被資料庫確認的比賽修改先顯示出來；連續快速點選時，下一次修改也以它為準 */
let ahead: Record<string, Game> = {};
const subs = new Set<() => void>(), bump = () => subs.forEach(f => f());
const useAhead = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => ahead);
/** 修改比賽並立刻更新畫面；失敗時退回並呼叫 fail */
export const change = (w: Who, shown: Game, x: Partial<GameData> | ((g: Game) => Partial<GameData>), what: string, fail: (e: unknown) => void) => {
  const cur = ahead[shown.id] ?? shown, { game, done } = editGame(db, w, cur, typeof x === 'function' ? x(cur) : x, what);
  ahead = { ...ahead, [game.id]: game }; bump();
  const clear = () => { const n = { ...ahead }; delete n[game.id]; ahead = n; bump(); };
  done.then(() => { if (ahead[game.id]?.rev === game.rev) clear(); }, e => { clear(); fail(e); });
};

/* 賽程由 GitHub 定時抓取後放在這個公開檔案，內容只有聯盟本來就公開的資料 */
const FEED = 'https://raw.githubusercontent.com/geeksajen/kids-baseball-team/league-data/schedule.json';
function useFeed(on: boolean) {
  const [d, set] = useState<Schedule | null>(() => readSchedule(load('kbt-league', null)));
  useEffect(() => {
    if (!on) return;
    let last = 0;
    const get = () => {
      if (document.hidden || Date.now() - last < 6e5) return; last = Date.now();
      fetch(FEED).then(r => r.ok ? r.json() : null).then(x => { const v = readSchedule(x); if (v) { set(v); save('kbt-league', v); } }).catch(() => { last = 0; });
    };
    get(); document.addEventListener('visibilitychange', get); return () => document.removeEventListener('visibilitychange', get);
  }, [on]);
  return d;
}
const NONE: Plan = { create: [], update: [], gone: [] }, tries = new Set<string>();

export function useSession(): Session {
  const [user, setUser] = useState<User | null>(null), [failed, setFailed] = useState(false), [, tick] = useState(0);
  useEffect(() => {
    const a = onAuthStateChanged(auth, u => { setUser(u); if (!u) anonymous().catch(() => setFailed(true)); });
    const b = onIdTokenChanged(auth, () => tick(n => n + 1)); // 匿名升級成 Google 時 uid 不變，要重新整理畫面
    return () => { a(); b(); };
  }, []);
  const uid = user?.uid ?? '', isGoogle = !!user && !user.isAnonymous;
  const ready = useDocData(uid && 'public/app', uid);
  const staffDoc = useDocData<Staff>(uid ? `staff/${uid}` : null), memberDoc = useDocData<{ nick: string; pass: string }>(uid ? `members/${uid}` : null);
  const staff = staffDoc && staffDoc !== 'denied' && staffDoc.status === 'active' ? staffDoc : null;
  const member = memberDoc && memberDoc !== 'denied' ? memberDoc : null, known = staffDoc !== undefined && memberDoc !== undefined;
  const team = useDocData<Team>(ready && known && (staff || member) ? 'team/main' : null, `${uid}|${staff?.role}|${member?.pass}`);
  const on = !!team && team !== 'denied';

  // 換了身分（例如登入 Google）時，用這支手機記得的通行碼自動進場
  const [tried, setTried] = useState(''), stored = me.get(), [key, setKey] = useState(first);
  useEffect(() => { const f = () => { const p = takePass(); if (p) setKey(p); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // 連結裡的通行碼優先；已經用同一個通行碼進來的，或隊務，不用再做一次
  const byLink = !!ready && known && !!key && !staff && member?.pass !== key, auto = !!ready && known && !key && !member && !!stored && tried !== uid;
  useEffect(() => { if (!byLink) return; const nick = member?.nick ?? stored?.nick ?? NONAME; join(db, uid, nick, key).then(() => me.set({ nick, pass: key })).catch(() => {}).finally(() => setKey('')); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [byLink, uid]);
  const gate = useDocData<{ pass: string }>(on && staff ? 'secrets/gate' : null, uid), pass = staff ? (gate && gate !== 'denied' ? gate.pass : '') : member?.pass ?? '';
  useEffect(() => { if (auto && stored) join(db, uid, stored.nick, stored.pass).catch(() => {}).finally(() => setTried(uid)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [auto, uid]);

  const isStaff = !!staff, players = useList<Omit<Player, 'id'>>(on ? () => isStaff ? query(collection(db, 'players')) : query(collection(db, 'players'), where('status', 'in', ['active', 'left'])) : null, `players|${uid}|${on}|${isStaff}`) as Player[] | null;
  const v2 = useDocData(on ? 'public/v2' : null, uid), oldRules = v2 === 'denied', v3 = useDocData(on ? 'public/v3' : null, uid), v4 = useDocData(on ? 'public/v4' : null, uid), front = useAhead();
  const rawGames = useList<GameData>(on && v2 === null ? () => query(collection(db, 'games')) : null, `games|${uid}|${on}|${v2 === null}`) as Game[] | null;
  const isAdmin = staff?.role === 'admin', nick = staff?.name ?? '';
  useEffect(() => { if (isAdmin && v2 === null) finishPurge(db, { uid, nick }).catch(() => {}); }, [isAdmin, v2, uid, nick]);
  const link = useDocData<{ url: string }>(on ? 'public/league' : null, uid), conf = useDocData<League>(on && link !== undefined && link !== 'denied' ? 'league/main' : null, `${uid}|${member?.pass}`), feed = useFeed(on && link !== undefined && link !== 'denied');
  const url = link && link !== 'denied' ? link.url : '', lconf = conf && conf !== 'denied' ? conf : null, data = feed && url === feed.url ? feed : null, [sync, setSync] = useState({ busy: false, failed: false });
  const shown = rawGames && rawGames.map(g => front[g.id] ?? g), p = data && lconf && shown && on ? plan(data, lconf, team as Team, shown) : NONE;
  // 隊務開啟網站時自動存進資料庫；同樣的內容每次開啟只試一次，避免失敗時一直重送
  const todo = isStaff && (p.create.length || p.update.length) ? JSON.stringify([uid, data, lconf, p.create.map(g => g.id), p.update.map(u => [u.g.id, u.x])]) : '';
  useEffect(() => {
    if (!todo || sync.busy || tries.has(todo) || !data || !lconf || !team || team === 'denied') return;
    tries.add(todo); setSync({ busy: true, failed: false }); // 一次只跑一個，兩個同時寫會互相退回
    syncLeague(db, { uid, nick }, data, lconf, team).then(() => setSync({ busy: false, failed: false }), e => { console.warn('league', e); setSync({ busy: false, failed: true }); });
    // todo 已經代表全部內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo, sync.busy]);
  const kids = useKids(uid, on), ownList = useList<Owner>(on && v4 === null ? () => query(collection(db, 'owners')) : null, `owners|${uid}|${on}|${v4 === null}`), owners = ownList && Object.fromEntries(ownList.map(o => [o.id, o]));
  const mynick = staff?.name ?? member?.nick ?? '', lack = owners ? kids.filter(k => !owners[k]).join() : '';
  useEffect(() => { if (lack && mynick) lack.split(',').forEach(k => own(db, { uid, nick: mynick }, k).catch(() => {})); }, [lack, uid, mynick]);
  useEffect(() => { // 換身分後把孩子帶過來
    if (on) for (const [pid, code] of Object.entries(codes.get())) claim(db, uid, code).then(x => { if (!x) codes.drop(pid); }).catch(() => {});
  }, [on, uid]);

  const phase: Phase = failed || ready === 'denied' ? 'error' : !user || ready === undefined || !known ? 'loading' : ready === null ? 'setup' : on ? 'in'
      : (auto || byLink || ((staff || member) && team === undefined)) ? 'loading' : 'gate';
  return {
    phase, user, google: isGoogle, staff, isStaff, isAdmin: staff?.role === 'admin', member, team: on ? team : null, kids,
    who: { uid, nick: mynick }, owners, pass, players: players && [...players].sort(byNo), canEdit: id => isStaff || kids.includes(id),
    games: oldRules ? [] : shown && (isStaff ? shown : preview(shown, p)), oldRules, oldLive: v3 === 'denied',
    league: { old: link === 'denied', ready: link !== undefined && (link === 'denied' || conf !== undefined), url, conf: lconf, data, feed, gone: p.gone, failed: sync.failed && !!todo },
  };
}
