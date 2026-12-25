import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase 主控台給的網頁設定，貼在這裡。
 * 這些值會公開，不是密碼；資料由 firestore.rules 保護。
 * 絕對不要把「服務帳戶金鑰」放進來。
 */
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: 'AIzaSyAobxmEtlC_lbEnzAj6Yp6unLKAjBAs8vw',
  authDomain: 'kids-baseball-book.firebaseapp.com',
  projectId: 'kids-baseball-book',
  storageBucket: 'kids-baseball-book.firebasestorage.app',
  messagingSenderId: '378961789948',
  appId: '1:378961789948:web:e7a8146f0a85470c232879',
};
