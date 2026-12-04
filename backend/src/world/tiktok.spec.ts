// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEDIA_HANDLE, parseTikTokVideoUrl } from './tiktok.ts';

test('틱톡 영상 링크만 파싱 (태그·discover 제외)', () => {
  assert.deepEqual(parseTikTokVideoUrl('https://www.tiktok.com/@Jake.PNW/video/7200417462163098923?lang=en'),
    { handle: 'jake.pnw', videoId: '7200417462163098923', url: 'https://www.tiktok.com/@Jake.PNW/video/7200417462163098923' });
  assert.equal(parseTikTokVideoUrl('https://www.tiktok.com/tag/handcraftsmanship'), null);
  assert.equal(parseTikTokVideoUrl('https://www.tiktok.com/discover/chinese-craft?lang=en'), null);
});

test('언론·브랜드 계정 제외', () => {
  assert.ok(MEDIA_HANDLE.test('yahooaustralia'));
  assert.ok(MEDIA_HANDLE.test('ladbible'));
  assert.ok(MEDIA_HANDLE.test('viralaiscenes'));
  assert.ok(MEDIA_HANDLE.test('cool_ai_clips'));
  assert.ok(!MEDIA_HANDLE.test('kairos.craft'));
  assert.ok(!MEDIA_HANDLE.test('seafoodtalk'));
  assert.ok(!MEDIA_HANDLE.test('nudibranch_nerd'));
});
