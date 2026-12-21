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
exports.OrdersController = exports.CreateOrderDto = exports.PaymentDto = exports.DeliveryAddressDto = exports.OrderItemDto = void 0;
const common_1 = require("@nestjs/common");
const throttler_1 = require("@nestjs/throttler");
const orders_service_1 = require("./orders.service");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../auth/guards/roles.guard");
const roles_decorator_1 = require("../auth/decorators/roles.decorator");
const shared_types_1 = require("@fastfood/shared-types");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
class OrderItemDto {
    menuItemId;
    quantity;
    sizeLabel;
    addOns;
}
exports.OrderItemDto = OrderItemDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], OrderItemDto.prototype, "menuItemId", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(shared_types_1.MAX_LINE_QTY),
    __metadata("design:type", Number)
], OrderItemDto.prototype, "quantity", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], OrderItemDto.prototype, "sizeLabel", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], OrderItemDto.prototype, "addOns", void 0);
class DeliveryAddressDto {
    lat;
    lng;
    addressLine;
    landmark;
}
exports.DeliveryAddressDto = DeliveryAddressDto;
__decorate([
    (0, class_validator_1.IsLatitude)(),
    __metadata("design:type", Number)
], DeliveryAddressDto.prototype, "lat", void 0);
__decorate([
    (0, class_validator_1.IsLongitude)(),
    __metadata("design:type", Number)
], DeliveryAddressDto.prototype, "lng", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], DeliveryAddressDto.prototype, "addressLine", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], DeliveryAddressDto.prototype, "landmark", void 0);
class PaymentDto {
    method;
}
exports.PaymentDto = PaymentDto;
__decorate([
    (0, class_validator_1.IsIn)(['cod']),
    __metadata("design:type", String)
], PaymentDto.prototype, "method", void 0);
class CreateOrderDto {
    items;
    deliveryAddress;
    payment;
    notes;
    promoCode;
    redeemPoints;
}
exports.CreateOrderDto = CreateOrderDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderItemDto),
    __metadata("design:type", Array)
], CreateOrderDto.prototype, "items", void 0);
__decorate([
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => DeliveryAddressDto),
    __metadata("design:type", DeliveryAddressDto)
], CreateOrderDto.prototype, "deliveryAddress", void 0);
__decorate([
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PaymentDto),
    __metadata("design:type", PaymentDto)
], CreateOrderDto.prototype, "payment", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "notes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "promoCode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "redeemPoints", void 0);
class TransitionDto {
    status;
    note;
    reason;
}
__decorate([
    (0, class_validator_1.IsEnum)(shared_types_1.OrderStatus),
    __metadata("design:type", String)
], TransitionDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], TransitionDto.prototype, "note", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], TransitionDto.prototype, "reason", void 0);
class DeliverDto {
    otp;
    cashCollectedPaisa;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(6, 6),
    __metadata("design:type", String)
], DeliverDto.prototype, "otp", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], DeliverDto.prototype, "cashCollectedPaisa", void 0);
class AdminDeliverOverrideDto {
    cashCollectedPaisa;
    note;
}
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], AdminDeliverOverrideDto.prototype, "cashCollectedPaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], AdminDeliverOverrideDto.prototype, "note", void 0);
class AssignRiderDto {
    riderId;
}
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], AssignRiderDto.prototype, "riderId", void 0);
class UnassignRiderDto {
    reason;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], UnassignRiderDto.prototype, "reason", void 0);
class CancelDto {
    reason;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], CancelDto.prototype, "reason", void 0);
class RateOrderDto {
    foodRating;
    riderRating;
    comment;
}
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(5),
    __metadata("design:type", Number)
], RateOrderDto.prototype, "foodRating", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(5),
    __metadata("design:type", Number)
], RateOrderDto.prototype, "riderRating", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(400),
    __metadata("design:type", String)
], RateOrderDto.prototype, "comment", void 0);
class PaginationQueryDto {
    page;
    limit;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], PaginationQueryDto.prototype, "page", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], PaginationQueryDto.prototype, "limit", void 0);
class ListOrdersQueryDto extends PaginationQueryDto {
    status;
    search;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(shared_types_1.OrderStatus),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "search", void 0);
