import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudAlpha } from '../../web/src/clouds.js';

const px = list => new Uint8ClampedArray(list.flatMap(([r, g, b]) => [r, g, b, 255]));

test('衛星の画像のうち、白く色が薄く地表より明るい所だけを雲にする', () => {
  const tc = px([[240, 240, 240], [0, 0, 0], [240, 240, 240], [220, 190, 140], [60, 160, 230], [150, 150, 155]]);
  const day = px([[20, 40, 80], [20, 40, 80], [235, 238, 240], [215, 185, 135], [20, 40, 80], [20, 40, 80]]);
  const a = cloudAlpha(tc, day);
  assert.equal(a.length, 6);
  assert.equal(a[0], 255, '海の上の厚い雲');
  assert.equal(a[1], 0, '写っていない所（黒）');
  assert.equal(a[2], 0, '雪や氷（地表も白い）');
  assert.equal(a[3], 0, '砂漠（色が付いている）');
  assert.equal(a[4], 0, '色の濃い海');
  assert.ok(a[5] > 30 && a[5] < 120, `薄い雲は半透明：${a[5]}`);
});
