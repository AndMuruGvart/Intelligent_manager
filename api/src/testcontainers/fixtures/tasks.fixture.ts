import { PrismaClient, TaskPriority, TaskStatus } from '@prisma/client';

export async function seedTaskFixtures(prisma: PrismaClient) {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  await prisma.task.createMany({
    data: [
      {
        title: 'Fix login race condition',
        description: 'Users occasionally lose auth state after redirect.',
        priority: TaskPriority.HIGH,
        status: TaskStatus.TODO,
        category: 'Engineering',
        dueDate: tomorrow,
      },
      {
        title: 'Prepare sprint planning agenda',
        description: 'Collect team updates and blockers.',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.IN_PROGRESS,
        category: 'Planning',
      },
      {
        title: 'Sync with finance on cloud budget',
        description: 'Review costs for next quarter.',
        priority: TaskPriority.LOW,
        status: TaskStatus.DONE,
        category: 'Finance',
      },
    ],
  });
}
