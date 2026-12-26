# 智慧點名系統 Agent · v0.1.7
益力康生技永續智能研究院

AI Coach 益力康陳董 x CGM Coach 血糖教練 | 2026 AI to Agent | 2027 AI to AGI Agent

**[開啟智慧點名系統測試站](https://attendance-staging.dr-aiagent.workers.dev)**（隔離測試站，僅限模擬名冊；教師需登入）

## VAC-01｜智慧點名自動化任務

將第 02 張 VAC-01 圖卡交給建置 Agent，依 [AGENTS.md](AGENTS.md) 從五人模擬名冊開始。點圖可開啟原圖。

<p align="center"><a href="cards/01-VAD-01-智慧點名決策模型.png"><img src="cards/01-VAD-01-智慧點名決策模型.png" width="49%" alt="01-VAD-01-智慧點名決策模型"></a> <a href="cards/02-VAC-01-智慧點名自動化任務.png"><img src="cards/02-VAC-01-智慧點名自動化任務.png" width="49%" alt="02-VAC-01-智慧點名自動化任務"></a></p>

<p align="center"><a href="cards/03-VSC-01-智慧點名系統建置技能.png"><img src="cards/03-VSC-01-智慧點名系統建置技能.png" width="49%" alt="03-VSC-01-智慧點名系統建置技能"></a> <a href="cards/04-VAC-02-智慧點名獨立驗收.png"><img src="cards/04-VAC-02-智慧點名獨立驗收.png" width="49%" alt="04-VAC-02-智慧點名獨立驗收"></a></p>

第 06 步第二階段已完成本機 MVP。詳見 [操作與驗證](docs/mvp.md)。使用 Node.js 24，執行 `npm ci` 再執行 `npm run dev`。雲端與課堂驗收待完成。既有 Muse 系統維持原狀。

## 啟動方式
讓 Codex 或 Claude Code 開啟此儲存庫，提供第 02 張圖卡或下列任務。

> 讀取 AGENTS.md，使用示範課與五名模擬學生，先在本機完成開場、掃碼、即時名單與 CSV。列出實測結果及尚缺的授權。

在專案根目錄執行 `python3 tests/check.py`，預期顯示 5 筆名冊、4 張原圖、6 個技能。此檢查不計入系統驗收分數。

- [啟動規則](AGENTS.md) · [老師授權與告知](docs/authorization.md) · [獨立驗收](docs/acceptance.md)
- [五筆模擬名冊](templates/demo.csv) · [空白名冊](templates/roster.csv)
- [版本紀錄](CHANGELOG.md) · [協作方式](CONTRIBUTING.md) · [授權](LICENSE)（保留所有權利）

## 四張工程圖卡
原圖保留「規劃中」字樣。儲存庫已建立，執行順序以 AGENTS.md 為準。

- [01-VAD-01-智慧點名決策模型](cards/01-VAD-01-智慧點名決策模型.png)
- [02-VAC-01-智慧點名自動化任務](cards/02-VAC-01-智慧點名自動化任務.png)
- [03-VSC-01-智慧點名系統建置技能](cards/03-VSC-01-智慧點名系統建置技能.png)
- [04-VAC-02-智慧點名獨立驗收](cards/04-VAC-02-智慧點名獨立驗收.png)
