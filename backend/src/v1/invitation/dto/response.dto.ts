import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
} from '../../../common/dto/responses';

export class InvitationResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public email: string;

  @ApiProperty({ type: String })
  public organizationId: string;

  @ApiProperty({ type: String })
  public organizationName: string;

  @ApiProperty({ type: String })
  public teamId: string;

  @ApiProperty({ type: String })
  public teamName: string;

  @ApiProperty({ type: String })
  public createdByUserId: string;

  @ApiProperty({ type: String })
  public createdByName: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

// What the invite page shows before someone signs up
export class InvitationForSignUpResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public email: string;

  @ApiProperty({ type: String })
  public organizationName: string;

  @ApiProperty({ type: String })
  public teamName: string;
}

export class InvitationAcceptedResult {
  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public email: string;
}

export class InvitationCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.createOne';
  }

  @ApiProperty({ type: InvitationResult })
  public result: InvitationResult;
}

export class InvitationReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.readOne';
  }

  @ApiProperty({ type: InvitationResult })
  public result: InvitationResult;
}

export class InvitationReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.readMany';
  }

  @ApiProperty({ type: [InvitationResult] })
  public results: InvitationResult[];
}

export class InvitationReadOneForSignUpResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.readOneForSignUp';
  }

  @ApiProperty({ type: InvitationForSignUpResult })
  public result: InvitationForSignUpResult;
}

export class InvitationAcceptOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.acceptOne';
  }

  @ApiProperty({ type: InvitationAcceptedResult })
  public result: InvitationAcceptedResult;
}
