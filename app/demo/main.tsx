import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { entry, fmt, guest } from '../src/games';
import { emptyPlayer, mask, POS, type Game, type PlayEv, type Player } from '../src/model';
import { NextView } from '../src/nextgame';
import * as P from '../src/play';
import { Ctx, type Session } from '../src/session';
import { UiProvider, useUi } from '../src/ui';
import '../src/style.css';

/* 全部是虛構的範例 */
const NAMES = ['王小宇', '李阿哲', '張大樹', '陳小杰', '林安安', '黃小辰', '周樂樂', '許小恩', '吳凱凱', '鄭阿德', '蔡小凡', '劉子子'];
const players = NAMES.map((name, i) => ({ ...emptyPlayer, id: `p${i}`, name, no: i % 3 ? '' : String(i + 1), pos: i < 9 ? [POS[i]] : [] }) as Player);
const roster = (n: number, k = 0) => [...players.slice(0, n - 1).map((p, i) => ({ ...entry(p), id: `r${i}`, pos: i < k ? POS[i] : '' })), ...(n ? [{ ...guest('支援學長 A'), id: 'g' }] : [])];
const base = { id: 'demo', date: '2026-12-26', time: '10:30', meet: '09:45', opp: '藍鯨隊', venue: '河堤棒球場', type: '聯賽', side: '未定', mins: 90, need: 9, note: '', status: 'draft', moved: false, roster: [], pids: [] } as unknown as Game;
const G = (x: object) => ({ ...base, ...x }) as Game, T = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

const started = (first: boolean) => G({ status: 'live', roster: roster(12, 9), live: P.begin(roster(12, 9), first, false, 0) });
const play = (g: Game, plan: (P.Res | string)[]) => {
  const evs: PlayEv[] = [];
  for (const x of plan) { const p = P.replay(g, evs).p, n = evs.length + 1, ab = Object.hasOwn(P.RES, x), [r, end, k] = x.split('/');
    evs.push({ id: `e${n}`, uid: 'a', nick: '小宇媽媽', t: n, ts: { seconds: n, nanoseconds: 0 } as never, k: ab ? 'ab' : 'p', x: { key: P.key(p), ...(ab ? { rid: P.batter(p), res: x, d: P.guess(p, x as P.Res) } : { r, rid: P.who(p, '投手'), ...(end ? { end, n: +(k ?? 0) } : {}) }) } }); }
  return { ...P.replay(g, evs), evs, pend: 0, server: true };
};
const top = ['H1', 'H2', 'GO', 'H1', 'K', 'FO'], field = ['strike', 'foul', 'ball', 'play/out', 'play/h/0', 'strike', 'strike', 'strike', 'ball', 'play/h/1', 'ball', 'strike'];
const bat = started(true), more = [...top, 'play/out', 'play/h/0', 'play/dp', 'H1', 'BB', 'GO'], done = play(bat, [...top, ...field, 'play/out', 'H3', 'H1', 'K']);
const STAGES: [string, string, Date, Game, ReturnType<typeof play> | null][] = [
  ['還有 8 天', '只留時間地點，不佔版面', T(18, 20), G({}), null],
  ['前 3 天', '看人夠不夠、誰會到', T(23, 20), G({ roster: roster(7) }), null],
  ['前一天', '看幾點集合、在哪裡', T(25, 20), G({ roster: roster(12), note: '記得帶深色球衣和水壺' }), null],
  ['當天早上', '倒數集合時間', T(26, 7, 35), G({ status: 'set', roster: roster(12), note: '記得帶深色球衣和水壺' }), null],
  ['集合後', '開打前 1 小時起，教練排守位', T(26, 9, 50), G({ status: 'set', roster: roster(12, 3) }), null],
  ['守位排好', '這時才出現球場和棒次', T(26, 10, 18), G({ status: 'set', roster: roster(12, 9) }), null],
  ['比賽中：進攻', '比分、壘包、現在誰打擊', T(26, 10, 55), bat, play(bat, more)],
  ['比賽中：防守', '比分、投手和用球數', T(26, 10, 45), bat, play(bat, [...top, ...field])],
  ['剛打完', '結果和表現，留到當天結束', T(26, 12, 20), G({ status: 'done', roster: bat.roster, live: { ...bat.live!, end: 1, sum: P.summary(done.p, bat.roster) } }), null],
];
const ROLES = ['教練', '家長', '沒登入'] as const;
const later: [string, string, string][] = [['2027-01-02', '飛鷹隊', '14:00，社區棒球場'], ['2027-01-09', '山貓隊', '09:00，河堤棒球場']];

function Page() {
  const ui = useUi(), [i, set] = useState(4), [role, setRole] = useState(0), [name, why, now, g0, live] = STAGES[i], open = role === 2;
  // 沒登入的人看到的名字遮住一個字，和正式網站相同
  const hide = (g: Game): Game => open ? { ...g, roster: g.roster.map(r => ({ ...r, name: mask(r.name) })) } : g;
  const s = { phase: 'in', uid: open ? '' : 'a', isAdmin: false, isStaff: role === 0, inTeam: !open, kids: role === 1 ? ['p7'] : [], asks: [], who: { uid: 'a', nick: '範例', tid: 'demo' }, team: { id: 'demo', name: '範例少棒隊', mins: 90, need: 9, hide: false }, teams: [], staff: null, players, games: [g0], league: { gone: [], data: null, conf: null } } as unknown as Session;
  const pick = (n: number) => { set(n); scrollTo(0, 0); };
  return <Ctx.Provider value={s}><div className="try"><div className="in"><p><b>試用：點選時段</b>　{why}</p><div className="scroll">{STAGES.map(([t], k) => <button key={t} aria-pressed={k === i} onClick={e => { pick(k); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' }); }}>{t}</button>)}</div>
    <div className="row"><span>誰在看：</span>{ROLES.map((t, k) => <button key={t} aria-pressed={k === role} onClick={() => setRole(k)}>{t}</button>)}<span className="dim">現在是 {fmt(`2026-12-${now.getDate()}`)}{String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</span></div></div></div>
    <header className="teambar"><div className="in"><b>範例少棒隊</b><span className="dim">所有球隊</span></div></header>
    <main key={name + role} onClickCapture={e => { if ((e.target as Element).closest('button')) { e.stopPropagation(); ui.toast('試用頁只看首頁的樣子，按鈕不會真的打開'); } }}>
      <NextView g={hide(g0)} L={live} now={now} />
      <div className="in"><section><div className="row sp"><h2>接下來的比賽</h2>{role === 0 && <button className="go">建立比賽</button>}</div><ul>{later.map(([d, o, t]) => <li key={d}><button className="item"><span className="num">{fmt(d).split('（')[0]}<br />（{fmt(d).split('（')[1]}</span><span><b>對 {o}</b><br /><span className="dim">{t}</span></span><span><span className="tag">籌備中</span></span></button></li>)}</ul></section></div></main></Ctx.Provider>;
}
const css = `.try{position:sticky;top:0;z-index:5;background:#ffd84d;color:#17201a;padding:10px 0;font-size:15px}.try .scroll{display:flex;gap:6px;overflow-x:auto;margin:8px 0;padding-bottom:4px}.try button{flex:none;background:transparent;border:1.5px solid #17201a;color:#17201a;min-height:44px;padding:4px 14px}.try button[aria-pressed=true]{background:#17201a;color:#fff}.try .dim{color:#17201a}.try .row{gap:6px}`;
createRoot(document.getElementById('root')!).render(<><style>{css}</style><UiProvider><Page /></UiProvider></>);
