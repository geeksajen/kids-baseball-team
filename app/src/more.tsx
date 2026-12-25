import { collection, getDocs, limit, orderBy, query, waitForPendingWrites } from 'firebase/firestore';
import { useState } from 'react';
import { db, google, leave, wipeNext } from './firebase';
import type { Game, GameData, LogEntry, Staff, Team } from './model';
import { LeagueSection } from './leagueui';
import * as ops from './ops';
import { base, CodeSheet, Do, linkText } from './players';
import { change, codes, forget, passLink, me, NONAME, useDocData, useList, useS } from './session';
import { CopyBox, Field, say, Sheet, useUi } from './ui';

const inLine = /\bLine\//i.test(navigator.userAgent);
/** 隊務用 Google 登入。Google 不允許在 LINE 內建瀏覽器登入，所以引導到外部瀏覽器 */
export function GoogleButton({ className = 'go' }: { className?: string }) {
  if (inLine) return <p><a href={`${base()}?openExternalBrowser=1`} style={{ color: 'inherit', fontWeight: 700 }}>用外部瀏覽器開啟，再登入 Google</a></p>;
  return <Do className={className} label="用 Google 登入" act={google} />;
}
function NickSheet() {
  const s = useS(), ui = useUi(), [v, set] = useState(s.who.nick);
  return <Sheet title="怎麼稱呼你" go="儲存" act={async () => {
    const nick = v.trim(); if (!nick) return ui.toast('請填稱呼');
    await ops.rename(db, s.who.uid, nick, s.isStaff, s.member?.pass ?? ''); if (s.member) me.set({ nick, pass: s.member.pass }); ui.close(); ui.toast('已儲存');
  }}><Field label="稱呼"><input value={v} maxLength={12} onChange={e => set(e.target.value)} /></Field></Sheet>;
}
function TeamSheet({ t }: { t: Team }) {
  const ui = useUi(), [name, setName] = useState(t.name), [mins, setMins] = useState(String(t.mins)), [need, setNeed] = useState(String(t.need));
  return <Sheet title="球隊設定" go="儲存" act={async () => {
    const x = { name: name.trim(), mins: +mins, need: +need };
    if (!x.name) return ui.toast('請填隊名'); if (!(x.mins >= 10 && x.mins <= 300)) return ui.toast('限時請填 10 到 300 分鐘'); if (!(x.need >= 1 && x.need <= 30)) return ui.toast('人數請填 1 到 30');
    await ops.setTeam(db, x); ui.close(); ui.toast('已儲存');
  }}><Field label="隊名"><input value={name} maxLength={20} onChange={e => setName(e.target.value)} /></Field>
    <div className="two"><Field label="預設限時（分鐘）"><input inputMode="numeric" value={mins} onChange={e => setMins(e.target.value.replace(/\D/g, ''))} /></Field><Field label="預設需要人數"><input inputMode="numeric" value={need} onChange={e => setNeed(e.target.value.replace(/\D/g, ''))} /></Field></div></Sheet>;
}
function PassSheet() {
  const ui = useUi();
  return <Sheet title="更換通行碼？" go="更換" red act={async () => { const p = await ops.setPass(db); ui.close(); ui.toast(`新的通行碼是 ${p}`); }}>
    <p>之前貼到群組的連結會全部失效，要重新貼一次新的。孩子的家庭連結仍然有效，不用重發。</p></Sheet>;
}
function LeaveSheet() {
  const s = useS(), ui = useUi(), mine = codes.get(), kids = s.google ? [] : (s.players ?? []).filter(p => s.kids.includes(p.id) && mine[p.id]);
  return <Sheet title="登出？" go="登出" red act={async () => {
    // 登出會清掉這支手機的暫存，沒上傳的比賽記錄要先傳完
    if (!await Promise.race([waitForPendingWrites(db).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 4000))])) return ui.toast('還有資料沒上傳，請連上網路再登出');
    forget(); wipeNext(); await leave(); history.replaceState(null, '', location.pathname); location.reload();
  }}><p>{s.google ? '這支手機會清除球隊資料並登出 Google 帳號。下次用同一個帳號登入，權限和孩子都還在。' : '這支手機會清除球隊資料，下次要重新輸入通行碼。球隊的資料不受影響。'}</p>
    {kids.length > 0 && <><p className="note"><b>登出後，這支手機就不能再修改{kids.map(p => p.name).join('、')}的資料。</b>之後想找回，請先複製家庭連結存起來。</p><CopyBox label="家庭連結" text={kids.map(p => linkText(p.name, mine[p.id], s.pass)).join('\n\n')} /></>}</Sheet>;
}
function StaffSheet({ id, m }: { id: string; m: Staff }) {
  const ui = useUi(), set = async (x: Partial<Staff>) => { await ops.setStaff(db, id, x); ui.close(); ui.toast('已儲存'); };
  return <Sheet title={m.name}><div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
    <Do label={m.title === '教練' ? '移除教練稱號' : '加上教練稱號'} act={() => set({ title: m.title === '教練' ? '' : '教練' })} />
    <Do label={m.role === 'admin' ? '改為隊務' : '改為管理員'} act={() => set({ role: m.role === 'admin' ? 'staff' : 'admin' })} />
    <Do red label={m.status === 'active' ? '停用權限' : '恢復權限'} act={() => set({ status: m.status === 'active' ? 'off' : 'active' })} /></div></Sheet>;
}

