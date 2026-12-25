import { useState } from 'react';
import { db } from './firebase';
import { addTo, another, bare, entry, guest, readChain, type Line } from './games';
import { emptyPlayer, type Entry, type Game } from './model';
import * as ops from './ops';
import { change, useS } from './session';
import { Field, say, Sheet, useUi } from './ui';

/* 貼上名單：在比賽頁會排進出賽名單，在球員頁只新增球員。沒有登錄過的名字會直接建立球員，只需要名字 */
export function Checks({ of, on, set }: { of: [string, string][]; on: string[]; set: (v: string[]) => void }) {
  return <div className="chips">{of.map(([v, t]) => <label key={v}><input type="checkbox" checked={on.includes(v)} onChange={e => set(e.target.checked ? [...on, v] : on.filter(x => x !== v))} /><span>{t}</span></label>)}</div>;
}
export function PasteSheet({ g, text = '' }: { g?: Game; text?: string }) {
  const s = useS(), ui = useUi(), players = s.players ?? [], [t, set] = useState(text);
  return <Sheet title={g ? '貼上名單' : '貼上名單匯入球員'} go="比對球員" act={async () => {
    if (!t.trim()) return ui.toast('請先貼上名單');
    ui.open(<MatchSheet g={g} text={t} lines={readChain(t, players, await ops.aliases(db, s.who))} />);
  }}><p className="dim">{g ? '教練整理的名單或家長接龍都可以，' : '從 LINE 複製教練整理的名單，'}整段貼進來。下一步會先讓你確認，系統不會保存這段文字。</p><Field label="名單文字"><textarea rows={8} value={t} onChange={e => set(e.target.value)} placeholder={'1.王小宇 2.李阿哲 3.陳小杰\n4.林安安 5.張大樹'} /></Field></Sheet>;
}
const GUEST = 'guest', NEW = 'new', SKIP = 'skip', TAG = { ok: ['已對上', 'ok'], new: ['新增球員', 'ok'], ask: ['需要選擇', 'warn'], same: ['同名，請確認', 'warn'], skip: ['略過', ''] } as const;
const start = (l: Line) => l.st === 'new' ? [NEW] : l.ids;
export function MatchSheet({ g, lines, text }: { g?: Game; lines: Line[]; text: string }) {
  const s = useS(), ui = useUi(), all = s.players ?? [], alive = all.filter(p => p.status === 'active'), [sel, setSel] = useState(() => lines.map(l => start(l))), [drop, setDrop] = useState(false);
  const [names, setNames] = useState(() => { const used = all.map(p => p.name); return lines.map(l => { const n = l.st === 'same' ? another(l.name, used) : l.name; if (l.st === 'same') used.push(n); return n; }); });
  const pick = (i: number, v: string[]) => setSel(sel.map((x, k) => k === i ? v : x)), who = (id: string) => { const p = all.find(x => x.id === id); return p ? `${p.name}${p.no && ` #${p.no}`}${p.grade && `，${p.grade}`}` : ''; };
  const make = lines.flatMap((_, i) => sel[i].includes(NEW) || sel[i].includes(GUEST) ? [i] : []), left = lines.filter((l, i) => l.st === 'same' && !sel[i].length).length;
  // 目前名單上，這次沒有提到的人
  const inNow = (r: Entry) => sel.some(v => !!r.pid && v.includes(r.pid)), gone = g?.roster.filter(r => !inNow(r)) ?? [];
  const act = async () => {
    if (left) { document.getElementById(`line${lines.findIndex((l, i) => l.st === 'same' && !sel[i].length)}`)?.scrollIntoView({ block: 'center' }); return ui.toast(`還有 ${left} 位同名的球員要確認`); }
    const want = make.map(i => names[i].trim()); if (want.some(n => !n)) return ui.toast('新增的球員要有名字');
    const clash = want.find((n, k) => want.indexOf(n) !== k || all.some(p => p.name === n)); if (clash) return ui.toast(`已經有人叫${clash}，請加上能區分的字`);
    const learn: Record<string, string[]> = {}, made = new Map<number, string>();
    // 一位一位建立。中途斷線時重貼一次即可，已經建立的會自動對上
    for (const i of make) { const id = await ops.addPlayer(db, s.who, { ...emptyPlayer, name: names[i].trim(), no: lines[i].no, ...(sel[i].includes(GUEST) ? { type: 'guest' as const, school: '' } : {}) }); made.set(i, id); if (lines[i].st !== 'same') learn[lines[i].key] = [id]; }
    for (const id of new Set(sel.flat())) { const p = all.find(x => x.id === id); if (p && p.status !== 'active') await ops.editPlayer(db, s.who, p, { ...p, status: 'active' }, `${p.name} 改回現役`); }
    const add: Entry[] = [];
    lines.forEach((l, i) => {
      const ids = sel[i].filter(v => all.some(p => p.id === v)); if (l.key && ids.length && l.st !== 'same' && ids.join() !== l.ids.join()) learn[l.key] = ids;
      sel[i].forEach(v => {
        const p = all.find(x => x.id === v);
        if (v === NEW || v === GUEST) add.push({ ...guest(names[i].trim(), l.no), pid: made.get(i)!, guest: v === GUEST }); else if (p) add.push(entry(p));
      });
    });
    if (Object.keys(learn).length) ops.learnAlias(db, s.who, learn).catch(e => ui.toast(say(e)));
    const more = made.size ? `新增 ${made.size} 位球員` : '';
    if (!g) { ui.close(); return ui.toast(more || '名單上的人都登錄過了'); }
    const off = new Set(drop ? gone.map(r => r.id) : []), n = addTo(g.roster, add).length - g.roster.length;
    if (n || off.size) change(s.who, g, c => ({ roster: addTo(c.roster.filter(r => !off.has(r.id)), add) }), '貼上名單', e => ui.toast(say(e)));
    ui.close(); ui.toast([n ? `已加入 ${n} 人` : off.size ? '' : '沒有新的人需要加入', off.size && `移除 ${off.size} 人`, more].filter(Boolean).join('，'));
  };
  const nameBox = (i: number) => (sel[i].includes(NEW) || sel[i].includes(GUEST)) && <Field label="登錄的名字"><input value={names[i]} maxLength={10} onChange={e => setNames(names.map((x, k) => k === i ? e.target.value : x))} /></Field>;
  const radio = (i: number, v: string, t: string) => <label key={v}><input type="radio" name={`same${i}`} checked={sel[i][0] === v} onChange={() => pick(i, [v])} /><span>{t}</span></label>;
  const count = (st: Line['st']) => lines.filter(l => l.st === st).length;
  return <Sheet title="確認比對結果" go={g ? '加入名單' : '匯入'} act={act}>
    <p className="note" role="status">{[[count('ok'), '位已登錄'], [count('new'), '位新球員'], [count('ask'), '筆要選擇'], [count('same'), '筆同名要確認'], [count('skip'), '筆略過']].filter(x => x[0]).map(x => x.join(' ')).join('、') || '沒有讀到名字'}</p>
    <ul>{lines.map((l, i) => <li key={i} id={`line${i}`}><div className="row sp"><b className="raw">{l.raw}</b><span className={`tag ${TAG[l.st][1]}`}>{TAG[l.st][0]}</span></div>
      {l.st === 'same' ? <><p className="dim">{l.why}，請選一個：</p><div className="chips">{l.mates.map(id => { const p = all.find(x => x.id === id)!; return radio(i, id, `是${who(id)}${p.status === 'active' ? '' : '，改回現役'}`); })}{radio(i, NEW, '是另一位同名的球員，新增')}{radio(i, SKIP, '重複寫了，略過')}</div>
        {sel[i].includes(NEW) && <><p className="dim" style={{ marginTop: 6 }}>請加上能區分的字，例如「{[...bare(l.name)].slice(0, 7).join('')}（大）」。</p>{nameBox(i)}</>}</>
        : <>{l.st !== 'new' && <p className="dim">{l.ids.map(k => `${who(k)}${g?.roster.some(r => r.pid === k) ? '（已在名單）' : ''}`).join('、')}{l.ids.length > 0 && l.why && '。'}{l.why || (l.ids.length ? '' : '找不到對應的球員')}</p>}
          <details open={l.st === 'ask'}><summary>{l.st === 'ask' ? '選擇球員，可複選' : '更改'}</summary><Checks of={[...(l.name ? [[NEW, '新增為球員'] as [string, string]] : []), ...(g && l.name ? [[GUEST, '新增為支援學長'] as [string, string]] : []), ...alive.map(p => [p.id, p.name] as [string, string])]} on={sel[i]} set={v => { const last = v.at(-1); pick(i, last === NEW ? v.filter(x => x !== GUEST) : last === GUEST ? v.filter(x => x !== NEW) : v); }} />{nameBox(i)}</details></>}</li>)}</ul>
    <p className="dim">沒有選人的列會略過。手動選過的稱呼會記住，下次自動對上。</p>
    {gone.length > 0 && <label className="check"><input type="checkbox" checked={drop} onChange={e => setDrop(e.target.checked)} /><span>移除這次沒有提到的 {gone.length} 人：{gone.map(r => r.name).join('、')}</span></label>}
    <button type="button" onClick={() => ui.open(<PasteSheet g={g} text={text} />)}>重貼</button></Sheet>;
}
