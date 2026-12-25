import { useState } from 'react';
import { db } from './firebase';
import { about, cleanCode, emptyPlayer, findDup, POS, schoolOf, type Player, type PlayerForm } from './model';
import { PasteSheet } from './importlist';
import * as ops from './ops';
import { codes, me, NONAME, passLink, useS } from './session';
import { CopyBox, Field, Pick, say, Sheet, useUi } from './ui';

export const base = () => location.origin + location.pathname;
const HAND: [string, string][] = [['', '未填'], ['右', '右'], ['左', '左'], ['左右', '左右開弓']];
const GRADE: (string | [string, string])[] = [['', '未填'], '四年級', '五年級', '六年級', '七年級', '八年級', '九年級'];

export const linkText = (name: string, code: string, pass: string) => `${name}的家庭連結\n${passLink(base(), pass, `k=${code}`)}\n短碼：${code}`;
export function LinkSheet({ name, code, own }: { name: string; code: string; own: boolean }) {
  const s = useS();
  return <Sheet title={`${name}的家庭連結`}>
    <p>拿到這個連結的人，就能修改{name}的資料。{own ? '請存到 LINE Keep 或記事本，也可以轉傳給另一位家長。' : '請現在就私下傳給家長，不要貼到群組。關閉後就查不到了，只能重發。'}</p>
    <CopyBox label="連結和短碼" text={linkText(name, code, s.pass)} />
    <p className="dim" style={{ marginTop: 8 }}>換手機或換瀏覽器時，點這個連結就能找回。</p></Sheet>;
}

export function PlayerSheet({ old }: { old?: Player }) {
  const s = useS(), ui = useUi(), [f, setF] = useState<PlayerForm>(old ?? { ...emptyPlayer, isNew: !s.isStaff }), [agree, setAgree] = useState(false), [seen, setSeen] = useState('');
  const up = (x: Partial<PlayerForm>) => setF({ ...f, ...x }), form = { ...f, name: f.name.trim(), no: f.no.replace(/\D/g, ''), school: schoolOf(f.grade, f.school) };
  const dup = findDup(s.players ?? [], form, old?.id), key = `${form.name}|${form.no}`, parent = !old && !s.isStaff;
  const act = async () => {
    if (!form.name) return ui.toast('請填名字');
    if (parent && !agree) return ui.toast('請先勾選同意');
    if (dup && seen !== key) return setSeen(key);
    if (old) { await ops.editPlayer(db, s.who, old, form); ui.close(); return ui.toast('已儲存'); }
    const { id, code } = await ops.addPlayer(db, s.who, form, parent);
    if (parent) codes.add(id, code);
    ui.open(<LinkSheet name={form.name} code={code} own={parent} />);
  };
  return <Sheet title={old ? '修改資料' : s.isStaff ? '新增球員' : '登錄我的小孩'} go={old ? '儲存' : dup && seen === key ? '確定是不同人' : '登錄'} act={act}>
    {!old && <p className="dim">只有名字必填。請和教練名單上的寫法一樣，貼名單時才會自動對上。</p>}
    <Field label="名字"><input value={f.name} maxLength={10} onChange={e => up({ name: e.target.value })} /></Field>
    <details open={!!old}><summary>其他資訊（選填，之後再補也可以）</summary><div className="two"><Field label="背號"><input inputMode="numeric" value={f.no} maxLength={3} onChange={e => up({ no: e.target.value.replace(/\D/g, '') })} /></Field>
      <Field label="年級"><Pick v={f.grade} set={v => up({ grade: v })} of={GRADE} /></Field>
      <Field label="投球慣用手"><Pick v={f.throws} set={v => up({ throws: v })} of={HAND} /></Field>
      <Field label="打擊慣用手"><Pick v={f.bats} set={v => up({ bats: v })} of={HAND} /></Field></div>
    <fieldset><legend>守備位置，可複選</legend><div className="chips">{POS.map(p => <label key={p}><input type="checkbox" checked={f.pos.includes(p)} onChange={e => up({ pos: e.target.checked ? [...f.pos, p] : f.pos.filter(x => x !== p) })} /><span>{p}</span></label>)}</div></fieldset></details>
    {s.isStaff && <Field label="身分"><Pick v={f.type} set={v => up({ type: v as PlayerForm['type'], school: v === 'team' && !f.school ? '國小' : f.school })} of={[['team', '本隊球員'], ['guest', '支援球員（學長）']]} /></Field>}
    {old && old.status !== 'hidden' && <Field label="狀態"><Pick v={f.status} set={v => up({ status: v as PlayerForm['status'] })} of={[['active', '現役'], ['left', '離隊，保留歷史數據']]} /></Field>}
    {parent && <><div className="note">只收集這一頁的資料，用來安排名單和計算數據。知道球隊通行碼的人都看得到。你可以隨時修改，也可以請管理員永久刪除。</div>
      <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>我是家長或監護人，同意這樣使用孩子的資料</span></label></>}
    {dup && seen === key && <p role="alert" style={{ marginTop: 12 }}><b className="warn">已經有 {dup.name}{dup.no && ` #${dup.no}`}。</b>如果是同一位，請向另一位家長或隊務索取家庭連結。確定是不同人，請再按一次；同名時建議在名字後面加上能區分的字，例如「（大）」。</p>}
  </Sheet>;
}

