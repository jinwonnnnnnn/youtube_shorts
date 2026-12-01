// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditFor, creditLine, isAttributionFree, isReusableLicense, isUsableClip, parseCommonsSearch } from './commons.ts';

test('라이선스: CC0·퍼블릭도메인·CC BY만 허용, SA·ND·NC 제외', () => {
  for (const ok of ['CC0', 'CC BY 4.0', 'CC BY 2.0', 'Public domain', 'PD-USGov']) assert.ok(isReusableLicense(ok), ok);
  for (const no of ['CC BY-SA 4.0', 'CC BY-SA 2.0', 'CC BY-ND 4.0', 'CC BY-NC 2.0', 'GFDL', '']) assert.ok(!isReusableLicense(no), no);
});

test('클립: 15~240초, 가로 640+, 강의·인터뷰 제외', () => {
  assert.ok(isUsableClip({ title: "Maillardet's automaton at the Franklin Institute.webm", duration: 42, width: 1280 }));
  assert.ok(!isUsableClip({ title: 'Silkworms.webm', duration: 6, width: 1280 }));
  assert.ok(!isUsableClip({ title: 'Laurel Thatcher Ulrich Q&A.webm', duration: 133, width: 1280 }));
  assert.ok(!isUsableClip({ title: 'x.ogv', duration: 30, width: 568 }));
});

test('API 응답 파싱: HTML 제거 + 필터 적용', () => {
  const json = { query: { pages: {
    '1': { title: 'File:Castle geyser.webm', imageinfo: [{ url: 'https://u/a.webm', descriptionurl: 'https://c/File:a', thumburl: 'https://u/t.jpg', duration: 61.2, width: 1280, height: 720,
      extmetadata: { LicenseShortName: { value: 'CC0' }, Artist: { value: '<a href="x">Jane</a>' }, ImageDescription: { value: '<p>Castle Geyser erupting</p>' } } }] },
    '3': { title: 'File:BY.webm', imageinfo: [{ url: 'https://u/c.webm', duration: 60, width: 1280, extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } } }] },
    '2': { title: 'File:SA.webm', imageinfo: [{ url: 'https://u/b.webm', duration: 60, width: 1280, extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' } } }] },
  } } };
  const r = parseCommonsSearch(json).sort((a, b) => a.title.localeCompare(b.title));
  assert.deepEqual(r.map((x) => x.title), ['BY.webm', 'Castle geyser.webm']); // SA 제외
  r.shift();
  assert.equal(r[0].artist, 'Jane');
  assert.equal(r[0].description, 'Castle Geyser erupting');
  assert.equal(r[0].duration, 61);
  assert.ok(creditLine(r[0]).includes('CC0') && creditLine(r[0]).includes('https://c/File:a'));
});

test('출처 표기: CC BY만, CC0·퍼블릭 도메인은 없음', () => {
  for (const ok of ['CC0', 'Public domain', 'PD-USGov']) assert.ok(isAttributionFree(ok), ok);
  for (const no of ['CC BY 4.0', 'CC BY 2.0']) assert.ok(!isAttributionFree(no), no);
  const base = { title: 't.webm', pageUrl: 'https://c/File:t', url: 'u', thumbUrl: '', description: '', artist: 'Jane', duration: 30, width: 1280, height: 720 };
  assert.equal(creditFor({ ...base, license: 'CC0' }), '');
  assert.ok(creditFor({ ...base, license: 'CC BY 4.0' }).includes('Jane'));
});
