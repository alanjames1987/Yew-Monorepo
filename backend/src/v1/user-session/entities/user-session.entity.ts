import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserEntity } from '../../user/entities/user.entity';

@Entity('user_session')
@Index(['userId'])
@Index(['sessionId'], { unique: true })
export class UserSessionEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({
    type: 'varchar',
    length: 255,
    unique: true,
  })
  public sessionId: string;

  @Column({
    type: 'uuid',
  })
  public userId: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  public ipAddress: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  public userAgent: string | null;

  @Column({
    type: 'timestamp',
  })
  public expiresAt: Date;

  @Column({
    type: 'timestamp',
  })
  public lastAccessedAt: Date;

  @CreateDateColumn()
  public createdAt: Date;

  @UpdateDateColumn()
  public updatedAt: Date;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;
}
