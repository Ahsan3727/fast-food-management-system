import {
  Controller,
  Get,
  Patch,
  Delete,
  Body,
  UseGuards,
  Request,
  Post,
  Query,
  Param,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@fastfood/shared-types';
import {
  UpdateProfileDto,
  UpdateAddressDto,
  UpdateFcmTokenDto,
  UpdateUserStatusDto,
  CreateStaffDto,
  BlockPhoneDto,
} from './users.dto';

class ListUsersQueryDto {
  @IsOptional()
  @IsIn([Role.CUSTOMER, Role.RIDER, Role.STAFF, Role.ADMIN, 'team'])
  role?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsString() @MaxLength(60) search?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async getMe(@Request() req: any) {
    const user = await this.usersService.findById(req.user.sub);
    const { password: _pw, ...safe } = user.toObject();
    return { user: safe };
  }

  @Patch('me')
  async updateMe(@Request() req: any, @Body() dto: UpdateProfileDto) {
    const user = await this.usersService.updateProfile(req.user.sub, dto);
    return { user };
  }

  @Post('me/address')
  async updateAddress(@Request() req: any, @Body() dto: UpdateAddressDto) {
    const user = await this.usersService.updateAddress(req.user.sub, dto);
    return { user };
  }

  @Delete('me/address/:addressId')
  async deleteAddress(@Request() req: any, @Param('addressId') addressId: string) {
    const user = await this.usersService.deleteAddress(req.user.sub, addressId);
    return { user };
  }

  @Post('me/fcm-token')
  async updateFcmToken(@Request() req: any, @Body() dto: UpdateFcmTokenDto) {
    await this.usersService.saveFcmToken(req.user.sub, dto.fcmToken);
    return { ok: true };
  }

  @Delete('me/fcm-token')
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearFcmToken(@Request() req: any) {
    await this.usersService.clearFcmToken(req.user.sub);
  }

  // ── Admin: phone blocklist ──────────────────────────────────────
  @Get('blocked-phones')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  listBlockedPhones() {
    return this.usersService.listBlockedPhones();
  }

  @Post('blocked-phones')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  blockPhone(@Request() req: any, @Body() dto: BlockPhoneDto) {
    return this.usersService.blockPhone(dto.phone, dto.reason, req.user.sub);
  }

  @Delete('blocked-phones/:phone')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  unblockPhone(@Param('phone') phone: string) {
    return this.usersService.unblockPhone(phone);
  }

  // ── Admin: create rider / staff / admin account ─────────────────
  @Post('staff')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async createStaff(@Body() dto: CreateStaffDto) {
    const user = await this.usersService.createStaff(dto);
    return { user };
  }

  // ── Admin: list users by role (riders, customers, staff, team) ──
  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  async listUsers(
    @Query() query: ListUsersQueryDto,
  ): Promise<{ items: Record<string, any>[]; users: Record<string, any>[]; total: number; page: number; limit: number }> {
    const result = await this.usersService.listAllPaginated(
      query.role,
      query.page ?? 1,
      query.limit ?? 50,
      query.search,
    );
    return { ...result, users: result.items };
  }

  // ── Admin: suspend or activate user ─────────────────────────────
  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    if (dto.isSuspended) {
      await this.usersService.suspendUser(id, dto.reason);
    } else {
      await this.usersService.activateUser(id);
    }
    const user = await this.usersService.findById(id);
    return { user };
  }
}
