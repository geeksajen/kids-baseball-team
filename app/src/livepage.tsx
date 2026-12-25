import { collection, onSnapshot, query } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer, type ReactNode } from 'react';
import { db } from './firebase';
import { at, DH } from './games';
import { FieldMap, Radio, Tray, useChangeGame, useNo } from './gamepages';
import type { Entry, Game, PlayEv } from './model';
import * as ops from './ops';
import * as P from './play';
import { go as open, to, useList, useS } from './session';
import { sim } from './sim';
import { Field, say, Sheet, useUi } from './ui';

/* ---------- 讀寫 ---------- */
export interface LiveView extends P.Replay { evs: PlayEv[]; pend: number; server: boolean }
/** 監聽一場比賽的所有紀錄並重算局面。包含這支手機還沒上傳的 */
export function useLive(g: Game | null | undefined): LiveView | null {
  const tid = useS().who.tid, id = g?.live ? g.id : '', [v, set] = useState<{ id: string; evs: PlayEv[]; pend: number; server: boolean }>();
  useEffect(() => {
    if (!id) return;
    return onSnapshot(query(collection(db, 'teams', tid, 'games', id, 'ev')), { includeMetadataChanges: true }, s => set({
      id, server: sim || !s.metadata.fromCache, pend: sim ? 0 : s.docs.filter(d => d.metadata.hasPendingWrites).length, evs: s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'none' }) }) as PlayEv),
    }), e => console.warn('ev', e.code));
  }, [id, tid]);
  return useMemo(() => v && g?.live && v.id === g.id ? { ...v, ...P.replay(g, v.evs) } : null, [v, g]);
}
const man = (g: Game, id?: string): Entry => g.roster.find(r => r.id === id) ?? { id: '', pid: null, name: id ? '未知' : '', no: '', pos: '', guest: false };
const nm = (s: string, n: number) => [...s.replace(/\s/g, '')].slice(-n).join('');
/** 新增一筆紀錄，並提示發生了什麼（包含自動換局） */
function useRecord(g: Game, L: LiveView | null) {
  const s = useS(), ui = useUi(), last = useRef(0);
  return (k: PlayEv['k'], x: PlayEv['x'], what: string) => {
    if (!L || Date.now() - last.current < 250) return false; last.current = Date.now(); // 擋掉手指連點兩下
    const keyed = ['ab', 'run', 'p', 'ra', 'po', 'half'].includes(k) ? { key: P.key(L.p), ...x } : x;
    const { ev, done } = ops.addPlay(db, s.who, g.id, k, keyed); done.catch(e => ui.toast(say(e)));
    const n = P.replay(g, [...L.evs, ev]), bad = n.skip.find(z => z.e.id === ev.id);
    if (bad) { ui.toast(bad.why); return false; }
    ui.toast(n.p.bat !== L.p.bat ? `${what}。換我們${n.p.bat ? '進攻' : '防守'}` : what); return true;
  };
}
export const joinLate = (w: ops.Who, g: Game, add: Entry[], fail: (e: unknown) => void) => { if (g.live?.all) for (const r of add) ops.addPlay(db, w, g.id, 'join', { a: r.id }).done.catch(fail); };
const canon = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);

/* ---------- 開始與認領 ---------- */
export function StartSheet({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), edit = useChangeGame(), [first, setFirst] = useState(g.live ? String(+g.live.first) : g.side.includes('先攻') ? '1' : g.side.includes('後攻') ? '0' : ''), [all, setAll] = useState(g.live?.all ? '1' : '0'), L = useLive(g), fix = !!g.live;
  const n = g.roster.filter(r => r.pos).length, p = at(g, '投手');
  if (L && !P.fresh(L)) return <Sheet title="已經開始記錄了"><p>要改先攻後攻，請先按「復原」，把前面的記錄都復原，再回來修改。</p></Sheet>;
  return <Sheet title={fix ? '修改開賽設定' : '開始比賽'} go={fix ? '儲存' : '開始計時'} act={() => {
    if (fix && !L) return ui.toast('讀取中，請再按一次');
    if (!first) return ui.toast('請選先攻或後攻'); if (all === '0' && !n) return ui.toast('還沒有人排守位，請先排守位，或選輪流打'); if (!g.roster.length) return ui.toast('名單還沒有人');
    if (fix) { edit(g, c => ({ live: P.begin(c.roster, first === '1', all === '1', c.live!.t0) }), '修改先攻後攻'); ui.close(); return ui.toast(`已改成${first === '1' ? '先攻，我們先打擊' : '後攻，我們先守備'}`); }
    edit(g, c => ({ status: 'live', moved: false, live: P.begin(c.roster, first === '1', all === '1', Date.now()) }), '比賽開始'); ui.close(); open(`live-${g.id}`); void s;
  }}><fieldset><legend>我們先攻還是後攻</legend><div className="chips"><Radio name="st1" v="1" on={first === '1'} set={setFirst}>先攻（先打擊）</Radio><Radio name="st1" v="0" on={first === '0'} set={setFirst}>後攻（先守備）</Radio></div></fieldset>
    <fieldset><legend>誰會打擊</legend><div className="chips"><Radio name="st2" v="0" on={all === '0'} set={setAll}>{`只有先發（${n - (at(g, DH) && p ? 1 : 0)} 人）`}</Radio><Radio name="st2" v="1" on={all === '1'} set={setAll}>{`到場的人輪流打（${g.roster.length} 人）`}</Radio></div></fieldset>
    <p className="note">{fix ? '計時會接著算，不會重來。' : ''}{p ? `先發投手是${p.name}。` : '還沒安排投手，開始後也可以再排。'}{n < 9 && `目前只有 ${n} 人排了守位。`}</p></Sheet>;
}
const useClaims = (id: string) => { const { tid } = useS().who; return useList<{ uid: string; nick: string }>(() => query(collection(db, 'teams', tid, 'games', id, 'claims')), `claims|${tid}|${id}`); };
export function Claims({ g }: { g: Game }) {
  const s = useS(), ui = useUi(), c = useClaims(g.id) ?? [], of = (k: string) => c.find(x => x.id === k), left = g.roster.filter(r => !of(r.id)).length, mine = (r: Entry) => +(!!r.pid && s.kids.includes(r.pid));
  const one = (k: string, t: string) => { const x = of(k), me = x?.uid === s.who.uid; return <button key={k} className={me ? 'me' : x ? '' : 'no'} aria-pressed={me} onClick={() => {
    if (x && !me && !s.isStaff) return ui.toast(`${x.nick}已經認領了`); ops.setClaim(db, s.who, g.id, k, !x).catch(e => ui.toast(say(e))); if (x && !me) ui.toast(`已取消${x.nick}的認領`);
  }}>{t}：{x?.nick ?? '沒人記'}</button>; };
  return <section><h2>誰來記錄</h2><p className="dim">點一下就認領，再點一下取消。{left ? `還有 ${left} 位球員沒人記。` : '每位球員都有人記了。'}沒認領也能幫忙記。</p><div className="chips claims">{one('pitch', '投手用球數')}{[...g.roster].sort((a, b) => mine(b) - mine(a)).map(r => one(r.id, r.name))}</div></section>;
}

