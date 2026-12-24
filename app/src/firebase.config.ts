import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase 主控台給的網頁設定，貼在這裡。
 * 這些值會公開，不是密碼；資料由 firestore.rules 保護。
 * 絕對不要把「服務帳戶金鑰」放進來。
 */
export const firebaseConfig: FirebaseOptions | null = null;
