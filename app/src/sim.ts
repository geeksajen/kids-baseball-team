import { doc, disableNetwork, Timestamp, writeBatch, type Firestore } from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { mask, POS, pubOf, type Entry, type Game, type GameData, type League, type PlayEv, type Player, type Team } from './model';
import { apply, batter, begin, guess, init, key, replay, summary, who, type Play, type Res } from './play';

/* 模擬模式：管理員用現有球員和過去的比賽產生假數據，試用所有功能。
   進入後改用一個不連網路、只存在記憶體的資料庫，連正式專案的設定都不載入，所以不可能改到真的資料。
   原始資料的副本放在 sessionStorage，結束模擬或關閉分頁就消失 */
const KEY = 'kbt-sim';
const read = (): string | null => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const sim = typeof sessionStorage !== 'undefined' && !!read();

type Raw<T> = Omit<T, 'at' | 'upd'> & { at: number };
export interface Snap { tid: string; me: string; team: Team; players: Raw<Player>[]; games: Raw<Game>[]; league: League | null; url: string; evs: Record<string, (Omit<PlayEv, 'ts'> & { ts: number })[]> }
export const enter = (s: Snap) => { sessionStorage.setItem(KEY, JSON.stringify(s)); location.reload(); };
export const quit = () => { sessionStorage.removeItem(KEY); location.reload(); };

/* ---------- 目前用誰的身分看 ---------- */
export const ROLES = { boss: '管理員', coach: '教練', mom: '家長', '': '沒登入' };
export type Role = keyof typeof ROLES;
let role: Role = 'boss'; const subs = new Set<() => void>();
export const setRole = (r: Role) => { role = r; subs.forEach(f => f()); };
export const useRole = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => role);

/* ---------- 產生比賽 ---------- */
type Rnd = () => number;
/** 同樣的種子每次結果相同，重新整理後數據不會變 */
const seeded = (t: string): Rnd => { let a = 2166136261; for (const c of t) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; };
const pick = <T extends string>(rnd: Rnd, o: Partial<Record<T, number>>): T => { const e = Object.entries(o) as [T, number][]; let x = rnd() * e.reduce((a, [, w]) => a + w, 0); for (const [k, w] of e) if ((x -= w) < 0) return k; return e[0][0]; };
const shuffle = <T,>(rnd: Rnd, a: T[]) => a.map(v => [rnd(), v] as const).sort((x, y) => x[0] - y[0]).map(x => x[1]);
type Act = [PlayEv['k'], PlayEv['x']];
const act = (p: Play, roster: Entry[], [k, x]: Act) => apply(p, { id: '', k, uid: '', nick: '', t: 0, ts: null, x: { key: key(p), ...x } }, roster);

