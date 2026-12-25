// 把聯盟網站（Google Sites）嵌入的 Excel 賽程表轉成資料。沒有相依套件，不執行網頁裡的任何程式。
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const clean = s => decode(s).normalize('NFKC').replace(/\s+/g, ' ').trim();

/** 表格轉成格子，展開合併儲存格；儲存格裡的巢狀表格當成該格的文字 */
export const grid = html => {
  const rows = [], hold = []; let depth = 0, cell = null, x = 0;
  const at = () => { while (hold[x]?.n > 0) { rows.at(-1)[x] = hold[x].t; hold[x].n--; x++; } };
  const close = () => { if (!cell) return; const t = clean(cell.t); for (let i = 0; i < cell.c; i++) { rows.at(-1)[x] = t; hold[x] = { t, n: cell.r - 1 }; x++; } cell = null; at(); };
  for (const [, tag, text] of html.replace(/<!--[\s\S]*?-->|<(style|script)[\s\S]*?<\/\1>/gi, '').matchAll(/(<[^>]*>)|([^<]+)/g)) {
    if (text) { if (cell) cell.t += text; continue; }
    const [, end, name] = tag.match(/^<(\/?)\s*(\w*)/) ?? [], n = name?.toLowerCase();
    if (n === 'table') { if (end) { if (depth === 1) close(); depth--; } else { depth++; if (depth === 1) hold.length = 0; } } else if (depth > 1) { if (cell) cell.t += ' '; } else if (n === 'tr') { close(); if (!end) { rows.push([]); x = 0; at(); } } else if (n === 'td' || n === 'th') {
      close();
      if (!end && rows.length) { const num = k => Math.min(60, Math.max(1, +(tag.match(new RegExp(`${k}\\s*=\\s*["']?(\\d+)`, 'i'))?.[1] ?? 1))); cell = { t: '', c: num('colspan'), r: num('rowspan') }; }
    } else if (n === 'br' && cell) cell.t += ' ';
  }
  return rows.map(r => Array.from(r, v => v ?? ''));
};

const pad = n => String(n).padStart(2, '0'), CN = '一二三四五六七八九十';
const seasonKey = t => {
  const y = t.match(/20\d\d/)?.[0], lv = t.match(/U\s*\d+/i)?.[0].replace(/\s/g, '').toUpperCase() ?? '', q = t.match(/第([一二三四五六七八九十]+|\d+)季/)?.[1];
  const cn = s => /\d/.test(s) ? +s : s.length === 1 ? CN.indexOf(s) + 1 : s[0] === '十' ? 10 + CN.indexOf(s[1]) + 1 : 0;
  return y && q ? [y, lv, cn(q)].filter(Boolean).join('-') : '';
};
/* 表格只寫月日，年份看標題；跨年的賽季用星期幾來判斷 */
const readDate = (s, year) => {
  const m = s.match(/(\d{1,2})\s*[/月.]\s*(\d{1,2})/); if (!m) return '';
  const wd = '日一二三四五六'.indexOf(s.match(/\(\s*(?:週|星期)?([日一二三四五六])/)?.[1] ?? '-');
  const ok = y => { const d = new Date(Date.UTC(y, m[1] - 1, m[2])); return d.getUTCMonth() === m[1] - 1 && d.getUTCDate() === +m[2] && (wd < 0 || d.getUTCDay() === wd); };
  const y = [year, year + 1, year - 1].find(ok) ?? year, d = new Date(Date.UTC(y, m[1] - 1, m[2]));
  return d.getUTCMonth() === m[1] - 1 ? `${y}-${pad(m[1])}-${pad(m[2])}` : '';
};
const readTime = s => { const m = s.match(/(\d{1,2}):(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? `${pad(m[1])}:${m[2]}` : ''; };
const score = s => /^\d{1,2}$/.test(s ?? '') ? +s : null;

/** 一張表格裡的賽程；不是賽程表時回傳 null */
export const readTable = rows => {
  const h = rows.findIndex(r => ['日期', '時間', '對戰組合'].every(k => r.some(c => c.replace(/\s/g, '') === k)));
  if (h < 0) return null;
  const cols = k => rows[h].flatMap((c, i) => c.replace(/\s/g, '') === k ? [i] : []);
  const [D] = cols('日期'), [N] = cols('編號'), [T] = cols('時間'), V = cols('對戰組合'), S = cols('分數'), [P] = cols('地點'), [M] = cols('備註');
  if (V.length < 2) return null;
  const title = rows.slice(0, h).flat().find(c => /賽程|季/.test(c)) ?? '', season = seasonKey(title), year = +title.match(/20\d\d/)?.[0];
  if (!season) throw new Error('看不出賽季，標題格式可能改了');
  let last = ''; const used = new Set(), games = [];
  for (const r of rows.slice(h + 1)) {
    if (r[D]) last = r[D];
    const a = (r[V[0]] ?? '').slice(0, 20), b = (r[V[1]] ?? '').slice(0, 20), date = readDate(last, year), time = readTime(r[T] ?? '');
    if (!a || !b || a === b || !date || !time) continue;
    let no = (r[N] ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || `x${date.slice(5).replace('-', '')}${time.replace(':', '')}`;
    if (used.has(no)) no += `x${date.slice(5).replace('-', '')}${time.replace(':', '')}`;
    if (used.has(no)) continue;
    used.add(no);
    const sa = score(r[S[0]]), sb = score(r[S[1]]), both = sa !== null && sb !== null;
    games.push({ no, date, time, a, b, sa: both ? sa : null, sb: both ? sb : null, venue: (r[P] || '未公布').slice(0, 30), note: (r[M] ?? '').slice(0, 60) });
  }
  return { title: title.slice(0, 80), season, games };
};
export const readPage = html => {
  const embeds = [...html.matchAll(/data-code="([^"]*)"/g)].map(m => decode(m[1]));
  const found = embeds.map(e => readTable(grid(e))).filter(Boolean);
  if (!found.length) throw new Error('網頁裡找不到賽程表，版面可能改了');
  const best = found.sort((x, y) => y.games.length - x.games.length)[0];
  if (!best.games.length) throw new Error('賽程表是空的');
  return best;
};
