# 單一 Worker 測試部署 516ff329
基底 84c148d。Dashboard 手動部署，未啟用 Git 自動建置或帳戶級部署權杖。本次控制台版本使用瀏覽器相容的 Web Crypto 與內嵌靜態檔。只限虛構名冊。

在專案根目錄以 Node 24、Python 3 執行下列指令。輸出 private/worker.js，僅將這份編譯檔部署至指定 Worker。部署腳本依賴此版原始碼，更新後須重新測試。教師角色限制已在 src/worker.ts。

```sh
npm ci
npm run build
python3 scripts/prepare-staging.py
node_modules/.bin/esbuild private/entry.ts --bundle --platform=browser --format=esm --minify --outfile=private/worker.js
```

移轉學校前先更換 scripts/prepare-staging.py 內的 APP_ORIGIN。由管理者在 Worker 執行時變數與機密設定 SUPABASE_URL、SUPABASE_PUBLISHABLE_KEY、SUPABASE_SECRET_KEY、QR_SIGNING_SECRET。後兩項必須用加密機密，QR 簽章使用獨立隨機密鑰。缺任一值時僅顯示設定中。Supabase 測試教師須由管理者指定 app_metadata.role 為 attendance_teacher，不採用可由使用者修改的 user_metadata。設定後以兩位模擬教師重跑驗收。不得提交任何機密。

## 版本對照
頁首顯示的版本號取自 package.json。每次送驗同步更新 package.json、CHANGELOG 與下表，SHA 以 Git 提交為準。

|版本|提交|測試 Worker|
|---|---|---|
|v0.1.1|59b4474|a6cbdf27|
|v0.1.3|bb64ce2|2e5d06a2|
|v0.1.4|64525f0|未部署|
|v0.1.5|94df715|未部署|
|v0.1.6|cf580ef|af2df7ed|
|v0.1.7|c8b8dc8|f25c7fe1|
|v0.1.8|47c838a|17470af7|

## 由 516ff329 升級至 v0.1.1 以上
v0.1.1 之後各版只需更新 Worker，不需重跑 SQL。

1. 記下目前 Worker 版本，匯出需保留的 CSV。
2. 在 Supabase SQL Editor 執行 supabase/migrations/202612250002_delete_and_history.sql 一次。舊版 Worker 可在新資料表上繼續運作。
3. 依上方指令產生 private/worker.js，部署至測試 Worker。更新時不要有進行中的點名。
4. 在 Supabase Auth 關閉公開註冊，再以兩位模擬教師與兩支手機重跑驗收。

若需退回，先還原上一版 Worker，資料庫不必回復。刪除課程不影響已下載的 CSV 與 Supabase 備份，須另依保存政策處理。
