import { motion } from 'framer-motion';
import { ChannelBadge } from '../components/ChannelBadge';
import { useUploadList, useUploadStats, useSchedulerStatus, useTriggerPipeline } from '../hooks/useUploads';
import { UploadCard } from '../components/UploadCard';
import { GoalCard } from '../components/GoalCard';
import { useUploadStore } from '../stores/uploadStore';

export function DashboardPage() {
  const { data: stats } = useUploadStats();
  const { data: uploads = [] } = useUploadList(0, 6);
  const { data: scheduler } = useSchedulerStatus();
  const trigger = useTriggerPipeline();
  const { isTriggering, setTriggering } = useUploadStore();

  const handleTrigger = async () => {
    if (isTriggering || scheduler?.isRunning) return;
    setTriggering(true);
    try {
      await trigger.mutateAsync();
    } finally {
      setTriggering(false);
    }
  };

  const statCards = [
    { label: '총 업로드 시도', value: stats?.total ?? 0, color: 'text-white' },
    { label: '게시 완료', value: stats?.published ?? 0, color: 'text-green-400' },
    { label: '실패', value: stats?.failed ?? 0, color: 'text-red-400' },
    { label: '성공률', value: `${stats?.successRate ?? 0}%`, color: 'text-blue-400' },
  ];

  const running = scheduler?.isRunning || isTriggering;

  return (
    <div className="flex-1 overflow-auto bg-zinc-950 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* 헤더 */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">대시보드<ChannelBadge /></h1>
            <p className="text-sm text-zinc-500 mt-0.5">YouTube Shorts 자동 업로드 현황</p>
          </div>
          <button
            onClick={handleTrigger}
            disabled={running}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              running
                ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                : 'bg-red-600 hover:bg-red-500 text-white'
            }`}
          >
            {running ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-zinc-500 border-t-transparent rounded-full animate-spin" />
                실행 중...
              </>
            ) : (
              <>▶ 지금 업로드</>
            )}
          </button>
        </div>

        <GoalCard />

        {/* 통계 카드 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-zinc-900 border border-zinc-800 rounded-xl p-4"
            >
              <p className="text-xs text-zinc-500 mb-1">{card.label}</p>
              <p className={`text-2xl font-bold ${card.color}`}>{card.value}</p>
            </motion.div>
          ))}
        </div>

        {/* 파이프라인 상태 */}
        {running && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="bg-zinc-900 border border-orange-800/50 rounded-xl p-4 flex items-center gap-3"
          >
            <span className="w-4 h-4 border-2 border-orange-500 border-t-transparent rounded-full animate-spin shrink-0" />
            <div>
              <p className="text-sm text-orange-300 font-medium">파이프라인 실행 중</p>
              <p className="text-xs text-zinc-500">Claude 스크립트 생성 → TTS 음성 합성 → FFmpeg 영상 조립 → YouTube 업로드</p>
            </div>
          </motion.div>
        )}

        {/* 최근 업로드 */}
        <div>
          <h2 className="text-sm font-medium text-zinc-400 mb-3">최근 업로드</h2>
          {uploads.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-8 text-center">
              <p className="text-zinc-500 text-sm">아직 업로드 기록이 없습니다.</p>
              <p className="text-zinc-600 text-xs mt-1">"지금 업로드" 버튼으로 첫 영상을 생성해보세요.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {uploads.map((upload) => (
                <UploadCard key={upload.id} upload={upload} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