export function CodeSheet() {
  const s = useS(), ui = useUi(), [v, set] = useState('');
  return <Sheet title="輸入家庭短碼" go="加入我的小孩" act={async () => {
    const code = cleanCode(v), pid = code.length === 8 ? await ops.claim(db, s.who.uid, code) : null;
    if (!pid) return ui.toast('找不到這組短碼，請確認或請隊務重發');
    codes.add(pid, code); ui.close(); location.hash = `player-${pid}`; ui.toast('已加入我的小孩');
  }}><p>換手機，或收到另一位家長傳來的短碼時使用。</p>
    <Field label="短碼（8 碼）"><input value={v} onChange={e => set(e.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={12} /></Field></Sheet>;
}

const useClaim = () => { const s = useS(), ui = useUi(); return async (p: Player) => {
  try {
    let who = s.who;
    // 還沒填稱呼的，直接用孩子的名字當稱呼，不必另外問
    if (!s.isStaff && s.member && who.nick === NONAME) { who = { ...who, nick: `${p.name}家長` }; await ops.rename(db, who.uid, who.nick, false, s.member.pass); me.set({ nick: who.nick, pass: s.member.pass }); }
    codes.add(p.id, await ops.adopt(db, who, p));
  } catch (e) { return ui.toast((e as { code?: string }).code?.includes('permission-denied') ? '沒有認領成功，可能剛剛有別人認領了' : say(e)); }
  ui.close(); location.hash = `player-${p.id}`; ui.toast(`已認領${p.name}，想補資料時按「修改資料」`);
}; };
const AGREE = '認領代表你是家長或監護人，並同意資料用來安排名單和計算數據。知道球隊通行碼的人都看得到。';
function ClaimSheet({ p }: { p: Player }) {
  const claim = useClaim();
  return <Sheet title={`${p.name}是我的小孩`} go="認領" act={() => claim(p)}><p>認領後可以補背號、守位等資料，都是選填，不填也沒關係。</p><p className="note">{AGREE}</p></Sheet>;
}
/** 還沒有人認領的現役球員 */
const useFree = () => { const s = useS(); return s.owners ? (s.players ?? []).filter(p => p.status === 'active' && p.type === 'team' && !s.owners![p.id] && !s.kids.includes(p.id)) : []; };
function ClaimPick() {
  const ui = useUi(), free = useFree(), claim = useClaim(), [v, set] = useState(''), p = free.find(x => x.id === v);
  return <Sheet title="哪一位是你的小孩？" go="認領" act={() => p ? claim(p) : ui.toast('請先點孩子的名字')}>
    <div className="chips">{free.map(x => <label key={x.id}><input type="radio" name="kid" checked={v === x.id} onChange={() => set(x.id)} /><span>{x.name}{x.no && ` #${x.no}`}</span></label>)}</div>
    <p className="note">{AGREE}</p><p className="dim">有兩個孩子時，再認領一次就好。這裡只列出還沒有人認領的球員。</p>
    <div className="row" style={{ marginTop: 10 }}><button type="button" onClick={() => ui.open(<PlayerSheet />)}>名單上沒有，自己登錄</button></div></Sheet>;
}
/** 首頁的認領入口。隊務、已經認領的人，或沒有球員可認領時不顯示 */
export function ClaimBar() {
  const s = useS(), ui = useUi(), free = useFree();
  return s.isStaff || s.kids.length || !free.length ? null : <section className="row sp"><p>你是球員的家長嗎？<br /><span className="dim">不認領也能看比賽、幫忙記錄。</span></p><button className="go" onClick={() => ui.open(<ClaimPick />)}>認領我的小孩</button></section>;
}
function DisownSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`取消認領${p.name}？`} go="取消認領" red act={async () => { await ops.disown(db, s.who.uid, p.id); codes.drop(p.id); ui.close(); ui.toast('已取消認領'); }}><p>球員資料不受影響，之後其他家長可以認領。</p></Sheet>;
}
function ReleaseSheet({ p, nick }: { p: Player; nick: string }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`取消${nick}的認領？`} go="取消認領" red act={async () => { await ops.reissue(db, s.who, p, true, `取消 ${p.name} 的認領`); ui.close(); ui.toast('已取消，家長可以重新認領'); }}><p>用在認錯人，或家長換手機後找不回來的時候。{p.name}的資料不變，已經連結的手機都會失效，之後可以重新認領。</p></Sheet>;
}
function ReissueSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`重發${p.name}的家庭連結？`} go="重發" act={async () => ui.open(<LinkSheet name={p.name} code={await ops.reissue(db, s.who, p, !!s.owners?.[p.id])} own={false} />)}>
    <p>舊連結和已經連結的手機會全部失效，需要把新連結再傳給家長。</p></Sheet>;
}
function DeleteSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi();
  return <Sheet title={`永久刪除${p.name}？`} go="永久刪除" red act={async () => { await ops.deletePlayer(db, s.who, p, !!s.owners?.[p.id]); ui.close(); location.hash = 'players'; ui.toast('已永久刪除'); }}>
    <p>球員資料、家庭連結和相關的修改紀錄都會刪除，過去的出賽名單改成「已刪除球員」，<b>不能還原</b>。如果只是離隊，請改用「離隊」，數據會保留。</p></Sheet>;
}
function ManageSheet({ p }: { p: Player }) {
  const s = useS(), ui = useUi(), hidden = p.status === 'hidden', owner = s.owners?.[p.id];
  const set = async (x: Partial<PlayerForm>, what: string) => { await ops.editPlayer(db, s.who, p, { ...p, ...x }, what); ui.close(); ui.toast('已儲存'); };
  return <Sheet title={`管理${p.name}`}><div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
    {owner && <Do label={`取消${owner.nick}的認領`} act={() => ui.open(<ReleaseSheet p={p} nick={owner.nick} />)} />}
    <Do label="重發家庭連結" act={() => ui.open(<ReissueSheet p={p} />)} />
    <Do label={hidden ? '取消隱藏' : '隱藏，只有隊務看得到'} act={() => set({ status: hidden ? 'active' : 'hidden' }, `${hidden ? '取消隱藏' : '隱藏'} ${p.name}`)} />
    {s.isAdmin && <Do red label="永久刪除" act={() => ui.open(<DeleteSheet p={p} />)} />}</div></Sheet>;
}
export function Do({ label, act, red, className }: { label: string; act: () => Promise<unknown> | void; red?: boolean; className?: string }) {
  const ui = useUi(), [busy, set] = useState(false);
  return <button type="button" className={className ?? (red ? 'red' : '')} disabled={busy} onClick={async () => { set(true); try { await act(); } catch (e) { ui.toast(say(e)); } finally { set(false); } }}>{label}</button>;
}

