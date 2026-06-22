import { z } from 'zod';

/**
 * A permission is a `resource:action` pair (CLAUDE.md §4 `permissions`).
 * `*` is a wildcard for "any" — `invoices:*`, `*:*` (CLAUDE.md §5.2).
 */
export const WILDCARD = '*' as const;

export const permissionSchema = z.object({
  resource: z.string().min(1),
  action: z.string().min(1),
});

export type Permission = z.infer<typeof permissionSchema>;

/** Serialize a permission to its canonical `resource:action` string form. */
export function permissionToString(p: Permission): string {
  return `${p.resource}:${p.action}`;
}

/** Parse a canonical `resource:action` string into a Permission. */
export function permissionFromString(value: string): Permission {
  const [resource, action] = value.split(':', 2);
  if (!resource || !action) {
    throw new Error(`Invalid permission string: "${value}" (expected "resource:action")`);
  }
  return { resource, action };
}
