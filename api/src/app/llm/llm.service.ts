import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TaskPriority } from '@prisma/client';
import axios from 'axios';
import { Readable } from 'stream';
import { z } from 'zod';
import { TasksService } from '../tasks/tasks.service';
import { CategorizeTaskDto } from './dto/categorize-task.dto';
import { DecomposeTaskDto } from './dto/decompose-task.dto';
import { SuggestPriorityDto } from './dto/suggest-priority.dto';

const categorizeSchema = z.object({
  suggestion: z.string(),
  rationale: z.string(),
});

const decomposeSchema = z.object({
  subtasks: z.array(
    z.object({
      title: z.string(),
      description: z.string().optional(),
    })
  ),
});

const suggestPrioritySchema = z.object({
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  rationale: z.string(),
});

type ChatMessage = { role: 'system' | 'user'; content: string };

@Injectable()
export class LlmService {
  constructor(
    private readonly configService: ConfigService,
    private readonly tasksService: TasksService
  ) {}

  async categorizeTask(dto: CategorizeTaskDto) {
    const fallback = {
      suggestion: this.ruleBasedCategory(dto.title, dto.description),
      rationale: 'Heuristic fallback without external LLM response.',
    };

    return this.requestJson(
      [
        {
          role: 'system',
          content:
            'You are a productivity assistant. Return strict JSON only: {"suggestion":"...","rationale":"..."}. Keep suggestion short (1-2 words).',
        },
        {
          role: 'user',
          content: `Task title: ${dto.title}\nTask description: ${dto.description ?? 'N/A'}`,
        },
      ],
      categorizeSchema,
      fallback
    );
  }

  async decomposeTask(dto: DecomposeTaskDto) {
    const fallback = {
      subtasks: [
        { title: `Clarify scope for: ${dto.title}` },
        { title: `Implement first milestone for: ${dto.title}` },
        { title: `Review and finish: ${dto.title}` },
      ],
    };

    return this.requestJson(
      [
        {
          role: 'system',
          content:
            'You break complex tasks into actionable subtasks. Return strict JSON only: {"subtasks":[{"title":"...","description":"..."}]}. 3-7 concise items.',
        },
        {
          role: 'user',
          content: `Task title: ${dto.title}\nTask description: ${dto.description ?? 'N/A'}`,
        },
      ],
      decomposeSchema,
      fallback
    );
  }

  async suggestPriority(dto: SuggestPriorityDto) {
    const fallback = {
      priority: this.ruleBasedPriority(dto.description, dto.dueDate),
      rationale: 'Heuristic fallback based on due date and urgency keywords.',
    };

    return this.requestJson(
      [
        {
          role: 'system',
          content:
            'You assess task urgency. Return strict JSON only: {"priority":"LOW|MEDIUM|HIGH","rationale":"..."}.',
        },
        {
          role: 'user',
          content: `Task description: ${dto.description}\nDue date: ${dto.dueDate ?? 'Not set'}`,
        },
      ],
      suggestPrioritySchema,
      fallback
    );
  }

  async workloadSummary() {
    const stats = await this.tasksService.workloadSummary();
    const fallbackSummary =
      `You currently have ${stats.total} tasks. Overdue: ${stats.overdue}. ` +
      `Due in the next 7 days: ${stats.upcoming}. Distribution by status: ${Object.entries(stats.byStatus)
        .map(([status, count]) => `${status}=${count}`)
        .join(', ')}.`;

    const summary = await this.requestText(
      [
        {
          role: 'system',
          content:
            'You are an analytical assistant. Summarize workload in plain language with recommendations in 3-5 sentences.',
        },
        {
          role: 'user',
          content: `Workload metrics: ${JSON.stringify(stats)}`,
        },
      ],
      fallbackSummary
    );

    return { summary, stats };
  }

