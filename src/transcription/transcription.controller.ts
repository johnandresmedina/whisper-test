import {
  BadRequestException,
  Controller,
  Get,
  ParseEnumPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { QUALITIES, Quality } from '../models/model-catalog.js';
import { ModelsService } from '../models/models.service.js';
import { LANGUAGES } from './languages.js';
import { TranscriptionService } from './transcription.service.js';
import type { TranscriptionEvent } from './transcription.types.js';

const exceptionFactory = () =>
  new BadRequestException('Choose a language and quality from the lists.');

const languageCodes = Object.fromEntries(Object.keys(LANGUAGES).map((code) => [code, code]));

@Controller('api')
class TranscriptionController {
  constructor(
    private readonly transcription: TranscriptionService,
    private readonly models: ModelsService,
  ) {}

  @Get('options')
  async options() {
    const qualities = await Promise.all(
      Object.entries(QUALITIES).map(async ([id, q]) => ({
        id,
        label: q.label,
        megabytes: Math.round(q.size / 1e6),
        ready: await this.models.has(q),
      })),
    );

    return { languages: Object.entries(LANGUAGES), qualities };
  }

  // The request body is the file itself. The reply is one JSON event per line, sent as the work happens.
  @Post('transcribe')
  async transcribe(
    @Query('language', new ParseEnumPipe(languageCodes, { exceptionFactory }))
    language: string,
    @Query('quality', new ParseEnumPipe(Quality, { exceptionFactory }))
    quality: Quality,
    @Req() req: NodeRequest,
    @Res() res: NodeResponse,
  ): Promise<void> {
    const abort = new AbortController();
    res.on('close', () => abort.abort());

    const send = (event: TranscriptionEvent) => {
      if (!res.writable) return;
      if (!res.headersSent) res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(`${JSON.stringify(event)}\n`);
    };

    await this.transcription.run({
      upload: req,
      language,
      quality,
      signal: abort.signal,
      send,
    });

    res.end();
  }
}

export { TranscriptionController };
