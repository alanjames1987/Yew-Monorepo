# Local Development Checklist

Use this to track where you are as you work through [Local Deployment Setup](local-deployment.md). Come back to it after each step and tick off what is working.

---

### Infrastructure
- [ ] PostgreSQL is running on port 5432 (`cd infra/docker && docker compose up -d`)
- [ ] Redis is running on port 6379
- [ ] OpenSearch is reachable on port 9200 (not included in `infra/docker/docker-compose.yaml`)
- [ ] Hatchet is running and you have a `HATCHET_CLIENT_TOKEN` (not included in `infra/docker/docker-compose.yaml`)

### Backend
- [ ] `backend/.env` exists, with `INTEGRATIONS_ENABLED=true` and the four `HATCHET_CLIENT_*` settings
- [ ] `pnpm install` completed in the `backend/` directory
- [ ] `pnpm run migration-pg:run` and `pnpm run migration-opensearch:run` both succeeded
- [ ] `pnpm run start:dev` starts without errors, and without `Task runner worker failed to start`
- [ ] `http://localhost:8443` returns a response
- [ ] `http://localhost:8443/docs` loads the Swagger UI

### User Account
- [ ] User created via the CLI
- [ ] You can log in at `http://localhost:5173`

### Frontend
- [ ] `pnpm install` completed in the `frontend/` directory
- [ ] `frontend/public/config.js` created from `public/config.example.js`
- [ ] `pnpm run dev` starts without errors
- [ ] `http://localhost:5173` loads the login page
- [ ] Login succeeds and you reach the search page

### Integration (End-to-End Smoke Test)
- [ ] `hello-world` integration linked to your user via the CLI
- [ ] After ~1 minute, content appears in the database
- [ ] Searching for "hello" returns results
