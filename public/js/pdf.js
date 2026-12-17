// 把畫面上的 SVG 字帖頁畫到 canvas，再組成 PDF 下載。
// 這樣產生的 PDF 不會有瀏覽器自動加的網址、日期，列印時固定一頁一張 A4。

const DPI = 250;
const PX_PER_MM = DPI / 25.4;
let FONT_STACK = '"ChenYu", "BiauKai", "DFKai-SB", "KaiTi", "Noto Serif TC", serif';

function num(el, name, def = 0) {
  const v = el.getAttribute(name);
  return v == null ? def : parseFloat(v);
}

function strokeStyle(ctx, el) {
  ctx.strokeStyle = el.getAttribute('stroke') || '#000';
  ctx.lineWidth = num(el, 'stroke-width', 0.25);
  const dash = el.getAttribute('stroke-dasharray');
  ctx.setLineDash(dash ? dash.split(/[ ,]+/).map(parseFloat) : []);
  ctx.globalAlpha = num(el, 'opacity', 1);
}

function drawSVG(ctx, svg) {
  for (const el of svg.children) {
    const tag = el.tagName.toLowerCase();
    if (el.classList && el.classList.contains('fb-mark')) continue; // 缺字記號不印
    ctx.save();
    if (tag === 'line') {
      strokeStyle(ctx, el);
      ctx.beginPath();
      ctx.moveTo(num(el, 'x1'), num(el, 'y1'));
      ctx.lineTo(num(el, 'x2'), num(el, 'y2'));
      ctx.stroke();
    } else if (tag === 'rect') {
      strokeStyle(ctx, el);
      ctx.strokeRect(num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height'));
    } else if (tag === 'path') {
      strokeStyle(ctx, el);
      ctx.stroke(new Path2D(el.getAttribute('d')));
    } else if (tag === 'text') {
      const x = num(el, 'x'), y = num(el, 'y'), fs = num(el, 'font-size', 4);
      const style = el.getAttribute('style') || '';
      const family = /sans-serif/.test(style) ? '"Noto Sans TC", "Microsoft JhengHei", sans-serif' : FONT_STACK;
      ctx.font = `${fs}px ${family}`;
      const anchor = el.getAttribute('text-anchor');
      ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = el.getAttribute('fill') || '#000';
      ctx.globalAlpha = num(el, 'fill-opacity', 1);
      const tr = el.getAttribute('transform');
      const m = tr && tr.match(/rotate\(([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)\)/);
      if (m) {
        const [a, cx, cy] = m.slice(1).map(parseFloat);
        ctx.translate(cx, cy); ctx.rotate(a * Math.PI / 180); ctx.translate(-cx, -cy);
      }
      ctx.fillText(el.textContent, x, y);
    }
    ctx.restore();
  }
}

export async function downloadPdf(svgs, fileName, family, onProgress) {
  FONT_STACK = [].concat(family).map(f => `"${f}"`).join(", ") + ', "LXGW WenKai TC", "BiauKai", "DFKai-SB", "KaiTi", serif';
  await document.fonts.ready;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(210 * PX_PER_MM);
  canvas.height = Math.round(297 * PX_PER_MM);
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < svgs.length; i++) {
    onProgress && onProgress(i + 1, svgs.length);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(PX_PER_MM, 0, 0, PX_PER_MM, 0, 0);
    drawSVG(ctx, svgs[i]);
    if (i > 0) doc.addPage('a4', 'portrait');
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    await new Promise(r => setTimeout(r, 0)); // 讓畫面有機會更新進度
  }
  const blob = doc.output('blob');
  return URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
}

// iPhone / iPad 的 Safari：產生完 PDF 後不能自動下載（不是手指點的就會被擋），
// 所以改成顯示一個「開啟 PDF」按鈕讓使用者自己點。
export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
