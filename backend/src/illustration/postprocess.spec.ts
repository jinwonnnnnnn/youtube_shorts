// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { postProcess, DARK_BG, LIGHT_LINE } from './postprocess.ts';

// 흰 배경(255) 가운데 검은 선(0) 한 줄짜리 10×10 이미지
async function whiteWithBlackLine(): Promise<Buffer> {
  const px = Buffer.alloc(10 * 10 * 3, 255);
  for (let x = 0; x < 10; x++) px.fill(0, (5 * 10 + x) * 3, (5 * 10 + x) * 3 + 3);
  return sharp(px, { raw: { width: 10, height: 10, channels: 3 } }).png().toBuffer();
}
const pixel = async (img: Buffer, x: number, y: number) =>
  (await sharp(img).removeAlpha().raw().toBuffer())[(y * 10 + x) * 3];

test('lineart-face-dark: 어두운 회색 배경 + 밝은 회색 선 (순수 흑백 아님)', async () => {
  const out = await postProcess(await whiteWithBlackLine(), 'lineart-face-dark');
  const bg = await pixel(out, 0, 0);
  const line = await pixel(out, 3, 5);
  assert.ok(Math.abs(bg - DARK_BG) <= 1, `배경 ${bg}`);
  assert.ok(Math.abs(line - LIGHT_LINE) <= 1, `선 ${line}`);
  assert.ok(bg > 0 && line < 255, '순수 검정/흰색이면 눈부심');
});

test('다른 스타일은 원본 그대로', async () => {
  const src = await whiteWithBlackLine();
  const out = await postProcess(src, 'lineart-face');
  assert.ok(out.equals(src));
});

test('lineart-color-inv: 배경·선은 반전·압축, 색 채움은 유지', async () => {
  const px = Buffer.alloc(10 * 10 * 3, 255);
  for (let x = 0; x < 10; x++) px.fill(0, (5 * 10 + x) * 3, (5 * 10 + x) * 3 + 3); // 검은 선 (y=5)
  const red = [240, 120, 110];
  for (let x = 0; x < 10; x++) px.set(red, (8 * 10 + x) * 3); // 색 채움 (y=8)
  const src = await sharp(px, { raw: { width: 10, height: 10, channels: 3 } }).png().toBuffer();
  const out = await sharp(await postProcess(src, 'lineart-color-inv')).raw().toBuffer();
  const at = (x: number, y: number) => [...out.subarray((y * 10 + x) * 3, (y * 10 + x) * 3 + 3)];
  assert.deepEqual(at(0, 0), [DARK_BG, DARK_BG, DARK_BG]);
  assert.deepEqual(at(3, 5), [LIGHT_LINE, LIGHT_LINE, LIGHT_LINE]);
  assert.deepEqual(at(3, 8), red);
});

test('lineart-color-inv: 캐릭터 안쪽 흰 부분·안쪽 선(눈)은 유지 — 배경으로 오판 금지', async () => {
  const W = 30, px = Buffer.alloc(W * W * 3, 255);
  const set = (x: number, y: number, c: number[]) => px.set(c, (y * W + x) * 3);
  // 5~24 영역: 검은 외곽선(1px) 안에 살구색 채움, 그 안에 흰 셔츠(12~17), 눈 검은 점(9,9)
  for (let y = 5; y < 25; y++) for (let x = 5; x < 25; x++) {
    const edge = x === 5 || x === 24 || y === 5 || y === 24;
    set(x, y, edge ? [0, 0, 0] : [250, 200, 170]);
  }
  for (let y = 12; y < 18; y++) for (let x = 12; x < 18; x++) set(x, y, [252, 252, 250]);
  for (let y = 15; y < 17; y++) for (let x = 15; x < 17; x++) set(x, y, [0, 0, 0]); // 셔츠 안 단추(배경에서 먼 선)
  const src = await sharp(px, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer();
  const out = await sharp(await postProcess(src, 'lineart-color-inv')).raw().toBuffer();
  const at = (x: number, y: number) => [...out.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)];
  assert.deepEqual(at(0, 0), [DARK_BG, DARK_BG, DARK_BG], '배경');
  assert.deepEqual(at(5, 10), [LIGHT_LINE, LIGHT_LINE, LIGHT_LINE], '외곽선은 밝게');
  assert.deepEqual(at(13, 13), [252, 252, 250], '안쪽 흰 셔츠 유지');
  assert.deepEqual(at(15, 15), [0, 0, 0], '안쪽 선(단추) 유지');
  assert.deepEqual(at(8, 8), [250, 200, 170], '피부 채움 유지');
});
