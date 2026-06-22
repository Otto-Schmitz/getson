# CLAUDE.md — GetSon (Authentication & Authorization Management Server)

> This file is the master context for the project. Claude Code should read it
> before any implementation and keep it as the source of truth for architecture,
> decisions, and conventions.

---

## 1. Overview

**GetSon** is a central server for **authentication** (who the user is) and
**authorization** (what they can do) that unifies access control across multiple
applications ("platforms") under a single point.

Core goals:

- **Centralize identity**: one user, one credential, access to N platforms.
- **Per-platform scoped authorization**: the same user can be `admin` on
  Platform A and `viewer` on Platform B.
- **Everything dynamic**: platforms, roles, and permissions are created, edited,
  and removed at runtime by a user holding an internal admin role — nothing is
  hard-coded into application code.
- **Lightweight, fast, and easy-to-use management panel**.

### Consumption modes (both supported simultaneously)

1. **SDK / direct API**: each platform validates tokens by calling the GetSon API
   (`/introspect`) via SDK or HTTP.
2. **Gateway**: an API gateway (custom or Kong/Traefik) calls `/introspect` before
   routing and injects headers (`X-User-Id`, `X-User-Permissions`) for the target
   service. From GetSon's point of view, the gateway is just another API client.

---

## 2. Chosen stack (and why)

The requirement is **lightweight, fast, and easy to use**. The stack was chosen to
minimize operational weight and maximize productivity, without compromising
security.

### Backend

| Layer | Choice | Rationale |
|---|---|---|
| Runtime | **Node.js (LTS) + TypeScript** | Strong typing in a sensitive domain (tokens, permissions); mature ecosystem. |
| HTTP framework | **Fastify** | One of the fastest Node frameworks; low overhead; native schema validation (JSON Schema) that fits auth endpoints well. Preferred over Express for performance and over NestJS for its smaller footprint. |
| Database | **PostgreSQL** | Recursive CTE to resolve the role hierarchy; ACID transactions for access grants; JSONB for flexible per-platform metadata. |
| ORM / query | **Prisma** | Versioned migrations, types generated from the schema, excellent DX. |
| Cache / session | **Redis** | Introspection cache (short TTL), rate limiting, token blacklist, refresh token store. |
| Password hashing | **argon2** (argon2id) | Current recommended standard; GPU-resistant. Never bcrypt-md5 or plain SHA. |
| Tokens | **JWT (jose lib)** signed with **EdDSA/ES256** | Asymmetric: platforms validate without the secret. `jose` is modern and audited. |
| TOTP (MFA) | **otplib** | 2FA via authenticator app. |
| Validation | **Zod** (application input) + Fastify JSON Schema (HTTP edge) | Defense in depth. |

### Frontend (management panel)

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **React + Vite** | Vite = instant build/HMR → lightweight and fast to develop. Simple SPA. |
| UI | **shadcn/ui + Tailwind** | Accessible components, no heavy design-system weight; copy only what you use. |
| Server state | **TanStack Query** | Lean caching, revalidation, and mutations; ideal for platform/role CRUD. |
| HTTP client | **fetch** + typed wrapper (or openapi-fetch from the schema) | No heavy dependencies. |

> **"Even lighter" alternative for the panel**: if you want to bundle the panel
> together with the backend, you can serve the Vite static build from Fastify
> itself (`@fastify/static`). Simple monorepo, a single deploy.

### Repository structure (monorepo)

```
getson/
  apps/
    api/            # Fastify + Prisma (backend)
    admin/          # React + Vite (management panel)
  packages/
    sdk/            # TypeScript SDK for platforms to consume (validate/introspect)
    shared/         # shared types, permission constants, Zod schemas
  docker-compose.yml  # postgres + redis for dev
```

---

## 3. Authorization concept (mental model)

```
Organization (optional, future multi-tenancy)
  +-- User
        +-- has N bindings in -> user_platform_roles
              +-- each binding: (user, platform, role)
                    +-- Role groups -> Permissions (resource + action)
                          +-- Role can inherit from another Role (parent_role_id)
```

Key rules:

- **A role is not global to the user** — it is always scoped to a platform.
- **Roles are hierarchical**: `viewer -> editor -> admin`. A role inherits all
  permissions from its ancestors via `parent_role_id`.
