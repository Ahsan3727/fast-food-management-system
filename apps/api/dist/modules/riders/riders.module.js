"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RidersModule = exports.RidersService = exports.RiderSchema = exports.Rider = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("@nestjs/mongoose");
const mongoose_3 = require("mongoose");
const config_1 = require("@nestjs/config");
const crypto_1 = require("crypto");
const class_validator_1 = require("class-validator");
const shared_types_1 = require("@fastfood/shared-types");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../auth/guards/roles.guard");
const roles_decorator_1 = require("../auth/decorators/roles.decorator");
const users_module_1 = require("../users/users.module");
const users_service_1 = require("../users/users.service");
const realtime_gateway_1 = require("../../realtime/realtime.gateway");
const redis_service_1 = require("../../redis/redis.service");
class SetRiderStatusDto {
    isOnline;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SetRiderStatusDto.prototype, "isOnline", void 0);
class SettleRiderDto {
    amountPaisa;
    note;
}
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SettleRiderDto.prototype, "amountPaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], SettleRiderDto.prototype, "note", void 0);
class SetFixedSalaryDto {
    fixedSalaryPaisa;
}
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SetFixedSalaryDto.prototype, "fixedSalaryPaisa", void 0);
class SettlementQrDto {
    token;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], SettlementQrDto.prototype, "token", void 0);
