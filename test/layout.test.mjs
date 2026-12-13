import assert from 'node:assert/strict';
import { layout, toParagraphs, toLines, gridGeometry, cellPos, verticalGlyph } from '../public/js/layout.js';

const base = { cell: 16, direction: 'horizontal', header: true, pageNumber: true, indent: true, blankLines: 0 };

// 1. 段落與空白處理
assert.deepEqual(toParagraphs('床前 明月光\n\n疑是, 地上霜'), ['床前明月光', '疑是，地上霜']);
assert.deepEqual(toParagraphs('第一行\n第二行\n\n新段', { mergeLines: true }), ['第一行第二行', '新段']);
assert.deepEqual(toParagraphs('春眠，不覺曉。', { removePunct: true }), ['春眠不覺曉']);

// 2. 每格一字、段首空兩格、避頭點
const lines = toLines(['一二三四五，'], 5, 0);
assert.deepEqual(lines, [['一', '二', '三', '四', '五，']]);
assert.deepEqual(toLines(['甲乙'], 5, 2), [[' ', ' ', '甲', '乙']]);

// 3. 版面格數（A4、16mm）
const g = gridGeometry(base);
assert.equal(g.cols, 11); assert.ok(g.rows >= 14);
assert.ok(g.x0 >= 10 && g.x0 + g.gridW <= 200, '格子要在紙張內');
assert.ok(g.y0 + g.gridH <= 297 - 12, '格子不能超出下邊界');

// 4. 直書：欄由右往左
const gv = gridGeometry({ ...base, direction: 'vertical' });
assert.ok(cellPos(gv, 0, 0).x > cellPos(gv, 1, 0).x);
assert.ok(cellPos(gv, 0, 1).y > cellPos(gv, 0, 0).y);
assert.equal(verticalGlyph('，').ch, '︐');
assert.equal(verticalGlyph('：').rotate, true);

// 5. 分頁與空白臨寫行
const long = '永'.repeat(1000);
for (const blank of [0, 1, 2]) for (const dir of ['horizontal', 'vertical']) for (const cell of [10, 16, 30]) {
  const r = layout(long, { ...base, direction: dir, blankLines: blank, cell, indent: false });
  const total = r.pages.flat().filter(x => x.kind === 'text').reduce((a, x) => a + x.chars.length, 0);
  assert.equal(total, 1000, `字數不能掉 (${dir} blank${blank} cell${cell})`);
  for (const pg of r.pages) assert.equal(pg.length, r.geometry.linesPerPage);
}
const r1 = layout('永'.repeat(22), { ...base, blankLines: 1, indent: false });
assert.equal(r1.pages[0][0].kind, 'text'); assert.equal(r1.pages[0][1].kind, 'blank');

// 6. 空白文字也有一頁格子
assert.equal(layout('', base).pages.length, 1);
console.log('排版測試全部通過');