/* ---------- 記錄表 ---------- */
function Innings({ g, p }: { g: Game; p: P.Play }) {
  const s = useS(), n = Math.max(p.i, 4), rows: [string, number[]][] = [[s.team!.name, p.us], [g.opp, p.them]]; if (!p.first) rows.reverse();
  return <div style={{ overflowX: 'auto' }}><table><thead><tr><th>局</th>{Array.from({ length: n }, (_, i) => <th key={i}>{i + 1}</th>)}<th>合計</th></tr></thead><tbody>{rows.map(([t, a], k) => <tr key={k}><td>{[...t].slice(0, 5).join('')}</td>{Array.from({ length: n }, (_, i) => <td key={i} className="num">{a[i] ?? ''}</td>)}<td className="num"><b>{P.sum(a)}</b></td></tr>)}</tbody></table></div>;
}
function FixSheet({ g, L, e }: { g: Game; L: LiveView; e: P.Item }) {
  const s = useS(), ui = useUi(), rec = useRecord(g, L), [res, setRes] = useState<P.Res>(e.res!), [rbi, setRbi] = useState(e.rbi), own = s.isStaff || e.uid === s.who.uid;
  return <Sheet title={`更正${man(g, e.rid).name}的打席`} go={own ? '儲存' : '送出建議'} act={() => {
    if (rec(own ? 'fix' : 'ask', { t: e.id, res, rbi }, own ? '已更正' : '已送出，等隊務確認')) ui.close();
  }}><p className="dim">{own ? '只改這個打席的統計，不會改跑者、出局數和比分。' : `這筆是${e.nick}記的。你的建議由隊務確認後才會更改。`}</p>
    <div className="chips">{(Object.keys(P.RES) as P.Res[]).map(k => <Radio key={k} name="fx" v={k} on={k === res} set={setRes}>{P.RES[k][0]}</Radio>)}</div>
    <fieldset><legend>打點</legend><div className="chips">{[0, 1, 2, 3, 4].map(n => <Radio key={n} name="fr" v={n} on={n === rbi} set={setRbi}>{String(n)}</Radio>)}</div></fieldset></Sheet>;
}
export function BoxView({ g, L, top }: { g: Game; L: LiveView; top?: ReactNode }) {
  const s = useS(), ui = useUi(), edit = useChangeGame(), rec = useRecord(g, L), [more, setMore] = useState(false), { p } = L, name = (id?: string) => man(g, id).name;
  // 結束後又有補傳或更正時，隊務一打開就更新總結
  const now = g.status === 'done' && s.isStaff && L.server && !L.pend ? canon(P.summary(p, g.roster)) : '', stale = !!now && now !== canon(g.live?.sum), tried = useRef('');
  useEffect(() => { if (stale && tried.current !== now) { tried.current = now; edit(g, c => ({ live: { ...c.live!, sum: P.summary(p, c.roster) } }), '更新比賽總結'); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [stale, now]);
  const bats = [...new Set([...p.order, ...p.log.filter(e => e.k === 'ab').map(e => e.rid)])], pits = [...new Set(p.log.filter(e => e.rid && ['p', 'ra', 'po', 'count'].includes(e.k)).map(e => e.rid))], miss = P.sum(p.us) - p.log.reduce((a, e) => a + e.runs.length, 0);
  const rows = p.log.filter(e => !(e.k === 'p' && !e.end) && e.k !== 'fix').reverse(), td = (a: (string | number)[]) => a.map((x, i) => <td key={i} className="num">{x}</td>), head = (a: string[]) => <thead><tr><th>球員</th>{a.map(x => <th key={x}>{x}</th>)}</tr></thead>;
  return <>{L.asks.length > 0 && <section><h2>更正建議</h2><ul>{L.asks.map(a => { const t = p.log.find(l => l.id === a.x.t)!; return <li key={a.id} className="row sp"><span><b>{name(t.rid)}</b>：{P.RES[t.res!][0]} 改成 {P.RES[a.x.res as P.Res]?.[0]}，打點 {String(a.x.rbi)}<br /><span className="dim">{a.nick} 建議</span></span>{s.isStaff && <span className="row"><button className="go" onClick={() => rec('fix', { t: t.id, res: a.x.res, rbi: a.x.rbi, ask: a.id }, '已採用')}>採用</button><button onClick={() => rec('no', { t: a.id }, '已略過')}>不用</button></span>}</li>; })}</ul></section>}
    <section><h2>各局比分</h2><Innings g={g} p={p} />{miss !== 0 && <p className="note">有 {Math.abs(miss)} 分和球員的得分記錄對不上，請檢查。</p>}</section>{top}
    <section><h2>打擊</h2><table>{head(['打數', '安打', '打點', '得分', '保送', '三振', '盜壘'])}<tbody>{bats.map(id => { const x = P.tally(p, id); return <tr key={id}><td>{name(id)}</td>{td([x.ab ?? 0, x.h ?? 0, x.rbi ?? 0, x.r ?? 0, (x.bb ?? 0) + (x.hp ?? 0), x.k ?? 0, x.sb ?? 0])}</tr>; })}</tbody></table><p className="dim" style={{ marginTop: 6 }}>保送包含觸身球。「待確認」的打席先不計入打數。</p></section>
    <section><h2>投手</h2><table>{head(['局數', '球數', '好球', '三振', '保送', '安打', '失分'])}<tbody>{pits.map(id => { const x = P.tally(p, id); return <tr key={id}><td>{name(id)}</td>{td([P.ip(x.po), x.pn ?? 0, x.pn ? `${Math.round((x.ps ?? 0) / x.pn * 100)}%` : '–', x.pk ?? 0, x.pbb ?? 0, x.ph ?? 0, x.pr ?? 0])}</tr>; })}{!pits.length && <tr><td colSpan={8}>還沒有投球記錄</td></tr>}</tbody></table></section>
    <section><h2>逐筆記錄</h2>{s.inTeam && <p className="dim">點打席可以更正結果，例如安打改成失誤。</p>}<ul className="plays">{(more ? rows : rows.slice(0, 12)).map(e => <li key={e.id} className="row sp"><span>{e.i} 局　{P.text(e, name)}<br /><span className="dim">{e.nick} 記錄</span></span>{e.k === 'ab' && s.inTeam && <button onClick={() => ui.open(<FixSheet g={g} L={L} e={e} />)}>{e.res === 'Q' ? '待確認' : '更正'}</button>}</li>)}{!rows.length && <li className="dim">還沒有記錄</li>}</ul>{!more && rows.length > 12 && <button onClick={() => setMore(true)}>看全部 {rows.length} 筆</button>}</section>
    {L.skip.length > 0 && <section><details><summary>沒有採用的記錄（{L.skip.length} 筆）</summary><p className="dim">記錄時局面已經不同，多半是別人先記了，所以沒有計算。內容保留在這裡供核對。</p><ul>{L.skip.map(({ e, why }) => <li key={e.id}>{P.evText(e, name)}<br /><span className="dim">{e.nick} 記錄，{why}</span></li>)}</ul></details></section>}</>;
}

/* ---------- 壘包圖 ---------- */
const press = (f: () => void) => ({ role: 'button', tabIndex: 0, onClick: f, onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } } });
function Bases({ g, p, runner, pinch }: { g: Game; p: P.Play; runner: (b: number) => void; pinch: () => void }) {
  const XY = [[262, 80], [172, 28], [82, 80]], b = man(g, P.batter(p)), t = P.tally(p, b.id), n = [...b.name].slice(0, 6).join(''), big = [...n].length > 4 ? 17 : 26, k = p.n % p.order.length + 1, gap = b.no ? b.no.length * 17 + 12 : 0, x0 = 172 - ([...n].length * big + gap) / 2;
  return <svg viewBox="0 8 344 210" role="group" aria-label="壘包與打者"><path d="M172 136 268 80 172 22 76 80Z" fill="#c4683c" stroke="#fff" strokeWidth="2" /><path d="M172 112 228 80 172 46 116 80Z" fill="#3c8f55" /><circle cx="172" cy="146" r="34" fill="#c4683c" /><path d="M163 124h18v8l-9 8-9-8z" fill="#fff" />
    {XY.map(([x, y], i) => { const m = p.b[i] ? man(g, p.b[i]!) : null; return m ? <g key={i} className="spot" {...press(() => runner(i + 1))} aria-label={`${P.BASE[i + 1]}跑者${m.name}`}><rect className="hit" x={x - 44} y={y - 28} width="88" height="56" fill="transparent" /><rect x={x - 38} y={y - 17} width="76" height="34" rx="17" fill="#ffd84d" /><text x={x} y={y + 6} textAnchor="middle" fontSize="16" fontWeight="700" fill="#17201a">{nm(m.name, 4)}</text></g> : <path key={i} d={`M${x} ${y - 11}l11 11-11 11-11-11z`} fill="#fff" />; })}
    <g {...(p.all ? { role: 'img' } : { className: 'spot', ...press(pinch) })} aria-label={`現在打擊：第 ${k} 棒${b.name}${p.all ? '' : '，點一下換代打'}`}><rect className="hit" x="82" y="144" width="180" height="52" rx="12" fill="#fff" stroke="#17201a" strokeWidth="2" />{b.no && <text x={x0} y="180" fontSize="28" className="num" fill="#a8431a">{b.no}</text>}<text x={x0 + gap} y={big > 20 ? 179 : 177} fontSize={big} fontWeight="900" fill="#17201a">{n}</text></g>
    <text x="172" y="214" textAnchor="middle" fontSize="14" fill="#fff">第 {k} 棒，今天 {t.ab ?? 0} 打數 {t.h ?? 0} 安打</text>
    <text x="38" y="164" textAnchor="middle" fontSize="14" fill="#dbe9dd">出局</text><g role="img" aria-label={`${p.outs} 人出局`}>{[0, 1].map(o => <circle key={o} cx={28 + o * 20} cy="180" r="7" fill={o < p.outs ? '#ffd84d' : 'none'} stroke="#ffd84d" strokeWidth="2" />)}</g>
    <text x="306" y="164" textAnchor="middle" fontSize="14" fill="#dbe9dd">下一棒</text><text x="306" y="185" textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">{nm(man(g, P.batter(p, 1)).name, 4)}</text></svg>;
}

