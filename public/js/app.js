import { A4, layout, cellPos, verticalGlyph, isPunct } from './layout.js';
import { downloadPdf, isIOS } from './pdf.js';
import { initSaves } from './saves.js';
import { BUILTIN, builtin, ensureFont, fontChars } from './fonts.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'chenyu-copybook-v1';

const DEFAULTS = {
  text: '',
  font: 'chenyu', fontName: '辰宇落雁體', fallback: 'wenkai',
  title: '', direction: 'horizontal', grid: 'tian', cell: 16, color: '#d9534f',
  ink: 'trace', shade: 30, blankLines: '0', traceBlank: false,
  mergeLines: false, indent: true, removePunct: false, header: true, pageNumber: true,
};

let state = { ...DEFAULTS };
// 每次打開網頁都是全新的（不還原上次內容）；要保留請用「儲存檔案」

let curChars = null; // 目前字型收錄的字（用來提醒缺字）
let wkChars = null;   // 補字字型收錄的字（缺字時用它代替）
const isMissing = (c) => !!curChars && c.charCodeAt(0) > 0x7f && !/\s/.test(c) && !isPunct(c) && !curChars.has(c);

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
    const svgs = [...document.querySelectorAll('#pages .page svg')];
    const name = (state.title.trim() || 'Honami字帖').replace(/[\\/:*?"<>|]/g, '') + '.pdf';
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    btn.textContent = '字型準備中…';
    await ensureFont(currentFont(), state.text + state.title);
    await ensureFont(fallbackFont(), state.text + state.title); // 缺字補字用
    pdfUrl = await downloadPdf(svgs, name, [currentFont().family, fallbackFont().family], (i, n) => { btn.textContent = `產生中… ${i} / ${n} 頁`; });
    link.href = pdfUrl; link.download = name;
    if (isIOS) {
      // Safari 要使用者自己點，才會打開 PDF
      link.textContent = 'PDF 好了，點這裡開啟（再按分享 → 列印）';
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
  // 字身中心在基線上方多少 em（每套字型不同，見 fonts.js 的 center）
  const by = cy + fs * glyphCenter;
  const op = opacity < 1 ? ` fill-opacity="${opacity}"` : '';
  const tr = rotate ? ` transform="rotate(90 ${f2(cx)} ${f2(cy)})"` : '';
  return `<text x="${f2(cx)}" y="${f2(by)}" font-size="${f2(fs)}" text-anchor="middle" fill="${fill}"${op}${tr}>${esc(ch)}</text>`;
}

function fbMark(g, ch, x, y) {
  if (!isMissing(ch)) return '';
  const k = g.cell * 0.24, x1 = x + g.cell, wk = !wkChars || wkChars.has(ch);
  return `<path class="fb-mark" d="M${f2(x1 - k)} ${f2(y)}L${f2(x1)} ${f2(y)}L${f2(x1)} ${f2(y + k)}Z" fill="${wk ? '#d9822b' : '#7b4bb3'}"><title>「${esc(ch)}」此字型沒有，用${wk ? fallbackFont().name : '電腦內建字型'}代替</title></path>`;
}

function cellSVG(g, str, x, y, fill, opacity) {
  const cs = [...str];
  const mark = fbMark(g, cs[0], x, y);
  if (mark) return mark + cellSVG0(g, cs, x, y, fill, opacity);
  return cellSVG0(g, cs, x, y, fill, opacity);
}
function cellSVG0(g, cs, x, y, fill, opacity) {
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

let glyphCenter = 0.36;
function render() {
  glyphCenter = (currentFont().center) || 0.36;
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
  $('pages').innerHTML = '<div id="previewNotice" class="miss-notice no-print" role="status" hidden></div>' + html;

  const perPage = g.perLine + ' 字 × ' + g.linesPerPage + (g.vertical ? ' 欄' : ' 行');
  $('summary').textContent = `共 ${charCount} 字，${pages.length} 頁（每頁 ${perPage}）`;
  $('pages').style.setProperty('--cbfont', `"${currentFont().family}"`);
  showMissing();
}

// 缺字提醒：字型選單下方、預覽上方都顯示，並說清楚用哪套字型代替
function showMissing() {
  const f = currentFont();
  const boxes = [$('fontMiss'), $('previewNotice')];
  const miss = curChars ? [...new Set([...state.text].filter(isMissing))] : [];
  if (!miss.length) {
    for (const b of boxes) { b.hidden = true; b.innerHTML = ''; }
    $('missing').textContent = '';
    return;
  }
  const fb = fallbackFont();
  const byWk = wkChars ? miss.filter(c => wkChars.has(c)) : miss;
  const bySys = wkChars ? miss.filter(c => !wkChars.has(c)) : [];
  const list = (arr) => `<span class="miss-chars">${arr.slice(0, 40).map(esc).join('、')}${arr.length > 40 ? ` …等 ${arr.length} 字` : ''}</span>`;
  let html = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
    <div><b>「${esc(f.name)}」缺 ${miss.length} 個字，已用其他字型代替</b>`;
  if (byWk.length) html += `<p><i class="dot wk"></i>改用<b>${esc(fb.name)}</b>（${byWk.length} 字）：${list(byWk)}</p>`;
  if (bySys.length) html += `<p><i class="dot sys"></i>${esc(fb.name)}也沒有，改用<b>電腦內建字型</b>（${bySys.length} 字，各裝置看起來可能不同）：${list(bySys)}</p>`;
  html += `<p class="small">預覽中格子右上角有小三角的就是代替的字（列印與 PDF 不會出現三角）。要換代替的字型，請到左邊「字型 → 缺字時改用」選擇。</p></div>`;
  for (const b of boxes) { b.innerHTML = html; b.hidden = false; }
  $('missing').textContent = `缺字 ${miss.length} 個，已用其他字型代替（詳見預覽上方說明）`;
}

// 字型載入
// ---------- 字型 ----------
const fontStatus = $('fontStatus');
function currentFont() {
  return builtin(state.font) || builtin('chenyu');
}
function setStatus(t, cls) { fontStatus.textContent = t; fontStatus.className = 'status ' + (cls || ''); }

function fillFontSelect() {
  const sel = $('font');
  sel.innerHTML = '';
  const g1 = document.createElement('optgroup'); g1.label = '內建字型';
  for (const f of BUILTIN) g1.appendChild(new Option(f.name, f.id));
  sel.appendChild(g1);
  sel.value = currentFont().id;
}

function showFontInfo() {
  const f = currentFont();
  const sup = f.support;
  const rows = sup
    ? Object.entries(sup).map(([k, v]) => `<tr><th>${k}</th><td class="${/沒有|缺/.test(v) ? 'no' : /部分/.test(v) ? 'part' : 'yes'}">${v}</td></tr>`).join('')
    : '';
  $('fontInfo').innerHTML = `
    <div class="font-sample" style="font-family:'${f.family}', serif">永字八法 春眠不覺曉 あいう ABC 123</div>
    <p>${f.style}</p>
    <table>${rows}</table>
    ${f.credit ? `<p class="small">作者：${f.credit}｜${f.license || 'SIL OFL 1.1 開源授權'}</p>` : ''}`;
}

let fontSeq = 0;
// 缺字時改用的字型（使用者可選，預設霞鶩文楷；不能和主字型相同）
function fallbackFont() {
  let fb = builtin(state.fallback);
  if (!fb || fb.id === currentFont().id) fb = builtin(currentFont().id === 'wenkai' ? 'kai' : 'wenkai');
  return fb;
}
function fillFallbackSelect() {
  const sel = $('fallback'); const cur = currentFont().id;
  sel.innerHTML = '';
  for (const f of BUILTIN) if (f.id !== cur) sel.appendChild(new Option(f.name, f.id));
  sel.value = fallbackFont().id;
}
let fbSeq = 0;
async function useFallback(id, quiet) {
  state.fallback = id;
  const fb = fallbackFont();
  fillFallbackSelect();
  $('pages').style.setProperty('--cbfont-fb', `"${fb.family}"`);
  const seq = ++fbSeq;
  wkChars = null;
  try { await ensureFont(fb, state.text); } catch (e) {}
  const set = await fontChars(fb);
  if (seq !== fbSeq) return;
  wkChars = set;
  if (!quiet) update(true); else render();
}
$('fallback').addEventListener('change', e => useFallback(e.target.value));

async function useFont(id, quiet) {
  state.font = id;
  const f = currentFont();
  state.font = f.id; state.fontName = f.name;
  $('font').value = f.id;
  showFontInfo();
  const seq = ++fontSeq;
  setStatus(`「${f.name}」載入中…`);
  try {
    await ensureFont(f, state.text);
    curChars = await fontChars(f);
    if (seq === fontSeq) setStatus(`字型：${f.name}`, 'ok');
  } catch (e) {
    if (seq === fontSeq) setStatus(`「${f.name}」載入失敗`, 'err');
  }
  if (!quiet) update(true); else render();
  useFallback(state.fallback, true); // 主字型換了，補字字型清單也要更新
}

$('font').addEventListener('change', e => useFont(e.target.value));

async function initFonts() {
  // 已取消「上傳自己的字型」：清掉以前存在這台裝置的上傳字型
  try { indexedDB.deleteDatabase('chenyu-copybook-fonts'); } catch (e) {}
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
    // 存檔用的字型已不提供（例如以前上傳的字型）→ 改用辰宇落雁體並提醒
    if (!builtin(state.font)) {
      useFont('chenyu');
      return `這份存檔用的字型「${clean.fontName || '上傳的字型'}」已不提供，已改用辰宇落雁體。`;
    }
    useFont(state.font, true);
  },
});

// ---------- 網站風格（文書／講堂／碑帖），記在這台裝置 ----------
const THEME_COLOR = { wenshu: '#3b2a1e', jiangtang: '#1c120b', beitie: '#151413' };
function applyTheme(t) {
  if (!THEME_COLOR[t]) t = 'beitie';
  document.documentElement.dataset.theme = t;
  document.querySelectorAll('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === t)));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = THEME_COLOR[t];
  try { localStorage.setItem('honami-theme', t); } catch (e) {}
}
document.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.themeSet)));
applyTheme(document.documentElement.dataset.theme);

// 標題列固定在頂端：把它的高度給左邊面板，避免被蓋住
const topbar = document.querySelector('.topbar');
const setHeadH = () => document.documentElement.style.setProperty('--head-h', topbar.offsetHeight + 'px');
setHeadH();
if (window.ResizeObserver) new ResizeObserver(setHeadH).observe(topbar); else window.addEventListener('resize', setHeadH);
