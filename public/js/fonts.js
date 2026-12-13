// 字型管理：內建字型 + 使用者上傳的字型（記在這台裝置的瀏覽器裡）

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
    id: 'iansui', name: '芫荽', family: 'Iansui', css: 'fonts/iansui/font.css', chars: 'fonts/iansui/chars.txt',
    style: '清秀圓潤的手寫楷體，筆畫柔和，適合小朋友與日常抄寫。',
    support: { 繁體中文: '約 9,400 字', 簡體中文: '大部分沒有', 日文假名: '有', 注音: '有', 英文數字: '有' },
    credit: 'ButTaiwan',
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
  if (font.chars instanceof Set) set = font.chars;
  else if (typeof font.chars === 'string' && font.chars.endsWith('.txt')) {
    try { set = new Set([...(await (await fetch(font.chars)).text())]); } catch (e) { set = null; }
  } else if (typeof font.chars === 'string') set = new Set([...font.chars]);
  charCache.set(font.id, set);
  return set;
}

// ---------- 分析上傳的字型檔：讀出它有哪些字 ----------
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}

// 取出某個表（支援 TTF / OTF / WOFF；WOFF2 需要 brotli，瀏覽器沒有內建，無法分析）
async function getTable(buf, tag) {
  const dv = new DataView(buf);
  const sig = dv.getUint32(0);
  if (sig === 0x774F4646) { // 'wOFF'
    const num = dv.getUint16(12);
    for (let i = 0; i < num; i++) {
      const o = 44 + i * 20;
      const t = String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
      if (t !== tag) continue;
      const off = dv.getUint32(o + 4), comp = dv.getUint32(o + 8), orig = dv.getUint32(o + 12);
      const raw = new Uint8Array(buf, off, comp);
      const data = comp < orig ? await inflate(raw) : raw.slice();
      return new DataView(data.buffer, data.byteOffset, data.byteLength);
    }
    return null;
  }
  if (sig === 0x774F4632) return null; // wOF2
  let base = 0;
  if (sig === 0x74746366) base = dv.getUint32(12); // TTC：取第一個字型
  const num = dv.getUint16(base + 4);
  for (let i = 0; i < num; i++) {
    const o = base + 12 + i * 16;
    const t = String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    if (t === tag) return new DataView(buf, dv.getUint32(o + 8), dv.getUint32(o + 12));
  }
  return null;
}

function parseCmap(t) {
  const codes = new Set();
  const n = t.getUint16(2);
  let best = null;
  for (let i = 0; i < n; i++) {
    const pid = t.getUint16(4 + i * 8), eid = t.getUint16(6 + i * 8), off = t.getUint32(8 + i * 8);
    const fmt = t.getUint16(off);
    if (fmt === 12 && (pid === 3 && eid === 10 || pid === 0)) { best = { off, fmt }; break; }
    if (fmt === 4 && (pid === 3 && eid === 1 || pid === 0) && !best) best = { off, fmt };
  }
  if (!best) return codes;
  const o = best.off;
  if (best.fmt === 12) {
    const groups = t.getUint32(o + 12);
    for (let g = 0; g < groups; g++) {
      const s = t.getUint32(o + 16 + g * 12), e = t.getUint32(o + 20 + g * 12), gid = t.getUint32(o + 24 + g * 12);
      for (let c = s; c <= e; c++) if (gid + (c - s)) codes.add(c);
    }
  } else {
    const segX2 = t.getUint16(o + 6), segs = segX2 / 2;
    const ends = o + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let i = 0; i < segs; i++) {
      const end = t.getUint16(ends + i * 2), start = t.getUint16(starts + i * 2);
      const delta = t.getInt16(deltas + i * 2), ro = t.getUint16(ranges + i * 2);
      for (let c = start; c <= end && c !== 0xFFFF; c++) {
        let gid;
        if (ro === 0) gid = (c + delta) & 0xFFFF;
        else {
          const p = ranges + i * 2 + ro + (c - start) * 2;
          gid = t.getUint16(p); if (gid) gid = (gid + delta) & 0xFFFF;
        }
        if (gid) codes.add(c);
      }
    }
  }
  return codes;
}

function readName(t) {
  if (!t) return '';
  const count = t.getUint16(2), strOff = t.getUint16(4);
  let zh = '', en = '';
  for (let i = 0; i < count; i++) {
    const o = 6 + i * 12;
    const pid = t.getUint16(o), lang = t.getUint16(o + 4), nid = t.getUint16(o + 6), len = t.getUint16(o + 8), off = t.getUint16(o + 10);
    if (nid !== 4 && nid !== 1) continue;
    if (pid !== 3) continue;
    let s = '';
    for (let k = 0; k < len; k += 2) s += String.fromCharCode(t.getUint16(strOff + off + k));
    if ([0x404, 0x804, 0xC04, 0x1004, 0x411].includes(lang)) { if (!zh || nid === 4) zh = s; }
    else if (!en || nid === 4) en = s;
  }
  return zh || en;
}

export async function analyzeFont(buf) {
  const cmap = await getTable(buf, 'cmap');
  const name = readName(await getTable(buf, 'name'));
  return { codes: cmap ? parseCmap(cmap) : null, name };
}

export function describeCodes(set) {
  if (!set) return null;
  const cs = [...set];
  const cjk = cs.filter(c => (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3400 && c <= 0x4DBF) || (c >= 0x20000 && c <= 0x3134F)).length;
  const kana = cs.filter(c => c >= 0x3041 && c <= 0x30FF).length;
  const zhuyin = cs.filter(c => c >= 0x3105 && c <= 0x312F).length;
  const has = (s) => [...s].filter(ch => set.has(ch.codePointAt(0))).length / [...s].length;
  const trad = has('這說們時會過還發開實體學點讀國語問題應該覺歡從觀');
  const simp = has('这说们时会过还发开实体学点读国语问题应该觉欢从观');
  const latin = has('AZaz09') === 1;
  const lvl = (r) => r >= 0.95 ? '有' : r >= 0.4 ? '部分' : '大部分沒有';
  return {
    繁體中文: cjk ? `${lvl(trad)}（漢字約 ${cjk.toLocaleString()} 字）` : '沒有',
    簡體中文: cjk ? lvl(simp) : '沒有',
    日文假名: kana >= 160 ? '有' : kana ? '部分' : '沒有',
    注音: zhuyin >= 37 ? '有' : zhuyin ? '部分' : '沒有',
    英文數字: latin ? '有' : '沒有',
  };
}

// ---------- 上傳的字型存在 IndexedDB（同一台裝置、同一個瀏覽器才看得到） ----------
function db() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('chenyu-copybook-fonts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fonts', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, fail) => {
    const t = d.transaction('fonts', mode);
    const req = fn(t.objectStore('fonts'));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = () => fail(t.error);
  });
}
export const userFontsDB = {
  all: () => tx('readonly', s => s.getAll()),
  put: (rec) => tx('readwrite', s => s.put(rec)),
  remove: (id) => tx('readwrite', s => s.delete(id)),
};

// 把上傳的字型註冊到網頁上
const registered = new Set();
export async function registerUserFont(rec) {
  if (registered.has(rec.id)) return;
  const face = new FontFace(rec.family, rec.data);
  await face.load();
  document.fonts.add(face);
  registered.add(rec.id);
}
