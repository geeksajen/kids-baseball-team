import { useState } from 'react';
import { db } from './firebase';
import { cleanUrl, LEAGUE_URL, teams } from './league';
import * as ops from './ops';
import { Do } from './players';
import { useS } from './session';
import { Field, Sheet, useUi } from './ui';

const LEADS: [number, string][] = [[0, '不設定'], [30, '提早 30 分'], [45, '提早 45 分'], [60, '提早 1 小時']];
const when = (t: string) => t ? new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
const stale = (t: string) => !t || Date.now() - Date.parse(t) > 3 * 864e5;

function LeagueSheet() {
  const s = useS(), ui = useUi(), L = s.league, [url, setUrl] = useState(L.url || LEAGUE_URL), [team, setTeam] = useState(L.conf?.team ?? ''), [lead, setLead] = useState(L.conf?.lead ?? 45);
  const feed = L.feed && cleanUrl(url) === L.feed.url ? L.feed : null, list = feed ? teams(feed) : [], like = list.find(t => t === s.team!.name || s.team!.name.includes(t) || t.includes(s.team!.name)) ?? '', pick = list.includes(team) ? team : like;
  return <Sheet title="聯盟賽程自動同步" go={list.length ? '開始同步' : '儲存網址'} act={async () => {
    const u = cleanUrl(url); if (!u) return ui.toast('請貼上武士聯盟網站的賽程網址');
    if (!list.length) { await ops.setLeague(db, u, L.conf); return ui.toast('網址已儲存，抓到賽程後再回來選隊伍'); }
    if (!pick) return ui.toast('請選你們的隊伍');
    await ops.setLeague(db, u, { team: pick, lead }); ui.close(); ui.toast('已開始同步，比賽會自動出現');
  }}><Field label="賽程網址"><textarea rows={3} value={url} onChange={e => setUrl(e.target.value)} /></Field>
    {list.length ? <><p className="note sum">{feed!.title}</p><fieldset><legend>你們是哪一隊</legend><div className="chips">{list.map(t => <label key={t}><input type="radio" name="lteam" checked={t === pick} onChange={() => setTeam(t)} /><span>{t}</span></label>)}</div></fieldset>
      <fieldset><legend>新比賽的集合時間</legend><div className="chips">{LEADS.map(([v, t]) => <label key={v}><input type="radio" name="llead" checked={v === lead} onChange={() => setLead(v)} /><span>{t}</span></label>)}</div></fieldset></>
      : <p className="note">這個網址的賽程還沒抓回來。先按「儲存網址」，系統每 3 小時會抓一次，之後再回來選隊伍。</p>}</Sheet>;
}
const Problem = () => {
  const { url, data, conf, failed } = useS().league; if (!url) return null;
  const t = !data ? '新的賽程網址還沒抓到，系統每 3 小時會試一次。' : data.error ? `聯盟網站讀取失敗（${data.error}），先沿用 ${when(data.checked)} 的賽程。` : stale(data.checked) ? `賽程從 ${when(data.checked)} 之後就沒有更新，請確認 GitHub 的排程是否停止。`
    : conf && !teams(data).includes(conf.team) ? `賽程裡找不到「${conf.team}」，隊名可能改了，請重新選擇。` : failed ? '賽程沒有存進資料庫，請重新整理再試一次。' : '';
  return t ? <p className="note"><b>聯盟賽程需要注意。</b>{t}</p> : null;
};
/** 更多頁：設定與狀態 */
export function LeagueSection() {
  const s = useS(), ui = useUi(), L = s.league; if (!L.ready) return null;
  return <section><h2>聯盟賽程</h2>{L.old ? <p className="note">要先更新 Firebase 的安全規則，才能使用自動同步。</p> : <>
    {L.conf ? <p>正在同步「{L.conf.team}」的比賽{L.data && !L.data.error && `，聯盟網站上次確認是 ${when(L.data.checked)}`}。</p> : <p>設定一次，之後比賽的時間、場地、對手和比分都會自動帶入。</p>}<Problem />
    {s.isAdmin ? <div className="row" style={{ marginTop: 10 }}><button className={L.conf ? '' : 'go'} onClick={() => ui.open(<LeagueSheet />)}>{L.conf ? '修改設定' : '設定自動同步'}</button>{L.conf && <Do label="停止同步" act={async () => { await ops.setLeague(db, L.url, null); ui.toast('已停止，已經匯入的比賽會保留'); }} />}</div> : !L.conf && <p className="dim">請管理員設定。</p>}</>}</section>;
}
/** 比賽頁：還沒設定時引導管理員，設定後只在有問題時提醒 */
export function LeagueNote() {
  const s = useS(), ui = useUi(), L = s.league; if (!s.isStaff || !L.ready || L.old) return null;
  if (L.conf) return <Problem />;
  return s.isAdmin ? <div className="note"><b>聯盟比賽不用自己輸入。</b>選好你們的隊伍，賽程就會自動帶入並保持更新。<div className="row" style={{ marginTop: 10 }}><button className="go" onClick={() => ui.open(<LeagueSheet />)}>帶入聯盟賽程</button></div></div> : null;
}
