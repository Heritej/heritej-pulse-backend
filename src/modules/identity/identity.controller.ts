import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js';
import { CreateProfileDto } from './identity.dto.js';
import { ActiveProfileGuard, PermissionGuard } from './identity.guards.js';
import type { mapProfile } from './identity.service.js';
import { IdentityService } from './identity.service.js';
import {
  CurrentProfile,
  PERMISSIONS,
  RequirePermissions,
  SelfUserId,
} from './permissions.js';

@ApiTags('identity')
@ApiBearerAuth()
@Controller('me')
@UseGuards(SupabaseAuthGuard)
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read the active caller profile and effective permissions',
  })
  @UseGuards(ActiveProfileGuard, PermissionGuard)
  @RequirePermissions(PERMISSIONS.ownProfile)
  getMe(@CurrentProfile() profile: ReturnType<typeof mapProfile>) {
    return profile;
  }

  @Post('profile')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Create the caller profile once without assigning any roles',
  })
  provision(@SelfUserId() userId: string, @Body() body: CreateProfileDto) {
    return this.identity.provisionProfile(userId, body.displayName);
  }
}
