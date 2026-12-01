import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, Repository } from 'typeorm';

import { SessionEntity } from './entities/session.entity';

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(SessionEntity)
    private readonly sessionRepository: Repository<SessionEntity>,
  ) {}

  // Postgres doesn't expire rows itself, so an expired session is treated
  // as missing here rather than relying on the cleanup job having run.
  async readOne(sid: string): Promise<Record<string, any> | null> {
    const entity = await this.sessionRepository.findOne({
      where: { sid, expiresAt: MoreThan(new Date()) },
    });

    return entity ? entity.data : null;
  }

  async upsertOne(
    sid: string,
    data: Record<string, any>,
    expiresAt: Date,
  ): Promise<void> {
    await this.sessionRepository.upsert({ sid, data, expiresAt }, ['sid']);
  }

  // Only moves the expiry of a session that still exists.
  async touchOne(sid: string, expiresAt: Date): Promise<void> {
    await this.sessionRepository.update(
      { sid, expiresAt: MoreThan(new Date()) },
      { expiresAt },
    );
  }

  async deleteOne(sid: string): Promise<void> {
    await this.sessionRepository.delete({ sid });
  }

  async deleteExpired(): Promise<void> {
    await this.sessionRepository.delete({
      expiresAt: LessThanOrEqual(new Date()),
    });
  }
}
