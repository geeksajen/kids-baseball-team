import { waitForPendingWrites } from 'firebase/firestore';
import { useState } from 'react';
import { db, google, leave, wipeNext } from './firebase';
import * as ops from './ops';
import { useS } from './session';
import { sim } from './sim';
import { Field, say, Sheet, useUi } from './ui';

const inLine = /\bLine\//i.test(navigator.userAgent);
/** 用 Google 登入。Google 不允許在 LINE 內建瀏覽器登入，所以引導到外部瀏覽器，並留在同一頁 */
export function GoogleButton({ className = 'go' }: { className?: string }) {
  const ui = useUi(), [busy, set] = useState(false);
  if (inLine) return <p><a href={`${location.origin}${location.pathname}?openExternalBrowser=1${location.hash}`} style={{ color: 'inherit', fontWeight: 700 }}>用外部瀏覽器開啟，再登入 Google</a></p>;
  return <button type="button" className={className} disabled={busy} onClick={async () => { set(true); try { await google(); } catch (e) { ui.toast(say(e)); } finally { set(false); } }}>用 Google 登入</button>;
}
function NickSheet() {
  const s = useS(), ui = useUi(), [v, set] = useState(s.who.nick);
  return <Sheet title="怎麼稱呼你" go="儲存" act={async () => { const n = v.trim(); if (!n) return ui.toast('請填稱呼'); await ops.setNick(db, s.uid, n); ui.close(); ui.toast('已儲存'); }}>
    <p className="dim">教練用這個稱呼認人。比賽記錄是公開的，在那裡會遮住一個字。</p><Field label="稱呼"><input value={v} maxLength={12} onChange={e => set(e.target.value)} /></Field></Sheet>;
}
function LeaveSheet() {
  const ui = useUi();
  return <Sheet title="登出？" go="登出" red act={async () => {
    if (sim) return ui.toast(say({ code: 'sim' }));
    // 登出會清掉這支手機的暫存，沒上傳的比賽記錄要先傳完
    if (!await Promise.race([waitForPendingWrites(db).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 4000))])) return ui.toast('還有資料沒上傳，請連上網路再登出');
    wipeNext(); await leave(); location.reload();
  }}><p>這支手機會清除球隊資料。下次用同一個 Google 帳號登入，權限和孩子都還在。</p></Sheet>;
}
export function Account({ role }: { role: string }) {
  const s = useS(), ui = useUi();
  return s.uid ? <div className="note">你目前以「{s.who.nick}」登入{role && `，身分是${role}`}。<div className="row" style={{ marginTop: 10 }}><button onClick={() => ui.open(<NickSheet />)}>修改稱呼</button><button onClick={() => ui.open(<LeaveSheet />)}>登出</button></div></div>
    : <div className="note">沒登入也能看比賽和數據。教練和要認領小孩的家長才需要登入。<div style={{ marginTop: 10 }}><GoogleButton /></div></div>;
}