- **Permission** = `resource` + `action` pair (e.g., `invoices:delete`).
- The **internal admin role** (`getson:superadmin`) is what allows creating,
  editing, and deleting platforms, roles, and permissions for any platform. It
  lives within GetSon itself as a "system platform".

### Critical distinction between admin roles

- **Internal admin (GetSon)**: manages the whole system (creates platforms,
  defines roles/permissions globally). Role: `getson:superadmin`.
- **Platform admin**: has full power *within* their platform, but cannot create
  new platforms or touch other platforms. Role: `<platform>:admin`.

---

## 4. Base data structures (schema)

> Postgres. Shown in conceptual form; the real implementation lives in
> `apps/api/prisma/schema.prisma`. IDs as `uuid`. Timestamps `created_at` /
> `updated_at` on all tables (omitted below for brevity when obvious).

### `organizations` (multi-tenancy — prepared from the start, optional)
```
id            uuid  PK
name          text
slug          text  UNIQUE
```
> Even if it starts with a single "default" org, the `org_id` column exists on the
> relevant tables to avoid a painful migration later.

### `users`
```
id              uuid  PK
org_id          uuid  FK organizations  (nullable at first)
email           text  UNIQUE
password_hash   text                    (argon2id)
status          enum('active','disabled','pending_verification')
mfa_enabled     boolean DEFAULT false
mfa_secret      text    NULLABLE         (encrypted at rest)
email_verified  boolean DEFAULT false
last_login_at   timestamptz NULLABLE
```

### `platforms`  (dynamic — CRUD by internal admin)
```
id                 uuid  PK
org_id             uuid  FK organizations  (nullable if global platform)
slug               text  UNIQUE            (e.g., "billing", "crm")
name               text
description        text  NULLABLE
client_id          text  UNIQUE            (platform credential)
client_secret_hash text                    (argon2; secret shown only at creation)
redirect_uris      text[]                  (validated in OAuth flows)
status             enum('active','disabled')
metadata           jsonb DEFAULT '{}'      (flexible per-platform config)
```

### `roles`  (dynamic — CRUD by internal admin, hierarchical)
```
id              uuid  PK
platform_id     uuid  FK platforms NULLABLE   (NULL = system/global role)
parent_role_id  uuid  FK roles     NULLABLE   (inheritance)
name            text                          (e.g., "admin", "editor", "viewer")
description     text  NULLABLE
is_system       boolean DEFAULT false         (protects internal roles from deletion)
UNIQUE(platform_id, name)
```

### `permissions`  (dynamic — CRUD by internal admin)
```
id          uuid  PK
platform_id uuid  FK platforms NULLABLE       (NULL = global/system permission)
resource    text                              (e.g., "invoices")
action      text                              (e.g., "delete", "read", "*")
description text  NULLABLE
UNIQUE(platform_id, resource, action)
```

### `role_permissions`  (N:N)
```
role_id       uuid  FK roles
permission_id uuid  FK permissions
PK(role_id, permission_id)
```

### `user_platform_roles`  >>> CENTRAL TABLE <<<
```
id           uuid  PK
user_id      uuid  FK users
platform_id  uuid  FK platforms
role_id      uuid  FK roles
org_id       uuid  FK organizations NULLABLE  (grant scope)
granted_by   uuid  FK users         NULLABLE  (audit)
granted_at   timestamptz
UNIQUE(user_id, platform_id, role_id)
```

### `refresh_tokens`  (stored as hashes; rotation)
```
id          uuid  PK
user_id     uuid  FK users
token_hash  text                              (never the token in clear)
device_info text  NULLABLE
expires_at  timestamptz
revoked_at  timestamptz NULLABLE
replaced_by uuid NULLABLE                       (reuse detection -> rotation)
```

### `audit_log`  (sensitive events)
```
id          uuid  PK
actor_id    uuid  FK users NULLABLE
action      text          (e.g., "platform.created", "role.deleted", "login.failed")
target_type text NULLABLE (e.g., "platform", "role", "user")
target_id   uuid NULLABLE
metadata    jsonb DEFAULT '{}'
ip_address  inet NULLABLE
created_at   timestamptz
```

---

## 5. Functions / capabilities the system MUST have

### 5.1 Authentication (end users)
- [ ] Registration (email + password) with password-strength validation.
- [ ] Hash with argon2id; never store passwords in clear; never log passwords.
- [ ] Email verification (single-use token, expires in hours).
- [ ] Login -> issues an **access token** (short JWT, 5-15 min) + a **refresh token**
      (long-lived, stored as a hash, rotated on each use).
