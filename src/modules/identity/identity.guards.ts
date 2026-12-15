import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IdentityService } from './identity.service.js';
import { assertPermissions, REQUIRED_PERMISSIONS } from './permissions.js';
import type { IdentityRequest, Permission } from './permissions.js';

@Injectable()
export class ActiveProfileGuard implements CanActivate {
  constructor(private readonly identity: IdentityService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IdentityRequest>();
    const userId = request.auth?.userId;
    if (!userId) throw new UnauthorizedException();
    request.principal = await this.identity.getActiveProfile(userId);
    return true;
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const required =
      this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    assertPermissions(
      context.switchToHttp().getRequest<IdentityRequest>().principal,
      required,
    );
    return true;
  }
}