/** 試打半局，得分剛好是 r 才採用；最後半局停在兩出局（時間到） */
const half = (p0: Play, roster: Entry[], r: number, last: boolean, rnd: Rnd): Act[] => {
  const { bat, i } = p0, hot = Math.min(r, 6) / 6, skill = (id: string) => .6 + seeded(roster.find(x => x.id === id)?.pid ?? id)() * .9;
  for (let go = 0; go < 400; go++) {
    const p: Play = structuredClone({ ...p0, log: [] }), acts: Act[] = []; let on = 0;
    const same = () => p.bat === bat && p.i === i, runs = () => (bat ? p.us : p.them)[i - 1];
    while (same() && acts.length < 150 && runs() <= r && !(last && p.outs === 2 && runs() === r)) {
      let a: Act;
      if (bat) {
        const s = skill(batter(p)), free = p.b[0] && !p.b[1] ? 1 : p.b[1] && !p.b[2] ? 2 : 0;
        if (free && rnd() < .15) a = ['run', { b: free, how: rnd() < .85 ? 'sb' : 'out' }];
        else { const res = pick<Res>(rnd, { H1: (14 + 14 * hot) * s, H2: (4 + 5 * hot) * s, H3: (1 + hot) * s, HR: (.4 + hot) * s, BB: 12 + 10 * hot, HP: 3, E: 6 + 5 * hot, K: (22 - 8 * hot) / s, GO: 16 - 4 * hot, FO: 13, FC: 3, SH: p.outs < 2 && p.b[0] ? 3 : 0 }); a = ['ab', { rid: batter(p), res, d: guess(p, res) }]; }
      } else {
        const t = pick(rnd, { ball: 36 + 6 * hot, strike: 30 - 5 * hot, foul: 12, play: 22 + 4 * hot, hbp: 1 }), rid = who(p, '投手'); let end = '', n = 0;
        if (t === 'play') end = pick(rnd, { h: 26 + 34 * hot, e: 8 + 8 * hot, out: 62 - 30 * hot, dp: on && p.outs < 2 ? 4 : 0 });
        if (end === 'h' || end === 'e') { for (let j = 0; j < on; j++) if (rnd() < .35 + .25 * hot) n++; on += 1 - n; if (on > 3) { n += on - 3; on = 3; } }
        else if (t === 'hbp' || (t === 'ball' && p.c[0] === 3)) { if (on === 3) n = 1; else on++; }
        else if (end === 'dp') on--;
        a = ['p', { rid, r: t, ...(end && { end }), ...((end || n) && { n: Math.min(n, 4) }) }];
      }
      if (act(p, roster, a)) break; acts.push(a);
    }
    if (runs() === r && (last ? same() && p.outs === 2 : !same())) return acts;
  }
  // 比分太特別，試不出來時：一次得一分，再三個出局
  const out: Act[] = [], p: Play = structuredClone({ ...p0, log: [] }), add = (f: () => Act) => { const a = f(); act(p, roster, a); out.push(a); };
  for (let j = 0; j < r; j++) add(() => bat ? ['ab', { rid: batter(p), res: 'HR', d: guess(p, 'HR') }] : ['p', { rid: who(p, '投手'), r: 'play', end: 'h', n: 1 }]);
  for (let j = 0; j < (last ? 2 : 3); j++) add(() => bat ? ['ab', { rid: batter(p), res: 'K', d: guess(p, 'K') }] : ['p', { rid: who(p, '投手'), r: 'play', end: 'out', n: 0 }]);
  return out;
};
const lineup = (g: { roster: Entry[] }, players: Raw<Player>[], rnd: Rnd): Entry[] => {
  let ro = g.roster.map(r => ({ ...r }));
  if (ro.length < 9) {
    const all = shuffle(rnd, players.filter(p => p.status === 'active')), here = all.slice(0, Math.max(Math.min(all.length, 10), all.length - Math.floor(rnd() * 3)));
    ro = here.map((p, i) => ({ id: `r${i + 1}`, pid: p.id, name: mask(p.name), no: p.no, pos: '', guest: p.type === 'guest' }));
    for (let i = ro.length; i < 9; i++) ro.push({ id: `r${i + 1}`, pid: null, name: `支援${i + 1}`, no: '', pos: '', guest: true });
  }
  for (const pos of POS) if (!ro.some(r => r.pos === pos)) { const free = shuffle(rnd, ro.filter(r => !r.pos)), a = free.find(r => players.find(p => p.id === r.pid)?.pos.includes(pos)) ?? free[0]; if (a) a.pos = pos; }
  return ro;
};
const split = (total: number, n: number, rnd: Rnd) => { const a = Array<number>(n).fill(0), w = a.map(() => rnd() ** 2 + .05), all = w.reduce((x, y) => x + y, 0); for (let i = 0; i < total; i++) { let x = rnd() * all, k = 0; while (k < n - 1 && (x -= w[k]) >= 0) k++; a[k]++; } return a; };
const start = (g: { date: string; time: string }) => new Date(`${g.date}T${g.time || '09:00'}:00+08:00`).getTime();

