# GetSon

Central **authentication & authorization** management server. See
[`CLAUDE.md`](./CLAUDE.md) for the full architecture and decisions (source of truth).

## Monorepo layout

```
apps/
  api/      Fastify + Prisma backend
  admin/    React + Vite management panel (scaffold; screens in Phase 8)
packages/
  sdk/      TypeScript SDK for platforms to introspect/validate tokens (scaffold)
  shared/   Shared types + Zod schemas (introspection contract, permissions)
```

## Prerequisites

- Node `>=20.10` (see `.nvmrc`)
- pnpm `>=9`
- Docker (for Postgres + Redis)

## Local setup

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Configure environment (dev defaults work out of the box)
cp .env.example .env

# 3. Start Postgres + Redis
pnpm docker:up        # docker compose up -d

# 4. Apply migrations (generates the Prisma client too)
pnpm db:migrate

# 5. Run the API (http://localhost:3000)
pnpm dev
```

Verify: `curl http://localhost:3000/healthz` → `{"status":"ok"}`.

## Services & defaults (dev)

| Service   | Port | Credentials                       |
| --------- | ---- | --------------------------------- |
| API       | 3000 | —                                 |
| Postgres  | 5432 | `getson` / `getson_dev_password`  |
| Redis     | 6379 | (no auth in dev)                  |
| Admin     | 5173 | `pnpm dev:admin`                  |

All ports/credentials are overridable via `.env` (see `.env.example`).

## Common scripts (root)

| Command            | What it does                                   |
| ------------------ | ---------------------------------------------- |
| `pnpm dev`         | Run the API in watch mode                      |
| `pnpm dev:admin`   | Run the admin panel (Vite)                     |
| `pnpm build`       | Build all packages                             |
| `pnpm typecheck`   | Type-check all packages                        |
| `pnpm db:migrate`  | Prisma migrate (dev)                           |
| `pnpm db:seed`     | Seed (stub until Phase 2/3)                    |
| `pnpm docker:up`   | Start Postgres + Redis                         |
| `pnpm docker:down` | Stop containers (data persists in volumes)     |

> Phase 1 (foundation) only. Auth, authorization, OAuth, SDK, and the admin UI
> are implemented in later phases per `CLAUDE.md` §11.
