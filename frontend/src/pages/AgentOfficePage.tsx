import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';

type AgentRole = 'content' | 'production' | 'monetization' | 'analytics' | 'channel';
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
  logs: string[];
}

interface Particle {
  x: number; y: number;
  tx: number; ty: number;
  color: string;
  progress: number;
  speed: number;
  size: number;
}

const W = 900, H = 510, WALL_H = 128;
const DESK_Y = 235;

const PIPELINE = [
  { role: 'content' as AgentRole,      name: '컨텐츠발굴자', label: 'AGENT 1', emoji: '🔍', color: '#7c6fff', shirt: '#5B4FCF', hair: '#2C1810', cx: 122 },
  { role: 'production' as AgentRole,   name: '영상제작자',   label: 'AGENT 2', emoji: '🎬', color: '#ff6b9d', shirt: '#B03070', hair: '#6B3A2A', cx: 400 },
  { role: 'monetization' as AgentRole, name: '수익화연구자', label: 'AGENT 3', emoji: '💰', color: '#44d4a0', shirt: '#207A60', hair: '#1A1A2E', cx: 678 },
];

const SUPPORT = [
  { role: 'analytics' as AgentRole, name: '분석에이전트', label: 'AGENT 4', emoji: '📊', color: '#FFB347', desc: '채널 성과 분석 · 경쟁사 벤치마킹 · Claude 전략 도출', schedule: '매주 일요일 04:00 KST · 온디맨드' },
  { role: 'channel'   as AgentRole, name: '채널관리자',   label: 'AGENT 5', emoji: '🤖', color: '#87CEEB', desc: 'Claude Tool Use 루프 · YouTube API 5종 자율 호출 · 주간 보고서', schedule: '온디맨드 (POST /agent/analyze)' },
];

const YT_CX = 850;

// ── helpers ──────────────────────────────────────────────────────────────────

function r(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
}

function bubble(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, h: number, rad: number, fill: string, stroke?: string) {
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, h, rad);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function plant(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  r(ctx, x - 11, y + h - 22, 23, 22, '#C0704A');
  r(ctx, x - 13, y + h - 25, 27, 5, '#A06038');
  r(ctx, x - 2, y + 15, 4, h - 30, '#4A7C3F');
  const leaves: [number, number, number, number, number][] = [
    [x - 20, y + 18, 26, 15, -0.3], [x - 4, y + 2, 24, 14, 0.2],
    [x - 22, y + 38, 22, 13, -0.5], [x - 2, y + 34, 22, 12, 0.4],
    [x - 8, y + 10, 18, 12, 0],
  ];
  leaves.forEach(([lx, ly, lw, lh, rot]) => {
    ctx.save(); ctx.translate(lx + lw / 2, ly + lh / 2); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2D6A27'; ctx.fill(); ctx.restore();
  });
}

// ── desk ─────────────────────────────────────────────────────────────────────

