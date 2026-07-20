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
  logs: string[];
}

const W = 900, H = 500, WALL_H = 135;

const AGENTS = [
  { role: 'content' as AgentRole,      name: '컨텐츠발굴자', emoji: '🔍', color: '#7c6fff', shirt: '#5B4FCF', hair: '#2C1810', cx: 155 },
  { role: 'production' as AgentRole,   name: '영상제작자',   emoji: '🎬', color: '#ff6b9d', shirt: '#B03070', hair: '#6B3A2A', cx: 450 },
  { role: 'monetization' as AgentRole, name: '수익화연구자', emoji: '💰', color: '#44d4a0', shirt: '#207A60', hair: '#1A1A2E', cx: 745 },
];

// ── Drawing helpers ───────────────────────────────────────────────────────────

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
}

function bubble(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function plant(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  rect(ctx, x - 11, y + h - 22, 23, 22, '#C0704A');
  rect(ctx, x - 13, y + h - 25, 27, 5, '#A06038');
  rect(ctx, x - 2, y + 15, 4, h - 30, '#4A7C3F');
  const leaves: [number, number, number, number, number][] = [
    [x - 20, y + 18, 26, 15, -0.3], [x - 4, y + 2, 24, 14, 0.2],
    [x - 22, y + 38, 22, 13, -0.5], [x - 2, y + 34, 22, 12, 0.4],
    [x - 8, y + 10, 18, 12, 0],
  ];
  leaves.forEach(([lx, ly, lw, lh, rot]) => {
    ctx.save(); ctx.translate(lx + lw / 2, ly + lh / 2); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2D6A27'; ctx.fill();
    ctx.restore();
  });
}

function sofa(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  const lc = '#5A2D82';
  rect(ctx, x - 5, y, 10, 65, lc);       // left arm
  rect(ctx, x + 106, y, 10, 65, lc);     // right arm
  rect(ctx, x, y, 110, 38, color);       // back
  rect(ctx, x, y + 38, 110, 30, lc);    // seat
  rect(ctx, x + 4, y + 4, 50, 30, '#7D3C98'); // cushion 1
  rect(ctx, x + 56, y + 4, 50, 30, '#7D3C98'); // cushion 2
  ctx.strokeStyle = '#4A1F6A'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 55, y + 38); ctx.lineTo(x + 55, y + 68); ctx.stroke();
}

