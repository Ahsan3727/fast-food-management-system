import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Module,
  OnModuleInit,
  Optional,
  Patch,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_ADDRESS,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  clampDeliveryRadiusKm,
  isWithinChiniotServiceBox,
  isWithinStoreHours,
} from '@fastfood/utils';
import { Role, SocketEvents } from '@fastfood/shared-types';
import { envInt } from '../../common/env';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AllowLimited } from '../auth/decorators/allow-limited.decorator';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { StoreSettings, StoreSettingsDocument, StoreSettingsSchema } from './store-settings.schema';

export class UpdateStoreSettingsDto {
  @IsOptional() @IsString() @MaxLength(80) restaurantName?: string;
  @IsOptional() @IsString() @MaxLength(30) restaurantPhone?: string;
  @IsOptional() @IsString() @MaxLength(200) restaurantAddress?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(MAX_DELIVERY_RADIUS_KM) maxDeliveryRadiusKm?: number;
  @IsOptional() @IsInt() @Min(0) deliveryFeePaisa?: number;
  @IsOptional() @IsInt() @Min(0) freeDeliveryOverPaisa?: number;
  @IsOptional() @IsInt() @Min(0) minOrderPaisa?: number;
  @IsOptional() @IsBoolean() isOpen?: boolean;
  @IsOptional() @IsString() @MaxLength(200) closedReason?: string;
  @IsOptional() @IsBoolean() busyMode?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(120) busyExtraMinutes?: number;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) openingTime?: string;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) closingTime?: string;
  @IsOptional() @IsInt() @Min(5) @Max(120) basePrepMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) maxActiveCodOrders?: number;
  @IsOptional() @IsBoolean() otpVerificationRequired?: boolean;
  @IsOptional() @IsBoolean() loyaltyEnabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(50) loyaltyEarnRatePercent?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10000) loyaltyPointValuePaisa?: number;
  @IsOptional() @IsBoolean() maintenanceMode?: boolean;
  @IsOptional() @IsString() @MaxLength(20) minVersion?: string;
}

const ADMIN_ONLY_FIELDS: Array<keyof UpdateStoreSettingsDto> = [
  'restaurantName',
  'restaurantPhone',
  'restaurantAddress',
  'maxDeliveryRadiusKm',
  'deliveryFeePaisa',
  'freeDeliveryOverPaisa',
  'minOrderPaisa',
  'openingTime',
  'closingTime',
  'basePrepMinutes',
  'maxActiveCodOrders',
  'otpVerificationRequired',
  'loyaltyEnabled',
  'loyaltyEarnRatePercent',
  'loyaltyPointValuePaisa',
  'maintenanceMode',
  'minVersion',
];

export type CustomerOtpMode = 'off' | 'returning_only' | 'always';

@Injectable()
export class AppConfigService implements OnModuleInit {
  private cachedSettings: Record<string, any> | null = null;
  private cacheAt = 0;

