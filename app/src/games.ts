import { POS, type Entry, type Game, type Player } from './model';

/* 比賽相關的純邏輯，不碰畫面和資料庫，可以單獨測試 */
const pad = (n: number) => String(n).padStart(2, '0');
export const DH = '指定打擊';
export const SPOTS = [...POS, DH];
export const TYPES = ['友誼賽', '聯賽', '盃賽', '隊內練習賽'];
export const SIDES = ['未定', '主場（後攻）', '客場（先攻）'];
export const STATUS = { draft: '籌備中', set: '名單確定', live: '比賽中', done: '已結束', cancel: '已取消' };

export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const day = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmt = (s: string) => { const d = day(s); return `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`; };
export const toM = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toT = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
export const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h < 12 ? '上午' : h === 12 ? '中午' : h < 18 ? '下午' : '晚上'} ${h % 12 || 12}:${pad(m)}`; };
export const weekend = (n = new Date()) => {
  const mon = n.getDate() - (n.getDay() + 6) % 7, at = (d: number) => iso(new Date(n.getFullYear(), n.getMonth(), mon + d));
  return ([['這週六', at(5)], ['這週日', at(6)], ['下週六', at(12)], ['下週日', at(13)]] as [string, string][]).filter(x => x[1] >= iso(n));
};

/* 公告裡的時間；沒寫上午下午時，1 到 6 點當成下午 */
const TIME = '(上午|早上|凌晨|中午|下午|晚上)?\\s*(\\d{1,2})(?:[:：](\\d{2})|[點点]\\s*(半|\\d{1,2}(?=分))?分?)';
const readTime = (m: RegExpMatchArray | null) => {
  if (!m) return '';
  let h = +m[2]; const mi = m[4] === '半' ? 30 : +(m[3] || m[4] || 0), w = m[1] || '';
  if (h > 23 || mi > 59) return '';
  if (/下午|晚上/.test(w) ? h < 12 : w === '中午' ? h < 11 : !w && h >= 1 && h <= 6) h += 12;
  if (/上午|早上|凌晨/.test(w) && h === 12) h = 0;
  return `${pad(h)}:${pad(mi)}`;
};
export const readNotice = (s: string, now = new Date()) => {
  const out: { date?: string; time?: string; meet?: string; opp?: string; venue?: string } = {};
  const d = s.match(/(\d{1,2})\s*[/月]\s*(\d{1,2})/), gather = s.match(new RegExp(`${TIME}\\s*集合`)) || s.match(new RegExp(`集合(?:時間)?[:：]?\\s*${TIME}`));
  const time = readTime((gather ? s.replace(gather[0], ' ') : s).match(new RegExp(TIME))), meet = readTime(gather);
  const o = s.match(/vs\.?\s*(.+?)(?=\s|在|@|，|,|$)/i), p = s.match(/(?:在|@)\s*(.+?)(?=\s|，|,|。|$)/);
  if (d) {
    const m = +d[1] - 1, dd = +d[2]; let x = new Date(now.getFullYear(), m, dd);
    if (iso(x) < iso(now)) x = new Date(now.getFullYear() + 1, m, dd);
    if (x.getMonth() === m) out.date = iso(x);
  }
  if (time) out.time = time;
  if (time && meet && toM(meet) <= toM(time)) out.meet = meet;
  if (o) out.opp = o[1].slice(0, 20);
  if (p) out.venue = p[1].slice(0, 30);
  return out;
};

/* 解析 LINE 接龍，每一列對應到零到多位球員 */
export interface Line { raw: string; key: string; ids: string[]; st: 'ok' | 'ask' | 'skip'; why: string }
export const readChain = (txt: string, players: Player[], alias: Record<string, string[]>): Line[] => {
  const A = players.filter(p => p.status === 'active'), byId = new Set(A.map(p => p.id));
  return txt.split('\n').map(x => x.trim()).filter(Boolean).flatMap(raw => {
    const s = raw.replace(/^\s*(?:[(（]?\d{1,2}\s*[.．、)）:：]\s*|\d{1,2}\s+(?=\D)|[①-⑳]\s*)/, '');
    if (!s) return [];
    const no = /不能|無法|請假|不克|沒辦法|缺席|不到|不行|取消/.test(s), head = /\bvs\b|\d{1,2}[/月]\d{1,2}|\d{1,2}[:：]\d{2}|接龍/i.test(s);
    const plus = +(s.match(/[+＋]\s*(\d)/)?.[1] ?? 1) || 1;
    const key = s.replace(/[+＋]\s*\d+/g, '').replace(/可以|會到|參加|出席|報名|ok/gi, '').replace(/[^\p{L}\p{N}#]/gu, '').trim().slice(0, 30);
    let ids = Object.hasOwn(alias, key) ? alias[key].filter(i => byId.has(i)) : [];
    if (!ids.length) { let rest = s; for (const p of [...A].sort((a, b) => b.name.length - a.name.length)) if (rest.includes(p.name)) { ids.push(p.id); rest = rest.replaceAll(p.name, ' '); } }
    if (!ids.length) { const m = s.match(/#\s*(\d{1,3})|(\d{1,3})\s*號/); if (m) ids = A.filter(p => p.no === (m[1] || m[2])).map(p => p.id); }
    const st = no || (head && !ids.length) ? 'skip' : ids.length >= plus ? 'ok' : 'ask';
    return [{ raw, key, ids: st === 'skip' ? [] : ids, st, why: no ? '寫明不能到' : head ? '看起來是公告' : '' } satisfies Line];
  });
};

const uid = () => crypto.randomUUID().slice(0, 8);
export const entry = (p: Player): Entry => ({ id: uid(), pid: p.id, name: p.name, no: p.no, pos: '', guest: p.type === 'guest' });
export const guest = (name: string, no = ''): Entry => ({ id: uid(), pid: null, name, no, pos: '', guest: true });
/** 只加入還不在名單上的人 */
export const addTo = (roster: Entry[], add: Entry[]) => {
  const out = [...roster];
  for (const e of add) if (!out.some(r => e.pid ? r.pid === e.pid : !r.pid && r.name === e.name)) out.push(e);
  return out;
};
export const move = (roster: Entry[], id: string, to: number) => {
  const out = [...roster], i = out.findIndex(r => r.id === id);
  if (i >= 0) out.splice(to, 0, ...out.splice(i, 1));
  return out;
};
/** 把球員排到某個位置：同一人是取消，位置上有人就互換。next 是接下來要排的空位，null 代表排完了 */
export const assign = (roster: Entry[], id: string, spot: string) => {
  const ro = roster.map(r => ({ ...r })), a = ro.find(r => r.id === id)!, old = ro.find(r => r.pos === spot), from = a.pos;
  if (a === old) { a.pos = ''; return { roster: ro, next: spot, say: '' }; }
  if (old) old.pos = from;
  a.pos = spot;
  const k = POS.indexOf(spot), free = ro.some(r => !r.pos), full = POS.every(p => ro.some(r => r.pos === p));
  const empty = !old && k >= 0 ? [...POS.slice(k + 1), ...POS.slice(0, k)].find(p => !ro.some(r => r.pos === p)) : undefined;
  const next = empty && free ? empty : !old && (full || !free) ? null : spot;
  return { roster: ro, next, say: old ? (from ? `${a.name}和${old.name}已互換位置` : `${spot}換成${a.name}，${old.name}改為未排`) : next === null ? (full ? '9 個守備位置都排好了' : '名單上的人都排好了') : '' };
};
export const at = (g: Pick<Game, 'roster'>, pos: string) => g.roster.find(r => r.pos === pos);
export const short = (g: Pick<Game, 'need' | 'roster'>) => { const d = g.need - g.roster.length; return d > 0 ? `還差 ${d} 人` : '人數足夠'; };
export const split = (games: Game[], today = iso(new Date())) => {
  const k = (g: Game) => g.date + g.time, up = games.filter(g => g.status === 'live' || (g.date >= today && (g.status === 'draft' || g.status === 'set'))).sort((a, b) => +(b.status === 'live') - +(a.status === 'live') || (k(a) < k(b) ? -1 : 1));
  return { up, old: games.filter(g => !up.includes(g)).sort((a, b) => k(a) < k(b) ? 1 : -1) };
};
export const shareText = (g: Game, base: string) => `⚾ ${fmt(g.date)}${g.time} vs ${g.opp}\n📍 ${g.venue}${g.meet ? `\n🕘 ${g.meet} 集合` : ''}\n查看名單、幫忙記錄：${base}#game-${g.id}`;
