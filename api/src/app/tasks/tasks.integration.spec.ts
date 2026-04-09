import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

describe('TasksModule integration', () => {
  let app: INestApplication;
  const store: any[] = [];

  const prismaMock = {
    task: {
      create: jest.fn(({ data }: any) => {
        const item = {
          id: String(store.length + 1),
          createdAt: new Date(),
          updatedAt: new Date(),
          description: null,
          category: null,
          dueDate: null,
          parentTaskId: null,
          ...data,
        };
        store.push(item);
        return Promise.resolve(item);
      }),
      findMany: jest.fn(({ where }: any) => {
        let result = [...store];
        if (where?.status) {
          result = result.filter((t) => t.status === where.status);
        }
        if (where?.priority) {
          result = result.filter((t) => t.priority === where.priority);
        }
        return Promise.resolve(result);
      }),
      findUnique: jest.fn(({ where }: any) =>
        Promise.resolve(store.find((t) => t.id === where.id) ?? null),
      ),
      update: jest.fn(({ where, data }: any) => {
        const index = store.findIndex((t) => t.id === where.id);
        store[index] = { ...store[index], ...data, updatedAt: new Date() };
        return Promise.resolve(store[index]);
      }),
      delete: jest.fn(({ where }: any) => {
        const index = store.findIndex((t) => t.id === where.id);
        const [deleted] = store.splice(index, 1);
        return Promise.resolve(deleted);
      }),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
  };

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [
        TasksService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    store.splice(0, store.length);
  });

  it('creates and lists tasks', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .send({
        title: 'Integration task',
        priority: 'HIGH',
        status: 'TODO',
      })
      .expect(201);

    expect(createResponse.body.title).toBe('Integration task');

    const listResponse = await request(app.getHttpServer())
      .get('/api/v1/tasks?status=TODO')
      .expect(200);

    expect(listResponse.body).toHaveLength(1);
    expect(listResponse.body[0].priority).toBe('HIGH');
  });
});
