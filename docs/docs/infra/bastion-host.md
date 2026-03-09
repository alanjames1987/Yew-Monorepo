# Bastion Host: Connect to RDS (Simple Steps)

This guide shows how to connect to the private PostgreSQL RDS database using the bastion host.

## What you need
- AWS infrastructure already applied with bastion enabled.
- Your private SSH key on your machine (example: `~/.ssh/yew-bastion`).
- `psql` installed locally.
- RDS username/password.

## 1. Get bastion and RDS values from Terraform
From the repo root:

```bash
cd infra/aws
terraform output bastion_public_ip
terraform output bastion_public_dns
terraform output postgres_endpoint
```

Save these values:
- `BASTION_HOST` = bastion IP or DNS
- `RDS_ENDPOINT` = postgres endpoint

## 2. Add SSH config (one time)
Open `~/.ssh/config` and add:

```sshconfig
Host yew-bastion
  HostName <BASTION_HOST>
  User ec2-user
  IdentityFile ~/.ssh/yew-bastion
  IdentitiesOnly yes
  ServerAliveInterval 30
  ServerAliveCountMax 3
```

Replace `<BASTION_HOST>` with the bastion output.

## 3. Test SSH access
```bash
ssh yew-bastion
```

If this works, exit with:

```bash
exit
```

## 4. Start SSH tunnel to RDS
Run this in a terminal and keep it open:

```bash
ssh -N -L 5432:<RDS_ENDPOINT>:5432 yew-bastion
```

Replace `<RDS_ENDPOINT>` with the terraform output.

## 5. Connect to PostgreSQL from your laptop
Open a second terminal:

```bash
psql "host=127.0.0.1 port=5432 dbname=yewsearch user=postgres sslmode=require"
```

Enter your DB password when prompted.

## 6. Verify it worked
In `psql`:

```sql
select now();
```

If you see a timestamp, the connection is working.

## Common issues
- `Connection timed out` on SSH:
  - Your IP is probably not in `bastion_allowed_ssh_cidr_blocks`.
  - Update Terraform with your current public IP `/32` and apply.
- `Permission denied (publickey)`:
  - Wrong key path in `~/.ssh/config`.
  - Wrong public key was set in Terraform.
- `psql: could not connect`:
  - Tunnel terminal is not running.
  - Wrong `RDS_ENDPOINT` in tunnel command.

## Quick daily workflow
1. Start tunnel: `ssh -N -L 5432:<RDS_ENDPOINT>:5432 yew-bastion`
2. Connect with `psql` to `127.0.0.1:5432`
3. Stop tunnel with `Ctrl+C` when done