  async streamWorkloadSummary(onChunk: (chunk: string) => Promise<void> | void) {
    const stats = await this.tasksService.workloadSummary();
    const fallbackSummary =
      `You currently have ${stats.total} tasks. Overdue: ${stats.overdue}. ` +
      `Due in the next 7 days: ${stats.upcoming}. Distribution by status: ${Object.entries(stats.byStatus)
        .map(([status, count]) => `${status}=${count}`)
        .join(', ')}.`;

    const streamedText = await this.streamModelText(
      [
        {
          role: 'system',
          content:
            'You are an analytical assistant. Summarize workload in plain language with recommendations in 3-5 sentences.',
        },
        {
          role: 'user',
          content: `Workload metrics: ${JSON.stringify(stats)}`,
        },
      ],
      onChunk
    );

    if (!streamedText) {
      for (const chunk of this.chunkText(fallbackSummary)) {
        await onChunk(chunk);
      }
      return { stats, summary: fallbackSummary };
    }

    return { stats, summary: streamedText.trim() || fallbackSummary };
  }

  async streamCategorizeTask(
    dto: CategorizeTaskDto,
    onChunk: (chunk: string) => Promise<void> | void
  ) {
    const fallback = await this.categorizeTask(dto);
    const fallbackText = `Category: ${fallback.suggestion}\nRationale: ${fallback.rationale}`;

    const streamedText = await this.streamModelText(
      [
        {
          role: 'system',
          content:
            'You are a productivity assistant. Return plain text with exactly two lines: "Category: <short>" and "Rationale: <short>".',
        },
        {
          role: 'user',
          content: `Task title: ${dto.title}\nTask description: ${dto.description ?? 'N/A'}`,
        },
      ],
      onChunk
    );

    if (!streamedText) {
      for (const chunk of this.chunkText(fallbackText)) {
        await onChunk(chunk);
      }
      return fallback;
    }

    const suggestion =
      streamedText.match(/Category:\s*(.+)/i)?.[1]?.trim() || this.ruleBasedCategory(dto.title, dto.description);
    const rationale =
      streamedText.match(/Rationale:\s*(.+)/i)?.[1]?.trim() || fallback.rationale;

    return { suggestion, rationale };
  }

