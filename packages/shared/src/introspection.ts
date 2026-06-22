import { z } from 'zod';
import { permissionSchema } from './permissions.js';

/**
 * Request body for `POST /v1/introspect` (CLAUDE.md §5.2 / §6).
 * A platform/gateway presents a token plus the platform it cares about.
 */
export const introspectRequestSchema = z.object({
  token: z.string().min(1),
  platform_slug: z.string().min(1),
});

export type IntrospectRequest = z.infer<typeof introspectRequestSchema>;

/**
 * Response for `POST /v1/introspect` with the role hierarchy already resolved
 * (CLAUDE.md §5.2). Permissions are flattened across the role's ancestor chain.
 *
 * When `valid` is false, the remaining fields are omitted/empty — callers must
 * branch on `valid` first.
 */
export const introspectResponseSchema = z.object({
  valid: z.boolean(),
  user_id: z.string().uuid().nullable(),
  roles: z.array(z.string()),
  permissions: z.array(permissionSchema),
  /** ISO-8601 expiry of the access token, or null when invalid. */
  expires_at: z.string().datetime().nullable(),
});

export type IntrospectResponse = z.infer<typeof introspectResponseSchema>;
