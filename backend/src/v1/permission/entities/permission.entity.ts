import { Entity, PrimaryColumn } from 'typeorm';

// Every permission that can be granted, one row each. The rows are written
// by migrations only and must match PERMISSIONS (permission.list.ts); the
// table exists so the database rejects a grant of a permission that doesn't
// exist. Permission checks never read it.
@Entity('permission')
export class PermissionEntity {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  public name: string;
}
