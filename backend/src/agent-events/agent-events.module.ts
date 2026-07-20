import { Module } from '@nestjs/common';
import { AgentEventsGateway } from './agent-events.gateway';

@Module({
  providers: [AgentEventsGateway],
  exports: [AgentEventsGateway],
})
export class AgentEventsModule {}
