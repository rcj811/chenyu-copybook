import { A4, layout, cellPos, verticalGlyph, isPunct } from './layout.js';
import { downloadPdf, isIOS } from './pdf.js';
import { initSaves } from './saves.js';
import { BUILTIN, builtin, ensureFont, fontChars, analyzeFont, describeCodes, userFontsDB, registerUserFont } from './fonts.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'chenyu-copybook-v1';

const DEFAULTS = {
  text: '',
  font: 'chenyu', fontName: '辰宇落雁體',
  title: '', direction: 'horizontal', grid: 'tian', cell: 16, color: '#d9534f',
  ink: 'trace', shade: 30, blankLines: '0', traceBlank: false,
  mergeLines: false, indent: true, removePunct: false, header: true, pageNumber: true,
};

let state = { ...DEFAULTS };
// 每次打開網頁都是全新的（不還原上次內容）；要保留請用「儲存檔案」

let curChars = null; // 目前字型收錄的字（用來提醒缺字）

// ---------- 介面 ----------
const checks = ['mergeLines', 'indent', 'removePunct', 'header', 'pageNumber', 'traceBlank'];
function syncUI() {
  $('text').value = state.text;
  $('title').value = state.title;
  $('cell').value = state.cell;
  $('shade').value = state.shade;
  $('cellVal').textContent = state.cell + ' mm';
  $('shadeVal').textContent = state.shade + '%';
  for (const c of checks) $(c).checked = !!state[c];
  document.querySelectorAll('.seg').forEach(seg => {
    const name = seg.dataset.name;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(state[name]) === b.dataset.v));
  });
  // 直書時「橫線」改叫「直線」
  const linesBtn = document.querySelector('.seg[data-name=grid] button[data-v=lines]');
  linesBtn.textContent = state.direction === 'vertical' ? '直線' : '橫線';
}

function save() { /* 不再自動記住，改用存檔功能 */ }

let timer = 0;
function update(immediate) {
  save();
  clearTimeout(timer);
  if (immediate) render(); else timer = setTimeout(render, 250);
}

