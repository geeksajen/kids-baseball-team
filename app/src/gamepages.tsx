import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer } from 'react';
import { flushSync } from 'react-dom';
import { db } from './firebase';
import { addTo, assign, at, clock, day, DH, entry, fmt, guest, move, readChain, readNotice, shareText, short, SIDES, split, SPOTS, STATUS, toM, toT, TYPES, weekend, type Line } from './games';
import { emptyPlayer, POS, type Entry, type Game, type GameData, type GameForm, type Player } from './model';
import { result } from './league';
import { LeagueNote } from './leagueui';
import * as ops from './ops';
import { base } from './players';
import { BoxView, Claims, joinLate, StartSheet, useLive } from './livepage';
import { halfName, sum } from './play';
import { change, useS } from './session';
import { CopyBox, Field, Pick, say, Sheet, useUi } from './ui';

const useChange = () => { const s = useS(), ui = useUi(); return (g: Game, x: Partial<GameData> | ((g: Game) => Partial<GameData>), what: string) => change(s.who, g, x, what, e => ui.toast(say(e))); };
export const useChangeGame = useChange;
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

function GameSheet({ g }: { g?: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), [w, setW] = useState<When>(g ? { date: g.date, time: g.time, lead: leadOf(g) } : { date: '', time: '', lead: 45 });
  const [f, setF] = useState({ opp: g?.opp ?? '', venue: g?.venue ?? '', type: g?.type ?? TYPES[0], side: g?.side ?? SIDES[0], mins: String(g?.mins ?? s.team!.mins), need: String(g?.need ?? s.team!.need), note: g?.note ?? '' }), [ann, setAnn] = useState('');
  const up = (x: Partial<typeof f>) => setF({ ...f, ...x }), n = (v: string) => +v.replace(/\D/g, '');
  const fill = () => {
    const r = readNotice(ann); setW({ date: r.date ?? w.date, time: r.time ?? w.time, lead: r.meet ? toM(r.time!) - toM(r.meet) : w.lead }); up({ opp: r.opp ?? f.opp, venue: r.venue ?? f.venue });
    ui.toast(Object.keys(r).length ? '已帶入，請確認日期和年份' : '看不出比賽資訊，請直接填寫');
  };
  return <Sheet title={g ? '修改比賽' : '建立比賽'} go={g ? '儲存' : '建立比賽'} act={() => {
    const x: GameForm = { date: w.date, time: w.time, meet: meetOf(w), opp: f.opp.trim(), venue: f.venue.trim(), type: f.type, side: f.side, mins: n(f.mins), need: n(f.need), note: f.note.trim() };
    const bad = !x.date ? '請選日期' : !x.time ? '請選比賽時間' : !x.opp ? '請填對手' : !x.venue ? '請填地點' : !(x.mins >= 10 && x.mins <= 300) ? '限時請填 10 到 300 分鐘' : !(x.need >= 1 && x.need <= 30) ? '人數請填 1 到 30' : '';
    if (bad) return ui.toast(bad);
    if (g) { edit(g, x, '修改比賽'); ui.close(); return ui.toast('已儲存'); }
    const { id, done } = ops.addGame(db, s.who, x, s.oldLive);
    done.catch(e => ui.toast(say(e))); location.hash = `game-${id}`; ui.close(); ui.toast('比賽已建立，接著設定名單');
  }}>
    {!g && <><Field label="貼上教練公告，自動帶入（可略過）"><textarea rows={2} value={ann} onChange={e => setAnn(e.target.value)} placeholder="1/1 11:00 vs 藍鯨隊 在社區棒球場" /></Field><div className="row" style={{ marginTop: 8 }}><button type="button" onClick={fill}>帶入欄位</button></div></>}
    <WhenPick v={w} set={x => setW({ ...w, ...x })} mins={n(f.mins) || 90} />
    <Field label="對手"><input value={f.opp} maxLength={20} onChange={e => up({ opp: e.target.value })} /></Field><Field label="地點"><input value={f.venue} maxLength={30} onChange={e => up({ venue: e.target.value })} /></Field>
    <div className="two"><Field label="類型"><Pick v={f.type} set={v => up({ type: v })} of={TYPES} /></Field><Field label="主客場"><Pick v={f.side} set={v => up({ side: v })} of={SIDES} /></Field>
      <Field label="限時（分鐘）"><input inputMode="numeric" value={f.mins} maxLength={3} onChange={e => up({ mins: e.target.value })} /></Field><Field label="需要人數"><input inputMode="numeric" value={f.need} maxLength={2} onChange={e => up({ need: e.target.value })} /></Field></div>
    <Field label="備註（選填）"><input value={f.note} maxLength={60} onChange={e => up({ note: e.target.value })} /></Field></Sheet>;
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

/* ---------- 名單：勾選、貼接龍、學長 ---------- */
const label = (p: Player) => `${p.no ? `#${p.no} ` : ''}${p.name}${p.type === 'guest' ? '（支援）' : ''}`;
function Checks({ of, on, set }: { of: [string, string][]; on: string[]; set: (v: string[]) => void }) {
  return <div className="chips">{of.map(([v, t]) => <label key={v}><input type="checkbox" checked={on.includes(v)} onChange={e => set(e.target.checked ? [...on, v] : on.filter(x => x !== v))} /><span>{t}</span></label>)}</div>;
}
const useAlive = () => (useS().players ?? []).filter(p => p.status === 'active');
function PickSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), live = g.status === 'live', alive = useAlive().filter(p => !live || !g.roster.some(r => r.pid === p.id)), [on, set] = useState(g.roster.flatMap(r => r.pid ?? []));
  if (live) return <Sheet title="加入晚到的球員" go="加入名單" act={() => {
    const add = alive.filter(p => on.includes(p.id)).map(entry); if (!add.length) return ui.toast('請選球員');
    edit(g, c => ({ roster: addTo(c.roster, add) }), '加入晚到的球員'); joinLate(s.who, g, add, e => ui.toast(say(e))); ui.close();
  }}>{alive.length ? <Checks of={alive.map(p => [p.id, label(p)])} on={on} set={set} /> : <p className="note">現役球員都在名單上了。</p>}</Sheet>;
  return <Sheet title="勾選球員" go="更新名單" act={() => {
    edit(g, c => ({ roster: addTo(c.roster.filter(r => !alive.some(p => p.id === r.pid) || on.includes(r.pid!)), alive.filter(p => on.includes(p.id)).map(entry)) }), '勾選名單'); ui.close();
  }}><p className="dim">取消勾選會從名單移除。</p>{alive.length ? <Checks of={alive.map(p => [p.id, label(p)])} on={on} set={set} /> : <p className="note">還沒有現役球員，請先到「球員」新增或請家長登錄。</p>}</Sheet>;
}
function PasteSheet({ g, text = '' }: { g: Game; text?: string }) {
  const ui = useUi(), players = useS().players ?? [], [t, set] = useState(text);
  return <Sheet title="貼上接龍" go="比對球員" act={async () => {
    if (!t.trim()) return ui.toast('請先貼上接龍文字');
    ui.open(<MatchSheet g={g} text={t} lines={readChain(t, players, await ops.aliases(db))} />);
  }}><p className="dim">從 LINE 複製整段接龍貼進來。系統不會保存這段文字。</p><Field label="接龍文字"><textarea rows={8} value={t} onChange={e => set(e.target.value)} placeholder={'1. 小恩\n2. 哲爸 +1'} /></Field></Sheet>;
}
const GUEST = 'guest', TAG = { ok: ['已對上', 'ok'], ask: ['需要選擇', 'warn'], skip: ['略過', ''] } as const;
function MatchSheet({ g, lines, text }: { g: Game; lines: Line[]; text: string }) {
  const s = useS(), ui = useUi(), edit = useChange(), alive = useAlive(), [sel, setSel] = useState(lines.map(l => l.ids));
  return <Sheet title="確認比對結果" go="加入名單" act={() => {
    const learn: Record<string, string[]> = {}, add: Entry[] = [];
    lines.forEach((l, i) => {
      const ids = sel[i].filter(v => v !== GUEST); if (l.key && ids.length && ids.join() !== l.ids.join()) learn[l.key] = ids;
      sel[i].forEach(v => { const p = alive.find(x => x.id === v); if (v === GUEST) add.push(guest((l.key || '支援學長').slice(0, 12))); else if (p) add.push(entry(p)); });
    });
    const n = addTo(g.roster, add).length - g.roster.length;
    if (n) edit(g, c => ({ roster: addTo(c.roster, add) }), '貼上接龍');
    if (Object.keys(learn).length) ops.learnAlias(db, learn).catch(e => ui.toast(say(e)));
    ui.close(); ui.toast(n ? `已加入 ${n} 人` : '沒有新的人需要加入');
  }}><p className="dim">手動選過的稱呼會記住，下次自動對上。沒有選人的列會略過。</p><ul>{lines.map((l, i) => <li key={i}><div className="row sp"><b className="raw">{l.raw}</b><span className={`tag ${TAG[l.st][1]}`}>{TAG[l.st][0]}</span></div>
    <p className="dim">{l.ids.map(k => `${s.players!.find(p => p.id === k)!.name}${g.roster.some(r => r.pid === k) ? '（已在名單）' : ''}`).join('、') || l.why || '找不到對應的球員'}</p>
    <details open={l.st === 'ask'}><summary>{l.st === 'ask' ? '選擇球員，可複選' : '更改'}</summary><Checks of={[...alive.map(p => [p.id, p.name] as [string, string]), [GUEST, '加為支援學長']]} on={sel[i]} set={v => setSel(sel.map((x, k) => k === i ? v : x))} /></details></li>)}</ul>
    <button type="button" onClick={() => ui.open(<PasteSheet g={g} text={text} />)}>重貼</button></Sheet>;
}
function GuestSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange(), old = useAlive().filter(p => p.type === 'guest' && !g.roster.some(r => r.pid === p.id));
  const [on, set] = useState<string[]>([]), [name, setName] = useState(old.length ? '' : `支援學長 ${'ABCDEFGHIJ'[g.roster.filter(r => r.guest).length % 10]}`), [no, setNo] = useState(''), [keep, setKeep] = useState(false);
  return <Sheet title="加入支援學長" go="加入名單" act={async () => {
    const nm = name.trim(), add = old.filter(p => on.includes(p.id)).map(entry); if (!nm && !add.length) return ui.toast('請填稱呼');
    if (nm && !keep) add.push(guest(nm, no));
    if (nm && keep) {
      if (nm.length > 10) return ui.toast('加到球員名單時，稱呼最多 10 個字');
      const { id } = await ops.addPlayer(db, s.who, { ...emptyPlayer, name: nm, no, school: '', type: 'guest' }, false); add.push({ ...guest(nm, no), pid: id });
    }
    edit(g, c => ({ roster: addTo(c.roster, add) }), '加入支援學長'); if (g.status === 'live') joinLate(s.who, g, add, e => ui.toast(say(e))); ui.close();
  }}><p>學長不用登錄，填個稱呼就好。</p>{old.length > 0 && <fieldset><legend>曾經來支援的學長</legend><Checks of={old.map(p => [p.id, p.name])} on={on} set={set} /></fieldset>}
    <Field label="稱呼"><input value={name} maxLength={12} onChange={e => setName(e.target.value)} /></Field><Field label="當天背號（選填）"><input inputMode="numeric" value={no} maxLength={3} onChange={e => setNo(e.target.value.replace(/\D/g, ''))} /></Field>
    <div className="chips"><label><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /><span>之後還會來，加到球員名單</span></label></div></Sheet>;
}

