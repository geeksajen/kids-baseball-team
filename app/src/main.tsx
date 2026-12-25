import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, started } from './firebase';
import { FillPage } from './fill';
import { GamePage, GamesPage } from './gamepages';
import { Home, Move, OldRules, Setup } from './home';
import { LivePage } from './livepage';
import { MorePage, useAsks } from './more';
import { PlayerPage, PlayersPage } from './players';
import { Ctx, go, HOME, to, TOP, useRoute, useSession } from './session';
import { quit, ROLES, setRole, sim, useRole, type Role } from './sim';
import { StatsPage } from './statspage';
import './style.css';
import { UiProvider } from './ui';

function MoreLink({ on, text }: { on: boolean; text: string }) {
  const n = useAsks().length;
  return <a href={to('more')} aria-current={on ? 'page' : undefined}><span>{text}{n > 0 && <span className="count" aria-label={`，${n} 筆待審核`}>{n}</span>}</span></a>;
}
function SimBar() {
  const r = useRole(), { tid } = useRoute();
  return <div className="simbar" role="region" aria-label="模擬模式"><div className="in"><b>模擬資料</b><select aria-label="用誰的身分看" value={r} onChange={e => setRole(e.target.value as Role)}>{Object.entries(ROLES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><button onClick={() => { if (tid) go('games'); quit(); }}>結束模擬</button></div></div>;
}
function App() {
  const s = useSession(), { tid, page } = useRoute(), [, kind, id = ''] = page.match(/^(game|live|player)-(.+)$/) ?? [], tab = kind === 'player' || /^players/.test(page) ? 'players' : page === 'stats' ? 'stats' : /^more/.test(page) ? 'more' : 'games', inTeam = s.phase === 'in' && !!s.team;
  useEffect(() => { scrollTo(0, 0); }, [tid, page]);
  const nav = (p: string, t: string) => <a href={to(p)} aria-current={tab === p ? 'page' : undefined}>{t}</a>;
  return <Ctx.Provider value={s}><UiProvider>
    {sim && <SimBar />}
    {inTeam && <header className="teambar"><div className="in"><a className="home" href={to('games')} aria-label={`${s.team!.name}，回到比賽列表`}>{s.team!.name}</a><a href={TOP}>所有球隊</a></div></header>}
    <main key={tid}>{s.phase === 'loading' ? <p className="loading">讀取中…</p>
      : s.phase === 'old' ? <OldRules /> : s.phase === 'setup' ? <Setup /> : s.phase === 'move' ? <Move /> : !tid ? <Home />
      : !s.team ? <div className="in"><section><h2>找不到這支球隊</h2><p><a href={TOP}>看所有球隊</a></p></section></div>
      : kind === 'player' ? <PlayerPage id={id} /> : kind === 'live' ? <LivePage key={id} id={id} /> : kind === 'game' ? <GamePage key={id} id={id} /> : tab === 'more' ? <MorePage sub={page.slice(5)} /> : tab === 'stats' ? <StatsPage /> : tab === 'players' ? (page === 'players-fill' && s.isStaff ? <FillPage /> : <PlayersPage />) : <GamesPage />}</main>
    {inTeam && <nav aria-label="主要頁面"><div className="in">{nav('games', '比賽')}{nav('players', '球員')}{nav('stats', '數據')}<MoreLink on={tab === 'more'} text={s.uid ? '更多' : '登入'} /></div></nav>}</UiProvider></Ctx.Provider>;
}

void started.then(() => createRoot(document.getElementById('root')!).render(<StrictMode>{configured ? <App /> : <div className="hero gate"><div className="in" style={{ display: 'block' }}><h1>還沒有連接資料庫</h1><p style={{ marginTop: 10 }}>請依照 docs/firebase-setup.md，把 Firebase 設定貼到 src/firebase.config.ts。</p></div></div>}</StrictMode>));

// 讓網站在沒有訊號時也能開啟（public/sw.js）
if (configured && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register(HOME ? '../sw.js' : './sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active?.postMessage({ keep: location.origin + location.pathname })).catch(() => {}); });
