import { IsDateString, IsOptional, IsString, MinLength } from 'class-validator';

export class SuggestPriorityDto {
  @IsString()
  @MinLength(1)
  description!: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}
