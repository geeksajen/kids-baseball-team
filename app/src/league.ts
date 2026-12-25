import { iso, toM, toT } from './games';
import type { Game, GameData, League, Lg, Schedule, Team } from './model';

/* 聯盟賽程與球隊比賽的比對，純邏輯。原則：
   只有聯盟那邊的內容真的改了才更新，所以隊務自己改過的東西不會一直被蓋回去。 */
export const HOST = 'https://www.xn--zqsx34b.net/';
export const LEAGUE_URL = `${HOST}%E8%B3%BD%E7%A8%8B/u12%E8%B3%BD%E7%A8%8B%E8%A1%A8`;
/** 整理貼上的網址（中文網址會轉成標準寫法）；不是聯盟網站時回傳空字串 */
export const cleanUrl = (s: string) => { try { const u = new URL(/^https?:/i.test(s.trim()) ? s.trim() : `https://${s.trim()}`), x = `https://${u.host}${u.pathname}`; return x.startsWith(HOST) && x.length <= 300 ? x : ''; } catch { return ''; } };
export const teams = (d: Schedule) => [...new Set(d.games.flatMap(g => [g.a, g.b]))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));

/** 下載來的檔案先檢查形狀，格式不對就當作沒有 */
export const readSchedule = (x: unknown): Schedule | null => {
  const d = x as Schedule, t = (v: unknown, max: number) => typeof v === 'string' && v.length <= max, n = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100);
  if (!d || !t(d.url, 300) || !t(d.title, 80) || !t(d.season, 30) || !t(d.checked, 40) || !t(d.error, 100) || !Array.isArray(d.games)) return null;
  const games = d.games.filter(g => g && /^[A-Za-z0-9]{1,20}$/.test(g.no) && /^20\d\d-[01]\d-[0-3]\d$/.test(g.date) && /^[0-2]\d:[0-5]\d$/.test(g.time)
    && t(g.a, 20) && t(g.b, 20) && !!g.a && !!g.b && t(g.venue, 30) && !!g.venue && t(g.note, 60) && n(g.sa) && n(g.sb));
  return { url: d.url, title: d.title, season: d.season, checked: d.checked, error: d.error, games };
};

const norm = (s: string) => s.replace(/\s/g, '').toLowerCase();
const PLAN = ['date', 'time', 'venue', 'opp'] as const;
export interface Plan { create: Game[]; update: { g: Game; x: Partial<GameData>; what: string }[]; gone: string[] }
export const plan = (d: Schedule, c: League, team: Team, games: Game[], today = iso(new Date())): Plan => {
  const out: Plan = { create: [], update: [], gone: [] };
  const mine = d.games.filter(g => g.a === c.team || g.b === c.team), taken = new Set<string>();
  // 看不到自己的隊伍，多半是隊名改了，這時什麼都不動
  if (!d.season || !mine.length) return out;
  const linked = (no: string) => games.find(g => g.lg?.season === d.season && g.lg.no === no);
  for (const m of mine) {
    const home = m.a === c.team, lg: Lg = { season: d.season, no: m.no, date: m.date, time: m.time, venue: m.venue, opp: home ? m.b : m.a, us: home ? m.sa : m.sb, them: home ? m.sb : m.sa };
    // 先前手動建立的同一場比賽直接接上，不會重複
    const free = games.filter(g => !g.lg && g.date === m.date && !taken.has(g.id));
    const g = linked(m.no) ?? free.find(g => norm(g.opp) === norm(lg.opp) && g.time === m.time) ?? free.find(g => g.time === m.time) ?? free.find(g => norm(g.opp) === norm(lg.opp));
    const scored = lg.us !== null;
    if (!g) {
      const over = scored || m.date < today;
      out.create.push({ id: `lg-${d.season}-${m.no}`, date: m.date, time: m.time, meet: !over && c.lead && toM(m.time) >= c.lead ? toT(toM(m.time) - c.lead) : '', opp: lg.opp, venue: m.venue, type: '聯賽', side: '未定', mins: team.mins, need: team.need, note: m.note,
        status: over ? 'done' : 'draft', moved: false, roster: [], pids: [], lg, at: null as never, rev: '' });
      continue;
    }
    taken.add(g.id);
    if (g.lg && JSON.stringify(sorted(g.lg)) === JSON.stringify(sorted(lg))) continue;
    const x: Partial<GameData> = { lg }, open = g.status === 'draft' || g.status === 'set';
    for (const k of PLAN) if ((!g.lg || g.lg[k] !== lg[k]) && g[k] !== lg[k]) x[k] = lg[k];
    const diff = PLAN.some(k => k in x);
    if (x.time && g.meet) { const lead = toM(g.time) - toM(g.meet); x.meet = lead > 0 && toM(x.time) >= lead ? toT(toM(x.time) - lead) : ''; }
    if (open && scored) Object.assign(x, { status: 'done', moved: false }); else if (open && diff) Object.assign(x, { status: 'draft', moved: true });
    out.update.push({ g, x, what: diff ? '聯盟賽程變更' : scored ? '聯盟公布比分' : '連結聯盟賽程' });
  }
  out.gone = games.filter(g => g.lg?.season === d.season && (g.status === 'draft' || g.status === 'set') && !mine.some(m => m.no === g.lg!.no)).map(g => g.id);
  return out;
};
const sorted = (o: Lg) => Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1);
/** 建立比賽時可以直接選的對手和場地：先列聯盟的，再列以前自己填過的。場地依使用次數排列 */
export type Choices = { league: string[]; past: string[] };
export const choices = (d: Schedule | null, own: string, games: Game[]): { opp: Choices; venue: Choices } => {
  const times = new Map<string, number>(); for (const g of d?.games ?? []) times.set(g.venue, (times.get(g.venue) ?? 0) + 1);
  const rest = (league: string[], used: string[]) => [...new Set(used)].filter(x => x && !league.some(y => norm(y) === norm(x))).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  const opp = d ? teams(d).filter(t => t !== own) : [], venue = [...times].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return { opp: { league: opp, past: rest(own ? [...opp, own] : opp, games.map(g => g.opp)) }, venue: { league: venue, past: rest(venue, games.map(g => g.venue)) } };
};
/** 公告常用簡稱，例如「光芒」就是「新北光芒」。只有一個符合時才對應 */
export const match = (c: Choices, s: string) => { const all = [...c.league, ...c.past], x = norm(s), hit = all.filter(y => norm(y) === x), near = x.length > 1 ? all.filter(y => norm(y).includes(x) || x.includes(norm(y))) : []; return hit[0] ?? (near.length === 1 ? near[0] : s); };
/** 還沒寫進資料庫前，家長也能先看到最新賽程 */
export const preview = (games: Game[], p: Plan): Game[] => [...games.map(g => { const u = p.update.find(u => u.g.id === g.id); return u ? { ...g, ...u.x } : g; }), ...p.create];
export const result = (g: Game) => g.lg && g.lg.us !== null && g.lg.them !== null ? `${g.lg.us}：${g.lg.them} ${g.lg.us > g.lg.them ? '勝' : g.lg.us < g.lg.them ? '敗' : '和'}` : '';
