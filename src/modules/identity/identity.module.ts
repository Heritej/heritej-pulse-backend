import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { IdentityController } from './identity.controller.js';
import { ActiveProfileGuard, PermissionGuard } from './identity.guards.js';
import { IdentityService } from './identity.service.js';
import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [IdentityController, StaffController],
  providers: [
    IdentityService,
    StaffService,
    ActiveProfileGuard,
    PermissionGuard,
  ],
  exports: [AuthModule, IdentityService, ActiveProfileGuard, PermissionGuard],
})
export class IdentityModule {}
