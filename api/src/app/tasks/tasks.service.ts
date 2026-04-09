import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTaskDto): Promise<Task> {
    return this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
        category: dto.category,
        priority: dto.priority,
        status: dto.status,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        parentTaskId: dto.parentTaskId ?? null,
      },
    });
  }

  async findAll(query: QueryTasksDto): Promise<Task[]> {
    const where: Prisma.TaskWhereInput = {
      status: query.status,
      priority: query.priority,
    };

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.dueFrom || query.dueTo || query.overdue) {
      where.dueDate = {};
      if (query.dueFrom) {
        where.dueDate.gte = new Date(query.dueFrom);
      }
      if (query.dueTo) {
        where.dueDate.lte = new Date(query.dueTo);
      }
      if (query.overdue) {
        where.dueDate.lt = new Date();
      }
    }

    return this.prisma.task.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async findOne(id: string): Promise<Task> {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) {
      throw new NotFoundException(`Task with id ${id} not found`);
    }
    return task;
  }

  async update(id: string, dto: UpdateTaskDto): Promise<Task> {
    await this.findOne(id);
    return this.prisma.task.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        category: dto.category,
        priority: dto.priority,
        status: dto.status,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : dto.dueDate === null ? null : undefined,
        parentTaskId: dto.parentTaskId,
      },
    });
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.prisma.task.delete({ where: { id } });
  }

  async workloadSummary(): Promise<{
    total: number;
    overdue: number;
    upcoming: number;
    byStatus: Record<string, number>;
  }> {
    const now = new Date();
    const weekFromNow = new Date(now);
    weekFromNow.setDate(now.getDate() + 7);

    const [all, overdue, upcoming, byStatus] = await Promise.all([
      this.prisma.task.count(),
      this.prisma.task.count({
        where: {
          dueDate: { lt: now },
          status: { not: 'DONE' },
        },
      }),
      this.prisma.task.count({
        where: {
          dueDate: { gte: now, lte: weekFromNow },
          status: { not: 'DONE' },
        },
      }),
      this.prisma.task.groupBy({
        by: ['status'],
        _count: true,
      }),
    ]);

    return {
      total: all,
      overdue,
      upcoming,
      byStatus: byStatus.reduce<Record<string, number>>((acc, item) => {
        acc[item.status] = item._count;
        return acc;
      }, {}),
    };
  }
}
