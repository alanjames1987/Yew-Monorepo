import { ApiProperty } from '@nestjs/swagger';

export class ComponentHealthDto {
  @ApiProperty({ description: 'Component name', example: 'database' })
  public component: string;

  @ApiProperty({ description: 'Whether the component is healthy' })
  public healthy: boolean;

  @ApiProperty({
    description: 'Check latency in seconds',
    required: false,
    example: 0.004,
  })
  public latency?: number;

  @ApiProperty({
    description: 'Error message if the check failed',
    required: false,
  })
  public error?: string;

  @ApiProperty({ description: 'When the check was performed' })
  public timestamp: string;
}

export class MemoryUsageDto {
  @ApiProperty({ description: 'Heap used, in bytes' })
  public used: number;

  @ApiProperty({ description: 'Heap total, in bytes' })
  public total: number;

  @ApiProperty({ description: 'External memory, in bytes' })
  public external: number;

  @ApiProperty({ description: 'Resident set size, in bytes' })
  public rss: number;
}

export class HealthResponseDTO {
  @ApiProperty({ example: 'healthy' })
  public status: string;

  @ApiProperty()
  public timestamp: string;

  @ApiProperty({ description: 'Process uptime in seconds', example: 123.68 })
  public uptime: number;

  @ApiProperty({ example: '2026.10.22.0' })
  public version: string;

  @ApiProperty({ example: 'production' })
  public environment: string;

  @ApiProperty({ type: MemoryUsageDto })
  public memory: MemoryUsageDto;

  @ApiProperty({ type: [ComponentHealthDto] })
  public components: ComponentHealthDto[];
}

export class DatabaseStatusDto {
  @ApiProperty({ example: 'postgres' })
  public name: string;

  @ApiProperty()
  public healthy: boolean;

  @ApiProperty({ example: 0.004 })
  public latency: number;

  @ApiProperty({
    description: 'Database name (postgres only)',
    required: false,
  })
  public database?: string;

  @ApiProperty({
    description:
      'Whether the TypeORM connection is initialized (postgres only)',
    required: false,
  })
  public isInitialized?: boolean;

  @ApiProperty({ description: 'Index name (opensearch only)', required: false })
  public index?: string;

  @ApiProperty({
    description:
      'Argon2 hash of the connection string, so a caller can confirm it matches an expected value without ever seeing the raw secret',
  })
  public connectionHash: string;

  @ApiProperty({
    description:
      'Argon2 hash of the connection password, same purpose as connectionHash',
  })
  public passwordHash: string;
}

export class DatabasesStatusDto {
  @ApiProperty({ example: 2 })
  public count: number;

  @ApiProperty({ type: [DatabaseStatusDto] })
  public databases: DatabaseStatusDto[];
}

export class IntegrationStatusDto {
  @ApiProperty({ example: 'gmail' })
  public domain: string;

  @ApiProperty({ example: '1.0.0' })
  public version: string;

  @ApiProperty({ example: 'oauth' })
  public authType: string;
}

export class IntegrationsStatusDto {
  @ApiProperty({ example: 7 })
  public registeredCount: number;

  @ApiProperty({ type: [IntegrationStatusDto] })
  public integrations: IntegrationStatusDto[];
}

export class SecretsStatusDto {
  @ApiProperty({
    description:
      'Argon2 hash of GOOGLE_CLIENT_ID, or empty string if unset. Never the raw value.',
  })
  public googleClientIdHash: string;

  @ApiProperty({
    description:
      'Argon2 hash of GOOGLE_CLIENT_SECRET, or empty string if unset.',
  })
  public googleClientSecretHash: string;

  @ApiProperty({
    description: 'Argon2 hash of REDIS_PASSWORD, or empty string if unset.',
  })
  public redisPasswordHash: string;

  @ApiProperty({
    description: 'Argon2 hash of SESSION_SECRET, or empty string if unset.',
  })
  public sessionSecretHash: string;
}

export class FullStatusResponseDTO {
  @ApiProperty({ example: 'healthy' })
  public status: string;

  @ApiProperty({ description: 'Liveness - the process is up' })
  public live: boolean;

  @ApiProperty({ description: 'Readiness - all databases are reachable' })
  public ready: boolean;

  @ApiProperty()
  public timestamp: string;

  @ApiProperty({ description: 'Process uptime in seconds', example: 123.68 })
  public uptime: number;

  @ApiProperty({ example: '2026.10.22.0' })
  public version: string;

  @ApiProperty({ type: DatabasesStatusDto })
  public databases: DatabasesStatusDto;

  @ApiProperty({ type: IntegrationsStatusDto })
  public integrations: IntegrationsStatusDto;

  @ApiProperty({ type: SecretsStatusDto })
  public secrets: SecretsStatusDto;
}