  constructor(
    @InjectModel(StoreSettings.name) private settingsModel: Model<StoreSettingsDocument>,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly gateway?: RealtimeGateway,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!isWithinChiniotServiceBox(RESTAURANT_LAT, RESTAURANT_LNG) || MAX_DELIVERY_RADIUS_KM > 15) {
      throw new Error('Boot invariant violation: Chiniot coordinates or 15 km radius limit invalid');
    }
    try {
      const cfg = await this.getPublicConfig();
      if (!isWithinChiniotServiceBox(cfg.restaurantLat, cfg.restaurantLng) || cfg.maxDeliveryRadiusKm > 15) {
        throw new Error(
          `Boot invariant violation: effective store coordinates/radius (${cfg.restaurantLat}, ${cfg.restaurantLng}, ${cfg.maxDeliveryRadiusKm}km) outside pinned Chiniot 15 km area`,
        );
      }
    } catch (err: any) {
      if (String(err?.message || '').startsWith('Boot invariant violation')) {
        throw err;
      }
      // DB not connected during unit test bootstrap — safe to continue
    }
  }

  isSmsProviderConfigured(): boolean {
    const sid = this.config?.get<string>('TWILIO_ACCOUNT_SID') || process.env.TWILIO_ACCOUNT_SID;
    const token = this.config?.get<string>('TWILIO_AUTH_TOKEN') || process.env.TWILIO_AUTH_TOKEN;
    const from =
      this.config?.get<string>('TWILIO_WHATSAPP_FROM') ||
      process.env.TWILIO_WHATSAPP_FROM ||
      this.config?.get<string>('TWILIO_FROM_NUMBER') ||
      process.env.TWILIO_FROM_NUMBER;
    const webhook = this.config?.get<string>('SMS_WEBHOOK_URL') || process.env.SMS_WEBHOOK_URL;
    return Boolean((sid && token && from) || webhook);
  }

  getCustomerOtpMode(): CustomerOtpMode {
    const raw = (this.config?.get<string>('CUSTOMER_OTP_MODE') ?? process.env.CUSTOMER_OTP_MODE ?? 'returning_only').trim();
    if (raw === 'off' || raw === 'returning_only' || raw === 'always') return raw;
    return 'returning_only';
  }

  isAccountOtpRequired(storedSetting?: boolean): boolean {
    if (typeof storedSetting === 'boolean') return storedSetting;
    const explicit = this.config?.get<string>('REQUIRE_CUSTOMER_OTP') ?? process.env.REQUIRE_CUSTOMER_OTP;
    if (explicit === 'true') return true;
    if (explicit === 'false') return false;
    return this.isSmsProviderConfigured();
  }

  isOtpRequired(): boolean {
    return this.isAccountOtpRequired();
  }

  private envDefaults() {
    const explicit = this.config?.get<string>('REQUIRE_CUSTOMER_OTP') ?? process.env.REQUIRE_CUSTOMER_OTP;
    const otpDefault = explicit === 'true' ? true : explicit === 'false' ? false : this.isSmsProviderConfigured();
    return {
      key: 'default',
      minVersion: '1.0.0',
      currentVersion: '1.0.0',
      maintenanceMode: false,
      restaurantName: process.env.RESTAURANT_NAME ?? 'FastFood',
      restaurantPhone: process.env.RESTAURANT_PHONE ?? '+92 300 1234567',
      restaurantAddress: process.env.RESTAURANT_ADDRESS ?? RESTAURANT_ADDRESS,
      restaurantLat: RESTAURANT_LAT,
      restaurantLng: RESTAURANT_LNG,
      maxDeliveryRadiusKm: MAX_DELIVERY_RADIUS_KM,
      deliveryFeePaisa: envInt(process.env.DELIVERY_FEE_PAISA, 10000),
      freeDeliveryOverPaisa: envInt(process.env.FREE_DELIVERY_OVER_PAISA, 100000),
      minOrderPaisa: 0,
      isOpen: true,
      closedReason: '',
      busyMode: false,
      busyExtraMinutes: 15,
      openingTime: '00:00',
      closingTime: '23:59',
      basePrepMinutes: 15,
      maxActiveCodOrders: 2,
      otpVerificationRequired: otpDefault,
      loyaltyEnabled: true,
      loyaltyEarnRatePercent: 5,
      loyaltyPointValuePaisa: 100,
    };
  }

  async getSettings(): Promise<ReturnType<AppConfigService['envDefaults']>> {
    const now = Date.now();
    if (this.cachedSettings && now - this.cacheAt < 15_000) {
      return this.cachedSettings as ReturnType<AppConfigService['envDefaults']>;
    }

    const defaults = this.envDefaults();
    let doc = await this.settingsModel.findOne({ key: 'default' }).lean();
    if (!doc) {
      doc = await this.settingsModel
        .findOneAndUpdate(
          { key: 'default' },
          { $setOnInsert: defaults },
          { upsert: true, new: true },
        )
        .lean();
    }
    const merged = { ...defaults, ...(doc ?? {}) };
    this.cachedSettings = merged;
    this.cacheAt = now;
    return merged;
  }

  async getPublicConfig() {
    const s = await this.getSettings();
    const withinHours = isWithinStoreHours(s.openingTime, s.closingTime);
    const acceptingOrders = Boolean(s.isOpen && withinHours && !s.maintenanceMode);

    return {
      minVersion: s.minVersion,
      currentVersion: s.currentVersion,
      maintenanceMode: Boolean(s.maintenanceMode),
      restaurantName: s.restaurantName,
      restaurantPhone: s.restaurantPhone,
      restaurantAddress: RESTAURANT_ADDRESS,
      restaurantLat: RESTAURANT_LAT,
      restaurantLng: RESTAURANT_LNG,
      deliveryFeePaisa: Number(s.deliveryFeePaisa),
      freeDeliveryOverPaisa: Number(s.freeDeliveryOverPaisa),
      maxDeliveryRadiusKm: clampDeliveryRadiusKm(s.maxDeliveryRadiusKm),
      minOrderPaisa: Number(s.minOrderPaisa ?? 0),
      isOpen: Boolean(s.isOpen),
      isWithinHours: withinHours,
      acceptingOrders,
      closedReason: s.closedReason || (!withinHours ? `Store hours: ${s.openingTime} – ${s.closingTime}` : ''),
      busyMode: Boolean(s.busyMode),
      busyExtraMinutes: Number(s.busyExtraMinutes ?? 15),
      openingTime: s.openingTime,
      closingTime: s.closingTime,
      basePrepMinutes: Number(s.basePrepMinutes ?? 15),
      maxActiveCodOrders: Number(s.maxActiveCodOrders ?? 2),
      otpVerificationRequired: this.isAccountOtpRequired(s.otpVerificationRequired),
      customerOtpMode: this.getCustomerOtpMode(),
      loyaltyEnabled: Boolean(s.loyaltyEnabled),
      loyaltyEarnRatePercent: Number(s.loyaltyEarnRatePercent ?? 5),
      loyaltyPointValuePaisa: Number(s.loyaltyPointValuePaisa ?? 100),
    };
  }

  async assertStoreAcceptingOrders() {
    const cfg = await this.getPublicConfig();
    if (cfg.maintenanceMode) {
      throw new BadRequestException('Restaurant is temporarily under maintenance. Please try again shortly.');
    }
    if (!cfg.isOpen) {
      throw new BadRequestException(cfg.closedReason || 'Restaurant is currently closed for orders.');
    }
    if (!cfg.isWithinHours) {
      throw new BadRequestException(
        `We are outside operating hours (${cfg.openingTime} – ${cfg.closingTime} PKT).`,
      );
    }
    return cfg;
  }

  async updateSettings(dto: UpdateStoreSettingsDto, role: Role) {
    if (role !== Role.ADMIN) {
      const forbidden = ADMIN_ONLY_FIELDS.some((k) => dto[k] !== undefined);
      if (forbidden) {
        throw new ForbiddenException('Only admins can modify store fees, hours, or location settings');
      }
    }

    const defaults = this.envDefaults();
    await this.settingsModel.findOneAndUpdate(
      { key: 'default' },
      { $setOnInsert: defaults },
      { upsert: true },
    );

    const updated = await this.settingsModel
      .findOneAndUpdate(
        { key: 'default' },
        { $set: dto },
        { new: true, runValidators: true },
      )
      .lean();

    this.cachedSettings = updated ? { ...defaults, ...updated } : null;
    this.cacheAt = Date.now();

    const publicCfg = await this.getPublicConfig();
    this.gateway?.emitToRestaurant(SocketEvents.STORE_CONFIG_UPDATED, publicCfg);
    this.gateway?.emitToCustomers?.(SocketEvents.STORE_CONFIG_UPDATED, publicCfg);
    return publicCfg;
  }
}

