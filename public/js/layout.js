// 字帖排版核心：把文字切成「行」（橫書）或「欄」（直書），再分頁。
// 這個檔案不碰畫面，瀏覽器和 Node 測試都能用。

export const A4 = { w: 210, h: 297 }; // 單位：mm

// 直書時要換成直式標點（字型裡有這些字形）
const VERTICAL_MAP = {
  '，': '︐', '、': '︑', '。': '︒',
  '「': '﹁', '」': '﹂', '『': '﹃', '』': '﹄',
  '（': '︵', '）': '︶', '《': '︽', '》': '︾', '〈': '︿', '〉': '﹀',
  '【': '︻', '】': '︼', '〔': '︹', '〕': '︺',
  '—': '︱', '─': '︱', '…': '︙',
};
// 字型沒有直式字形的標點，直書時改成旋轉 90 度
const ROTATE_IN_VERTICAL = new Set(['：', '；', '～', '-', '_', '(', ')', '[', ']']);

// 半形標點轉全形（中文字帖慣例）
const HALF_TO_FULL = { ',': '，', ';': '；', '?': '？', '!': '！', '(': '（', ')': '）' };

const PUNCT = new Set([...'，、。．・：；！？「」『』（）《》〈〉【】〔〕—─…～·‧,.;:!?"\'()[]{}<>-_~“”‘’']);

export function isPunct(ch) { return PUNCT.has(ch); }

// 把原始文字整理成段落陣列。
// mergeLines：PDF 抽出來的文字常常每行都斷，勾選後「單一換行」會被接起來，只有空行才算分段。
export function toParagraphs(text, { mergeLines = false, removePunct = false, fullWidth = true } = {}) {
  let t = String(text || '').replace(/\r\n?/g, '\n').replace(/　/g, ' ').replace(/\t/g, ' ');
  let paras;
  if (mergeLines) {
    paras = t.split(/\n\s*\n+/).map(p => p.replace(/\s*\n\s*/g, ''));
  } else {
    paras = t.split('\n');
  }
  return paras
    .map(p => {
      let s = p.trim();
      // 中文字之間的空白去掉；英文單字間保留一個空白
      if (fullWidth) s = [...s].map(c => HALF_TO_FULL[c] || c).join('');
      s = s.replace(/\s+/g, ' ').replace(/([^\x00-\x7f]) (?=[^\x00-\x7f])/g, '$1');
      if (removePunct) s = [...s].filter(c => !isPunct(c)).join('').replace(/\s+/g, ' ').trim();
      return s;
    })
    .filter(s => s.length > 0);
}

// 計算格子的排列
export function gridGeometry(opt) {
  const cell = opt.cell;            // 每格邊長 mm
  const margin = opt.margin ?? 12;  // 紙張邊界 mm
  const headerH = opt.header ? 14 : 0;
  const footerH = opt.pageNumber ? 6 : 0;
  const areaW = A4.w - margin * 2;
  const areaH = A4.h - margin * 2 - headerH - footerH;
  const cols = Math.max(1, Math.floor(areaW / cell));
  const rows = Math.max(1, Math.floor(areaH / cell));
  const gridW = cols * cell, gridH = rows * cell;
  const x0 = (A4.w - gridW) / 2;
  const y0 = margin + headerH + (areaH - gridH) / 2;
  const vertical = opt.direction === 'vertical';
  return {
    cell, margin, headerH, cols, rows, gridW, gridH, x0, y0, vertical,
    perLine: vertical ? rows : cols,   // 一行（一欄）幾個字
    linesPerPage: vertical ? cols : rows,
  };
}

// 把段落切成一行一行（每行最多 perLine 字）
export function toLines(paras, perLine, indent = 0) {
  const lines = [];
  for (const p of paras) {
    const chars = [...p];
    let cur = new Array(Math.min(indent, perLine - 1)).fill(' ');
    for (const ch of chars) {
      if (cur.length >= perLine) {
        // 避頭點：行首不放這些標點，擠到上一行最後一格（和稿紙習慣一樣）
        if (isPunct(ch) && '，、。．：；！？」』）》〉】〕'.includes(ch) && cur.length > 0) {
          cur[cur.length - 1] = cur[cur.length - 1] + ch; // 合併在同一格
          continue;
        }
        lines.push(cur);
        cur = [];
      }
      cur.push(ch);
    }
    if (cur.length && cur.some(c => c !== ' ')) lines.push(cur);
  }
  return lines;
}

// 完整排版：回傳頁陣列，每頁是「格線行」陣列，每行 { kind: 'text'|'blank', chars }
export function layout(text, opt) {
  const g = gridGeometry(opt);
  const paras = toParagraphs(text, opt);
  const lines = toLines(paras, g.perLine, opt.indent ? 2 : 0);
  const blanks = Math.max(0, opt.blankLines | 0);   // 每行字後面接幾行空白
  const group = 1 + blanks;
  const groupsPerPage = Math.max(1, Math.floor(g.linesPerPage / group));
  const pages = [];
  for (let i = 0; i < lines.length; i += groupsPerPage) {
    const rows = [];
    for (const ln of lines.slice(i, i + groupsPerPage)) {
      rows.push({ kind: 'text', chars: ln });
      for (let b = 0; b < blanks; b++) rows.push({ kind: 'blank', chars: [], copyOf: ln });
    }
    while (rows.length < g.linesPerPage) rows.push({ kind: 'blank', chars: [] });
    pages.push(rows);
  }
  if (!pages.length) pages.push(Array.from({ length: g.linesPerPage }, () => ({ kind: 'blank', chars: [] })));
  return { geometry: g, pages, lineCount: lines.length, charCount: paras.join('').length };
}

// 某一格在紙上的位置（左上角）
export function cellPos(g, lineIdx, charIdx) {
  if (g.vertical) {
    // 直書：欄由右往左，字由上往下
    return { x: g.x0 + (g.cols - 1 - lineIdx) * g.cell, y: g.y0 + charIdx * g.cell };
  }
  return { x: g.x0 + charIdx * g.cell, y: g.y0 + lineIdx * g.cell };
}

// 直書標點轉換，回傳 { ch, rotate }
export function verticalGlyph(ch) {
  if (VERTICAL_MAP[ch]) return { ch: VERTICAL_MAP[ch], rotate: false };
  if (ROTATE_IN_VERTICAL.has(ch)) return { ch, rotate: true };
  return { ch, rotate: false };
}