$('text').addEventListener('input', e => { state.text = e.target.value; update(); });
$('title').addEventListener('input', e => { state.title = e.target.value; update(); });
$('cell').addEventListener('input', e => { state.cell = +e.target.value; $('cellVal').textContent = state.cell + ' mm'; update(); });
$('shade').addEventListener('input', e => { state.shade = +e.target.value; $('shadeVal').textContent = state.shade + '%'; update(); });
for (const c of checks) $(c).addEventListener('change', e => { state[c] = e.target.checked; update(true); });
document.querySelectorAll('.seg').forEach(seg => {
  seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state[seg.dataset.name] = b.dataset.v;
    syncUI(); update(true);
  });
});
$('clear').addEventListener('click', () => { state.text = ''; $('text').value = ''; $('fileMsg').textContent = ''; update(true); $('text').focus(); });
let pdfUrl = null;
$('pdf').addEventListener('click', async () => {
  const btn = $('pdf'), label = btn.textContent, link = $('pdfLink');
  btn.disabled = true; link.hidden = true;
  try {
    const svgs = [...document.querySelectorAll('#pages svg')];
    const name = (state.title.trim() || '辰宇落雁字帖').replace(/[\\/:*?"<>|]/g, '') + '.pdf';
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    btn.textContent = '字型準備中…';
    await ensureFont(currentFont(), state.text + state.title);
    pdfUrl = await downloadPdf(svgs, name, currentFont().family, (i, n) => { btn.textContent = `產生中… ${i} / ${n} 頁`; });
    link.href = pdfUrl; link.download = name;
    if (isIOS) {
      // Safari 要使用者自己點，才會打開 PDF
      link.textContent = '✅ PDF 好了，點這裡開啟（再按分享 → 列印）';
      link.hidden = false;
      link.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else {
      link.textContent = '沒有自動下載？點這裡';
      link.hidden = false;
      link.click();
    }
  } catch (e) {
    alert('PDF 產生失敗：' + (e && e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
});

// ---------- 讀檔 ----------
$('file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const msg = $('fileMsg');
  msg.textContent = `讀取「${f.name}」中…`;
  try {
    const buf = await f.arrayBuffer();
    const name = f.name.toLowerCase();
    let text;
    if (name.endsWith('.docx')) {
      const r = await window.mammoth.extractRawText({ arrayBuffer: buf });
      text = r.value;
    } else if (name.endsWith('.pdf')) {
      text = await readPdf(buf);
      state.mergeLines = true; // PDF 幾乎都需要合併斷行
    } else if (name.endsWith('.doc')) {
      throw new Error('舊版 .doc 讀不到，請在 Word 另存成 .docx 再上傳');
    } else {
      text = decodeText(buf);
    }
    text = text.replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw new Error('檔案裡找不到文字（如果是掃描成圖片的 PDF，就沒辦法讀出文字）');
    state.text = text;
    msg.textContent = `已讀入「${f.name}」，共 ${[...text.replace(/\s/g, '')].length} 字。`;
    syncUI(); update(true);
  } catch (err) {
    msg.textContent = '讀取失敗：' + (err && err.message || err);
  }
});

function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
  catch (e) { return new TextDecoder('big5').decode(buf); } // 舊的記事本檔常是 Big5
}

async function readPdf(buf) {
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  const doc = await lib.getDocument({ data: buf }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let s = '';
    for (const it of tc.items) { s += it.str; if (it.hasEOL) s += '\n'; }
    out.push(s);
  }
  // PDF 常把每個字拆開，中文字之間的空白去掉
  return out.join('\n\n').replace(/([^\x00-\x7f]) +(?=[^\x00-\x7f])/g, '$1');
}

// ---------- 畫字帖 ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f2 = (n) => Math.round(n * 100) / 100;

function gridSVG(g, color) {
  const parts = [];
  const { x0, y0, cols, rows, cell, gridW, gridH } = g;
  const thin = 0.25, guide = 0.15;
  if (state.grid === 'lines') {
    if (g.vertical) {
      for (let c = 0; c <= cols; c++) parts.push(`<line x1="${f2(x0 + c * cell)}" y1="${f2(y0)}" x2="${f2(x0 + c * cell)}" y2="${f2(y0 + gridH)}" stroke="${color}" stroke-width="${thin}"/>`);
    } else {
      for (let r = 0; r <= rows; r++) parts.push(`<line x1="${f2(x0)}" y1="${f2(y0 + r * cell)}" x2="${f2(x0 + gridW)}" y2="${f2(y0 + r * cell)}" stroke="${color}" stroke-width="${thin}"/>`);
    }
    return parts.join('');
  }
  // 輔助虛線（田、米）
  if (state.grid === 'tian' || state.grid === 'mi') {
    const d = `stroke="${color}" stroke-width="${guide}" stroke-dasharray="0.9 0.7" opacity="0.75"`;
    for (let c = 0; c < cols; c++) { const x = x0 + c * cell + cell / 2; parts.push(`<line x1="${f2(x)}" y1="${f2(y0)}" x2="${f2(x)}" y2="${f2(y0 + gridH)}" ${d}/>`); }
    for (let r = 0; r < rows; r++) { const y = y0 + r * cell + cell / 2; parts.push(`<line x1="${f2(x0)}" y1="${f2(y)}" x2="${f2(x0 + gridW)}" y2="${f2(y)}" ${d}/>`); }
    if (state.grid === 'mi') {
      let path = '';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = x0 + c * cell, y = y0 + r * cell;
        path += `M${f2(x)} ${f2(y)}L${f2(x + cell)} ${f2(y + cell)}M${f2(x + cell)} ${f2(y)}L${f2(x)} ${f2(y + cell)}`;
      }
      parts.push(`<path d="${path}" fill="none" ${d}/>`);
    }
  }
  // 格子框線
  for (let c = 1; c < cols; c++) parts.push(`<line x1="${f2(x0 + c * cell)}" y1="${f2(y0)}" x2="${f2(x0 + c * cell)}" y2="${f2(y0 + gridH)}" stroke="${color}" stroke-width="${thin}"/>`);
  for (let r = 1; r < rows; r++) parts.push(`<line x1="${f2(x0)}" y1="${f2(y0 + r * cell)}" x2="${f2(x0 + gridW)}" y2="${f2(y0 + r * cell)}" stroke="${color}" stroke-width="${thin}"/>`);
  parts.push(`<rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(gridW)}" height="${f2(gridH)}" fill="none" stroke="${color}" stroke-width="0.6"/>`);
  return parts.join('');
}

// 一個字放進格子
function charSVG(g, ch, x, y, fill, opacity, scale = 1, corner = false) {
  if (ch === ' ') return '';
  let rotate = false;
  if (g.vertical) ({ ch, rotate } = verticalGlyph(ch));
  const cell = g.cell;
  const fs = cell * 0.78 * scale;
  let cx = x + cell / 2, cy = y + cell / 2;
  if (state.grid === 'lines' && !g.vertical) cy = y + cell * 0.56; // 橫線：字坐在線上
  if (corner) { // 擠在同一格的標點：放在格子角落
    if (g.vertical) { cx = x + cell * 0.78; cy = y + cell * 0.8; }
    else { cx = x + cell * 0.82; cy = y + cell * 0.72; }
  }
  // 這套字型的字身中心約在基線上方 0.37em
  const by = cy + fs * 0.37;
  const op = opacity < 1 ? ` fill-opacity="${opacity}"` : '';
  const tr = rotate ? ` transform="rotate(90 ${f2(cx)} ${f2(cy)})"` : '';
  return `<text x="${f2(cx)}" y="${f2(by)}" font-size="${f2(fs)}" text-anchor="middle" fill="${fill}"${op}${tr}>${esc(ch)}</text>`;
}

function cellSVG(g, str, x, y, fill, opacity) {
  const cs = [...str];
  if (cs.length === 1) return charSVG(g, cs[0], x, y, fill, opacity);
  // 行尾擠進來的標點
  return charSVG(g, cs[0], x, y, fill, opacity) + cs.slice(1).map(c => charSVG(g, c, x, y, fill, opacity, 0.7, true)).join('');
}

function headerSVG(g, pageNo, total) {
  const m = g.margin;
  let s = '';
  if (state.header) {
    const y = m + 8;
    if (state.title.trim()) s += `<text x="${f2(g.x0)}" y="${y}" font-size="7" fill="#222">${esc(state.title.trim())}</text>`;
    const right = g.x0 + g.gridW;
    const lab = 'font-size="3.6" fill="#555" style="font-family:sans-serif"';
    s += `<text x="${f2(right - 70)}" y="${y}" ${lab}>姓名</text><line x1="${f2(right - 61)}" y1="${y + 0.8}" x2="${f2(right - 37)}" y2="${y + 0.8}" stroke="#999" stroke-width="0.25"/>`;
    s += `<text x="${f2(right - 32)}" y="${y}" ${lab}>日期</text><line x1="${f2(right - 23)}" y1="${y + 0.8}" x2="${f2(right)}" y2="${y + 0.8}" stroke="#999" stroke-width="0.25"/>`;
  }
  if (state.pageNumber) {
    s += `<text x="${A4.w / 2}" y="${f2(A4.h - m + 3)}" font-size="3.2" text-anchor="middle" fill="#888" style="font-family:sans-serif">${pageNo} / ${total}</text>`;
  }
  return s;
}

function render() {
  const opt = {
    cell: state.cell, direction: state.direction, header: state.header, pageNumber: state.pageNumber,
    mergeLines: state.mergeLines, removePunct: state.removePunct, indent: state.indent,
    blankLines: +state.blankLines,
  };
  const { geometry: g, pages, charCount } = layout(state.text, opt);
  const grid = gridSVG(g, state.color);
  const traceOp = state.shade / 100;
  const html = pages.map((rows, pi) => {
    let body = '';
    if (state.ink !== 'none') {
      rows.forEach((row, li) => {
        let chars = row.chars, fill = '#111', op = 1;
        if (row.kind === 'text') {
          if (state.ink === 'trace') { fill = '#000'; op = traceOp; }
        } else if (row.copyOf && state.traceBlank) {
          const k = row.copyOf.findIndex(c => c !== ' ');
          chars = row.copyOf.map((c, i) => (i === k ? c : ' '));
          fill = '#000'; op = traceOp;
        } else return;
        chars.forEach((ch, ci) => {
          const p = cellPos(g, li, ci);
          body += cellSVG(g, ch, p.x, p.y, fill, op);
        });
      });
    }
    return `<div class="page"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4.w} ${A4.h}">${grid}${body}${headerSVG(g, pi + 1, pages.length)}</svg></div>`;
  }).join('');
  $('pages').innerHTML = html;

  const perPage = g.perLine + ' 字 × ' + g.linesPerPage + (g.vertical ? ' 欄' : ' 行');
  $('summary').textContent = `共 ${charCount} 字，${pages.length} 頁（每頁 ${perPage}）`;
  $('pages').style.setProperty('--cbfont', `"${currentFont().family}"`);
  if (curChars) {
    const miss = [...new Set([...state.text].filter(c => c.charCodeAt(0) > 0x7f && !/\s/.test(c) && !curChars.has(c) && !isPunct(c)))];
    $('missing').textContent = miss.length
      ? `⚠ 有 ${miss.length} 個字「${currentFont().name}」沒有收錄，會用其他字型代替：${miss.slice(0, 30).join('')}${miss.length > 30 ? '…' : ''}`
      : '';
  }
}

// 字型載入
// ---------- 字型 ----------
const fontStatus = $('fontStatus');
let userFonts = [];
function currentFont() {
  return builtin(state.font) || userFonts.find(f => f.id === state.font) || builtin('chenyu');
}
function setStatus(t, cls) { fontStatus.textContent = t; fontStatus.className = 'status ' + (cls || ''); }

function fillFontSelect() {
  const sel = $('font');
  sel.innerHTML = '';
  const g1 = document.createElement('optgroup'); g1.label = '內建字型';
  for (const f of BUILTIN) g1.appendChild(new Option(f.name, f.id));
  sel.appendChild(g1);
  if (userFonts.length) {
    const g2 = document.createElement('optgroup'); g2.label = '我上傳的字型（這台裝置）';
    for (const f of userFonts) g2.appendChild(new Option(f.name, f.id));
    sel.appendChild(g2);
  }
  sel.value = currentFont().id;
}

function showFontInfo() {
  const f = currentFont();
  const sup = f.support || (f.codes ? describeCodes(new Set(f.codes)) : null);
  const rows = sup
    ? Object.entries(sup).map(([k, v]) => `<tr><th>${k}</th><td class="${/沒有|缺/.test(v) ? 'no' : /部分/.test(v) ? 'part' : 'yes'}">${v}</td></tr>`).join('')
    : '<tr><td>WOFF2 格式無法分析有哪些字，請直接預覽看看。</td></tr>';
  $('fontInfo').innerHTML = `
    <div class="font-sample" style="font-family:'${f.family}', serif">永字八法 春眠不覺曉 あいう ABC 123</div>
    ${f.style ? `<p>${f.style}</p>` : `<p>你上傳的字型（${(f.size / 1048576).toFixed(1)} MB），只存在這台裝置的瀏覽器。</p>`}
    <table>${rows}</table>
    ${f.credit ? `<p class="small">作者：${f.credit}｜SIL OFL 1.1 開源授權</p>` : ''}`;
  $('fontDel').hidden = !!builtin(f.id);
}

let fontSeq = 0;
async function useFont(id, quiet) {
  state.font = id;
  const f = currentFont();
  state.font = f.id; state.fontName = f.name;
  $('font').value = f.id;
  showFontInfo();
  const seq = ++fontSeq;
  setStatus(`「${f.name}」載入中…`);
  try {
    if (!builtin(f.id)) await registerUserFont(f);
    await ensureFont(f, state.text);
    curChars = f.codes ? new Set([...f.codes].map(c => String.fromCodePoint(c))) : await fontChars(f);
    if (seq === fontSeq) setStatus(`字型：${f.name}`, 'ok');
  } catch (e) {
    if (seq === fontSeq) setStatus(`「${f.name}」載入失敗`, 'err');
  }
  if (!quiet) update(true); else render();
}

$('font').addEventListener('change', e => useFont(e.target.value));

$('fontFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const msg = $('fontMsg');
  if (!/\.(ttf|otf|woff2?|ttc)$/i.test(file.name)) { msg.textContent = '請選擇 .ttf、.otf、.woff 或 .woff2 字型檔'; return; }
  msg.textContent = `讀取「${file.name}」中…`;
  try {
    const data = await file.arrayBuffer();
    const info = await analyzeFont(data);
    const id = 'u' + Date.now().toString(36);
    const rec = {
      id, family: 'UserFont-' + id,
      name: (info.name || file.name.replace(/\.[^.]+$/, '')).slice(0, 40),
      data, size: data.byteLength, codes: info.codes ? [...info.codes] : null,
    };
    await registerUserFont(rec); // 先確認瀏覽器能用這個字型
    try { await userFontsDB.put(rec); msg.textContent = `已加入「${rec.name}」，下次打開網頁還在（限這台裝置）。`; }
    catch (err) { msg.textContent = `已加入「${rec.name}」，但這台裝置無法記住（可能是無痕模式），關掉網頁就會消失。`; }
    userFonts.push(rec);
    fillFontSelect();
    useFont(id);
  } catch (err) {
    msg.textContent = '這個字型檔無法使用：' + (err && err.message || err);
  }
});

$('fontDel').addEventListener('click', async () => {
  const f = currentFont();
  if (builtin(f.id)) return;
  if (!confirm(`要從這台裝置刪除字型「${f.name}」嗎？`)) return;
  try { await userFontsDB.remove(f.id); } catch (e) {}
  userFonts = userFonts.filter(x => x.id !== f.id);
  fillFontSelect();
  $('fontMsg').textContent = `已刪除「${f.name}」。`;
  useFont('chenyu');
});

async function initFonts() {
  try { userFonts = (await userFontsDB.all()) || []; } catch (e) { userFonts = []; }
  fillFontSelect();
  await useFont(state.font, true);
}

syncUI();
render();
initFonts();

initSaves({
  getSnapshot() {
    const { text, ...settings } = state;
    return { text, settings: JSON.parse(JSON.stringify(settings)) };
  },
  applySnapshot({ text, settings }) {
    const clean = {};
    for (const k of Object.keys(DEFAULTS)) if (k !== 'text' && k in settings) clean[k] = settings[k];
    state = { ...DEFAULTS, ...clean, text };
    $('fileMsg').textContent = '';
    syncUI(); update(true);
    // 存檔用的字型這台裝置沒有 → 改用辰宇落雁體並提醒
    // 同名的上傳字型（例如重新上傳過）也算
    if (!builtin(state.font) && !userFonts.find(f => f.id === state.font)) {
      const same = userFonts.find(f => f.name === clean.fontName);
      if (same) state.font = same.id;
    }
    if (!builtin(state.font) && !userFonts.find(f => f.id === state.font)) {
      const lost = clean.fontName || '上傳的字型';
      useFont('chenyu');
      return `這份存檔用的字型「${lost}」不在這台裝置，已先改用辰宇落雁體；請在「字型」重新上傳該字型後再選它。`;
    }
    useFont(state.font, true);
  },
});
