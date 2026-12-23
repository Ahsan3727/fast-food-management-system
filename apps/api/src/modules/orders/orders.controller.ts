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
  Ip,
  Optional,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { OrdersService } from './orders.service';
import { OrderRecoveryService } from './order-recovery.service';
import { ReconciliationService } from './reconciliation.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionScopeGuard } from '../../common/guards/session-scope.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AllowLimited } from '../auth/decorators/allow-limited.decorator';
import { Role } from '@fastfood/shared-types';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import {
  AdminCorrectPhoneDto,
  AdminDeliverOverrideDto,
  AnalyticsQueryDto,
  AssignRiderDto,
  CancelDto,
  CashExceptionDto,
  CreateOrderDto,
  DeliverDto,
  ListOrdersQueryDto,
  MyOrdersQueryDto,
  QuoteOrderDto,
  RateOrderDto,
  RecoverRequestDto,
  RecoverVerifyDto,
  ResolveCashExceptionDto,
  TransitionDto,
  UnassignRiderDto,
} from './orders.dto';

export { CreateOrderDto, QuoteOrderDto, DeliveryAddressDto, OrderItemDto, PaymentDto } from './orders.dto';

@UseGuards(JwtAuthGuard, SessionScopeGuard)
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    @Optional() private readonly recoveryService?: OrderRecoveryService,
    @Optional() private readonly reconciliationService?: ReconciliationService,
  ) {}

  @Post('recover/request')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60_000 }, medium: { limit: 20, ttl: 3_600_000 } })
  requestRecovery(@Body() dto: RecoverRequestDto, @Ip() ip: string) {
    return this.recoveryService?.requestRecovery(dto.phone, dto.orderNumber, ip);
  }

  @Post('recover/verify')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 8, ttl: 60_000 }, medium: { limit: 30, ttl: 3_600_000 } })
  verifyRecovery(@Body() dto: RecoverVerifyDto) {
    return this.recoveryService?.verifyRecovery(dto.phone, dto.orderNumber, dto.code, {
      sessionId: dto.sessionId,
      deviceId: dto.deviceId,
      platform: dto.platform,
    });
  }

  @Post('quote')
  @AllowLimited()
  @HttpCode(HttpStatus.OK)
  quoteOrder(@Request() req: { user: AuthenticatedUser }, @Body() dto: QuoteOrderDto) {
    return this.ordersService.quote(req.user, dto);
  }

  @Post()
  @AllowLimited()
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  @HttpCode(HttpStatus.CREATED)
  createOrder(
    @Request() req: { user: AuthenticatedUser },
    @Body() dto: CreateOrderDto,
    @Ip() ip: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.create(req.user, { ...dto, idempotencyKey }, ip);
  }

  @Get('my')
  @AllowLimited()
  listMyOrders(@Request() req: { user: AuthenticatedUser }, @Query() query: MyOrdersQueryDto) {
    return this.ordersService.listForCustomer(
      req.user,
      query.page ?? 1,
      query.limit ?? 20,
      query.status,
    );
  }

  @Get('available')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getAvailable() {
    return this.ordersService.getAvailableOrders();
  }

  @Get('rider/active')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getActiveOrder(@Request() req: any) {
    return this.ordersService.getRiderActiveOrder(req.user.sub);
  }

  @Get('active')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getActiveOrders() {
    return this.ordersService.getActiveOrders();
  }

  @Get('today-summary')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getTodaySummary() {
    return this.ordersService.getTodaySummary();
  }

  @Get('analytics')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getAnalytics(@Query() query: AnalyticsQueryDto) {
    return this.ordersService.getAnalytics(query.days ?? 30);
  }

  @Get('analytics/csv')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  async getAnalyticsCsv(@Query() query: AnalyticsQueryDto, @Res() res: Response) {
    const csv = await this.ordersService.exportAnalyticsCsv(query.days ?? 30);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sales-analytics.csv"');
    res.send(csv);
  }

  @Get('reconciliation')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getReconciliation(@Query() query: AnalyticsQueryDto) {
    return this.reconciliationService?.getSummary(query.days ?? 7);
  }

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

  @Get(':id/otp')
  @AllowLimited({ ownOrderOnly: true })
  async getOtp(@Request() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    const otp = await this.ordersService.getOtpForCustomer(id, req.user);
    return { otp };
  }

  @Get(':id/tracking')
  @AllowLimited({ ownOrderOnly: true })
  getTracking(@Request() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.ordersService.getTrackingSnapshot(id, req.user, req.user.role as Role);
  }

  @Post(':id/cancel')
  @AllowLimited({ ownOrderOnly: true })
  cancelOrder(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: CancelDto,
  ) {
    return this.ordersService.cancel(id, req.user, dto.reason);
  }

  @Post(':id/rate')
  @AllowLimited({ ownOrderOnly: true })
  rateOrder(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: RateOrderDto,
  ) {
    return this.ordersService.rateOrder(id, req.user, dto.foodRating, dto.riderRating, dto.comment);
  }

  @Post(':id/claim')
  claimOrder(@Request() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.recoveryService?.claimOrder(id, req.user);
  }

  @Patch(':id/admin-contact-phone')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  adminCorrectPhone(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: AdminCorrectPhoneDto,
  ) {
    return this.recoveryService?.adminCorrectPhone(id, dto.phone, req.user.userId);
  }

  @Post(':id/accept')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  acceptOrder(@Request() req: any, @Param('id') id: string) {
    return this.ordersService.riderAccept(id, req.user.sub);
  }

  @Post(':id/deliver')
  @UseGuards(RolesGuard)
  @Throttle({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } })
  @Roles(Role.RIDER)
  deliver(@Request() req: any, @Param('id') id: string, @Body() dto: DeliverDto) {
    return this.ordersService.verifyOtpAndDeliver(id, req.user.sub, dto.otp, dto.cashCollectedPaisa);
  }

  @Post(':id/cash-exception')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  reportCashException(@Request() req: any, @Param('id') id: string, @Body() dto: CashExceptionDto) {
    return this.ordersService.reportCashException(id, req.user.sub, dto.offeredPaisa, dto.reason);
  }

  @Post(':id/admin-resolve-cash-exception')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  resolveCashException(
    @Request() req: any,
    @Param('id') id: string,
    @Body() dto: ResolveCashExceptionDto,
  ) {
    return this.ordersService.adminResolveCashException(id, req.user.sub, dto.resolution, dto.note);
  }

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
  adminDeliverOverride(
    @Request() req: any,
    @Param('id') id: string,
    @Body() dto: AdminDeliverOverrideDto,
  ) {
    return this.ordersService.adminDeliverOverride(id, req.user.sub, dto.cashCollectedPaisa, dto.note);
  }

  @Patch(':id/status')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF, Role.RIDER)
  transition(@Request() req: any, @Param('id') id: string, @Body() dto: TransitionDto) {
    return this.ordersService.transition(id, dto.status, req.user.sub, req.user.role as Role, dto.note ?? dto.reason);
  }

  @Get(':id')
  @AllowLimited({ ownOrderOnly: true })
  getById(@Request() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.ordersService.getById(id, req.user, req.user.role as Role);
  }
}
