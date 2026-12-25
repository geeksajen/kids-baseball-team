import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { db } from './firebase';
import { addTo, assign, at, clock, DH, entry, fmt, front, todo, guest, holes, lastLineup, lined, stage, move, readNotice, shareText, short, SIDES, split, SPOTS, STATUS, toM, toT, TYPES, weekend } from './games';
import { emptyPlayer, POS, type Entry, type Game, type GameData, type GameForm, type Player } from './model';
import { NextGame } from './nextgame';
import { choices, match, result, type Choices } from './league';
import { LeagueNote } from './leagueui';
import { Checks, PasteSheet } from './importlist';
import * as ops from './ops';
import { BoxView, Claims, joinLate, StartSheet, useLive } from './livepage';
import { halfName, sum } from './play';
import { change, go, to as url, useS, share } from './session';
import { calInfo, googleUrl, icsOf } from './calendar';
import { scoreOf, topsOf } from './cards';
import { ResultButton } from './sharecard';
import { CopyBox, Field, Pick, say, Sheet, useUi } from './ui';

const useChange = () => { const s = useS(), ui = useUi(); return (g: Game, x: Partial<GameData> | ((g: Game) => Partial<GameData>), what: string) => change(s.who, g, x, what, e => ui.toast(say(e))); };
export const useChangeGame = useChange;
/** 名單上沒有背號時，顯示球員後來補上的 */
export const useNo = () => { const ps = useS().players; return (r: Entry) => r.no || (r.pid && ps?.find(p => p.id === r.pid)?.no) || ''; };
const canSet = (g: Game, staff: boolean) => staff && (g.status === 'draft' || g.status === 'set');

/* ---------- 建立、修改、延期 ---------- */
const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], MINS = [0, 15, 30, 45];
const pad = (n: number) => String(n).padStart(2, '0');
export function Radio<T extends string | number>({ name, v, on, set, children }: { name: string; v: T; on: boolean; set: (v: T) => void; children: string }) {
  return <label><input type="radio" name={name} checked={on} onChange={() => set(v)} /><span>{children}</span></label>;
}
interface When { date: string; time: string; lead: number }
const isStd = (t: string) => HOURS.includes(+t.slice(0, 2)) && MINS.includes(+t.slice(3));
function WhenPick({ v, set, mins }: { v: When; set: (x: Partial<When>) => void; mins: number }) {
  const [other, setOther] = useState(!!v.time && !isStd(v.time)), free = other || (!!v.time && !isStd(v.time)), h = v.time && !free ? +v.time.slice(0, 2) : -1, m = v.time && !free ? +v.time.slice(3) : 0;
  const [last, setLast] = useState(0), leads = [0, 30, 45, 60].includes(v.lead) ? [0, 30, 45, 60] : [0, 30, 45, 60, v.lead];
  const hour = (x: number) => <Radio key={x} name="hour" v={x} on={x === h} set={n => { setOther(false); set({ time: `${pad(n)}:${pad(h >= 0 ? m : last)}` }); }}>{String(x > 12 ? x - 12 : x)}</Radio>;
  return <><Field label="日期"><input type="date" value={v.date} onChange={e => set({ date: e.target.value })} /></Field>
    <div className="chips">{weekend().map(([t, d]) => <button type="button" key={d} aria-pressed={v.date === d} onClick={() => set({ date: d })}>{t} {fmt(d).split('（')[0]}</button>)}</div>
    <fieldset><legend>比賽時間</legend><p className="sub">上午到中午</p><div className="chips six">{HOURS.slice(0, 6).map(hour)}</div><p className="sub">下午</p><div className="chips six">{HOURS.slice(6).map(hour)}</div>
      {!free && <><p className="sub">分鐘</p><div className="chips four">{MINS.map(x => <Radio key={x} name="min" v={x} on={x === (h >= 0 ? m : last)} set={n => { setLast(n); if (h >= 0) set({ time: `${pad(h)}:${pad(n)}` }); }}>{pad(x)}</Radio>)}</div></>}
      <div className="chips"><Radio name="hour" v="other" on={free} set={() => { setOther(true); set({ time: '' }); }}>其他時間</Radio></div>
      {free && <Field label="自訂時間"><input type="time" value={v.time} onChange={e => set({ time: e.target.value })} /></Field>}</fieldset>
    <fieldset><legend>集合時間</legend><div className="chips">{leads.map(x => <Radio key={x} name="lead" v={x} on={x === v.lead} set={n => set({ lead: n })}>{x === 0 ? '不設定' : x === 60 ? '提早 1 小時' : `提早 ${x} 分`}</Radio>)}</div></fieldset>
    {v.time && <p className="note sum" aria-live="polite">{v.date && `${fmt(v.date)} `}{clock(v.time)} 開打，約 {clock(toT(toM(v.time) + mins))} 結束{meetOf(v) && `。${clock(meetOf(v))} 集合`}</p>}</>;
}
const meetOf = (v: When) => v.time && v.lead && toM(v.time) >= v.lead ? toT(toM(v.time) - v.lead) : '';
const leadOf = (g: { time: string; meet: string }) => g.meet ? Math.max(0, toM(g.time) - toM(g.meet)) : 0;

