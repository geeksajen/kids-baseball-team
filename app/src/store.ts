import * as F from 'firebase/firestore';
import { sim } from './sim';

/* 模擬模式的資料庫不連網路，寫入永遠等不到伺服器確認；稍等畫面更新後就當作完成。平常完全照原本的方式 */
const done = <T,>(p: Promise<T>): Promise<T> => { if (!sim) return p; p.catch(() => {}); return new Promise(r => setTimeout(() => r(undefined as T), 60)); };
export const setDoc = ((...a: Parameters<typeof F.setDoc>) => done(F.setDoc(...a))) as typeof F.setDoc;
export const updateDoc = ((...a: Parameters<typeof F.updateDoc>) => done(F.updateDoc(...a))) as typeof F.updateDoc;
export const deleteDoc = ((r: F.DocumentReference) => done(F.deleteDoc(r))) as typeof F.deleteDoc;
export const writeBatch = (db: F.Firestore) => { const b = F.writeBatch(db), go = b.commit.bind(b); b.commit = () => done(go()); return b; };
export const getDocsFromServer = (sim ? F.getDocs : F.getDocsFromServer) as typeof F.getDocsFromServer;
