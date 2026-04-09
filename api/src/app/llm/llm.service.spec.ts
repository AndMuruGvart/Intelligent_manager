import { ConfigService } from '@nestjs/config';
import { TasksService } from '../tasks/tasks.service';
import { LlmService } from './llm.service';

describe('LlmService', () => {
  let service: LlmService;

  const configMock = {
    get: jest.fn(),
  } as unknown as ConfigService;

  const tasksServiceMock = {
    workloadSummary: jest.fn(),
  } as unknown as TasksService;

  beforeEach(() => {
    jest.clearAllMocks();
    (configMock.get as jest.Mock).mockReturnValue(undefined);
    (tasksServiceMock.workloadSummary as jest.Mock).mockResolvedValue({
      total: 5,
      overdue: 1,
      upcoming: 2,
      byStatus: { TODO: 2, IN_PROGRESS: 2, DONE: 1 },
    });
    service = new LlmService(configMock, tasksServiceMock);
  });

  it('returns fallback category without API key', async () => {
    const result = await service.categorizeTask({
      title: 'Fix urgent bug in auth flow',
      description: 'Users cannot login',
    });

    expect(result.suggestion).toBe('Engineering');
    expect(result.rationale).toContain('fallback');
  });

  it('returns fallback priority when API key is absent', async () => {
    const result = await service.suggestPriority({
      description: 'Critical blocker for release',
    });

    expect(result.priority).toBe('HIGH');
  });

  it('streams fallback workload summary in chunks', async () => {
    const chunks: string[] = [];

    const result = await service.streamWorkloadSummary((chunk) => {
      chunks.push(chunk);
    });

    expect(chunks.length).toBeGreaterThan(0);
    expect(result.summary).toContain('You currently have 5 tasks');
    expect(result.stats.overdue).toBe(1);
  });

  it('streams fallback categorization', async () => {
    const chunks: string[] = [];
    const result = await service.streamCategorizeTask(
      {
        title: 'Fix auth bug',
      },
      (chunk) => {
        chunks.push(chunk);
      },
    );

    expect(chunks.join('')).toContain('Category');
    expect(result.suggestion).toBe('Engineering');
  });

  it('streams fallback decomposition', async () => {
    const chunks: string[] = [];
    const result = await service.streamDecomposeTask(
      {
        title: 'Release v1',
      },
      (chunk) => {
        chunks.push(chunk);
      },
    );

    expect(chunks.length).toBeGreaterThan(0);
    expect(result.subtasks.length).toBeGreaterThan(0);
  });
});
