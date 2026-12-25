import { DH } from './games';
import type { Entry, Game, Live, PlayEv, Sum, Tally } from './model';

/* 比賽記錄引擎，純計算。
   每個動作是一筆不能修改的紀錄，附上記錄當下看到的局面（key）。所有手機依伺服器收到的順序重算，結果一定相同。
   局面對不上的紀錄不採用：兩個人記到同一球、同一打席，或離線補傳時別人已經記過，都不會重複計算。 */
export type Res = 'H1' | 'H2' | 'H3' | 'HR' | 'BB' | 'HP' | 'E' | 'FC' | 'K' | 'GO' | 'FO' | 'SH' | 'Q';
export const RES: Record<Res, [string, 'hit' | 'reach' | 'outk', number]> = {
  H1: ['一壘安打', 'hit', 1], H2: ['二壘安打', 'hit', 2], H3: ['三壘安打', 'hit', 3], HR: ['全壘打', 'hit', 4], BB: ['保送', 'reach', 1], HP: ['觸身球', 'reach', 1], E: ['失誤上壘', 'reach', 1], FC: ['野手選擇', 'reach', 1],
  K: ['三振', 'outk', 0], GO: ['滾地出局', 'outk', 0], FO: ['飛球出局', 'outk', 0], SH: ['犧牲打', 'outk', 0], Q: ['上壘，待確認', 'reach', 1],
};
export const BASE = ['出局', '一壘', '二壘', '三壘', '得分'];
export type Dest = (number | null)[];
const NOAB = ['BB', 'HP', 'SH', 'Q'];

export interface Item { id: string; i: number; k: PlayEv['k']; uid: string; nick: string; rid: string; res?: Res; rbi: number; runs: string[]; how?: string; r?: string; end?: string; o: number; n: number; a?: string; c?: string; pos?: string; from?: string }
export interface Play {
  first: boolean; all: boolean; i: number; bat: boolean; outs: number; b: (string | null)[]; n: number; c: [number, number]; pc: number;
  us: number[]; them: number[]; order: string[]; pos: Record<string, string>; off: string[]; log: Item[];
}
export const sum = (a: number[]) => a.reduce((x, y) => x + (y || 0), 0);
export const init = (l: Live): Play => ({ first: l.first, all: l.all, i: 1, bat: l.first, outs: 0, b: [null, null, null], n: 0, c: [0, 0], pc: 0, us: l.first ? [0] : [], them: l.first ? [] : [0], order: [...l.order], pos: { ...l.pos }, off: [], log: [] });
/** 開賽時的設定。有指定打擊時，投手不列入先發棒次 */
export const begin = (roster: Entry[], first: boolean, all: boolean, t0: number): Live => {
  const dh = roster.some(r => r.pos === DH);
  return { first, all, t0, end: null, order: roster.filter(r => all || (r.pos && !(dh && r.pos === '投手'))).map(r => r.id), pos: Object.fromEntries(roster.filter(r => r.pos).map(r => [r.id, r.pos])) };
};
export const key = (p: Play) => [p.i, p.bat ? 1 : 0, p.outs, p.n, p.b.map(x => x ?? '').join(','), p.c.join('-'), p.pc].join('|');
export const batter = (p: Play, k = 0) => p.order.length ? p.order[(p.n + k) % p.order.length] : '';
export const who = (p: Play, pos: string) => Object.keys(p.pos).find(r => p.pos[r] === pos) ?? '';
export const bench = (p: Play, roster: Entry[]) => roster.filter(r => !p.pos[r.id] && (p.all || !p.order.includes(r.id)) && !p.b.includes(r.id));

const half = (p: Play) => { if (p.bat !== p.first) p.i++; p.bat = !p.bat; p.outs = 0; p.b = [null, null, null]; p.c = [0, 0]; (p.bat ? p.us : p.them)[p.i - 1] ??= 0; };
const out = (p: Play, n: number) => { p.outs += n; if (p.outs >= 3) half(p); };