class AnalyticsQueryDto {
    days;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(365),
    __metadata("design:type", Number)
], AnalyticsQueryDto.prototype, "days", void 0);
let OrdersController = class OrdersController {
    ordersService;
    constructor(ordersService) {
        this.ordersService = ordersService;
    }
    // ── Customer: place order ─────────────────────────────
    createOrder(req, dto, idempotencyKey) {
        return this.ordersService.create(req.user.sub, { ...dto, idempotencyKey });
    }
    // ── Customer: list my orders ──────────────────────────
    listMyOrders(req, query) {
        return this.ordersService.listForCustomer(req.user.sub, query.page ?? 1, query.limit ?? 20);
    }
    // ── Customer: get delivery OTP (returns JSON { otp }) ─
    async getOtp(req, id) {
        const otp = await this.ordersService.getOtpForCustomer(id, req.user.sub);
        return { otp };
    }
    // ── Tracking snapshot + cached rider GPS ──────────────
    getTracking(req, id) {
        return this.ordersService.getTrackingSnapshot(id, req.user.sub, req.user.role);
    }
    // ── Customer: cancel ──────────────────────────────────
    cancelOrder(req, id, dto) {
        return this.ordersService.cancel(id, req.user.sub, dto.reason);
    }
    // ── Customer: rate delivered order ────────────────────
    rateOrder(req, id, dto) {
        return this.ordersService.rateOrder(id, req.user.sub, dto.foodRating, dto.riderRating, dto.comment);
    }
    // ── Rider: available orders ───────────────────────────
    getAvailable() {
        return this.ordersService.getAvailableOrders();
    }
    // ── Rider: accept (atomic) ────────────────────────────
    acceptOrder(req, id) {
        return this.ordersService.riderAccept(id, req.user.sub);
    }
    // ── Rider: active order ───────────────────────────────
    getActiveOrder(req) {
        return this.ordersService.getRiderActiveOrder(req.user.sub);
    }
    // ── Rider: deliver with OTP ───────────────────────────
    deliver(req, id, dto) {
        return this.ordersService.verifyOtpAndDeliver(id, req.user.sub, dto.otp, dto.cashCollectedPaisa);
    }
    // ── Admin / Staff: assign / unassign / override ───────
    assignRider(req, id, dto) {
        return this.ordersService.assignRider(id, dto.riderId, req.user.sub);
    }
    unassignRider(req, id, dto) {
        return this.ordersService.unassignRider(id, req.user.sub, dto.reason);
    }
    adminDeliverOverride(req, id, dto) {
        return this.ordersService.adminDeliverOverride(id, req.user.sub, dto.cashCollectedPaisa, dto.note);
    }
    // ── Admin / Staff: all orders & today summary ─────────
    listAll(query) {
        return this.ordersService.listAll(query.status, query.page ?? 1, query.limit ?? 50, query.search);
    }
    getTodaySummary() {
        return this.ordersService.getTodaySummary();
    }
    // ── Admin / Staff: transition status ─────────────────
    transition(req, id, dto) {
        return this.ordersService.transition(id, dto.status, req.user.sub, req.user.role, dto.note ?? dto.reason);
    }
    // ── Admin / Staff: analytics summary ─────────────────
    getAnalytics(query) {
        return this.ordersService.getAnalytics(query.days ?? 30);
    }
    // ── Any authenticated: get by ID ──────────────────────
    getById(req, id) {
        return this.ordersService.getById(id, req.user.sub, req.user.role);
    }
};
exports.OrdersController = OrdersController;
__decorate([
    (0, common_1.Post)(),
    (0, throttler_1.Throttle)({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } }),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Headers)('idempotency-key')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CreateOrderDto, String]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "createOrder", null);
__decorate([
    (0, common_1.Get)('my'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, PaginationQueryDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "listMyOrders", null);
__decorate([
    (0, common_1.Get)(':id/otp'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], OrdersController.prototype, "getOtp", null);
__decorate([
    (0, common_1.Get)(':id/tracking'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getTracking", null);
__decorate([
    (0, common_1.Post)(':id/cancel'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, CancelDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "cancelOrder", null);
__decorate([
    (0, common_1.Post)(':id/rate'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, RateOrderDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "rateOrder", null);
__decorate([
    (0, common_1.Get)('available'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getAvailable", null);
__decorate([
    (0, common_1.Post)(':id/accept'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "acceptOrder", null);
__decorate([
    (0, common_1.Get)('rider/active'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getActiveOrder", null);
__decorate([
    (0, common_1.Post)(':id/deliver'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, throttler_1.Throttle)({ short: { limit: 10, ttl: 60_000 }, medium: { limit: 60, ttl: 3_600_000 } }),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, DeliverDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "deliver", null);
__decorate([
    (0, common_1.Post)(':id/assign-rider'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, AssignRiderDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "assignRider", null);
__decorate([
    (0, common_1.Post)(':id/unassign-rider'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, UnassignRiderDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "unassignRider", null);
__decorate([
    (0, common_1.Post)(':id/admin-deliver-override'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, AdminDeliverOverrideDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "adminDeliverOverride", null);
__decorate([
    (0, common_1.Get)(),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ListOrdersQueryDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "listAll", null);
__decorate([
    (0, common_1.Get)('today-summary'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getTodaySummary", null);
__decorate([
    (0, common_1.Patch)(':id/status'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF, shared_types_1.Role.RIDER),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, TransitionDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "transition", null);
__decorate([
    (0, common_1.Get)('analytics'),
    (0, common_1.UseGuards)(roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [AnalyticsQueryDto]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getAnalytics", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], OrdersController.prototype, "getById", null);
exports.OrdersController = OrdersController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Controller)('orders'),
    __metadata("design:paramtypes", [orders_service_1.OrdersService])
], OrdersController);
//# sourceMappingURL=orders.controller.js.map