function StaffArea() {
  const s = useS(), ui = useUi(), pass = s.pass;
  const staff = useList<Staff>(() => query(collection(db, 'staff')), 'staff'), asks = useList<{ name: string }>(s.isAdmin ? () => query(collection(db, 'requests')) : null, `req|${s.isAdmin}`);
  const [n, setN] = useState(20), logs = useList<Omit<LogEntry, 'id'>>(() => query(collection(db, 'log'), orderBy('at', 'desc'), limit(n)), `log|${n}`) as LogEntry[] | null;
  // 連續排守位或棒次會產生很多筆，合併成一列；還原時回到這一串修改之前
  const groups = (logs ?? []).reduce<{ e: LogEntry; n: number }[]>((a, e) => {
    const top = a.at(-1);
    if (top && e.gid && (top.e.gid === e.gid || e.what === '匯入聯盟賽程') && top.e.what === e.what && top.e.uid === e.uid && /^(排守備位置|調整棒次|匯入聯盟賽程)/.test(e.what)) { top.e = { ...e, at: top.e.at }; top.n++; } else a.push({ e, n: 1 });
    return a;
  }, []);
  const back = async (e: LogEntry) => {
    if (e.gid) {
      const g = s.games?.find(x => x.id === e.gid); if (!g) return ui.toast('找不到這場比賽'); if (g.live) return ui.toast('比賽已經開始記錄，不能從這裡還原');
      const { id: _, ...old } = e.before as Game; change(s.who, g, old as GameData, `還原：${e.what.replace(/^(還原：)+/, '').replace(/（對 .*$/, '')}`, x => ui.toast(say(x)));
      return ui.toast('已還原成修改前的資料');
    }
    const p = s.players?.find(x => x.id === e.pid); if (!p) return ui.toast('球員已經不在了'); await ops.restore(db, s.who, p, e); ui.toast('已還原成修改前的資料'); };
  const exportAll = async () => {
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), team: s.team };
    const plays: Record<string, unknown[]> = {}; for (const g of s.games ?? []) if (g.live) plays[g.id] = (await getDocs(collection(db, 'games', g.id, 'ev'))).docs.map(d => ({ id: d.id, ...d.data() })); out.plays = plays;
    for (const c of ['players', 'games', 'aliases', 'league', 'staff', 'log']) out[c] = (await getDocs(collection(db, c))).docs.map(d => ({ id: d.id, ...d.data() }));
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })), d = new Date();
    a.href = u; a.download = `team-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return <>
    {!!asks?.length && <section><h2>申請成為隊務</h2><ul>{asks.map(a => <li key={a.id} className="row sp"><b>{a.name}</b><span className="row"><Do className="go" label="核准" act={() => ops.approve(db, a.id, a.name)} /><Do label="拒絕" act={() => ops.reject(db, a.id)} /></span></li>)}</ul><p className="dim">稱呼是對方自己填的，請先私下確認是本人。</p></section>}
    <section><h2>邀請家長</h2><p>把這段文字貼到 LINE 群組，家長點連結就能直接進來，不用輸入通行碼。有連結的人都看得到球隊資料，請不要貼到公開的地方。</p>{pass ? <CopyBox label="球隊連結和通行碼" text={`${s.team!.name} 紀錄簿，點連結直接進入：\n${passLink(base(), pass)}\n\n連結打不開時：${base()}\n通行碼：${pass}`} /> : <p className="dim">讀取中…</p>}
      {s.isAdmin && <div className="row" style={{ marginTop: 10 }}><button onClick={() => ui.open(<PassSheet />)}>更換通行碼</button><button onClick={() => ui.open(<TeamSheet t={s.team!} />)}>球隊設定</button></div>}</section>
    <LeagueSection />
    <section><h2>隊務名單</h2><ul>{(staff ?? []).map(m => <li key={m.id} className="row sp"><span><b>{m.name}</b> <span className="tag">{m.role === 'admin' ? '管理員' : '隊務'}</span> {m.title && <span className="tag">{m.title}</span>} {m.status === 'off' && <span className="tag warn">已停用</span>}</span>{s.isAdmin && m.id !== s.who.uid && <button onClick={() => ui.open(<StaffSheet id={m.id} m={m} />)}>管理</button>}</li>)}</ul>
      <p className="dim">要新增隊務，請對方進入球隊後，在「更多」用 Google 登入並提出申請。{s.isAdmin && (staff ?? []).filter(m => m.role === 'admin' && m.status === 'active').length < 2 && '建議設定兩位管理員，以免其中一位無法登入。'}</p></section>
    <section><h2>修改紀錄</h2><ul className="logs">{groups.map(({ e, n }) => <li key={e.id}><span><b>{e.what}</b>{n > 1 && `，共 ${n} ${e.what === '匯入聯盟賽程' ? '場' : '次'}`}<br /><span className="dim">{e.at.toDate().toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}，{e.nick}</span></span>{e.before && <Do label="還原" act={() => back(e)} />}</li>)}</ul>{logs?.length === n && <button onClick={() => setN(n + 30)}>看更早的紀錄</button>}<p className="dim">沒有登入的人，稱呼是自己填的，只供參考。</p></section>
    {s.isAdmin && <section><h2>備份</h2><p className="dim">免費版沒有自動備份，建議每個月匯出一次。檔案含有孩子的資料，請妥善保管。</p><div style={{ marginTop: 10 }}><Do label="匯出全部資料" act={exportAll} /></div></section>}</>;
}

export function MorePage() {
  const s = useS(), ui = useUi(), ask = useDocData<{ name: string }>(s.google && !s.isStaff ? `requests/${s.who.uid}` : null);
  return <div className="in"><section><h1>更多</h1><div className="note">你目前以「{s.who.nick}」的稱呼使用{s.isStaff && `，身分是${s.isAdmin ? '管理員' : '隊務'}`}。<div className="row" style={{ marginTop: 10 }}><button onClick={() => ui.open(<NickSheet />)}>{s.who.nick === NONAME ? '填寫稱呼' : '修改稱呼'}</button><button onClick={() => ui.open(<CodeSheet />)}>輸入家庭短碼</button><button onClick={() => ui.open(<LeaveSheet />)}>登出</button></div></div></section>
    {s.isStaff ? <StaffArea /> : <section><h2>教練與隊務</h2><p>家長不需要登入。只有要管理球隊的人，才用 Google 帳號登入並申請。</p><div style={{ marginTop: 10 }}>
      {!s.google ? <GoogleButton /> : ask === undefined ? null : ask ? <p className="note">已送出申請，等管理員核准。</p> : <Do className="go" label="申請成為隊務" act={() => ops.askStaff(db, s.who.uid, s.who.nick)} />}</div></section>}</div>;
}