/* ---------- 打擊後的推進：每個人先滑到預測位置，再拖拉修正 ---------- */
const SPOT: Record<number, [number, number]> = { 1: [286, 150], 2: [172, 50], 3: [58, 150] };
const spotOf = (k: number, d: P.Dest): [number, number] => { const v = d[k]!; if (v > 0 && v < 4) return SPOT[v]; const same = d.map((x, i) => x === v ? i : -1).filter(i => i >= 0).sort((a, b) => b - a), n = same.indexOf(k); return v === 4 ? [[130, 214][n % 2], [294, 342][n >> 1]] : [42, 294 + n * (same.length > 2 ? 24 : 48)]; };
function Advance({ g, p, res, cancel, ok }: { g: Game; p: P.Play; res: P.Res; cancel: () => void; ok: (d: P.Dest) => void }) {
  const ui = useUi(), svg = useRef<SVGSVGElement>(null), [d, setD] = useState(() => P.guess(p, res)), [pick, setPick] = useState<number | null>(null), [fresh, setFresh] = useState(true), [drag, setDrag] = useState<{ k: number; x: number; y: number; z: number | null } | null>(null), busy = useRef(false);
  const men = [P.batter(p), ...p.b].flatMap((id, k) => id ? [{ k, m: man(g, id) }] : []);
  useEffect(() => { const t = setTimeout(() => setFresh(false), 60); return () => clearTimeout(t); }, []);
  useEffect(() => { const u = svg.current!, f = (e: TouchEvent) => { if ((e.target as Element).closest('.pill')) e.preventDefault(); }; u.addEventListener('touchstart', f, { passive: false }); return () => u.removeEventListener('touchstart', f); }, []);
  const go = (k: number, v: number) => { const x = P.place(d, k, v); if (typeof x === 'string') ui.toast(x); else setD(x); setPick(null); };
  const down = (e: RPointer<SVGGElement>, k: number) => {
    if (e.button || busy.current) return; e.preventDefault(); busy.current = true; const el = e.currentTarget, id = e.pointerId, pt = (ev: { clientX: number; clientY: number }) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()), a = pt(e), [x0, y0] = spotOf(k, d); let moved = false, z: number | null = null;
    el.setPointerCapture(id);
    const find = (x: number, y: number) => { if (y > 236) return x < 85 ? 0 : x < 275 ? 4 : null; let best: number | null = null, m = 78; for (const v of [1, 2, 3]) { const q = Math.hypot(x - SPOT[v][0], y - SPOT[v][1]); if (q < m) { m = q; best = v; } } return best; };
    const mv = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const q = pt(ev), dx = q.x - a.x, dy = q.y - a.y; if (!moved && Math.hypot(dx, dy) < 7) return; moved = true; z = find(x0 + dx, y0 + dy); setDrag({ k, x: x0 + dx, y: y0 + dy, z }); };
    const end = (ev: PointerEvent) => { if (ev.pointerId !== id) return; el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); busy.current = false; setDrag(null);
      if (ev.type === 'pointerup' && !moved) setPick(x => x === k ? null : k); else if (ev.type === 'pointerup' && z !== null && z !== d[k]) go(k, z); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  const zone = (v: number) => ({ className: `zone${drag?.z === v ? ' over' : ''}`, ...press(() => pick === null ? ui.toast('先點球員，再點要去的地方；也可以直接拖') : go(pick, v)) });
  const runs = d.filter(v => v === 4).length, outs = d.filter(v => v === 0).length, t = p.outs + outs, list = drag ? [...men.filter(m => m.k !== drag.k), men.find(m => m.k === drag.k)!] : men;
  return <><h1 style={{ fontSize: 26 }}>{men[0].m.name}　{P.RES[res][0]}</h1><p className="dim">位置不對時，把球員拖到實際的地方。</p>
    <svg id="advsvg" ref={svg} viewBox="0 0 344 370" role="group" aria-label="跑者推進"><path d="M172 238 286 150 172 50 58 150Z" fill="#c4683c" stroke="#fff" strokeWidth="2.5" /><path d="M172 206 240 150 172 92 104 150Z" fill="#3c8f55" />
      {[1, 2, 3].map(v => <g key={v} {...zone(v)} aria-label={`移到${P.BASE[v]}`}><rect x={SPOT[v][0] - 46} y={SPOT[v][1] - 28} width="92" height="56" rx="14" /><text x={SPOT[v][0]} y={SPOT[v][1] + 6} textAnchor="middle">{P.BASE[v]}</text></g>)}
      <g {...zone(4)} aria-label="回本壘得分"><rect x="86" y="242" width="172" height="126" rx="14" /><text x="172" y="263" textAnchor="middle">本壘得分</text></g><path d="M163 222h18v9l-9 9-9-9z" fill="#fff" /><g {...zone(0)} aria-label="出局"><rect x="1" y="242" width="82" height="126" rx="14" /><text x="42" y="263" textAnchor="middle">出局</text></g>
      {list.map(({ k, m }) => { const [x, y] = drag?.k === k ? [drag.x, drag.y] : fresh ? (k ? SPOT[k] : [172, 240]) : spotOf(k, d); return <g key={k} className={`pill${k ? '' : ' bat'}${pick === k ? ' pk' : ''}${drag?.k === k ? ' drag' : ''}`} data-k={k} role="button" tabIndex={0} style={{ transform: `translate(${x}px,${y}px)` }} aria-label={`${m.name}，現在${P.BASE[d[k]!]}。拖曳，或點一下再點目的地`} onPointerDown={e => down(e, k)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(v => v === k ? null : k); } }}>
        <rect x="-39" y="-22" width="78" height="44" rx="14" /><text y="-2" textAnchor="middle" fontSize="16" fontWeight="900" fill="#17201a">{nm(m.name, 4)}</text><text y="15" textAnchor="middle" fontSize="13" fill="#17201a">{k ? `原${P.BASE[k]}` : '打者'}</text></g>; })}</svg>
    <p style={{ textAlign: 'center', fontWeight: 700 }} aria-live="polite">{runs ? `得 ${runs} 分` : '沒有得分'}，{outs ? `多 ${outs} 人出局，共 ${t} 人` : `${t} 人出局`}</p>
    <div className="advgo"><button className="ghost" onClick={cancel}>取消</button><button onClick={() => t > 3 ? ui.toast('出局數超過三個，請調整') : ok(d)}>記下來</button></div></>;
}

