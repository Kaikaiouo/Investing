# Investing

每個交易日收盤後，自動抓台股和美股的收盤資料。給「分寸」投資工具使用。

- `update.py`：抓資料的程式，只用 Python 標準函式庫
- `watchlist.txt`：追蹤清單，這些股票會多抓月線和法人買賣超。直接在 GitHub 上改就會重跑
- `data/latest.json`：整理好的最新資料
- `data/daily/`：每天的全市場收盤價，保留 70 個交易日
- `.github/workflows/update.yml`：台灣時間週一到週五 18:17 和 22:43 自動執行

不在追蹤清單的台股，要累積 20 個交易日才有月線。抓不到的來源會記在 `latest.json` 的 `errors`。

資料來源：證交所與櫃買中心 OpenAPI、FinMind、[US-Stock-Symbols](https://github.com/rreichel3/US-Stock-Symbols)。

這是公開的 repo，不要放持股、成本或任何金鑰。資料僅供參考，不是投資建議。
