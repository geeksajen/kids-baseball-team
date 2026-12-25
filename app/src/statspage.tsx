import { collection, limit, orderBy, query } from 'firebase/firestore';
import { sim } from './sim';
import { getDocsFromServer } from './store';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { db } from './firebase';
import { day, fmt, iso } from './games';
import type { Game, PlayEv, Player } from './model';
import { ip, replay, summary, sum } from './play';
import { change, go, to, useS } from './session';
import * as T from './stats';
import { mileCard, playerCard, teamCard } from './cards';
import { CardSheet } from './sharecard';
import { useUi } from './ui';

/* ---------- 期間：在各頁之間切換時記住 ---------- */
let kept: T.Span | null = null;
function useSpan(games: Game[]) {
  const [v, set] = useState(kept), all = T.spans(games, iso(new Date())), now = v !== null && all.includes(v) ? v : all[0];
  const bar = <div className="span" role="group" aria-label="統計期間">{all.map(x => <button key={x} aria-pressed={x === now} onClick={() => { kept = x; set(x); }}>{T.spanName(x)}</button>)}</div>;
  return { now, bar, list: T.inSpan(games, now) };
}

/* ---------- 結束後才更正或補傳的比賽 ----------
   摘要由教練或隊務的手機更新。開啟數據時檢查最近的比賽：每場先只讀最新一筆記錄，
   和上次核對過的不同，才讀整場重算，節省免費額度。更早的比賽，隊務打開該場比賽頁時會更新。 */
const DAYS = 30, SEEN = 'kbt-sum', looked = new Map<string, number>();
const load = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, string>; } catch { return {}; } };
function useFresh() {
  const s = useS(), { tid } = s.who, cur = useRef(s); cur.current = s;
  const todo = s.isStaff ? (s.games ?? []).filter(g => g.status === 'done' && g.live && (!g.live.sum || Date.now() - (g.live.end ?? 0) < DAYS * 864e5)).map(g => g.id).sort().join() : '';
  useEffect(() => {
    let on = true;
    const check = async (id: string) => {
      const k = `${tid}/${id}`, ev = collection(db, 'teams', tid, 'games', id, 'ev'); if (Date.now() - (looked.get(k) ?? 0) < 6e5) return;
      const last = (await getDocsFromServer(query(ev, orderBy('ts', 'desc'), limit(1)))).docs[0]?.id ?? '';
      const game = () => cur.current.who.tid === tid ? cur.current.games?.find(x => x.id === id && x.status === 'done' && x.live) : undefined, a = game(); if (!on || !a) return;
      const mark = `${last}|${a.live!.end}`;
      if (!a.live!.sum || load()[k] !== mark) {
        const evs = (await getDocsFromServer(query(ev))).docs.map(d => ({ id: d.id, ...d.data() }) as PlayEv), g = game(); if (!on || !g || g.live!.end !== a.live!.end) return;
        const now = summary(replay(g, evs).p, g.roster);
        if (!T.same(now, g.live!.sum)) change(cur.current.who, g, c => ({ live: { ...c.live!, sum: now } }), '更新比賽總結', e => { looked.delete(k); console.warn('sum', e); });
        else if (!sim) try { localStorage.setItem(SEEN, JSON.stringify({ ...load(), [k]: mark })); } catch { /* 無痕模式不能存，下次再核對 */ }
      }
      looked.set(k, Date.now());
    };
    void (async () => { for (const id of todo ? todo.split(',') : []) { if (!on) return; await check(id).catch(e => console.warn('sum', e)); } })();
    return () => { on = false; };
  }, [tid, todo]);
}

