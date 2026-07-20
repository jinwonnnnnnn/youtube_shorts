import { Injectable, Logger } from '@nestjs/common';
import * as https from 'https';

@Injectable()
export class TrendsService {
  private readonly logger = new Logger(TrendsService.name);
  private cache: { trends: string[]; at: number } = { trends: [], at: 0 };

  async getKoreanTrending(): Promise<string[]> {
    if (Date.now() - this.cache.at < 30 * 60 * 1000 && this.cache.trends.length > 0) {
      return this.cache.trends;
    }
    try {
      const xml = await this.fetchRss();
      const trends = this.parseRss(xml);
      this.cache = { trends, at: Date.now() };
      this.logger.log(`Google Trends ${trends.length}개: ${trends.slice(0, 5).join(', ')}`);
      return trends;
    } catch (err) {
      this.logger.warn(`Trends 조회 실패: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private fetchRss(): Promise<string> {
    return new Promise((resolve, reject) => {
      const req = https.get(
        'https://trends.google.com/trends/trendingsearches/daily/rss?geo=KR',
        { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bot)' } },
        (res) => {
          if (res.statusCode === 301 || res.statusCode === 302) {
            https.get(res.headers.location!, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (r) => {
              const chunks: Buffer[] = [];
              r.on('data', (d: Buffer) => chunks.push(d));
              r.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
            }).on('error', reject);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        },
      );
      req.on('error', reject);
      req.setTimeout(8000, () => { req.destroy(); reject(new Error('timeout')); });
    });
  }

  private parseRss(xml: string): string[] {
    const items = xml.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>/g);
    return [...items]
      .map(m => m[1].trim())
      .filter(t => t && !t.includes('Google Trends'))
      .slice(0, 20);
  }
}
