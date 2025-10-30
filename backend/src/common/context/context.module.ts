import { Module, Global } from '@nestjs/common';
import { ContextService } from './context.service';
import { ContextInterceptor } from './context.interceptor';

/**
 * ContextModule provides request-scoped context management using AsyncLocalStorage
 *
 * This module is marked as @Global() so ContextService is available everywhere
 * without explicit imports in every module.
 *
 * Usage:
 * 1. Import ContextModule in AppModule
 * 2. Register ContextInterceptor FIRST in main.ts
 * 3. Inject ContextService in any service/controller/provider
 *
 * @example
 * // In AppModule
 * @Module({
 *   imports: [ContextModule, ...],
 * })
 *
 * // In main.ts
 * app.useGlobalInterceptors(
 *   app.get(ContextInterceptor), // FIRST!
 *   ...
 * );
 *
 * // In any service
 * constructor(private readonly contextService: ContextService) {}
 */
@Global()
@Module({
  providers: [ContextService, ContextInterceptor],
  exports: [ContextService, ContextInterceptor],
})
export class ContextModule {}
