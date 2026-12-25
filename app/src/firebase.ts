import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth';
import { clearIndexedDbPersistence, memoryLocalCache, connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebase.config';
import { fill, sim } from './sim';

/* 專案名稱帶埠號，各段流程測試的資料才不會互相影響 */
/* 本機模擬器：npm run emulators 之後，用 VITE_EMULATOR=1 npm run dev */
export const emulator = import.meta.env.VITE_EMULATOR === '1';
export const configured = emulator || firebaseConfig !== null;
// 模擬模式不使用正式專案的設定，所以不可能讀寫到真的資料
const app = initializeApp(sim ? { apiKey: 'sim', projectId: 'demo-sim' } : emulator || !firebaseConfig ? { apiKey: 'demo', projectId: `demo-kbt-${location.port}` } : firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'zh-TW';
export const db = initializeFirestore(app, { localCache: sim ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
if (emulator && !sim) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/* 清除手機上的資料要在資料庫開始使用之前做，所以先留記號，重新載入後才清 */
const WIPE = 'kbt-wipe';
export const wipeNext = () => sessionStorage.setItem(WIPE, '1');
export const started = sim ? fill(db) : sessionStorage.getItem(WIPE) ? clearIndexedDbPersistence(db).catch(e => console.warn(e)).finally(() => sessionStorage.removeItem(WIPE)) : Promise.resolve();

export const leave = async () => { if (sim) throw { code: 'sim' }; await signOut(auth); };
export const google = async () => { if (sim) throw { code: 'sim' }; const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); };
/* 自動測試不能操作 Google 的視窗，只有模擬器才開放這個入口 */
if (emulator && !sim) (window as unknown as Record<string, unknown>).testGoogle = (sub: string) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, name: sub, email: `${sub}@example.com`, email_verified: true })));