const Tags = ({ p }: { p: Player }) => { const s = useS(); return <>{s.kids.includes(p.id) && <span className="tag ok">我的小孩</span>} {p.isNew && <span className="tag warn">新加入</span>} {p.type === 'guest' && <span className="tag">支援</span>} {p.status === 'left' && <span className="tag">離隊</span>} {p.status === 'hidden' && <span className="tag warn">已隱藏</span>}</>; };

export function PlayersPage() {
  const s = useS(), ui = useUi(), free = useFree(), pickable = !s.isStaff && free.length > 0, all = s.players;
  if (!all) return <p className="loading">讀取中…</p>;
  const li = (p: Player) => <li key={p.id}><button className="item" onClick={() => { location.hash = `player-${p.id}`; }}><span className="jer num">{p.no || '–'}</span>
    <span><b>{p.name}</b> <Tags p={p} /><br /><span className="dim">{[about(p), p.pos.join('、')].filter(Boolean).join('，')}</span></span><span aria-hidden="true">›</span></button></li>;
  const part = (t: string, f: (p: Player) => boolean) => { const a = all.filter(f); return a.length > 0 && <section><h2>{t}（{a.length}）</h2><ul>{a.map(li)}</ul></section>; };
  const mine = all.filter(p => s.kids.includes(p.id));
  return <div className="in"><section><h1>球員</h1><div className="row" style={{ marginTop: 14 }}>
    <button className={pickable && mine.length ? '' : 'go'} onClick={() => ui.open(pickable ? <ClaimPick /> : <PlayerSheet />)}>{s.isStaff ? '新增球員' : pickable ? '認領我的小孩' : '登錄我的小孩'}</button>{s.isStaff && <button onClick={() => ui.open(<PasteSheet />)}>貼上名單匯入</button>}<button onClick={() => ui.open(<CodeSheet />)}>輸入家庭短碼</button></div>
    {!s.isStaff && !mine.length && <p className="dim" style={{ marginTop: 10 }}>{pickable ? '不認領也能看所有資料、幫忙記錄比賽。想替孩子補背號、守位時再認領就好。' : '孩子已經在名單上？請找認領的家長或隊務索取家庭連結，不要重複登錄。'}</p>}</section>
    {mine.length > 0 && <section><h2>我的小孩</h2><ul>{mine.map(li)}</ul></section>}
    {part('現役', p => p.status === 'active' && p.type === 'team')}{part('支援球員', p => p.status === 'active' && p.type === 'guest')}{part('離隊', p => p.status === 'left')}{part('已隱藏', p => p.status === 'hidden')}
    {!all.length && <p className="note">還沒有球員。{s.isStaff ? '把教練整理的名單貼進來就能一次匯入，只需要名字。' : '你可以第一個登錄。'}</p>}</div>;
}

