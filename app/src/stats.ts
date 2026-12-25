import type { Entry, Game, Tally } from './model';
import { sum, type Res } from './play';

/* 個人頁和數據頁的統計，純計算。
   只用比賽結束時存進比賽主檔的總結（game.live.sum），看數據不用再讀每一筆記錄。 */
export type Span = number | 'all';
export type Pick = (r: Entry) => boolean;
/** g 出賽場數、pg 投球場數、on 上壘次數，其他欄位見 play.ts 的 tally */
export type Total = Required<Tally> & Record<'g' | 'pg' | 'on', number>;

export const SHORT: Record<Res, string> = { H1: '一安', H2: '二安', H3: '三安', HR: '全壘打', BB: '保送', HP: '觸身', E: '失誤', FC: '野選', K: '三振', GO: '滾地', FO: '飛球', SH: '犧牲', Q: '待確認' };
export const ONB = ['H1', 'H2', 'H3', 'HR', 'BB', 'HP'];

export const avg = (n: number, d: number) => d ? (n / d).toFixed(3).replace(/^0/, '') : '–';
export const per = (n: number, d: number) => d ? (n / d).toFixed(1) : '–';
export const pct = (n: number, d: number) => d ? `${Math.round(n / d * 100)}%` : '–';

/** 學年：9 月 1 日到隔年 8 月 31 日，用開始的那一年代表 */
export const termOf = (date: string) => { const [y, m] = date.split('-').map(Number); return m >= 9 ? y : y - 1; };
export const spanName = (x: Span) => x === 'all' ? '生涯' : `${x - 1911} 學年度`;
/** 只計入已結束而且有記錄的比賽，由舊到新。取消、記錄中的都不算 */
export const finished = (games: Game[]) => { const k = (g: Game) => `${g.date} ${g.time} ${g.id}`; return games.filter(g => g.status === 'done' && g.live?.sum).sort((a, b) => k(a) < k(b) ? -1 : 1); };
export const spans = (games: Game[], today: string): Span[] => [...[...new Set([termOf(today), ...finished(games).map(g => termOf(g.date))])].sort((a, b) => b - a), 'all'];
export const inSpan = (games: Game[], x: Span) => finished(games).filter(g => x === 'all' || termOf(g.date) === x);

const ZERO: Total = { g: 0, pg: 0, on: 0, pa: 0, ab: 0, obd: 0, h: 0, tb: 0, h2: 0, h3: 0, hr: 0, bb: 0, hp: 0, k: 0, q: 0, rbi: 0, r: 0, sb: 0, cs: 0, pn: 0, ps: 0, po: 0, pr: 0, pk: 0, pbb: 0, ph: 0 };
export const isP = (pid: string): Pick => r => r.pid === pid;
export const played = (g: Game, pick: Pick) => g.roster.some(r => pick(r) && Object.hasOwn(g.live!.sum!.by, r.id));
/** pick 決定名單上的哪些人列入：一位球員、支援球員或全隊 */
export const total = (games: Game[], pick: Pick): Total => {
  const t = { ...ZERO };
  for (const g of games) {
    if (!played(g, pick)) continue;
    let pitched = false; t.g++;
    for (const r of g.roster) {
      const x = pick(r) ? g.live!.sum!.by[r.id] : undefined; if (!x) continue;
      for (const [k, n] of Object.entries(x)) t[k as keyof Tally] += n;
      if (x.pn || x.po || x.pr) pitched = true;
    }
    if (pitched) t.pg++;
  }
  t.on = t.h + t.bb + t.hp; return t;
};
export const results = (g: Game, pick: Pick) => g.roster.filter(pick).flatMap(r => g.live!.sum!.pas[r.id] ?? []) as Res[];

export const scores = (games: Game[]) => games.map(g => ({ g, us: sum(g.live!.sum!.us), them: sum(g.live!.sum!.them) }));
export const record = (s: { us: number; them: number }[]) => { const win = s.filter(x => x.us > x.them).length, lose = s.filter(x => x.us < x.them).length; return { win, lose, tie: s.length - win - lose }; };

/* 里程碑：從第一場開始，找出每一項在哪一場達成 */
const FIRST: [string, (t: Total) => number][] = [['第一次出賽', t => t.g], ['第一支安打', t => t.h], ['第一支長打', t => t.h2 + t.h3 + t.hr], ['第一支全壘打', t => t.hr], ['第一分打點', t => t.rbi], ['第一次得分', t => t.r], ['第一次盜壘', t => t.sb], ['投手第一次三振', t => t.pk]];
const COUNT: [string, string, number[], (t: Total) => number][] = [['出賽', '場', [5, 10, 20, 30, 50], t => t.g], ['安打', '支', [5, 10, 25, 50, 100], t => t.h], ['上壘', '次', [10, 25, 50, 100], t => t.on], ['投手三振', '次', [5, 10, 25, 50], t => t.pk]];
export interface Miles { out: { t: string; g: Game }[]; goal: { left: number; at: number; what: string; unit: string } | null }
export const miles = (games: Game[], pid: string): Miles => {
  const out: Miles['out'] = [], seen = FIRST.map(() => 0), n = COUNT.map(() => 0);
  for (const g of finished(games)) {
    const t = total([g], isP(pid)); if (!t.g) continue;
    FIRST.forEach(([name, f], i) => { if (!seen[i] && f(t)) { seen[i] = 1; out.push({ t: name, g }); } });
    COUNT.forEach(([what, unit, steps, f], i) => { const was = n[i]; n[i] += f(t); for (const s of steps) if (was < s && s <= n[i]) out.push({ t: `累計${what} ${s} ${unit}`, g }); });
  }
  const goals = COUNT.flatMap(([what, unit, steps], i) => { const at = n[i] ? steps.find(s => s > n[i]) : 0; return at ? [{ left: at - n[i], at, what, unit }] : []; }).sort((a, b) => a.left / a.at - b.left / b.at);
  return { out: out.reverse(), goal: goals[0] ?? null };
};

/** 某一項最好的人，並列時全部列出；都是 0 時沒有 */
export const best = <T extends { t: Total }>(rows: T[], f: (t: Total) => number, ok: (t: Total) => boolean = () => true) => {
  const a = rows.filter(x => ok(x.t)), m = Math.max(0, ...a.map(x => f(x.t))); return m ? a.filter(x => f(x.t) === m) : [];
};
/** 內容相同就是同一份總結，不管欄位順序（資料庫讀回來的順序會變） */
export const same = (a: unknown, b: unknown): boolean => {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b;
  const x = Object.entries(a), y = b as Record<string, unknown>; return Array.isArray(a) === Array.isArray(b) && x.length === Object.keys(b).length && x.every(([k, v]) => Object.hasOwn(y, k) && same(v, y[k]));
};
