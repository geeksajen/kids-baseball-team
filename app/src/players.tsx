import { useState } from 'react';
import { db } from './firebase';
import { about, emptyPlayer, findDup, POS, schoolOf, type Player, type PlayerForm } from './model';
import { FillButton } from './fill';
import { PasteSheet } from './importlist';
import { GoogleButton } from './account';
import * as ops from './ops';
import { go, to, useS } from './session';
import { iso } from './games';
import { inSpan, isP, spanName, spans, total } from './stats';
import { PlayerStats } from './statspage';
import { Field, Pick, say, Sheet, useUi } from './ui';

const HAND: [string, string][] = [['', '未填'], ['右', '右'], ['左', '左'], ['左右', '左右開弓']];
const GRADE: (string | [string, string])[] = [['', '未填'], '四年級', '五年級', '六年級', '七年級', '八年級', '九年級'];

export function PlayerSheet({ old }: { old?: Player }) {
  const s = useS(), ui = useUi(), [f, setF] = useState<PlayerForm>(old ?? emptyPlayer), [seen, setSeen] = useState('');
  const up = (x: Partial<PlayerForm>) => setF({ ...f, ...x }), form = { ...f, name: f.name.trim(), no: f.no.replace(/\D/g, ''), school: schoolOf(f.grade, f.school) };
  const dup = findDup(s.players ?? [], form, old?.id), key = `${form.name}|${form.no}`;
  const act = async () => {
    if (!form.name) return ui.toast('請填名字');
    if (dup && seen !== key) return setSeen(key);
    if (old) { await ops.editPlayer(db, s.who, old, form); ui.close(); return ui.toast('已儲存'); }
    await ops.addPlayer(db, s.who, form); ui.close(); ui.toast(`已新增${form.name}`);
  };
  return <Sheet title={old ? '修改資料' : '新增球員'} go={old ? '儲存' : dup && seen === key ? '確定是不同人' : '新增'} act={act}>
    {!old && <p className="dim">只有名字必填。請和名單上的寫法一樣，貼名單時才會自動對上。公開畫面會遮住一個字。</p>}
    <Field label="名字"><input value={f.name} maxLength={10} onChange={e => up({ name: e.target.value })} /></Field>
    <details open={!!old}><summary>其他資訊（選填，之後再補也可以）</summary><div className="two"><Field label="背號"><input inputMode="numeric" value={f.no} maxLength={3} onChange={e => up({ no: e.target.value.replace(/\D/g, '') })} /></Field>
      <Field label="年級"><Pick v={f.grade} set={v => up({ grade: v })} of={GRADE} /></Field>
      <Field label="投球慣用手"><Pick v={f.throws} set={v => up({ throws: v })} of={HAND} /></Field>
      <Field label="打擊慣用手"><Pick v={f.bats} set={v => up({ bats: v })} of={HAND} /></Field></div>
    <fieldset><legend>守備位置，可複選</legend><div className="chips">{POS.map(p => <label key={p}><input type="checkbox" checked={f.pos.includes(p)} onChange={e => up({ pos: e.target.checked ? [...f.pos, p] : f.pos.filter(x => x !== p) })} /><span>{p}</span></label>)}</div></fieldset></details>
    {<Field label="身分"><Pick v={f.type} set={v => up({ type: v as PlayerForm['type'], school: v === 'team' && !f.school ? '國小' : f.school })} of={[['team', '本隊球員'], ['guest', '支援球員（學長）']]} /></Field>}
    {old && old.status !== 'hidden' && <Field label="狀態"><Pick v={f.status} set={v => up({ status: v as PlayerForm['status'] })} of={[['active', '現役'], ['left', '離隊，保留歷史數據']]} /></Field>}
    {dup && seen === key && <p role="alert" style={{ marginTop: 12 }}><b className="warn">已經有 {dup.name}{dup.no && ` #${dup.no}`}。</b>確定是不同人，請再按一次；同名時建議在名字後面加上能區分的字，例如「（大）」。</p>}
  </Sheet>;
}

