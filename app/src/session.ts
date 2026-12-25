import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where, type DocumentData, type Query } from 'firebase/firestore';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { auth, db, leave } from './firebase';
import { plan, preview, readSchedule, type Plan } from './league';
import { byNo, emptyPlayer, type Ask, type Game, type GameData, type League, type Parent, type Player, type PubPlayer, type Schedule, type Staff, type Team, type TeamDoc } from './model';
import { sim, useRole } from './sim';
import { linkTo, parse, siteOf } from './sites';
import { editGame, finishPurge, OLD_TID, setNick, syncLeague, type Who } from './ops';

const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式不能存，仍可使用 */ } };

/* 網址：#球隊/頁面，例如 #abc/game-123。沒有球隊時是首頁。舊版只有一支球隊的連結會自動轉過去 */
export const HOME = siteOf(location.pathname);
const fixOld = () => {
  if (HOME) return;
  const h = location.hash.slice(1), m = h.match(/^((?:game|live|player)-\w+)/); if (!h || h.includes('/')) return;
  history.replaceState(null, '', location.pathname + location.search + (m ? `#${OLD_TID}/${m[1]}` : ''));
};
fixOld();
const route = () => parse(location.hash, HOME);
export const to = (page: string) => { const { tid } = route(); return tid === HOME ? `#${page}` : `#${tid}/${page}`; };
/** 首頁（所有球隊） */
export const TOP = HOME ? '../' : '#';
export const share = (page: string) => linkTo(location.href, HOME, route().tid, page);
export const go = (page: string) => { location.hash = to(page); };
export const useRoute = () => { const h = useSyncExternalStore(f => { const g = () => { fixOld(); f(); }; addEventListener('hashchange', g); return () => removeEventListener('hashchange', g); }, () => location.hash); void h; return route(); };

type Phase = 'loading' | 'old' | 'move' | 'setup' | 'in';
export interface Session {
  phase: Phase; uid: string; isAdmin: boolean; teams: TeamDoc[];
  /** 以下都是目前球隊的狀態。isStaff：教練、隊務或管理員；inTeam：看得到全名、可以記錄比賽 */
  isStaff: boolean; inTeam: boolean; staff: Staff | null; kids: string[]; asks: Ask[]; who: Who; team: Team | null;
  players: Player[] | null; games: Game[] | null; league: LeagueState;
}
/** url 是設定的網址，data 是最近一次抓到的賽程（網址不符時為 null） */
export interface LeagueState { ready: boolean; url: string; conf: League | null; data: Schedule | null; feed: Schedule | null; gone: string[]; failed: boolean }
export const Ctx = createContext<Session>(null as unknown as Session);
export const useS = () => useContext(Ctx);

