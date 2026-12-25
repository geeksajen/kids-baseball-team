import { collection, limit, orderBy, query } from 'firebase/firestore';
import { useState } from 'react';
import { Account, GoogleButton } from './account';
import { db } from './firebase';
import type { Game, GameData, LogEntry, Parent, Staff, Team } from './model';
import { LeagueSection } from './leagueui';
import * as ops from './ops';
import { ClaimSheet, Do } from './players';
import { change, go, to, useList, useS, share } from './session';
import { enter, pastOf, sim } from './sim';
import { CopyBox, Field, say, Sheet, useUi } from './ui';

function TeamSheet({ t }: { t: Team }) {
  const s = useS(), ui = useUi(), [name, setName] = useState(t.name), [mins, setMins] = useState(String(t.mins)), [need, setNeed] = useState(String(t.need));
  return <Sheet title="球隊設定" go="儲存" act={async () => {
    const x = { name: name.trim(), mins: +mins, need: +need };
    if (!x.name) return ui.toast('請填隊名'); if (!(x.mins >= 10 && x.mins <= 300)) return ui.toast('限時請填 10 到 300 分鐘'); if (!(x.need >= 1 && x.need <= 30)) return ui.toast('人數請填 1 到 30');
    await ops.setTeam(db, s.who.tid, x); ui.close(); ui.toast('已儲存');
  }}><Field label="隊名"><input value={name} maxLength={20} onChange={e => setName(e.target.value)} /></Field>
    <div className="two"><Field label="預設限時（分鐘）"><input inputMode="numeric" value={mins} onChange={e => setMins(e.target.value.replace(/\D/g, ''))} /></Field><Field label="預設需要人數"><input inputMode="numeric" value={need} onChange={e => setNeed(e.target.value.replace(/\D/g, ''))} /></Field></div></Sheet>;
}
function StaffSheet({ id, m }: { id: string; m: Staff }) {
  const s = useS(), ui = useUi(), run = (f: () => Promise<unknown>) => async () => { await f(); ui.close(); ui.toast('已儲存'); };
  return <Sheet title={m.name}><div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
    <Do label={m.title === '教練' ? '改為隊務' : '改為教練'} act={run(() => ops.setStaff(db, s.who, id, { title: m.title === '教練' ? '隊務' : '教練' }))} />
    <Do label="設為管理員，可以管理所有球隊" act={run(() => ops.addAdmin(db, id, m.name))} />
    <Do red label={m.status === 'active' ? '停用權限' : '恢復權限'} act={run(() => ops.setStaff(db, s.who, id, { status: m.status === 'active' ? 'off' : 'active' }))} /></div><p className="dim" style={{ marginTop: 10 }}>教練和隊務的權限相同，都只管這一隊。</p></Sheet>;
}
const useName = () => { const ps = useS().players; return (pid: string) => ps?.find(p => p.id === pid)?.name ?? '（已刪除）'; };
/** 這個人能處理的申請：教練的申請只有管理員能核准 */
export const useAsks = () => { const s = useS(); return s.isStaff ? s.asks.filter(a => a.pid || s.isAdmin) : []; };
function Review() {
  const s = useS(), ui = useUi(), name = useName(), asks = useAsks();
  if (!asks.length) return <section><p>目前沒有等待審核的申請。</p></section>;
  return <section><ul>{asks.map(a => <li key={a.id} className="row sp"><span><b>{a.nick}</b><br />{a.pid ? `認領 ${name(a.pid)}` : '申請成為教練'}</span><span className="row"><Do className="go" label="核准" act={async () => { await ops.approve(db, s.who, a); ui.toast('已核准'); }} /><Do label="拒絕" act={() => ops.dropAsk(db, s.who, a.id)} /></span></li>)}</ul><p className="dim">稱呼可以自己改，請先私下確認是本人。核准家長後，對方看得到全隊的全名，也能記錄比賽。</p></section>;
}
function People() {
  const s = useS(), ui = useUi(), T = `teams/${s.who.tid}`, key = `${s.uid}|${s.who.tid}`, name = useName(), staff = useList<Staff>(() => query(collection(db, `${T}/staff`)), `staff|${key}`), parents = useList<Parent>(() => query(collection(db, `${T}/parents`)), `parents|${key}`);
  return <><section><h2>教練與隊務</h2><ul>{(staff ?? []).map(m => <li key={m.id} className="row sp"><span><b>{m.name}</b> <span className="tag">{m.title}</span> {m.status === 'off' && <span className="tag warn">已停用</span>}</span>{s.isAdmin && <button onClick={() => ui.open(<StaffSheet id={m.id} m={m} />)}>管理</button>}</li>)}{!staff?.length && <li className="dim">還沒有，目前由管理員管理</li>}</ul>
      <p className="dim">新增教練：請對方打開這支球隊的「登入」，登入後按「申請成為教練」，由管理員核准。</p></section>
    <section><h2>認領的家長</h2><ul>{(parents ?? []).map(p => <li key={p.id} className="row sp"><span><b>{p.nick}</b><br /><span className="dim">{p.kids.map(name).join('、')}</span></span><Do label="取消認領" act={async () => { await ops.dropParent(db, s.who, p.id); ui.toast('已取消'); }} /></li>)}{!parents?.length && <li className="dim">還沒有</li>}</ul></section></>;
}
function TeamArea() {
  const s = useS(), ui = useUi(), t = s.team!;
  return <><section><h2>基本設定</h2><dl className="kv"><dt>隊名</dt><dd>{t.name}</dd><dt>每場限時</dt><dd>{t.mins} 分鐘</dd><dt>需要人數</dt><dd>{t.need} 人</dd></dl><div className="row" style={{ marginTop: 12 }}><button onClick={() => ui.open(<TeamSheet t={t} />)}>修改設定</button>
    {s.isAdmin && <Do label={t.hide ? '在首頁顯示這支球隊' : '從首頁隱藏這支球隊'} act={() => ops.setTeam(db, s.who.tid, { hide: !t.hide })} />}</div></section><LeagueSection /></>;
}
function Logs() {
  const s = useS(), ui = useUi(), T = `teams/${s.who.tid}`, key = `${s.uid}|${s.who.tid}`;
  const [n, setN] = useState(20), logs = useList<Omit<LogEntry, 'id'>>(() => query(collection(db, `${T}/log`), orderBy('at', 'desc'), limit(n)), `log|${key}|${n}`) as LogEntry[] | null;
  // 連續排守位或棒次會產生很多筆，合併成一列；還原時回到這一串修改之前
  const groups = (logs ?? []).reduce<{ e: LogEntry; n: number }[]>((a, e) => {
    const top = a.at(-1);
    if (top && e.gid && (top.e.gid === e.gid || e.what === '匯入聯盟賽程') && top.e.what === e.what && top.e.uid === e.uid && /^(排守備位置|調整棒次|勾選名單|匯入聯盟賽程)/.test(e.what)) { top.e = { ...e, at: top.e.at }; top.n++; } else a.push({ e, n: 1 });
    return a;
  }, []);
  const back = async (e: LogEntry) => {
    if (e.gid) {
      const g = s.games?.find(x => x.id === e.gid), drop = e.after === null;
      if (drop && g) return ui.toast('這場比賽已經還原過了'); if (drop) { await ops.undropGame(db, s.who, e.gid, e.before as GameData); return ui.toast('比賽已還原'); }
      if (!g) return ui.toast('這場比賽已經刪除，請先還原「刪除比賽」那一筆'); if (g.live) return ui.toast('比賽已經開始記錄，不能從這裡還原');
      const { id: _, ...old } = e.before as Game; change(s.who, g, old as GameData, `還原：${e.what.replace(/^(還原：)+/, '').replace(/（對 .*$/, '')}`, x => ui.toast(say(x)));
      return ui.toast('已還原成修改前的資料');
    }
    const p = s.players?.find(x => x.id === e.pid); if (!p) return ui.toast('球員已經不在了'); await ops.restore(db, s.who, p, e); ui.toast('已還原成修改前的資料'); };
  return <section><p className="dim">每次修改都會留下紀錄，按「還原」回到修改前。</p><ul className="logs">{groups.map(({ e, n }) => <li key={e.id}><span><b>{e.what}</b>{n > 1 && `，共 ${n} ${e.what === '匯入聯盟賽程' ? '場' : '次'}`}<br /><span className="dim">{e.at.toDate().toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}，{e.nick}</span></span>{e.before && <Do label="還原" act={() => back(e)} />}</li>)}</ul>{logs?.length === n && <button onClick={() => setN(n + 30)}>看更早的紀錄</button>}</section>;
}
function SimSheet() {
  const s = useS(), ui = useUi(), n = pastOf(s.games ?? []).length, m = (s.players ?? []).filter(p => p.status === 'active').length;
  return <Sheet title="模擬資料" go="開始模擬" act={async () => {
    if (!s.team || !s.players || !s.games) return ui.toast('讀取中，請再按一次'); if (!m) return ui.toast('還沒有球員，請先新增球員');
    const x = await ops.snap(db, s.who, s.team, s.players, s.games, s.league.conf, s.league.url); go('games'); enter(x);
  }}><p>用現有的 {m} 位球員，替過去的 {n} 場比賽產生打擊和投球記錄。聯盟有公布比分的，會照那個比分。今天還會多一場，可以試「開始比賽」。</p>
    <p style={{ marginTop: 10 }}><b>只有這支手機看得到，不會改到真的資料。</b>可以放心修改、刪除，也能換成教練、家長或沒登入的畫面。看完按最上面的「結束模擬」就恢復。</p></Sheet>;
}
const role = (s: ReturnType<typeof useS>) => s.isAdmin ? '管理員' : s.staff ? s.staff.title : s.kids.length ? '家長' : '';
const Me = () => <section><Account role={role(useS())} /></section>;
const PAGES: Record<string, [string, () => React.ReactNode]> = { review: ['待審核', Review], people: ['成員', People], team: ['球隊設定', TeamArea], log: ['修改紀錄', Logs], me: ['我的帳號', Me] };
/** 教練的「更多」是目錄，點進去才展開 */
function Index() {
  const s = useS(), ui = useUi(), n = useAsks().length, sub: Record<string, string> = { review: n ? '' : '目前沒有申請', people: '教練、隊務和認領的家長', team: s.league.conf ? '隊名、限時、聯盟賽程（同步中）' : '隊名、限時、聯盟賽程', log: '看誰改了什麼，可以還原', me: `${s.who.nick}，${role(s)}` };
  return <ul className="index">{Object.entries(PAGES).map(([k, [t]]) => <li key={k}><a className="item" href={to(`more-${k}`)}><span><b>{t}</b>{sub[k] && <><br /><span className="dim">{sub[k]}</span></>}</span>{k === 'review' && n > 0 && <span className="count">{n}</span>}<span aria-hidden="true">›</span></a></li>)}
    <li><button className="item" onClick={() => ui.open(<Sheet title="分享球隊"><p>貼到 LINE 群組，點了就能看，不用登入。</p><CopyBox label="球隊連結" text={`${s.team!.name} 紀錄簿：\n${share('games')}`} /></Sheet>)}><span><b>分享球隊連結</b><br /><span className="dim">貼到 LINE 群組</span></span><span aria-hidden="true">›</span></button></li>
    {s.isAdmin && !sim && <li><button className="item" onClick={() => ui.open(<SimSheet />)}><span><b>模擬資料</b><br /><span className="dim">用假數據試用所有功能，不影響真的資料</span></span><span aria-hidden="true">›</span></button></li>}</ul>;
}
/** 還沒有身分的人：說明家長和教練能做什麼。沒登入時整頁只有一個登入按鈕，登入後才出現各自的動作 */
function Join() {
  const s = useS(), ui = useUi(), mine = s.asks.find(a => a.uid === s.uid && !a.pid), kids = s.asks.filter(a => a.uid === s.uid && a.pid), name = (pid: string) => s.players?.find(p => p.id === pid)?.name ?? '';
  return <ul className="join">
    <li><h2>家長</h2><p>認領小孩後，可以看到隊員全名、幫忙記錄比賽。</p><p className="dim">由教練審核</p>
      {s.uid && <>{s.kids.length > 0 && <p>已認領：{s.kids.map(name).join('、')}</p>}{kids.map(a => <p key={a.id}>認領{name(a.pid)}的申請已送出，等教練審核。</p>)}<button className={s.kids.length || kids.length ? '' : 'go'} onClick={() => ui.open(<ClaimSheet />)}>{s.kids.length || kids.length ? '再認領一位' : '認領我的小孩'}</button></>}</li>
    <li><h2>教練、隊務</h2><p>管理{s.team!.name}的球員和比賽。帶好幾隊的話，每一隊各申請一次。</p><p className="dim">由管理員核准</p>
      {s.uid && (mine ? <><p>已送出申請，等管理員核准。</p><Do label="取消申請" act={() => ops.dropAsk(db, s.who, mine.id)} /></> : <Do label="申請成為教練" act={() => ops.ask(db, s.who, '')} />)}</li></ul>;
}
export function MorePage({ sub }: { sub: string }) {
  const s = useS(), P = s.isStaff ? PAGES[sub] : undefined;
  if (!s.uid) return <div className="in"><section><h1>登入</h1><p style={{ marginTop: 8 }}>只看比賽和名單，不用登入。以下兩種人才需要：</p><Join /><div style={{ marginTop: 20 }}><GoogleButton /></div></section></div>;
  if (P) { const [t, Body] = P; return <div className="in"><section><p className="dim"><a href={to('more')} style={{ color: 'inherit' }}>回到更多</a></p><h1 style={{ marginTop: 8 }}>{t}</h1></section><Body /></div>; }
  return <div className="in"><section><h1>更多</h1>{s.isStaff ? <Index /> : <><Account role={role(s)} /><Join /></>}</section></div>;
}
