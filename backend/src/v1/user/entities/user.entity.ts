// src/entities/user.entity.ts
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
  BeforeInsert,
  BeforeUpdate,
  OneToMany,
} from 'typeorm';

import { IsEmail, MinLength } from 'class-validator';

import * as argon2 from 'argon2';

// import { UserIntegration } from './user-integration.entity';

@Entity('users')
@Index(['email'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({
    type: 'varchar',
    length: 255,
    default: '',
  })
  public name: string;

  @Column({
    type: 'varchar',
    length: 255,
    unique: true,
    transformer: {
      to: (value: string) => {
        return value?.replace(/[\t\s]+/g, '').toLowerCase() || '';
      },
      from: (value: string) => value,
    },
  })
  @IsEmail()
  public email: string;

  @Column({
    type: 'text',
    select: false,
  })
  @MinLength(8, {
    message: '19284372198',
  })
  public password: string;

  @CreateDateColumn()
  public createdAt: Date;

  @UpdateDateColumn()
  public updatedAt: Date;

  @DeleteDateColumn()
  public deletedAt: Date | null;

  // Relations
  //   @OneToMany(() => UserIntegration, (integration) => integration.user)
  //   integrations: UserIntegration[];

  // Hash password before insert or update
  @BeforeInsert()
  @BeforeUpdate()
  async hashPassword() {
    // Only hash if password was modified
    if (this.password && !this.password.startsWith('$argon2')) {
      this.password = await argon2.hash(this.password);
    }
  }

  // Helper method to verify password
  async verifyPassword(plainPassword: string): Promise<boolean> {
    try {
      return await argon2.verify(this.password, plainPassword);
    } catch {
      return false;
    }
  }

  // Transform for JSON serialization (excludes password)
  toJSON() {
    const { password, ...result } = this;
    return result;
  }
}
