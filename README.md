# Honami 字帖產生器

貼上文字，或上傳 txt / docx / pdf 文章，就能產生可以列印的字帖（內建辰宇落雁體、霞鶩文楷 TC、cwTeX Q 楷體、Klee One 四套開源字型）。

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

網站只提供下面四套開源字型，不開放使用者上傳字型：

- [辰宇落雁體 2.0](https://github.com/Chenyu-otf/chenyuluoyan_thin)（劉韋辰、王立宇）：`public/fonts/ChenYuluoyan.woff2`，只轉成網頁格式，字形未修改
- [霞鶩文楷 TC](https://github.com/lxgw/LxgwWenkaiTC)（LXGW）：`public/fonts/wenkai/`
- [cwTeX Q 楷體](https://github.com/l10n-tw/cwtex-q-fonts)（吳聰敏、吳聰慧、李果正、廖辰攀）：`public/fonts/kai/`，GPL-2.0 或更新版本，含字型嵌入 PDF 的例外條款。網站使用的是依常用字切片並將內部字型名稱改為「Honami Kai」的修改版（原字型保留名稱條款），原始字型可在上方連結取得，授權全文見 `public/fonts/kai/license.txt`、`copying.txt`
- [Klee One](https://github.com/fontworks-fonts/Klee)（Fontworks）：`public/fonts/klee/`

霞鶩文楷 TC、Klee One 使用 Fontsource 的切片檔，資料夾內附授權全文 `OFL.txt`。

網站圖示是自己繪製的（田字格＋霞鶩文楷「字」）。
