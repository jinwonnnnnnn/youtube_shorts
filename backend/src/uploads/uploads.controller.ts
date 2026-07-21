import { Controller, Get, Post, Delete, Param, Query, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { UploadsService } from './uploads.service';

@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Get()
  findAll(
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip: number,
    @Query('take', new DefaultValuePipe(20), ParseIntPipe) take: number,
  ) {
    return this.uploadsService.findAll({ skip, take });
  }

  @Get('stats')
  getStats() {
    return this.uploadsService.getStats();
  }

  @Get('failed')
  findFailed() {
    return this.uploadsService.findFailed();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.uploadsService.findOne(id);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    return this.uploadsService.delete(id);
  }
}
