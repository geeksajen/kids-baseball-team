import { useEffect, useState } from 'react';
import { draw, gameCard, H, scoreOf, W, type Card } from './cards';
import type { Game } from './model';
import { useS } from './session';
import { Sheet, useUi } from './ui';

/** 先看到圖，再分享。圖要先準備好，因為 iPhone 只允許在按下按鈕的當下開啟分享選單。
    登入而且看得到全名的人預設用全名，可以改成遮字；其他人拿到的資料本來就遮著 */
export function CardSheet({ title, file, kinds, make }: { title: string; file: string; kinds?: string[]; make: (hide: boolean, kind: number) => Card }) {
  const s = useS(), ui = useUi(), [hide, setHide] = useState(false), [kind, setKind] = useState(0), [pic, setPic] = useState<{ url: string; f: File } | null>(null), [bad, setBad] = useState(false);
  const text = JSON.stringify(make(!s.inTeam || hide, kind));
  useEffect(() => {
    let on = true, url = ''; setPic(null); setBad(false);
    draw(JSON.parse(text) as Card).then(b => { if (!on) return; url = URL.createObjectURL(b); setPic({ url, f: new File([b], `${file}.png`, { type: 'image/png' }) }); }).catch(e => { console.error(e); if (on) setBad(true); });
    return () => { on = false; if (url) URL.revokeObjectURL(url); };
  }, [text, file]);
  const can = !!pic && !!navigator.canShare?.({ files: [pic.f] });
  const save = () => { if (!pic) return; const a = document.createElement('a'); a.href = pic.url; a.download = pic.f.name; document.body.append(a); a.click(); a.remove(); ui.toast('已下載。沒看到檔案的話，請長按圖片儲存'); };
  const send = async () => { if (!pic) return; if (!can) return save(); try { await navigator.share({ files: [pic.f] }); } catch (e) { if ((e as Error).name !== 'AbortError') { console.warn(e); ui.toast('無法開啟分享選單，請改用下載圖片'); } } };
  return <Sheet title={title} go={can || !pic ? '分享' : '下載圖片'} act={send}>
    {kinds && kinds.length > 1 && <div className="chips" style={{ marginTop: 12 }}>{kinds.map((k, i) => <label key={k}><input type="radio" name="kind" checked={kind === i} onChange={() => setKind(i)} /><span>{k}</span></label>)}</div>}
    <div className="pic" style={{ aspectRatio: `${W}/${H}` }}>{pic ? <img src={pic.url} alt={`${title}的預覽`} width={W} height={H} /> : <p className="dim" role="status">{bad ? '圖片沒有做成功，請關閉後再試一次' : '正在做圖…'}</p>}</div>
    {s.inTeam ? <><label className="check"><input type="checkbox" checked={hide} onChange={e => setHide(e.target.checked)} /><span>名字遮一個字</span></label><p className="dim">圖片傳出去就收不回來，要傳到隊外時建議遮字。</p></> : <p className="dim" style={{ marginTop: 10 }}>圖上的名字會遮一個字。</p>}
    {can && <button type="button" style={{ marginTop: 10 }} onClick={save}>下載圖片</button>}</Sheet>;
}
/** 比賽結束而且有比分時才出現 */
export function ResultButton({ g }: { g: Game }) {
  const s = useS(), ui = useUi(); if (!scoreOf(g) || !s.players) return null;
  return <button onClick={() => ui.open(<CardSheet title="分享比賽結果" file="game-result" make={hide => gameCard({ g, team: s.team?.name ?? '', players: s.players ?? [], hide })} />)}>分享結果</button>;
}