const SETTLEMENT_QR_TTL_MS = 30 * 60 * 1000;
let Rider = class Rider {
    userId;
    isOnline;
    totalDeliveries;
    unsettledCashPaisa;
    fixedSalaryPaisa;
    ratingAvg;
    ratingCount;
    ratingSum;
    settlements;
};
exports.Rider = Rider;
__decorate([
    (0, mongoose_2.Prop)({ required: true }),
    __metadata("design:type", String)
], Rider.prototype, "userId", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: false }),
    __metadata("design:type", Boolean)
], Rider.prototype, "isOnline", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0 }),
    __metadata("design:type", Number)
], Rider.prototype, "totalDeliveries", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0, min: 0 }),
    __metadata("design:type", Number)
], Rider.prototype, "unsettledCashPaisa", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0, min: 0 }),
    __metadata("design:type", Number)
], Rider.prototype, "fixedSalaryPaisa", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0, min: 0, max: 5 }),
    __metadata("design:type", Number)
], Rider.prototype, "ratingAvg", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0, min: 0 }),
    __metadata("design:type", Number)
], Rider.prototype, "ratingCount", void 0);
__decorate([
    (0, mongoose_2.Prop)({ default: 0, min: 0 }),
    __metadata("design:type", Number)
], Rider.prototype, "ratingSum", void 0);
__decorate([
    (0, mongoose_2.Prop)({
        type: [
            {
                amountPaisa: Number,
                settledBy: String,
                note: String,
                settledAt: Date,
            },
        ],
        default: [],
    }),
    __metadata("design:type", Array)
], Rider.prototype, "settlements", void 0);
exports.Rider = Rider = __decorate([
    (0, mongoose_2.Schema)({ timestamps: true })
], Rider);
exports.RiderSchema = mongoose_2.SchemaFactory.createForClass(Rider);
exports.RiderSchema.index({ userId: 1 }, { unique: true });
let RidersService = class RidersService {
    riderModel;
    usersService;
    config;
    gateway;
    redis;
    constructor(riderModel, usersService, config, gateway, redis) {
        this.riderModel = riderModel;
        this.usersService = usersService;
        this.config = config;
        this.gateway = gateway;
        this.redis = redis;
    }
    async setOnlineStatus(userId, isOnline) {
        await this.usersService.setOnlineStatus(userId, isOnline);
        const updated = await this.riderModel.findOneAndUpdate({ userId }, { $set: { isOnline } }, { upsert: true, new: true });
        this.gateway?.syncRiderAvailabilityRoom(userId, isOnline);
        if (!isOnline) {
            await this.redis?.deleteRiderLocation(userId);
        }
        this.gateway?.emitToRestaurant(shared_types_1.SocketEvents.RIDER_STATUS_CHANGED, { userId, isOnline });
        return updated;
    }
    async getDashboard(userId) {
        const rider = await this.riderModel.findOne({ userId }).lean();
        return {
            isOnline: rider?.isOnline ?? false,
            unsettledCashPaisa: rider?.unsettledCashPaisa ?? 0,
            totalDeliveries: rider?.totalDeliveries ?? 0,
            fixedSalaryPaisa: rider?.fixedSalaryPaisa ?? 0,
            ratingAvg: rider?.ratingAvg ?? 0,
            ratingCount: rider?.ratingCount ?? 0,
        };
    }
    async setFixedSalary(userId, fixedSalaryPaisa) {
        const updated = await this.riderModel
            .findOneAndUpdate({ userId }, {
            $set: { fixedSalaryPaisa },
            $setOnInsert: { userId, isOnline: false, totalDeliveries: 0, unsettledCashPaisa: 0, settlements: [] },
        }, { upsert: true, new: true })
            .lean();
        return {
            userId,
            fixedSalaryPaisa: updated?.fixedSalaryPaisa ?? 0,
        };
    }
    async addUnsettledCash(userId, amountPaisa) {
        await this.riderModel.findOneAndUpdate({ userId }, { $inc: { unsettledCashPaisa: amountPaisa, totalDeliveries: 1 } }, { upsert: true });
    }
    async applyRiderRating(userId, rating) {
        const updated = await this.riderModel.findOneAndUpdate({ userId }, {
            $inc: { ratingCount: 1, ratingSum: rating },
            $setOnInsert: { userId, isOnline: false, totalDeliveries: 0, unsettledCashPaisa: 0, fixedSalaryPaisa: 0, settlements: [] },
        }, { upsert: true, new: true });
        if (updated && updated.ratingCount > 0) {
            const avg = Math.round((updated.ratingSum / updated.ratingCount) * 10) / 10;
            await this.riderModel.updateOne({ userId }, { $set: { ratingAvg: avg } });
        }
    }
    async getSettlements(userId) {
        const rider = await this.riderModel
            .findOne({ userId })
            .select('userId settlements unsettledCashPaisa fixedSalaryPaisa totalDeliveries')
            .lean();
        if (!rider) {
            return { userId, unsettledCashPaisa: 0, fixedSalaryPaisa: 0, totalDeliveries: 0, settlements: [] };
        }
        const rows = (rider.settlements ?? []).slice().reverse();
        const adminIds = [...new Set(rows.map((s) => String(s.settledBy)).filter(Boolean))];
        const admins = adminIds.length > 0 ? await this.usersService.findManyByIds(adminIds) : [];
        const adminMap = new Map(admins.map((a) => [a._id, a]));
        return {
            userId,
            unsettledCashPaisa: rider.unsettledCashPaisa ?? 0,
            fixedSalaryPaisa: rider.fixedSalaryPaisa ?? 0,
            totalDeliveries: rider.totalDeliveries ?? 0,
            settlements: rows.map((s) => ({
                amountPaisa: Number(s.amountPaisa ?? 0),
                settledBy: String(s.settledBy ?? ''),
                settledByName: adminMap.get(String(s.settledBy ?? ''))?.name ?? null,
                note: s.note ?? '',
                settledAt: s.settledAt ? new Date(s.settledAt).toISOString() : null,
            })),
        };
    }
    async settleRider(userId, amountPaisa, adminId, note) {
        const existing = await this.riderModel.findOne({ userId }).lean();
        if (!existing || (existing.unsettledCashPaisa ?? 0) <= 0) {
            throw new common_1.BadRequestException('Rider has no unsettled cash');
        }
        const updated = await this.riderModel.findOneAndUpdate({ userId, unsettledCashPaisa: { $gte: amountPaisa } }, {
            $inc: { unsettledCashPaisa: -amountPaisa },
            $push: {
                settlements: {
                    amountPaisa,
                    settledBy: adminId,
                    note,
                    settledAt: new Date(),
                },
            },
        }, { new: true });
        if (!updated) {
            throw new common_1.BadRequestException(`Settlement amount (${amountPaisa}) exceeds rider unsettled cash (${existing.unsettledCashPaisa})`);
        }
        // When balance reaches 0, mark collected COD orders as settled
        if (updated.unsettledCashPaisa === 0 && this.riderModel?.db?.collection) {
            try {
                await this.riderModel.db.collection('orders').updateMany({
                    riderId: userId,
                    status: shared_types_1.OrderStatus.DELIVERED,
                    'payment.method': shared_types_1.PaymentMethod.COD,
                    'payment.status': shared_types_1.PaymentStatus.COLLECTED,
                }, { $set: { 'payment.status': shared_types_1.PaymentStatus.SETTLED } });
            }
            catch {
                // non-fatal if db helper mocked in unit tests
            }
        }
        this.gateway?.emitToRestaurant(shared_types_1.SocketEvents.RIDER_STATUS_CHANGED, { userId, unsettledCashPaisa: updated.unsettledCashPaisa });
        return {
            userId,
            settledAmountPaisa: amountPaisa,
            unsettledCashPaisa: updated.unsettledCashPaisa,
            totalDeliveries: updated.totalDeliveries,
        };
    }
    // ── Live Fleet Locations (for Admin Live Fleet Map) ────
    async getLiveFleetLocations() {
        const page = await this.usersService.listAllPaginated(shared_types_1.Role.RIDER, 1, 100);
        const riders = page.items.filter((r) => !r.isSuspended);
        const riderIds = riders.map((r) => String(r._id));
        const locMap = this.redis
            ? await this.redis.getRiderLocations(riderIds)
            : new Map();
        let activeOrdersByRider = new Map();
        if (this.riderModel?.db?.collection && riderIds.length > 0) {
            const activeOrders = await this.riderModel.db
                .collection('orders')
                .find({
                riderId: { $in: riderIds },
                status: { $in: [shared_types_1.OrderStatus.RIDER_ASSIGNED, shared_types_1.OrderStatus.PICKED_UP] },
            })
                .project({ _id: 1, riderId: 1, orderNumber: 1, status: 1 })
                .toArray();
            activeOrdersByRider = new Map(activeOrders.map((o) => [
                String(o.riderId),
                { orderId: String(o._id), orderNumber: String(o.orderNumber), status: String(o.status) },
            ]));
        }
        return riders.map((r) => {
            const id = String(r._id);
            const loc = locMap.get(id) ?? null;
            return {
                riderId: id,
                name: r.name,
                phone: r.phone ?? null,
                isOnline: Boolean(r.isOnline),
                location: loc,
                activeOrder: activeOrdersByRider.get(id) ?? null,
            };
        });
    }
    // ── Settlement QR ──────────────────────────────────────
    signSettlementQr(userId, exp) {
        return (0, crypto_1.createHmac)('sha256', this.config.get('JWT_SECRET') ?? '')
            .update(`rider-settlement:${userId}:${exp}`)
            .digest('base64url');
    }
    createSettlementQr(userId) {
        const exp = Date.now() + SETTLEMENT_QR_TTL_MS;
        const payload = Buffer.from(JSON.stringify({ userId, exp })).toString('base64url');
        return {
            token: `${payload}.${this.signSettlementQr(userId, exp)}`,
            expiresAt: new Date(exp).toISOString(),
        };
    }
    riderIdFromSettlementQr(token) {
        const [payload, signature] = token.split('.');
        if (!payload || !signature) {
            throw new common_1.BadRequestException('Invalid settlement QR code');
        }
        let parsed;
        try {
            parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        }
        catch {
            throw new common_1.BadRequestException('Invalid settlement QR code');
        }
        if (!parsed.userId || !parsed.exp) {
            throw new common_1.BadRequestException('Invalid settlement QR code');
        }
        const expected = Buffer.from(this.signSettlementQr(parsed.userId, parsed.exp));
        const given = Buffer.from(signature);
        if (given.length !== expected.length || !(0, crypto_1.timingSafeEqual)(given, expected)) {
            throw new common_1.BadRequestException('Invalid settlement QR code');
        }
        if (parsed.exp < Date.now()) {
            throw new common_1.BadRequestException('Settlement QR code expired — ask the rider to refresh it');
        }
        return parsed.userId;
    }
    async previewSettlementQr(token) {
        const userId = this.riderIdFromSettlementQr(token);
        const user = await this.usersService.findById(userId);
        if (user.role !== shared_types_1.Role.RIDER) {
            throw new common_1.BadRequestException('This QR code does not belong to a rider');
        }
        const rider = await this.riderModel.findOne({ userId }).lean();
        return {
            userId,
            name: user.name,
            phone: user.phone ?? null,
            unsettledCashPaisa: rider?.unsettledCashPaisa ?? 0,
            fixedSalaryPaisa: rider?.fixedSalaryPaisa ?? 0,
            totalDeliveries: rider?.totalDeliveries ?? 0,
        };
    }
    async settleBySettlementQr(token, adminId) {
        const userId = this.riderIdFromSettlementQr(token);
        const rider = await this.riderModel.findOne({ userId }).lean();
        const amountPaisa = rider?.unsettledCashPaisa ?? 0;
        if (amountPaisa <= 0) {
            return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
        }
        try {
            const result = await this.settleRider(userId, amountPaisa, adminId, 'Settlement QR');
            return {
                userId,
                settledAmountPaisa: result.settledAmountPaisa,
                unsettledCashPaisa: result.unsettledCashPaisa,
                alreadySettled: false,
            };
        }
        catch (err) {
            // Handle concurrent double-tap safely: if balance became 0 while settling, treat as idempotent
            const latest = await this.riderModel.findOne({ userId }).lean();
            if ((latest?.unsettledCashPaisa ?? 0) === 0) {
                return { userId, settledAmountPaisa: 0, unsettledCashPaisa: 0, alreadySettled: true };
            }
            throw err;
        }
    }
};
exports.RidersService = RidersService;
exports.RidersService = RidersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(Rider.name)),
    __param(3, (0, common_1.Optional)()),
    __param(4, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [mongoose_3.Model,
        users_service_1.UsersService,
        config_1.ConfigService,
        realtime_gateway_1.RealtimeGateway,
        redis_service_1.RedisService])
], RidersService);
let RidersController = class RidersController {
    ridersService;
    usersService;
    constructor(ridersService, usersService) {
        this.ridersService = ridersService;
        this.usersService = usersService;
    }
    getDashboard(req) {
        return this.ridersService.getDashboard(req.user.sub);
    }
    setStatus(req, body) {
        return this.ridersService.setOnlineStatus(req.user.sub, body.isOnline);
    }
    getFleetLocations() {
        return this.ridersService.getLiveFleetLocations();
    }
    getSettlementQr(req) {
        return this.ridersService.createSettlementQr(req.user.sub);
    }
    previewSettlementQr(dto) {
        return this.ridersService.previewSettlementQr(dto.token);
    }
    settleBySettlementQr(req, dto) {
        return this.ridersService.settleBySettlementQr(dto.token, req.user.sub);
    }
    async getSettlements(userId) {
        await this.usersService.findById(userId);
        return this.ridersService.getSettlements(userId);
    }
    async settleRider(req, userId, dto) {
        const user = await this.usersService.findById(userId);
        if (user.role !== shared_types_1.Role.RIDER) {
            throw new common_1.BadRequestException('Target user is not a rider');
        }
        return this.ridersService.settleRider(userId, dto.amountPaisa, req.user.sub, dto.note);
    }
    async setFixedSalary(userId, dto) {
        const user = await this.usersService.findById(userId);
        if (user.role !== shared_types_1.Role.RIDER) {
            throw new common_1.BadRequestException('Fixed salary can only be set for rider accounts');
        }
        return this.ridersService.setFixedSalary(userId, dto.fixedSalaryPaisa);
    }
};
__decorate([
    (0, common_1.Get)('dashboard'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "getDashboard", null);
__decorate([
    (0, common_1.Post)('status'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, SetRiderStatusDto]),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "setStatus", null);
__decorate([
    (0, common_1.Get)('locations'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "getFleetLocations", null);
__decorate([
    (0, common_1.Get)('settlement-qr'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "getSettlementQr", null);
__decorate([
    (0, common_1.Post)('settlement-qr/preview'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SettlementQrDto]),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "previewSettlementQr", null);
__decorate([
    (0, common_1.Post)('settlement-qr/settle'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, SettlementQrDto]),
    __metadata("design:returntype", void 0)
], RidersController.prototype, "settleBySettlementQr", null);
__decorate([
    (0, common_1.Get)(':userId/settlements'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('userId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], RidersController.prototype, "getSettlements", null);
__decorate([
    (0, common_1.Post)(':userId/settle'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('userId')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, SettleRiderDto]),
    __metadata("design:returntype", Promise)
], RidersController.prototype, "settleRider", null);
__decorate([
    (0, common_1.Patch)(':userId/salary'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('userId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, SetFixedSalaryDto]),
    __metadata("design:returntype", Promise)
], RidersController.prototype, "setFixedSalary", null);
RidersController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Controller)('riders'),
    __metadata("design:paramtypes", [RidersService,
        users_service_1.UsersService])
], RidersController);
let RidersModule = class RidersModule {
};
exports.RidersModule = RidersModule;
exports.RidersModule = RidersModule = __decorate([
    (0, common_1.Module)({
        imports: [
            mongoose_1.MongooseModule.forFeature([{ name: Rider.name, schema: exports.RiderSchema }]),
            users_module_1.UsersModule,
        ],
        providers: [RidersService],
        controllers: [RidersController],
        exports: [RidersService],
    })
], RidersModule);
//# sourceMappingURL=riders.module.js.map