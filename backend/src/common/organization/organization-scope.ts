import { SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';

// Every request runs in one organization (Trello ejNdM3Ei), named by the
// `organizationId` query parameter: the frontend mirrors it from its own
// URL into every API call. A few routes aren't about one organization:
// listing your organizations, creating one, managing one by its id. They
// carry AnyOrganization, and the caller keeps its grants in every
// organization there.
export const ORGANIZATION_SCOPE_KEY = 'organizationScope';

// - one: runs in the organization asked for (the default). With none asked
//   for, a user in exactly one organization runs there; anyone else is
//   refused.
// - optional: like one, but with none asked for and no single organization
//   to fall back on, runs in none (your own profile, which the frontend
//   reads before it knows your organizations)
// - any: organizationId is ignored, and grants in every organization count
export type OrganizationScope = 'one' | 'optional' | 'any';

/** A route that isn't about one organization: organizationId is ignored. */
export const AnyOrganization = () =>
  SetMetadata(ORGANIZATION_SCOPE_KEY, 'any' satisfies OrganizationScope);

/** A route that runs in an organization when there is one to run in. */
export const OptionalOrganization = () =>
  SetMetadata(ORGANIZATION_SCOPE_KEY, 'optional' satisfies OrganizationScope);

// The scope a route asked for, the method's decorator winning over its
// controller's. Routes run in one organization unless they say otherwise.
export function organizationScopeOf(
  reflector: Reflector,
  context: ExecutionContext,
): OrganizationScope {
  return (
    reflector.getAllAndOverride<OrganizationScope>(ORGANIZATION_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) ?? 'one'
  );
}