- [ ] Refresh with **rotation** and **reuse detection** (if an already-used refresh
      token is presented again, revoke the entire chain -> indicates theft).
- [ ] Logout that **actually revokes** (not just discarding on the client).
- [ ] Password recovery (single-use token, expires in 15-30 min; never reveals
      whether the email exists — anti-enumeration).
- [ ] Optional TOTP/MFA (enable, verify, recovery codes).
- [ ] Password change **revokes all active refresh tokens**.

### 5.2 Authorization (core)
- [ ] `POST /v1/introspect` — receives `{ token, platform_slug }` and returns
      `{ valid, user_id, roles[], permissions[], expires_at }` with the role
      hierarchy already **resolved**.
- [ ] Permission resolution via **recursive CTE** walking up `parent_role_id`.
- [ ] Introspection cache in Redis (TTL 30-60s) — balances performance and
      propagation of role changes.
- [ ] Resolve hierarchy **at introspection time** (don't crystallize at login),
      so that an admin's permission changes reflect quickly.
- [ ] Support wildcard permissions (`resource:*` or `*:*`) for broad roles.

### 5.3 Dynamic management (internal admin only — `getson:superadmin`)

**Platforms**
- [ ] Create platform (generates `client_id` + `client_secret` — secret shown only once).
- [ ] Edit (name, description, redirect_uris, metadata, status).
- [ ] Delete / disable platform (with controlled cascade of roles/bindings).
- [ ] Rotate `client_secret`.

**Roles** (per platform, hierarchical)
- [ ] Create role (with optional `parent_role_id`).
- [ ] Edit (name, description, parent).
- [ ] Delete role (block if `is_system = true`; handle bound users).
- [ ] List a platform's roles with the inheritance tree resolved.

**Permissions**
- [ ] CRUD permissions per platform.
- [ ] Associate / dissociate permissions to/from roles.

**User<->platform<->role bindings**
- [ ] Grant a role to a user on a platform (`user_platform_roles`).
- [ ] Revoke a binding.
- [ ] List a user's access (all platforms and roles).
- [ ] List a platform's users.

> **Every** management operation writes to `audit_log`.

### 5.4 OAuth2 / OIDC for platforms
- [ ] Client credentials grant for a platform to authenticate with GetSon.
- [ ] Authorization code flow (PKCE) if there is interactive login via GetSon.
- [ ] Strict `redirect_uri` validation (anti open-redirect).
- [ ] JWKS endpoint (`/.well-known/jwks.json`) for platforms to validate token
      signatures locally.

### 5.5 Cross-cutting security
- [ ] Rate limiting per IP and per account on auth endpoints (progressive cooldown).
- [ ] Temporary lockout after N failed login attempts.
- [ ] HTTPS mandatory; cookies `httpOnly + secure + sameSite`.
- [ ] CSRF protection (cookie flows) and security headers (helmet-equivalent).
- [ ] Short access tokens; real revocation via blacklist (Redis) when needed.
- [ ] Secrets (mfa_secret, etc.) encrypted at rest.
- [ ] No timing leaks that allow email enumeration.

### 5.6 Operational / observability
- [ ] Health checks (`/healthz`, `/readyz`).
- [ ] Metrics (logins, failures, introspection latency, cache hit rate).
- [ ] Structured logs (pino, which fits Fastify) — never sensitive data.
- [ ] Versioned migrations (Prisma migrate).
- [ ] Initial seed: creates the "system platform" + `getson:superadmin` role
      + the first admin user (via environment variable / bootstrap command).

---

## 6. API contract (draft)

> Prefix `/v1`. JSON responses. Errors in the format `{ error: { code, message } }`.

### Auth (end user)
```
POST   /v1/auth/register
POST   /v1/auth/login
POST   /v1/auth/refresh
POST   /v1/auth/logout
POST   /v1/auth/verify-email
POST   /v1/auth/forgot-password
POST   /v1/auth/reset-password
POST   /v1/auth/mfa/enable
POST   /v1/auth/mfa/verify
```

### Authorization (consumed by platforms / gateway)
```
POST   /v1/introspect           # { token, platform_slug } -> resolved permissions
GET    /.well-known/jwks.json   # public keys for local validation
POST   /v1/oauth/token          # client_credentials / authorization_code
```

### Management (internal admin)
```
# Platforms
GET    /v1/admin/platforms
POST   /v1/admin/platforms
GET    /v1/admin/platforms/:id
PATCH  /v1/admin/platforms/:id
DELETE /v1/admin/platforms/:id
POST   /v1/admin/platforms/:id/rotate-secret

# Roles
GET    /v1/admin/platforms/:platformId/roles
POST   /v1/admin/platforms/:platformId/roles
PATCH  /v1/admin/roles/:id
DELETE /v1/admin/roles/:id

# Permissions
GET    /v1/admin/platforms/:platformId/permissions
POST   /v1/admin/platforms/:platformId/permissions
PATCH  /v1/admin/permissions/:id
DELETE /v1/admin/permissions/:id
POST   /v1/admin/roles/:roleId/permissions      # associate
DELETE /v1/admin/roles/:roleId/permissions/:permissionId

# User <-> platform <-> role bindings
GET    /v1/admin/users/:userId/access
POST   /v1/admin/users/:userId/grants           # { platform_id, role_id }
DELETE /v1/admin/grants/:grantId
GET    /v1/admin/platforms/:platformId/users
```

---

## 7. Role hierarchy resolution (reference)

A role's effective permissions = itself + all ancestors.
Implement with a recursive CTE in Postgres:

```sql
WITH RECURSIVE role_chain AS (
  SELECT id, parent_role_id FROM roles WHERE id = $1
  UNION ALL
  SELECT r.id, r.parent_role_id
  FROM roles r
  JOIN role_chain rc ON r.id = rc.parent_role_id
)
SELECT DISTINCT p.resource, p.action
FROM role_chain rc
JOIN role_permissions rp ON rp.role_id = rc.id
JOIN permissions p       ON p.id = rp.permission_id;
```

Watch out for:
- Preventing **cycles** when setting `parent_role_id` (a role cannot be an ancestor
  of itself). Validate on write.
- Wildcards: if a `resource:*` appears, expand/short-circuit the check for any
  action on that resource.

---

## 8. Authorization flow in a platform (middleware)

```
1. Request reaches the platform (or the gateway) with the token.
2. Validate the JWT signature via JWKS  (or call /introspect).
3. Identify the platform_slug from its own context.
4. Check whether there are roles/permissions for that platform in the result.
5. Verify that the required permission (resource:action) is present.
6. Allow (next) or deny (403).
```

Recommendation: for gateway mode, locally cache the `/introspect` result for a few
seconds so GetSon doesn't become a bottleneck.

---

## 9. Decisions already made (don't reopen without reason)

1. **Mixed consumption** (direct SDK + gateway) — the `/introspect` endpoint serves both.
2. **Hierarchical roles** via `parent_role_id` + recursive CTE (not numeric levels).
3. **Multi-tenancy prepared, not enabled**: the `org_id` column exists from the
   start, beginning with a default org.
4. **Hierarchy resolved at introspection** (short cache), not crystallized at login.
5. **Everything dynamic**: platforms, roles, and permissions are runtime CRUD by the
   internal admin; nothing hard-coded in applications.
6. **Lightweight stack**: Fastify + Prisma + Postgres + Redis on the backend;
   React + Vite + shadcn/ui in the panel.

---

## 10. Code conventions

- Strict TypeScript (`strict: true`).
- Validation at the edge (JSON Schema/Fastify) **and** in the domain (Zod) — defense in depth.
- Never log secrets, passwords, or tokens.
- Every administrative mutation -> record in `audit_log`.
- Auth errors are **generic** to the client (don't leak whether the email exists, etc.).
- Migrations always versioned; no schema changes "by hand".
- Tests: unit tests for permission/hierarchy resolution; integration tests for the
  auth flows (login/refresh/rotation) and for administrative CRUD with authorization
  checks.

---

## 11. Suggested implementation order

1. Monorepo bootstrap + `docker-compose` (Postgres + Redis).
2. Prisma schema + migrations + seed (system platform + superadmin).
3. Authentication core (register/login/refresh/logout with rotation).
4. Authorization core (`/introspect` + recursive CTE + Redis cache).
5. Administrative CRUD (platforms -> roles -> permissions -> bindings) with a
   `getson:superadmin` guard and audit log.
6. OAuth2 (client credentials + JWKS).
7. SDK in `packages/sdk` for platforms to consume.
8. Admin panel (React + Vite): screens for platforms, roles, permissions, users,
   and grants.
9. Hardening: rate limiting, MFA, security headers, observability.
