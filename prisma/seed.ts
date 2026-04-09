import { PrismaClient, TaskPriority, TaskStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.task.deleteMany();

  const now = new Date();
  const inTwoDays = new Date(now);
  inTwoDays.setDate(now.getDate() + 2);

  const inFiveDays = new Date(now);
  inFiveDays.setDate(now.getDate() + 5);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const releaseTask = await prisma.task.create({
    data: {
      title: 'Подготовить релиз MVP',
      description:
        'Проверить готовность API, UI, тестов и документации перед релизом.',
      category: 'Planning',
      priority: TaskPriority.HIGH,
      status: TaskStatus.IN_PROGRESS,
      dueDate: inTwoDays,
    },
  });

  await prisma.task.createMany({
    data: [
      {
        title: 'Разобрать входящие баг-репорты',
        description: 'Собрать и приоритизировать дефекты от QA.',
        category: 'Engineering',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        dueDate: inFiveDays,
      },
      {
        title: 'Согласовать бюджет на инфраструктуру',
        description:
          'Проверить расходы на облачные сервисы и утвердить лимиты.',
        category: 'Finance',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
      },
      {
        title: 'Провести weekly sync команды',
        description: 'Синхронизировать статусы задач и блокеры.',
        category: 'Meetings',
        priority: TaskPriority.LOW,
        status: TaskStatus.DONE,
      },
      {
        title: 'Закрыть просроченную задачу по документации',
        description: 'Обновить README и инструкции запуска.',
        category: 'Documentation',
        priority: TaskPriority.HIGH,
        status: TaskStatus.TODO,
        dueDate: yesterday,
      },
    ],
  });

  await prisma.task.createMany({
    data: [
      {
        title: 'Проверить миграции БД',
        description: 'Убедиться, что миграции применяются без ошибок.',
        category: 'Engineering',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        parentTaskId: releaseTask.id,
      },
      {
        title: 'Прогнать smoke-тесты API',
        description: 'Проверить критические endpoint после деплоя.',
        category: 'QA',
        priority: TaskPriority.HIGH,
        status: TaskStatus.TODO,
        parentTaskId: releaseTask.id,
      },
      {
        title: 'Сверить release notes',
        description: 'Подготовить список изменений для команды.',
        category: 'Planning',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        parentTaskId: releaseTask.id,
      },
    ],
  });

  const count = await prisma.task.count();
  console.log(`Seed completed. Created ${count} tasks.`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
