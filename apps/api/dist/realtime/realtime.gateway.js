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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var RealtimeGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RealtimeGateway = void 0;
const websockets_1 = require("@nestjs/websockets");
const common_1 = require("@nestjs/common");
const socket_io_1 = require("socket.io");
const jwt_1 = require("@nestjs/jwt");
const config_1 = require("@nestjs/config");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const redis_adapter_1 = require("@socket.io/redis-adapter");
const ioredis_1 = __importDefault(require("ioredis"));
const shared_types_1 = require("@fastfood/shared-types");
const redis_service_1 = require("../redis/redis.service");
const order_schema_1 = require("../modules/orders/order.schema");
const cors_1 = require("../common/cors");
const users_service_1 = require("../modules/users/users.service");
let RealtimeGateway = RealtimeGateway_1 = class RealtimeGateway {
    jwtService;
    config;
    redis;
    orderModel;
    usersService;
    server;
    logger = new common_1.Logger(RealtimeGateway_1.name);
    lastLocationEmit = new Map();
    corsConfig = null;
    redisPubClient = null;
    redisSubClient = null;
    constructor(jwtService, config, redis, orderModel, usersService) {
        this.jwtService = jwtService;
        this.config = config;
        this.redis = redis;
        this.orderModel = orderModel;
        this.usersService = usersService;
    }
    afterInit(server) {
        const isProduction = this.config?.get('NODE_ENV') === 'production';
        const rawCors = this.config?.get('CORS_ORIGINS') ??
            'http://localhost:5173,http://localhost:5174,http://localhost:5175';
        this.corsConfig = (0, cors_1.parseCorsOrigins)(rawCors, isProduction);
        if (server?.engine) {
            server.engine.opts.allowRequest = (req, callback) => {
                const origin = req.headers?.origin;
                callback(null, (0, cors_1.isOriginAllowed)(origin, this.corsConfig));
            };
        }
        // Wire Socket.IO Redis adapter when REDIS_URL is configured
        const redisUrl = this.config?.get('REDIS_URL');
        if (redisUrl) {
            try {
                this.redisPubClient = new ioredis_1.default(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 3 });
                this.redisSubClient = this.redisPubClient.duplicate();
                this.redisPubClient.on('error', (e) => this.logger.warn(`Socket Redis pub error: ${e.message}`));
                this.redisSubClient.on('error', (e) => this.logger.warn(`Socket Redis sub error: ${e.message}`));
                Promise.all([this.redisPubClient.connect(), this.redisSubClient.connect()])
                    .then(() => {
                    if (this.redisPubClient && this.redisSubClient) {
                        server.adapter((0, redis_adapter_1.createAdapter)(this.redisPubClient, this.redisSubClient));
                        this.logger.log('Socket.IO Redis adapter enabled');
                    }
                })
                    .catch((e) => this.logger.warn(`Socket Redis adapter skipped: ${e?.message ?? e}`));
            }
            catch (e) {
                this.logger.warn(`Socket Redis adapter setup skipped: ${e?.message ?? e}`);
            }
        }
    }
    // ── Connection: validate JWT + live DB status on handshake ──
    async handleConnection(client) {
        try {
            const token = client.handshake.auth?.token;
            if (!token)
                throw new Error('No token');
            const payload = this.jwtService.verify(token, {
                secret: this.config.get('JWT_SECRET'),
            });
            let effectiveRole = payload.role;
            let riderIsOnline = false;
            if (this.usersService && typeof this.usersService.findById === 'function') {
                const dbUser = await this.usersService.findById(payload.sub);
                if (dbUser.isSuspended || dbUser.isActive === false) {
                    throw new Error('User suspended or inactive');
                }
                effectiveRole = dbUser.role;
                riderIsOnline = Boolean(dbUser.isOnline);
            }
            const ac = client;
            ac.userId = payload.sub;
            ac.role = effectiveRole;
            if (ac.role === shared_types_1.Role.RIDER) {
                await client.join(`user:${ac.userId}`);
                if (riderIsOnline) {
                    await client.join('riders:available');
                }
                this.logger.log(`Rider ${ac.userId} connected (online=${riderIsOnline})`);
            }
            else if (ac.role === shared_types_1.Role.CUSTOMER) {
                await client.join(`user:${ac.userId}`);
                this.logger.log(`Customer ${ac.userId} connected`);
            }
            else if (ac.role === shared_types_1.Role.ADMIN || ac.role === shared_types_1.Role.STAFF) {
                await client.join('restaurant:main');
                this.logger.log(`Staff ${ac.userId} joined restaurant:main`);
            }
        }
        catch {
            this.logger.warn('Rejected unauthenticated or suspended socket connection');
            client.disconnect(true);
        }
    }
    handleDisconnect(client) {
        this.logger.log(`Client disconnected: ${client.id}`);
    }
    // ── Join order room (ownership verified) ──────────────
    async handleJoinOrder(client, data) {
        if (!client.userId || !data?.orderId || !mongoose_2.Types.ObjectId.isValid(data.orderId))
            return;
        if (client.role === shared_types_1.Role.ADMIN || client.role === shared_types_1.Role.STAFF) {
            await client.join(`order:${data.orderId}`);
            return;
        }
        const order = await this.orderModel
            .findById(data.orderId)
            .select('customerId riderId')
            .lean();
        if (!order)
            return;
        const isOwner = (client.role === shared_types_1.Role.CUSTOMER && order.customerId?.toString() === client.userId) ||
            (client.role === shared_types_1.Role.RIDER && order.riderId?.toString() === client.userId);
        if (!isOwner) {
            this.logger.warn(`Denied join:order for user ${client.userId} on order ${data.orderId}`);
            return;
        }
        await client.join(`order:${data.orderId}`);
    }
    // ── Rider: emit location (rate-limited, assignment + bounds verified) ─
    async handleRiderLocation(client, data) {
        if (client.role !== shared_types_1.Role.RIDER || !client.userId)
            return;
        if (!data?.orderId ||
            !mongoose_2.Types.ObjectId.isValid(data.orderId) ||
            typeof data.lat !== 'number' ||
            typeof data.lng !== 'number' ||
            !Number.isFinite(data.lat) ||
            !Number.isFinite(data.lng) ||
            data.lat < -90 ||
            data.lat > 90 ||
            data.lng < -180 ||
            data.lng > 180) {
            return;
        }
        const now = Date.now();
        // Prune stale rate-limit entries periodically so map stays bounded
        if (this.lastLocationEmit.size > 500) {
            for (const [k, ts] of this.lastLocationEmit.entries()) {
                if (now - ts > 5 * 60_000)
                    this.lastLocationEmit.delete(k);
            }
        }
        const key = `${client.userId}:${data.orderId}`;
        const last = this.lastLocationEmit.get(key) ?? 0;
        if (now - last < 3500)
            return;
        const order = await this.orderModel
            .findById(data.orderId)
            .select('riderId status')
            .lean();
        if (!order ||
            order.riderId?.toString() !== client.userId ||
            (order.status !== shared_types_1.OrderStatus.RIDER_ASSIGNED && order.status !== shared_types_1.OrderStatus.PICKED_UP)) {
            this.logger.warn(`Denied rider:location for rider ${client.userId} on order ${data.orderId}`);
            return;
        }
        this.lastLocationEmit.set(key, now);
        // Persist ephemeral location (Redis or local TTL fallback)
        await this.redis.setRiderLocation(client.userId, data.lat, data.lng);
        // Forward ONLY to that order's room for customer tracking
        this.server.to(`order:${data.orderId}`).emit(shared_types_1.SocketEvents.RIDER_LOCATION_UPDATE, {
            lat: data.lat,
            lng: data.lng,
            orderId: data.orderId,
        });
        // Also notify admin fleet map
        this.server.to('restaurant:main').emit(shared_types_1.SocketEvents.RIDER_LOCATIONS_UPDATE, {
            riderId: client.userId,
            lat: data.lat,
            lng: data.lng,
            orderId: data.orderId,
            ts: now,
        });
    }
    // ── Room sync & disconnect helpers ────────────────────
    syncRiderAvailabilityRoom(riderId, isOnline) {
        if (!this.server?.in)
            return;
        if (isOnline) {
            this.server.in(`user:${riderId}`).socketsJoin('riders:available');
        }
        else {
            this.server.in(`user:${riderId}`).socketsLeave('riders:available');
        }
    }
    disconnectUser(userId) {
        if (!this.server?.in)
            return;
        this.server.in(`user:${userId}`).disconnectSockets(true);
    }
    // ── Server-side emit helpers ──────────────────────────
    emitToRestaurant(event, data) {
        this.server.to('restaurant:main').emit(event, data);
    }
    emitToOrder(orderId, event, data) {
        this.server.to(`order:${orderId}`).emit(event, data);
    }
    emitToCustomer(customerId, event, data) {
        this.server.to(`user:${customerId}`).emit(event, data);
    }
    emitToAvailableRiders(event, data) {
        this.server.to('riders:available').emit(event, data);
    }
};
exports.RealtimeGateway = RealtimeGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], RealtimeGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)('join:order'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], RealtimeGateway.prototype, "handleJoinOrder", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_types_1.SocketEvents.RIDER_LOCATION_EMIT),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], RealtimeGateway.prototype, "handleRiderLocation", null);
exports.RealtimeGateway = RealtimeGateway = RealtimeGateway_1 = __decorate([
    (0, websockets_1.WebSocketGateway)({
        cors: {
            origin: true, // Enforced dynamically inside allowRequest in afterInit using ConfigService
            credentials: true,
        },
        transports: ['websocket'],
    }),
    __param(3, (0, mongoose_1.InjectModel)(order_schema_1.Order.name)),
    __param(4, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        config_1.ConfigService,
        redis_service_1.RedisService,
        mongoose_2.Model,
        users_service_1.UsersService])
], RealtimeGateway);
//# sourceMappingURL=realtime.gateway.js.map