/** 有資料可選就用下拉選單；選「其他」或原本的內容不在裡面時才需要打字 */
function Choose({ label, v, set, of, max }: { label: string; v: string; set: (v: string) => void; of: Choices; max: number }) {
  const all = [...of.league, ...of.past], [own, setOwn] = useState(!!v && !all.includes(v)), typed = <input value={v} maxLength={max} autoFocus={own && !v} aria-label={all.length ? `自己輸入${label}` : undefined} placeholder={all.length ? `輸入${label}` : undefined} onChange={e => set(e.target.value)} />;
  if (!all.length) return <Field label={label}>{typed}</Field>;
  const group = (t: string, a: string[]) => a.length > 0 && <optgroup label={t}>{a.map(x => <option key={x} value={`=${x}`}>{x}</option>)}</optgroup>;
  return <><Field label={label}><select aria-label={label} value={own ? 'own' : v && `=${v}`} onChange={e => { const x = e.target.value; setOwn(x === 'own'); set(x === 'own' ? '' : x.slice(1)); }}>
    <option value="" disabled>請選擇</option>{group('聯盟', of.league)}{group('以前填過的', of.past)}<option value="own">其他，自己輸入</option></select></Field>{own && <div style={{ marginTop: 8 }}>{typed}</div>}</>;
}
function GameSheet({ g }: { g?: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), [w, setW] = useState<When>(g ? { date: g.date, time: g.time, lead: leadOf(g) } : { date: '', time: '', lead: 45 });
  const [f, setF] = useState({ opp: g?.opp ?? '', venue: g?.venue ?? '', type: g?.type ?? TYPES[0], side: g?.side ?? SIDES[0], mins: String(g?.mins ?? s.team!.mins), need: String(g?.need ?? s.team!.need), note: g?.note ?? '' }), [ann, setAnn] = useState(''), [k, setK] = useState(0), [of] = useState(() => choices(s.league.data, s.league.conf?.team ?? '', s.games ?? []));
  const up = (x: Partial<typeof f>) => setF({ ...f, ...x }), n = (v: string) => +v.replace(/\D/g, '');
  const fill = () => {
    const r = readNotice(ann); setW({ date: r.date ?? w.date, time: r.time ?? w.time, lead: r.meet ? toM(r.time!) - toM(r.meet) : w.lead }); up({ opp: r.opp ? match(of.opp, r.opp) : f.opp, venue: r.venue ? match(of.venue, r.venue) : f.venue }); setK(k + 1);
    ui.toast(Object.keys(r).length ? '已帶入，請確認日期和年份' : '看不出比賽資訊，請直接填寫');
  };
  return <Sheet title={g ? '修改比賽' : '建立比賽'} go={g ? '儲存' : '建立比賽'} act={() => {
    const x: GameForm = { date: w.date, time: w.time, meet: meetOf(w), opp: f.opp.trim(), venue: f.venue.trim(), type: f.type, side: f.side, mins: n(f.mins), need: n(f.need), note: f.note.trim() };
    const bad = !x.opp ? '請選對手' : !x.venue ? '請選比賽場地' : !x.date ? '請選日期' : !x.time ? '請選比賽時間' : !(x.mins >= 10 && x.mins <= 300) ? '限時請填 10 到 300 分鐘' : !(x.need >= 1 && x.need <= 30) ? '人數請填 1 到 30' : '';
    if (bad) return ui.toast(bad);
    if (g) { edit(g, x, '修改比賽'); ui.close(); return ui.toast('已儲存'); }
    const { id, done } = ops.addGame(db, s.who, x);
    done.catch(e => ui.toast(say(e))); go(`game-${id}`); ui.close(); ui.toast('比賽已建立，接著設定名單');
  }}>
    {!g && <details><summary>有教練公告？貼上自動帶入</summary><Field label="貼上教練公告"><textarea rows={2} value={ann} onChange={e => setAnn(e.target.value)} placeholder="1/1 11:00 vs 藍鯨隊 在社區棒球場" /></Field><div className="row" style={{ marginTop: 8 }}><button type="button" onClick={fill}>帶入欄位</button></div></details>}
    <Choose key={`o${k}`} label="對手" v={f.opp} set={v => up({ opp: v })} of={of.opp} max={20} /><Choose key={`v${k}`} label="比賽場地" v={f.venue} set={v => up({ venue: v })} of={of.venue} max={30} />
    <WhenPick v={w} set={x => setW({ ...w, ...x })} mins={n(f.mins) || 90} />
    <details><summary>其他設定：{f.type}，主客{f.side}，{f.mins} 分鐘，{f.need} 人{f.note && '，有備註'}</summary><div className="two"><Field label="類型"><Pick v={f.type} set={v => up({ type: v })} of={TYPES} /></Field><Field label="主客場"><Pick v={f.side} set={v => up({ side: v })} of={SIDES} /></Field>
      <Field label="限時（分鐘）"><input inputMode="numeric" value={f.mins} maxLength={3} onChange={e => up({ mins: e.target.value })} /></Field><Field label="需要人數"><input inputMode="numeric" value={f.need} maxLength={2} onChange={e => up({ need: e.target.value })} /></Field></div>
    <Field label="備註（選填，任何人都看得到）"><input value={f.note} maxLength={60} onChange={e => up({ note: e.target.value })} /></Field></details></Sheet>;
}
function PostponeSheet({ g }: { g: Game }) {
  const ui = useUi(), edit = useChange(), [w, setW] = useState<When>({ date: g.date, time: g.time, lead: leadOf(g) });
  return <Sheet title="延期" go="確定延期" act={() => {
    if (!w.date || !w.time) return ui.toast('請選新的日期和時間');
    edit(g, { date: w.date, time: w.time, meet: meetOf(w), status: 'draft', moved: true }, '比賽延期'); ui.close(); ui.toast('已延期，請重新確認名單');
  }}><p>名單會保留，狀態回到「籌備中」，請重新確認誰能到。</p><WhenPick v={w} set={x => setW({ ...w, ...x })} mins={g.mins} /></Sheet>;
}
function CancelSheet({ g }: { g: Game }) {
  const ui = useUi(), edit = useChange();
  return <Sheet title={`取消對 ${g.opp} 的比賽？`} go="取消比賽" red act={() => { edit(g, { status: 'cancel' }, '取消比賽'); ui.close(); }}><p>{g.live ? '已經記錄的內容會保留，但不計入球隊數據。之後可以恢復，接著記錄。' : '名單會保留，之後可以恢復。'}</p></Sheet>;
}
function DropSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`刪除對 ${g.opp} 的比賽？`} go="刪除比賽" red act={() => {
    // 不等伺服器回應，沒有訊號時也能刪；失敗時比賽會自動回到列表
    const { before, done } = ops.dropGame(db, s.who, g); ui.close(); if (location.hash.endsWith(`game-${g.id}`)) go('games');
    done.catch(e => { console.warn(e); ui.toast('沒有刪除成功，比賽還在。如果網站剛更新，請管理員先發布新的安全規則'); });
    setTimeout(() => ui.toast('已刪除比賽', () => { ops.undropGame(db, s.who, g.id, before).catch(e => ui.toast(say(e))); }), 80); // 換頁會清掉「復原」，等換完再顯示
  }}><p>{fmt(g.date)} {g.time}，{g.venue}</p><p style={{ marginTop: 8 }}>{g.live ? <b>這場已經有比賽記錄，刪除後會從球隊和球員數據中扣掉。</b> : '名單和守位會一起刪除。'}刪錯了可以到「更多」的「修改紀錄」還原。</p></Sheet>;
}

