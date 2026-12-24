---
name: database
description: 智慧點名 S02 建立四表
---
# S02 建立四表

觸發與輸入：VAC-01 進入建立四表時，讀取任務紀錄、前一步輸出與授權表。

工具：Supabase CLI、SQL

步驟：建立 courses、students、sessions、attendance migration。課程綁 Auth 教師，課程內學號唯一。用複合外鍵約束學生和場次同課。場次加學生唯一，場次加裝置記號非空時唯一。四表設定 RLS，學生禁止直讀寫，教師限本人課程。

例外：禁止重設遠端資料庫。

驗收輸出：本機重建與兩位教師隔離測試紀錄。