function drawDesk(ctx: CanvasRenderingContext2D, cx: number, color: string) {
  const dy = DESK_Y, dw = 195, dh = 52, dt = 14, dx = cx - dw / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(dx + 10, dy + dh + dt + 1, dw - 8, 6);
  r(ctx, dx, dy, dw, dh, '#BA8B5C'); r(ctx, dx, dy, dw, 5, '#D4A06C'); r(ctx, dx, dy, 5, dh, '#CCA070');
  r(ctx, dx, dy + dh, dw, dt, '#8B5E3C'); r(ctx, dx, dy + dh, dw, 3, '#A07040');
  r(ctx, dx + 10, dy + dh + dt, 12, 22, '#7A5235'); r(ctx, dx + dw - 22, dy + dh + dt, 12, 22, '#7A5235');
  // monitor
  r(ctx, cx - 9, dy - 14, 18, 14, '#2D3436'); r(ctx, cx - 4, dy - 55, 8, 43, '#2D3436');
  r(ctx, cx - 32, dy - 97, 64, 46, '#1E272E'); r(ctx, cx - 28, dy - 93, 56, 38, '#0A0E13');
  ctx.fillStyle = color + '33'; ctx.fillRect(cx - 27, dy - 92, 54, 36);
  // keyboard
  r(ctx, cx - 40, dy + 8, 80, 24, '#2D3436');
  ctx.fillStyle = '#4A5568';
  for (let ki = 0; ki < 7; ki++) for (let kj = 0; kj < 3; kj++)
    ctx.fillRect(cx - 37 + ki * 11, dy + 11 + kj * 7, 9, 5);
  ctx.fillStyle = '#2D3436'; ctx.beginPath(); ctx.ellipse(cx + 52, dy + 19, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
  r(ctx, cx + 47, dy + 10, 10, 3, '#4A5568');
  r(ctx, dx + 12, dy + 6, 50, 36, '#FFFFFF'); r(ctx, dx + 16, dy + 3, 50, 36, '#ECF0F1');
  ctx.fillStyle = '#BDC3C7'; [11, 17, 23, 29].forEach(py => ctx.fillRect(dx + 20, dy + py, 36, 1));
}

// ── per-agent work effect ─────────────────────────────────────────────────────

function drawWorkEffect(ctx: CanvasRenderingContext2D, cx: number, role: AgentRole, status: AgentStatus, frame: number) {
  if (status === 'idle') return;
  const dy = DESK_Y;

  if (role === 'content') {
    // scrolling community text on monitor
    ctx.save(); ctx.rect(cx - 27, dy - 92, 54, 36); ctx.clip();
    ctx.font = '6px monospace';
    const sites = ['에펨코리아', 'DC인사이드', '보배드림', '네이트판', '루리웹', '클리앙'];
    sites.forEach((s, i) => {
      const fy = dy - 92 + ((frame * 0.4 + i * 10) % 60);
      ctx.fillStyle = status === 'working' ? `rgba(124,111,255,${0.5 + i * 0.08})` : '#7c6fff44';
      ctx.fillText(s, cx - 25, fy);
    });
    ctx.restore();
    // wifi rings when working
    if (status === 'working') {
      for (let ri = 0; ri < 3; ri++) {
        const phase = ((frame * 0.045 + ri * 0.33) % 1);
        ctx.strokeStyle = `rgba(124,111,255,${(1 - phase) * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx + 15, dy - 115, 8 + phase * 22, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
    }
  }

  if (role === 'production') {
    if (status === 'working') {
      // equalizer bars
      for (let i = 0; i < 9; i++) {
        const bh = 3 + Math.abs(Math.sin(frame * 0.13 + i * 0.9)) * 18;
        ctx.fillStyle = `rgba(255,107,157,${0.5 + Math.abs(Math.sin(frame * 0.08 + i)) * 0.5})`;
        ctx.fillRect(cx - 40 + i * 9, dy - 4 - bh, 7, bh);
      }
      // monitor glow lines
      ctx.fillStyle = '#ff6b9d'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
      const labels = ['TTS', 'MIX', 'MP4'];
      labels.forEach((l, i) => {
        const flash = (frame + i * 20) % 60 < 30;
        ctx.fillStyle = flash ? '#ff6b9d' : '#ff6b9d44';
        ctx.fillText(l, cx - 18 + i * 18, dy - 66);
      });
      ctx.textAlign = 'left';
    }
    if (status === 'done') {
      // checkmark on monitor
      ctx.fillStyle = '#ff6b9d55'; ctx.fillRect(cx - 27, dy - 92, 54, 36);
      ctx.font = '20px serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ff6b9d'; ctx.fillText('✓', cx, dy - 68); ctx.textAlign = 'left';
    }
  }

  if (role === 'monetization') {
    if (status === 'working') {
      // upload progress bar
      const prog = (Math.sin(frame * 0.022) + 1) / 2;
      r(ctx, cx - 40, dy - 14, 80, 7, '#0A1A0A');
      r(ctx, cx - 40, dy - 14, 80 * prog, 7, '#44d4a0');
      ctx.fillStyle = '#44d4a0'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(prog * 100)}%`, cx, dy - 18); ctx.textAlign = 'left';
      // YouTube icon on monitor
      ctx.fillStyle = '#FF000066'; ctx.fillRect(cx - 20, dy - 90, 40, 28);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath();
      ctx.moveTo(cx - 6, dy - 84); ctx.lineTo(cx - 6, dy - 68); ctx.lineTo(cx + 14, dy - 76);
      ctx.closePath(); ctx.fill();
    }
    if (status === 'done') {
      // coin particles
      for (let i = 0; i < 6; i++) {
        const t = ((frame * 0.025 + i * 0.17) % 1);
        const sx = cx - 35 + i * 14 + Math.sin(t * 8 + i) * 4;
        const sy = dy - 10 - t * 55;
        ctx.fillStyle = `rgba(68,212,160,${1 - t})`; ctx.font = '11px serif';
        ctx.textAlign = 'center'; ctx.fillText('₩', sx, sy); ctx.textAlign = 'left';
      }
    }
  }
}

// ── connector + particles ─────────────────────────────────────────────────────

function drawConnector(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, active: boolean, frame: number) {
  ctx.strokeStyle = active ? '#ffffff33' : '#ffffff15';
  ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = active ? '#ffffff55' : '#ffffff22';
  ctx.beginPath(); ctx.moveTo(x2, y); ctx.lineTo(x2 - 9, y - 5); ctx.lineTo(x2 - 9, y + 5); ctx.closePath(); ctx.fill();
  if (active) {
    const t = (frame * 0.022) % 1;
    ctx.fillStyle = '#ffffffaa';
    ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * t, y, 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawYouTubeZone(ctx: CanvasRenderingContext2D, cx: number, active: boolean, frame: number) {
  r(ctx, cx - 38, 236, 76, 58, '#0F0F0F');
  r(ctx, cx - 32, 244, 64, 42, active ? '#FF0000' : '#880000');
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath();
  ctx.moveTo(cx - 12, 254); ctx.lineTo(cx - 12, 278); ctx.lineTo(cx + 20, 266); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 8px monospace'; ctx.fillStyle = active ? '#FF4444' : '#666';
  ctx.textAlign = 'center'; ctx.fillText('YouTube', cx, 308); ctx.fillText('Upload', cx, 318); ctx.textAlign = 'left';
  if (active) {
    const t = (frame * 0.025) % 1;
    ctx.strokeStyle = `rgba(255,0,0,${1 - t})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, 265, 28 + t * 22, 0, Math.PI * 2); ctx.stroke();
  }
}

// ── character ─────────────────────────────────────────────────────────────────

function drawCharacter(ctx: CanvasRenderingContext2D, cx: number, cfg: typeof PIPELINE[0], status: AgentStatus, msg: string, frame: number) {
  const base = 180;
  const bob = status === 'working' ? Math.sin(frame * 0.12) * 2.5 : 0;
  const y = base + bob;
  const { shirt, hair, color } = cfg;
  const skin = '#FDBCB4';

  ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(cx, 238, 20, 5, 0, 0, Math.PI * 2); ctx.fill();

  r(ctx, cx - 18, y + 32, 36, 24, shirt);
  r(ctx, cx - 22, y + 30, 9, 16, shirt); r(ctx, cx + 13, y + 30, 9, 16, shirt);
  r(ctx, cx - 6, y + 32, 12, 7, '#FFFFFF');

  if (status === 'working') {
    const ab = Math.sin(frame * 0.18) * 4;
    r(ctx, cx - 34, y + 32, 14, 18, shirt); r(ctx, cx + 20, y + 32, 14, 18, shirt);
    r(ctx, cx - 36, y + 48 + ab, 14, 9, skin); r(ctx, cx + 22, y + 48 - ab, 14, 9, skin);
  } else if (status === 'done') {
    const ab = Math.sin(frame * 0.1) * 6;
    ctx.save(); ctx.translate(cx - 22, y + 34); ctx.rotate((-55 + ab) * Math.PI / 180);
    r(ctx, 0, 0, 13, 22, shirt); ctx.restore();
    ctx.save(); ctx.translate(cx + 22, y + 34); ctx.rotate((55 - ab) * Math.PI / 180);
    r(ctx, -13, 0, 13, 22, shirt); ctx.restore();
    r(ctx, cx - 34, y + 10, 13, 9, skin); r(ctx, cx + 21, y + 10, 13, 9, skin);
  } else {
    r(ctx, cx - 30, y + 34, 13, 20, shirt); r(ctx, cx + 17, y + 34, 13, 20, shirt);
    r(ctx, cx - 32, y + 52, 13, 9, skin); r(ctx, cx + 19, y + 52, 13, 9, skin);
  }

  r(ctx, cx - 5, y + 24, 10, 10, skin);
  r(ctx, cx - 16, y + 2, 32, 24, skin); r(ctx, cx - 14, y, 28, 6, skin); r(ctx, cx - 18, y + 6, 36, 14, skin);
  r(ctx, cx - 16, y - 4, 32, 12, hair); r(ctx, cx - 18, y, 4, 18, hair); r(ctx, cx + 14, y, 4, 18, hair); r(ctx, cx - 14, y - 6, 28, 4, hair);

  const blink = frame % 140 < 4;
  r(ctx, cx - 10, y + 9, 5, blink ? 1 : 5, '#1A1A2E'); r(ctx, cx + 5, y + 9, 5, blink ? 1 : 5, '#1A1A2E');
  if (!blink) { r(ctx, cx - 8, y + 9, 2, 2, '#FFFFFF'); r(ctx, cx + 7, y + 9, 2, 2, '#FFFFFF'); }

  if (status === 'done') {
    r(ctx, cx - 7, y + 18, 14, 4, '#C0392B'); r(ctx, cx - 5, y + 19, 10, 3, '#E74C3C');
  } else if (status === 'working') {
    r(ctx, cx - 4, y + 18, 8, 5, '#C0392B'); r(ctx, cx - 3, y + 19, 6, 3, '#8B0000');
  } else {
    r(ctx, cx - 5, y + 18, 10, 3, '#C0392B');
  }

  // floating emoji
  ctx.font = '15px serif'; ctx.textAlign = 'center';
  ctx.fillText(cfg.emoji, cx, y - 13 + Math.sin(frame * 0.06) * 2.5);

  // name tag
  const tagW = 156, tagH = 30, tagY = 126;
  bubble(ctx, cx, tagY, tagW, tagH, 4, '#12122A', color);
  const dot = status === 'working' ? '●' : status === 'done' ? '✓' : status === 'error' ? '✕' : '○';
  const dc = status === 'working' ? '#FFD700' : status === 'done' ? '#44d4a0' : status === 'error' ? '#ff4444' : '#555';
  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = dc; ctx.fillText(dot, cx - 52, tagY + 19);
  ctx.fillStyle = color; ctx.fillText(cfg.label, cx - 36, tagY + 19);
  ctx.fillStyle = '#aaa'; ctx.font = '9px monospace';
  ctx.fillText(cfg.name, cx + 4, tagY + 19);
  ctx.textAlign = 'left';

  // speech bubble
  if (status !== 'idle') {
    const bW = 222, bH = 36, bY = 82;
    bubble(ctx, cx, bY, bW, bH, 8, '#FFFFFF', color);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.moveTo(cx - 7, bY + bH); ctx.lineTo(cx + 7, bY + bH); ctx.lineTo(cx, bY + bH + 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 6, bY + bH); ctx.lineTo(cx, bY + bH + 11); ctx.lineTo(cx + 6, bY + bH); ctx.stroke();
    const trunc = msg.length > 24 ? msg.slice(0, 21) + '…' : msg;
    ctx.font = '11px monospace'; ctx.fillStyle = '#1A1A2E'; ctx.textAlign = 'center';
    ctx.fillText(trunc, cx, bY + 22); ctx.textAlign = 'left';
  }
}

// ── background (pre-rendered once) ───────────────────────────────────────────

function drawBackground(ctx: CanvasRenderingContext2D) {
  r(ctx, 0, 0, W, WALL_H, '#EDE0C8');
  ctx.strokeStyle = '#E0D4BC'; ctx.lineWidth = 1;
  for (let y = 12; y < WALL_H - 14; y += 15) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  r(ctx, 0, WALL_H - 14, W, 14, '#C8A870'); r(ctx, 0, WALL_H - 5, W, 5, '#B89050');

  // whiteboard
  r(ctx, 22, 12, 160, 96, '#2C3E50'); r(ctx, 26, 16, 152, 88, '#F5F5F0');
  ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#2471A3'; ctx.fillText('YouTube Shorts', 40, 36);
  ctx.font = '10px monospace'; ctx.fillStyle = '#E74C3C'; ctx.fillText('🤖 Agent Office', 46, 52);
  ctx.strokeStyle = '#27AE60'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(34, 95); ctx.lineTo(62, 80); ctx.lineTo(94, 74); ctx.lineTo(132, 58); ctx.lineTo(168, 42); ctx.stroke();
  ctx.strokeStyle = '#BDC3C7'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(32, 98); ctx.lineTo(172, 98); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(32, 60); ctx.lineTo(32, 100); ctx.stroke();

  // clock
  ctx.fillStyle = '#F5F5F0'; ctx.beginPath(); ctx.arc(214, 32, 22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#34495E'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#2C3E50'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(214, 32); ctx.lineTo(214, 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(214, 32); ctx.lineTo(227, 38); ctx.stroke();
  ctx.fillStyle = '#E74C3C'; ctx.beginPath(); ctx.arc(214, 32, 3, 0, Math.PI * 2); ctx.fill();

  plant(ctx, 272, 18, 100);

  // info TV
  r(ctx, 326, 6, 196, 108, '#1A1A2E'); r(ctx, 330, 10, 188, 96, '#0D0D1A');
  ctx.fillStyle = '#00FF8822'; ctx.fillRect(331, 11, 186, 94);
  ctx.font = 'bold 10px monospace'; ctx.fillStyle = '#00FF88'; ctx.fillText('⚡ SYSTEM STATUS', 346, 28);
  ctx.font = '9px monospace';
  ctx.fillStyle = '#7c6fff'; ctx.fillText('Backend  fly.io nrt • prod', 342, 44);
  ctx.fillStyle = '#FFD700'; ctx.fillText('Cron  01/03/11/13:00 UTC', 342, 58);
  ctx.fillStyle = '#ff6b9d'; ctx.fillText('TTS  ElevenLabs → GCloud → edge', 342, 72);
  ctx.fillStyle = '#44d4a0'; ctx.fillText('BGM  Kevin MacLeod CC0', 342, 86);
  ctx.fillStyle = '#87CEEB'; ctx.fillText('DB   Fly Postgres • Prisma 7', 342, 100);
  r(ctx, 406, 114, 36, 10, '#333'); r(ctx, 394, 123, 60, 5, '#444');

  plant(ctx, 552, 20, 95);

  // bookshelf
  r(ctx, 610, 4, 140, 122, '#6B4226');
  const shelfColors = [['#E74C3C','#3498DB','#F39C12','#2ECC71','#9B59B6'],['#E67E22','#1ABC9C','#E91E63','#3F51B5','#FF5722'],['#8BC34A','#FF9800','#607D8B','#795548','#9C27B0']];
  [4, 44, 84].forEach((sy, si) => {
    r(ctx, 614, 4 + sy, 132, 38, '#8B5E3C');
    let bx = 618;
    shelfColors[si].forEach(bc => {
      const bw = 17 + Math.floor(Math.sin(bx) * 3);
      r(ctx, bx, 4 + sy + 4, bw, 28, bc); r(ctx, bx + 1, 4 + sy + 5, 4, 22, '#FFFFFF22');
      bx += bw + 3;
    });
  });

  // water cooler
  r(ctx, 796, 38, 36, 70, '#BDC3C7'); r(ctx, 800, 42, 28, 46, '#85C1E9');
  r(ctx, 800, 42, 28, 20, '#5DADE2'); r(ctx, 804, 104, 24, 6, '#BDC3C7'); r(ctx, 792, 108, 40, 5, '#A0A8AA');

  // floor
  r(ctx, 0, WALL_H, W, H - WALL_H, '#C4A46B');
  ctx.strokeStyle = '#B89050'; ctx.lineWidth = 1;
  for (let gy = WALL_H + 22; gy < H; gy += 24) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(0,0,0,0.03)'; ctx.lineWidth = 2; ctx.setLineDash([10, 50]);
  for (let gx = 60; gx < W; gx += 108) { ctx.beginPath(); ctx.moveTo(gx, WALL_H); ctx.lineTo(gx + 20, H); ctx.stroke(); }
  ctx.setLineDash([]);

  // pipeline label strip
  r(ctx, 0, WALL_H, W, 18, 'rgba(0,0,0,0.18)');
  ctx.font = 'bold 9px monospace'; ctx.fillStyle = '#ffffff55'; ctx.textAlign = 'center';
  ctx.fillText('◀  CONTENT  →  PRODUCTION  →  MONETIZATION  →  YOUTUBE  ▶', W / 2, WALL_H + 12);
  ctx.textAlign = 'left';

  // lounge area (right side bottom)
  r(ctx, 0, 400, W, H - 400, '#BF9A62');
}

// ── main component ────────────────────────────────────────────────────────────

export default function AgentOfficePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(0);
  const rafRef = useRef(0);
  const agentsRef = useRef<Record<string, AgentState>>({});
  const particlesRef = useRef<Particle[]>([]);
  const socketRef = useRef<Socket | null>(null);

  const [connected, setConnected] = useState(false);
  const [agents, setAgents] = useState<Record<string, AgentState>>(() => {
    const init: Record<string, AgentState> = {};
    [...PIPELINE, ...SUPPORT].forEach(a => { init[a.role] = { status: 'idle', message: '대기 중...', logs: [] }; });
    return init;
  });

  agentsRef.current = agents;

  // pre-render background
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
      const f = frameRef.current;
      ctx.clearRect(0, 0, W, H);
      if (bgRef.current) ctx.drawImage(bgRef.current, 0, 0);

      const cur = agentsRef.current;

      // connectors
      const c12active = cur['content']?.status === 'working' || cur['production']?.status !== 'idle';
      const c23active = cur['production']?.status === 'working' || cur['monetization']?.status !== 'idle';
      const c3ytactive = cur['monetization']?.status === 'working' || cur['monetization']?.status === 'done';

      // agent 1 right edge ≈ 122+97=219, agent 2 left ≈ 400-97=303
      drawConnector(ctx, 219, 301, 258, c12active, f);
      // agent 2 right ≈ 400+97=497, agent 3 left ≈ 678-97=581
      drawConnector(ctx, 497, 579, 258, c23active, f);
      // agent 3 right ≈ 678+97=775, YT left ≈ 812
      drawConnector(ctx, 775, 812, 266, c3ytactive, f);

      // desks + effects + characters
      PIPELINE.forEach(cfg => {
        const state = cur[cfg.role] ?? { status: 'idle', message: '대기 중...' };
        drawDesk(ctx, cfg.cx, cfg.color);
        drawWorkEffect(ctx, cfg.cx, cfg.role, state.status as AgentStatus, f);
        drawCharacter(ctx, cfg.cx, cfg, state.status as AgentStatus, state.message, f);
      });

      // YouTube zone
      drawYouTubeZone(ctx, YT_CX, c3ytactive, f);

      // particles
      particlesRef.current = particlesRef.current.filter(p => p.progress < 1.3);
      particlesRef.current.forEach(p => {
        p.progress += p.speed;
        if (p.progress > 0 && p.progress <= 1) {
          const t = p.progress;
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const px = p.x + (p.tx - p.x) * ease;
          const py = p.y + (p.ty - p.y) * ease - Math.sin(t * Math.PI) * 28;
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(px, py, p.size, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = p.color + '55';
          ctx.beginPath(); ctx.arc(px, py, p.size + 3, 0, Math.PI * 2); ctx.fill();
        }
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
          category: e.category ?? prev[e.agent]?.category,
          logs: [...(prev[e.agent]?.logs ?? []).slice(-29),
            `${new Date(e.timestamp).toLocaleTimeString('ko-KR')} ${e.message}`],
        },
      }));

      // spawn particles when agent finishes → send to next
      if (e.status === 'done') {
        const idx = PIPELINE.findIndex(a => a.role === e.agent);
        if (idx >= 0) {
          const from = PIPELINE[idx];
          const toX = idx < PIPELINE.length - 1 ? PIPELINE[idx + 1].cx - 97 : YT_CX - 38;
          for (let i = 0; i < 10; i++) {
            particlesRef.current.push({
              x: from.cx + 97, y: DESK_Y - 10 + Math.random() * 20,
              tx: toX, ty: DESK_Y - 10 + Math.random() * 20,
              color: from.color, progress: -Math.random() * 0.4,
              speed: 0.007 + Math.random() * 0.005, size: 3 + Math.random() * 3,
            });
          }
        }
      }
    });
    return () => { socket.disconnect(); };
  }, []);

  const triggerPipeline = async () => {
    const base = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace('/api', '');
    await fetch(`${base}/scheduler/trigger`, { method: 'POST' });
  };

  const pipelineStep = [...PIPELINE].reverse().findIndex(a => agents[a.role]?.status !== 'idle');
  const pipelineStepIdx = pipelineStep === -1 ? -1 : PIPELINE.length - 1 - pipelineStep;

  return (
    <div style={{ background: '#0d0d1a', minHeight: '100vh', padding: '20px 24px', fontFamily: 'monospace', color: '#fff' }}>

      {/* header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 2 }}>🏢 AGENT OFFICE</div>
          <div style={{ fontSize: 11, marginTop: 3, color: '#666' }}>YouTube Shorts 자동화 파이프라인 실시간 모니터</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 11 }}>
            {connected ? <span style={{ color: '#44d4a0' }}>● LIVE 연결됨</span> : <span style={{ color: '#ff4d4d' }}>● 연결 중...</span>}
          </span>
          <button onClick={triggerPipeline} style={{
            background: 'transparent', border: '2px solid #7c6fff', color: '#7c6fff',
            padding: '7px 16px', fontFamily: 'monospace', fontSize: 12, cursor: 'pointer', letterSpacing: 1,
          }}>▶ 파이프라인 실행</button>
        </div>
      </div>

      {/* pipeline stage indicator */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 10, alignItems: 'center' }}>
        {PIPELINE.map((a, i) => {
          const st = agents[a.role]?.status ?? 'idle';
          const isActive = st === 'working';
          const isDone = st === 'done';
          return (
            <div key={a.role} style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{
                padding: '4px 14px', fontSize: 10, letterSpacing: 1, fontWeight: 700,
                background: isActive ? a.color + '33' : isDone ? a.color + '22' : '#111',
                border: `1px solid ${isActive ? a.color : isDone ? a.color + '88' : '#333'}`,
                color: isActive ? a.color : isDone ? a.color + 'cc' : '#555',
                transition: 'all 0.3s',
              }}>
                {isDone ? '✓ ' : isActive ? '⚡ ' : ''}{a.label} {a.name}
                {agents[a.role]?.category && isActive && <span style={{ color: '#ffffff88', marginLeft: 6 }}>· {agents[a.role]?.category}</span>}
              </div>
              {i < PIPELINE.length - 1 && (
                <div style={{ padding: '0 6px', color: pipelineStepIdx >= i ? '#ffffff44' : '#222', fontSize: 14 }}>→</div>
              )}
            </div>
          );
        })}
        <div style={{ padding: '0 6px', color: agents['monetization']?.status === 'done' ? '#FF444488' : '#222', fontSize: 14 }}>→</div>
        <div style={{
          padding: '4px 14px', fontSize: 10, letterSpacing: 1, fontWeight: 700,
          background: agents['monetization']?.status === 'done' ? '#FF000022' : '#111',
          border: `1px solid ${agents['monetization']?.status === 'done' ? '#FF444488' : '#333'}`,
          color: agents['monetization']?.status === 'done' ? '#FF6666' : '#555',
        }}>▶ YouTube Upload</div>
      </div>

      {/* canvas */}
      <canvas ref={canvasRef} width={W} height={H}
        style={{ width: '100%', height: 'auto', display: 'block', imageRendering: 'pixelated', border: '1px solid #222' }} />

      {/* support agents */}
      <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
        {SUPPORT.map(sa => {
          const st = agents[sa.role]?.status ?? 'idle';
          return (
            <div key={sa.role} style={{
              flex: 1, padding: '12px 16px',
              background: st !== 'idle' ? sa.color + '11' : '#0a0a18',
              border: `1px solid ${st !== 'idle' ? sa.color + '66' : '#222'}`,
              transition: 'all 0.3s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 16 }}>{sa.emoji}</span>
                <div>
                  <span style={{ color: sa.color, fontWeight: 700, fontSize: 11 }}>{sa.label} — {sa.name}</span>
                  <div style={{ color: '#555', fontSize: 9, marginTop: 1 }}>{sa.schedule}</div>
                </div>
                <div style={{ marginLeft: 'auto', fontSize: 10 }}>
                  {st === 'working' && <span style={{ color: '#FFD700' }}>● 작동 중</span>}
                  {st === 'done' && <span style={{ color: '#44d4a0' }}>✓ 완료</span>}
                  {st === 'idle' && <span style={{ color: '#555' }}>○ 대기</span>}
                </div>
              </div>
              <div style={{ color: '#888', fontSize: 10, marginBottom: 8 }}>{sa.desc}</div>
              {agents[sa.role]?.message && st !== 'idle' && (
                <div style={{ color: sa.color + 'cc', fontSize: 10, padding: '4px 8px', background: sa.color + '11', borderLeft: `2px solid ${sa.color}` }}>
                  {agents[sa.role].message}
                </div>
              )}
              <div style={{ maxHeight: 60, overflowY: 'auto', marginTop: 6 }}>
                {(agents[sa.role]?.logs ?? []).slice(-4).map((l, i) => (
                  <div key={i} style={{ fontSize: 9, color: '#555' }}>{l}</div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* pipeline agent log panels */}
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        {PIPELINE.map(cfg => {
          const state = agents[cfg.role];
          return (
            <div key={cfg.role} style={{
              flex: 1, background: '#0a0a18',
              border: `1px solid ${state?.status !== 'idle' ? cfg.color + '66' : '#1a1a2e'}`,
              padding: 10, transition: 'border-color 0.3s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <span style={{ fontSize: 13 }}>{cfg.emoji}</span>
                <span style={{ color: cfg.color, fontSize: 10, fontWeight: 700 }}>{cfg.label} {cfg.name}</span>
                {state?.category && (
                  <span style={{ fontSize: 9, color: '#ffffff55', padding: '1px 6px', background: cfg.color + '22', marginLeft: 'auto' }}>
                    {state.category}
                  </span>
                )}
              </div>
              <div style={{ maxHeight: 80, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                {!state?.logs?.length
                  ? <span style={{ color: '#333', fontSize: 9 }}>-- 대기 중 --</span>
                  : state.logs.slice(-7).map((l, i) => (
                    <div key={i} style={{ fontSize: 9, color: '#666' }}>{l}</div>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
