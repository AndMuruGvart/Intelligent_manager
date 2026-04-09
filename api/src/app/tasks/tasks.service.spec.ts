import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

describe('TasksService', () => {
  let service: TasksService;

  const prismaMock = {
    task: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
  } as unknown as PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TasksService(prismaMock);
  });

  it('creates task', async () => {
    prismaMock.task.create = jest
      .fn()
      .mockResolvedValue({ id: '1', title: 'Task' });

    const result = await service.create({
      title: 'Task',
      priority: 'MEDIUM' as any,
      status: 'TODO' as any,
    });

    expect(prismaMock.task.create).toHaveBeenCalled();
    expect(result).toEqual({ id: '1', title: 'Task' });
  });

  it('throws when task not found', async () => {
    prismaMock.task.findUnique = jest.fn().mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('builds workload summary', async () => {
    prismaMock.task.count = jest
      .fn()
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3);
    prismaMock.task.groupBy = jest.fn().mockResolvedValue([
      { status: 'TODO', _count: 4 },
      { status: 'IN_PROGRESS', _count: 3 },
      { status: 'DONE', _count: 1 },
    ]);

    const summary = await service.workloadSummary();

    expect(summary.total).toBe(8);
    expect(summary.overdue).toBe(2);
    expect(summary.upcoming).toBe(3);
    expect(summary.byStatus).toEqual({ TODO: 4, IN_PROGRESS: 3, DONE: 1 });
  });
});
