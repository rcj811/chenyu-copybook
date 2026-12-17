// 字型管理：內建的開源字型（皆為 SIL OFL 1.1 授權）

export const BUILTIN = [
  {
    id: 'chenyu', center: 0.357, name: '辰宇落雁體', family: 'ChenYu', css: null, chars: 'fonts/chars.txt',
    style: '纖細的硬筆手寫字，文青風格，適合鋼筆、原子筆練字。',
    support: { 繁體中文: '約 9,300 字（教育部常用字全收）', 簡體中文: '大部分沒有', 日文假名: '沒有', 注音: '有', 英文數字: '有' },
    credit: '劉韋辰、王立宇',
  },
  {
    id: 'wenkai', center: 0.354, name: '霞鶩文楷 TC', family: 'LXGW WenKai TC', css: 'fonts/wenkai/font.css', chars: 'fonts/wenkai/chars.txt',
    style: '楷書風格、筆畫清楚端正，最適合當練字範本，台灣字形。',
    support: { 繁體中文: '約 12,200 字', 簡體中文: '有', 日文假名: '有', 注音: '有', 英文數字: '有' },
    credit: 'LXGW（落霞孤鶩）',
  },
  {
    id: 'kai', center: 0.282, name: '楷體（教育部標準楷書）', family: 'MOE Kai', css: 'fonts/edukai/font.css', chars: 'fonts/edukai/chars.txt',
    style: '教育部公布的標準楷書，字形、筆畫最標準，跟課本一樣，最適合練正楷。字型檔較大，第一次選要等幾秒。',
    support: { 繁體中文: '約 13,000 字', 簡體中文: '大部分沒有', 日文假名: '有', 注音: '有', 英文數字: '有' },
    credit: '中華民國教育部', license: 'CC 姓名標示－禁止改作 3.0 臺灣（原檔未修改）',
  },
  {
    id: 'li', center: 0.296, name: '隸書（教育部隸書）', family: 'MOE Li', css: 'fonts/eduli/font.css', chars: 'fonts/eduli/chars.txt',
    style: '漢代隸書風格，字形扁平、橫畫蠶頭燕尾，適合練隸書、寫春聯與書法入門。',
    support: { 繁體中文: '約 4,800 字（教育部常用字全收）', 簡體中文: '沒有', 日文假名: '沒有', 注音: '有', 英文數字: '有' },
    credit: '中華民國教育部', license: 'CC 姓名標示－禁止改作 3.0 臺灣（原檔未修改）',
  },
  {
    id: 'xing', center: 0.367, name: '行書風（Yuji Mai）', family: 'Yuji Mai', css: 'fonts/yujimai/font.css', chars: 'fonts/yujimai/chars.txt',
    style: '日本書法家片岡祐二的毛筆字，筆勢流動、帶連筆，接近行書。這是日文字型：約 6 成常用繁體字有收，部分字是日本寫法或缺字（缺的字會用其他字型代替）。',
    support: { 繁體中文: '部分（約 6 成常用繁體字）', 簡體中文: '部分', 日文假名: '完整', 注音: '沒有', 英文數字: '有' },
    credit: '片岡祐二書、Kinuta Font Factory',
  },
  {
    id: 'klee', center: 0.355, name: 'Klee One（日文）', family: 'Klee One', css: 'fonts/klee/font.css', chars: 'fonts/klee/chars.txt',
    style: '日本教科書體，像老師在黑板上寫的字，適合做日文字帖。',
    support: { 繁體中文: '部分（以日文漢字為主，常有缺字）', 簡體中文: '大部分沒有', 日文假名: '完整', 注音: '沒有', 英文數字: '有' },
    credit: 'Fontworks',
  },
];

const loadedCss = new Set();
const charCache = new Map(); // id -> Set

export function builtin(id) { return BUILTIN.find(f => f.id === id); }

// 讓瀏覽器真的把要用到的字下載好（大字型是切片的，只會下載文章裡用到的字）
export async function ensureFont(font, text) {
  if (font.css && !loadedCss.has(font.css)) {
    loadedCss.add(font.css);
    await new Promise((ok) => {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = font.css; l.onload = ok; l.onerror = ok;
      document.head.appendChild(l);
    });
  }
  const sample = (text || '永') + '永';
  // 一次載入太長的字串會很慢，分段載入
  const arr = [...new Set([...sample])].join('');
  for (let i = 0; i < arr.length; i += 400) {
    await document.fonts.load(`16px "${font.family}"`, arr.slice(i, i + 400));
  }
}

export async function fontChars(font) {
  if (charCache.has(font.id)) return charCache.get(font.id);
  let set = null;
  try { set = new Set([...(await (await fetch(font.chars)).text())]); } catch (e) { set = null; }
  charCache.set(font.id, set);
  return set;
}