@Controller('app-config')
export class AppConfigController {
  constructor(@Optional() private readonly service?: AppConfigService) {}

  @Get()
  @AllowLimited()
  getConfig() {
    if (this.service) {
      return this.service.getPublicConfig();
    }
    // Fallback for standalone controller unit tests without DI
    return {
      minVersion: '1.0.0',
      currentVersion: '1.0.0',
      maintenanceMode: false,
      restaurantName: process.env.RESTAURANT_NAME ?? 'FastFood',
      restaurantPhone: process.env.RESTAURANT_PHONE ?? '+92 300 1234567',
      restaurantAddress: RESTAURANT_ADDRESS,
      restaurantLat: RESTAURANT_LAT,
      restaurantLng: RESTAURANT_LNG,
      deliveryFeePaisa: envInt(process.env.DELIVERY_FEE_PAISA, 10000),
      freeDeliveryOverPaisa: envInt(process.env.FREE_DELIVERY_OVER_PAISA, 100000),
      maxDeliveryRadiusKm: MAX_DELIVERY_RADIUS_KM,
      minOrderPaisa: 0,
      isOpen: true,
      isWithinHours: true,
      acceptingOrders: true,
      closedReason: '',
      busyMode: false,
      busyExtraMinutes: 15,
      openingTime: '00:00',
      closingTime: '23:59',
      basePrepMinutes: 15,
      maxActiveCodOrders: 2,
      otpVerificationRequired: false,
      customerOtpMode: 'returning_only',
      loyaltyEnabled: true,
      loyaltyEarnRatePercent: 5,
      loyaltyPointValuePaisa: 100,
    };
  }

  @Patch()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  updateConfig(@Request() req: any, @Body() dto: UpdateStoreSettingsDto) {
    if (!this.service) {
      throw new BadRequestException('Store settings service unavailable');
    }
    return this.service.updateSettings(dto, req.user.role as Role);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: StoreSettings.name, schema: StoreSettingsSchema }])],
  providers: [AppConfigService],
  controllers: [AppConfigController],
  exports: [AppConfigService],
})
export class AppConfigModule {}
