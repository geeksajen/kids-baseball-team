import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, linkWithCredential, linkWithPopup, signInAnonymously,
  signInWithCredential, signInWithPopup, signOut, type AuthError, type OAuthCredential,
} from 'firebase/auth';
import { clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebase.config';

/* 本機模擬器：npm run emulators 之後，用 VITE_EMULATOR=1 npm run dev */
export const emulator = import.meta.env.VITE_EMULATOR === '1';
export const configured = emulator || firebaseConfig !== null;
const app = initializeApp(emulator || !firebaseConfig ? { apiKey: 'demo', projectId: 'demo-kbt' } : firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'zh-TW';
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
if (emulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/* 清除手機上的資料要在資料庫開始使用之前做，所以先留記號，重新載入後才清 */
const WIPE = 'kbt-wipe';
export const wipeNext = () => sessionStorage.setItem(WIPE, '1');
export const started = sessionStorage.getItem(WIPE) ? clearIndexedDbPersistence(db).catch(e => console.warn(e)).finally(() => sessionStorage.removeItem(WIPE)) : Promise.resolve();

export const anonymous = () => signInAnonymously(auth);
export const leave = () => signOut(auth);
const taken = (e: unknown) => (e as AuthError).code === 'auth/credential-already-in-use';

/** 盡量把 Google 帳號接到目前的匿名身分，這樣「我的小孩」不會不見；帳號用過了就直接登入 */
export const google = async () => {
  const p = new GoogleAuthProvider(), u = auth.currentUser;
  p.setCustomParameters({ prompt: 'select_account' });
  if (!u?.isAnonymous) return void (await signInWithPopup(auth, p));
  try { await linkWithPopup(u, p); await u.getIdToken(true); }
  catch (e) {
    const c = taken(e) && GoogleAuthProvider.credentialFromError(e as AuthError);
    if (!c) throw e;
    await signInWithCredential(auth, c);
  }
};
/* 自動測試不能操作 Google 的視窗，只有模擬器才開放這個入口 */
if (emulator) (window as unknown as Record<string, unknown>).testGoogle = async (sub: string) => {
  const c: OAuthCredential = GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true }));
  const u = auth.currentUser;
  try { if (!u?.isAnonymous) throw { code: 'auth/credential-already-in-use' }; await linkWithCredential(u, c); await u.getIdToken(true); }
  catch (e) { if (!taken(e)) throw e; await signInWithCredential(auth, c); }
};