/** 依結果預測每個人到哪：[打者, 一壘, 二壘, 三壘]，0 是出局、4 是得分、null 是沒人 */
export const guess = (p: Play, res: Res): Dest => {
  const [r1, r2, r3] = p.b, n = RES[res][2], on = (b: number, to: number) => p.b[b - 1] ? Math.min(4, to) : null, last = p.outs >= 2;
  if (['H1', 'H2', 'H3', 'HR', 'E', 'Q'].includes(res)) return [n, on(1, 1 + n), on(2, 2 + n), on(3, 3 + n)];
  if (res === 'BB' || res === 'HP') return [1, on(1, 2), on(2, r1 ? 3 : 2), on(3, r1 && r2 ? 4 : 3)];
  if (res === 'FC') return r1 ? [1, 0, on(2, 3), on(3, r2 ? 4 : 3)] : r3 ? [1, null, on(2, 2), 0] : [1, null, on(2, 0), null];
  if (res === 'SH') return [0, on(1, 2), on(2, 3), on(3, 4)];
  if (res === 'GO' && !last) return [0, on(1, 2), on(2, r1 ? 3 : 2), on(3, r1 && r2 ? 4 : 3)];
  return [0, on(1, 1), on(2, 2), on(3, 3)];
};
/** 把一個人移到新位置：前面的人自動往前讓，後面的人自動退回，不能互相超越。不合理時回傳原因 */
export const place = (d0: Dest, k: number, v: number): Dest | string => {
  if (v && v < k) return `原本就在${BASE[k]}，不能退到${BASE[v]}`;
  const d = [...d0]; d[k] = v;
  if (v) {
    let p = v; for (let i = k + 1; i < 4; i++) { const x = d[i]; if (x) { if (p === 4) d[i] = 4; else if (x <= p) d[i] = p + 1; p = d[i]!; } }
    p = v; for (let i = k - 1; i >= 0; i--) { const x = d[i]; if (x) { if (x >= p && p < 4) { d[i] = p - 1; if (d[i]! < Math.max(1, i)) return '這樣會擠到後面的跑者，請先移動後面的人'; } p = d[i]!; } }
  }
  return d;
};

