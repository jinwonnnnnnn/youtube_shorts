import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';

type AgentRole = 'content' | 'production' | 'monetization';
type AgentStatus = 'idle' | 'working' | 'done' | 'error';

interface AgentEvent {
  agent: AgentRole;
  status: AgentStatus;
  message: string;
  category?: string;
  result?: string;
  timestamp: string;
}

interface AgentState {
  status: AgentStatus;
  message: string;
  category?: string;
  logs: { message: string; timestamp: string; status: AgentStatus }[];
}

const AGENTS: { role: AgentRole; name: string; emoji: string; color: string; desk: string }[] = [
  { role: 'content',      name: '컨텐츠발굴자', emoji: '🔍', color: '#7c6fff', desk: '📋' },
  { role: 'production',   name: '영상제작자',   emoji: '🎬', color: '#ff6b9d', desk: '🖥️' },
  { role: 'monetization', name: '수익화연구자', emoji: '💰', color: '#44d4a0', desk: '📊' },
];

const IDLE_STATE: AgentState = { status: 'idle', message: '대기 중...', logs: [] };

const STATUS_LABEL: Record<AgentStatus, string> = {
  idle:    '대기',
  working: '작업 중',
  done:    '완료',
  error:   '오류',
};

const STATUS_COLOR: Record<AgentStatus, string> = {
  idle:    '#555',
  working: '#f0c040',
  done:    '#44d4a0',
  error:   '#ff4d4d',
};

