import type { Timestamp } from 'firebase/firestore';

export const POS = ['投手', '捕手', '一壘', '二壘', '三壘', '游擊', '左外野', '中外野', '右外野'];
export type Status = 'active' | 'left' | 'hidden';
export interface PlayerForm {
  name: string; no: string; school: string; grade: string; throws: string; bats: string;
  pos: string[]; type: 'team' | 'guest'; status: Status; isNew: boolean;
}
export interface PlayerData extends PlayerForm { at: Timestamp; upd: Timestamp; rev: string }
export interface Player extends PlayerData { id: string }
export interface Team { name: string; mins: number; need: number }
export interface Staff { name: string; role: 'admin' | 'staff'; title: string; status: 'active' | 'off' }
export interface LogEntry {
  id: string; uid: string; nick: string; at: Timestamp; what: string; pid?: string; gid?: string; pids?: string[];
  before: PlayerData | GameData | null; after: PlayerData | GameData | null;
}

export type GameStatus = 'draft' | 'set' | 'done' | 'cancel';
/** 出賽名單的一筆。pid 為 null 是沒有登錄的單場支援 */
export interface Entry { id: string; pid: string | null; name: string; no: string; pos: string; guest: boolean }
export interface GameForm {
  date: string; time: string; meet: string; opp: string; venue: string; type: string; side: string; mins: number; need: number; note: string;
}
export interface GameData extends GameForm { status: GameStatus; moved: boolean; roster: Entry[]; pids: string[]; at: Timestamp; rev: string; lg?: Lg }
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
/** 找出可能重複的球員：暱稱相同，或現役球員背號相同 */
export const findDup = (list: Player[], f: PlayerForm, id?: string) => {
  const others = list.filter(p => p.id !== id && p.status !== 'hidden');
  return others.find(p => p.name === f.name) ?? (f.no && f.status === 'active' ? others.find(p => p.status === 'active' && p.no === f.no) : undefined);
};
export const byNo = (a: Player, b: Player) => (a.no === '' ? 9999 : +a.no) - (b.no === '' ? 9999 : +b.no) || a.name.localeCompare(b.name, 'zh-Hant');
