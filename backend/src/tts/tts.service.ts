import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TextToSpeechClient, protos } from '@google-cloud/text-to-speech';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly client: TextToSpeechClient;
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    // Railway 환경: GOOGLE_APPLICATION_CREDENTIALS_JSON (JSON 문자열)
    // 로컬 환경: GOOGLE_APPLICATION_CREDENTIALS (파일 경로)
    const credJson = config.get<string>('GOOGLE_APPLICATION_CREDENTIALS_JSON');
    if (credJson) {
      this.client = new TextToSpeechClient({ credentials: JSON.parse(credJson) });
    } else {
      this.client = new TextToSpeechClient();
    }
    this.outputDir = config.get('AUDIO_OUTPUT_DIR', './generated/audio');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async synthesize(text: string, uploadId: string): Promise<string> {
    this.logger.log(`TTS 합성 시작 (${text.length}자)`);

    const [response] = await this.client.synthesizeSpeech({
      input: { text },
      voice: {
        languageCode: 'ko-KR',
        name: 'ko-KR-Neural2-A', // 자연스러운 한국어 여성 음성
        ssmlGender: protos.google.cloud.texttospeech.v1.SsmlVoiceGender.FEMALE,
      },
      audioConfig: {
        audioEncoding: protos.google.cloud.texttospeech.v1.AudioEncoding.MP3,
        speakingRate: 1.05, // 약간 빠르게 (쇼츠 특성)
        pitch: 0.5,
      },
    });

    const outputPath = path.join(this.outputDir, `${uploadId}.mp3`);
    fs.writeFileSync(outputPath, response.audioContent as Buffer);

    this.logger.log(`TTS 완료: ${outputPath}`);
    return outputPath;
  }
}
