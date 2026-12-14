// 字型管理：內建的開源字型（皆為 SIL OFL 1.1 授權）

export const BUILTIN = [
  {
    id: 'chenyu', name: '辰宇落雁體', family: 'ChenYu', css: null, chars: 'fonts/chars.txt',
    style: '纖細的硬筆手寫字，文青風格，適合鋼筆、原子筆練字。',
    support: { 繁體中文: '約 9,300 字（教育部常用字全收）', 簡體中文: '大部分沒有', 日文假名: '沒有', 注音: '有', 英文數字: '有' },
    credit: '劉韋辰、王立宇',
  },
  {
    id: 'wenkai', name: '霞鶩文楷 TC', family: 'LXGW WenKai TC', css: 'fonts/wenkai/font.css', chars: 'fonts/wenkai/chars.txt',
    style: '楷書風格、筆畫清楚端正，最適合當練字範本，台灣字形。',
    support: { 繁體中文: '約 12,200 字', 簡體中文: '有', 日文假名: '有', 注音: '有', 英文數字: '有' },
    credit: 'LXGW（落霞孤鶩）',
  },
  {
    id: 'kai', name: '楷體（cwTeX Q 楷）', family: 'Honami Kai', css: 'fonts/kai/font.css', chars: 'fonts/kai/chars.txt',
    style: '傳統正楷，筆畫端正、結構標準，跟課本與書法帖的楷書最接近，適合正式練字。',
    support: { 繁體中文: '約 13,300 字', 簡體中文: '大部分沒有', 日文假名: '有', 注音: '有', 英文數字: '有' },
    credit: '吳聰敏、吳聰慧、李果正、廖辰攀（cwTeX Q）', license: 'GPL 2.0（含字型嵌入例外，可放入 PDF）',
  },
  {
    id: 'klee', name: 'Klee One（日文）', family: 'Klee One', css: 'fonts/klee/font.css', chars: 'fonts/klee/chars.txt',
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

