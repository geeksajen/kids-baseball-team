// 用法：node league/fetch.mjs <schedule.json 的路徑>
// 抓聯盟賽程並更新檔案。抓不到或看不懂時保留上次的賽程，只記下錯誤，網站會提醒管理員。
import { readFileSync, writeFileSync } from 'node:fs';
import { readPage } from './parse.mjs';

const file = process.argv[2], HOST = 'https://www.xn--zqsx34b.net/';
const DEFAULT = `${HOST}%E8%B3%BD%E7%A8%8B/u12%E8%B3%BD%E7%A8%8B%E8%A1%A8`;
// 管理員在網站上設定的賽程網址。這份設定本來就公開，不需要金鑰
const SETTING = 'https://firestore.googleapis.com/v1/projects/kids-baseball-book/databases/(default)/documents/public/league';
const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'schedule-sync/1.0' } }); return r; };

let old = null; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch { /* 第一次執行 */ }
let url = old?.url ?? DEFAULT;
try { const r = await get(SETTING); if (r.ok) url = (await r.json()).fields.url.stringValue; } catch (e) { console.log('讀不到網址設定，沿用上次的網址', e.message); }

const now = new Date().toISOString(); let next;
try {
  if (!url.startsWith(HOST)) throw new Error('只支援聯盟網站的網址');
  const r = await get(url); if (!r.ok) throw new Error(`聯盟網站回應 ${r.status}`);
  next = { url, ...readPage(await r.text()), checked: now, error: '' };
} catch (e) {
  const same = old?.url === url ? old : null;
  next = { url, title: same?.title ?? '', season: same?.season ?? '', games: same?.games ?? [], checked: same?.checked ?? '', error: String(e.message).slice(0, 100) };
}
const core = d => d && JSON.stringify([d.url, d.title, d.season, d.games, d.error]);
// 內容沒變時一天只更新一次檢查時間，避免留下大量沒有意義的紀錄
if (core(old) === core(next) && Date.parse(now) - Date.parse(old.checked || 0) < 20 * 36e5) console.log('沒有變動');
else { writeFileSync(file, `${JSON.stringify(next, null, 1)}\n`); console.log(`已更新：${next.games.length} 場`, next.error); }
