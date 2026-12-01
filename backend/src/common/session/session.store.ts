import { Injectable } from '@nestjs/common';
import { SessionData, Store } from 'express-session';

import { SessionService } from './session.service';

// For a session whose cookie has no expiry of its own.
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 1 day

type Callback = (error?: any) => void;

// express-session store on Postgres (see SessionEntity).
@Injectable()
export class SessionStore extends Store {
  constructor(private readonly sessionService: SessionService) {
    super();
  }

  private expiresAt(session: SessionData): Date {
    return session.cookie?.expires
      ? new Date(session.cookie.expires)
      : new Date(Date.now() + DEFAULT_TTL_MS);
  }

  get(
    sid: string,
    callback: (error: any, session?: SessionData | null) => void,
  ): void {
    this.sessionService.readOne(sid).then(
      (data) => callback(null, data as SessionData | null),
      (error) => callback(error),
    );
  }

  set(sid: string, session: SessionData, callback: Callback = () => {}): void {
    const expiresAt = this.expiresAt(session);

    // Saving an already expired session removes it.
    const saved =
      expiresAt.getTime() > Date.now()
        ? this.sessionService.upsertOne(
            sid,
            // The cookie serializes through toJSON, as it would over the wire.
            JSON.parse(JSON.stringify(session)),
            expiresAt,
          )
        : this.sessionService.deleteOne(sid);

    saved.then(
      () => callback(),
      (error) => callback(error),
    );
  }

  touch(
    sid: string,
    session: SessionData,
    callback: Callback = () => {},
  ): void {
    this.sessionService.touchOne(sid, this.expiresAt(session)).then(
      () => callback(),
      (error) => callback(error),
    );
  }

  destroy(sid: string, callback: Callback = () => {}): void {
    this.sessionService.deleteOne(sid).then(
      () => callback(),
      (error) => callback(error),
    );
  }
}