const int = (v: unknown, a: number, b: number): v is number => Number.isInteger(v) && (v as number) >= a && (v as number) <= b;
/** 套用一筆紀錄。回傳空字串代表成功，否則是不採用的原因，這時 p 不會被改動 */
export const apply = (p: Play, e: PlayEv, roster: Entry[]): string => {
  const x = e.x as Record<string, never>, has = (id: unknown) => roster.some(r => r.id === id), same = (x.key as unknown) === key(p);
  const it = (o: Partial<Item>) => { p.log.push({ id: e.id, i: p.i, k: e.k, uid: e.uid, nick: e.nick, rid: '', rbi: 0, runs: [], o: 0, n: 0, ...o }); };
  const LATE = '已經有人先記了', BAD = '內容不完整';
  switch (e.k) {
    case 'ab': {
      const rid = x.rid as string, d = x.d as Dest, res = x.res as Res;
      if (!same || !p.bat || batter(p) !== rid) return LATE;
      if (!Object.hasOwn(RES, res) || !Array.isArray(d) || d.length !== 4) return BAD;
      const men = [rid, ...p.b], nb: (string | null)[] = [null, null, null], runs: string[] = []; let o = 0;
      for (let k = 3; k >= 0; k--) { const t = d[k], m = men[k]; if ((t ?? null) === null) { if (m) return BAD; continue; } if (!m || !int(t, 0, 4)) return BAD; if (t === 0) o++; else if (t === 4) runs.push(m); else if (nb[t - 1]) return BAD; else nb[t - 1] = m; }
      if (p.outs + o > 3) return BAD;
      it({ rid, res, rbi: res === 'E' || res === 'Q' ? 0 : runs.length, runs, o }); p.us[p.i - 1] += runs.length; p.b = nb; p.n++; out(p, o); return '';
    }
    case 'run': {
      const b = x.b as number, how = x.how as string, rid = int(b, 1, 3) ? p.b[b - 1] : null;
      if (!same || !p.bat || !rid) return LATE;
      if (!['sb', 'adv', 'home', 'out'].includes(how)) return BAD;
      const to = how === 'home' ? 4 : b + 1; if (how !== 'out' && to < 4 && p.b[to - 1]) return '前面的壘包有人，請先移動前面的跑者';
      it({ rid, how, runs: how !== 'out' && to > 3 ? [rid] : [], o: how === 'out' ? 1 : 0 }); p.b[b - 1] = null;
      if (how === 'out') out(p, 1); else if (to > 3) p.us[p.i - 1]++; else p.b[to - 1] = rid; return '';
    }
    case 'p': {
      if (!same || p.bat) return LATE;
      const r = x.r as string, n = (x.n as number) ?? 0; let end = (x.end as string) ?? '', o = 0;
      if (!['ball', 'strike', 'foul', 'play', 'hbp'].includes(r) || !int(n, 0, 4) || (r === 'play') !== ['h', 'out', 'dp', 'e'].includes(end)) return BAD;
      const rid = has(x.rid) ? x.rid as string : who(p, '投手');
      if (r === 'ball' && ++p.c[0] === 4) end = 'bb';
      if (r === 'strike' && ++p.c[1] === 3) { end = 'k'; o = 1; }
      if (r === 'foul' && p.c[1] < 2) p.c[1]++;
      if (r === 'hbp') end = 'hbp'; if (end === 'out') o = 1; if (end === 'dp') o = 2; o = Math.min(o, 3 - p.outs);
      it({ rid, r, end, o, n }); p.pc++; p.them[p.i - 1] += n; if (end) p.c = [0, 0]; if (o) out(p, o); return '';
    }
    case 'ra': if (!same || p.bat) return LATE; it({ rid: who(p, '投手'), n: 1 }); p.pc++; p.them[p.i - 1]++; return '';
    case 'po': if (!same || p.bat) return LATE; it({ rid: who(p, '投手'), o: 1 }); p.pc++; out(p, 1); return '';
    case 'half': if (!same) return LATE; it({}); half(p); return '';
    case 'sub': {
      const a = x.a as string, c = (x.c as string) || '', pos = (x.pos as string) || '', from = (x.from as string) || '', b = x.b as number;
      if (!has(a) || (c && !has(c)) || a === c) return BAD;
      if ((p.pos[a] ?? '') !== from) return LATE;
      if (int(b, 1, 3)) { if (p.b[b - 1] !== c || p.b.includes(a)) return LATE; if (p.all) { p.b[b - 1] = a; it({ a, c, pos: '代跑' }); return ''; } }
      if (pos ? who(p, pos) !== c : !p.order.includes(c)) return LATE;
      it({ a, c, pos, from });
      if (from) { p.pos[a] = pos; if (c) p.pos[c] = from; return ''; }
      if (pos) p.pos[a] = pos;
      if (c) { delete p.pos[c]; if (!p.off.includes(c)) p.off.push(c); if (!p.order.includes(a) && p.order.includes(c)) p.order[p.order.indexOf(c)] = a; p.b = p.b.map(m => m === c ? a : m); }
      else if (!p.order.includes(a) && !(pos === '投手' && who(p, DH))) p.order.push(a);
      p.off = p.off.filter(r => r !== a); return '';
    }
    case 'join': if (!has(x.a)) return BAD; if (p.order.includes(x.a as string)) return LATE; p.order.push(x.a as string); it({ a: x.a as string }); return '';
    case 'count': {
      if (!has(x.rid) || !int(x.to, 0, 300)) return BAD;
      it({ rid: x.rid as string, n: (x.to as number) - (tally(p, x.rid as string).pn ?? 0) }); return '';
    }
    case 'score': {
      const ok = (v: unknown, now: number[]) => Array.isArray(v) && v.length <= now.length && v.every(n => int(n, 0, 50));
      if (!ok(x.us, p.us) || !ok(x.them, p.them)) return BAD;
      (x.us as number[]).forEach((n, i) => { p.us[i] = n; }); (x.them as number[]).forEach((n, i) => { p.them[i] = n; }); it({}); return '';
    }
    case 'fix': {
      const t = p.log.find(l => l.id === x.t && l.k === 'ab'); if (!t || !Object.hasOwn(RES, x.res as string) || !int(x.rbi, 0, 4)) return BAD;
      p.log[p.log.indexOf(t)] = { ...t, res: x.res, rbi: x.rbi }; it({ rid: t.rid, res: x.res }); return '';
    }
    default: return BAD;
  }
};

