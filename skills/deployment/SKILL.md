---
name: deployment
description: 智慧點名 S05 部署測試版
---
# S05 部署測試版

觸發與輸入：VAC-01 進入部署測試版時，讀取任務紀錄、前一步輸出與授權表。

工具：GitHub、Workers Static Assets、Wrangler

步驟：確認目標為隔離測試環境。檢查套件鎖、建置與測試，使用 Workers Secrets，核准後部署 staging。記錄上一版及回復步驟。

例外：缺授權只執行本機測試，不部署正式站。

驗收輸出：版本、測試網址、部署紀錄與操作手冊。
