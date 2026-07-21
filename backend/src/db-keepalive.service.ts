import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class DbKeepaliveService {
  private readonly logger = new Logger(DbKeepaliveService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('*/4 * * * *')
  async ping() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      this.logger.warn(`DB keepalive ping failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
