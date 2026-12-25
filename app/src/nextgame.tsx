import { useEffect, useState } from 'react';
import { fmt, holes, lined, played, stage, toM, type Stage } from './games';
import { Badge, FieldMap, ShareButton } from './gamepages';
import { StartSheet, useLive, type LiveView } from './livepage';
import type { Entry, Game } from './model';
import * as P from './play';
import { go, useS } from './session';
import { ResultButton } from './sharecard';
import { useUi } from './ui';

/* 球隊首頁最上面的區塊。依離比賽多久，決定大家這時候最需要看到什麼 */
export const useClock = () => { const [t, set] = useState(() => new Date()); useEffect(() => { const f = () => set(new Date()), i = setInterval(f, 30000); document.addEventListener('visibilitychange', f); return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); }; }, []); return t; };
const left = (m: number) => m < 60 ? `${m} 分鐘` : `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}`;
const HEAD: Record<Stage, (days: number) => string> = {
  far: d => `下一場比賽，還有 ${d} 天`, near: d => `下一場比賽，還有 ${d} 天`, eve: () => '明天比賽', today: () => '今天比賽', gather: () => '準備上場', past: () => '今天的比賽', live: () => '比賽進行中', over: () => '今天的比賽結束了',
};

/** 會到的人。自己的小孩排前面並標出來 */
function Names({ g }: { g: Game }) {
  const s = useS(), mine = (r: Entry) => !!r.pid && s.kids.includes(r.pid);
  return <ul className="names">{[...g.roster].sort((a, b) => +mine(b) - +mine(a)).map(r => <li key={r.id} className={mine(r) ? 'me' : ''}>{r.name}</li>)}</ul>;
}
function Kids({ g }: { g: Game }) {
  const s = useS(), kids = s.kids.flatMap(id => s.players?.find(p => p.id === id && p.status === 'active') ?? []), out = kids.filter(k => !g.roster.some(r => r.pid === k.id));
  return out.length ? <p className="ask">{out.map(k => k.name).join('、')}還不在名單上。能到的話，請到 LINE 群接龍。</p> : null;
}
function Count({ g }: { g: Game }) {
  const n = g.roster.length, lack = g.need - n;
  return <div className="fill"><p><span className="num big">{n}</span> / {g.need} 人　<b>{!n ? '還沒選人' : lack > 0 ? `還差 ${lack} 人` : '人數足夠'}</b></p><div className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, n / g.need * 100)}%` }} /></div></div>;
}
const Place = ({ g }: { g: Game }) => <p className="place"><b>{g.venue}</b><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(/球場|公園|壘/.test(g.venue) ? g.venue : `${g.venue} 棒球場`)}`} target="_blank" rel="noreferrer">用地圖找</a></p>;

const Score = ({ us, them, text }: { us: number; them: number; text: string }) => <div className="score"><p><span className="num">{us}</span><br />我們</p><i>:</i><p><span className="num">{them}</span><br />對手</p><b>{text}</b></div>;
function Order({ g }: { g: Game }) {
  const on = g.roster.filter(r => r.pos);
  return <ol className="order" style={{ gridTemplateRows: `repeat(${Math.ceil(on.length / 2)},auto)` }}>{on.map((r, i) => <li key={r.id}><span className="num">{i + 1}</span><b>{r.name}</b><span className="dim">{r.pos}</span></li>)}</ol>;
}

function Now({ g, L }: { g: Game; L: LiveView }) {
  const { p } = L, name = (id?: string) => g.roster.find(r => r.id === id)?.name ?? '', pit = P.who(p, '投手'), t = P.tally(p, pit), log = p.log.filter(e => !(e.k === 'p' && !e.end) && e.k !== 'fix').slice(-3).reverse();
  return <><div className="now2"><svg viewBox="0 0 92 70" role="img" aria-label={`壘上：${p.b.map((x, i) => x ? P.BASE[i + 1] : '').filter(Boolean).join('、') || '沒有人'}`}>{[[70, 40], [46, 16], [22, 40]].map(([x, y], i) => <path key={i} d={`M${x} ${y - 14}l14 14-14 14-14-14z`} fill={p.b[i] ? '#ffd84d' : 'none'} stroke={p.b[i] ? '#ffd84d' : '#fff'} strokeWidth="2.5" />)}</svg>
    <div>{p.bat ? <><p className="dim">現在打擊</p><p className="who1">{name(P.batter(p)) || '還沒安排'}</p><p className="dim">下一棒 {name(P.batter(p, 1))}</p></> : <><p className="dim">我們的投手</p><p className="who1">{name(pit) || '還沒安排'}</p><p className="dim">用球數 <span className="num">{t.pn ?? 0}</span></p></>}</div><p className="outs"><span className="num big">{p.outs}</span><br />出局</p></div>
    {log.length > 0 && <ul className="last">{log.map(e => <li key={e.id}>{P.text(e, name)}</li>)}</ul>}</>;
}
/** 賽後先看好的表現：有安打或打點的人 */
function Stars({ g }: { g: Game }) {
  const by = Object.entries(g.live?.sum?.by ?? {}).map(([id, t]) => ({ r: g.roster.find(r => r.id === id), h: t.h ?? 0, rbi: t.rbi ?? 0 })).filter(x => x.r && x.h + x.rbi > 0).sort((a, b) => b.h + b.rbi - a.h - a.rbi).slice(0, 3);
  return by.length ? <ul className="last">{by.map(({ r, h, rbi }) => <li key={r!.id}><b>{r!.name}</b>　{[h && `${h} 支安打`, rbi && `${rbi} 分打點`].filter(Boolean).join('，')}</li>)}</ul> : null;
}

