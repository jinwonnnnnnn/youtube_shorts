// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { postProcess } from './postprocess.ts';

// 흰 배경(255) 가운데 검은 선(0) 한 줄짜리 10×10 이미지
async function whiteWithBlackLine(): Promise<Buffer> {
  const px = Buffer.alloc(10 * 10 * 3, 255);
  for (let x = 0; x < 10; x++) px.fill(0, (5 * 10 + x) * 3, (5 * 10 + x) * 3 + 3);
  return sharp(px, { raw: { width: 10, height: 10, channels: 3 } }).png().toBuffer();
}
const pixel = async (img: Buffer, x: number, y: number) =>
  (await sharp(img).removeAlpha().raw().toBuffer())[(y * 10 + x) * 3];

test('lineart-face-dark: 검정 배경 + 흰 선으로 반전', async () => {
  const out = await postProcess(await whiteWithBlackLine(), 'lineart-face-dark');
  assert.equal(await pixel(out, 0, 0), 0);   // 배경 → 검정
  assert.equal(await pixel(out, 3, 5), 255); // 선 → 흰색
});

test('다른 스타일은 원본 그대로', async () => {
  const src = await whiteWithBlackLine();
  const out = await postProcess(src, 'lineart-face');
  assert.ok(out.equals(src));
});