const NOTE = '教練或管理員會先確認。通過後，你能看到隊員全名、幫忙記錄比賽。';
/** 認領小孩：登入後送出申請，由教練審核 */
export function ClaimSheet({ pid = '' }: { pid?: string }) {
  const s = useS(), ui = useUi(), list = (s.players ?? []).filter(p => p.status === 'active' && p.type === 'team' && !s.kids.includes(p.id) && !s.asks.some(a => a.uid === s.uid && a.pid === p.id)), [v, set] = useState(pid), [nick, setNick] = useState(s.who.nick);
  if (!s.uid) return <Sheet title="認領要先登入"><p>{NOTE}</p><div style={{ marginTop: 12 }}><GoogleButton /></div></Sheet>;
  return <Sheet title="哪一位是你的小孩？" go="送出申請" act={async () => {
    const n = nick.trim(); if (!v) return ui.toast('請先點孩子的名字'); if (!n) return ui.toast('請填稱呼，教練才知道你是誰');
    if (n !== s.who.nick) await ops.setNick(db, s.uid, n); await ops.ask(db, { ...s.who, nick: n }, v); ui.close(); ui.toast('已送出，等教練審核');
  }}><div className="chips">{list.map(p => <label key={p.id}><input type="radio" name="kid" checked={v === p.id} onChange={() => set(p.id)} /><span>{p.name}{p.no && ` #${p.no}`}</span></label>)}</div>
    <Field label="你的稱呼，讓教練認得你"><input value={nick} maxLength={12} onChange={e => setNick(e.target.value)} /></Field><p className="dim" style={{ marginTop: 10 }}>{NOTE}</p></Sheet>;
}
function DeleteSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`永久刪除${p.name}？`} go="永久刪除" red act={async () => { await ops.deletePlayer(db, s.who, p); ui.close(); go('players'); ui.toast('已永久刪除'); }}>
    <p>球員資料、家長認領和相關的修改紀錄都會刪除，過去的出賽名單改成「已刪除球員」，<b>不能還原</b>。如果只是離隊，請改用「離隊」，數據會保留。</p></Sheet>;
}
function ManageSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi(), hidden = p.status === 'hidden';
  const set = async (x: Partial<PlayerForm>, what: string) => { await ops.editPlayer(db, s.who, p, { ...p, ...x }, what); ui.close(); ui.toast('已儲存'); };
  return <Sheet title={`管理${p.name}`}><div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
    <Do label={hidden ? '取消隱藏' : '隱藏，只有教練和隊務看得到'} act={() => set({ status: hidden ? 'active' : 'hidden' }, `${hidden ? '取消隱藏' : '隱藏'} ${p.name}`)} />
    <Do red label="永久刪除" act={() => ui.open(<DeleteSheet p={p} />)} /></div></Sheet>;
}
export function Do({ label, act, red, className }: { label: string; act: () => Promise<unknown> | void; red?: boolean; className?: string }) {
  const ui = useUi(), [busy, set] = useState(false);
  return <button type="button" className={className ?? (red ? 'red' : '')} disabled={busy} onClick={async () => { set(true); try { await act(); } catch (e) { ui.toast(say(e)); } finally { set(false); } }}>{label}</button>;
}

const Tags = ({ p }: { p: Player }) => { const s = useS(); return <>{s.kids.includes(p.id) && <span className="tag ok">我的小孩</span>} {p.type === 'guest' && <span className="tag">支援</span>} {p.status === 'left' && <span className="tag">離隊</span>} {p.status === 'hidden' && <span className="tag warn">已隱藏</span>}</>; };

