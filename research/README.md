# 重新驗證買賣訊號

網頁上「放到幾百檔一起看」的數字，都是這裡算出來的。計算用的就是網站自己的 `bt.js` 和 `history.js`，所以研究和網頁不會兩套結果。

## 怎麼做

1. `pip install numpy`，再跑 `python research/download.py`。每年挑前一年底成交最熱的 150 檔，包含後來下市的。免費額度每小時約 300 次，大約要四個半小時，中斷了再跑一次會接著抓。
2. `python research/tobin.py`
3. `node research/check.mjs` 看有沒有不合理的跳動
4. `node research/evidence.mjs stock`、`node research/evidence.mjs etf`、`node research/exits.mjs`、`node research/exits.mjs etf`、`node research/costs.mjs`
5. `node research/account.mjs`、`node research/account.mjs near`：整個帳戶照做會怎樣，和鄰近的設定是不是也一樣。`node research/rank.mjs`：同一天太多檔時，有沒有好的排法
6. `node research/publish.mjs` 寫成 `data/evidence.json` 和 `data/account.json`
7. 照結果檢查 `sets.js` 的兩組買法還對不對

`node research/null.mjs` 把真實股價的每日漲跌打亂，看完全沒用的做法有多少會被說成「有效」。改了 `bt.js` 的結論門檻就要重跑。

## 怎麼比

- 訊號出現的下一個交易日開盤買。開盤就鎖漲停的不算。
- 個股和「同一天的其他熱門股」比，ETF 和大盤、匯率這類條件和「平常」比。
- 同一個月的訊號常常一起出現，所以誤差用整個月當一組來估（60 天的用一季）。
- 試了一百多種條件，所以門檻比一般嚴：t 值要 3.5 以上，而且 2012 到 2019 年、2020 年以後都要比較好，才算有用。