export function PlayerPage({ id }: { id: string }) {
  const s = useS(), ui = useUi(), owner = s.owners?.[id], p = s.players?.find(x => x.id === id), mine = s.kids.includes(id), code = codes.get()[id];
  if (!s.players) return <p className="loading">讀取中…</p>;
  if (!p) return <div className="in"><section><h2>找不到這位球員</h2><p><a href="#players">回到球員名單</a></p></section></div>;
  const long = p.no.length > 2;
  return <div className="hero"><div className="in solo"><div><p className="dim"><a href="#players" style={{ color: '#fff' }}>回到球員名單</a></p><div className="card" style={{ marginTop: 10 }}>
    <svg viewBox="0 0 200 200" role="img" aria-label={`背號 ${p.no || '未定'}`}><path d="M68 14 22 34 4 86 38 98 46 80V190H154V80L162 98 196 86 178 34 132 14Q100 40 68 14Z" fill="#fff" /><path d="M68 14Q100 40 132 14L140 18Q100 54 60 18ZM4 86 38 98 41 91 7 79ZM196 86 162 98 159 91 193 79ZM46 180H154V190H46Z" fill="#c4683c" /><text x="100" y="72" textAnchor="middle" fontSize="22" fontWeight="900" fill="#17201a">{[...p.name].slice(0, 5).join('')}</text><text x="100" y={long ? 142 : 150} textAnchor="middle" fontSize={long ? 52 : 76} className="num" fill="#17603a">{p.no || '?'}</text></svg>
    <div><h1>{p.name}</h1><p style={{ marginTop: 6 }}>{about(p)}</p><p>{p.pos.join('、') || '守位未填'}</p>
      <p className="dim">{[p.throws && `${p.throws}投`, p.bats && (p.bats === '左右' ? '左右開弓' : `${p.bats}打`)].filter(Boolean).join('，')}</p><p><Tags p={p} /></p></div></div>
    {owner && !mine && <p className="dim" style={{ marginTop: 12 }}>{s.isStaff ? `由${owner.nick}認領` : '已經有家長認領。如果你也是家長，或是在別的瀏覽器認領過，請用那邊的「家庭連結」加入；認錯了請找隊務。'}</p>}
    {s.owners && !owner && !mine && p.status === 'active' && <div className="row" style={{ marginTop: 16 }}><button onClick={() => ui.open(<ClaimSheet p={p} />)}>這是我的小孩</button></div>}
    {s.canEdit(id) && <div className="row" style={{ marginTop: 16 }}><button onClick={() => ui.open(<PlayerSheet old={p} />)}>修改資料</button>
      {mine && code && <button className="ghost" onClick={() => ui.open(<LinkSheet name={p.name} code={code} own />)}>家庭連結</button>}
      {s.isStaff && p.isNew && <Do className="ghost" label="確認是隊友" act={async () => { await ops.editPlayer(db, s.who, p, { ...p, isNew: false }, `確認新球員 ${p.name}`); ui.toast('已確認'); }} />}
      {s.isStaff && <button className="ghost" onClick={() => ui.open(<ManageSheet p={p} />)}>管理</button>}
      {mine && owner?.uid === s.who.uid ? <button className="ghost" onClick={() => ui.open(<DisownSheet p={p} />)}>認錯了，取消認領</button> : mine && <Do className="ghost" label="從這支手機移除" act={async () => { codes.drop(id); await ops.unclaim(db, s.who.uid, id); ui.toast('已從我的小孩移除，球員資料不受影響'); }} />}</div>}
  </div></div></div>;
}
