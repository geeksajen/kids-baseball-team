# Firebase 設定

約 10 分鐘，全部在瀏覽器完成。主控台的按鈕名稱可能略有不同。

## 1. 建立專案

1. 開啟 [Firebase 主控台](https://console.firebase.google.com)，用要管理球隊的 Google 帳號登入。
2. 按「建立專案」。**專案名稱和代號會公開，不要用真實隊名**，例如 `kids-baseball-book`。
3. Google Analytics 選「不啟用」。
4. 方案維持 **Spark（免費）**，不要綁信用卡。

## 2. 建立資料庫

1. 左側選 Firestore Database，按「建立資料庫」。
2. 版本選 Standard，地點選 **`asia-east1`（台灣）**。**地點之後不能改。**
3. 選「正式版模式」。

## 3. 貼上安全規則

1. 在 Firestore 的「規則」分頁，刪掉原本的內容。
2. 貼上 [`app/firestore.rules`](../app/firestore.rules) 的全部內容，按「發布」。

這一步決定誰能看到資料，**一定要在開始使用前完成**。

**之後每次規則有更新**，都要重做這一步：整份取代，再按「發布」。已有的資料不會受影響。

## 4. 開啟登入方式

1. 左側選 Authentication，按「開始使用」。
2. 在「登入方式」啟用**匿名**和 **Google**。
3. 在「設定」的「授權網域」，新增 `geeksajen.github.io`。

## 5. 取得網頁設定

1. 專案設定的「您的應用程式」，按網頁圖示 `</>`，填一個名稱並註冊。不用勾選 Firebase Hosting。
2. 把畫面上的 `firebaseConfig` 那一段複製給 Claude，或貼到 `app/src/firebase.config.ts`。

這一段可以公開。**「服務帳戶」頁面的私密金鑰絕對不要給任何人，也不要放進這個存放庫。**

## 6. 建立球隊

網站上線後，**立刻**用你的 Google 帳號開啟並建立球隊。第一個建立的人會成為管理員，之後就不能再建立。