function AgentCard({ config, state }: { config: typeof AGENTS[0]; state: AgentState }) {
  const logsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (logsRef.current) logsRef.current.scrollTop = logsRef.current.scrollHeight;
  }, [state.logs]);

  const isWorking = state.status === 'working';
  const isDone = state.status === 'done';

  return (
    <div style={{
      background: '#1a1a2e',
      border: `2px solid ${isWorking ? config.color : isDone ? '#44d4a0' : '#333'}`,
      borderRadius: 0,
      padding: '16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      imageRendering: 'pixelated',
      boxShadow: isWorking ? `0 0 20px ${config.color}44` : 'none',
      transition: 'all 0.3s',
      flex: 1,
      minWidth: 0,
    }}>
      {/* 책상 + 에이전트 */}
      <div style={{ textAlign: 'center', padding: '8px 0' }}>
        <div style={{ fontSize: 14, color: '#aaa', fontFamily: 'monospace', letterSpacing: 2 }}>
          ┌─────────────────┐
        </div>
        <div style={{ fontSize: 14, color: '#aaa', fontFamily: 'monospace' }}>
          │  {config.desk}  {config.desk}  {config.desk}  │
        </div>
        <div style={{ fontSize: 14, color: '#aaa', fontFamily: 'monospace' }}>
          └─────────────────┘
        </div>
        <div style={{
          fontSize: 48,
          margin: '4px 0',
          filter: isWorking ? `drop-shadow(0 0 8px ${config.color})` : 'none',
          animation: isWorking ? 'bounce 0.8s infinite alternate' : 'none',
        }}>
          {config.emoji}
        </div>
        <div style={{ fontSize: 13, color: config.color, fontWeight: 700, letterSpacing: 1 }}>
          {config.name}
        </div>
      </div>

      {/* 상태 뱃지 */}
      <div style={{
        background: STATUS_COLOR[state.status] + '22',
        border: `1px solid ${STATUS_COLOR[state.status]}`,
        padding: '4px 8px',
        textAlign: 'center',
        fontSize: 11,
        color: STATUS_COLOR[state.status],
        fontFamily: 'monospace',
        letterSpacing: 1,
      }}>
        {isWorking && '▶ '}{STATUS_LABEL[state.status].toUpperCase()}
        {state.category && ` · ${state.category}`}
      </div>

      {/* 현재 작업 말풍선 */}
      <div style={{
        background: '#0d0d1a',
        border: '1px solid #333',
        padding: '8px 10px',
        fontSize: 12,
        color: isWorking ? '#fff' : '#888',
        fontFamily: 'monospace',
        minHeight: 36,
        position: 'relative',
      }}>
        {isWorking && <span style={{ color: config.color }}>▸ </span>}
        {state.message}
        {isWorking && <span style={{ animation: 'blink 1s infinite' }}>_</span>}
      </div>

      {/* 로그 */}
      <div ref={logsRef} style={{
        flex: 1,
        overflowY: 'auto',
        background: '#0a0a18',
        border: '1px solid #222',
        padding: '6px 8px',
        maxHeight: 180,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
      }}>
        {state.logs.length === 0 && (
          <div style={{ color: '#444', fontSize: 11, fontFamily: 'monospace' }}>-- 로그 없음 --</div>
        )}
        {state.logs.map((log, i) => (
          <div key={i} style={{ fontSize: 11, fontFamily: 'monospace', color: STATUS_COLOR[log.status] }}>
            <span style={{ color: '#555' }}>{new Date(log.timestamp).toLocaleTimeString('ko-KR')} </span>
            {log.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AgentOfficePage() {
  const [connected, setConnected] = useState(false);
  const [agents, setAgents] = useState<Record<AgentRole, AgentState>>({
    content:      { ...IDLE_STATE, logs: [] },
    production:   { ...IDLE_STATE, logs: [] },
    monetization: { ...IDLE_STATE, logs: [] },
  });
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const apiUrl = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace('/api', '');
    const socket = io(`${apiUrl}/agents`, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('agent:event', (event: AgentEvent) => {
      setAgents((prev) => {
        const prevAgent = prev[event.agent];
        return {
          ...prev,
          [event.agent]: {
            status: event.status,
            message: event.message,
            category: event.category ?? prevAgent.category,
            logs: [
              ...prevAgent.logs.slice(-49),
              { message: event.message, timestamp: event.timestamp, status: event.status },
            ],
          },
        };
      });
    });

    return () => { socket.disconnect(); };
  }, []);

  const handleTrigger = async () => {
    const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';
    await fetch(`${apiUrl.replace('/api', '')}/scheduler/trigger`, { method: 'POST' });
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: '#0d0d1a',
      color: '#fff',
      fontFamily: 'monospace',
      padding: '24px',
    }}>
      <style>{`
        @keyframes bounce { from { transform: translateY(0); } to { transform: translateY(-6px); } }
        @keyframes blink  { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #111; }
        ::-webkit-scrollbar-thumb { background: #333; }
      `}</style>

      {/* 헤더 */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 10, color: '#555', letterSpacing: 4, marginBottom: 4 }}>
          ████████████████████████████████████████
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 2 }}>
              🏢 YOUTUBE SHORTS AGENT OFFICE
            </div>
            <div style={{ fontSize: 11, color: '#666', marginTop: 4 }}>
              {connected
                ? <span style={{ color: '#44d4a0' }}>● LIVE — 실시간 연결됨</span>
                : <span style={{ color: '#ff4d4d' }}>● 연결 중...</span>}
            </div>
          </div>
          <button onClick={handleTrigger} style={{
            background: 'transparent',
            border: '2px solid #7c6fff',
            color: '#7c6fff',
            padding: '8px 16px',
            fontFamily: 'monospace',
            fontSize: 12,
            cursor: 'pointer',
            letterSpacing: 1,
          }}>
            ▶ 파이프라인 실행
          </button>
        </div>
        <div style={{ fontSize: 10, color: '#555', letterSpacing: 4, marginTop: 4 }}>
          ████████████████████████████████████████
        </div>
      </div>

      {/* 에이전트 카드 3개 */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>
        {AGENTS.map((agent) => (
          <AgentCard key={agent.role} config={agent} state={agents[agent.role]} />
        ))}
      </div>

      {/* 하단 상태바 */}
      <div style={{
        marginTop: 16,
        padding: '8px 12px',
        background: '#0a0a18',
        border: '1px solid #222',
        fontSize: 11,
        color: '#555',
        display: 'flex',
        justifyContent: 'space-between',
      }}>
        <span>SOCKET: {connected ? 'CONNECTED' : 'DISCONNECTED'}</span>
        <span>AGENTS: {AGENTS.length} ACTIVE</span>
        <span>{new Date().toLocaleString('ko-KR')}</span>
      </div>
    </div>
  );
}