export interface Replay { p: Play; ok: PlayEv[]; skip: { e: PlayEv; why: string }[]; asks: PlayEv[] }
const stamp = (e: PlayEv) => e.ts ? [0, e.ts.seconds, e.ts.nanoseconds, e.t] : [1, e.t, 0, 0];
const order = (a: PlayEv, b: PlayEv) => { const x = stamp(a), y = stamp(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] - y[i]; return a.id < b.id ? -1 : 1; };
const alike = (e: PlayEv) => { const { key: k, ...rest } = e.x; return JSON.stringify([e.k, k, Object.entries(rest).sort(([a], [b]) => a < b ? -1 : 1)]); };
export const replay = (g: Pick<Game, 'live' | 'roster'>, evs: PlayEv[]): Replay => {
  let p = init(g.live!); const ok: PlayEv[] = [], skip: Replay['skip'] = [], asks: PlayEv[] = [], closed = new Set<string>(), seen = new Set<string>();
  for (const e of [...evs].sort(order)) {
    if (e.k === 'undo') {
      // 記錯又復原之後才改先後攻，那筆會對不上現在的局面。已經復原的就不用再提
      const gone = skip.findIndex(s => s.e.id === e.x.t); if (gone >= 0) { skip.splice(gone, 1); continue; }
      if (!ok.length || ok.at(-1)!.id !== e.x.t) { skip.push({ e, why: '後面已經有新的記錄' }); continue; }
      seen.delete(alike(ok.pop()!)); p = init(g.live!); for (const o of ok) apply(p, o, g.roster); continue;
    }
    if (e.k === 'ask') { asks.push(e); continue; }
    if (e.k === 'no') { closed.add(String(e.x.t)); continue; }
    const why = apply(p, e, g.roster);
    // 兩個人記的一模一樣，算同一筆，不用提醒
    if (why) { if (!seen.has(alike(e))) skip.push({ e, why }); } else { ok.push(e); seen.add(alike(e)); if (e.k === 'fix') closed.add(String(e.x.ask ?? '')); }
  }
  return { p, ok, skip, asks: asks.filter(a => !closed.has(a.id) && p.log.some(l => l.id === a.x.t && l.k === 'ab')) };
};

/** 還沒有任何比賽記錄（換守備不算），這時才能改先攻後攻 */
export const fresh = (r: Replay) => r.ok.every(e => e.k === 'sub');

