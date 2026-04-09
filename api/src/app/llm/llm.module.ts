import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module';
import { LlmController } from './llm.controller';
import { LlmService } from './llm.service';

@Module({
  imports: [TasksModule],
  controllers: [LlmController],
  providers: [LlmService],
})
export class LlmModule {}
