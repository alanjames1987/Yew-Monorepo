import { ValidationPipe } from '@nestjs/common';

// The one global request validation pipe, shared by main.ts and the test apps
// so they can't drift apart.
//
// forbidNonWhitelisted (Trello cVrifxC4): an undeclared query/body parameter
// is a 400 that names it ("property X should not exist") instead of being
// silently stripped. Silent stripping hid real bugs - e.g. the lab tools sent
// `embeddingConfigIds` (plural) for months and every "hybrid" eval quietly ran
// text-only. There are no third-party API consumers, so there's no legacy
// param to tolerate; revisit (e.g. a warnings[] envelope) if that changes.
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}
