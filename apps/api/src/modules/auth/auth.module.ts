import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthTokensService } from './auth-tokens.service';
import { AuthPasswordService } from './auth-password.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RefreshToken, RefreshTokenSchema } from './refresh-token.schema';
import { PhoneOtp, PhoneOtpSchema } from './phone-otp.schema';
import { DeviceTrust, DeviceTrustSchema } from './device-trust.schema';
import { DeviceTrustService } from './device-trust.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    UsersModule,
    PassportModule,
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        secret: cfg.get('JWT_SECRET'),
        signOptions: { expiresIn: cfg.get('JWT_EXPIRES_IN') },
      }),
      inject: [ConfigService],
    }),
    MongooseModule.forFeature([
      { name: RefreshToken.name, schema: RefreshTokenSchema },
      { name: PhoneOtp.name, schema: PhoneOtpSchema },
      { name: DeviceTrust.name, schema: DeviceTrustSchema },
    ]),
  ],
  providers: [AuthService, AuthTokensService, AuthPasswordService, JwtStrategy, DeviceTrustService],
  controllers: [AuthController],
  exports: [AuthService, AuthTokensService, AuthPasswordService, JwtModule, DeviceTrustService],
})
export class AuthModule {}
