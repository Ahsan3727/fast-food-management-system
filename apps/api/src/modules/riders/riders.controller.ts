import { BadRequestException, Body, Controller, Get, Optional, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UsersService } from '../users/users.service';
import { RidersService } from './riders.service';
import { RiderShiftService } from './rider-shift.service';
import { SetFixedSalaryDto, SetRiderStatusDto, SettleRiderDto, SettlementQrDto } from './riders.dto';

@UseGuards(JwtAuthGuard)
@Controller('riders')
export class RidersController {
  constructor(
    private readonly ridersService: RidersService,
    private readonly usersService: UsersService,
    @Optional() private readonly shiftService?: RiderShiftService,
  ) {}

  @Get('dashboard')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getDashboard(@Request() req: any) {
    return this.ridersService.getDashboard(req.user.sub);
  }

  @Post('status')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  async setStatus(@Request() req: any, @Body() body: SetRiderStatusDto) {
    const res = await this.ridersService.setOnlineStatus(req.user.sub, body.isOnline);
    if (this.shiftService) {
      if (body.isOnline) await this.shiftService.startShift(req.user.sub).catch(() => {});
      else await this.shiftService.endShift(req.user.sub).catch(() => {});
    }
    return res;
  }

  @Get('capacity')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getCapacityReport() {
    return (
      this.shiftService?.getCapacityReport() ?? {
        onlineRiders: 0,
        activeShiftRiders: 0,
        activeDeliveriesCount: 0,
        roundTripMinutes: 15,
        ordersPerRiderPerHour: 4,
        estimatedHourlyCapacity: 0,
        targetOrdersPerHour: 500,
        recommendedFleetSizeForTarget: 125,
        utilizationPercent: 0,
        estimatedFleetEtaMinutes: 25,
      }
    );
  }

  @Get('shifts')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getShiftHistory(@Request() req: any) {
    return (
      this.shiftService?.getShiftHistory(req.user.sub) ?? {
        currentShiftStart: null,
        offersToday: 0,
        lastOfferAt: null,
        shiftHistory: [],
      }
    );
  }

  @Get('locations')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  getFleetLocations() {
    return this.ridersService.getLiveFleetLocations();
  }

  @Get('settlement-qr')
  @UseGuards(RolesGuard)
  @Roles(Role.RIDER)
  getSettlementQr(@Request() req: any) {
    return this.ridersService.createSettlementQr(req.user.sub);
  }

  @Post('settlement-qr/preview')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  previewSettlementQr(@Body() dto: SettlementQrDto) {
    return this.ridersService.previewSettlementQr(dto.token);
  }

  @Post('settlement-qr/settle')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  settleBySettlementQr(@Request() req: any, @Body() dto: SettlementQrDto) {
    return this.ridersService.settleBySettlementQr(dto.token, req.user.sub);
  }

  @Get(':userId/settlements')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async getSettlements(@Param('userId') userId: string) {
    await this.usersService.findById(userId);
    return this.ridersService.getSettlements(userId);
  }

  @Post(':userId/settle')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async settleRider(
    @Request() req: any,
    @Param('userId') userId: string,
    @Body() dto: SettleRiderDto,
  ) {
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) {
      throw new BadRequestException('Target user is not a rider');
    }
    return this.ridersService.settleRider(userId, dto.amountPaisa, req.user.sub, dto.note);
  }

  @Patch(':userId/salary')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  async setFixedSalary(
    @Param('userId') userId: string,
    @Body() dto: SetFixedSalaryDto,
  ) {
    const user = await this.usersService.findById(userId);
    if (user.role !== Role.RIDER) {
      throw new BadRequestException('Fixed salary can only be set for rider accounts');
    }
    return this.ridersService.setFixedSalary(userId, dto.fixedSalaryPaisa);
  }
}
