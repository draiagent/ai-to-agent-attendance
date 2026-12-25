# 第 06 步第二階段 · 本機操作與測試
## 五分鐘示範
1. 使用 Node.js 24.12 以上的 24 系列。在解壓後的專案根目錄執行 `npm ci`，再執行 `npm run dev`。Windows 亦可執行 start-demo.cmd。首次安裝需要網路。
2. 同一台電腦開啟 http://127.0.0.1:4173，用終端機顯示的臨時模擬密碼登入。重新啟動會換密碼，本機資料存於 private/demo。僅使用虛構資料。
3. 沿用預載五人名冊與示範座標，建立課程並開場。選「簽到頁」，保留示範座標，輸入 001、模擬學生1。開啟後有 3 分鐘填寫，不受 30 秒換碼影響。網頁僅綁定本機，實體手機無法連回電腦。
4. 回到教師頁，將 002 改為請假，結束點名。應有 1 人出席、1 人請假、3 人缺席。測試重複簽到時請在結束前操作。同一瀏覽器不能替第二人自動簽到。
5. 匯出兩份 CSV。試算表匯入時把學號指定為文字。學期統計只計已結束場次，須先確認遲到計出席、請假扣除。Ctrl+C 停止本機服務。

## ATT-006B 建置者自測
基底 7f6ed6f，受測版本以本文件所在分支的提交為準。使用本機 PGlite 執行與雲端共用的 migration，以本機角色模擬 auth.uid()。

|執行項目|結果|
|---|---|
|python3 tests/check.py|四圖、六技能、五筆名冊通過|
|npm run typecheck、npm run build|通過|
|npm test|T01–05、T07–10 共九個子測試通過，另檢查關場、補缺席|
|python tests/browser.py|Chromium 解碼頁面 QR，390×844 模擬學生頁、模擬定位、名單刷新、人工請假、關場及 T06 兩種 CSV 通過|
|npx wrangler deploy --dry-run --env staging|本機打包通過，未上傳|

瀏覽器重跑需另備 Python Playwright、Chromium，啟動本機站後以 DEMO_PASSWORD 傳入當次模擬密碼，CHROMIUM 指定瀏覽器執行檔。重跑建立新的示範課。測試不記錄密碼。

v0.1.1 另測跨碼填寫、憑證竄改與換裝置、修改紀錄、刪除權限及教師角色，npm test 與 tests/browser.py 通過。

## 雲端測試前
僅限隔離 staging。確認 Supabase 目標沒有同名資料表、可用配額及教師測試帳號。審查 supabase/migrations 後先預覽再依授權套用。Worker 設 APP_ORIGIN（完整 HTTPS 來源，不含結尾斜線）、SUPABASE_URL、SUPABASE_PUBLISHABLE_KEY，另以 Secrets 配置 SUPABASE_SECRET_KEY 與 QR_SIGNING_SECRET。不要把密鑰寫入 Git。雲端使用 Supabase Auth，Realtime 訂閱及兩秒更新備援。只在核准測試範圍內部署，記錄 Worker 版本及資料庫變更，失敗時回復上版 Worker，資料庫另依審核過的還原計畫處理。

## 待驗收
獨立審查、真實 Auth 與 Realtime、雲端延遲及 CPU 配額、實機定位、課堂投影與同時簽到負載尚未驗證。裝置記號可因瀏覽器更換而失效，位置來自瀏覽器。有效期內轉傳與無痕測試尚無成功率。正式使用前須處理告知與保存政策、簽到頻率限制、日誌與備份。本階段不得放入真實學生資料或自行核准上線。
