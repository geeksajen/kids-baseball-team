import { sim } from './sim';
import { fmt } from './games';
import { mask, type Game, type Player } from './model';
import { ip, sum } from './play';
import * as T from './stats';

/* 分享圖。上半部決定要寫什麼，下半部畫成圖。圖只在使用者的手機上產生，不會上傳。
   年級、學校和身分都不放進圖裡，因為圖片傳出去就收不回來 */
type Chip = { t: string; on: boolean };
export type Card =
  | { k: 'player'; team: string; span: string; name: string; no: string; info: string[]; figs: [string, string][]; line: string; tip: string; chips: Chip[] }
  | { k: 'mile'; team: string; when: string; name: string; no: string; big: [string, string]; line: string }
  | { k: 'game'; team: string; when: string; opp: string; us: number; them: number; word: string; inn: { us: (number | null)[]; them: (number | null)[] } | null; venue: string; tops: { name: string; line: string }[]; rest: string }
  | { k: 'team'; team: string; span: string; win: number; lose: number; tie: number; line: string; games: { d: string; opp: string; us: number; them: number }[]; tops: [string, string, string][] };

const md = (g: Game) => fmt(g.date).split('（')[0], show = (name: string, hide: boolean) => hide ? mask(name) : name;
const COUNTS: [string, string, (t: T.Total) => number][] = [['安打', '支安打', t => t.h], ['上壘', '次上壘', t => t.on], ['得分', '次得分', t => t.r], ['打點', '分打點', t => t.rbi], ['盜壘', '次盜壘', t => t.sb]];
const counts = (t: T.Total) => COUNTS.filter(c => c[2](t));

