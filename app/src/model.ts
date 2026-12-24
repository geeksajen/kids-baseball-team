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
  id: string; uid: string; nick: string; at: Timestamp; what: string; pid: string;
  before: PlayerData | null; after: PlayerData | null;
}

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
