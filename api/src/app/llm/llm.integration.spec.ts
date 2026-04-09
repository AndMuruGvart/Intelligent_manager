import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { LlmController } from './llm.controller';
import { LlmService } from './llm.service';

describe('LlmModule integration', () => {
  let app: INestApplication;

  const llmServiceMock = {
    categorizeTask: jest
      .fn()
      .mockResolvedValue({ suggestion: 'Engineering', rationale: 'test' }),
    decomposeTask: jest
      .fn()
      .mockResolvedValue({ subtasks: [{ title: 'Step 1' }] }),
    suggestPriority: jest
      .fn()
      .mockResolvedValue({ priority: 'HIGH', rationale: 'test' }),
    workloadSummary: jest.fn().mockResolvedValue({
      summary: 'Test summary',
      stats: { total: 1, overdue: 0, upcoming: 1, byStatus: { TODO: 1 } },
    }),
    streamWorkloadSummary: jest.fn(async (onChunk: (chunk: string) => void) => {
      onChunk('Test ');
      onChunk('summary');
      return {
        summary: 'Test summary',
        stats: { total: 1, overdue: 0, upcoming: 1, byStatus: { TODO: 1 } },
      };
    }),
    streamCategorizeTask: jest.fn(
      async (_dto: unknown, onChunk: (chunk: string) => void) => {
        onChunk('Category: Engineering\n');
        onChunk('Rationale: test');
        return { suggestion: 'Engineering', rationale: 'test' };
      },
    ),
    streamDecomposeTask: jest.fn(
      async (_dto: unknown, onChunk: (chunk: string) => void) => {
        onChunk('- Step 1\n- Step 2');
        return { subtasks: [{ title: 'Step 1' }, { title: 'Step 2' }] };
      },
    ),
  };

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [LlmController],
      providers: [{ provide: LlmService, useValue: llmServiceMock }],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns categorization suggestion', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/categorize')
      .send({ title: 'Fix API bug' })
      .expect(201);

    expect(response.body.suggestion).toBe('Engineering');
  });

  it('streams workload summary with SSE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/workload-summary-stream')
      .buffer(true)
      .parse((res, callback) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => callback(null, data));
      })
      .expect(201);

    expect(response.body).toContain('event: complete');
    expect(response.body).toContain('Test summary');
  });

  it('streams categorization with SSE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/categorize-stream')
      .send({ title: 'Fix API bug' })
      .buffer(true)
      .parse((res, callback) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => callback(null, data));
      })
      .expect(201);

    expect(response.body).toContain('event: complete');
    expect(response.body).toContain('Engineering');
  });

  it('streams decomposition with SSE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/decompose-stream')
      .send({ title: 'Prepare release' })
      .buffer(true)
      .parse((res, callback) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => callback(null, data));
      })
      .expect(201);

    expect(response.body).toContain('event: complete');
    expect(response.body).toContain('Step 1');
  });
});