/* ---------- 球場 ---------- */
const XY = [[200, 218], [200, 312], [298, 212], [252, 156], [102, 212], [148, 156], [78, 98], [200, 58], [322, 98], [342, 292]];
export function FieldMap({ g, sel, pick }: { g: Game; sel?: string | null; pick?: (p: string) => void }) {
  return <svg id="field" viewBox="0 0 400 352" role={pick ? 'group' : 'img'} aria-label={`守備位置圖：${POS.map(p => `${p} ${at(g, p)?.name ?? '未定'}`).join('，')}`}>
    <path d="M200 296 4 100Q200-84 396 100Z" fill="#3c8f55" /><path d="M200 296 52 148Q200 6 348 148Z" fill="#348449" /><path d="M200 312 92 204Q200 70 308 204Z" fill="#c4683c" /><path d="M200 278 146 224 200 170 254 224Z" fill="#3c8f55" />
    <circle cx="200" cy="224" r="15" fill="#c4683c" /><circle cx="200" cy="292" r="21" fill="#c4683c" /><path d="M200 292 6 98M200 292 394 98" stroke="#fff" strokeWidth="2.5" />
    {[[265, 227], [200, 162], [135, 227], [200, 290]].map(([x, y]) => <path key={x + y} d={`M${x} ${y - 6}l6 6-6 6-6-6z`} fill="#fff" />)}
    {SPOTS.map((p, i) => {
      const r = at(g, p), [x, y] = XY[i], on = sel === p; if (p === DH && !r && !pick) return null;
      const act = pick && { className: 'spot', role: 'button', tabIndex: 0, 'data-p': p, 'aria-label': `${p}，${r?.name ?? '未定'}`, onClick: () => pick(p), onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p); } } };
      return <g key={p} {...act}><circle className="hit" cx={x} cy={y + 7} r="32" fill="transparent" />
        <circle cx={x} cy={y} r={on ? 21 : 17} fill={on ? '#ffd84d' : r ? '#fff' : '#17603a'} stroke={on ? '#17201a' : '#fff'} strokeWidth="2" strokeDasharray={r || on ? undefined : '4 4'} />
        {r ? <text x={x} y={y + 6} textAnchor="middle" fontSize="16" className="num" fill="#17201a">{r.no || '–'}</text> : pick && <text x={x} y={y + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill={on ? '#17201a' : '#fff'}>+</text>}
        <text x={x} y={y + 36} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff" stroke="#123d25" strokeWidth="4" paintOrder="stroke">{r ? [...r.name.replace(/\s/g, '')].slice(-5).join('') : p}</text></g>;
    })}</svg>;
}
/* 選人面板：先列還沒排的人，常守這個位置的排最前面 */
export function Tray({ g, sel, back, done, choose }: { g: Game; sel: string; back?: () => void; done: () => void; choose: (id: string) => void }) {
  const s = useS(), cur = at(g, sel), fit = (r: Entry) => !!s.players?.find(p => p.id === r.pid)?.pos.includes(sel), rank = (r: Entry) => r === cur ? 0 : r.pos ? 3 : fit(r) ? 1 : 2;
  return <div id="tray" role="region" aria-label={`選擇${sel}`}><div className="row sp top"><h2>{sel}選誰？</h2><div className="row" style={{ flex: 'none' }}>{back && <button onClick={back}>復原</button>}<button className="go" onClick={done}>完成</button></div></div>
    {g.roster.length ? <div className="cand">{[...g.roster].sort((a, b) => rank(a) - rank(b)).map(r => <button key={r.id} onClick={() => choose(r.id)} className={r === cur ? 'cur' : fit(r) && !r.pos ? 'fit' : ''}><span className="num">{r.no || '–'}</span><span>{r.name}</span><span className="dim">{r === cur ? '點一下取消' : r.pos ? `現在：${r.pos}` : fit(r) ? '常守這裡' : r.guest ? '支援' : '未排'}</span></button>)}</div> : <p>名單還沒有人，請先貼上接龍或勾選球員。</p>}</div>;
}

