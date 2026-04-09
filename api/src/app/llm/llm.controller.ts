import { Body, Controller, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { CategorizeTaskDto } from './dto/categorize-task.dto';
import { DecomposeTaskDto } from './dto/decompose-task.dto';
import { SuggestPriorityDto } from './dto/suggest-priority.dto';
import { LlmService } from './llm.service';

@Controller({ path: 'llm', version: '1' })
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  @Post('categorize')
  categorize(@Body() dto: CategorizeTaskDto) {
    return this.llmService.categorizeTask(dto);
  }

  @Post('decompose')
  decompose(@Body() dto: DecomposeTaskDto) {
    return this.llmService.decomposeTask(dto);
  }

  @Post('suggest-priority')
  suggestPriority(@Body() dto: SuggestPriorityDto) {
    return this.llmService.suggestPriority(dto);
  }

  @Post('workload-summary')
  workloadSummary() {
    return this.llmService.workloadSummary();
  }

  @Post('workload-summary-stream')
  async workloadSummaryStream(@Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      const result = await this.llmService.streamWorkloadSummary((chunk) => {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      });

      res.write(`event: complete\ndata: ${JSON.stringify(result)}\n\n`);
      res.end();
    } catch {
      res.write(
        `event: error\ndata: ${JSON.stringify({ message: 'Failed to stream workload summary.' })}\n\n`
      );
      res.end();
    }
  }

  @Post('categorize-stream')
  async categorizeStream(@Body() dto: CategorizeTaskDto, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      const result = await this.llmService.streamCategorizeTask(dto, (chunk) => {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      });

      res.write(`event: complete\ndata: ${JSON.stringify(result)}\n\n`);
      res.end();
    } catch {
      res.write(
        `event: error\ndata: ${JSON.stringify({ message: 'Failed to stream categorization.' })}\n\n`
      );
      res.end();
    }
  }

  @Post('decompose-stream')
  async decomposeStream(@Body() dto: DecomposeTaskDto, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      const result = await this.llmService.streamDecomposeTask(dto, (chunk) => {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      });

      res.write(`event: complete\ndata: ${JSON.stringify(result)}\n\n`);
      res.end();
    } catch {
      res.write(
        `event: error\ndata: ${JSON.stringify({ message: 'Failed to stream decomposition.' })}\n\n`
      );
      res.end();
    }
  }
}