/* ---------- 統計 ---------- */
export const tally = (p: Play, rid: string): Tally => {
  const t: Record<string, number> = {}, add = (k: string, n = 1) => { if (n) t[k] = (t[k] ?? 0) + n; };
  for (const e of p.log) {
    if (e.runs.includes(rid)) add('r');
    if (e.rid !== rid) continue;
    if (e.k === 'ab') { const r = e.res!, n = ['H1', 'H2', 'H3', 'HR'].indexOf(r) + 1; add('pa'); if (!NOAB.includes(r)) add('ab'); if (r !== 'SH' && r !== 'Q') add('obd'); if (n) { add('h'); add('tb', n); if (n > 1) add(['', '', 'h2', 'h3', 'hr'][n]); } if (r === 'BB') add('bb'); if (r === 'HP') add('hp'); if (r === 'K') add('k'); if (r === 'Q') add('q'); add('rbi', e.rbi); }
    if (e.k === 'run') { if (e.how === 'sb') add('sb'); if (e.how === 'out') add('cs'); }
    if (e.k === 'p') { add('pn'); if (['strike', 'foul', 'play'].includes(e.r!)) add('ps'); add('po', e.o); add('pr', e.n); if (e.end === 'k') add('pk'); if (e.end === 'bb' || e.end === 'hbp') add('pbb'); if (e.end === 'h') add('ph'); }
    if (e.k === 'po') add('po', e.o); if (e.k === 'ra') add('pr', e.n); if (e.k === 'count') add('pn', e.n);
  }
  return t as Tally;
};
/** 比賽結束時存進比賽主檔的總結，之後看數據不用再讀每一筆 */
export const summary = (p: Play, roster: Entry[]): Sum => {
  const by: Sum['by'] = {}, pas: Sum['pas'] = {};
  for (const r of roster) { const t = tally(p, r.id); if (p.pos[r.id] || p.off.includes(r.id) || p.order.includes(r.id) || Object.keys(t).length) by[r.id] = t; const a = p.log.filter(e => e.k === 'ab' && e.rid === r.id).map(e => e.res!); if (a.length) pas[r.id] = a; }
  return { us: [...p.us], them: [...p.them], by, pas, n: p.log.length };
};
export const ip = (o = 0) => Math.floor(o / 3) + (o % 3 ? `.${o % 3}` : '');
export const halfName = (p: Play) => `${p.i} 局${p.bat === p.first ? '上' : '下'}，我們${p.bat ? '進攻' : '防守'}`;
export const text = (e: Item, name: (id?: string) => string): string => {
  switch (e.k) {
    case 'ab': return `${name(e.rid)} ${RES[e.res!][0]}${e.rbi ? `，${e.rbi} 分打點` : ''}`;
    case 'p': return `${name(e.rid) || '投手'} ${e.end ? { bb: '投出保送', k: '投出三振', hbp: '投出觸身球', h: '被安打', out: '讓打者出局', dp: '雙殺', e: '守備失誤，打者上壘' }[e.end] : { ball: '壞球', strike: '好球', foul: '界外球' }[e.r!] ?? ''}${e.n ? `，失 ${e.n} 分` : ''}`;
    case 'run': return `${name(e.rid)} ${{ sb: e.runs.length ? '盜回本壘' : '盜壘成功', adv: '前進一個壘包', home: '得分', out: '跑壘出局' }[e.how!]}`;
    case 'po': return '對方跑者出局'; case 'ra': return '對方得 1 分'; case 'half': return '提前換局'; case 'score': return '修正比分';
    case 'count': return `修正 ${name(e.rid)} 的用球數`; case 'join': return `${name(e.a)} 加入棒次`; case 'fix': return `更正 ${name(e.rid)} 的打席為${RES[e.res!][0]}`;
    case 'sub': return e.from ? `${name(e.a)} 改守${e.pos}${e.c ? `，${name(e.c)} 改守${e.from}` : ''}` : `${name(e.a)} 上場${e.c ? `，換下 ${name(e.c)}` : ''}（${e.pos || '代打'}）`;
    default: return '';
  }
};
/** 還沒存檔的紀錄（被略過的那些）的說明 */
export const evText = (e: PlayEv, name: (id?: string) => string) => text({ id: e.id, i: 0, k: e.k, uid: e.uid, nick: e.nick, rbi: 0, runs: [], o: 0, n: 0, rid: '', ...(e.x as Partial<Item>) }, name) || '復原';
