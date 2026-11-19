// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectRegression, summarizeVariants, type VariantVideo } from './experiments.ts';

const day = (d: string) => `2026-11-${d}T08:00:00Z`;
// 실제 운영 데이터 (11/13~11/19, 11/16은 삭제)
const REAL: VariantVideo[] = [
  { title: '토토 할머니', views: 45, daysOld: 0, uploadedAt: day('19'), visualStyle: 'lineart-face-dark', voice: 'chirp-aoede-1.1', scriptChars: 230 },
  { title: '강아지 두 마리', views: 249, daysOld: 1, uploadedAt: day('18'), visualStyle: 'lineart-face-dark', voice: 'chirp-aoede-1.1', scriptChars: 251 },
  { title: '존예 소리', views: 78, daysOld: 2, uploadedAt: day('17'), visualStyle: 'lineart-face-dark', voice: 'chirp-aoede-1.1', scriptChars: 182 },
  { title: '4차원 친구', views: 1203, daysOld: 4, uploadedAt: day('15'), visualStyle: 'cute', voice: 'openai-coral-1.2', scriptChars: 197 },
  { title: '비행기 손님', views: 922, daysOld: 5, uploadedAt: day('14'), visualStyle: 'cute', voice: 'openai-coral-1.2', scriptChars: 337 },
  { title: '강호동', views: 1356, daysOld: 6, uploadedAt: day('13'), visualStyle: 'dark-theme', voice: 'google-wavenet-d', scriptChars: 522 },
  { title: '초밥집', views: 501, daysOld: 14, uploadedAt: day('05') },
  { title: '20년 선생님', views: 1151, daysOld: 15, uploadedAt: day('04') },
];

test('11/17~19 실제 급락을 감지하고 원인 후보로 그림체·목소리를 짚음', () => {
  const r = detectRegression(REAL, { recent: 2 }); // 1일 미만(토토)은 제외 → 최근 2개 = 강아지·존예
  assert.ok(r, '급락 감지돼야 함');
  assert.ok(r!.ratio < 0.5, `ratio ${r!.ratio}`);
  assert.ok(r!.changed.some((c) => c.startsWith('그림체') && c.includes('lineart-face-dark')), r!.changed.join(' | '));
  assert.ok(r!.changed.some((c) => c.startsWith('목소리') && c.includes('chirp')), r!.changed.join(' | '));
  assert.ok(!r!.recent.some((v) => v.title === '토토 할머니'), '1일 미만 영상은 비교에서 제외');
});

test('조회수가 비슷하면 급락 아님', () => {
  const flat = REAL.map((v) => ({ ...v, views: 1000, daysOld: Math.max(1, v.daysOld) }));
  assert.equal(detectRegression(flat), null);
});

test('기준 영상이 부족하면 판단 안 함 (오경보 방지)', () => {
  assert.equal(detectRegression(REAL.slice(0, 4)), null);
});

test('그림체/목소리 조합별 중앙값 — 파스텔+coral이 선화+chirp보다 위', () => {
  const s = summarizeVariants(REAL);
  const cute = s.find((x) => x.visualStyle === 'cute');
  const line = s.find((x) => x.visualStyle === 'lineart-face-dark');
  assert.ok(cute && line);
  assert.ok(cute!.medianViews > line!.medianViews * 3, `${cute!.medianViews} vs ${line!.medianViews}`);
  assert.ok(!s.some((x) => x.key === '? / ?'), '기록 없는 과거 영상은 조합 비교에서 제외');
});

import { revertedFactors, isAlreadyApplied, type CurrentSettings } from './experiments.ts';

const NOW_SETTINGS: CurrentSettings = {
  visualStyle: 'cute',
  voice: 'openai-coral-1.2',
  secrets: { ILLUSTRATION_STYLE: 'cute', TTS_PRIMARY: 'openai', OPENAI_TTS_VOICE: 'coral', OPENAI_TTS_SPEED: '1.2' },
};

test('11/20 상황: 급락 원인(그림체·목소리)이 이미 복귀됐음을 인식', () => {
  const r = detectRegression(REAL, { recent: 2 })!;
  const done = revertedFactors(r, NOW_SETTINGS);
  assert.ok(done.some((d) => d.startsWith('그림체 cute')), done.join(' | '));
  assert.ok(done.some((d) => d.startsWith('목소리 openai-coral-1.2')), done.join(' | '));
});

test('이미 적용된 설정 제안은 중복으로 판별, 새 값 제안은 통과', () => {
  assert.ok(isAlreadyApplied('fly secrets set ILLUSTRATION_STYLE=cute -a youtube-shorts-jw', NOW_SETTINGS));
  assert.ok(isAlreadyApplied('fly secrets set TTS_PRIMARY=openai OPENAI_TTS_VOICE=coral OPENAI_TTS_SPEED=1.2 -a youtube-shorts-jw', NOW_SETTINGS));
  assert.ok(!isAlreadyApplied('fly secrets set OPENAI_TTS_SPEED=1.1 -a youtube-shorts-jw', NOW_SETTINGS));
  assert.ok(!isAlreadyApplied('코드: 제목 금지어 추가', NOW_SETTINGS));
});
