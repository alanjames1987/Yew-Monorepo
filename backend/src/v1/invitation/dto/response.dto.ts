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

  @ApiProperty({ type: Date, description: 'The link stops working then' })
  public expiresAt: Date;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

// What the invite page shows, before the invitee logs in or signs up
export class InvitationForSignUpResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public email: string;

  @ApiProperty({ type: String })
  public organizationName: string;

  @ApiProperty({ type: String })
  public teamName: string;

  @ApiProperty({ type: String, description: 'Who sent it' })
  public createdByName: string;

  @ApiProperty({ type: Date })
  public expiresAt: Date;

  @ApiProperty({
    type: Boolean,
    description:
      'Whether the invited email already has an account to log in with',
  })
  public hasAccount: boolean;
}

export class InvitationSignedUpResult {
  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public email: string;

  @ApiProperty({
    type: String,
    description: 'The organization the new account owns',
  })
  public organizationId: string;
}

export class InvitationAcceptedResult {
  @ApiProperty({ type: String, description: 'The organization just joined' })
  public organizationId: string;

  @ApiProperty({ type: String })
  public teamId: string;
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

export class InvitationSignUpOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.signUpOne';
  }

  @ApiProperty({ type: InvitationSignedUpResult })
  public result: InvitationSignedUpResult;
}

export class InvitationAcceptOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'invitation.acceptOne';
  }

  @ApiProperty({ type: InvitationAcceptedResult })
  public result: InvitationAcceptedResult;
}
