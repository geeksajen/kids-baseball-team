import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, db, started } from './firebase';
import { cleanCode } from './model';
import { GamePage, GamesPage } from './gamepages';
import { LivePage } from './livepage';
import { GoogleButton, MorePage } from './more';
import * as ops from './ops';
import { PlayerPage, PlayersPage } from './players';
import { codes, Ctx, me, useS, useSession } from './session';
import './style.css';
import { say, UiProvider, useUi } from './ui';

function Setup() {
  const s = useS(), [team, setTeam] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <div className="hero gate"><div className="in" style={{ display: 'block' }}><form onSubmit={async e => {
    e.preventDefault(); if (!team.trim() || !name.trim()) return setErr('請填隊名和你的稱呼'); setBusy(true);
    try { await ops.createTeam(db, s.who.uid, { name: team.trim(), mins: 90, need: 9 }, name.trim()); location.hash = 'more'; } catch (x) { setErr(say(x)); setBusy(false); }
  }}><h1>建立球隊</h1><p style={{ marginTop: 10 }}>只需要做一次。建立的人會成為管理員，並取得給家長用的通行碼。</p>
    {s.google ? <><label className="f">隊名<input value={team} maxLength={20} onChange={e => setTeam(e.target.value)} /></label><label className="f">你的稱呼<input value={name} maxLength={12} onChange={e => setName(e.target.value)} /></label><p style={{ marginTop: 18 }}><button disabled={busy}>建立球隊</button></p></> : <div style={{ marginTop: 18 }}><GoogleButton className="" /></div>}
    {err && <p className="err" role="alert">{err}</p>}</form></div></div>;
}
function Gate() {
  const s = useS(), old = me.get(), [pass, setPass] = useState(''), [nick, setNick] = useState(old?.nick ?? s.member?.nick ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <div className="hero gate"><div className="in" style={{ display: 'block' }}><form onSubmit={async e => {
    e.preventDefault(); const p = cleanCode(pass), n = nick.trim();
    if (p.length !== 8) return setErr('通行碼是 8 碼，請看 LINE 群組'); if (!n) return setErr('請填稱呼，例如「小宇媽媽」'); setBusy(true); setErr('');
    try { await ops.join(db, s.who.uid || s.user!.uid, n, p); me.set({ nick: n, pass: p }); } catch (x) { setErr((x as { code?: string }).code === 'permission-denied' ? '通行碼不正確，可能已經更換' : say(x)); setBusy(false); }
  }}><h1>少棒球隊紀錄簿</h1><p style={{ marginTop: 10 }}>{old ? '通行碼已經更換，請輸入新的通行碼。孩子的資料都還在。' : '家長請從 LINE 群組的球隊連結進來，不用註冊帳號，也不用輸入通行碼。找不到連結時，才需要在這裡輸入。'}</p>
    <label className="f">通行碼（8 碼）<input value={pass} onChange={e => setPass(e.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={12} /></label>
    <label className="f">怎麼稱呼你<input value={nick} onChange={e => setNick(e.target.value)} placeholder="例如：小宇媽媽" maxLength={12} /></label>
    {err && <p className="err" role="alert">{err}</p>}<p style={{ marginTop: 18 }}><button disabled={busy}>{busy ? '確認中…' : '進入球隊'}</button></p></form>
    {!s.google && <div style={{ marginTop: 28 }}><p className="dim">教練或管理員</p><GoogleButton className="link" /></div>}</div></div>;
}

/* 家庭連結長這樣：#k=短碼。# 後面不會傳給網站主機 */
const takeCode = () => { const m = location.hash.match(/^#k=([A-Za-z0-9]+)/); if (m) history.replaceState(null, '', `${location.pathname}${location.search}#players`); return m ? cleanCode(m[1]) : ''; };
function App() {
  const s = useSession(), [hash, setHash] = useState(location.hash.slice(1)), [code, setCode] = useState(takeCode);
  useEffect(() => { const f = () => { const c = takeCode(); if (c) setCode(c); setHash(location.hash.slice(1)); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const player = hash.startsWith('player-') ? hash.slice(7) : '', game = hash.startsWith('game-') ? hash.slice(5) : '', live = hash.startsWith('live-') ? hash.slice(5) : '', tab = hash === 'more' ? 'more' : player || hash === 'players' ? 'players' : 'games';
  return <Ctx.Provider value={s}><UiProvider>{s.phase === 'in' && code && <Claim code={code} done={() => setCode('')} />}
    <main>{s.phase === 'loading' ? <p className="loading">讀取中…</p>
      : s.phase === 'error' ? <div className="in loading"><p>連不上球隊資料。請確認網路後重新整理。</p></div>
      : s.phase === 'setup' ? <Setup /> : s.phase === 'gate' ? <Gate /> : player ? <PlayerPage id={player} /> : live ? <LivePage key={live} id={live} /> : game ? <GamePage key={game} id={game} /> : tab === 'more' ? <MorePage /> : tab === 'players' ? <PlayersPage /> : <GamesPage />}</main>
    {s.phase === 'in' && <nav aria-label="主要頁面"><div className="in"><a href="#games" aria-current={tab === 'games' ? 'page' : undefined}>比賽</a><a href="#players" aria-current={tab === 'players' ? 'page' : undefined}>球員</a><a href="#more" aria-current={tab === 'more' ? 'page' : undefined}>更多</a></div></nav>}</UiProvider></Ctx.Provider>;
}
function Claim({ code, done }: { code: string; done: () => void }) {
  const s = useS(), ui = useUi(), ran = useRef('');
  useEffect(() => {
    if (ran.current === code) return; ran.current = code;
    ops.claim(db, s.who.uid, code).then(pid => { if (pid) { codes.add(pid, code); location.hash = `player-${pid}`; ui.toast('已加入我的小孩'); } else ui.toast('這個家庭連結已經失效，請向隊務索取新的'); }).catch(e => ui.toast(say(e))).finally(done);
  }, [code, done, s.who.uid, ui]);
  return null;
}

void started.then(() => createRoot(document.getElementById('root')!).render(<StrictMode>{configured ? <App /> : <div className="hero gate"><div className="in" style={{ display: 'block' }}><h1>還沒有連接資料庫</h1><p style={{ marginTop: 10 }}>請依照 docs/firebase-setup.md，把 Firebase 設定貼到 src/firebase.config.ts。</p></div></div>}</StrictMode>));

// 讓網站在沒有訊號時也能開啟（public/sw.js）
if (configured && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active?.postMessage('keep')).catch(() => {}); });
