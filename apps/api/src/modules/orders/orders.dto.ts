import {
  IsString,
  IsOptional,
  IsArray,
  IsMongoId,
  IsInt,
  Min,
  Max,
  MaxLength,
  MinLength,
  IsLatitude,
  IsLongitude,
  IsIn,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
  IsEnum,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MAX_LINE_QTY, OrderStatus, PaymentMethod } from '@fastfood/shared-types';
import type { CashExceptionResolution } from './order-cash-exception.service';

export class OrderItemDto {
  @IsMongoId()
  menuItemId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QTY)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  sizeLabel?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  addOns?: string[];
}

export class DeliveryAddressDto {
  @IsLatitude()
  lat: number;

  @IsLongitude()
  lng: number;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  addressLine: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  landmark?: string;
}

export class PaymentDto {
  @IsIn([PaymentMethod.COD, PaymentMethod.EASYPAISA, PaymentMethod.JAZZCASH])
  method: string;
}

export class QuoteOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @ValidateNested()
  @Type(() => DeliveryAddressDto)
  deliveryAddress: DeliveryAddressDto;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  promoCode?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  redeemPoints?: number;
}

export class CreateOrderDto extends QuoteOrderDto {
  @ValidateNested()
  @Type(() => PaymentDto)
  payment: PaymentDto;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  deviceFcmToken?: string;
}

export class RecoverRequestDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsString() @MinLength(3) @MaxLength(20) orderNumber: string;
}

export class RecoverVerifyDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
  @IsString() @MinLength(3) @MaxLength(20) orderNumber: string;
  @IsString() @Length(6, 6) code: string;
  @IsOptional() @IsString() @MaxLength(128) sessionId?: string;
  @IsOptional() @IsString() @MaxLength(128) deviceId?: string;
  @IsOptional() @IsString() @MaxLength(30) platform?: string;
}

export class AdminCorrectPhoneDto {
  @IsString() @MinLength(7) @MaxLength(20) phone: string;
}

export class TransitionDto {
  @IsEnum(OrderStatus) status: OrderStatus;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class DeliverDto {
  @IsString() @Length(6, 6) otp: string;
  @IsInt() @Min(0) cashCollectedPaisa: number;
}

export class CashExceptionDto {
  @IsInt() @Min(0) offeredPaisa: number;
  @IsString() @MinLength(3) @MaxLength(300) reason: string;
}

export class ResolveCashExceptionDto {
  @IsIn(['accept_shortage', 'charge_rider', 'customer_receivable', 'reverse_cash'])
  resolution: CashExceptionResolution;

  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class AdminDeliverOverrideDto {
  @IsInt() @Min(0) cashCollectedPaisa: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class AssignRiderDto {
  @IsMongoId() riderId: string;
}

export class UnassignRiderDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class CancelDto {
  @IsString() @MinLength(2) @MaxLength(300) reason: string;
}

export class RateOrderDto {
  @IsInt() @Min(1) @Max(5) foodRating: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) riderRating?: number;
  @IsOptional() @IsString() @MaxLength(400) comment?: string;
}

export class PaginationQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class MyOrdersQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(30) status?: string;
}

export class ListOrdersQueryDto extends PaginationQueryDto {
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsString() @MaxLength(60) search?: string;
}

export class AnalyticsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
}
