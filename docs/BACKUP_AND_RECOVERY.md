# Database Backup & Recovery Procedure

> **Status:** Not yet verified in production. Supabase managed backups or external `pg_dump` scheduling must be configured and tested by the infrastructure owner before claiming operational readiness.

## 1. Automated Daily Backups (Supabase)
- **Pro / Team / Enterprise Plans:** Enable **Daily Backups** (and **Point-in-Time Recovery (PITR)** if available) in **Supabase Dashboard -> Project Settings -> Database -> Backups**.
- **Retention Policy:** Retain at least 7 daily backups (30 days recommended for production).
- **Access Control:** Restrict Supabase Dashboard access to organization owners/admins with MFA enabled. Never store database dumps in public buckets or the Git repository.

## 2. Manual / Off-Site Encrypted Backup (`pg_dump`)
If using Supabase Free tier or requiring independent off-site backups:
```bash
# Run from a secure CI/CD runner or bastion host (never commit dumps to git)
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-acl -f "backup_$(date +%Y%m%d_%H%M%S).dump"
# Encrypt before uploading to private object storage (e.g., S3/GCS with bucket encryption & private ACL)
```

## 3. Restoration & Verification Procedure
1. **Provision a staging database** (never test restoration directly against production).
2. Restore the latest backup:
   - Via Supabase Dashboard: select the target backup snapshot and click **Restore**.
   - Via `pg_restore`: `pg_restore --clean --if-exists --no-owner --no-acl -d "$STAGING_DB_URL" backup_YYYYMMDD.dump`
3. Verify row counts and schema integrity across `businesses`, `users`, `leads`, `calls`, `bookings`, `messages`, `reviews`, and `followups`.
4. Confirm the application boots and passes `/health` and authenticated API checks against the restored staging database.