/* ---------- 名單：勾選、貼接龍、學長 ---------- */
const label = (p: Player) => `${p.no ? `#${p.no} ` : ''}${p.name}${p.type === 'guest' ? '（支援）' : ''}`;
const useAlive = () => (useS().players ?? []).filter(p => p.status === 'active');
function PickSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), alive = useAlive().filter(p => !g.roster.some(r => r.pid === p.id)), [on, set] = useState<string[]>([]);
  return <Sheet title="加入晚到的球員" go="加入名單" act={() => {
    const add = alive.filter(p => on.includes(p.id)).map(entry); if (!add.length) return ui.toast('請選球員');
    edit(g, c => ({ roster: addTo(c.roster, add) }), '加入晚到的球員'); joinLate(s.who, g, add, e => ui.toast(say(e))); ui.close();
  }}>{alive.length ? <Checks of={alive.map(p => [p.id, label(p)])} on={on} set={set} /> : <p className="note">現役球員都在名單上了。</p>}</Sheet>;
}
function GuestSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), all = useAlive(), old = all.filter(p => p.type === 'guest' && !g.roster.some(r => r.pid === p.id));
  const [on, set] = useState<string[]>([]), [name, setName] = useState(old.length ? '' : `支援學長 ${'ABCDEFGHIJ'[g.roster.filter(r => r.guest).length % 10]}`), [no, setNo] = useState('');
  return <Sheet title="加入支援學長" go="加入名單" act={async () => {
    const nm = name.trim(), add = old.filter(p => on.includes(p.id)).map(entry); if (!nm && !add.length) return ui.toast('請填稱呼');
    // 有名字的學長存成支援球員，公開畫面才能遮住名字；「支援學長 A」這種代號不用
    const same = all.find(p => p.name === nm && p.type === 'guest');
    if (same) add.push({ ...entry(same), no: no || same.no }); else if (/^支援/.test(nm)) add.push(guest(nm, no));
    else if (nm) add.push({ ...guest(nm, no), pid: await ops.addPlayer(db, s.who, { ...emptyPlayer, name: nm, no, school: '', type: 'guest' }) });
    edit(g, c => ({ roster: addTo(c.roster, add) }), '加入支援學長'); if (g.status === 'live') joinLate(s.who, g, add, e => ui.toast(say(e))); ui.close();
  }}><p>學長不用登錄，填個稱呼就好。填名字的話，下次可以直接選。</p>{old.length > 0 && <fieldset><legend>曾經來支援的學長</legend><Checks of={old.map(p => [p.id, p.name])} on={on} set={set} /></fieldset>}
    <Field label="稱呼"><input value={name} maxLength={10} onChange={e => setName(e.target.value)} /></Field><Field label="當天背號（選填）"><input inputMode="numeric" value={no} maxLength={3} onChange={e => setNo(e.target.value.replace(/\D/g, ''))} /></Field></Sheet>;
}

