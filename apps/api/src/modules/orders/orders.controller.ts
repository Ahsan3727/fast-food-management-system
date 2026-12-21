import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { MAX_LINE_QTY, OrderStatus, Role } from '@fastfood/shared-types';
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
  @IsIn(['cod'])
  method: string;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @ValidateNested()
  @Type(() => DeliveryAddressDto)
  deliveryAddress: DeliveryAddressDto;

  @ValidateNested()
  @Type(() => PaymentDto)
  payment: PaymentDto;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  promoCode?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  redeemPoints?: number;
}

class TransitionDto {
  @IsEnum(OrderStatus) status: OrderStatus;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

class DeliverDto {
  @IsString() @Length(6, 6) otp: string;
  @IsInt() @Min(0) cashCollectedPaisa: number;
}

class AdminDeliverOverrideDto {
  @IsInt() @Min(0) cashCollectedPaisa: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class AssignRiderDto {
  @IsMongoId() riderId: string;
}

class UnassignRiderDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

class CancelDto {
  @IsString() @MinLength(2) @MaxLength(300) reason: string;
}

class RateOrderDto {
  @IsInt() @Min(1) @Max(5) foodRating: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) riderRating?: number;
  @IsOptional() @IsString() @MaxLength(400) comment?: string;
}

class PaginationQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

class ListOrdersQueryDto extends PaginationQueryDto {
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsString() @MaxLength(60) search?: string;
}

class AnalyticsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
}

@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // ── Customer: place order ─────────────────────────────
  @Post()
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  @HttpCode(HttpStatus.CREATED)
  createOrder(
    @Request() req: any,
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.create(req.user.sub, { ...dto, idempotencyKey });
  }

  // ── Customer: list my orders ──────────────────────────
  @Get('my')
  listMyOrders(@Request() req: any, @Query() query: PaginationQueryDto) {
    return this.ordersService.listForCustomer(req.user.sub, query.page ?? 1, query.limit ?? 20);
  }

  // ── Customer: get delivery OTP (returns JSON { otp }) ─
  @Get(':id/otp')
  async getOtp(@Request() req: any, @Param('id') id: string) {
    const otp = await this.ordersService.getOtpForCustomer(id, req.user.sub);
    return { otp };
  }

  // ── Tracking snapshot + cached rider GPS ──────────────
  @Get(':id/tracking')
  getTracking(@Request() req: any, @Param('id') id: string) {
    return this.ordersService.getTrackingSnapshot(id, req.user.sub, req.user.role as Role);
  }

  // ── Customer: cancel ──────────────────────────────────
  @Post(':id/cancel')
  cancelOrder(@Request() req: any, @Param('id') id: string, @Body() dto: CancelDto) {
    return this.ordersService.cancel(id, req.user.sub, dto.reason);
  }

  // ── Customer: rate delivered order ────────────────────
  @Post(':id/rate')
  rateOrder(@Request() req: any, @Param('id') id: string, @Body() dto: RateOrderDto) {
    return this.ordersService.rateOrder(
      id,
      req.user.sub,
      dto.foodRating,
      dto.riderRating,
      dto.comment,
    );
  }

  // ── Rider: available orders ───────────────────────────
  @Get('available')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getAvailable() {
    return this.ordersService.getAvailableOrders();
  }

  // ── Rider: accept (atomic) ────────────────────────────
  @Post(':id/accept')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  acceptOrder(@Request() req: any, @Param('id') id: string) {
    return this.ordersService.riderAccept(id, req.user.sub);
  }

  // ── Rider: active order ───────────────────────────────
  @Get('rider/active')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getActiveOrder(@Request() req: any) {
    return this.ordersService.getRiderActiveOrder(req.user.sub);
  }

  // ── Rider: deliver with OTP ───────────────────────────
  @Post(':id/deliver')
  @UseGuards(RolesGuard)
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  @Roles(Role.RIDER)
  deliver(@Request() req: any, @Param('id') id: string, @Body() dto: DeliverDto) {
    return this.ordersService.verifyOtpAndDeliver(id, req.user.sub, dto.otp, dto.cashCollectedPaisa);
  }

  // ── Admin / Staff: assign / unassign / override ───────
  @Post(':id/assign-rider')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  assignRider(@Request() req: any, @Param('id') id: string, @Body() dto: AssignRiderDto) {
    return this.ordersService.assignRider(id, dto.riderId, req.user.sub);
  }

  @Post(':id/unassign-rider')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  unassignRider(@Request() req: any, @Param('id') id: string, @Body() dto: UnassignRiderDto) {
    return this.ordersService.unassignRider(id, req.user.sub, dto.reason);
  }

  @Post(':id/admin-deliver-override')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  adminDeliverOverride(@Request() req: any, @Param('id') id: string, @Body() dto: AdminDeliverOverrideDto) {
    return this.ordersService.adminDeliverOverride(id, req.user.sub, dto.cashCollectedPaisa, dto.note);
  }

  // ── Admin / Staff: all orders & today summary ─────────
  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  listAll(@Query() query: ListOrdersQueryDto) {
    return this.ordersService.listAll(
      query.status,
      query.page ?? 1,
      query.limit ?? 50,
      query.search,
    );
  }

  @Get('today-summary')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getTodaySummary() {
    return this.ordersService.getTodaySummary();
  }

  // ── Admin / Staff: transition status ─────────────────
  @Patch(':id/status')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF, Role.RIDER)
  transition(@Request() req: any, @Param('id') id: string, @Body() dto: TransitionDto) {
    return this.ordersService.transition(
      id,
      dto.status,
      req.user.sub,
      req.user.role as Role,
      dto.note ?? dto.reason,
    );
  }

  // ── Admin / Staff: analytics summary ─────────────────
  @Get('analytics')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getAnalytics(@Query() query: AnalyticsQueryDto) {
    return this.ordersService.getAnalytics(query.days ?? 30);
  }

  // ── Any authenticated: get by ID ──────────────────────
  @Get(':id')
  getById(@Request() req: any, @Param('id') id: string) {
    return this.ordersService.getById(id, req.user.sub, req.user.role as Role);
  }
}
