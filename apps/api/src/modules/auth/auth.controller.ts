import { Controller, Post, Body, Request, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { IsString, MinLength, MaxLength, IsOptional, Length } from 'class-validator';

class LoginDto {
  @IsString() identifier: string; // phone or email
  @IsString() @MinLength(6) password: string;
}

class GuestSignInDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
}

class RequestOtpDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
}

class VerifyOtpDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsString() @Length(6, 6) code: string;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
}

class RefreshDto {
  @IsString() refreshToken: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ── Admin / Rider login with password ────────────────
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.identifier, dto.password);
  }

  // ── Customer guest identity (when SMS/WhatsApp OTP is not active) ──
  @Post('guest')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  async guestSignIn(@Body() dto: GuestSignInDto) {
    return this.authService.guestSignIn(dto.phone, dto.name);
  }

  // ── Customer Phone OTP (Twilio SMS/WhatsApp or webhook) ──
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 20, ttl: 3_600_000 } })
  async requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto.phone);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 8, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto.phone, dto.code, dto.name);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  async logout(@Request() req: any) {
    await this.authService.logout(req.user.sub);
  }
}
