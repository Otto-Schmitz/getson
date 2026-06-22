// @getson/sdk — TypeScript SDK for platforms to validate/introspect tokens.
//
// Phase 1: scaffold only. The client (calling POST /v1/introspect, local JWKS
// validation, and short-lived caching) is implemented in Phase 7.
// Re-export shared contracts so consumers depend on a single package.

export type {
  IntrospectRequest,
  IntrospectResponse,
  Permission,
} from '@getson/shared';