/** 監聽一份文件。undefined 是讀取中，null 是不存在，'denied' 是沒有權限 */
export function useDocData<T>(path: string | null, key = ''): T | null | undefined | 'denied' {
  const [v, set] = useState<{ k: string; d: T | null | 'denied' }>(), k = `${path}|${key}`;
  useEffect(() => {
    if (!path) return;
    // 還沒被伺服器確認的寫入先不算數，否則會搶先去讀還沒有權限的資料
    return onSnapshot(doc(db, path), { includeMetadataChanges: true }, s => { if (sim || !s.metadata.hasPendingWrites) set({ k, d: s.exists() ? (s.data() as T) : null }); }, () => set({ k, d: 'denied' }));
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

const has = <T,>(x: T | null | undefined | 'denied'): T | null => x && x !== 'denied' ? x as T : null;

export function useSession(): Session {
  const [real, setUser] = useState<User | null | undefined>(undefined), { tid } = useRoute(), role = useRole(), user = sim ? role ? { uid: `sim-${role}`, displayName: '' } : null : real;
  // 舊版會替每支手機建立匿名帳號，新版不需要了
  useEffect(() => sim ? undefined : onAuthStateChanged(auth, u => { if (u?.isAnonymous) void leave(); else setUser(u); }), []);
  const uid = user?.uid ?? '', v5 = useDocData('public/v5'), ok = v5 === null, app = useDocData(ok ? 'public/app' : null), moved = useDocData(ok ? 'public/moved' : null);
  const T = tid ? `teams/${tid}` : '', at = `${uid}|${tid}`;
  const adminDoc = useDocData<{ name: string }>(ok && uid ? `admins/${uid}` : null, uid), oldStaff = useDocData<{ role: string }>(ok && uid && moved === null && app ? `staff/${uid}` : null, uid), prof = useDocData<{ nick: string }>(ok && uid ? `users/${uid}` : null, uid);
  const staffDoc = useDocData<Staff>(ok && uid && T ? `${T}/staff/${uid}` : null, at), parentDoc = useDocData<Parent>(ok && uid && T ? `${T}/parents/${uid}` : null, at);
  const isAdmin = !!has(adminDoc) || has(oldStaff)?.role === 'admin', known = !uid || (adminDoc !== undefined && prof !== undefined && (!T || (staffDoc !== undefined && parentDoc !== undefined)));
  const display = (user?.displayName || '家長').slice(0, 12), nick = has(prof)?.nick ?? display;
  useEffect(() => { if (uid && prof === null && moved) setNick(db, uid, display).catch(() => {}); }, [uid, prof, moved, display]);

  const teams = useList<Team>(ok ? () => query(collection(db, 'teams')) : null, `teams|${ok}`) as TeamDoc[] | null, teamDoc = teams?.find(t => t.id === tid) ?? null;
  const staff = has(staffDoc)?.status === 'active' ? has(staffDoc) : null, isStaff = isAdmin || !!staff, parent = has(parentDoc), inTeam = isStaff || !!parent, on = !!teamDoc && known;
  const full = useList<Omit<Player, 'id'>>(on && inTeam ? () => isStaff ? query(collection(db, T, 'players')) : query(collection(db, T, 'players'), where('status', 'in', ['active', 'left'])) : null, `players|${at}|${on}|${isStaff}|${inTeam}`) as Player[] | null;
  const pub = useDocData<{ m: Record<string, PubPlayer> }>(on && !inTeam ? `${T}/pub/roster` : null, at), open = pub === undefined ? null : Object.entries(has(pub)?.m ?? {}).map(([id, p]) => ({ ...emptyPlayer, ...p, id }) as Player), players = inTeam ? full : open;
  const asks = useList<Omit<Ask, 'id'>>(on && uid ? () => isStaff ? query(collection(db, T, 'asks')) : query(collection(db, T, 'asks'), where('uid', '==', uid)) : null, `asks|${at}|${on}|${isStaff}`) as Ask[] | null;
  const front = useAhead(), rawGames = useList<GameData>(on ? () => query(collection(db, T, 'games')) : null, `games|${at}|${on}`) as Game[] | null, w: Who = { uid, nick, tid };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && isStaff && has(prof)) finishPurge(db, w).catch(() => {}); }, [on, isStaff, at, !!has(prof)]);

  const link = useDocData<{ url: string }>(ok ? 'public/league' : null), conf = useDocData<League>(on ? `${T}/conf/league` : null, at), feed = useFeed(on);
  const url = has(link)?.url ?? '', lconf = has(conf), data = feed && url === feed.url ? feed : null, [sync, setSync] = useState({ busy: false, failed: false });
  const shown = rawGames && rawGames.map(g => front[g.id] ?? g), p = data && lconf && shown && teamDoc ? plan(data, lconf, teamDoc, shown) : NONE;
  // 教練或隊務開啟網站時自動存進資料庫；同樣的內容每次開啟只試一次，避免失敗時一直重送
  const todo = isStaff && has(prof) && (p.create.length || p.update.length) ? JSON.stringify([at, data, lconf, p.create.map(g => g.id), p.update.map(u => [u.g.id, u.x])]) : '';
  useEffect(() => {
    if (!todo || sync.busy || tries.has(todo) || !data || !lconf || !teamDoc) return;
    tries.add(todo); setSync({ busy: true, failed: false }); // 一次只跑一個，兩個同時寫會互相退回
    syncLeague(db, w, data, lconf, teamDoc).then(() => setSync({ busy: false, failed: false }), e => { console.warn('league', e); setSync({ busy: false, failed: true }); });
    // todo 已經代表全部內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo, sync.busy]);

  // 比賽裡存的是遮住的名字；看得到球員資料的人換回全名
  const names = new Map((inTeam ? full ?? [] : []).map(x => [x.id, x.name])), reveal = (g: Game): Game => names.size ? { ...g, roster: g.roster.map(r => r.pid && names.has(r.pid) ? { ...r, name: names.get(r.pid)!, was: r.name } : r) } : g;
  const phase: Phase = v5 === 'denied' ? 'old' : user === undefined || app === undefined || moved === undefined || !teams || !known ? 'loading' : app === null ? 'setup' : moved === null ? 'move' : 'in';
  return {
    phase, uid, isAdmin, teams: teams ?? [], isStaff, inTeam, staff, kids: parent?.kids ?? [], asks: asks ?? [], who: w, team: teamDoc, players: players && [...players].sort(byNo),
    games: shown && (isStaff ? shown : preview(shown, p)).map(reveal), league: { ready: link !== undefined && conf !== undefined, url, conf: lconf, data, feed, gone: p.gone, failed: sync.failed && !!todo },
  };
}
