import { collection, query } from 'firebase/firestore';
import { useState } from 'react';
import { Account, GoogleButton } from './account';
import { db } from './firebase';
import * as ops from './ops';
import { Do } from './players';
import { useList, useS } from './session';
import { SITES } from './sites';
import { Field, say, Sheet, useUi } from './ui';

/* 首頁：所有球隊。管理員在這裡新增球隊、管理其他管理員和備份 */
const day = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const download = (name: string, x: unknown) => { const u = URL.createObjectURL(new Blob([JSON.stringify(x, null, 1)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); };
function TeamAdd() {
  const ui = useUi(), [v, set] = useState('');
  return <Sheet title="新增球隊" go="新增" act={async () => { const n = v.trim(); if (!n) return ui.toast('請填隊名'); const id = await ops.addTeam(db, n); ui.close(); location.hash = `${id}/games`; ui.toast('球隊已建立'); }}><Field label="隊名"><input value={v} maxLength={20} onChange={e => set(e.target.value)} /></Field><p className="dim" style={{ marginTop: 10 }}>建立後，請教練登入並在該隊的「更多」申請，你核准後就能管理。</p></Sheet>;
}
function ClearSheet() {
  const ui = useUi();
  return <Sheet title="刪除舊版資料？" go="刪除" red act={async () => { const n = await ops.clearOld(db); ui.close(); ui.toast(n ? `已刪除 ${n} 筆舊資料` : '沒有舊資料了'); }}><p>這是搬移前留下的那一份，只有管理員讀得到。請先確認球隊、球員和比賽都正確，<b>刪除後不能還原</b>。</p></Sheet>;
}
function AdminArea() {
  const s = useS(), ui = useUi(), list = useList<{ name: string }>(() => query(collection(db, 'admins')), `admins|${s.uid}`);
  return <><section><h2>管理員</h2><ul>{(list ?? []).map(a => <li key={a.id} className="row sp"><b>{a.name}</b>{a.id !== s.uid && <Do label="移除" act={async () => { await ops.dropAdmin(db, a.id); ui.toast('已移除管理員權限'); }} />}</li>)}</ul><p className="dim">要增加管理員，先讓對方成為某一隊的教練，再到該隊的「更多」設定。{list?.length === 1 && '建議有兩位，以免其中一位無法登入。'}</p></section>
    <section><h2>備份</h2><p className="dim">免費版沒有自動備份，建議每個月匯出一次。檔案含有孩子的全名，請妥善保管。</p><div className="row" style={{ marginTop: 10 }}><Do label="匯出全部資料" act={async () => download(`team-backup-${day()}.json`, await ops.backup(db))} /><button onClick={() => ui.open(<ClearSheet />)}>刪除舊版資料</button></div></section></>;
}
/** 隊名前兩個字印在球衣上，當作球隊的標誌 */
const Shirt = ({ name }: { name: string }) => { const t = [...name.replace(/\s/g, '')].slice(0, 2).join(''); return <span className="shirt" aria-hidden="true"><svg viewBox="0 0 200 200"><path d="M68 14 22 34 4 86 38 98 46 80V190H154V80L162 98 196 86 178 34 132 14Q100 40 68 14Z" fill="#fff" /><path d="M68 14Q100 40 132 14L140 18Q100 54 60 18ZM4 86 38 98 41 91 7 79ZM196 86 162 98 159 91 193 79ZM46 180H154V190H46Z" fill="#c4683c" /><text x="100" y="134" textAnchor="middle" fontSize="44" fontWeight="900" fill="#17603a">{t}</text></svg></span>; };
export function Home() {
  const s = useS(), ui = useUi(), list = s.teams.filter(t => !t.hide || s.isAdmin).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  return <><div className="hero"><div className="in" style={{ display: 'block' }}><h1>少棒球隊紀錄簿</h1><p style={{ marginTop: 8 }}>選一支球隊，看賽程、名單和比賽記錄。</p></div></div>
    <div className="in"><section><div className="row sp"><h2>球隊</h2>{s.isAdmin && <button onClick={() => ui.open(<TeamAdd />)}>新增球隊</button>}</div>
      <ul className="teams">{list.map(t => <li key={t.id}><a className="item" href={SITES[t.id] ? `${SITES[t.id].code}/` : `#${t.id}/games`}><Shirt name={t.name} /><span className="tname"><b>{t.name}</b>{t.hide && <span className="tag warn">已隱藏</span>}</span><svg className="next" viewBox="0 0 12 20" aria-hidden="true"><path d="M2 2l8 8-8 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg></a></li>)}{!list.length && <li className="dim">還沒有球隊</li>}</ul></section>
      <section><h2>{s.uid ? '帳號' : '教練與家長'}</h2><Account role={s.isAdmin ? '管理員' : ''} /></section>{s.isAdmin && <AdminArea />}</div></>;
}

const Plain = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="hero gate"><div className="in" style={{ display: 'block' }}><h1>{title}</h1>{children}</div></div>;
/** 全新的系統，第一位登入的人成為管理員 */
export function Setup() {
  const s = useS(), [team, setTeam] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <Plain title="建立球隊"><form onSubmit={async e => {
    e.preventDefault(); if (!team.trim() || !name.trim()) return setErr('請填隊名和你的稱呼'); setBusy(true);
    try { location.hash = `${await ops.setup(db, s.uid, name.trim(), team.trim())}/games`; } catch (x) { setErr(say(x)); setBusy(false); }
  }}><p style={{ marginTop: 10 }}>只需要做一次。建立的人會成為管理員，之後可以再新增其他球隊。</p>
    {s.uid ? <><label className="f">隊名<input value={team} maxLength={20} onChange={e => setTeam(e.target.value)} /></label><label className="f">你的稱呼<input value={name} maxLength={12} onChange={e => setName(e.target.value)} /></label><p style={{ marginTop: 18 }}><button disabled={busy}>建立球隊</button></p></> : <div style={{ marginTop: 18 }}><GoogleButton className="" /></div>}
    {err && <p className="err" role="alert">{err}</p>}</form></Plain>;
}
export const OldRules = () => <Plain title="網站更新中"><p style={{ marginTop: 10 }}>球隊資料都還在。等管理員在 Firebase 發布新的安全規則後，重新整理就能使用。</p></Plain>;
/** 把只有一支球隊的舊資料搬到新架構 */
export function Move() {
  const s = useS(), [step, set] = useState(''), [err, setErr] = useState('');
  if (!s.uid) return <Plain title="網站更新中"><p style={{ marginTop: 10 }}>球隊資料都還在，等管理員登入完成最後一步。</p><div style={{ marginTop: 18 }}><GoogleButton className="" /></div></Plain>;
  if (!s.isAdmin) return <Plain title="網站更新中"><p style={{ marginTop: 10 }}>請原本的管理員登入，完成資料搬移。你現在登入的帳號不是管理員。</p></Plain>;
  return <Plain title="搬移球隊資料"><p style={{ marginTop: 10 }}>按一下就會先下載備份，再把現有的球隊、球員和比賽搬到新架構。舊資料會留著，確認沒問題後再刪除。</p><p className="dim">備份含有孩子的全名，請妥善保管。</p>
    <p style={{ marginTop: 18 }}><button disabled={!!step} onClick={async () => {
      setErr(''); try { set('讀取舊資料…'); const d = await ops.oldData(db); download(`team-backup-${day()}.json`, d); set('搬移中，請不要關閉…'); await ops.migrate(db, s.uid, d); location.hash = ''; } catch (x) { console.error(x); setErr('沒有完成，舊資料沒有受影響，可以再按一次。'); set(''); }
    }}>{step || '備份並搬移'}</button></p>{err && <p className="err" role="alert">{err}</p>}</Plain>;
}
