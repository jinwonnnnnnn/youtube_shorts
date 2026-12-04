// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceOf, youtubeDuplicate } from './source.ts';
import { titleSimilarity } from '../candidates/dedupe.ts';

test('출처 판별', () => {
  assert.equal(sourceOf('https://www.tiktok.com/@a/video/1'), 'tiktok');
  assert.equal(sourceOf('https://vm.tiktok.com/ZM123/'), 'tiktok');
  assert.equal(sourceOf('https://www.instagram.com/reel/abc/'), 'instagram');
  assert.equal(sourceOf('https://v.douyin.com/xyz/'), 'douyin');
  assert.equal(sourceOf('https://youtu.be/abc'), 'youtube');
  assert.equal(sourceOf('https://www.youtube.com/shorts/abc'), 'youtube');
  assert.equal(sourceOf('not a url'), 'other');
});

test('유튜브 중복: 같은 크리에이터 채널 또는 거의 같은 제목이면 위험', () => {
  const sim = (a: string, b: string) => titleSimilarity(a, b);
  const res = [{ title: 'Something else entirely', channelTitle: 'Random', url: 'u1' }, { title: 'Thatched roof window', channelTitle: 'The Thatching Guy', url: 'u2' }];
  assert.equal(youtubeDuplicate({ title: 'Window apron #thatch', uploader: 'thethatchingguy' }, res, sim)?.url, 'u2');
  assert.equal(youtubeDuplicate({ title: 'Making grass mat in Ukraine village', uploader: 'olga_k' }, res, sim), null);
  assert.equal(youtubeDuplicate({ title: 'Thatched roof window!!', uploader: 'nobody123' }, res, sim)?.reason, '제목이 거의 같은 영상이 유튜브에 있음');
});
