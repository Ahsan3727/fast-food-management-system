import { IsString, IsOptional, IsEmail, MinLength, MaxLength, IsNumber, IsBoolean, IsIn, IsInt, Min } from 'class-validator';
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
  @IsString()
  addressLine!: string;

  @IsOptional()
  @IsString()
  landmark?: string;

  @IsNumber()
  lat!: number;

  @IsNumber()
  lng!: number;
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
}
