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

  async findAll(params?: { skip?: number; take?: number }): Promise<Upload[]> {
    return this.prisma.upload.findMany({
      orderBy: { createdAt: 'desc' },
      skip: params?.skip,
      take: params?.take ?? 20,
    });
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

  async getStats(): Promise<{
    total: number;
    published: number;
    failed: number;
    successRate: number;
  }> {
    const [total, published, failed] = await Promise.all([
      this.prisma.upload.count(),
      this.prisma.upload.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.upload.count({ where: { status: 'FAILED' } }),
    ]);

    const successRate = total > 0 ? Math.round((published / total) * 100) : 0;
    return { total, published, failed, successRate };
  }
}
