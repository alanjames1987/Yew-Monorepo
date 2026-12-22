import { DataSource } from 'typeorm';

// The default organization's id. The first test user creates it (see
// app.module.ts), so call this after making one; clearDatabase removes it.
export async function defaultOrganizationId(
  dataSource: DataSource,
): Promise<string> {
  const [organization] = await dataSource.query(
    'SELECT id FROM organization WHERE is_default',
  );
  return organization.id;
}