/* ---------- 球場 ---------- */
const XY = [[200, 218], [200, 312], [298, 212], [252, 156], [102, 212], [148, 156], [78, 98], [200, 58], [322, 98], [342, 292]];
export function FieldMap({ g, sel, pick }: { g: Game; sel?: string | null; pick?: (p: string) => void }) {
  const no = useNo();
  return <svg id="field" viewBox="0 0 400 352" role={pick ? 'group' : 'img'} aria-label={`守備位置圖：${POS.map(p => `${p} ${at(g, p)?.name ?? '未定'}`).join('，')}`}>
    <path d="M200 296 4 100Q200-84 396 100Z" fill="#3c8f55" /><path d="M200 296 52 148Q200 6 348 148Z" fill="#348449" /><path d="M200 312 92 204Q200 70 308 204Z" fill="#c4683c" /><path d="M200 278 146 224 200 170 254 224Z" fill="#3c8f55" />
    <circle cx="200" cy="224" r="15" fill="#c4683c" /><circle cx="200" cy="292" r="21" fill="#c4683c" /><path d="M200 292 6 98M200 292 394 98" stroke="#fff" strokeWidth="2.5" />
    {[[265, 227], [200, 162], [135, 227], [200, 290]].map(([x, y]) => <path key={x + y} d={`M${x} ${y - 6}l6 6-6 6-6-6z`} fill="#fff" />)}
    {SPOTS.map((p, i) => {
      const r = at(g, p), [x, y] = XY[i], on = sel === p; if (p === DH && !r && !pick) return null;
      const act = pick && { className: 'spot', role: 'button', tabIndex: 0, 'data-p': p, 'aria-label': `${p}，${r?.name ?? '未定'}`, onClick: () => pick(p), onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p); } } };
      return <g key={p} {...act}><circle className="hit" cx={x} cy={y + 7} r="32" fill="transparent" />
        <circle cx={x} cy={y} r={on ? 21 : 17} fill={on ? '#ffd84d' : r ? '#fff' : '#17603a'} stroke={on ? '#17201a' : '#fff'} strokeWidth="2" strokeDasharray={r || on ? undefined : '4 4'} />
        {r ? <text x={x} y={y + 6} textAnchor="middle" fontSize="16" className="num" fill="#17201a">{no(r)}</text> : pick && <text x={x} y={y + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill={on ? '#17201a' : '#fff'}>+</text>}
        <text x={x} y={y + 36} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff" stroke="#123d25" strokeWidth="4" paintOrder="stroke">{r ? [...r.name.replace(/\s/g, '')].slice(-5).join('') : p}</text></g>;
    })}</svg>;
}
/* 選人面板：先列還沒排的人，常守這個位置的排最前面 */
export function Tray({ g, sel, back, done, choose }: { g: Game; sel: string; back?: () => void; done: () => void; choose: (id: string) => void }) {
  const s = useS(), no = useNo(), cur = at(g, sel), fit = (r: Entry) => !!s.players?.find(p => p.id === r.pid)?.pos.includes(sel), live = g.status === 'live', end = useRef(done);
  const free = g.roster.filter(r => !r.pos).sort((a, b) => +fit(b) - +fit(a)), used = g.roster.filter(r => r.pos && r !== cur).sort((a, b) => SPOTS.indexOf(a.pos) - SPOTS.indexOf(b.pos));
  const card = (r: Entry) => <button key={r.id} onClick={() => choose(r.id)} className={r === cur ? 'cur' : fit(r) && !r.pos ? 'fit' : ''}><span>{no(r) && <span className="num">{no(r)} </span>}{r.name}</span>{r === cur ? <span className="dim">{live ? `現在守${sel}` : `現在守${sel}，點一下取消`}</span> : r.pos ? <span className="at">{r.pos}</span> : fit(r) ? <span className="dim">常守這裡</span> : r.guest && !r.name.includes('支援') ? <span className="dim">支援</span> : null}</button>;
  end.current = done;
  // 點選單和守位以外的任何地方就關閉。用 composedPath 是因為按下的按鈕可能已經從畫面移除；打開選單的那一下不算
  useEffect(() => {
    const t0 = performance.now(), f = (e: MouseEvent) => { if (e.timeStamp > t0 && !e.composedPath().some(x => x instanceof Element && x.matches('#tray, .spot, dialog, #toast'))) end.current(); };
    document.addEventListener('click', f); return () => document.removeEventListener('click', f);
  }, []);
  return <div id="tray" role="region" aria-label={`選擇${sel}`}><div className="row sp top"><h2>{sel}選誰？</h2><div className="row" style={{ flex: 'none' }}>{back && <button onClick={back}>復原</button>}<button className="go" onClick={done}>完成</button></div></div>
    {!g.roster.length && <p>名單還沒有人，請先到「選人」加入。</p>}
    {cur && <div className="cand one">{card(cur)}</div>}
    {free.length > 0 && <><h3>{live ? '在場下' : '還沒排'}（{free.length}）</h3><div className="cand">{free.map(card)}</div></>}
    {used.length > 0 && <><h3>{live ? '在場上' : '已排守位'}（{used.length}）<span className="dim">{cur ? `點了會和${cur.name}互換` : `點了會改守${sel}`}</span></h3><div className="cand used">{used.map(card)}</div></>}</div>;
}