/* ---------- 棒次拖拉 ---------- */
function Lineup({ g, ed }: { g: Game; ed: boolean }) {
  const s = useS(), ui = useUi(), edit = useChange(), ul = useRef<HTMLUListElement>(null);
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
  const drop = (r: Entry) => { edit(g, c => ({ roster: c.roster.filter(x => x.id !== r.id) }), `移除 ${r.name}`); ui.toast(`已移除 ${r.name}，可在「更多」還原`); };
  return <ul ref={ul}>{g.roster.map((r, i) => <li key={r.id} className="lu"><span className="num">{String(i + 1)}</span>
    <span><b>{r.name}</b> <span className="num">{r.no && `#${r.no}`}</span> {r.guest && <span className="tag">支援</span>} {r.pid && s.kids.includes(r.pid) && <span className="tag ok">我的小孩</span>}<br /><span className="dim">{r.pos || '未排守位'}</span></span>
    {ed && <span className="mv"><button className="red" aria-label={`移除${r.name}`} onClick={() => drop(r)}>✕</button><button className="grip" aria-label={`${r.name}，第 ${i + 1} 棒。拖曳或按上下鍵調整`} onPointerDown={e => down(e, r.id)} onKeyDown={e => key(e, r.id, i)}><svg viewBox="0 0 22 16" aria-hidden="true"><path d="M1 2h20M1 8h20M1 14h20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg></button></span>}</li>)}
    {!g.roster.length && <li className="dim">還沒有人。{ed ? '可以貼上 LINE 接龍，或直接勾選球員。' : '等隊務設定名單。'}</li>}</ul>;
}

/* ---------- 頁面 ---------- */
const white = { background: '#fff', color: '#14331f' };
const Badge = ({ g, light }: { g: Game; light?: boolean }) => <><span className={`tag ${g.status === 'set' || g.status === 'live' ? 'ok' : g.status === 'cancel' ? 'warn' : ''}`} style={light ? white : undefined}>{STATUS[g.status]}</span>{g.moved && g.status === 'draft' && <> <span className="tag warn" style={light ? white : undefined}>{g.lg ? '賽程已變更' : '已延期'}，待確認</span></>}</>;
const OldRules = () => useS().oldRules ? <div className="in"><p className="note"><b>資料庫的安全規則還沒更新。</b>比賽功能要等管理員到 Firebase 主控台貼上新的規則後才能使用。</p></div> : null;

const ours = (g: Game) => g.live?.sum ? `${sum(g.live.sum.us)}：${sum(g.live.sum.them)}` : '';
export function GamesPage() {
  const s = useS(), ui = useUi();
  if (!s.games || !s.players) return <p className="loading">讀取中…</p>;
  const { up, old } = split(s.games), next = up[0];
  const li = (g: Game) => <li key={g.id}><button className="item" onClick={() => { location.hash = `game-${g.id}`; }}><span className="num">{fmt(g.date).split('（')[0]}<br />（{fmt(g.date).split('（')[1]}</span><span><b>對 {g.opp}</b>{(result(g) || ours(g)) && <> <span className="num">{result(g) || ours(g)}</span></>}<br /><span className="dim">{g.time}，{g.venue}{g.roster.length > 0 && `，${g.roster.length} 人`}</span>{s.isStaff && s.league.gone.includes(g.id) && <><br /><span className="tag warn">聯盟賽程已沒有這場</span></>}</span><span><Badge g={g} /></span></button></li>;
  return <><OldRules />{next ? <Hero g={next} /> : <div className="hero"><div className="in"><div><h1>還沒有下一場比賽</h1><p style={{ marginTop: 8 }}>{s.isStaff ? '教練公告後，在這裡建立比賽。' : '等隊務建立後就會出現在這裡。'}</p></div></div></div>}
    <div className="in"><section><div className="row sp"><h2>接下來的比賽</h2>{s.isStaff && !s.oldRules && <button className="go" onClick={() => ui.open(<GameSheet />)}>建立比賽</button>}</div><LeagueNote /><ul>{up.map(li)}{!up.length && <li className="dim">目前沒有</li>}</ul></section>
      {old.length > 0 && <section><h2>過去和取消的比賽</h2><ul>{old.map(li)}</ul></section>}</div></>;
}
function Hero({ g, full, sel, pick }: { g: Game; full?: boolean; sel?: string | null; pick?: (p: string) => void }) {
  const s = useS(), L = useLive(g.status === 'live' ? g : null), days = Math.round((day(g.date).getTime() - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return <div className="hero"><div className="in"><div><p className="dim">{full ? <a href="#games" style={{ color: '#fff' }}>回到所有比賽</a> : `${s.team!.name}　${g.status === 'live' ? '比賽進行中' : `下一場比賽${days === 0 ? '：今天' : days === 1 ? '：明天' : ''}`}`}</p><h1 style={{ marginTop: 8 }}>對 {g.opp}</h1>{result(g) && <p className="num big">{result(g)}</p>}{full && s.isStaff && s.league.gone.includes(g.id) && <p>聯盟賽程上已經沒有這場，請確認後延期或取消。</p>}
    <dl><dt>時間</dt><dd>{fmt(g.date)} {g.time}{g.meet && `，${g.meet} 集合`}</dd><dt>地點</dt><dd>{g.venue}</dd>{full && <><dt>類型</dt><dd>{g.type}，限時 {g.mins} 分鐘</dd><dt>主客</dt><dd>{g.side}</dd></>}{g.note && <><dt>備註</dt><dd>{g.note}</dd></>}</dl>
    {L ? <p><span className="num big">{sum(L.p.us)} : {sum(L.p.them)}</span>　{halfName(L.p)}</p> : g.live?.sum ? <p><span className="num big">{ours(g)}</span>　我們記錄的比分</p> : <p><span className="num big">{g.roster.length}</span> / {g.need} 人　{short(g)}</p>}<div className="row" style={{ marginTop: 14 }}><Badge g={g} light /></div>
    <div className="row" style={{ marginTop: 14 }}>{g.status === 'live' && <button onClick={() => { location.hash = `live-${g.id}`; }}>進入比賽記錄</button>}{full ? <GameButtons g={g} /> : <button onClick={() => { location.hash = `game-${g.id}`; }}>{s.isStaff ? '設定出賽名單' : '查看出賽名單'}</button>}</div></div>
    <div><FieldMap g={L ? { ...g, roster: g.roster.map(r => ({ ...r, pos: L.p.pos[r.id] ?? '' })) } : g} sel={sel} pick={pick} />{pick && <p style={{ textAlign: 'center' }}>點球場上的位置，選誰來守</p>}</div></div></div>;
}
function GameButtons({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChange();
  const share = (g.status === 'set' || g.status === 'live') && <button onClick={() => ui.open(<Sheet title="貼到 LINE 群"><CopyBox rows={5} label="訊息內容" text={shareText(g, base())} /><p className="dim" style={{ marginTop: 8 }}>第一次開啟的人要先輸入球隊通行碼。</p></Sheet>)}>複製給 LINE 群</button>;
  const to = (status: Game['status'], what: string, x: Partial<GameData> = {}) => edit(g, { status, ...x }, what);
  const stop = <button className="ghost" onClick={() => ui.open(<CancelSheet g={g} />)}>取消比賽</button>;
  if (!s.isStaff) return share || null;
  if (g.status === 'live') return <>{share}{stop}</>;
  // 記錄過的比賽恢復後接著記，不能重新開始，否則舊紀錄會混進來
  if (g.status === 'cancel') return <button onClick={() => g.live ? to('live', '恢復比賽', { live: { ...g.live, end: null } }) : to('draft', '恢復比賽')}>恢復這場比賽</button>;
  if (g.status === 'done' && g.live) return <><button className="ghost" onClick={() => { to('live', '繼續記錄', { live: { ...g.live!, end: null } }); location.hash = `live-${g.id}`; }}>繼續記錄</button>{stop}</>;
  if (g.status === 'done') return <button className="ghost" onClick={() => to('set', '改回名單確定')}>改回名單確定</button>;
  return <>{g.status === 'draft' ? <button disabled={!g.roster.length} onClick={() => { to('set', '確定名單', { moved: false }); const n = g.need - g.roster.length; ui.toast(n > 0 ? `名單已確定，還差 ${n} 人` : '名單已確定'); }}>確定名單</button> : <>{!s.league.old && !s.oldLive && <button onClick={() => ui.open(<StartSheet g={g} />)}>開始比賽</button>}{share}</>}
    <button className="ghost" onClick={() => ui.open(<GameSheet g={g} />)}>修改比賽</button><button className="ghost" onClick={() => ui.open(<PostponeSheet g={g} />)}>延期</button>
    {g.status === 'set' && <button className="ghost" onClick={() => to('done', '比賽結束')}>不記錄，標示結束</button>}{stop}</>;
}
const LiveBox = ({ g }: { g: Game }) => { const L = useLive(g); return L ? <BoxView g={g} L={L} /> : <p className="loading">讀取中…</p>; };
export function GamePage({ id }: { id: string }) {
  const s = useS(), ui = useUi(), edit = useChange(), g = s.games?.find(x => x.id === id), [sel, setSel] = useState<string | null>(null), [steps, setSteps] = useState<{ sel: string; roster: Entry[] }[]>([]);
  const ed = !!g && canSet(g, s.isStaff), open = ed && sel !== null;
  useEffect(() => { document.body.classList.toggle('picking', open); if (open && innerWidth < 800) document.getElementById('field')?.scrollIntoView({ block: 'start' }); return () => document.body.classList.remove('picking'); }, [open]);
  useEffect(() => { if (!open) return; const f = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') end(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [open]);
  const end = () => { setSel(null); setSteps([]); };
  if (!s.games || !s.players) return <p className="loading">讀取中…</p>;
  if (!g) return <><OldRules /><div className="in"><section><h2>找不到這場比賽</h2><p><a href="#games">回到所有比賽</a></p></section></div></>;
  const choose = (rid: string) => {
    const x = assign(g.roster, rid, sel!); setSteps([...steps, { sel: sel!, roster: g.roster }]);
    edit(g, { roster: x.roster }, '排守備位置'); if (x.next === null) end(); else setSel(x.next); if (x.say) ui.toast(x.say);
  };
  const back = () => { const x = steps.at(-1)!; setSteps(steps.slice(0, -1)); setSel(x.sel); edit(g, { roster: x.roster }, '排守備位置'); };
  return <><Hero g={g} full sel={sel} pick={ed ? setSel : undefined} /><div className="in"><section><div className="row sp"><h2>出賽名單</h2>{g.status === 'live' && s.isStaff && <div className="row"><button onClick={() => ui.open(<PickSheet g={g} />)}>加入晚到的球員</button><button onClick={() => ui.open(<GuestSheet g={g} />)}>加入學長</button></div>}{ed && <div className="row"><button className="go" onClick={() => ui.open(<PasteSheet g={g} />)}>貼上接龍</button><button onClick={() => ui.open(<PickSheet g={g} />)}>勾選球員</button><button onClick={() => ui.open(<GuestSheet g={g} />)}>加入學長</button></div>}</div>
    <p className="dim" style={{ marginTop: 6 }}>{ed ? '按住右邊的三條線，上下拖拉調整棒次。守備位置請點上方球場來排。' : g.live ? '這是開賽時的名單，換人請看下方的記錄。' : '排列順序就是棒次。'}</p><Lineup g={g} ed={ed} /></section>{s.oldLive && s.isStaff && g.status === 'set' && <p className="note"><b>要先更新 Firebase 的安全規則</b>，才能開始比賽和記錄。</p>}{(g.status === 'set' || g.status === 'live') && !s.oldLive && <Claims g={g} />}{g.live && <LiveBox g={g} />}</div>
    {open && <Tray g={g} sel={sel} back={steps.length ? back : undefined} done={end} choose={choose} />}</>;
}
