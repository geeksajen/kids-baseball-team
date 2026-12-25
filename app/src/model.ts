import type { Timestamp } from 'firebase/firestore';

export const POS = ['投手', '捕手', '一壘', '二壘', '三壘', '游擊', '左外野', '中外野', '右外野'];
export type Status = 'active' | 'left' | 'hidden';
export interface PlayerForm {
  name: string; no: string; school: string; grade: string; throws: string; bats: string;
  pos: string[]; type: 'team' | 'guest'; status: Status; isNew: boolean;
}
export interface PlayerData extends PlayerForm { at: Timestamp; upd: Timestamp; rev: string }
export interface Player extends PlayerData { id: string }
/** 認領這位球員的家長 */
export interface Owner { uid: string; nick: string }
export interface Team { name: string; mins: number; need: number }
export interface Staff { name: string; role: 'admin' | 'staff'; title: string; status: 'active' | 'off' }
export interface LogEntry {
  id: string; uid: string; nick: string; at: Timestamp; what: string; pid?: string; gid?: string; pids?: string[];
  before: PlayerData | GameData | null; after: PlayerData | GameData | null;
}

export type GameStatus = 'draft' | 'set' | 'live' | 'done' | 'cancel';
/** 出賽名單的一筆。pid 為 null 是沒有登錄的單場支援 */
export interface Entry { id: string; pid: string | null; name: string; no: string; pos: string; guest: boolean }
export interface GameForm {
  date: string; time: string; meet: string; opp: string; venue: string; type: string; side: string; mins: number; need: number; note: string;
}
export interface GameData extends GameForm { status: GameStatus; moved: boolean; roster: Entry[]; pids: string[]; at: Timestamp; rev: string; lg?: Lg; live?: Live }
/** 開賽時的設定。之後每個動作存在 games/{gid}/ev，局面由 play.ts 重算；sum 是結束時的總結 */
export interface Live { first: boolean; all: boolean; t0: number; end: number | null; order: string[]; pos: Record<string, string>; sum?: Sum }
export type Tally = Partial<Record<'pa' | 'ab' | 'obd' | 'h' | 'tb' | 'h2' | 'h3' | 'hr' | 'bb' | 'hp' | 'k' | 'q' | 'rbi' | 'r' | 'sb' | 'cs' | 'pn' | 'ps' | 'po' | 'pr' | 'pk' | 'pbb' | 'ph', number>>;
export interface Sum { us: number[]; them: number[]; by: Record<string, Tally>; pas: Record<string, string[]>; n: number }
/** 比賽中的一筆紀錄，寫入後不能改。t 是手機時間，只用來排同一支手機還沒上傳的紀錄；ts 是伺服器時間，未上傳時為 null */
export interface PlayEv { id: string; k: 'ab' | 'run' | 'p' | 'ra' | 'po' | 'half' | 'sub' | 'join' | 'count' | 'score' | 'fix' | 'undo' | 'ask' | 'no'; uid: string; nick: string; t: number; ts: Timestamp | null; x: Record<string, unknown> }
/** 上次從聯盟賽程讀到的內容，用來判斷聯盟那邊有沒有改 */
export interface Lg { season: string; no: string; date: string; time: string; venue: string; opp: string; us: number | null; them: number | null }
/** 球隊的聯盟設定：我們是哪一隊、新比賽預設提早幾分鐘集合 */
export interface League { team: string; lead: number }
export interface Schedule {
  url: string; title: string; season: string; checked: string; error: string;
  games: { no: string; date: string; time: string; a: string; b: string; sa: number | null; sb: number | null; venue: string; note: string }[];
}
export interface Game extends GameData { id: string }

/* 不含容易看錯的 I、L、O、0、1 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => {
  let out = '';
  while (out.length < 8) for (const n of crypto.getRandomValues(new Uint8Array(16))) if (n < 248 && out.length < 8) out += ALPHABET[n % 31];
  return out;
};
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export const emptyPlayer: PlayerForm = { name: '', no: '', school: '國小', grade: '', throws: '', bats: '', pos: [], type: 'team', status: 'active', isNew: false };
/** 只問年級，學籍由年級推算。沒填年級時不顯示學籍，資料庫裡的預設值不代表真的是國小 */
export const schoolOf = (grade: string, old: string) => /[七八九]/.test(grade) ? '國中' : grade ? '國小' : old;
export const about = (p: PlayerForm) => p.grade ? `${p.school} ${p.grade}`.trim() : p.school === '國中' ? '國中' : '';
/** 找出可能重複的球員：名字相同，或現役球員背號相同 */
export const findDup = (list: Player[], f: PlayerForm, id?: string) => {
  const others = list.filter(p => p.id !== id && p.status !== 'hidden');
  return others.find(p => p.name === f.name) ?? (f.no && f.status === 'active' ? others.find(p => p.status === 'active' && p.no === f.no) : undefined);
};
export const byNo = (a: Player, b: Player) => (a.no === '' ? 9999 : +a.no) - (b.no === '' ? 9999 : +b.no) || a.name.localeCompare(b.name, 'zh-Hant');
