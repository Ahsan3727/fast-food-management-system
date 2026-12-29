import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_ADDRESS,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  clampDeliveryRadiusKm,
  isWithinStoreHours,
} from '@fastfood/utils';
import { envInt } from '../../common/env';
import type { CustomerOtpMode } from './app-config.module';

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
  @IsOptional() @IsString() @MaxLength(20) riderMinVersion?: string;
  @IsOptional() @IsString() @MaxLength(20) customerLatestVersion?: string;
  @IsOptional()
  @IsString()
  @ValidateIf((_o, v) => typeof v === 'string' && v.length > 0)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  customerUpdateUrl?: string;
  @IsOptional() @IsString() @MaxLength(20) riderLatestVersion?: string;
  @IsOptional()
  @IsString()
  @ValidateIf((_o, v) => typeof v === 'string' && v.length > 0)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  riderUpdateUrl?: string;
  @IsOptional() @IsString() @MaxLength(20) customerOtaVersion?: string;
  @IsOptional()
  @IsString()
  @ValidateIf((_o, v) => typeof v === 'string' && v.length > 0)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  customerOtaUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) customerOtaChecksum?: string;
  @IsOptional() @IsString() @MaxLength(20) riderOtaVersion?: string;
  @IsOptional()
  @IsString()
  @ValidateIf((_o, v) => typeof v === 'string' && v.length > 0)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  riderOtaUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) riderOtaChecksum?: string;
}

export const ADMIN_ONLY_FIELDS: Array<keyof UpdateStoreSettingsDto> = [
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
  'riderMinVersion',
  'customerLatestVersion',
  'customerUpdateUrl',
  'riderLatestVersion',
  'riderUpdateUrl',
  'customerOtaVersion',
  'customerOtaUrl',
  'customerOtaChecksum',
  'riderOtaVersion',
  'riderOtaUrl',
  'riderOtaChecksum',
];

export function buildStoreConfigDefaults(otpDefault: boolean) {
  return {
    key: 'default',
    minVersion: '1.0.0',
    currentVersion: '1.0.0',
    riderMinVersion: '1.0.0',
    customerLatestVersion: '1.0.0',
    customerUpdateUrl: process.env.CUSTOMER_UPDATE_URL ?? '',
    riderLatestVersion: '1.0.0',
    riderUpdateUrl: process.env.RIDER_UPDATE_URL ?? '',
    customerOtaVersion: '',
    customerOtaUrl: '',
    customerOtaChecksum: '',
    riderOtaVersion: '',
    riderOtaUrl: '',
    riderOtaChecksum: '',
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

export function mapPublicStoreConfig(
  s: ReturnType<typeof buildStoreConfigDefaults>,
  otpRequired: boolean,
  customerOtpMode: CustomerOtpMode,
) {
  const withinHours = isWithinStoreHours(s.openingTime, s.closingTime);
  const acceptingOrders = Boolean(s.isOpen && withinHours && !s.maintenanceMode);

  return {
    minVersion: String(s.minVersion || '1.0.0'),
    currentVersion: String(s.currentVersion || '1.0.0'),
    riderMinVersion: String(s.riderMinVersion || '1.0.0'),
    customerLatestVersion: String(s.customerLatestVersion || s.minVersion || '1.0.0'),
    customerUpdateUrl: String(s.customerUpdateUrl || ''),
    riderLatestVersion: String(s.riderLatestVersion || s.riderMinVersion || '1.0.0'),
    riderUpdateUrl: String(s.riderUpdateUrl || ''),
    customerOtaVersion: String(s.customerOtaVersion || ''),
    customerOtaUrl: String(s.customerOtaUrl || ''),
    customerOtaChecksum: String(s.customerOtaChecksum || ''),
    riderOtaVersion: String(s.riderOtaVersion || ''),
    riderOtaUrl: String(s.riderOtaUrl || ''),
    riderOtaChecksum: String(s.riderOtaChecksum || ''),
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
    otpVerificationRequired: otpRequired,
    customerOtpMode,
    loyaltyEnabled: Boolean(s.loyaltyEnabled),
    loyaltyEarnRatePercent: Number(s.loyaltyEarnRatePercent ?? 5),
    loyaltyPointValuePaisa: Number(s.loyaltyPointValuePaisa ?? 100),
  };
}
