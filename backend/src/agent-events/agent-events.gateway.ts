import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

export type AgentRole = 'content' | 'production' | 'monetization';

export interface AgentEvent {
  agent: AgentRole;
  status: 'idle' | 'working' | 'done' | 'error';
  message: string;
  category?: string;
  result?: string;
  timestamp: string;
}

@WebSocketGateway({ cors: { origin: '*' }, namespace: '/agents' })
export class AgentEventsGateway {
  @WebSocketServer()
  server: Server;

  emit(agent: AgentRole, status: AgentEvent['status'], message: string, extra?: Pick<AgentEvent, 'category' | 'result'>) {
    const event: AgentEvent = {
      agent,
      status,
      message,
      timestamp: new Date().toISOString(),
      ...extra,
    };
    this.server.emit('agent:event', event);
  }

  idle(agent: AgentRole) {
    this.emit(agent, 'idle', '대기 중...');
  }
}
