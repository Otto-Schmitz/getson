// Public surface of @getson/shared.
// Shared types, constants, and Zod schemas used across the API, SDK, and admin.
//
// Phase 1: only the introspection contract and a few base primitives are stubbed.
// Auth/management schemas land in later phases.

export * from './permissions.js';
export * from './introspection.js';
