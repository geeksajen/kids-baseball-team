# 少棒球隊紀錄簿（正式版）

React＋TypeScript＋Firebase。需要 Node 24 和 Java 25（只有模擬器和測試會用到 Java）。

```bash
npm install
```

| 指令 | 用途 |
|---|---|
| `npm run emulators` | 啟動本機模擬器 |
| `VITE_EMULATOR=1 npm run dev` | 用模擬器開發，不會碰到真實資料 |
| `npm test` | 安全規則測試 |
| `npm run e2e` | 完整操作流程測試，需要 Playwright |
| `npm run build` | 產生網站檔案 |

- `firestore.rules`：權限規則，改動後要重新貼到 Firebase 主控台。
- `src/ops.ts`：所有寫入資料庫的動作，和規則互相對應。
- 真實的球員資料、賽程與金鑰都不可放進存放庫。

## 聯盟賽程

`league/` 是抓賽程的程式，由 `.github/workflows/league.yml` 定時執行。GitHub 只會執行預設分支（`main`）上的排程，所以改動後要一併更新到 `main`。

## 更新網站

GitHub Pages 目前使用 `claude/prototype` 分支的根目錄。先在這個分支 `npm run build`，再把 `dist/` 的全部內容複製到那個分支的根目錄。

球隊短網址（例如 `…/yh/`）設定在 `src/sites.ts`，建置時會替每一隊產生一個資料夾。代號發出去之後不要改。