export const playerCard = (x: { p: Player; team: string; span: T.Span; list: Game[]; miles: T.Miles; hide: boolean; pitch?: boolean }): Card => {
  const { p } = x, me = T.isP(p.id), mine = x.list.filter(g => T.played(g, me)), t = T.total(mine, me);
  // 打擊率不高時改放次數，不把低的數字放大；最近一場沒有上壘時改放里程碑
  const rates = t.ab > 0 && t.h / t.ab >= .25, n = counts(t);
  const figs: [string, string][] = x.pitch ? [[ip(t.po), '投球局數'], [String(t.pk), '三振'], [T.pct(t.ps, t.pn), '好球率']] : rates ? [[T.avg(t.h, t.ab), '打擊率'], [T.avg(t.on, t.obd), '上壘率'], [T.avg(t.tb, t.ab), '長打率']] : [[String(t.g), '出賽'], ...n.slice(0, 2).map(c => [String(c[2](t)), c[0]] as [string, string])];
  const more = (rates ? n.filter(c => c[0] !== '上壘') : n.slice(2)).slice(0, 3).map(c => `${c[2](t)} ${c[1]}`).join('、');
  const last = mine.at(-1), res = last && !x.pitch ? T.results(last, me).filter(r => r !== 'Q') : [], good = res.some(r => T.ONB.includes(r)), done = x.miles.out.slice(0, 2);
  return { k: 'player', team: x.team, span: T.spanName(x.span), name: show(p.name, x.hide), no: p.no, info: [p.pos.join('、'), [p.throws && `${p.throws}投`, p.bats && (p.bats === '左右' ? '左右開弓' : `${p.bats}打`)].filter(Boolean).join('，')].filter(Boolean), figs,
    line: x.pitch ? `投球 ${t.pg} 場，共 ${t.pn} 球` : [rates && `${t.g} 場 ${t.pa} 打席`, more].filter(Boolean).join('，'),
    tip: good ? `最近一場，對 ${last!.opp}` : done.length ? '最近達成' : '', chips: good ? res.map(r => ({ t: T.SHORT[r], on: T.ONB.includes(r) })) : done.map(m => ({ t: m.t, on: true })) };
};
const ZERO_T = T.total([], () => false);
/** 一場比賽裡做到的事，最多三項。沒有安打時不寫打數 */
const good = (t: T.Total) => [t.h > 0 && `${t.ab} 打數 ${t.h} 安打`, t.bb > 0 && `${t.bb} 次保送`, t.rbi > 0 && `${t.rbi} 分打點`, t.sb > 0 && `${t.sb} 次盜壘`, t.pk > 0 && `投出 ${t.pk} 次三振`].filter(Boolean).slice(0, 3).join('，');
/** 里程碑的字分成兩行：第一支／全壘打、累計安打／10 支 */
export const halves = (t: string): [string, string] => { const m = t.match(/^(累計\D+?) (.+)$/) ?? t.match(/^(.*第一.)(.+)$/); return m ? [m[1], `${m[2]}！`] : [t, '']; };
export const mileCard = (x: { p: Player; team: string; m: T.Miles['out'][number]; hide: boolean }): Card => {
  const line = good(T.total([x.m.g], T.isP(x.p.id)));
  return { k: 'mile', team: x.team, when: `${x.m.g.date.slice(0, 4)}/${md(x.m.g)} 對 ${x.m.g.opp}`, name: show(x.p.name, x.hide), no: x.p.no, big: halves(x.m.t), line };
};
/** 比分以聯盟公布的為準，沒有才用我們記錄的；兩邊都沒有就不能做圖 */
export const scoreOf = (g: Game) => g.status !== 'done' ? null : g.lg && g.lg.us !== null && g.lg.them !== null ? { us: g.lg.us, them: g.lg.them } : g.live?.sum ? { us: sum(g.live.sum.us), them: sum(g.live.sum.them) } : null;
/** 亮點依貢獻排序，只寫做到的事。其他上場的人也列出名字。隱藏或已刪除的球員不放 */
const people = (g: Game, players: Player[], hide: boolean) => {
  const rec = g.live?.sum, ok = new Set(players.filter(p => p.status !== 'hidden').map(p => p.id));
  const all = g.roster.filter(r => (r.pid ? ok.has(r.pid) : r.name !== '已刪除球員') && (!rec || Object.hasOwn(rec.by, r.id))).map(r => { const t = { ...ZERO_T, ...rec?.by[r.id] }; return { name: show(r.name, hide), line: good(t), v: t.tb * 2 + t.bb + t.hp + t.rbi * 2 + t.r + t.sb + t.pk * 1.5 + t.po * .5 }; });
  return { all, tops: all.filter(r => r.line).sort((a, b) => b.v - a.v).slice(0, 3) };
};
export const topsOf = (g: Game, players: Player[]) => people(g, players, false).tops;
export const gameCard = (x: { g: Game; team: string; players: Player[]; hide: boolean }): Card => {
  const { g } = x, s = scoreOf(g)!, rec = g.live?.sum, { all, tops } = people(g, x.players, x.hide), same = !!rec && sum(rec.us) === s.us && sum(rec.them) === s.them, n = Math.max(rec?.us.length ?? 0, rec?.them.length ?? 0);
  const row = (a: number[]) => Array.from({ length: n }, (_, i) => a[i] ?? null);
  return { k: 'game', team: x.team, when: `${g.date.slice(0, 4)}/${fmt(g.date)}`, opp: g.opp, ...s, word: s.us > s.them ? '贏球！' : s.us === s.them ? '平手' : '比賽結果', inn: same && n ? { us: row(rec!.us), them: row(rec!.them) } : null, venue: g.venue, tops, rest: all.filter(r => !tops.includes(r)).map(r => r.name).join('、') };
};
export const teamCard = (x: { team: string; span: T.Span; list: Game[]; players: Player[]; hide: boolean }): Card => {
  const R = T.scores(x.list), rows = x.players.filter(p => p.status !== 'hidden').map(p => ({ p, t: T.total(x.list, T.isP(p.id)) })), add = (f: (r: typeof R[number]) => number) => R.reduce((a, r) => a + f(r), 0);
  const top = (what: string, unit: string, f: (t: T.Total) => number): [string, string, string][] => { const b = T.best(rows, f); return b.length ? [[what, b.length > 3 ? `${b.length} 人並列` : b.map(r => show(r.p.name, x.hide)).join('、'), `${f(b[0].t)} ${unit}`]] : []; };
  return { k: 'team', team: x.team, span: T.spanName(x.span), ...T.record(R), line: `總得分 ${add(r => r.us)}，總失分 ${add(r => r.them)}`, games: R.slice(-3).reverse().map(({ g, us, them }) => ({ d: md(g), opp: g.opp, us, them })),
    tops: [...top('安打', '支', t => t.h), ...top('打點', '分', t => t.rbi), ...top('盜壘', '次', t => t.sb), ...top('投手三振', '次', t => t.pk), ...top('得分', '分', t => t.r)] };
};

