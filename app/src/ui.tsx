import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export const say = (e: unknown) => {
  const c = (e as { code?: string }).code ?? '';
  if (c === 'sim') return '模擬模式不能這樣做。要換身分，請用最上面的選單';
  if (c.includes('permission-denied')) return '沒有存成功：權限已經改變，或剛剛有別人改過。請重新整理再試';
  if (c.includes('unavailable') || c.includes('network')) return '連不上網路，請稍後再試';
  if (c.includes('popup-blocked')) return '瀏覽器擋住了登入視窗，請允許彈出視窗';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '登入已取消';
  if (c.includes('resource-exhausted')) return '今天的免費額度用完了，明天會自動恢復';
  console.error(e);
  return '沒有成功，請再試一次';
};

interface Ui { open: (n: ReactNode) => void; close: () => void; toast: (t: string, undo?: () => void) => void }
const UiCtx = createContext<Ui>(null as unknown as Ui);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<{ n: ReactNode; k: number } | null>(null), [msg, setMsg] = useState<{ t: string; undo?: () => void } | null>(null), dlg = useRef<HTMLDialogElement>(null), timer = useRef(0);
  const [ui] = useState<Ui>(() => ({
    open: n => { setMsg(null); setSheet(s => ({ n, k: (s?.k ?? 0) + 1 })); }, close: () => setSheet(null),
    toast: (t, undo) => { setMsg({ t, undo }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(null), undo ? 7000 : 3500); },
  }));
  useEffect(() => { const d = dlg.current!; if (sheet && !d.open) d.showModal(); if (!sheet && d.open) d.close(); if (sheet) d.scrollTop = 0; }, [sheet]);
  useEffect(() => { const f = () => { setSheet(null); setMsg(m => m?.undo ? null : m); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // 視窗開著時，提示要放在視窗裡面才看得到
  const toast = <div id="toast" className={msg ? 'on' : ''} role="status" aria-live="polite">{msg?.t}{msg?.undo && <button type="button" onClick={() => { msg.undo!(); setMsg(null); }}>復原</button>}</div>;
  return <UiCtx.Provider value={ui}>{children}
    <dialog ref={dlg} onClose={() => { if (!dlg.current?.open) setSheet(null); /* 通知會晚到，這時可能已經開了下一個視窗 */ }} onClick={e => { if (e.target === dlg.current) setSheet(null); }}>{sheet && <Own key={sheet.k} close={() => setSheet(x => x?.k === sheet.k ? null : x)}>{sheet.n}</Own>}{sheet && toast}</dialog>
    {!sheet && toast}</UiCtx.Provider>;
}

/** 每個視窗只能關掉自己：存檔較慢時，不會把之後才打開的視窗關掉 */
function Own({ close, children }: { close: () => void; children: ReactNode }) {
  const ui = useUi(), [mine] = useState<Ui>(() => ({ ...ui, close }));
  return <UiCtx.Provider value={mine}><div>{children}</div></UiCtx.Provider>;
}

/** 視窗表單：送出中會鎖住按鈕，失敗時留在原畫面並顯示原因 */
export function Sheet({ title, go, red, act, children }: { title: string; go?: string; red?: boolean; act?: () => Promise<unknown> | void; children: ReactNode }) {
  const ui = useUi(), [busy, setBusy] = useState(false);
  return <form noValidate onSubmit={async e => { e.preventDefault(); if (!act || busy) return; setBusy(true); try { await act(); } catch (x) { ui.toast(say(x)); } finally { setBusy(false); } }}>
    <h2>{title}</h2>{children}
    <div className="foot"><button type="button" onClick={ui.close}>{go ? '取消' : '關閉'}</button>{go && <button className={red ? 'red' : 'go'} disabled={busy}>{busy ? '處理中…' : go}</button>}</div></form>;
}
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="f">{label}{children}</label>;
export const Pick = ({ v, set, of }: { v: string; set: (v: string) => void; of: (string | [string, string])[] }) =>
  <select value={v} onChange={e => set(e.target.value)}>{of.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; return <option key={k} value={k}>{t}</option>; })}</select>;

export const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
export function CopyBox({ text, rows = 3, label }: { text: string; rows?: number; label: string }) {
  const ui = useUi(), ref = useRef<HTMLTextAreaElement>(null);
  return <><Field label={label}><textarea ref={ref} readOnly rows={rows} value={text} /></Field>
    <button type="button" className="go" style={{ marginTop: 10 }} onClick={async () => { if (await copy(text)) ui.toast('已複製'); else { ref.current?.select(); ui.toast('請長按選取的文字來複製'); } }}>複製</button></>;
}
