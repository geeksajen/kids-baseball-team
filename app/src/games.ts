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

/* 解析貼上的名單，每一筆對應到零到多位球員。家長接龍（一行一位，可能寫「小宇媽 +1」）和教練整理的名單（一行好幾位）都可以 */
export interface Line {
  raw: string; key: string; name: string; no: string; ids: string[]; why: string;
  /** new：沒有登錄過的名字；same：有同名的人，一定要由隊務決定 */
  st: 'ok' | 'ask' | 'skip' | 'new' | 'same';
  /** st 是 same 時，可能是同一個人的球員 */
  mates: string[];
}
const plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');
/** 去掉名字後面用來區分同名的括號，例如「陳小安（大）」是「陳小安」 */
export const bare = (s: string) => plain(s.replace(/[（(][^（()）]*[)）]\s*$/, '')) || plain(s);
const MARK = String.raw`(?:[(（]\s*\d{1,2}\s*[)）]|\d{1,2}\s*[.．、)）:：]|[①-⑳])`;
const KIN = /[爸媽爺奶公嬤婆叔伯姨姑舅哥姊姐弟妹家]$/, WORDS = /名單|球員|先發|替補|教練|領隊|集合|時間|地點|大家|各位|謝謝|感謝|收到|可以|以上|更新|報名|接龍|出賽|比賽|參加|出席|人$|隊$/;
const isName = (s: string) => /^\p{Script=Han}{2,4}$/u.test(s) && !KIN.test(s) && !WORDS.test(s);
/** 同名的第二位預設加上編號，隊務可以改成大、小或年級 */
export const another = (name: string, used: string[]) => { let n = 2; while (used.some(u => plain(u) === `${plain(name)}${n}`)) n++; return `${[...name].slice(0, 7).join('')}（${n}）`; };
export const readChain = (txt: string, players: Player[], alias: Record<string, string[]>): Line[] => {
  const A = players.filter(p => p.status === 'active'), byId = new Set(A.map(p => p.id)), cut = new RegExp(String.raw`(?<![\d+＋#＃/:：.])(?=${MARK}\s*\p{Script=Han})`, 'gu'), head0 = new RegExp(String.raw`^\s*(?:${MARK}\s*|\d{1,2}\s+(?=\D))`);
  const rows = txt.split('\n').flatMap(x => {
    const a = x.split(cut).map(t => t.trim()).filter(Boolean); if (a.length > 1) return a;
    const b = x.split(/[、,，]/).map(t => t.trim()).filter(Boolean); return b.length > 2 && b.every(t => isName(plain(t.replace(head0, '')))) ? b : [x.trim()];
  }).filter(Boolean), numbered = rows.some(r => head0.test(r));
  const out = rows.flatMap((raw): Line[] => {
    const s = raw.replace(head0, '').trim();
    if (!s) return [];
    const no = /不能|無法|請假|不克|沒辦法|缺席|不到|不行|取消/.test(s), head = /\bvs\b|\d{1,2}[/月]\d{1,2}|\d{1,2}[:：]\d{2}|接龍/i.test(s);
    const plus = +(s.match(/[+＋]\s*(\d)/)?.[1] ?? 1) || 1;
    const key = s.replace(/[+＋]\s*\d+/g, '').replace(/可以|會到|參加|出席|報名|ok/gi, '').replace(/[^\p{L}\p{N}#]/gu, '').trim().slice(0, 30);
    const m = s.match(/[#＃]\s*(\d{1,3})|(\d{1,3})\s*號|[(（]\s*(\d{1,3})\s*[)）]/), num = m?.[1] ?? m?.[2] ?? m?.[3] ?? '', name = plain((m ? s.replace(m[0], '') : s).replace(/[+＋]\s*\d+|可以|會到|參加|出席|報名/g, '')).slice(0, 10);
    const line = { raw, key, name, no: num, mates: [] as string[] };
    if (no) return [{ ...line, ids: [], st: 'skip', why: '寫明不能到' }];
    const named = isName(name) && !/[+＋]/.test(s), known = Object.hasOwn(alias, key) ? alias[key].filter(i => byId.has(i)) : [];
    // 名字完全一樣（含區分用的標記）最優先；有好幾位同名，或記住的人和同名的人不同時，不替隊務決定
    const base = players.filter(p => bare(p.name) === bare(name)), live = base.filter(p => p.status === 'active'), exact = live.filter(p => plain(p.name) === plain(s) && plain(p.name) !== bare(p.name));
    if (exact.length === 1) return [{ ...line, ids: [exact[0].id], st: 'ok', why: '' }];
    const both = [...new Set([...known, ...live.map(p => p.id)])];
    if (live.length > 1 || (live.length && known.length && both.length > known.length)) return [{ ...line, ids: [], st: 'same', mates: both, why: `球員名單裡有 ${both.length} 位可能是${name}` }];
    if (!live.length && !known.length && base.length) return [{ ...line, ids: [], st: 'same', mates: base.map(p => p.id), why: `${name}在球員名單裡是${base[0].status === 'left' ? '離隊' : '隱藏'}狀態` }];
    let ids = known.length ? known : live.map(p => p.id), part = false;
    if (!ids.length) { let rest = s; for (const p of [...A].sort((a, b) => b.name.length - a.name.length)) if (rest.includes(p.name)) { ids.push(p.id); rest = rest.replaceAll(p.name, ' '); } part = ids.length > 0 && named; }
    if (!ids.length && num && !named) ids = A.filter(p => p.no === num).map(p => p.id);
    if (part) return [{ ...line, ids, st: 'ask', why: '名字不完全一樣，請確認是不是同一人' }];
    if (!ids.length && named && !head && (!numbered || head0.test(raw))) return [{ ...line, ids, st: 'new', why: '' }];
    const st = head && !ids.length ? 'skip' : ids.length >= plus ? 'ok' : 'ask';
    return [{ ...line, ids: st === 'skip' ? [] : ids, st, why: st === 'skip' ? '看起來是公告' : '' }];
  });
  // 同一份名單裡寫了兩次：可能是同名的兩個人，也可能是重複寫
  const seen = new Map<string, Line[]>();
  for (const l of out) if (l.st !== 'skip' && isName(l.name)) seen.set(l.name, [...(seen.get(l.name) ?? []), l]);
  for (const [name, a] of seen) {
    if (a.length < 2) continue;
    const mates = a[0].mates; if (a.every(l => l.st === 'same') && mates.length === a.length && mates.every(i => byId.has(i))) { a.forEach((l, i) => Object.assign(l, { st: 'ok', ids: [mates[i]], mates: [], why: '' })); continue; }
    if (a[0].st === 'ok' && a.every(l => l.ids.length === 1) && new Set(a.map(l => l.ids[0])).size === a.length) continue;
    a.forEach((l, i) => { if (i || l.st === 'same') Object.assign(l, { st: 'same', ids: [], mates: l.st === 'same' ? l.mates : [], why: `${name}在這份名單出現 ${a.length} 次` }); });
  }
  return out;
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
/** 上一場的陣容：只帶現役的本隊球員，連守位和棒次一起。學長每場不同，不帶 */
export const lastLineup = (g: Pick<Game, 'id' | 'date' | 'time'>, games: Game[], players: Player[]) => {
  const k = (x: Pick<Game, 'date' | 'time'>) => x.date + x.time, make = (x: Game) => x.roster.flatMap(r => { const p = players.find(q => q.id === r.pid && q.status === 'active' && q.type === 'team'); return p ? [{ ...entry(p), pos: r.pos }] : []; });
  const old = games.filter(x => x.id !== g.id && x.status !== 'cancel' && k(x) <= k(g) && make(x).length).sort((a, b) => k(a) < k(b) ? 1 : -1)[0];
  return old ? { game: old, roster: make(old) } : null;
};
/** 還沒有人守的位置 */
export const holes = (g: Pick<Game, 'roster'>) => POS.filter(p => !g.roster.some(r => r.pos === p));
export const short = (g: Pick<Game, 'need' | 'roster'>) => { const d = g.need - g.roster.length; return d > 0 ? `還差 ${d} 人` : '人數足夠'; };
export const split = (games: Game[], today = iso(new Date())) => {
  const k = (g: Game) => g.date + g.time, up = games.filter(g => g.status === 'live' || (g.date >= today && (g.status === 'draft' || g.status === 'set'))).sort((a, b) => +(b.status === 'live') - +(a.status === 'live') || (k(a) < k(b) ? -1 : 1));
  return { up, old: games.filter(g => !up.includes(g)).sort((a, b) => k(a) < k(b) ? 1 : -1) };
};
/* 離比賽多久：far 還有 4 天以上、near 前 2 到 3 天、eve 前一天、today 當天、gather 集合時間或開打前 1 小時（取早的）起、
   past 當天時間過了卻沒有記錄、live 比賽中、over 當天已結束 */
export type Stage = 'far' | 'near' | 'eve' | 'today' | 'gather' | 'past' | 'live' | 'over';
export const stage = (g: Pick<Game, 'status' | 'date' | 'time' | 'meet' | 'mins'>, now = new Date()): { at: Stage; days: number } => {
  const days = Math.round((day(g.date).getTime() - new Date(now).setHours(0, 0, 0, 0)) / 864e5), m = now.getHours() * 60 + now.getMinutes(), t = toM(g.time);
  const at = g.status === 'live' ? 'live' : g.status === 'done' ? 'over' : days > 3 ? 'far' : days > 1 ? 'near' : days === 1 ? 'eve' : m > t + g.mins + 30 ? 'past' : m >= Math.min(t - 60, g.meet ? toM(g.meet) : t) ? 'gather' : 'today';
  return { at, days };
};
/** 守位都排好了。人數不到 9 位時，每個人都有位置就算 */
export const lined = (g: Pick<Game, 'roster'>) => g.roster.length > 0 && (!holes(g).length || g.roster.every(r => r.pos));
/** 首頁最上面放哪一場：比賽中的、今天還沒打的、今天剛打完的，最後才是下一場 */
export const front = (games: Game[], now = new Date()) => {
  const t = iso(now), { up } = split(games, t); if (up[0] && (up[0].status === 'live' || (up[0].date === t && stage(up[0], now).at !== 'past'))) return up[0];
  return games.filter(g => g.date === t && g.status === 'done').sort((a, b) => a.time < b.time ? 1 : -1)[0] ?? up[0];
};
/** 最後比分 [我們, 對手]。以聯盟公布的為準 */
export const played = (g: Game): [number, number] | null => { const add = (a: number[]) => a.reduce((x, y) => x + (y || 0), 0); return g.lg && g.lg.us !== null && g.lg.them !== null ? [g.lg.us, g.lg.them] : g.live?.sum ? [add(g.live.sum.us), add(g.live.sum.them)] : null; };
export const shareText = (g: Game, link: string) => `⚾ ${fmt(g.date)}${g.time} vs ${g.opp}\n📍 ${g.venue}${g.meet ? `\n🕘 ${g.meet} 集合` : ''}\n查看名單、幫忙記錄：${link}`;

/** 從文字讀出每個人的背號，例如「7 王小宇」「李阿哲 12號」「1. 張大樹 #3」。1、2、3 的順序編號不會當成背號 */
export const readNumbers = (txt: string, players: Player[]) => {
  const H = String.raw`\p{Script=Han}`, clean = txt.normalize('NFKC').replace(/背號\s*[:：]?\s*/g, '#').replace(/#?(\d{1,3})\s*號/g, '#$1 ').replace(/#\s*#?/g, '#');
  const parts = clean.split('\n').flatMap(l => l.split(/[,;]|(?<!(?:^|[、,;])\s*\d{1,3})、/)).flatMap(x => {
    if ((x.match(new RegExp(`${H}{2,}`, 'gu')) ?? []).length < 2) return [x];
    return x.split(/^\s*[#\d]/.test(x) ? new RegExp(String.raw`(?<![\d#])(?=#?\d{1,3}[^\d\p{Script=Han}]*${H})`, 'u') : new RegExp(String.raw`(?<=\d\)?\s+)(?=${H})`, 'u'));
  }).map(x => x.trim()).filter(Boolean);
  const rows = parts.map(raw => { const m = raw.match(/^(\d{1,3})(?!\d)\s*[.、):]?\s*(.*)$/); return { raw, lead: m?.[1] ?? '', rest: m ? m[2] : raw }; }), led = rows.filter(r => r.lead), seq = led.length > 1 && led.every((r, i) => +r.lead === i + 1);
  const out = new Map<string, string>(), bad: string[] = []; let skipped = false;
  for (const { raw, lead, rest } of rows) {
    const no = raw.match(/#(\d{1,3})(?!\d)/)?.[1] ?? rest.match(/(?<!\d)\d{1,3}(?!\d)/)?.[0] ?? (seq ? '' : lead), text = plain(rest.replace(/#?\d+/g, ''));
    if (!new RegExp(H, 'u').test(text)) { if (no) bad.push(`${raw}：沒有寫名字`); continue; }
    const exact = players.filter(p => plain(p.name) === text), base = players.filter(p => bare(p.name) === text), part = players.filter(p => text.includes(bare(p.name))), hit = base.length > 1 ? base : exact.length ? exact : base.length ? base : part;
    if (!no) { if (lead) skipped = true; else if (hit.length) bad.push(`${raw}：沒有背號`); continue; }
    if (hit.length !== 1) bad.push(`${raw}：${hit.length ? `有 ${hit.length} 位可能是這個人` : '找不到這位球員'}`);
    else if (out.has(hit[0].id) && out.get(hit[0].id) !== no) bad.push(`${raw}：前面已經寫了 ${out.get(hit[0].id)} 號`); else out.set(hit[0].id, no);
  }
  return { ok: [...out].map(([id, no]) => ({ id, no })), bad, seq: skipped && !out.size };
};

/** 比賽列表上的提示：還缺什麼。null 代表照原本的狀態顯示。3 天內才用醒目的顏色，太早提醒只會變成雜訊。
   守位是當天集合後才排，所以那之前不提 */
export const todo = (g: Game, staff: boolean, now = new Date()): { t: string; c: '' | 'ok' | 'warn' } | null => {
  if ((g.status !== 'draft' && g.status !== 'set') || (g.moved && g.status === 'draft')) return null;
  const { at, days } = stage(g, now), n = g.roster.length, lack = g.need - n, c = days <= 3 ? 'warn' : '';
  if (days < 0 || at === 'past') return staff ? { t: '沒有記錄', c: '' } : null;
  if (!staff) return n > 0 && lack > 0 && days <= 3 ? { t: `還差 ${lack} 人`, c } : null;
  if (!n) return { t: '還沒選人', c };
  if (lack > 0) return { t: `還差 ${lack} 人`, c };
  if (at === 'gather' && !lined(g)) return { t: '守位沒排完', c };
  return g.status === 'draft' ? { t: '可以確定了', c: 'ok' } : null;
};