/* ---------- 畫圖 ---------- */
export const W = 1080, H = 1350;
const P = 64, GREEN = '#17603a', CLAY = '#c4683c', INK = '#17201a', DIM = '#566057', LINE = '#d9ddd5', GOLD = '#ffd84d', BLUE = '#1f6fc4';
const TC = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif', APP = '少棒球隊紀錄簿';
type Style = { size: number; w?: 500 | 700 | 900 | 'num'; color?: string; align?: CanvasTextAlign; max?: number };
const face = (s: Style, size = s.size) => s.w === 'num' ? `400 ${size}px Graduate,${TC}` : `${s.w ?? 700} ${size}px ${TC}`;

export async function draw(c: Card, today = new Date()): Promise<Blob> {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d')!;
  // 字型依用到的字分段下載，要先載入才畫得出來。沒有網路時最多等 4 秒，改用手機內建的字
  const words = JSON.stringify(c) + `${APP}勝敗和隊上最多對：#！這場的亮點一起出賽合計0123456789/`;
  await Promise.race([Promise.all([...([500, 700, 900] as const).map(w => face({ size: 40, w })), face({ size: 40, w: 'num' })].map(f => document.fonts.load(f, words))).catch(() => null), new Promise(r => setTimeout(r, 4000))]);
  /** 寫一行字，太長先縮小，還放不下就用…結尾。回傳寬度 */
  const text = (t: string, px: number, py: number, s: Style) => {
    let size = s.size; const max = s.max ?? W - P * 2; x.font = face(s); while (x.measureText(t).width > max && size > s.size * .55) x.font = face(s, size -= 2);
    while (x.measureText(t).width > max && t.length > 2) t = `${t.replace(/…$/, '').slice(0, -1)}…`;
    x.fillStyle = s.color ?? '#fff'; x.textAlign = s.align ?? 'left'; x.fillText(t, px, py); return x.measureText(t).width;
  };
  const box = (color: string, y: number, h: number, px = 0, w = W) => { x.fillStyle = color; x.fillRect(px, y, w, h); };
  const pill = (px: number, y: number, w: number, fill: string, line: string) => { x.beginPath(); if (x.roundRect) x.roundRect(px, y, w, 72, 12); else x.rect(px, y, w, 72); x.fillStyle = fill; x.fill(); x.strokeStyle = line; x.lineWidth = 3; x.stroke(); };
  const top = (a: string, b: string, color = '#fff') => { const w = text(b, W - P, 96, { size: 34, w: 500, color, align: 'right', max: 460 }); text(a, P, 96, { size: 34, color, max: W - P * 2 - w - 30 }); };
  /* 數據會變，所以寫上做圖的日期；單場的圖上方已經有比賽日期 */ const date = `${today.getFullYear()}/${today.getMonth() + 1}/${today.getDate()}`, foot = (color: string) => { text(APP, P, 1296, { size: 28, w: 500, color }); if (c.k === 'player' || c.k === 'team') text(date, W - P, 1296, { size: 28, w: 500, color, align: 'right' }); };

  if (c.k === 'player') {
    box(GREEN, 0, H); top(c.team, c.span);
    x.save(); x.translate(40, 138); x.scale(2.6, 2.6);
    x.fillStyle = '#fff'; x.fill(new Path2D('M68 14 22 34 4 86 38 98 46 80V190H154V80L162 98 196 86 178 34 132 14Q100 40 68 14Z'));
    x.fillStyle = CLAY; x.fill(new Path2D('M68 14Q100 40 132 14L140 18Q100 54 60 18ZM4 86 38 98 41 91 7 79ZM196 86 162 98 159 91 193 79ZM46 180H154V190H46Z')); x.restore();
    if (c.no) text(c.no, 300, 530, { size: c.no.length > 2 ? 150 : 218, w: 'num', color: GREEN, align: 'center', max: 250 }); else text([...c.team.replace(/\s/g, '')].slice(0, 2).join(''), 300, 484, { size: 112, w: 900, color: GREEN, align: 'center', max: 250 });
    text(c.name, 572, c.info.length ? 380 : 420, { size: 118, w: 900, max: W - P - 572 }); c.info.forEach((t, i) => text(t, 576, 448 + i * 56, { size: i || c.info.length < 2 ? 36 : 40, w: 500, max: W - P - 576 }));
    box('#fff', 674, H - 674);
    c.figs.forEach(([v, t], i) => { const px = P + i * 318; text(v, px, 832, { size: 112, w: 'num', color: INK, max: 290 }); text(t, px, 888, { size: 32, color: INK }); });
    if (c.line) text(c.line, P, 984, { size: 40, color: INK });
    if (c.chips.length) { text(c.tip, P, 1076, { size: 30, w: 500, color: DIM }); let px = P; const gold = c.tip === '最近達成'; for (const { t, on } of c.chips) { x.font = face({ size: 32 }); const w = Math.max(112, x.measureText(t).width + 44); if (px + w > W - P) break; pill(px, 1100, w, gold ? GOLD : on ? BLUE : '#fff', gold ? GOLD : on ? BLUE : LINE); text(t, px + w / 2, 1148, { size: 32, color: on && !gold ? '#fff' : INK, align: 'center' }); px += w + 14; } }
    foot(DIM);
  } else if (c.k === 'mile') {
    box(GOLD, 0, H); top(c.team, c.when, INK); text(c.no ? `${c.name} #${c.no}` : c.name, P, 256, { size: 60, color: INK });
    let size = 200; const fits = () => c.big.every(t => { x.font = face({ size, w: 900 }); return x.measureText(t).width <= W - P * 2; }); while (!fits()) size -= 4;
    text(c.big[0], P - 6, 290 + size * .95, { size, w: 900, color: INK, max: W }); text(c.big[1], P - 6, 290 + size * 2.1, { size, w: 900, color: INK, max: W });
    x.save(); x.translate(0, 830); x.fillStyle = GREEN; x.fill(new Path2D('M0 250Q540 60 1080 250V520H0Z')); x.fillStyle = CLAY; x.fill(new Path2D('M0 250Q540 60 1080 250V286Q540 96 0 286Z'));
    x.strokeStyle = '#fff'; x.lineWidth = 8; x.lineCap = 'round'; x.setLineDash([4, 26]); x.stroke(new Path2D('M300 300Q540 0 830 62')); x.setLineDash([]);
    x.translate(905, 70); x.beginPath(); x.arc(0, 0, 52, 0, 7); x.fillStyle = '#fff'; x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.strokeStyle = CLAY; x.lineWidth = 6; x.stroke(new Path2D('M-32 -40Q-6 0 -32 40M32 -40Q6 0 32 40')); x.restore();
    if (c.line) text(c.line, P, 1232, { size: 40 }); foot('#fff');
  } else if (c.k === 'game') {
    box(GREEN, 0, H); top(c.team, c.when); const won = c.us > c.them, C = W / 2, full = c.tops.length > 0;
    let y = full ? 0 : 150; // 沒有球員記錄時，比分往下放，下面畫球場
    text(c.word, C, y + 206, { size: 72, w: 900, align: 'center', color: won ? GOLD : '#fff' });
    text(String(c.us), C - 60, y + 442, { size: 250, w: 'num', align: 'right', max: 400 }); text(String(c.them), C + 60, y + 442, { size: 250, w: 'num', max: 400 }); box('#fff', y + 318, 24, C - 12, 24); box('#fff', y + 402, 24, C - 12, 24);
    text(c.team, C - 60, y + 512, { size: 40, align: 'right', max: 410 }); text(c.opp, C + 60, y + 512, { size: 40, max: 410 }); y += 552;
    if (c.inn) {
      const n = c.inn.us.length, x0 = P + 270, x1 = W - P - 90, step = (x1 - x0) / n, line = (name: string, v: (number | null)[], tot: number, at: number) => { box('#ffffff44', at - 46, 2, P, W - P * 2); text(name, P, at, { size: 32, max: 250 }); v.forEach((r, i) => { if (r !== null) text(String(r), x0 + step * (i + .5), at, { size: 36, w: 'num', align: 'center', max: step - 6 }); }); text(String(tot), W - P - 34, at, { size: 40, w: 'num', align: 'center', color: GOLD }); };
      c.inn.us.forEach((_, i) => text(String(i + 1), x0 + step * (i + .5), y + 24, { size: 26, w: 'num', align: 'center', color: '#dbe9dd' })); text('合計', W - P - 34, y + 24, { size: 26, w: 500, align: 'center', color: '#dbe9dd' });
      line(c.team, c.inn.us, c.us, y + 86); line(c.opp, c.inn.them, c.them, y + 152); y += 190;
    }
    if (full) {
      box('#fff', y, H - y); text('這場的亮點', P, y + 74, { size: 42, w: 900, color: INK });
      c.tops.forEach((r, i) => { const at = y + 100 + i * 88; box(LINE, at, 2, P, W - P * 2); const w = text(r.name, P, at + 58, { size: 42, w: 900, color: INK, max: 330 }); text(r.line, W - P, at + 57, { size: 36, w: 500, color: INK, align: 'right', max: W - P * 2 - w - 30 }); }); y += 100 + c.tops.length * 88;
    }
    // 其他上場的人，依寬度換行，最多到頁尾
    const names = c.rest ? c.rest.split('、') : [], color = full ? DIM : '#fff', rows: string[] = []; x.font = face({ size: 30, w: 500 });
    for (const t of names) { const a = rows.at(-1); if (a !== undefined && x.measureText(`${a}、${t}`).width <= W - P * 2) rows[rows.length - 1] = `${a}、${t}`; else rows.push(t); }
    if (full && rows.length) { box(LINE, y, 2, P, W - P * 2); text('一起出賽', P, y + 46, { size: 30, color: INK }); const room = Math.max(1, Math.floor((1262 - y - 46) / 42)), more = rows.length > room; rows.slice(0, room).forEach((t, i) => text(more && i === room - 1 ? `${t}…` : t, P, y + 90 + i * 42, { size: 30, w: 500, color })); }
    if (!full) {
      text(c.venue, C, y + 60, { size: 36, w: 500, align: 'center' });
      x.save(); x.translate(0, 830); x.fillStyle = '#3c8f55'; x.fill(new Path2D('M0 250Q540 60 1080 250V520H0Z')); x.fillStyle = CLAY; x.fill(new Path2D('M0 250Q540 60 1080 250V286Q540 96 0 286Z')); x.restore();
    }
    foot(full ? DIM : '#fff');
  } else {
    box(GREEN, 0, H); top(c.team, c.span);
    const rec = ([[c.win, '勝'], [c.lose, '敗'], [c.tie, '和']] as [number, string][]).filter(([n, t]) => n || t !== '和'); let z = 1; const wide = (n: number) => { x.font = face({ size: 230 * z, w: 'num' }); return x.measureText(String(n)).width; }, all = () => rec.reduce((a, [n]) => a + wide(n) + 118 * z, 0); while (all() > W - P * 2) z -= .05;
    let px = P - 8; for (const [n, t] of rec) { px += text(String(n), px, 352, { size: 230 * z, w: 'num', max: W }) + 14 * z; text(t, px, 352, { size: 64 * z, w: 900 }); px += 104 * z; }
    text(c.line, P, 428, { size: 38, w: 500 });
    c.games.forEach((g, i) => { const y = 468 + i * 92, won = g.us > g.them; box('#ffffff44', y, 2, P, W - P * 2); text(g.d, P, y + 61, { size: 34, w: 'num' }); text(won ? '勝' : g.us < g.them ? '敗' : '和', W - P, y + 60, { size: 36, align: 'right', color: won ? GOLD : '#dbe9dd' }); const w = text(`${g.us}：${g.them}`, W - P - 70, y + 63, { size: 48, w: 'num', align: 'right' }); text(`對 ${g.opp}`, P + 150, y + 60, { size: 36, max: W - P * 2 - 250 - w }); });
    const y0 = 468 + c.games.length * 92 + 24; box('#fff', y0, H - y0); if (c.tops.length) text('隊上最多', P, y0 + 74, { size: 42, w: 900, color: INK });
    c.tops.slice(0, Math.floor((1246 - y0 - 100) / 88)).forEach(([k, n, v], i) => { const y = y0 + 100 + i * 88; box(LINE, y, 2, P, W - P * 2); text(k, P, y + 58, { size: 38, w: 500, color: DIM }); const w = text(v, W - P, y + 60, { size: 44, w: 'num', color: INK, align: 'right' }); text(n, P + 210, y + 58, { size: 40, color: INK, max: W - P * 2 - 240 - w }); });
    foot(DIM);
  }
  // 模擬的數據傳出去也不會被當真
  if (sim) { x.save(); x.translate(W / 2, H / 2); x.rotate(-.5); x.globalAlpha = .8; box('#f2b84b', -80, 160, -W, W * 2); x.globalAlpha = 1; text('模擬資料', 0, 36, { size: 104, w: 900, color: INK, align: 'center' }); x.restore(); }
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('toBlob')), 'image/png'));
}
