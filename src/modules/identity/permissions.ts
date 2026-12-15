import {
  ForbiddenException,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../common/http/request-context.js';

export const ROLE_CODES = ['admin', 'editor', 'writer', 'publisher'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const PERMISSIONS = {
  ownProfile: 'profile:read_self',
  readStaff: 'staff:read',
  updateStaff: 'staff:update',
  manageRoles: 'staff:manage_roles',
  readAudit: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const REQUIRED_PERMISSIONS = Symbol('requiredPermissions');

export interface Principal {
  userId: string;
  permissions: Permission[];
}

export interface IdentityRequest extends AuthenticatedRequest {
  principal?: ReturnType<typeof import('./identity.service.js').mapProfile>;
}

export function effectivePermissions(roles: readonly string[]): Permission[] {
  const own = PERMISSIONS.ownProfile;
  return roles.includes('admin') ? Object.values(PERMISSIONS) : [own];
}

export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export const SelfUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const userId = ctx.switchToHttp().getRequest<IdentityRequest>()
      .auth?.userId;
    if (!userId) throw new ForbiddenException();
    return userId;
  },
);

export const CurrentProfile = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const profile = ctx.switchToHttp().getRequest<IdentityRequest>().principal;
    if (!profile) throw new ForbiddenException();
    return profile;
  },
);

export const RequestId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    String(
      ctx.switchToHttp().getResponse<Response>().getHeader('X-Request-Id'),
    ),
);

export function assertPermissions(
  principal: Principal | undefined,
  required: readonly Permission[],
) {
  if (
    !principal ||
    required.length === 0 ||
    !required.every((permission) => principal.permissions.includes(permission))
  ) {
    throw new ForbiddenException();
  }
}
