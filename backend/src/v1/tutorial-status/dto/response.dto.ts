import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

import { TutorialProgressStatus } from '../entities/tutorial-status.entity';

export class TutorialStatusResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, example: 'firstTimeSetup' })
  public tutorialName: string;

  @ApiProperty({ type: String, nullable: true })
  public lastStep: string | null;

  @ApiProperty({ type: String, enum: Object.values(TutorialProgressStatus) })
  public status: TutorialProgressStatus;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class TutorialStatusCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'tutorialStatus.createOne';
  }

  @ApiProperty({ type: TutorialStatusResult })
  public result: TutorialStatusResult;
}

export class TutorialStatusReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'tutorialStatus.readOne';
  }

  @ApiProperty({ type: TutorialStatusResult })
  public result: TutorialStatusResult;
}

export class TutorialStatusReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'tutorialStatus.readMany';
  }

  @ApiProperty({ type: [TutorialStatusResult] })
  public results: TutorialStatusResult[];
}

export class TutorialStatusReadMeResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'tutorialStatus.readMe';
  }

  @ApiProperty({ type: [TutorialStatusResult] })
  public results: TutorialStatusResult[];
}

export class TutorialStatusUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'tutorialStatus.updateOne';
  }

  @ApiProperty({ type: TutorialStatusResult })
  public result: TutorialStatusResult;
}
