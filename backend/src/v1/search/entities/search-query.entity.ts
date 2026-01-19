import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserEntity } from '../../user/entities/user.entity';

@Entity('search_query')
@Index(['userId'])
@Index(['createdAt'])
export class SearchQueryEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({
    type: 'uuid',
  })
  public userId: string;

  @Column({
    type: 'jsonb',
  })
  public query: Record<string, any>;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;
}