/* ---------- 棒次拖拉 ---------- */
function Lineup({ g, ed }: { g: Game; ed: boolean }) {
  const s = useS(), no = useNo(), ui = useUi(), edit = useChange(), ul = useRef<HTMLUListElement>(null);
  const to = (id: string, i: number) => { const n = g.roster.find(r => r.id === id)!.name; edit(g, c => ({ roster: move(c.roster, id, i) }), '調整棒次'); ui.toast(`${n}改為第 ${i + 1} 棒`); };
  // 拖拉時不讓瀏覽器當成捲動，否則放開後的下一次點擊會被吃掉
  useEffect(() => { const u = ul.current!, f = (e: TouchEvent) => { if ((e.target as Element).closest('.grip')) e.preventDefault(); }; u.addEventListener('touchstart', f, { passive: false }); return () => u.removeEventListener('touchstart', f); }, []);
  const down = (e: RPointer<HTMLButtonElement>, id: string) => {
    if (e.button || document.body.classList.contains('dragging')) return;
    e.preventDefault(); const h = e.currentTarget, pid = e.pointerId; h.setPointerCapture(pid);
    const li = h.closest<HTMLElement>('.lu')!, L = [...ul.current!.querySelectorAll<HTMLElement>('.lu')], from = L.indexOf(li), box = L.map(x => { const b = x.getBoundingClientRect(); return { mid: b.top + b.height / 2, h: b.height }; }), y0 = e.clientY, s0 = scrollY;
    let y = y0, dest = from, raf = 0;
    document.body.classList.add('dragging'); li.classList.add('held');
    const draw = () => {
      const low = box[0].mid - box[from].mid, high = box.at(-1)!.mid - box[from].mid, dy = Math.max(low - 12, Math.min(high + 12, y - y0 + scrollY - s0)), c = box[from].mid + dy;
      dest = from; while (dest > 0 && c < (box[dest - 1].mid + box[dest].mid) / 2) dest--;
      if (dest === from) while (dest < L.length - 1 && c > (box[dest + 1].mid + box[dest].mid) / 2) dest++;
      li.style.transform = `translateY(${dy}px)`;
      L.forEach((x, i) => { const k = i === from ? dest : i > from && i <= dest ? i - 1 : i < from && i >= dest ? i + 1 : i; if (i !== from) x.style.transform = k === i ? '' : `translateY(${(k - i) * box[from].h}px)`; x.firstElementChild!.firstChild!.nodeValue = String(k + 1); });
    };
    const tick = () => { const top = 90, bot = innerHeight - 150, v = y === y0 ? 0 : y < top ? (y - top) / 6 : y > bot ? (y - bot) / 6 : 0; if (v) { scrollBy(0, Math.max(-14, Math.min(14, v))); draw(); } raf = requestAnimationFrame(tick); };
    const mv = (ev: PointerEvent) => { if (ev.pointerId === pid) { y = ev.clientY; draw(); } };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      cancelAnimationFrame(raf); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', end); h.removeEventListener('pointercancel', end);
      document.body.classList.remove('dragging'); li.classList.remove('held'); L.forEach((x, i) => { x.style.transform = ''; x.firstElementChild!.firstChild!.nodeValue = String(i + 1); });
      if (ev.type === 'pointerup' && dest !== from) flushSync(() => to(id, dest));
    };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end); raf = requestAnimationFrame(tick);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>, id: string, i: number) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); if (g.roster[i + d]) { const b = e.currentTarget; flushSync(() => to(id, i + d)); b.focus(); } };
  return <ul ref={ul}>{g.roster.map((r, i) => <li key={r.id} className="lu"><span className="num">{String(i + 1)}</span>
    <span><b>{r.name}</b> <span className="num">{no(r) && `#${no(r)}`}</span> {r.guest && <span className="tag">支援</span>} {r.pid && s.kids.includes(r.pid) && <span className="tag ok">我的小孩</span>}<br /><span className="dim">{r.pos || '未排守位'}</span></span>
    {ed && <span className="mv"><button className="grip" aria-label={`${r.name}，第 ${i + 1} 棒。拖曳或按上下鍵調整`} onPointerDown={e => down(e, r.id)} onKeyDown={e => key(e, r.id, i)}><svg viewBox="0 0 22 16" aria-hidden="true"><path d="M1 2h20M1 8h20M1 14h20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg></button></span>}</li>)}
    {!g.roster.length && <li className="dim">還沒有人。{ed ? '請先到第一步選人。' : '等教練設定名單。'}</li>}</ul>;
}

/* ---------- 頁面 ---------- */
const white = { background: '#fff', color: '#14331f' };
export const Badge = ({ g, light }: { g: Game; light?: boolean }) => <><span className={`tag ${g.status === 'set' || g.status === 'live' ? 'ok' : g.status === 'cancel' ? 'warn' : ''}`} style={light ? white : undefined}>{STATUS[g.status]}</span>{g.moved && g.status === 'draft' && <> <span className="tag warn" style={light ? white : undefined}>{g.lg ? '賽程已變更' : '已延期'}，待確認</span></>}</>;

const ours = (g: Game) => g.live?.sum ? `${sum(g.live.sum.us)}：${sum(g.live.sum.them)}` : '';
export function GamesPage() {
  const s = useS(), ui = useUi();
  if (!s.games || !s.players) return <p className="loading">讀取中…</p>;
  const { up, old } = split(s.games), next = front(s.games);
  const li = (g: Game) => { const tip = todo(g, s.isStaff), end = scoreOf(g); return <li key={g.id} className={s.isStaff && ops.canDrop(g) ? 'own' : ''}><button className="item" onClick={() => { go(`game-${g.id}`); }}><span className="num">{fmt(g.date).split('（')[0]}<br />（{fmt(g.date).split('（')[1]}</span><span><b>對 {g.opp}</b><br /><span className="dim">{g.time}，{g.venue}{g.roster.length > 0 && `，${g.roster.length} 人`}</span>{s.isStaff && s.league.gone.includes(g.id) && <><br /><span className="tag warn">聯盟賽程已沒有這場</span></>}</span>{end ? <span className="res"><span className="num">{end.us}：{end.them}</span> <b className={end.us > end.them ? 'win' : ''}>{end.us > end.them ? '勝' : end.us < end.them ? '敗' : '和'}</b></span> : <span>{tip ? <span className={`tag ${tip.c}`}>{tip.t}</span> : <Badge g={g} />}</span>}</button>{s.isStaff && ops.canDrop(g) && <button className="bin" aria-label={`刪除 ${fmt(g.date)} 對 ${g.opp}`} onClick={() => ui.open(<DropSheet g={g} />)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}</li>; };
  return <>{next ? <NextGame g={next} /> : <div className="hero"><div className="in"><div><h1>還沒有下一場比賽</h1></div></div></div>}
    <div className="in"><section><div className="row sp"><h2>接下來的比賽</h2>{s.isStaff && <button className="go" onClick={() => ui.open(<GameSheet />)}>建立比賽</button>}</div><LeagueNote /><ul>{up.map(li)}{!up.length && <li className="dim">目前沒有</li>}</ul></section>
      {old.length > 0 && <section><h2>過去和取消的比賽</h2><ul>{old.map(li)}</ul></section>}</div></>;
}
/** 單場比賽頁最上面，給不能排名單的人看 */
function Hero({ g }: { g: Game }) {
  const s = useS(), L = useLive(g.status === 'live' ? g : null), m = L ? { ...g, roster: g.roster.map(r => ({ ...r, pos: L.p.pos[r.id] ?? '' })) } : g, field = m.roster.some(r => r.pos);
  return <div className="hero"><div className={field ? 'in' : 'in solo'}><div><h1>對 {g.opp}</h1>{result(g) && <p className="num big">{result(g)}</p>}{s.isStaff && s.league.gone.includes(g.id) && <p>聯盟賽程上已經沒有這場，請確認後延期或取消。</p>}
    <dl><dt>時間</dt><dd>{fmt(g.date)} {g.time}{g.meet && `，${g.meet} 集合`}</dd><dt>地點</dt><dd>{g.venue}</dd><dt>類型</dt><dd>{g.type}，限時 {g.mins} 分鐘</dd><dt>主客</dt><dd>{g.side}</dd>{g.note && <><dt>備註</dt><dd>{g.note}</dd></>}</dl>
    {L ? <p><span className="num big">{sum(L.p.us)} : {sum(L.p.them)}</span>　{halfName(L.p)}</p> : g.live?.sum ? <p><span className="num big">{ours(g)}</span>　我們記錄的比分</p> : g.status === 'done' ? (g.roster.length > 0 && <p>{g.roster.length} 人出賽</p>) : <p><span className="num big">{g.roster.length}</span> / {g.need} 人　{short(g)}</p>}<div className="row" style={{ marginTop: 14 }}><Badge g={g} light /></div>
    <div className="row" style={{ marginTop: 14 }}>{g.status === 'live' && s.inTeam && <button onClick={() => { go(`live-${g.id}`); }}>進入比賽記錄</button>}<ResultButton g={g} /><GameButtons g={g} /></div></div>
    {field && <div><FieldMap g={m} /></div>}</div></div>;
}
/** 少用或不能按錯的動作收在這裡 */
function MenuSheet({ g }: { g: Game }) {
  const ui = useUi(), edit = useChange(), set = canSet(g, true);
  return <Sheet title={`對 ${g.opp}`}><div className="menu">{canCal(g) && <button type="button" onClick={() => ui.open(<CalSheet g={g} />)}>加入行事曆</button>}
    {set && <><button type="button" onClick={() => ui.open(<GameSheet g={g} />)}>修改比賽資訊</button><button type="button" onClick={() => ui.open(<PostponeSheet g={g} />)}>延期</button></>}
    {g.status === 'set' && <button type="button" onClick={() => { edit(g, { status: 'done' }, '比賽結束'); ui.close(); }}>不記錄，標示結束</button>}
    <button type="button" className="red" onClick={() => ui.open(<CancelSheet g={g} />)}>取消比賽</button>{ops.canDrop(g) && <button type="button" className="red" onClick={() => ui.open(<DropSheet g={g} />)}>刪除比賽</button>}</div></Sheet>;
}
const Menu = ({ g }: { g: Game }) => { const ui = useUi(); return <button className="ghost dots3" aria-label="更多操作" onClick={() => ui.open(<MenuSheet g={g} />)}>⋯</button>; };
export function ShareButton({ g, className }: { g: Game; className?: string }) {
  const ui = useUi();
  return <button className={className} onClick={() => ui.open(<Sheet title="貼到 LINE 群"><CopyBox rows={5} label="訊息內容" text={shareText(g, share(`game-${g.id}`))} /><p className="dim" style={{ marginTop: 8 }}>點連結就能直接看，不用登入，名字會遮住一個字。</p></Sheet>)}>複製給 LINE 群</button>;
}
const canCal = (g: Game) => (g.status === 'draft' || g.status === 'set') && !g.moved && stage(g).days >= 0;
function CalSheet({ g }: { g: Game }) {
  const s = useS(), c = calInfo(g, s.team?.name ?? '', share(`game-${g.id}`)), apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent), [file, setFile] = useState('');
  const text = icsOf(c, `${s.who.tid}-${g.id}`, new Date(Math.floor(Date.now() / 6e4) * 6e4)); useEffect(() => { const u = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' })); setFile(u); return () => URL.revokeObjectURL(u); }, [text]);
  // iPhone 直接開啟檔案會出現「加入行事曆」；其他裝置先下載再打開
  const one = [<a key="a" className={`btn${apple ? ' go' : ''}`} href={file || undefined} {...(!apple && { download: 'game.ics' })}>{apple ? '加入 iPhone 行事曆' : '下載行事曆檔'}</a>, <a key="g" className={`btn${apple ? '' : ' go'}`} href={googleUrl(c)} target="_blank" rel="noopener noreferrer">加入 Google 日曆</a>];
  return <Sheet title="加入行事曆"><p style={{ marginTop: 8 }}><b>{c.title}</b><br />{fmt(g.date)} {g.meet ? `${g.meet} 集合，${g.time} 開打` : `${g.time} 開打`}<br />{g.venue}</p><div className="menu">{apple ? one : one.reverse()}</div><p className="dim" style={{ marginTop: 10 }}>比賽改時間時，行事曆不會跟著改，請再加一次。</p></Sheet>;
}
export function CalButton({ g }: { g: Game }) { const ui = useUi(); return canCal(g) ? <button className="ghost" onClick={() => ui.open(<CalSheet g={g} />)}>加入行事曆</button> : null; }
function GameButtons({ g }: { g: Game }) {
  const s = useS(), edit = useChange(), share = (g.status === 'set' || g.status === 'live') && <ShareButton g={g} />;
  const to = (status: Game['status'], what: string, x: Partial<GameData> = {}) => edit(g, { status, ...x }, what);
  if (!s.isStaff) return <>{share}<CalButton g={g} /></>;
  if (g.status === 'live') return <>{share}<Menu g={g} /></>;
  // 記錄過的比賽恢復後接著記，不能重新開始，否則舊紀錄會混進來
  if (g.status === 'cancel') return <button onClick={() => g.live ? to('live', '恢復比賽', { live: { ...g.live, end: null } }) : to('draft', '恢復比賽')}>恢復這場比賽</button>;
  if (g.live) return <><button className="ghost" onClick={() => { to('live', '繼續記錄', { live: { ...g.live!, end: null } }); go(`live-${g.id}`); }}>繼續記錄</button><Menu g={g} /></>;
  return <button className="ghost" onClick={() => to('set', '改回名單確定')}>改回名單確定</button>;
}

/* ---------- 教練排名單：選人 → 守位和棒次 → 確定並分享 ---------- */
const STEPS = ['選人', '守位棒次', '確定分享'];
function PickStep({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), team = useAlive().filter(p => p.type === 'team'), more = g.roster.filter(r => !team.some(p => p.id === r.pid)), last = g.roster.length ? null : lastLineup(g, s.games ?? [], s.players ?? []), left = team.filter(p => !g.roster.some(r => r.pid === p.id));
  const now = useRef(g); now.current = g;
  const drop = (r: Entry) => {
    const i = g.roster.findIndex(x => x.id === r.id); edit(g, c => ({ roster: c.roster.filter(x => x.id !== r.id) }), `移除 ${r.name}`);
    // 復原時放回原本的棒次；守位若已經換人守，就不搶回來
    ui.toast(`已移除 ${r.name}`, () => edit(now.current, c => { const roster = c.roster.filter(x => x.id !== r.id), taken = !!r.pos && roster.some(x => x.pos === r.pos); roster.splice(i, 0, taken ? { ...r, pos: '' } : r); return { roster }; }, `復原 ${r.name}`));
  };
  // 守位和棒次會一起清掉，所以要能整份復原；這段時間別人加的人也要留著
  const clear = () => { const old = g.roster; edit(g, { roster: [] }, '全部取消名單'); ui.toast(`已取消 ${old.length} 人`, () => edit(now.current, c => ({ roster: addTo(old, c.roster) }), '復原名單')); };
  const chip = (key: string, text: string, r: Entry | undefined, add: () => void) => <label key={key}><input type="checkbox" checked={!!r} onChange={() => r ? drop(r) : add()} /><span>{text}</span></label>;
  return <section><h2>誰會到？</h2>
    {last && <div className="note"><b>和上一場差不多？</b>帶入 {fmt(last.game.date)} 對 {last.game.opp} 的 {last.roster.length} 人，連守位和棒次一起。<div className="row" style={{ marginTop: 10 }}><button className="go" onClick={() => { edit(g, c => ({ roster: addTo(c.roster, last.roster) }), '沿用上一場名單'); ui.toast('已帶入，再點一下不能來的人就會移除'); }}>沿用上一場名單</button></div></div>}
    <div className="row" style={{ marginTop: 12 }}><button onClick={() => ui.open(<PasteSheet g={g} />)}>貼上名單</button><button onClick={() => ui.open(<GuestSheet g={g} />)}>加入學長</button></div>
    {(team.length > 0 || g.roster.length > 0) && <div className="row sp" style={{ marginTop: 14 }}><p><b>已選 {g.roster.length} 人</b><br /><span className="dim">點名字加入，再點一次移除。</span></p>
      <div className="row"><button disabled={!left.length} onClick={() => edit(g, c => ({ roster: addTo(c.roster, left.map(entry)) }), '全選名單')}>全選</button><button disabled={!g.roster.length} onClick={clear}>全取消</button></div></div>}
    <div className="chips who">{team.map(p => chip(p.id, `${p.no ? `#${p.no} ` : ''}${p.name}`, g.roster.find(r => r.pid === p.id), () => edit(g, c => ({ roster: addTo(c.roster, [entry(p)]) }), '勾選名單')))}{more.map(r => chip(r.id, `${r.name}${r.guest ? '（支援）' : ''}`, r, () => {}))}</div>
    {!team.length && <p className="note">還沒有現役球員。用「貼上名單」就會一起建立。</p>}</section>;
}
function CheckStep({ g }: { g: Game }) {
  const s = useS(), free = holes(g), lack = g.need - g.roster.length, now = ['gather', 'past'].includes(stage(g).at), warn = [lack > 0 && `還差 ${lack} 人`, now && !lined(g) && `還沒排守位：${free.join('、')}`].filter(Boolean);
  return <><section><h2>{g.status === 'set' ? '名單已確定' : '最後確認'}</h2>{warn.length ? <div className="note">{warn.map(t => <p key={String(t)}><b>{t}</b></p>)}<p className="dim">仍然可以先確定，之後再改。</p></div> : <p>{free.length ? '人數足夠。' : '人數和守位都齊了。'}</p>}{!now && free.length > 0 && <p className="dim" style={{ marginTop: 6 }}>還有 {free.length} 個守位沒排，當天集合後再排也可以。</p>}
    {g.status === 'set' && <p style={{ marginTop: 6 }}>名單還可以改，改了會直接更新，不用重新確定。</p>}<Lineup g={g} ed={false} /></section>{g.status === 'set' && s.inTeam && <Claims g={g} />}</>;
}
function Planner({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), [step, setStep] = useState(() => !g.roster.length ? 0 : stage(g).at === 'gather' ? (lined(g) ? 2 : 1) : g.status === 'set' || g.roster.length >= g.need ? 2 : 0), [sel, setSel] = useState<string | null>(null), [undo, setUndo] = useState<{ sel: string; roster: Entry[] }[]>([]), open = step === 1 && sel !== null;
  const end = () => { setSel(null); setUndo([]); }, turn = (i: number) => { end(); setStep(i); scrollTo(0, 0); };
  useEffect(() => { document.body.classList.toggle('picking', open); return () => document.body.classList.remove('picking'); }, [open]);
  // 換到下一個守位時，球場也要看得到，不能被選單蓋住
  useEffect(() => { if (open && innerWidth < 800) document.getElementById('field')?.scrollIntoView({ block: 'start' }); }, [open, sel]);
  useEffect(() => { if (!open) return; const f = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') end(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [open]);
  const choose = (rid: string) => {
    const x = assign(g.roster, rid, sel!); setUndo([...undo, { sel: sel!, roster: g.roster }]);
    edit(g, { roster: x.roster }, '排守備位置'); if (x.next === null) end(); else setSel(x.next); if (x.say) ui.toast(x.say);
  };
  const back = () => { const x = undo.at(-1)!; setUndo(undo.slice(0, -1)); setSel(x.sel); edit(g, { roster: x.roster }, '排守備位置'); };
  const sub = [`${g.roster.length} / ${g.need} 人`, `${POS.length - holes(g).length} / ${POS.length} 位`, STATUS[g.status]];
  return <><div className="hero slim"><div className="in solo"><div><div className="row sp" style={{ flexWrap: 'nowrap' }}><h1>對 {g.opp}</h1><Menu g={g} /></div>
    <p style={{ marginTop: 8 }}><b>{fmt(g.date)} {g.time}</b>{g.meet && `，${g.meet} 集合`}</p><p>{g.venue}，{g.type}，限時 {g.mins} 分鐘{g.side !== SIDES[0] && `，${g.side}`}</p>{g.note && <p>{g.note}</p>}{g.moved && g.status === 'draft' && <p style={{ marginTop: 8 }}><Badge g={g} light /></p>}{s.league.gone.includes(g.id) && <p>聯盟賽程上已經沒有這場，請確認後延期或取消。</p>}</div></div></div>
    <div className="steps" role="group" aria-label="排名單的步驟"><div className="in">{STEPS.map((t, i) => <button key={t} aria-current={i === step ? 'step' : undefined} onClick={() => turn(i)}><b>{i + 1} {t}</b><span className="num">{sub[i]}</span></button>)}</div></div>
    {step === 1 ? <div className="in plan"><div className="hero turf"><FieldMap g={g} sel={sel} pick={p => p === sel ? end() : setSel(p)} /><p>{open ? '點空白的地方就能關閉選單' : '點球場上的位置，選誰來守'}</p></div><section><h2>棒次</h2><p className="dim">按住右邊的三條線，上下拖拉調整。</p><Lineup g={g} ed /></section></div>
      : <div className="in">{step ? <CheckStep g={g} /> : <PickStep g={g} />}</div>}
    <div className="bar2"><div className="in">{step < 2 ? <button className="go" disabled={!g.roster.length} onClick={() => turn(step + 1)}>{step ? '下一步：確定名單' : '下一步：排守位和棒次'}</button>
      : g.status === 'draft' ? <button className="go" disabled={!g.roster.length} onClick={() => { edit(g, { status: 'set', moved: false }, '確定名單'); ui.toast('名單已確定，可以分享到 LINE 群'); }}>確定名單</button>
      : <><ShareButton g={g} /><button className="go" onClick={() => ui.open(<StartSheet g={g} />)}>開始比賽</button></>}</div></div>
    {open && <Tray g={g} sel={sel} back={undo.length ? back : undefined} done={end} choose={choose} />}</>;
}
const LiveBox = ({ g, top }: { g: Game; top?: ReactNode }) => { const L = useLive(g); return L ? <BoxView g={g} L={L} top={top} /> : <p className="loading">讀取中…</p>; };
/** 比賽結束後：先看比分、各局、亮點和成績，守位和名單收在最後 */
function DonePage({ g }: { g: Game }) {
  const s = useS(), sc = scoreOf(g), tops = g.live?.sum ? topsOf(g, s.players!) : [], field = g.roster.some(r => r.pos), own = ours(g), lg = !!result(g);
  return <><div className="hero"><div className="in solo"><div><h1>對 {g.opp}</h1><p style={{ marginTop: 6 }}>{fmt(g.date)} {g.time}，{g.venue}</p>
    {sc ? <><p className="final"><span className="num">{sc.us}：{sc.them}</span><b className={sc.us > sc.them ? 'win' : ''}>{sc.us > sc.them ? '勝' : sc.us < sc.them ? '敗' : '和'}</b></p><p className="dim">{lg ? '聯盟公布的比分' : '我們記錄的比分'}{lg && own && own !== `${sc.us}：${sc.them}` && `，我們記錄的是 ${own}`}</p></> : <p style={{ marginTop: 10 }}>已結束，沒有比分。</p>}
    <div className="row" style={{ marginTop: 16 }}><ResultButton g={g} /><GameButtons g={g} /></div></div></div></div>
    <div className="in">{g.live && <LiveBox g={g} top={tops.length > 0 && <section><h2>這場的亮點</h2><ul>{tops.map((r, i) => <li key={i} className="top3"><b>{r.name}</b><span>{r.line}</span></li>)}</ul></section>} />}
      {g.roster.length > 0 && <section><details open={!g.live}><summary>{field ? '開賽名單和守位' : '出賽名單'}（{g.roster.length} 人）</summary>{field && <div className="hero turf" style={{ marginTop: 12 }}><FieldMap g={g} /></div>}<Lineup g={g} ed={false} /></details></section>}
      <section><h2>比賽資訊</h2><p>{[g.type, g.side !== '未定' && g.side, `限時 ${g.mins} 分鐘`, g.meet && `${g.meet} 集合`].filter(Boolean).join('，')}</p>{g.note && <p style={{ marginTop: 6 }}>備註：{g.note}</p>}</section></div></>;
}
export function GamePage({ id }: { id: string }) {
  const s = useS(), ui = useUi(), g = s.games?.find(x => x.id === id);
  if (!s.games || !s.players) return <p className="loading">讀取中…</p>;
  if (!g) return <div className="in"><section><h2>找不到這場比賽</h2><p><a href={url('games')}>回到所有比賽</a></p></section></div>;
  if (canSet(g, s.isStaff)) return <Planner g={g} />;
  if (g.status === 'done') return <DonePage g={g} />;
  return <><Hero g={g} /><div className="in"><section><div className="row sp"><h2>出賽名單</h2>{g.status === 'live' && s.isStaff && <div className="row"><button onClick={() => ui.open(<PickSheet g={g} />)}>加入晚到的球員</button><button onClick={() => ui.open(<GuestSheet g={g} />)}>加入學長</button></div>}</div>
    <p className="dim" style={{ marginTop: 6 }}>{g.live ? '這是開賽時的名單，換人請看下方的記錄。' : '排列順序就是棒次。'}</p><Lineup g={g} ed={false} /></section>{(g.status === 'set' || g.status === 'live') && s.inTeam && <Claims g={g} />}{g.live && <LiveBox g={g} />}</div></>;
}
