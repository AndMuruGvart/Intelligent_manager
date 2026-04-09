import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { execSync } from 'node:child_process';
import { AppModule } from '../app/app.module';
import { PrismaService } from '../app/prisma/prisma.service';
import { seedTaskFixtures } from './fixtures/tasks.fixture';

describe('API integration with Testcontainers', () => {
  let app: INestApplication;
  let container: StartedPostgreSqlContainer;
  let prisma: PrismaClient;
  let available = true;
  const dockerRequired =
    process.env.CI === 'true' || process.env.DOCKER_REQUIRED === 'true';

  beforeAll(async () => {
    try {
      container = await new PostgreSqlContainer('postgres:16-alpine').start();
      const databaseUrl = container.getConnectionUri();

      process.env.DATABASE_URL = databaseUrl;
      process.env.LLM_API_KEY = '';

      execSync('npx prisma db push --skip-generate', {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
        },
        stdio: 'pipe',
      });

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
      app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, transform: true }),
      );
      await app.init();

      prisma = app.get(PrismaService);
    } catch (error) {
      if (dockerRequired) {
        throw error;
      }
      available = false;
      console.warn('Skipping Testcontainers integration tests:', error);
    }
  });

  beforeEach(async () => {
    if (!available) {
      return;
    }

    await prisma.task.deleteMany();
    await seedTaskFixtures(prisma);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (container) {
      await container.stop();
    }
  });

  it('applies fixture isolation between tests', async () => {
    if (!available) {
      return;
    }

    const response = await request(app.getHttpServer())
      .get('/api/v1/tasks')
      .expect(200);
    expect(response.body).toHaveLength(3);
  });

  it('filters by status from persisted fixture data', async () => {
    if (!available) {
      return;
    }

    const response = await request(app.getHttpServer())
      .get('/api/v1/tasks?status=IN_PROGRESS')
      .expect(200);

    expect(response.body).toHaveLength(1);
    expect(response.body[0].status).toBe('IN_PROGRESS');
  });

  it('returns fallback categorization without external LLM key', async () => {
    if (!available) {
      return;
    }

    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/categorize')
      .send({
        title: 'Fix production bug',
        description: 'Critical issue in auth module',
      })
      .expect(201);

    expect(response.body.suggestion).toBe('Engineering');
  });

  it('streams decomposition via SSE endpoint', async () => {
    if (!available) {
      return;
    }

    const response = await request(app.getHttpServer())
      .post('/api/v1/llm/decompose-stream')
      .send({
        title: 'Prepare release',
        description: 'Need staged rollout and checklist',
      })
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
  });
});
