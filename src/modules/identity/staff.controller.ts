import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js';
import {
  GrantRoleDto,
  PageQueryDto,
  RoleParamDto,
  UpdateProfileDto,
  UserParamDto,
} from './identity.dto.js';
import { ActiveProfileGuard, PermissionGuard } from './identity.guards.js';
import {
  PERMISSIONS,
  RequestId,
  RequirePermissions,
  SelfUserId,
} from './permissions.js';
import { StaffService } from './staff.service.js';

@ApiTags('staff')
@ApiBearerAuth()
@Controller('ops')
@UseGuards(SupabaseAuthGuard, ActiveProfileGuard, PermissionGuard)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('users')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List application profiles available to staff administrators',
  })
  @RequirePermissions(PERMISSIONS.readStaff)
  list(@Query() query: PageQueryDto) {
    return this.staff.listStaff(query);
  }

  @Get('users/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read an application profile' })
  @RequirePermissions(PERMISSIONS.readStaff)
  detail(@Param() params: UserParamDto) {
    return this.staff.getStaff(params.id);
  }

  @Patch('users/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update an application profile name or status' })
  @RequirePermissions(PERMISSIONS.updateStaff)
  update(
    @Param() params: UserParamDto,
    @Body() input: UpdateProfileDto,
    @SelfUserId() actor: string,
    @RequestId() requestId: string,
  ) {
    return this.staff.updateStaff(actor, params.id, input, requestId);
  }

  @Post('users/:id/roles')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Grant an application role to an active profile' })
  @RequirePermissions(PERMISSIONS.manageRoles)
  grant(
    @Param() params: UserParamDto,
    @Body() body: GrantRoleDto,
    @SelfUserId() actor: string,
    @RequestId() requestId: string,
  ) {
    return this.staff.grantRole(actor, params.id, body.roleCode, requestId);
  }

  @Delete('users/:id/roles/:roleCode')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Revoke an application role and retain its history',
  })
  @RequirePermissions(PERMISSIONS.manageRoles)
  revoke(
    @Param() params: RoleParamDto,
    @SelfUserId() actor: string,
    @RequestId() requestId: string,
  ) {
    return this.staff.revokeRole(actor, params.id, params.roleCode, requestId);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List audited staff administration changes' })
  @RequirePermissions(PERMISSIONS.readAudit)
  audit(@Query() query: PageQueryDto) {
    return this.staff.listAudit(query);
  }
}
