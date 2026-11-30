import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Upload, UploadStatus, Prisma } from '@prisma/client';

export type CreateUploadDto = {
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
  scheduledAt: Date;
  channel?: string;
};

export type UpdateUploadDto = Partial<{
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
  audioPath: string;
  videoPath: string;
  youtubeId: string;
  youtubeUrl: string;
  errorMessage: string;
  uploadedAt: Date;
  sourceUrl: string;
  visualStyle: string;
  voice: string;
}>;

@Injectable()
export class UploadsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUploadDto): Promise<Upload> {
    return this.prisma.upload.create({ data: dto });
  }

  async updateStatus(id: string, status: UploadStatus, extra?: UpdateUploadDto): Promise<Upload> {
    return this.prisma.upload.update({
      where: { id },
      data: { status, ...extra },
    });
  }

  // channel 미지정 = 전체 (기존 호출부 호환). 채널별 화면·분석은 channel 지정
  async findAll(params?: { skip?: number; take?: number; channel?: string }): Promise<Upload[]> {
    return this.prisma.upload.findMany({
      where: params?.channel ? { channel: params.channel } : undefined,
      orderBy: { createdAt: 'desc' },
      skip: params?.skip,
      take: params?.take ?? 20,
    });
  }

  // YouTube에서 지운 영상의 DB 행을 DELETED로 (중복 소재 방지 기록은 유지) — 단건 삭제 API용
  async markDeletedByYoutubeId(youtubeId: string): Promise<number> {
    const r = await this.prisma.upload.updateMany({ where: { youtubeId }, data: { status: 'DELETED' } });
    return r.count;
  }

  async findOne(id: string): Promise<Upload | null> {
    return this.prisma.upload.findUnique({ where: { id } });
  }

  async delete(id: string): Promise<Upload> {
    return this.prisma.upload.delete({ where: { id } });
  }

  async findFailed(): Promise<Upload[]> {
    return this.prisma.upload.findMany({
      where: { status: 'FAILED' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async getStats(channel?: string): Promise<{
    total: number;
    published: number;
    failed: number;
    successRate: number;
  }> {
    const ch = channel ? { channel } : {};
    const [total, published, failed] = await Promise.all([
      this.prisma.upload.count({ where: ch }),
      this.prisma.upload.count({ where: { ...ch, status: 'PUBLISHED' } }),
      this.prisma.upload.count({ where: { ...ch, status: 'FAILED' } }),
    ]);

    const successRate = total > 0 ? Math.round((published / total) * 100) : 0;
    return { total, published, failed, successRate };
  }
}
