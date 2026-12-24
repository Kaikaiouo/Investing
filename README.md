# 分寸

台股、美股和 ETF 的收盤資料，加上算部位、持股和交易紀錄的網頁工具。每個交易日自動更新。

## 改名字

打開 `config.js`，把 `NAME = '分寸'` 引號裡的字換掉，存檔就好。持股和紀錄不會受影響。（網址要改的話，是改 repo 名稱，網址變了以後紀錄要用備份檔搬過去。）

## 檔案

- `index.html`、`style.css`、`app.js`：網頁
- `core.js`：部位、損益和分類的計算
- `config.js`：名稱和資料網址
- `update.py`：抓資料的程式，只用 Python 標準函式庫
- `watchlist.txt`、`watchlist-us.txt`：這些股票會多抓 60 天走勢，台股還有法人買賣超。直接在 GitHub 上加代號就會重跑
- `data/latest.json`：最新資料。`data/daily/` 是每天的台股收盤價，保留 70 個交易日
- `data/catalog.json`：產業、題材和 ETF 分類，整理到 2026-03-30。之後上市的股票會自動放進「新上市櫃」

台股每週一到週五下午開始排三次更新，GitHub 有時會晚幾個小時才跑。不在清單裡的股票，要累積 20 個交易日才有月線。抓不到的來源會記在 `latest.json` 的 `errors`，也會寫在網頁最下面。

FinMind 沒有金鑰時每小時約 300 次。清單要再加長的話，到 FinMind 申請免費金鑰，存成 repo 的 secret `FINMIND_TOKEN`。

測試：`python -m unittest` 和 `node --test test_core.mjs`

## 注意

這是公開的 repo，不要放持股、成本或任何金鑰。你在網頁裡輸入的持股只存在自己的瀏覽器。

資料來源：證交所與櫃買中心、FinMind、[US-Stock-Symbols](https://github.com/rreichel3/US-Stock-Symbols)。第三方套件：Preact 和 htm。資料僅供參考，不是投資建議。
