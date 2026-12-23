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
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Role } from '@fastfood/shared-types';
import { maskPhone } from '@fastfood/utils';
import { UsersService } from './users.service';
import { LoyaltyReferralsService } from './loyalty-referrals.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionScopeGuard } from '../../common/guards/session-scope.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AllowLimited } from '../auth/decorators/allow-limited.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import {
  UpdateProfileDto,
  UpdateAddressDto,
  EditAddressDto,
  UpdateFcmTokenDto,
  UpdateUserStatusDto,
  CreateStaffDto,
  BlockPhoneDto,
  ApplyReferralDto,
} from './users.dto';

class ListUsersQueryDto {
  @IsOptional()
  @IsIn([Role.CUSTOMER, Role.RIDER, Role.STAFF, Role.ADMIN, 'team'])
  role?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsString() @MaxLength(60) search?: string;
}

@UseGuards(JwtAuthGuard, SessionScopeGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    @Optional() private readonly loyaltyReferrals?: LoyaltyReferralsService,
  ) {}

  @Get('me')
  @AllowLimited()
  async getMe(@Request() req: { user: AuthenticatedUser }) {
    const user = await this.usersService.findById(req.user.sub);
    const { password: _pw, ...safe } = typeof user.toObject === 'function' ? user.toObject() : (user as any);
    if (req.user.sessionLevel === 'limited' && req.user.role === Role.CUSTOMER) {
      return {
        user: {
          _id: safe._id,
          name: safe.name,
          phone: maskPhone(safe.phone),
          role: safe.role,
          sessionLevel: 'limited',
        },
      };
    }
    return { user: { ...safe, sessionLevel: req.user.sessionLevel ?? 'verified' } };
  }

  @Patch('me')
  async updateMe(@Request() req: { user: AuthenticatedUser }, @Body() dto: UpdateProfileDto) {
    const user = await this.usersService.updateProfile(req.user.sub, dto);
    return { user };
  }

  @Post('me/address')
  async updateAddress(@Request() req: { user: AuthenticatedUser }, @Body() dto: UpdateAddressDto) {
    const user = await this.usersService.updateAddress(req.user.sub, dto);
    return { user };
  }

  @Patch('me/address/:addressId')
  async editAddress(
    @Request() req: { user: AuthenticatedUser },
    @Param('addressId') addressId: string,
    @Body() dto: EditAddressDto,
  ) {
    const user = await this.usersService.editAddress(req.user.sub, addressId, dto);
    return { user };
  }

  @Delete('me/address/:addressId')
  async deleteAddress(@Request() req: { user: AuthenticatedUser }, @Param('addressId') addressId: string) {
    const user = await this.usersService.deleteAddress(req.user.sub, addressId);
    return { user };
  }

  @Post('me/fcm-token')
  @AllowLimited()
  async updateFcmToken(@Request() req: { user: AuthenticatedUser }, @Body() dto: UpdateFcmTokenDto) {
    await this.usersService.saveFcmToken(
      req.user.sub,
      dto.fcmToken,
      req.user.sessionId,
      dto.platform ?? 'android',
    );
    return { ok: true };
  }

  @Delete('me/fcm-token')
  @AllowLimited()
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearFcmToken(@Request() req: { user: AuthenticatedUser }) {
    const sessionScope = req.user.sessionLevel === 'limited' ? req.user.sessionId : undefined;
    await this.usersService.clearFcmToken(req.user.sub, sessionScope);
  }

  @Get('me/loyalty')
  async getLoyaltySummary(@Request() req: { user: AuthenticatedUser }) {
    if (!this.loyaltyReferrals) {
      throw new ServiceUnavailableException('Loyalty service unavailable');
    }
    return this.loyaltyReferrals.getLoyaltySummary(req.user.sub);
  }

  @Post('me/referral/apply')
  async applyReferral(
    @Request() req: { user: AuthenticatedUser },
    @Body() dto: ApplyReferralDto,
  ) {
    if (!this.loyaltyReferrals) {
      throw new ServiceUnavailableException('Loyalty service unavailable');
    }
    return this.loyaltyReferrals.applyReferralCode(req.user.sub, dto.code);
  }

  @Post('me/favorites/:orderId')
  async addFavoriteOrder(
    @Request() req: { user: AuthenticatedUser },
    @Param('orderId') orderId: string,
  ) {
    if (!this.loyaltyReferrals) {
      throw new ServiceUnavailableException('Loyalty service unavailable');
    }
    return this.loyaltyReferrals.addFavoriteOrder(req.user.sub, orderId);
  }

  @Delete('me/favorites/:orderId')
  async removeFavoriteOrder(
    @Request() req: { user: AuthenticatedUser },
    @Param('orderId') orderId: string,
  ) {
    if (!this.loyaltyReferrals) {
      throw new ServiceUnavailableException('Loyalty service unavailable');
    }
    return this.loyaltyReferrals.removeFavoriteOrder(req.user.sub, orderId);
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
  blockPhone(@Request() req: { user: AuthenticatedUser }, @Body() dto: BlockPhoneDto) {
    return this.usersService.blockPhone(dto.phone, dto.reason, req.user.sub);
  }

  @Delete('blocked-phones/:phone')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  unblockPhone(@Request() req: { user: AuthenticatedUser }, @Param('phone') phone: string) {
    return this.usersService.unblockPhone(phone, req.user.sub);
  }

  // ── Admin: create rider / staff / admin account ─────────────────
  @Post('staff')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async createStaff(@Request() req: { user: AuthenticatedUser }, @Body() dto: CreateStaffDto) {
    const user = await this.usersService.createStaff(dto, req.user.sub);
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
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    if (dto.isSuspended) {
      await this.usersService.suspendUser(id, dto.reason, req.user.sub);
    } else {
      await this.usersService.activateUser(id, req.user.sub);
    }
    const user = await this.usersService.findById(id);
    return { user };
  }
}
