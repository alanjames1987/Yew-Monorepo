import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { TutorialProgressStatus } from '../entities/tutorial-status.entity';

const TUTORIAL_STATUS_VALUES = Object.values(TutorialProgressStatus);

export class TutorialStatusCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description:
      'Matches the frontend TutorialRegistry key, e.g. "firstTimeSetup".',
    example: 'firstTimeSetup',
  })
  @IsString()
  @MaxLength(255)
  public tutorialName: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Matches TutorialStep.id.',
    example: 'welcome',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public lastStep?: string;

  @ApiPropertyOptional({
    type: String,
    enum: TUTORIAL_STATUS_VALUES,
    default: TutorialProgressStatus.IN_PROGRESS,
  })
  @IsOptional()
  @IsString()
  @IsIn(TUTORIAL_STATUS_VALUES)
  public status?: TutorialProgressStatus;
}

// Keyed by tutorialName in the URL (not id) - the frontend only ever
// knows tutorial/step names, never this row's db id. Both fields
// optional - true partial PATCH, send only what changed.
export class TutorialStatusUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Matches TutorialStep.id. Send null to clear it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public lastStep?: string | null;

  @ApiPropertyOptional({ type: String, enum: TUTORIAL_STATUS_VALUES })
  @IsOptional()
  @IsString()
  @IsIn(TUTORIAL_STATUS_VALUES)
  public status?: TutorialProgressStatus;
}

export class TutorialStatusReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Statuses to include in the filtered results.',
    enum: TUTORIAL_STATUS_VALUES,
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsIn(TUTORIAL_STATUS_VALUES, { each: true })
  public inStatus?: TutorialProgressStatus[];

  @ApiPropertyOptional({
    description: 'Statuses to exclude from the filtered results.',
    enum: TUTORIAL_STATUS_VALUES,
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsIn(TUTORIAL_STATUS_VALUES, { each: true })
  public ninStatus?: TutorialProgressStatus[];

  @ApiPropertyOptional({
    description: 'Tutorial names to include in the filtered results.',
    isArray: true,
    type: String,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public inTutorialName?: string[];
}