/* ---------- 視窗。開著的時候別人可能又記了，所以每次都用最新的局面 ---------- */
type SheetP = { gid: string };
const useNow = (gid: string) => { const g = useS().games!.find(x => x.id === gid)!, L = useLive(g); return { g, L, rec: useRecord(g, L) }; };
function RunSheet({ gid, b, rid }: SheetP & { b: number; rid: string }) {
  const { g, L, rec } = useNow(gid), ui = useUi(), n = man(g, rid).name; if (!L) return <p>讀取中…</p>;
  if (L.p.b[b - 1] !== rid) return <Sheet title={`${n}已經不在${P.BASE[b]}`}><p>剛剛有人先記了，請關閉後重新確認。</p></Sheet>;
  const go = (how: string, t: string) => <button type="button" onClick={() => { if (rec('run', { b, how }, `${n} ${t}`)) ui.close(); }}>{t}</button>, spare = P.bench(L.p, g.roster).length > 0;
  return <Sheet title={`${n}在${P.BASE[b]}`}><div style={{ display: 'grid', gap: 8, marginTop: 12 }}>{go('sb', b === 3 ? '盜回本壘' : '盜壘成功')}{b < 3 && go('adv', '往前一個壘包（暴投、失誤等）')}{go('home', '回本壘得分')}{go('out', '跑壘出局')}{(spare || L.p.all) && <button type="button" onClick={() => ui.open(<PinchSheet gid={gid} b={b} out={rid} />)}>換代跑</button>}</div></Sheet>;
}
function PinchSheet({ gid, b, out }: SheetP & { b: number; out: string }) {
  const { g, L, rec } = useNow(gid), ui = useUi(), [v, set] = useState(''); if (!L) return <p>讀取中…</p>;
  const y = man(g, out), list = L.p.all && b ? g.roster.filter(r => r.id !== out && !L.p.b.includes(r.id) && r.id !== P.batter(L.p)) : P.bench(L.p, g.roster).filter(r => r.id !== out), pos = L.p.pos[out] ?? '';
  return <Sheet title={`${b ? '代跑' : '代打'}：換下${y.name}`} go={list.length ? '換人' : undefined} act={() => {
    if (!v) return ui.toast('請選上場的人'); if (rec('sub', { a: v, c: out, pos: L.p.all && b ? '' : pos, from: L.p.pos[v] ?? '', ...(b ? { b } : {}) }, `${man(g, v).name}${b ? '代跑' : '代打'}`)) ui.close();
  }}><p className="dim">{L.p.all && b ? '只替這次跑壘，棒次不變。' : `上場的人會接手第 ${L.p.order.indexOf(out) + 1} 棒${pos && `和${pos}`}。`}</p>{list.length ? <div className="chips">{list.map(r => <Radio key={r.id} name="pin" v={r.id} on={v === r.id} set={set}>{`${r.no ? `#${r.no} ` : ''}${r.name}${L.p.off.includes(r.id) ? '（曾換下）' : ''}`}</Radio>)}</div> : <p className="note">目前沒有替補球員。</p>}</Sheet>;
}
function InPlaySheet({ gid, k }: SheetP & { k: string }) {
  const { L, rec } = useNow(gid), ui = useUi(), [n, set] = useState(0); if (!L) return <p>讀取中…</p>;
  if (P.key(L.p) !== k) return <Sheet title="剛剛有人先記了"><p>請關閉後確認目前的球數，再決定要不要補記。</p></Sheet>;
  return <Sheet title="打進場，結果是？"><fieldset><legend>這一球失幾分</legend><div className="chips">{[0, 1, 2, 3, 4].map(x => <Radio key={x} name="ip" v={x} on={x === n} set={set}>{String(x)}</Radio>)}</div></fieldset>
    <div className="pit">{([['h', '被安打', 'hit'], ['out', '出局', 'outk'], ['e', '失誤上壘', ''], ['dp', '雙殺', 'outk']] as const).map(([v, t, c]) => <button type="button" key={v} className={c} style={c ? { color: '#17201a' } : { border: '1.5px solid var(--line)' }} onClick={() => { if (rec('p', { r: 'play', end: v, n, rid: P.who(L.p, '投手') }, t + (n ? `，失 ${n} 分` : ''))) ui.close(); }}>{t}</button>)}</div></Sheet>;
}
function CountSheet({ gid, rid }: SheetP & { rid: string }) {
  const { g, L, rec } = useNow(gid), ui = useUi(), [v, set] = useState('');
  return <Sheet title={`修正${man(g, rid).name}的用球數`} go="儲存" act={() => { if (!v || +v > 300) return ui.toast('請填 0 到 300 的數字'); if (rec('count', { rid, to: +v }, '修正用球數')) ui.close(); }}><p className="dim">目前記到 {L ? P.tally(L.p, rid).pn ?? 0 : '…'} 球。漏記時直接填正確的總數。</p><Field label="總用球數"><input inputMode="numeric" value={v} maxLength={3} onChange={e => set(e.target.value.replace(/\D/g, ''))} /></Field></Sheet>;
}
function ScoreSheet({ gid, us, them }: SheetP & { us: number[]; them: number[] }) {
  const { g, rec } = useNow(gid), s = useS(), ui = useUi(), [u, setU] = useState(us.map(String)), [t, setT] = useState(them.map(String));
  const row = (n: string, a: string[], set: (v: string[]) => void) => <fieldset><legend>{n}</legend><div className="chips six">{a.map((v, i) => <label key={i} className="f" style={{ margin: 0 }}>{i + 1} 局<input className="num-in" inputMode="numeric" maxLength={2} value={v} onChange={e => set(a.map((x, k) => k === i ? e.target.value.replace(/\D/g, '') : x))} /></label>)}{!a.length && '還沒有打擊'}</div></fieldset>;
  return <Sheet title="修正比分" go="儲存" act={() => { const f = (a: string[]) => a.map(x => Math.min(50, +x || 0)); if (rec('score', { us: f(u), them: f(t) }, '修正比分')) ui.close(); }}><p className="dim">只改比分，不會改球員的記錄。</p>{row(s.team!.name, u, setU)}{row(g.opp, t, setT)}</Sheet>;
}
function HalfSheet({ gid }: SheetP) {
  const { L, rec } = useNow(gid), ui = useUi();
  return <Sheet title="現在就換局？" go="換局" act={() => { if (rec('half', {}, '提前換局')) ui.close(); }}><p>目前 {L?.p.outs ?? 0} 人出局。滿三人出局會自動換局，這裡用在得分上限或時間到等情況。</p></Sheet>;
}
function EndSheet({ gid }: SheetP) {
  const { g, L } = useNow(gid), ui = useUi(), edit = useChangeGame(); if (!L) return <p>讀取中…</p>;
  const q = L.p.log.filter(e => e.res === 'Q').length, none = !L.evs.length;
  return <Sheet title="結束比賽？" go="結束比賽" red act={() => { edit(g, c => ({ status: 'done', live: { ...c.live!, end: Date.now(), sum: P.summary(L.p, c.roster) } }), '比賽結束'); ui.close(); open(`game-${gid}`); }}>
    <p>比分 {P.sum(L.p.us)} : {P.sum(L.p.them)}。結束後仍可更正打席，或回來繼續記錄。</p>{q > 0 && <p className="note">還有 {q} 個打席待確認。</p>}
    {none && <div className="note">還沒有任何記錄。如果是按錯，可以<div style={{ marginTop: 8 }}><button type="button" onClick={() => { edit(g, { status: 'set', live: undefined }, '取消開始'); ui.close(); open(`game-${gid}`); }}>回到還沒開始</button></div></div>}</Sheet>;
}

/* ---------- 記錄畫面 ---------- */
const Dots = ({ n, m }: { n: number; m: number }) => <span className="dots" role="img" aria-label={String(n)}>{'●'.repeat(n)}{'○'.repeat(Math.max(0, m - n))}</span>;
function Clock({ g }: { g: Game }) {
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick(n => n + 1), 5000); return () => clearInterval(t); }, []);
  const m = Math.floor(((g.live!.end ?? Date.now()) - g.live!.t0) / 6e4), left = g.mins - m; return <small className={left <= 0 ? 'late' : ''}>{left > 0 ? `剩 ${left} 分鐘` : `超過 ${-left} 分鐘`}</small>;
}
/* 記錄時不讓螢幕自動關閉；不支援的手機就算了 */
function useAwake() {
  useEffect(() => { let l: WakeLockSentinel | null = null, off = false; const f = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(x => { if (off) void x.release(); else l = x; }).catch(() => {}); }; f(); document.addEventListener('visibilitychange', f); return () => { off = true; document.removeEventListener('visibilitychange', f); void l?.release(); }; }, []);
}
export function LivePage({ id }: { id: string }) {
  const s = useS(), no = useNo(), g = s.games?.find(x => x.id === id), L = useLive(g);
  if (!s.games || (g?.live && !L)) return <p className="loading">讀取中…</p>;
  if (!g?.live || g.status !== 'live') return <div className="in"><section><h2>{g ? '這場比賽目前沒有在記錄' : '找不到這場比賽'}</h2><p><a href={to(g ? `game-${id}` : 'games')}>{g ? '看這場比賽' : '回到所有比賽'}</a></p></section></div>;
  if (!s.inTeam) return <div className="in"><section><h2>記錄比賽要先登入</h2><p>教練、隊務，以及認領審核通過的家長可以記錄。<a href={to(`game-${id}`)}>先看比賽</a></p></section></div>;
  return <Board g={{ ...g, roster: g.roster.map(r => ({ ...r, no: no(r) })) }} L={L!} />;
}
function Board({ g, L }: { g: Game; L: LiveView }) {
  const s = useS(), ui = useUi(), rec = useRecord(g, L), claims = useClaims(g.id) ?? [], { p } = L, k = P.key(p), [pend, setPend] = useState<{ res: P.Res; k: string } | null>(null), [mode, setMode] = useState<'rec' | 'def' | 'quick'>('rec'), [sel, setSel] = useState<string | null>(null), [net, setNet] = useState(navigator.onLine);
  useAwake();
  useEffect(() => { const f = () => setNet(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); document.body.classList.add('onlive'); return () => { removeEventListener('online', f); removeEventListener('offline', f); document.body.classList.remove('onlive', 'picking'); }; }, []);
  useEffect(() => { document.body.classList.toggle('picking', sel !== null); if (sel !== null && innerWidth < 800) document.getElementById('field')?.scrollIntoView({ block: 'start' }); }, [sel]);
  // 自己記的東西被別人搶先時要說清楚，不能默默消失
  const mine = L.skip.filter(x => x.e.uid === s.who.uid && x.e.ts).map(x => x.e.id).join(), seen = useRef(mine);
  useEffect(() => { if (mine !== seen.current && mine.length > seen.current.length) ui.toast('有別人先記了，你剛才的記錄沒有重複計算。請看一下目前的狀況'); seen.current = mine; }, [mine, ui]);
  useEffect(() => { if (pend && pend.k !== k) { setPend(null); ui.toast('剛剛有人先記了，請確認後再記'); } }, [pend, k, ui]);
  const name = (r: string) => man(g, r).name, now: Game = { ...g, roster: g.roster.map(r => ({ ...r, pos: p.pos[r.id] ?? '' })) }, by = (key: string) => { const c = claims.find(x => x.id === key); return !c ? '還沒有人認領，你可以直接記' : c.uid === s.who.uid ? '輪到你記錄' : `${c.nick}認領，你也可以幫忙記`; };
  const ab = (res: P.Res, d: P.Dest) => { const n = d.filter(v => v === 4).length; return rec('ab', { rid: P.batter(p), res, d }, `${name(P.batter(p))} ${P.RES[res][0]}${n ? `，得 ${n} 分` : ''}`); };
  const hit = (res: P.Res) => { if (p.b.some(Boolean) && !['HR', 'K', 'BB', 'HP'].includes(res)) { setPend({ res, k }); scrollTo(0, 0); } else ab(res, P.guess(p, res)); };
  const last = L.ok.at(-1), lastText = last ? P.evText(last, id => man(g, id).name) : '', mayUndo = !!last && (s.isStaff || last.uid === s.who.uid);
  const undo = <button className="ghost undo" disabled={!last} onClick={() => mayUndo ? rec('undo', { t: last!.id }, `已復原：${lastText}`) : ui.toast(`這筆是${last!.nick}記的，請本人或隊務復原`)}>復原{last && `：${lastText}`}</button>;
  const openField = (m: 'def' | 'quick') => { setMode(m); setSel(m === 'quick' ? '投手' : null); scrollTo(0, 0); }, done = () => { setSel(null); if (mode === 'quick') { setMode('rec'); scrollTo(0, 0); } };
  const choose = (a: string) => {
    const pos = sel!, c = P.who(p, pos), from = p.pos[a] ?? ''; if (a === c) return done();
    if (rec('sub', { a, c, pos, from }, from ? (c ? `${name(a)}和${name(c)}互換守位` : `${name(a)}改守${pos}`) : `${name(a)}上場守${pos}`)) done();
  };
  const tools = (x: React.ReactNode) => <div className="tools">{undo}{x}<button className="ghost" onClick={() => ui.open(<HalfSheet gid={g.id} />)}>換局</button></div>, field = <button className="ghost" onClick={() => openField('def')}>換守備</button>, pit = P.who(p, '投手'), t = P.tally(p, pit);
  const throwIt = (r: string, w: string) => rec('p', { r, rid: pit }, r === 'ball' && p.c[0] === 3 ? '四壞球保送' : r === 'strike' && p.c[1] === 2 ? '三振' : w);
  let main;
  if (mode !== 'rec') main = <><h1 style={{ fontSize: 26 }}>換人和守備調整</h1><p className="dim">點球場上的位置，再選誰來守。選場上的人會互換，選替補會上場。</p><FieldMap g={now} sel={sel} pick={setSel} /><div className="tools">{undo}<button onClick={() => { setSel(null); setMode('rec'); scrollTo(0, 0); }}>回到記錄</button></div></>;
  else if (pend) main = <Advance g={g} p={p} res={pend.res} cancel={() => setPend(null)} ok={d => { if (ab(pend.res, d)) setPend(null); }} />;
  else if (p.bat) main = !p.order.length ? <><p>棒次沒有人，請先到換守備安排球員。</p>{tools(field)}</> : <><Bases g={g} p={p} runner={b => ui.open(<RunSheet gid={g.id} b={b} rid={p.b[b - 1]!} />)} pinch={() => ui.open(<PinchSheet gid={g.id} b={0} out={P.batter(p)} />)} />
    <p className="dim" style={{ textAlign: 'center', marginTop: 4 }}>{claims.some(c => c.id === P.batter(p)) || !p.b.some(Boolean) ? by(P.batter(p)) : '點壘上的跑者，可記盜壘、得分、出局或代跑'}</p>
    <div className="keys">{(Object.keys(P.RES) as P.Res[]).map(r => <button key={r} className={P.RES[r][1] + (r === 'Q' ? ' wide' : '')} onClick={() => hit(r)}>{r === 'Q' ? '上壘了，但不確定是安打還是失誤' : P.RES[r][0]}</button>)}</div>
    {tools(<>{!p.all && <button className="ghost" onClick={() => ui.open(<PinchSheet gid={g.id} b={0} out={P.batter(p)} />)}>代打</button>}{field}</>)}</>;
  else main = <><div className="now"><span className="jer num">{man(g, pit).no || '–'}</span><div><p className="dim">投手</p><h1>{pit ? name(pit) : '還沒安排'}</h1><p><span className="num big2">{t.pn ?? 0}</span> 球</p></div><div className="cnt"><span>好球</span><Dots n={p.c[1]} m={2} /><span>壞球</span><Dots n={p.c[0]} m={3} /><span>出局</span><Dots n={p.outs} m={2} /></div></div>
    <p className="dim">{by('pitch')}</p>
    {pit && <><div className="pit"><button className="outk" onClick={() => throwIt('strike', '好球')}>好球</button><button onClick={() => throwIt('ball', '壞球')}>壞球</button><button onClick={() => throwIt('foul', '界外球')}>界外球</button><button className="hit" onClick={() => ui.open(<InPlaySheet gid={g.id} k={k} />)}>打進場</button></div>
      <div className="three"><button onClick={() => throwIt('hbp', '觸身球')}>觸身球</button><button onClick={() => rec('po', {}, '對方跑者出局')}>跑者出局</button><button onClick={() => rec('ra', {}, '對方得 1 分')}>對方得 1 分</button></div></>}
    {tools(<><button className={pit ? 'ghost' : ''} onClick={() => openField('quick')}>換投手</button>{field}{pit && <button className="ghost" onClick={() => ui.open(<CountSheet gid={g.id} rid={pit} />)}>修正球數</button>}</>)}</>;
  return <><div className="board">{(!net || L.pend > 3) && <div className="sync" role="status">{net ? `正在上傳 ${L.pend} 筆記錄` : `沒有網路，可以繼續記錄${L.pend ? `。${L.pend} 筆等待上傳` : ''}`}</div>}<div className="in"><a href={to(`game-${g.id}`)}>離開</a><div className="pts num">{P.sum(p.us)} : {P.sum(p.them)}<br /><small>我們　{g.opp}</small></div><div style={{ textAlign: 'right' }}>{p.i} 局{p.bat === p.first ? '上' : '下'}<br /><Clock g={g} /></div></div></div>
    <div className="stage"><div className="in">{mode === 'rec' && !pend && P.fresh(L) && <div className="row sp began"><b>我們{p.first ? '先攻，先打擊' : '後攻，先守備'}</b>{s.isStaff ? <button className="ghost" onClick={() => ui.open(<StartSheet g={g} />)}>選錯了，修改</button> : <span className="dim">不對的話請教練修改</span>}</div>}{main}</div></div>{sel !== null && <Tray g={now} sel={sel} done={done} choose={choose} />}
    <div className="in"><section className="row"><button onClick={() => ui.open(<ScoreSheet gid={g.id} us={p.us} them={p.them} />)}>修正比分</button>{s.isStaff && <button className="red" onClick={() => ui.open(<EndSheet gid={g.id} />)}>結束比賽</button>}</section><BoxView g={g} L={L} /></div></>;
}
