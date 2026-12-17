# Honami 字帖產生器

貼上文字，或上傳 txt / docx / pdf 文章，就能產生可以列印的字帖（內建辰宇落雁體、霞鶩文楷 TC、教育部標準楷書、教育部隸書、行書風 Yuji Mai、Klee One）。

- 格子：田字格、米字格、方格、橫線（直書時是直線）
- 方向：橫書、直書（直書會自動換成直式標點）
- 練習方式：淺色描紅、黑色範字、只印格子；每行字後面可以空 1～2 行讓你照著寫
- 下載 A4 PDF 列印（一頁一張，不會有網址日期）
- 存檔：Google 登入存雲端，未登入存本機；存檔會記住文章、字型與所有設定
- 所有處理都在瀏覽器裡完成，文章不會上傳到伺服器

## 部署（Firebase Hosting）

推送到 `main` 後，GitHub Actions 會自動測試。如果已經設定 `FIREBASE_SERVICE_ACCOUNT` 這個 Secret，就會一起部署到 Firebase。
部署到哪個專案是從金鑰檔裡讀出來的，所以不用另外改設定。

## 字型授權

網站只提供下面幾套字型，不開放使用者上傳字型：

- [辰宇落雁體 2.0](https://github.com/Chenyu-otf/chenyuluoyan_thin)（劉韋辰、王立宇，SIL OFL 1.1）：`public/fonts/ChenYuluoyan.woff2`，只轉成網頁格式，字形未修改
- [霞鶩文楷 TC](https://github.com/lxgw/LxgwWenkaiTC)（LXGW，SIL OFL 1.1）：`public/fonts/wenkai/`
- 教育部標準楷書 v5.1、教育部隸書 v3.0（中華民國教育部，[創用CC 姓名標示-禁止改作 3.0 臺灣](https://creativecommons.org/licenses/by-nd/3.0/tw/)）：`public/fonts/edukai/`、`public/fonts/eduli/`，**原始 TTF 檔原封不動提供，未做任何修改**
- [Yuji Mai](https://github.com/Kinutafontfactory/Yuji)（片岡祐二書、Kinuta Font Factory，SIL OFL 1.1）：`public/fonts/yujimai/`
- [Klee One](https://github.com/fontworks-fonts/Klee)（Fontworks，SIL OFL 1.1）：`public/fonts/klee/`

霞鶩文楷 TC、Yuji Mai、Klee One 使用 Fontsource 的切片檔，資料夾內附授權全文 `OFL.txt`。

不使用王漢宗、cwTeX 系列字型（justfont 等指出有侵權疑慮）。

網站圖示是自己繪製的（田字格＋霞鶩文楷「字」）。
