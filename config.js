// 要改名稱，改這一行就好。紀錄存在瀏覽器裡，和名稱無關，不會不見。
export const NAME = '分寸';

// 行情從這裡讀，每天更新後幾分鐘內就看得到
export const DATA_URL = 'https://raw.githubusercontent.com/Kaikaiouo/Investing/main/data/latest.json';

// 籌碼（外資、投信、大戶），放在另一個分支，每次整個換新
export const CHIP_URL = 'https://raw.githubusercontent.com/Kaikaiouo/Investing/chips/';

// 每小時整理一次的新聞標題，也放在另一個分支
export const NEWS_URL = 'https://raw.githubusercontent.com/Kaikaiouo/Investing/news/news.json';

// 信用交易的規定，改規定時改這裡就好。頁面上會寫出查證日期。
// 融資最高六成；融券保證金 11/23 起 150%（平常是 90%）；追繳線 11/24 起 120%（原本 130%）。
export const RULES = { margin: 0.6, short: 1.5, line: 1.2, normal: 1.3, rate: 0.065, checked: '2026-12-26' };
