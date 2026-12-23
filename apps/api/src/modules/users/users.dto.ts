import {
  IsString,
  IsOptional,
  IsEmail,
  MinLength,
  MaxLength,
  IsNumber,
  IsBoolean,
  IsIn,
  IsInt,
  Min,
  IsLatitude,
  IsLongitude,
} from 'class-validator';
import { Role } from '@fastfood/shared-types';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  fcmToken?: string;
}

export class UpdateAddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  label?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  addressLine!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  landmark?: string;

  @IsLatitude()
  @IsNumber()
  lat!: number;

  @IsLongitude()
  @IsNumber()
  lng!: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class EditAddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  label?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  addressLine?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  landmark?: string;

  @IsOptional()
  @IsLatitude()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateFcmTokenDto {
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  fcmToken!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  platform?: string;
}

export class UpdateUserStatusDto {
  @IsBoolean()
  isSuspended!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CreateStaffDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password!: string;

  @IsIn([Role.RIDER, Role.STAFF, Role.ADMIN])
  role!: Role;

  @IsOptional()
  @IsInt()
  @Min(0)
  fixedSalaryPaisa?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  vehicleInfo?: string;
}

export class BlockPhoneDto {
  @IsString()
  @MinLength(7)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ApplyReferralDto {
  @IsString()
  @MinLength(4)
  @MaxLength(24)
  code!: string;
}