/* ---------- 共用 ---------- */
const md = (g: Game) => fmt(g.date).split('（')[0];
const When = ({ g }: { g: Game }) => <span>{md(g)}<br /><span className="dim">對 {g.opp}</span></span>;
const Fig = ({ v, t }: { v: string; t: string }) => <div><b className="num">{v}</b><span>{t}</span></div>;
const Facts = ({ of }: { of: [string, string | number][] }) => <dl className="facts">{of.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl>;
const Bar = ({ v, max, them }: { v: number; max: number; them?: boolean }) => <span className="bar"><i className={them ? 'them' : ''} style={{ '--v': v / max } as CSSProperties} /><span className="num">{v}</span></span>;

/* ---------- 個人頁 ---------- */
export function PlayerStats({ id }: { id: string }) {
  const { games } = useS(); useFresh();
  return games ? <PlayerBody id={id} games={games} /> : <p className="dim in" style={{ paddingBlock: 20 }}>讀取數據中…</p>;
}
function PlayerBody({ id, games }: { id: string; games: Game[] }) {
  const s = useS(), ui = useUi(), p = s.players?.find(x => x.id === id), team = s.team?.name ?? '', open = p && p.status !== 'hidden'; // 隱藏的球員不提供分享
  const { now, bar, list } = useSpan(games), me = T.isP(id), mine = list.filter(g => T.played(g, me)), t = T.total(mine, me), l3 = T.total(mine.slice(-3), me), m = T.miles(games, id), rows = [...mine].reverse();
  const pit = rows.map(g => ({ g, x: T.total([g], me) })).filter(r => r.x.pg), max = Math.max(1, ...pit.map(r => r.x.pn));
  return <><div className="hero more"><div className="in solo"><div>{bar}
    <div className="figs"><Fig v={T.avg(t.h, t.ab)} t="打擊率" /><Fig v={T.avg(t.on, t.obd)} t="上壘率" /><Fig v={T.avg(t.tb, t.ab)} t="長打率" /></div>
    <p className="dim" style={{ marginTop: 8 }}>{T.spanName(now)}，{t.g} 場 {t.pa} 打席{t.pa > 0 && t.pa < 20 && '。場次還少，數字起伏大是正常的'}</p>
    {open && t.g > 0 && <div className="row" style={{ marginTop: 16 }}><button onClick={() => ui.open(<CardSheet title="分享球員卡" file="player-card" kinds={t.pg ? ['打擊', '投球'] : undefined} make={(hide, k) => playerCard({ p, team, span: now, list, miles: m, hide, pitch: k === 1 })} />)}>分享球員卡</button></div>}</div></div></div>
    <div className="in">{m.goal && <p className="goal">再 {m.goal.left} {m.goal.unit}，就累計{m.goal.what} {m.goal.at} {m.goal.unit}了！</p>}
      <section><h2>每場打席</h2>{rows.length ? <><div className="key"><span><i className="on" />安打、保送、觸身（計入上壘率）</span><span><i />其他結果</span></div>
        <ul>{rows.map(g => { const a = T.results(g, me); return <li key={g.id} className="pas"><When g={g} /><div className="cells">{a.map((r, i) => <span key={i} className={T.ONB.includes(r) ? 'on' : ''}>{T.SHORT[r]}</span>)}{!a.length && <span className="none">沒有打席</span>}</div></li>; })}</ul></>
        : <p className="dim">這段期間還沒有比賽記錄。比賽結束後，數據會自動出現在這裡。</p>}
        {mine.length > 3 && <p className="note">最近三場上壘率 <b className="num">{T.avg(l3.on, l3.obd)}</b>，{T.spanName(now)}整體 <b className="num">{T.avg(t.on, t.obd)}</b></p>}</section>
      {t.pa + t.r + t.sb > 0 && <section><h2>打擊累計</h2><Facts of={[['打席', t.pa], ['打數', t.ab], ['安打', t.h], ['二壘安打', t.h2], ['三壘安打', t.h3], ['全壘打', t.hr], ['打點', t.rbi], ['得分', t.r], ['保送', t.bb], ['觸身球', t.hp], ['三振', t.k], ['盜壘', t.sb]]} /></section>}
      {t.pg > 0 && <section><h2>投球</h2><Facts of={[['出賽', t.pg], ['局數', ip(t.po)], ['用球數', t.pn], ['好球率', T.pct(t.ps, t.pn)], ['三振', t.pk], ['四死球', t.pbb], ['每局失分', T.per(t.pr * 3, t.po)], ['每局三振', T.per(t.pk * 3, t.po)]]} />
        <h3 style={{ marginTop: 20 }}>每場用球數</h3><ul>{pit.map(({ g, x }) => <li key={g.id} className="runs"><When g={g} /><span className="bars"><Bar v={x.pn} max={max} /></span><span className="dim num">{ip(x.po)}局</span></li>)}</ul></section>}
      <section><h2>里程碑</h2>{m.out.length ? <><p className="dim">從加入以來的紀錄，不受上面的期間影響。</p><ul>{m.out.map(x => <li key={x.t} className="mile"><span><b>{x.t}</b><br /><span className="dim">{day(x.g.date).getFullYear()}/{md(x.g)} 對 {x.g.opp}</span></span>{open && <button aria-label={`分享${x.t}`} onClick={() => ui.open(<CardSheet title="分享里程碑" file="milestone" make={hide => mileCard({ p, team, m: x, hide })} />)}>分享</button>}</li>)}</ul></> : <p className="dim">第一次出賽後就會開始累積。</p>}</section></div></>;
}

/* ---------- 球隊數據頁 ---------- */
type Col = [string, (t: T.Total) => string | number, (t: T.Total) => number];
const n = (name: string, f: (t: T.Total) => number): Col => [name, f, f], rate = (name: string, a: (t: T.Total) => number, b: (t: T.Total) => number): Col => [name, t => T.avg(a(t), b(t)), t => b(t) ? a(t) / b(t) : -1];
const BAT: Col[] = [n('出賽', t => t.g), n('打席', t => t.pa), n('安打', t => t.h), rate('打擊率', t => t.h, t => t.ab), rate('上壘率', t => t.on, t => t.obd), n('打點', t => t.rbi), n('得分', t => t.r), n('保送', t => t.bb), n('盜壘', t => t.sb)];
const PIT: [string, (t: T.Total) => string | number][] = [['出賽', t => t.pg], ['局數', t => ip(t.po)], ['用球數', t => t.pn], ['好球率', t => T.pct(t.ps, t.pn)], ['三振', t => t.pk], ['四死球', t => t.pbb], ['每局失分', t => T.per(t.pr * 3, t.po)]];
let sorted = '', opened = '戰績';
const Name = ({ p }: { p: Player }) => <a href={to(`player-${p.id}`)}>{p.name}</a>;

export function StatsPage() {
  const { players, games } = useS(); useFresh();
  return players && games ? <StatsBody players={players} games={games} /> : <p className="loading">讀取中…</p>;
}
function StatsBody({ players, games }: { players: Player[]; games: Game[] }) {
  const s = useS(), ui = useUi(), { now, bar, list } = useSpan(games), [by, setBy] = useState(sorted), [tab, setTab] = useState(opened), bar3 = useRef<HTMLDivElement>(null), t = T.total(list, () => true), R = T.scores(list), { win, lose, tie } = T.record(R), max = Math.max(1, ...R.flatMap(x => [x.us, x.them]));
  // players 已經依背號排好。不在名單上的人（單場支援、已刪除或隱藏的球員）合併成一列，全隊的合計才對得起來
  const shown = players.filter(p => p.status !== 'hidden'), ids = new Set(shown.map(p => p.id)), L = shown.map(p => ({ p, t: T.total(list, T.isP(p.id)) })).filter(x => x.t.g), rest: T.Pick = r => !r.pid || !ids.has(r.pid), other = T.total(list, rest);
  const plain = list.every(g => g.roster.every(r => !rest(r) || (r.guest && !r.pid && r.name !== '已刪除球員'))), otherName = plain ? '單場支援' : '支援與其他';
  const col = BAT.find(c => c[0] === by), rows = col ? [...L].sort((a, b) => col[2](b.t) - col[2](a.t)) : L, pit = L.filter(x => x.t.pg), kids = shown.filter(p => s.kids.includes(p.id)), sort = (k: string) => { sorted = k; setBy(k); };
  const star = (what: string, f: (t: T.Total) => number, show: (t: T.Total) => string, ok?: (t: T.Total) => boolean): ReactNode => { const b = T.best(L, f, ok); return b.length > 0 && <div key={what}><span className="dim">{what}</span><b>{b.length > 3 ? `${b.length} 人並列` : b.map((x, i) => <span key={x.p.id}>{i > 0 && '、'}<Name p={x.p} /></span>)}</b><span className="num">{show(b[0].t)}</span></div>; };
  const stars = [star('上壘率（至少 5 打席）', x => x.on / x.obd, x => T.avg(x.on, x.obd), x => x.pa >= 5 && x.obd > 0), star('安打', x => x.h, x => `${x.h} 支`), star('打點', x => x.rbi, x => `${x.rbi} 分`), star('得分', x => x.r, x => `${x.r} 分`), star('盜壘', x => x.sb, x => `${x.sb} 次`), star('投手三振', x => x.pk, x => `${x.pk} 次`)].filter(Boolean);
  const tabs = ['戰績', '打擊', ...(t.pg ? ['投手'] : [])], at = tabs.includes(tab) ? tab : '戰績';
  const cells = (x: T.Total) => BAT.map(c => <td key={c[0]} className="num">{c[1](x)}</td>), pcells = (x: T.Total) => PIT.map(c => <td key={c[0]} className="num">{c[1](x)}</td>);
  return <><div className="hero"><div className="in solo"><div><h1 style={{ margin: '0 0 14px' }}>{list.length ? `${win} 勝 ${lose} 敗${tie ? ` ${tie} 和` : ''}` : '還沒有比賽記錄'}</h1>{bar}
    <div className="figs quad"><Fig v={T.avg(t.h, t.ab)} t="打擊率" /><Fig v={T.avg(t.on, t.obd)} t="上壘率" /><Fig v={T.per(sum(R.map(x => x.us)), R.length)} t="每場得分" /><Fig v={T.per(sum(R.map(x => x.them)), R.length)} t="每場失分" /></div>
    {(list.length > 0 || kids.length > 0) && <div className="row" style={{ marginTop: 16 }}>{list.length > 0 && <button onClick={() => ui.open(<CardSheet title="分享球隊戰績" file="team-record" make={hide => teamCard({ team: s.team?.name ?? '', span: now, list, players, hide })} />)}>分享戰績</button>}{kids.map(p => <button key={p.id} className="ghost" onClick={() => go(`player-${p.id}`)}>看{p.name}的數據</button>)}</div>}</div></div></div>
    {list.length > 0 && <div className="steps tabs" ref={bar3} role="group" aria-label="數據分類"><div className="in">{tabs.map(x => <button key={x} aria-current={x === at ? 'true' : undefined} onClick={() => { opened = x; setTab(x); const y = bar3.current!.previousElementSibling!.getBoundingClientRect().bottom + scrollY; if (scrollY > y) scrollTo(0, y); }}>{x}</button>)}</div></div>}
    <div className="in">{list.length ? <>{at === '戰績' && <><section><h2>各場得分與失分</h2><div className="key"><span><i className="on" />我們得分</span><span><i className="them" />對手得分</span></div>
      <ul>{[...R].reverse().map(({ g, us, them }) => <li key={g.id}><button className="plain" onClick={() => go(`game-${g.id}`)}><span className="runs"><When g={g} /><span className="bars"><Bar v={us} max={max} /><Bar v={them} max={max} them /></span><span className="res"><b className={us > them ? 'win' : ''}>{us > them ? '勝' : us < them ? '敗' : '和'}</b></span></span></button></li>)}</ul></section>
      {stars.length > 0 && <section><h2>這段期間的亮點</h2><div className="stars">{stars}</div></section>}</>}
      {at === '打擊' && <section><h2>打擊數據</h2><p className="dim">預設依背號排列。點欄位名稱可以排序，點名字看個人頁。</p><div className="tbl" tabIndex={0} role="region" aria-label="打擊數據表"><table><thead><tr><th aria-sort={col ? undefined : 'ascending'}><button onClick={() => sort('')}>球員</button></th>{BAT.map(c => <th key={c[0]} aria-sort={c === col ? 'descending' : undefined}><button onClick={() => sort(c[0])}>{c[0]}{c === col && ' ▼'}</button></th>)}</tr></thead>
        <tbody>{rows.map(x => <tr key={x.p.id}><td><Name p={x.p} /></td>{cells(x.t)}</tr>)}{other.g > 0 && <tr><td>{otherName}</td>{cells(other)}</tr>}<tr className="all"><td>全隊</td>{cells(t)}</tr></tbody></table></div></section>}
      {at === '投手' && <section><h2>投手數據</h2><div className="tbl" tabIndex={0} role="region" aria-label="投手數據表"><table><thead><tr><th>球員</th>{PIT.map(c => <th key={c[0]}>{c[0]}</th>)}</tr></thead><tbody>{pit.map(x => <tr key={x.p.id}><td><Name p={x.p} /></td>{pcells(x.t)}</tr>)}{other.pg > 0 && <tr><td>{otherName}</td>{pcells(other)}</tr>}</tbody></table></div></section>}
      <section><details><summary>怎麼算的</summary><p className="dim">打擊率是安打除以打數。上壘率是安打、保送、觸身球的次數，除以打席（不含犧牲打）。長打率是壘打數除以打數。只計入已結束且有記錄的比賽，勝敗依我們記錄的比分，「待確認」的打席先不計算。比賽結束後才更正的內容，會在教練或隊務開啟網站查看後更新。</p></details></section></> : <section><p>比賽結束後，戰績和球員數據會自動出現在這裡。</p></section>}</div></>;
}
