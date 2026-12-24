---
name: project-init
description: 智慧點名 S01 環境檢查
---
# S01 環境檢查

觸發與輸入：VAC-01 進入環境檢查時，讀取任務紀錄、前一步輸出與授權表。

工具：Git、Python、Node、Wrangler、Supabase CLI

步驟：確認版本與未提交修改，建立獨立開發分支。執行 python3 tests/check.py，檢查授權表。

例外：缺工具先記錄，不擅自升級服務。

驗收輸出：環境清單與檢查結果。
