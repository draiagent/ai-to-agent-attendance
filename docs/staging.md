# 單一 Worker 測試部署 516ff329
基底 84c148d。Dashboard 手動部署，未啟用 Git 自動建置或帳戶級部署權杖。本次控制台版本使用瀏覽器相容的 Web Crypto 與內嵌靜態檔。只限虛構名冊。

在專案根目錄以 Node 24、Python 3 執行下列指令。輸出 private/worker.js，僅將這份編譯檔部署至指定 Worker。部署腳本依賴此版原始碼，更新後須重新測試。不可直接以預設 wrangler deploy 取代，原始入口沒有相同的教師角色限制。

```sh
npm ci
npm run build
python3 scripts/prepare-staging.py
node_modules/.bin/esbuild private/entry.ts --bundle --platform=browser --format=esm --minify --outfile=private/worker.js
```

移轉學校前先更換 scripts/prepare-staging.py 內的 APP_ORIGIN。由管理者在 Worker 執行時變數與機密設定 SUPABASE_URL、SUPABASE_PUBLISHABLE_KEY、SUPABASE_SECRET_KEY、QR_SIGNING_SECRET。後兩項必須用加密機密，QR 簽章使用獨立隨機密鑰。缺任一值時僅顯示設定中。Supabase 測試教師須由管理者指定 app_metadata.role 為 attendance_teacher，不採用可由使用者修改的 user_metadata。設定後以兩位模擬教師重跑驗收。不得提交任何機密。