/** 模擬一場。有聯盟公布的比分就照那個比分，沒有就隨機 */
export const play = (g: Raw<Game>, players: Raw<Player>[]) => {
  const rnd = seeded(g.id), roster = lineup(g, players, rnd), n = 5, first = g.side.includes('先攻') || (!g.side.includes('後攻') && rnd() < .5);
  const us = split(g.lg?.us ?? Math.floor(rnd() * 10), n, rnd), them = split(g.lg?.them ?? Math.floor(rnd() * 10), n, rnd);
  const t0 = start(g), live = begin(roster, first, true, t0), p = init(live), acts: Act[] = [];
  const add = (a: Act) => { const x: Act = a[0] === 'sub' ? a : [a[0], { key: key(p), ...a[1] }]; if (!act(p, roster, x)) acts.push(x); };
  for (let h = 0; h < n * 2; h++) {
    const c = who(p, '投手'), a = !p.bat && (p.i === 3 || p.i === 5) ? shuffle(rnd, Object.keys(p.pos).filter(r => r !== c && p.pos[r] !== '捕手'))[0] : '';
    if (a && c) add(['sub', { a, c, pos: '投手', from: p.pos[a] }]);
    for (const x of half(p, roster, (p.bat ? us : them)[p.i - 1], h === n * 2 - 1, rnd)) add(x);
  }
  const gap = Math.floor(g.mins * 51e3 / acts.length), evs = acts.map(([k, x], i) => ({ id: `s${String(i).padStart(4, '0')}`, k, uid: i % 3 ? 'sim-mom' : 'sim-coach', nick: mask(i % 3 ? '王媽媽' : '陳教練'), t: t0 + i * gap, ts: t0 + i * gap, x }));
  const end = replay({ live, roster }, evs.map(e => ({ ...e, ts: null }))).p;
  return { game: { ...g, status: 'done' as const, moved: false, roster, pids: roster.flatMap(r => r.pid ?? []), live: { ...live, end: t0 + g.mins * 51e3, sum: summary(end, roster) } }, evs };
};
const local = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
/** 過去沒取消、也還沒記錄過的比賽，最多 30 場 */
export const pastOf = <T extends Pick<Game, 'date' | 'status' | 'live'>>(games: T[], now = new Date()) => games.filter(g => g.date < local(now) && g.status !== 'cancel' && !g.live).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 30);
/** 全部的模擬資料：[路徑, 內容] */
export const build = (s: Snap, now = new Date()): [string, Record<string, unknown>][] => {
  const T = `teams/${s.tid}`, at = Timestamp.fromMillis(now.getTime()), out: [string, Record<string, unknown>][] = [], todo = new Set(pastOf(s.games, now).map(g => g.id)), ps = s.players.filter(p => p.status === 'active');
  const put = (path: string, x: object) => { const { id: _, ...v } = x as Record<string, unknown>; for (const k of ['at', 'ts']) if (typeof v[k] === 'number') v[k] = Timestamp.fromMillis(v[k]); out.push([path, v]); };
  put('public/app', { at }); put('public/moved', { at }); if (s.url) put('public/league', { url: s.url });
  put('admins/sim-boss', { name: s.me }); for (const [id, nick] of [['boss', s.me], ['coach', '陳教練'], ['mom', '王媽媽']]) put(`users/sim-${id}`, { nick });
  put(T, { ...s.team, at }); if (s.league) put(`${T}/conf/league`, s.league);
  put(`${T}/staff/sim-coach`, { name: '陳教練', title: '教練', status: 'active' }); if (ps[0]) put(`${T}/parents/sim-mom`, { nick: '王媽媽', kids: [ps[0].id] });
  if (ps[1]) put(`${T}/asks/sim-dad_${ps[1].id}`, { uid: 'sim-dad', nick: '李爸爸', pid: ps[1].id, at }); put(`${T}/asks/sim-new_coach`, { uid: 'sim-new', nick: '林教練', pid: '', at });
  for (const p of s.players) put(`${T}/players/${p.id}`, { ...p, upd: at }); put(`${T}/pub/roster`, { m: Object.fromEntries(s.players.filter(p => p.status !== 'hidden').map(p => [p.id, pubOf(p)])) });
  for (const g of s.games) {
    const x = todo.has(g.id) ? play(g, s.players) : { game: g, evs: s.evs[g.id] ?? [] };
    put(`${T}/games/${g.id}`, x.game); for (const e of x.evs) put(`${T}/games/${g.id}/ev/${e.id}`, e);
  }
  // 今天多一場排好名單的比賽，可以馬上試「開始比賽」
  const m = Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30, 1410), base = { date: local(now), time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`, meet: '', opp: '模擬對手', venue: '模擬球場', type: '友誼賽', side: '未定', mins: s.team.mins, need: s.team.need, note: '', status: 'set', moved: false, roster: [], pids: [], rev: 'sim', at: now.getTime() } satisfies Raw<GameData>;
  const roster = lineup(base, s.players, seeded('now')); put(`${T}/games/sim-now`, { ...base, roster, pids: roster.flatMap(r => r.pid ?? []) });
  return out;
};
/** 開啟網站時先關掉網路，再放進模擬資料。離線時寫入只留在記憶體，不會有伺服器確認，所以不等結果 */
export const fill = async (db: Firestore) => {
  await disableNetwork(db); const all = build(JSON.parse(read()!) as Snap);
  for (let i = 0; i < all.length; i += 400) { const b = writeBatch(db); for (const [p, x] of all.slice(i, i + 400)) b.set(doc(db, p), x); void b.commit(); }
};