  async streamDecomposeTask(
    dto: DecomposeTaskDto,
    onChunk: (chunk: string) => Promise<void> | void
  ) {
    const fallback = await this.decomposeTask(dto);
    const fallbackText = fallback.subtasks.map((item) => `- ${item.title}`).join('\n');

    const streamedText = await this.streamModelText(
      [
        {
          role: 'system',
          content:
            'You decompose a task into subtasks. Return plain text list only with 3-7 lines, each line starts with "- ".',
        },
        {
          role: 'user',
          content: `Task title: ${dto.title}\nTask description: ${dto.description ?? 'N/A'}`,
        },
      ],
      onChunk
    );

    if (!streamedText) {
      for (const chunk of this.chunkText(fallbackText)) {
        await onChunk(chunk);
      }
      return fallback;
    }

    const lines = streamedText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const parsedSubtasks = lines
      .filter((line) => line.startsWith('- ') || /^\d+[.)]\s+/.test(line))
      .map((line) => line.replace(/^-\s*/, '').replace(/^\d+[.)]\s+/, '').trim())
      .filter(Boolean)
      .map((title) => ({ title }));

    if (parsedSubtasks.length === 0) {
      return fallback;
    }

    return { subtasks: parsedSubtasks };
  }

  private async streamModelText(
    messages: ChatMessage[],
    onChunk: (chunk: string) => Promise<void> | void
  ): Promise<string | null> {
    const apiKey = this.configService.get<string>('LLM_API_KEY');
    if (!apiKey) {
      return null;
    }

    const baseUrl = this.configService.get<string>('LLM_BASE_URL') ?? 'https://api.openai.com/v1';
    const model = this.configService.get<string>('LLM_MODEL') ?? 'gpt-4.1-mini';

    try {
      const response = await axios.post(
        `${baseUrl}/chat/completions`,
        {
          model,
          temperature: 0.2,
          stream: true,
          messages,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 60000,
          responseType: 'stream',
        }
      );

      const stream = response.data as Readable;
      let fullText = '';

      for await (const buffer of stream) {
        const lines = buffer
          .toString('utf-8')
          .split('\n')
          .map((line: string) => line.trim())
          .filter(Boolean);

        for (const line of lines) {
          if (!line.startsWith('data: ')) {
            continue;
          }

          const payload = line.slice(6);
          if (payload === '[DONE]') {
            continue;
          }

          try {
            const parsed = JSON.parse(payload);
            const token = parsed?.choices?.[0]?.delta?.content;
            if (typeof token === 'string' && token.length > 0) {
              fullText += token;
              await onChunk(token);
            }
          } catch {
            // Ignore malformed chunks and continue streaming.
          }
        }
      }

      return fullText;
    } catch {
      return null;
    }
  }

  private async requestJson<T>(
    messages: ChatMessage[],
    schema: z.ZodType<T>,
    fallback: T
  ): Promise<T> {
    const raw = await this.callModel(messages, true);
    if (!raw) {
      return fallback;
    }

    try {
      const parsedText = this.extractJson(raw);
      const parsed = JSON.parse(parsedText);
      return schema.parse(parsed);
    } catch {
      return fallback;
    }
  }

  private async requestText(messages: ChatMessage[], fallback: string): Promise<string> {
    const raw = await this.callModel(messages, false);
    if (!raw) {
      return fallback;
    }
    return raw.trim();
  }

  private async callModel(messages: ChatMessage[], strictJson: boolean): Promise<string | null> {
    const apiKey = this.configService.get<string>('LLM_API_KEY');
    if (!apiKey) {
      return null;
    }

    const baseUrl = this.configService.get<string>('LLM_BASE_URL') ?? 'https://api.openai.com/v1';
    const model = this.configService.get<string>('LLM_MODEL') ?? 'gpt-4.1-mini';

    try {
      const response = await axios.post(
        `${baseUrl}/chat/completions`,
        {
          model,
          temperature: 0.2,
          messages,
          ...(strictJson ? { response_format: { type: 'json_object' } } : {}),
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 20000,
        }
      );

      const content = response.data?.choices?.[0]?.message?.content;
      return typeof content === 'string' ? content : null;
    } catch {
      return null;
    }
  }

  private extractJson(text: string): string {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || firstBrace >= lastBrace) {
      return text;
    }
    return text.slice(firstBrace, lastBrace + 1);
  }

  private chunkText(text: string): string[] {
    const chunks: string[] = [];
    const words = text.split(' ');
    let current = '';

    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > 28) {
        if (current) {
          chunks.push(`${current} `);
        }
        current = word;
      } else {
        current = next;
      }
    }

    if (current) {
      chunks.push(current);
    }

    return chunks;
  }

  private ruleBasedCategory(title: string, description?: string): string {
    const source = `${title} ${description ?? ''}`.toLowerCase();
    if (source.includes('meeting') || source.includes('sync') || source.includes('call')) {
      return 'Meetings';
    }
    if (source.includes('bug') || source.includes('fix') || source.includes('refactor')) {
      return 'Engineering';
    }
    if (source.includes('buy') || source.includes('pay') || source.includes('invoice')) {
      return 'Finance';
    }
    if (source.includes('plan') || source.includes('roadmap') || source.includes('strategy')) {
      return 'Planning';
    }
    return 'General';
  }

  private ruleBasedPriority(description: string, dueDate?: string): TaskPriority {
    const text = description.toLowerCase();
    const hasUrgentKeyword = ['urgent', 'asap', 'critical', 'blocker'].some((word) =>
      text.includes(word)
    );

    if (dueDate) {
      const due = new Date(dueDate);
      const now = new Date();
      const diffHours = (due.getTime() - now.getTime()) / (1000 * 60 * 60);
      if (diffHours < 24) {
        return 'HIGH';
      }
      if (diffHours < 72 || hasUrgentKeyword) {
        return 'MEDIUM';
      }
      return 'LOW';
    }

    return hasUrgentKeyword ? 'HIGH' : 'MEDIUM';
  }
}
