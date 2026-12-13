# 辰宇落雁體 字帖產生器

貼上文字，或上傳 txt / docx / pdf 文章，就能產生可以列印的辰宇落雁體字帖。

- 格子：田字格、米字格、方格、橫線（直書時是直線）
- 方向：橫書、直書（直書會自動換成直式標點）
- 練習方式：淺色描紅、黑色範字、只印格子；每行字後面可以空 1～2 行讓你照著寫
- A4 列印，或在列印視窗選「另存為 PDF」
- 所有處理都在瀏覽器裡完成，文章不會上傳到伺服器

## 部署（Firebase Hosting）

推送到 `main` 後，GitHub Actions 會自動測試。如果已經設定 `FIREBASE_SERVICE_ACCOUNT` 這個 Secret，就會一起部署到 Firebase。
部署到哪個專案是從金鑰檔裡讀出來的，所以不用另外改設定。

## 字型授權

[辰宇落雁體 2.0](https://github.com/Chenyu-otf/chenyuluoyan_thin)（劉韋辰、王立宇）採用 SIL Open Font License 1.1，授權全文在 `public/fonts/OFL.txt`。
網站用的 `ChenYuluoyan.woff2` 只是把原本的 TTF 轉成網頁格式，字形沒有修改。