/** 列表用的小球衣，沒有背號就留白 */
const Jersey = ({ no }: { no: string }) => <svg className="jersey" viewBox="0 0 200 200" role="img" aria-label={no ? `背號 ${no}` : '沒有背號'}><path d="M68 14 22 34 4 86 38 98 46 80V190H154V80L162 98 196 86 178 34 132 14Q100 40 68 14Z" fill="#17603a" /><path d="M68 14Q100 40 132 14L140 18Q100 54 60 18ZM4 86 38 98 41 91 7 79ZM196 86 162 98 159 91 193 79Z" fill="#c4683c" /><text x="100" y={no.length > 2 ? 142 : 150} textAnchor="middle" fontSize={no.length > 2 ? 50 : 78} className="num" fill="#fff">{no}</text></svg>;
export function PlayersPage() {
  const s = useS(), ui = useUi(), all = s.players;
  if (!all) return <p className="loading">讀取中…</p>;
  const span = spans(s.games ?? [], iso(new Date()))[0], list = inSpan(s.games ?? [], span);
  const Mini = ({ p }: { p: Player }) => { const t = total(list, isP(p.id)); return t.g ? <span className="mini"><span><b className="num">{t.g}</b> 場</span><span><b className="num">{t.h}</b> 安打</span></span> : <span aria-hidden="true">›</span>; };
  const li = (p: Player) => <li key={p.id}><button className="item" onClick={() => { go(`player-${p.id}`); }}><Jersey no={p.no} />
    <span><b>{p.name}</b> <Tags p={p} /><br /><span className="dim">{[about(p), p.pos.join('、')].filter(Boolean).join('，')}</span></span><Mini p={p} /></button></li>;
  const part = (t: string, f: (p: Player) => boolean) => { const a = all.filter(f); return a.length > 0 && <section><h2>{t}（{a.length}）</h2><ul>{a.map(li)}</ul></section>; };
  const mine = all.filter(p => s.kids.includes(p.id));
  return <div className="in"><section><h1>球員</h1><div className="row" style={{ marginTop: 14 }}>{s.isStaff ? <><button className="go" onClick={() => ui.open(<PasteSheet />)}>貼上名單匯入</button><button onClick={() => ui.open(<PlayerSheet />)}>新增球員</button>{all.some(p => p.status === 'active') && <FillButton />}</>
    : all.length > 0 && <button className={mine.length ? '' : 'go'} onClick={() => ui.open(<ClaimSheet />)}>認領我的小孩</button>}</div>{!s.inTeam && <p className="dim" style={{ marginTop: 10 }}>公開畫面的名字遮住一個字。</p>}{list.length > 0 && <p className="dim" style={{ marginTop: 6 }}>右邊是{spanName(span).replace(/^\d/, x => ` ${x}`)}的出賽和安打，點名字看完整數據。</p>}</section>
    {mine.length > 0 && <section><h2>我的小孩</h2><ul>{mine.map(li)}</ul></section>}
    {part('現役', p => p.status === 'active' && p.type === 'team')}{part('支援球員', p => p.status === 'active' && p.type === 'guest')}{part('離隊', p => p.status === 'left')}{part('已隱藏', p => p.status === 'hidden')}
    {!all.length && <p className="note">還沒有球員。{s.isStaff && '把教練整理的名單貼進來就能一次匯入，只需要名字。'}</p>}</div>;
}

export function PlayerPage({ id }: { id: string }) {
  const s = useS(), ui = useUi(), p = s.players?.find(x => x.id === id), mine = s.kids.includes(id), wait = s.asks.find(a => a.uid === s.uid && a.pid === id);
  if (!s.players) return <p className="loading">讀取中…</p>;
  if (!p) return <div className="in"><section><h2>找不到這位球員</h2><p><a href={to('players')}>回到球員名單</a></p></section></div>;
  const long = p.no.length > 2;
  return <><div className="hero"><div className="in solo"><div><p className="dim"><a href={to('players')} style={{ color: '#fff' }}>回到球員名單</a></p><div className="card" style={{ marginTop: 10 }}>
    <svg viewBox="0 0 200 200" role="img" aria-label={`背號 ${p.no || '未定'}`}><path d="M68 14 22 34 4 86 38 98 46 80V190H154V80L162 98 196 86 178 34 132 14Q100 40 68 14Z" fill="#fff" /><path d="M68 14Q100 40 132 14L140 18Q100 54 60 18ZM4 86 38 98 41 91 7 79ZM196 86 162 98 159 91 193 79ZM46 180H154V190H46Z" fill="#c4683c" /><text x="100" y="72" textAnchor="middle" fontSize="22" fontWeight="900" fill="#17201a">{[...p.name].slice(0, 5).join('')}</text><text x="100" y={long ? 142 : 150} textAnchor="middle" fontSize={long ? 52 : 76} className="num" fill="#17603a">{p.no || '?'}</text></svg>
    <div><h1>{p.name}</h1><p style={{ marginTop: 6 }}>{about(p)}</p><p>{p.pos.join('、') || '守位未填'}</p>
      <p className="dim">{[p.throws && `${p.throws}投`, p.bats && (p.bats === '左右' ? '左右開弓' : `${p.bats}打`)].filter(Boolean).join('，')}</p><p><Tags p={p} /></p></div></div>
    {wait && <div style={{ marginTop: 14 }}><p>已送出認領申請，等教練審核。</p><p style={{ marginTop: 10 }}><Do className="ghost" label="取消申請" act={() => ops.dropAsk(db, s.who, wait.id)} /></p></div>}
    {!s.isStaff && !mine && !wait && p.status === 'active' && p.type === 'team' && <div className="row" style={{ marginTop: 16 }}><button onClick={() => ui.open(<ClaimSheet pid={id} />)}>這是我的小孩</button></div>}
    {s.isStaff && <div className="row" style={{ marginTop: 16 }}><button onClick={() => ui.open(<PlayerSheet old={p} />)}>修改資料</button><button className="ghost" onClick={() => ui.open(<ManageSheet p={p} />)}>管理</button></div>}
  </div></div></div><PlayerStats id={id} /></>;
}
