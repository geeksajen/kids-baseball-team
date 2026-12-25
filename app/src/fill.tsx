import { useState } from 'react';
import { db } from './firebase';
import { readNumbers } from './games';
import { byNo, POS, type Player } from './model';
import * as ops from './ops';
import { go, to, useS } from './session';
import { Field, say, Sheet, useUi } from './ui';

/* 一次補全隊的背號和常守的位置。只記有改的欄位，不會蓋掉別人同時改的其他資料 */
type Draft = Record<string, { no?: string; pos?: string[] }>;
// 切到別頁再回來時，還沒儲存的內容要還在
const kept: Record<string, Draft> = {};

function PasteNumbers({ of, put }: { of: Player[]; put: (x: { id: string; no: string }[], bad: string[]) => void }) {
  const ui = useUi(), [t, set] = useState('');
  return <Sheet title="貼上背號" go="帶入" act={() => {
    if (!t.trim()) return ui.toast('請先貼上文字');
    const r = readNumbers(t, of); if (!r.ok.length && r.seq) return ui.toast('這看起來是 1、2、3 的順序編號。如果真的是背號，請在數字前面加上 #');
    if (!r.ok.length && !r.bad.length) return ui.toast('沒有讀到名字和背號');
    put(r.ok, r.bad); ui.close(); ui.toast(r.ok.length ? `已帶入 ${r.ok.length} 位，請確認後儲存` : '沒有對上任何球員');
  }}><p className="dim">名字和背號寫在一起就可以，前後順序都行。帶入後還會讓你確認。</p><Field label="背號文字"><textarea rows={8} value={t} onChange={e => set(e.target.value)} placeholder={'7 王小宇\n李阿哲 12號\n張大樹 #3'} /></Field></Sheet>;
}
export function FillPage() {
  const s = useS(), ui = useUi(), tid = s.who.tid, all = s.players ?? [], alive = all.filter(p => p.status === 'active');
  const [d, setD] = useState<Draft>(() => kept[tid] ?? {}), [open, setOpen] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState<string[]>([]);
  // 儲存後不重新排序，才不會填到一半找不到人
  const [order] = useState(() => [...alive].sort((a, b) => +(a.type === 'guest') - +(b.type === 'guest') || byNo(a, b)).map(p => p.id)), at = (p: Player) => { const i = order.indexOf(p.id); return i < 0 ? 999 : i; }, list = [...alive].sort((a, b) => at(a) - at(b));
  const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x)), noOf = (p: Player) => d[p.id]?.no ?? p.no, posOf = (p: Player) => d[p.id]?.pos ?? p.pos;
  const changed = list.filter(p => noOf(p) !== p.no || !same(posOf(p), p.pos)), twin = (p: Player) => noOf(p) ? list.filter(q => q !== p && noOf(q) === noOf(p)) : [];
  const save = (n: Draft) => { kept[tid] = n; setD(n); }, up = (p: Player, x: Draft[string]) => save({ ...d, [p.id]: { ...d[p.id], ...x } });
  const store = async () => {
    const clash = changed.find(p => noOf(p) !== p.no && twin(p).length); if (clash) { const e = document.getElementById(`no-${clash.id}`); e?.focus({ preventScroll: true }); e?.scrollIntoView({ block: 'center' }); return ui.toast(`${noOf(clash)} 號有兩個人，請先改好`); }
    setBusy(true); const r = await Promise.allSettled(changed.map(p => ops.editPlayer(db, s.who, p, { ...p, no: noOf(p), pos: posOf(p) }, `補 ${p.name} 的背號和守位`))), fail = r.find(x => x.status === 'rejected');
    const n = { ...kept[tid] }; changed.forEach((p, i) => { if (r[i].status === 'fulfilled') delete n[p.id]; }); save(n); setBusy(false); setOpen('');
    ui.toast(fail ? `有 ${r.filter(x => x.status === 'rejected').length} 位沒有存成功。${say((fail as PromiseRejectedResult).reason)}` : `已儲存 ${changed.length} 位`); if (!fail) setBad([]);
  };
  const next = (id: string) => { const i = list.findIndex(p => p.id === id), e = document.getElementById(`no-${list[i + 1]?.id}`); if (e) e.focus(); else (document.activeElement as HTMLElement | null)?.blur(); };
  const a = list.filter(p => !noOf(p)).length, b = list.filter(p => !posOf(p).length).length;
  if (!s.players) return <p className="loading">讀取中…</p>;
  return <div className="in"><section><p className="dim"><a href={to('players')} style={{ color: 'inherit' }}>回到球員名單</a></p><h1 style={{ marginTop: 8 }}>背號和守位</h1>
    <p style={{ marginTop: 8 }}>{a || b ? [a && `${a} 人沒有背號`, b && `${b} 人沒有常守的守位`].filter(Boolean).join('，') : '全隊都填好了'}</p><p className="dim">都是選填，知道多少填多少，之後可以再補。</p>
    <div className="row" style={{ marginTop: 14 }}><button onClick={() => ui.open(<PasteNumbers of={list} put={(x, w) => { const n = { ...kept[tid] }; for (const { id, no } of x) n[id] = { ...n[id], no }; save(n); setBad(w); }} />)}>貼上背號</button></div>
    {bad.length > 0 && <div className="note" role="status"><b>這幾筆沒有帶入，請自己填：</b>{bad.map((x, i) => <p key={i}>{x}</p>)}</div>}
    <ul className="fillin">{list.map(p => { const t = twin(p), pos = posOf(p), on = open === p.id; return <li key={p.id} className={changed.includes(p) ? 'mod' : ''}>
      <b>{p.name}{p.type === 'guest' && <> <span className="tag">支援</span></>}</b>
      <input id={`no-${p.id}`} className="num" inputMode="numeric" enterKeyHint="next" autoComplete="off" maxLength={3} placeholder="背號" aria-label={`${p.name}的背號`} aria-invalid={t.length > 0} value={noOf(p)} onChange={e => up(p, { no: e.target.value.replace(/\D/g, '') })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); next(p.id); } }} />
      <button aria-expanded={on} aria-label={`${p.name}的守位：${pos.join('、') || '還沒選'}`} onClick={() => setOpen(on ? '' : p.id)}><span className={pos.length ? '' : 'dim'}>{pos.join('、') || '選守位'}</span></button>
      {t.length > 0 && <p className="warnline" role="alert">和{t.map(q => q.name).join('、')}的背號一樣</p>}
      {on && <div className="chips">{POS.map(x => <label key={x}><input type="checkbox" checked={pos.includes(x)} onChange={e => up(p, { pos: POS.filter(y => y === x ? e.target.checked : pos.includes(y)) })} /><span>{x}</span></label>)}</div>}</li>; })}</ul>
    {!list.length && <p className="note">還沒有現役球員，請先到球員頁匯入名單。</p>}</section>
    <div className="bar2"><div className="in">{changed.length > 0 && !busy && <button onClick={() => { const old = d; save({}); setBad([]); ui.toast('已放棄修改', () => save(old)); }}>放棄修改</button>}<button className="go" disabled={!changed.length || busy} onClick={() => void store()}>{busy ? '儲存中…' : changed.length ? `儲存 ${changed.length} 位` : '還沒有修改'}</button></div></div></div>;
}
export const FillButton = () => <button onClick={() => go('players-fill')}>補背號和守位</button>;