export function NextView({ g, L, now }: { g: Game; L: LiveView | null; now: Date }) {
  const s = useS(), ui = useUi(), { at, days } = stage(g, now), m = now.getHours() * 60 + now.getMinutes(), meet = g.meet || g.time, wait = toM(meet) - m, late = m - toM(g.time), n = g.roster.length, ok = lined(g), set = g.status === 'set';
  const open = (t: string, main = true) => <button className={main ? 'lineup' : 'lineup ghost'} onClick={() => go(`game-${g.id}`)}>{t}</button>, see = open('查看出賽名單', false);
  const when = <p className="when"><b>{fmt(g.date)} {g.time}</b>{g.meet && `，${g.meet} 集合`}</p>, note = g.note && <p className="ask">{g.note}</p>, sc = played(g);
  let body, act, side = null;
  if (at === 'live') {
    body = L ? <><Score us={P.sum(L.p.us)} them={P.sum(L.p.them)} text={P.halfName(L.p)} /><Now g={g} L={L} /></> : <p>讀取比分中…</p>;
    act = <>{s.inTeam && <button onClick={() => go(`live-${g.id}`)}>進入比賽記錄</button>}{open('看完整記錄', !s.inTeam)}</>;
  } else if (at === 'over') {
    body = <>{sc ? <Score us={sc[0]} them={sc[1]} text={sc[0] > sc[1] ? '贏了' : sc[0] < sc[1] ? '輸了' : '平手'} /> : <p>還沒有比分。</p>}<Stars g={g} /></>; act = <><ResultButton g={g} />{open('看比賽記錄', false)}</>;
  } else if (at === 'past') {
    body = <>{when}<p>預定的比賽時間已經過了，沒有留下記錄。</p></>; act = s.isStaff ? open('整理這場比賽') : see;
  } else if (at === 'gather') {
    const put = 9 - holes(g).length;
    body = <><p className="when"><b>{late < 0 ? `還有 ${left(-late)}開打` : `預定 ${g.time} 開打`}</b></p><Place g={g} />{ok ? null : <><p className="ask">{s.isStaff ? `到場 ${n} 人，守位排了 ${put} / 9。` : put ? `教練正在排守位，已經排了 ${put} / 9。` : '教練正在安排守位和棒次，排好就會出現在這裡。'}</p>{!s.isStaff && <Names g={g} />}</>}</>;
    act = !s.isStaff ? see : !n ? open('選人') : !ok ? open('排守位和棒次') : !set ? open('確定名單') : <><button onClick={() => ui.open(<StartSheet g={g} />)}>開始比賽</button>{open('調整陣型', false)}</>;
    if (ok) side = <div className="lineup2"><FieldMap g={g} /><Order g={g} /></div>;
  } else if (at === 'today' || at === 'eve') {
    body = <><p className="meet"><span className="num">{meet}</span><b>{g.meet ? '集合' : '開打'}</b></p><p className="when">{at === 'today' && wait > 0 && <b>還有 {left(wait)}{g.meet ? '集合，' : '開打'}</b>}{g.meet && `${g.time} 開打`}</p><Place g={g} />{note}<Kids g={g} />{n > 0 && <><p className="going">{n < g.need ? `${n} 人會到，還差 ${g.need - n} 人` : `${n} 人會到`}</p><Names g={g} /></>}</>;
    act = !s.isStaff ? see : !n ? open('選人') : !set ? open('確認名單') : <><ShareButton g={g} />{open('修改名單', false)}</>;
  } else if (at === 'near') {
    body = <>{when}<Place g={g} />{note}<Count g={g} /><Kids g={g} />{n > 0 && <Names g={g} />}</>;
    act = !s.isStaff ? see : n < g.need ? open(n ? '繼續選人' : '選人') : !set ? open('確定名單') : <><ShareButton g={g} />{open('修改名單', false)}</>;
  } else { body = <>{when}<p>{g.venue}{n > 0 && `，已選 ${n} 人`}</p></>; act = s.isStaff ? open(n ? '修改名單' : '先選人', false) : n > 0 ? see : null; }
  return <div className={`hero next is-${at}`}><div className={`in${side ? '' : ' solo'}`}><div><p className="dim">{HEAD[at](days)}{(at === 'eve' || at === 'today') && `，${fmt(g.date)}`}</p><h1>對 {g.opp}</h1>{s.isStaff && at !== 'live' && at !== 'over' && (g.moved || set) && <p style={{ marginTop: 6 }}><Badge g={g} light /></p>}{body}{act && <div className="row acts">{act}</div>}</div>{side}</div></div>;
}
export function NextGame({ g }: { g: Game }) { return <NextView g={g} L={useLive(g.status === 'live' ? g : null)} now={useClock()} />; }