function drawDesk(ctx: CanvasRenderingContext2D, cx: number, color: string) {
  const dy = 235, dw = 195, dh = 52, dt = 14;
  const dx = cx - dw / 2;

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(dx + 10, dy + dh + dt + 1, dw - 8, 7);

  // top surface
  rect(ctx, dx, dy, dw, dh, '#BA8B5C');
  rect(ctx, dx, dy, dw, 5, '#D4A06C');         // highlight
  rect(ctx, dx, dy, 5, dh, '#CCA070');          // left edge highlight

  // front face
  rect(ctx, dx, dy + dh, dw, dt, '#8B5E3C');
  rect(ctx, dx, dy + dh, dw, 3, '#A07040');     // top of front edge

  // legs
  rect(ctx, dx + 10, dy + dh + dt, 12, 22, '#7A5235');
  rect(ctx, dx + dw - 22, dy + dh + dt, 12, 22, '#7A5235');

  // monitor stand & base
  rect(ctx, cx - 9, dy - 14, 18, 14, '#2D3436');
  rect(ctx, cx - 4, dy - 55, 8, 43, '#2D3436');

  // monitor body
  rect(ctx, cx - 32, dy - 97, 64, 46, '#1E272E');
  rect(ctx, cx - 28, dy - 93, 56, 38, '#0A0E13');
  // screen glow
  ctx.fillStyle = color + '44'; ctx.fillRect(cx - 27, dy - 92, 54, 36);
  ctx.fillStyle = color;
  [[cx - 24, dy - 86, 24], [cx - 24, dy - 80, 38], [cx - 24, dy - 74, 18],
   [cx - 24, dy - 68, 32], [cx - 24, dy - 62, 26]].forEach(([lx, ly, lw]) => {
    ctx.fillRect(lx, ly, lw, 2);
  });

  // keyboard
  rect(ctx, cx - 40, dy + 8, 80, 24, '#2D3436');
  ctx.fillStyle = '#4A5568';
  for (let ki = 0; ki < 7; ki++) for (let kj = 0; kj < 3; kj++)
    ctx.fillRect(cx - 37 + ki * 11, dy + 11 + kj * 7, 9, 5);

  // mouse
  ctx.fillStyle = '#2D3436';
  ctx.beginPath(); ctx.ellipse(cx + 52, dy + 19, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
  rect(ctx, cx + 47, dy + 10, 10, 3, '#4A5568');

  // papers
  rect(ctx, dx + 12, dy + 6, 50, 36, '#FFFFFF');
  rect(ctx, dx + 16, dy + 3, 50, 36, '#ECF0F1');
  ctx.fillStyle = '#BDC3C7';
  [11, 17, 23, 29].forEach(py => ctx.fillRect(dx + 20, dy + py, 36, 1));
}

function drawCharacter(ctx: CanvasRenderingContext2D, cx: number, cfg: typeof AGENTS[0], status: AgentStatus, msg: string, frame: number) {
  const base = 180;
  const bob = status === 'working' ? Math.sin(frame * 0.12) * 2.5 : 0;
  const y = base + bob;
  const { shirt, hair, color } = cfg;
  const skin = '#FDBCB4';

  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(cx, 238, 20, 5, 0, 0, Math.PI * 2); ctx.fill();

  // body
  rect(ctx, cx - 18, y + 32, 36, 24, shirt);
  rect(ctx, cx - 22, y + 30, 9, 16, shirt); // left shoulder
  rect(ctx, cx + 13, y + 30, 9, 16, shirt); // right shoulder
  rect(ctx, cx - 6, y + 32, 12, 7, '#FFFFFF'); // collar

  // arms & hands
  if (status === 'working') {
    const ab = Math.sin(frame * 0.18) * 4;
    rect(ctx, cx - 34, y + 32, 14, 18, shirt);
    rect(ctx, cx + 20, y + 32, 14, 18, shirt);
    rect(ctx, cx - 36, y + 48 + ab, 14, 9, skin);
    rect(ctx, cx + 22, y + 48 - ab, 14, 9, skin);
  } else if (status === 'done') {
    const ab = Math.sin(frame * 0.1) * 6;
    ctx.save(); ctx.translate(cx - 22, y + 34); ctx.rotate((-55 + ab) * Math.PI / 180);
    rect(ctx, 0, 0, 13, 22, shirt); ctx.restore();
    ctx.save(); ctx.translate(cx + 22, y + 34); ctx.rotate((55 - ab) * Math.PI / 180);
    rect(ctx, -13, 0, 13, 22, shirt); ctx.restore();
    rect(ctx, cx - 34, y + 10, 13, 9, skin);
    rect(ctx, cx + 21, y + 10, 13, 9, skin);
  } else {
    rect(ctx, cx - 30, y + 34, 13, 20, shirt);
    rect(ctx, cx + 17, y + 34, 13, 20, shirt);
    rect(ctx, cx - 32, y + 52, 13, 9, skin);
    rect(ctx, cx + 19, y + 52, 13, 9, skin);
  }

  // neck
  rect(ctx, cx - 5, y + 24, 10, 10, skin);

  // head
  rect(ctx, cx - 16, y + 2, 32, 24, skin);
  rect(ctx, cx - 14, y, 28, 6, skin);
  rect(ctx, cx - 18, y + 6, 36, 14, skin);

  // hair
  rect(ctx, cx - 16, y - 4, 32, 12, hair);
  rect(ctx, cx - 18, y, 4, 18, hair);
  rect(ctx, cx + 14, y, 4, 18, hair);
  rect(ctx, cx - 14, y - 6, 28, 4, hair);

  // eyes
  rect(ctx, cx - 10, y + 9, 5, 5, '#1A1A2E');
  rect(ctx, cx + 5, y + 9, 5, 5, '#1A1A2E');
  rect(ctx, cx - 8, y + 9, 2, 2, '#FFFFFF');
  rect(ctx, cx + 7, y + 9, 2, 2, '#FFFFFF');

  // mouth
  if (status === 'done') {
    rect(ctx, cx - 7, y + 18, 14, 4, '#C0392B');
    rect(ctx, cx - 5, y + 19, 10, 3, '#E74C3C');
  } else {
    rect(ctx, cx - 5, y + 18, 10, 3, '#C0392B');
  }

  // floating emoji badge
  ctx.font = '16px serif';
  ctx.textAlign = 'center';
  ctx.fillText(cfg.emoji, cx, y - 14 + Math.sin(frame * 0.06) * 2.5);

  // ── name tag ──
  const tagY = 128, tagW = 138, tagH = 28;
  bubble(ctx, cx, tagY, tagW, tagH, 4, '#12122A', color);
  const dot = status === 'working' ? '●' : status === 'done' ? '✓' : '○';
  const dc = status === 'working' ? '#FFD700' : status === 'done' ? '#44d4a0' : '#555';
  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = dc; ctx.fillText(dot, cx - 44, tagY + 18);
  ctx.fillStyle = color; ctx.fillText(cfg.name, cx + 8, tagY + 18);
  ctx.textAlign = 'left';

  // ── speech bubble ──
  if (status !== 'idle') {
    const bW = 210, bH = 34, bY = 86;
    bubble(ctx, cx, bY, bW, bH, 8, '#FFFFFF', color);
    // tail
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.moveTo(cx - 7, bY + bH); ctx.lineTo(cx + 7, bY + bH); ctx.lineTo(cx, bY + bH + 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 6, bY + bH); ctx.lineTo(cx, bY + bH + 12); ctx.lineTo(cx + 6, bY + bH); ctx.stroke();
    // text
    const trunc = msg.length > 22 ? msg.slice(0, 19) + '…' : msg;
    ctx.font = '11px monospace'; ctx.fillStyle = '#1A1A2E'; ctx.textAlign = 'center';
    ctx.fillText(trunc, cx, bY + 21); ctx.textAlign = 'left';
  }
}

function drawBackground(ctx: CanvasRenderingContext2D) {
  // ── WALL ──
  rect(ctx, 0, 0, W, WALL_H, '#EDE0C8');
  ctx.strokeStyle = '#E0D4BC'; ctx.lineWidth = 1;
  for (let y = 12; y < WALL_H - 14; y += 15) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  // baseboard
  rect(ctx, 0, WALL_H - 14, W, 14, '#C8A870');
  rect(ctx, 0, WALL_H - 5, W, 5, '#B89050');

  // ── WHITEBOARD ──
  rect(ctx, 22, 12, 175, 96, '#2C3E50');
  rect(ctx, 26, 16, 167, 88, '#F5F5F0');
  ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#2471A3';
  ctx.fillText('YouTube Shorts', 42, 36);
  ctx.font = '10px monospace'; ctx.fillStyle = '#E74C3C';
  ctx.fillText('🤖  Agent Office', 48, 52);
  ctx.strokeStyle = '#27AE60'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(38, 95); ctx.lineTo(68, 80); ctx.lineTo(100, 76); ctx.lineTo(140, 58); ctx.lineTo(180, 44); ctx.stroke();
  ctx.strokeStyle = '#BDC3C7'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(34, 98); ctx.lineTo(188, 98); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(34, 60); ctx.lineTo(34, 100); ctx.stroke();

  // ── CLOCK ──
  ctx.fillStyle = '#F5F5F0'; ctx.beginPath(); ctx.arc(228, 32, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#34495E'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.strokeStyle = '#2C3E50'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(228, 32); ctx.lineTo(228, 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(228, 32); ctx.lineTo(242, 38); ctx.stroke();
  ctx.fillStyle = '#E74C3C'; ctx.beginPath(); ctx.arc(228, 32, 3, 0, Math.PI * 2); ctx.fill();

  // ── PLANT 1 ──
  plant(ctx, 296, 18, 100);

  // ── TV ──
  rect(ctx, 344, 6, 206, 108, '#1A1A2E');
  rect(ctx, 349, 11, 196, 96, '#0D0D1A');
  ctx.fillStyle = '#00FF8866'; ctx.fillRect(350, 12, 194, 94);
  ctx.font = 'bold 12px monospace'; ctx.fillStyle = '#00FF88';
  ctx.fillText('📊  LIVE MONITOR', 365, 34);
  ctx.font = '10px monospace'; ctx.fillStyle = '#FFD700';
  ctx.fillText('Today Uploads: 5', 358, 54);
  ctx.fillStyle = '#7c6fff'; ctx.fillText('Views: 1,247', 358, 70);
  ctx.fillStyle = '#44d4a0'; ctx.fillText('Revenue: ₩3,200', 358, 86);
  ctx.fillStyle = '#ff6b9d'; ctx.fillText('Subscribers: +12', 358, 102);
  // TV stand
  rect(ctx, 430, 114, 40, 10, '#333');
  rect(ctx, 416, 123, 68, 5, '#444');

  // ── PLANT 2 ──
  plant(ctx, 584, 24, 94);

  // ── BOOKSHELF ──
  rect(ctx, 644, 4, 145, 126, '#6B4226');
  const shelfColors = [['#E74C3C','#3498DB','#F39C12','#2ECC71','#9B59B6'],['#E67E22','#1ABC9C','#E91E63','#3F51B5','#FF5722'],['#8BC34A','#FF9800','#607D8B','#795548','#9C27B0']];
  [4, 46, 88].forEach((sy, si) => {
    rect(ctx, 648, 4 + sy, 137, 40, '#8B5E3C');
    let bx = 652;
    shelfColors[si].forEach(bc => {
      const bw = 18 + Math.floor(Math.sin(bx) * 4);
      rect(ctx, bx, 4 + sy + 4, bw, 30, bc);
      rect(ctx, bx + 1, 4 + sy + 6, 4, 24, '#FFFFFF22');
      bx += bw + 3;
    });
  });

  // ── WATER COOLER ──
  rect(ctx, 826, 38, 38, 72, '#BDC3C7');
  rect(ctx, 826, 38, 38, 55, '#AEB6BF');
  rect(ctx, 830, 42, 30, 48, '#85C1E9');
  rect(ctx, 830, 42, 30, 22, '#5DADE2');
  rect(ctx, 835, 106, 28, 6, '#BDC3C7');
  rect(ctx, 822, 108, 42, 5, '#A0A8AA');

  // ── FLOOR ──
  rect(ctx, 0, WALL_H, W, H - WALL_H, '#C4A46B');
  ctx.strokeStyle = '#B89050'; ctx.lineWidth = 1;
  for (let gy = WALL_H + 22; gy < H; gy += 24) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.04)'; ctx.lineWidth = 2;
  ctx.setLineDash([10, 50]);
  for (let gx = 60; gx < W; gx += 110) {
    ctx.beginPath(); ctx.moveTo(gx, WALL_H); ctx.lineTo(gx + 20, H); ctx.stroke();
  }
  ctx.setLineDash([]);

  // ── LOUNGE ──
  rect(ctx, 570, 360, 306, 128, '#7D5A9A');
  rect(ctx, 575, 365, 296, 118, '#6A4C87');
  ctx.strokeStyle = '#9B6AC8'; ctx.lineWidth = 2; ctx.strokeRect(582, 372, 282, 104);
  sofa(ctx, 583, 376, '#6C3483');
  sofa(ctx, 735, 376, '#6C3483');
  // coffee table
  rect(ctx, 662, 402, 64, 48, '#D5D8DC');
  rect(ctx, 664, 404, 60, 44, '#C8CDD0');
  [[662,446],[720,446],[662,404],[720,404]].forEach(([lx, ly]) => rect(ctx, lx, ly, 4, 7, '#A9B7B7'));
  rect(ctx, 688, 415, 14, 12, '#A04000'); rect(ctx, 689, 414, 12, 3, '#C05000');
}

// ── React Component ───────────────────────────────────────────────────────────

export default function AgentOfficePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const frameRef = useRef(0);
  const rafRef = useRef(0);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const [connected, setConnected] = useState(false);
  const [agents, setAgents] = useState<Record<AgentRole, AgentState>>({
    content:      { status: 'idle', message: '대기 중...', logs: [] },
    production:   { status: 'idle', message: '대기 중...', logs: [] },
    monetization: { status: 'idle', message: '대기 중...', logs: [] },
  });
  const agentsRef = useRef(agents);
  agentsRef.current = agents;

  // pre-render static background once
  useEffect(() => {
    const bg = document.createElement('canvas');
    bg.width = W; bg.height = H;
    const ctx = bg.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    drawBackground(ctx);
    bgRef.current = bg;
  }, []);

  // animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const loop = () => {
      frameRef.current++;
      ctx.clearRect(0, 0, W, H);
      if (bgRef.current) ctx.drawImage(bgRef.current, 0, 0);

      const cur = agentsRef.current;
      AGENTS.forEach(cfg => {
        const state = cur[cfg.role];
        drawDesk(ctx, cfg.cx, cfg.color);
        drawCharacter(ctx, cfg.cx, cfg, state.status, state.message, frameRef.current);
      });

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  // WebSocket
  useEffect(() => {
    const apiBase = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace('/api', '');
    const socket = io(`${apiBase}/agents`, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('agent:event', (e: AgentEvent) => {
      setAgents(prev => ({
        ...prev,
        [e.agent]: {
          status: e.status,
          message: e.message,
          logs: [...prev[e.agent].logs.slice(-29), `${new Date(e.timestamp).toLocaleTimeString('ko-KR')} ${e.message}`],
        },
      }));
    });
    return () => { socket.disconnect(); };
  }, []);

  const triggerPipeline = async () => {
    const base = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace('/api', '');
    await fetch(`${base}/scheduler/trigger`, { method: 'POST' });
  };

  return (
    <div style={{ background: '#0d0d1a', minHeight: '100vh', padding: 24, fontFamily: 'monospace', color: '#fff' }}>
      {/* header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: 2 }}>🏢 AGENT OFFICE</div>
          <div style={{ fontSize: 11, marginTop: 3 }}>
            {connected
              ? <span style={{ color: '#44d4a0' }}>● LIVE 연결됨</span>
              : <span style={{ color: '#ff4d4d' }}>● 연결 중...</span>}
          </div>
        </div>
        <button onClick={triggerPipeline} style={{
          background: 'transparent', border: '2px solid #7c6fff', color: '#7c6fff',
          padding: '8px 18px', fontFamily: 'monospace', fontSize: 12, cursor: 'pointer', letterSpacing: 1,
        }}>
          ▶ 파이프라인 실행
        </button>
      </div>

      {/* canvas */}
      <canvas ref={canvasRef} width={W} height={H}
        style={{ width: '100%', height: 'auto', display: 'block', imageRendering: 'pixelated', border: '2px solid #222' }} />

      {/* log panels */}
      <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
        {AGENTS.map(cfg => {
          const state = agents[cfg.role];
          return (
            <div key={cfg.role} style={{ flex: 1, background: '#0a0a18', border: `1px solid ${state.status !== 'idle' ? cfg.color : '#222'}`, padding: 10 }}>
              <div style={{ fontSize: 11, color: cfg.color, marginBottom: 6, fontWeight: 700 }}>{cfg.emoji} {cfg.name}</div>
              <div style={{ maxHeight: 90, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                {state.logs.length === 0
                  ? <span style={{ color: '#444', fontSize: 10 }}>-- 대기 중 --</span>
                  : state.logs.slice(-8).map((l, i) => (
                    <div key={i} style={{ fontSize: 10, color: '#aaa' }}>{l}</div>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
