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
exports.AppConfigModule = exports.AppConfigController = exports.AppConfigService = exports.UpdateStoreSettingsDto = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const class_validator_1 = require("class-validator");
const utils_1 = require("@fastfood/utils");
const shared_types_1 = require("@fastfood/shared-types");
const env_1 = require("../../common/env");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../auth/guards/roles.guard");
const roles_decorator_1 = require("../auth/decorators/roles.decorator");
const realtime_gateway_1 = require("../../realtime/realtime.gateway");
const store_settings_schema_1 = require("./store-settings.schema");
class UpdateStoreSettingsDto {
    restaurantName;
    restaurantPhone;
    restaurantAddress;
    restaurantLat;
    restaurantLng;
    maxDeliveryRadiusKm;
    deliveryFeePaisa;
    freeDeliveryOverPaisa;
    minOrderPaisa;
    isOpen;
    closedReason;
    busyMode;
    busyExtraMinutes;
    openingTime;
    closingTime;
    basePrepMinutes;
    maxActiveCodOrders;
    loyaltyEnabled;
    loyaltyEarnRatePercent;
    loyaltyPointValuePaisa;
    maintenanceMode;
    minVersion;
}
exports.UpdateStoreSettingsDto = UpdateStoreSettingsDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "restaurantName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "restaurantPhone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "restaurantAddress", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsLatitude)(),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "restaurantLat", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsLongitude)(),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "restaurantLng", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "maxDeliveryRadiusKm", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "deliveryFeePaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "freeDeliveryOverPaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "minOrderPaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateStoreSettingsDto.prototype, "isOpen", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "closedReason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateStoreSettingsDto.prototype, "busyMode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(120),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "busyExtraMinutes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^\d{2}:\d{2}$/),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "openingTime", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^\d{2}:\d{2}$/),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "closingTime", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(5),
    (0, class_validator_1.Max)(120),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "basePrepMinutes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "maxActiveCodOrders", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateStoreSettingsDto.prototype, "loyaltyEnabled", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "loyaltyEarnRatePercent", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Number)
], UpdateStoreSettingsDto.prototype, "loyaltyPointValuePaisa", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateStoreSettingsDto.prototype, "maintenanceMode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], UpdateStoreSettingsDto.prototype, "minVersion", void 0);
const ADMIN_ONLY_FIELDS = [
    'restaurantName',
    'restaurantPhone',
    'restaurantAddress',
    'restaurantLat',
    'restaurantLng',
    'maxDeliveryRadiusKm',
    'deliveryFeePaisa',
    'freeDeliveryOverPaisa',
    'minOrderPaisa',
    'openingTime',
    'closingTime',
    'basePrepMinutes',
    'maxActiveCodOrders',
    'loyaltyEnabled',
    'loyaltyEarnRatePercent',
    'loyaltyPointValuePaisa',
    'maintenanceMode',
    'minVersion',
];
let AppConfigService = class AppConfigService {
    settingsModel;
    config;
    gateway;
    cachedSettings = null;
    cacheAt = 0;
    constructor(settingsModel, config, gateway) {
        this.settingsModel = settingsModel;
        this.config = config;
        this.gateway = gateway;
    }
    isSmsProviderConfigured() {
        const sid = this.config?.get('TWILIO_ACCOUNT_SID') || process.env.TWILIO_ACCOUNT_SID;
        const token = this.config?.get('TWILIO_AUTH_TOKEN') || process.env.TWILIO_AUTH_TOKEN;
        const from = this.config?.get('TWILIO_WHATSAPP_FROM') ||
            process.env.TWILIO_WHATSAPP_FROM ||
            this.config?.get('TWILIO_FROM_NUMBER') ||
            process.env.TWILIO_FROM_NUMBER;
        const webhook = this.config?.get('SMS_WEBHOOK_URL') || process.env.SMS_WEBHOOK_URL;
        return Boolean((sid && token && from) || webhook);
    }
    isOtpRequired() {
        const explicit = this.config?.get('REQUIRE_CUSTOMER_OTP') ?? process.env.REQUIRE_CUSTOMER_OTP;
        if (explicit === 'true')
            return true;
        if (explicit === 'false')
            return false;
        return this.isSmsProviderConfigured();
    }
    envDefaults() {
        return {
            key: 'default',
            minVersion: '1.0.0',
            currentVersion: '1.0.0',
            maintenanceMode: false,
            restaurantName: process.env.RESTAURANT_NAME ?? 'FastFood',
            restaurantPhone: process.env.RESTAURANT_PHONE ?? '+92 300 1234567',
            restaurantAddress: process.env.RESTAURANT_ADDRESS ?? utils_1.RESTAURANT_ADDRESS,
            restaurantLat: utils_1.RESTAURANT_LAT,
            restaurantLng: utils_1.RESTAURANT_LNG,
            maxDeliveryRadiusKm: utils_1.MAX_DELIVERY_RADIUS_KM,
            deliveryFeePaisa: (0, env_1.envInt)(process.env.DELIVERY_FEE_PAISA, 10000),
            freeDeliveryOverPaisa: (0, env_1.envInt)(process.env.FREE_DELIVERY_OVER_PAISA, 100000),
            minOrderPaisa: 0,
            isOpen: true,
            closedReason: '',
            busyMode: false,
            busyExtraMinutes: 15,
            openingTime: '00:00',
            closingTime: '23:59',
            basePrepMinutes: 15,
            maxActiveCodOrders: 2,
            loyaltyEnabled: true,
            loyaltyEarnRatePercent: 5,
            loyaltyPointValuePaisa: 100,
        };
    }
    async getSettings() {
        const now = Date.now();
        if (this.cachedSettings && now - this.cacheAt < 15_000) {
            return this.cachedSettings;
        }
        const defaults = this.envDefaults();
        let doc = await this.settingsModel.findOne({ key: 'default' }).lean();
        if (!doc) {
            doc = await this.settingsModel
                .findOneAndUpdate({ key: 'default' }, { $setOnInsert: defaults }, { upsert: true, new: true })
                .lean();
        }
        const merged = { ...defaults, ...(doc ?? {}) };
        this.cachedSettings = merged;
        this.cacheAt = now;
        return merged;
    }
    async getPublicConfig() {
        const s = await this.getSettings();
        const withinHours = (0, utils_1.isWithinStoreHours)(s.openingTime, s.closingTime);
        const acceptingOrders = Boolean(s.isOpen && withinHours && !s.maintenanceMode);
        return {
            minVersion: s.minVersion,
            currentVersion: s.currentVersion,
            maintenanceMode: Boolean(s.maintenanceMode),
            restaurantName: s.restaurantName,
            restaurantPhone: s.restaurantPhone,
            restaurantAddress: s.restaurantAddress,
            restaurantLat: Number(s.restaurantLat),
            restaurantLng: Number(s.restaurantLng),
            deliveryFeePaisa: Number(s.deliveryFeePaisa),
            freeDeliveryOverPaisa: Number(s.freeDeliveryOverPaisa),
            maxDeliveryRadiusKm: Number(s.maxDeliveryRadiusKm),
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
            otpVerificationRequired: this.isOtpRequired(),
            loyaltyEnabled: Boolean(s.loyaltyEnabled),
            loyaltyEarnRatePercent: Number(s.loyaltyEarnRatePercent ?? 5),
            loyaltyPointValuePaisa: Number(s.loyaltyPointValuePaisa ?? 100),
        };
    }
    async assertStoreAcceptingOrders() {
        const cfg = await this.getPublicConfig();
        if (cfg.maintenanceMode) {
            throw new common_1.BadRequestException('Restaurant is temporarily under maintenance. Please try again shortly.');
        }
        if (!cfg.isOpen) {
            throw new common_1.BadRequestException(cfg.closedReason || 'Restaurant is currently closed for orders.');
        }
        if (!cfg.isWithinHours) {
            throw new common_1.BadRequestException(`We are outside operating hours (${cfg.openingTime} – ${cfg.closingTime} PKT).`);
        }
        return cfg;
    }
    async updateSettings(dto, role) {
        if (role !== shared_types_1.Role.ADMIN) {
            const forbidden = ADMIN_ONLY_FIELDS.some((k) => dto[k] !== undefined);
            if (forbidden) {
                throw new common_1.ForbiddenException('Only admins can modify store fees, hours, or location settings');
            }
        }
        const defaults = this.envDefaults();
        await this.settingsModel.findOneAndUpdate({ key: 'default' }, { $setOnInsert: defaults }, { upsert: true });
        const updated = await this.settingsModel
            .findOneAndUpdate({ key: 'default' }, { $set: dto }, { new: true, runValidators: true })
            .lean();
        this.cachedSettings = updated ? { ...defaults, ...updated } : null;
        this.cacheAt = Date.now();
        const publicCfg = await this.getPublicConfig();
        this.gateway?.emitToRestaurant(shared_types_1.SocketEvents.STORE_CONFIG_UPDATED, publicCfg);
        return publicCfg;
    }
};
exports.AppConfigService = AppConfigService;
exports.AppConfigService = AppConfigService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(store_settings_schema_1.StoreSettings.name)),
    __param(1, (0, common_1.Optional)()),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [mongoose_2.Model,
        config_1.ConfigService,
        realtime_gateway_1.RealtimeGateway])
], AppConfigService);
let AppConfigController = class AppConfigController {
    service;
    constructor(service) {
        this.service = service;
    }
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
            restaurantAddress: process.env.RESTAURANT_ADDRESS ?? utils_1.RESTAURANT_ADDRESS,
            restaurantLat: utils_1.RESTAURANT_LAT,
            restaurantLng: utils_1.RESTAURANT_LNG,
            deliveryFeePaisa: (0, env_1.envInt)(process.env.DELIVERY_FEE_PAISA, 10000),
            freeDeliveryOverPaisa: (0, env_1.envInt)(process.env.FREE_DELIVERY_OVER_PAISA, 100000),
            maxDeliveryRadiusKm: utils_1.MAX_DELIVERY_RADIUS_KM,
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
            loyaltyEnabled: true,
            loyaltyEarnRatePercent: 5,
            loyaltyPointValuePaisa: 100,
        };
    }
    updateConfig(req, dto) {
        if (!this.service) {
            throw new common_1.BadRequestException('Store settings service unavailable');
        }
        return this.service.updateSettings(dto, req.user.role);
    }
};
exports.AppConfigController = AppConfigController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppConfigController.prototype, "getConfig", null);
__decorate([
    (0, common_1.Patch)(),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(shared_types_1.Role.ADMIN, shared_types_1.Role.STAFF),
    __param(0, (0, common_1.Request)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, UpdateStoreSettingsDto]),
    __metadata("design:returntype", void 0)
], AppConfigController.prototype, "updateConfig", null);
exports.AppConfigController = AppConfigController = __decorate([
    (0, common_1.Controller)('app-config'),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [AppConfigService])
], AppConfigController);
let AppConfigModule = class AppConfigModule {
};
exports.AppConfigModule = AppConfigModule;
exports.AppConfigModule = AppConfigModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [mongoose_1.MongooseModule.forFeature([{ name: store_settings_schema_1.StoreSettings.name, schema: store_settings_schema_1.StoreSettingsSchema }])],
        providers: [AppConfigService],
        controllers: [AppConfigController],
        exports: [AppConfigService],
    })
], AppConfigModule);
//# sourceMappingURL=app-config.module.js.map