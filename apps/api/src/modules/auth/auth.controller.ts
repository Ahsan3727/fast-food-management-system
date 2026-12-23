import { Controller, Post, Body, Request, UseGuards, HttpCode, HttpStatus, Ip } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MinLength, MaxLength, IsOptional, Length, Matches } from 'class-validator';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SessionScopeGuard } from '../../common/guards/session-scope.guard';
import { Public } from './decorators/public.decorator';
import { AllowLimited } from './decorators/allow-limited.decorator';
import type { AuthenticatedUser } from './types/authenticated-user';

class LoginDto {
  @IsString() identifier: string;
  @IsString() @MinLength(6) password: string;
}

class GuestSignInDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
  @IsOptional() @IsString() @MaxLength(128) deviceId?: string;
  @IsOptional() @IsString() @MaxLength(256) deviceToken?: string;
  @IsOptional() @IsString() @MaxLength(30) platform?: string;
  @IsOptional() @IsString() @MaxLength(2048) captchaToken?: string;
  @IsOptional() @IsString() @MaxLength(128) sessionId?: string;
}

class RequestOtpDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
}

class VerifyOtpDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsString() @Length(6, 6) code: string;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
  @IsOptional() @IsString() @MaxLength(128) deviceId?: string;
  @IsOptional() @IsString() @MaxLength(30) platform?: string;
  @IsOptional() @IsString() @MaxLength(128) sessionId?: string;
}

class SetPinDto {
  @IsString() @Matches(/^\d{4,6}$/) pin: string;
}

class VerifyPinDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsString() @Matches(/^\d{4,6}$/) pin: string;
  @IsOptional() @IsString() @MaxLength(128) deviceId?: string;
  @IsOptional() @IsString() @MaxLength(30) platform?: string;
  @IsOptional() @IsString() @MaxLength(128) sessionId?: string;
}

class RefreshDto {
  @IsString() refreshToken: string;
}

class ChangePasswordDto {
  @IsString() @MinLength(6) currentPassword: string;
  @IsString() @MinLength(8) @MaxLength(100) newPassword: string;
}

class ForgotPasswordDto {
  @IsString() @MinLength(3) @MaxLength(120) identifier: string;
}

class ResetPasswordDto {
  @IsString() @MinLength(3) @MaxLength(120) identifier: string;
  @IsString() @MinLength(6) @MaxLength(128) token: string;
  @IsString() @MinLength(8) @MaxLength(100) newPassword: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  async login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.authService.login(dto.identifier, dto.password, ip);
  }

  @Post('guest')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  async guestSignIn(@Body() dto: GuestSignInDto, @Ip() ip: string) {
    return this.authService.guestSignIn(dto.phone, dto.name, {
      deviceId: dto.deviceId,
      deviceToken: dto.deviceToken,
      platform: dto.platform,
      ip,
      captchaToken: dto.captchaToken,
      sessionId: dto.sessionId,
    });
  }

  @Post('otp/request')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 20, ttl: 3_600_000 } })
  async requestOtp(@Body() dto: RequestOtpDto, @Ip() ip: string) {
    return this.authService.requestOtp(dto.phone, ip);
  }

  @Post('otp/verify')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 8, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto.phone, dto.code, dto.name, {
      sessionId: dto.sessionId,
      deviceId: dto.deviceId,
      platform: dto.platform,
    });
  }

  @Post('pin')
  @UseGuards(JwtAuthGuard, SessionScopeGuard)
  @HttpCode(HttpStatus.OK)
  async setPin(@Request() req: { user: AuthenticatedUser }, @Body() dto: SetPinDto) {
    return this.authService.setCustomerPin(req.user.userId, dto.pin);
  }

  @Post('pin/verify')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 8, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  async verifyPin(@Body() dto: VerifyPinDto) {
    return this.authService.verifyCustomerPin(dto.phone, dto.pin, {
      sessionId: dto.sessionId,
      deviceId: dto.deviceId,
      platform: dto.platform,
    });
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard, SessionScopeGuard)
  @HttpCode(HttpStatus.OK)
  async changePassword(@Request() req: { user: AuthenticatedUser }, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(req.user.userId, dto.currentPassword, dto.newPassword);
  }

  @Post('forgot-password')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 3, ttl: 60_000 }, medium: { limit: 15, ttl: 3_600_000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.identifier);
  }

  @Post('reset-password')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 15, ttl: 3_600_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.identifier, dto.token, dto.newPassword);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @AllowLimited()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, SessionScopeGuard)
  async logout(@Request() req: { user: AuthenticatedUser }) {
    await this.authService.logout(req.user.sub, req.user.sessionLevel === 'limited' ? req.user.sessionId : undefined);
  }

  @Post('logout-everywhere')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, SessionScopeGuard)
  async logoutEverywhere(@Request() req: { user: AuthenticatedUser }) {
    return this.authService.logoutEverywhere(req.user.userId);
  }
}
