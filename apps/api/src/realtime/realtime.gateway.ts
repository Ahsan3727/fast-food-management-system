import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Role, SessionLevel, SocketEvents, OrderStatus } from '@fastfood/shared-types';
import { RedisService } from '../redis/redis.service';
import { Order, OrderDocument } from '../modules/orders/order.schema';
import { isOriginAllowed, parseCorsOrigins, CorsConfig } from '../common/cors';
import { UsersService } from '../modules/users/users.service';
import { SloMetricsService } from '../common/metrics/slo-metrics.service';
import type { JwtClaims } from '../modules/auth/types/authenticated-user';

export interface AuthenticatedSocket extends Socket {
  userId: string;
  role: Role;
  sessionId: string;
  sessionLevel: SessionLevel;
}

@WebSocketGateway({
  cors: {
    origin: true, // Enforced dynamically inside allowRequest in afterInit using ConfigService
    credentials: true,
  },
  // WebSocket preferred with HTTP long-polling fallback enabled (IN-11)
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private lastLocationEmit = new Map<string, number>();
  private joinRateLimits = new Map<string, { count: number; resetAt: number }>();
  private pendingFleetLocations = new Map<
    string,
    { riderId: string; lat: number; lng: number; orderId: string; ts: number }
  >();
  private fleetFlushTimer: NodeJS.Timeout | null = null;
  private corsConfig: CorsConfig | null = null;
  private redisPubClient: Redis | null = null;
  private redisSubClient: Redis | null = null;

  constructor(
    private jwtService: JwtService,
    private config: ConfigService,
    private redis: RedisService,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @Optional() private readonly usersService?: UsersService,
    @Optional() private readonly sloMetrics?: SloMetricsService,
  ) {}

  afterInit(server: Server) {
    const isProduction = this.config?.get<string>('NODE_ENV') === 'production';
    const rawCors =
      this.config?.get<string>('CORS_ORIGINS') ??
      'http://localhost:5173,http://localhost:5174,http://localhost:5175';
    this.corsConfig = parseCorsOrigins(rawCors, isProduction);

    if (server?.engine) {
      server.engine.opts.allowRequest = (req, callback) => {
        const origin = req.headers?.origin;
        callback(null, isOriginAllowed(origin, this.corsConfig!));
      };
    }

    const redisUrl = this.config?.get<string>('REDIS_URL');
    if (redisUrl) {
      try {
        this.redisPubClient = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 3 });
        this.redisSubClient = this.redisPubClient.duplicate();
        this.redisPubClient.on('error', (e) => this.logger.warn(`Socket Redis pub error: ${e.message}`));
        this.redisSubClient.on('error', (e) => this.logger.warn(`Socket Redis sub error: ${e.message}`));
        Promise.all([this.redisPubClient.connect(), this.redisSubClient.connect()])
          .then(() => {
            if (this.redisPubClient && this.redisSubClient) {
              server.adapter(createAdapter(this.redisPubClient, this.redisSubClient));
              this.logger.log('Socket.IO Redis adapter enabled');
            }
          })
          .catch((e) => this.logger.warn(`Socket Redis adapter skipped: ${e?.message ?? e}`));
      } catch (e: any) {
        this.logger.warn(`Socket Redis adapter setup skipped: ${e?.message ?? e}`);
      }
    }

    // Batch admin fleet GPS updates every 1.5s to keep fan-out bounded (PF-16)
    if (!this.fleetFlushTimer) {
      this.fleetFlushTimer = setInterval(() => this.flushFleetLocations(), 1500);
      this.fleetFlushTimer.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.fleetFlushTimer) {
      clearInterval(this.fleetFlushTimer);
      this.fleetFlushTimer = null;
    }
    this.redisPubClient?.disconnect();
    this.redisSubClient?.disconnect();
  }

  private flushFleetLocations() {
    if (this.pendingFleetLocations.size === 0 || !this.server?.to) return;
    const batch = [...this.pendingFleetLocations.values()];
    this.pendingFleetLocations.clear();
    for (const entry of batch) {
      this.server.to('restaurant:main').emit(SocketEvents.RIDER_LOCATIONS_UPDATE, entry);
    }
  }

  // ── Connection: validate JWT + live DB status + session level on handshake ──
  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token as string;
      if (!token) throw new Error('No token');

      const payload = this.jwtService.verify<JwtClaims>(token, {
        secret: this.config.get('JWT_SECRET'),
      });
      if (!payload?.sub) throw new Error('Missing sub');

      let sessionLevel: SessionLevel = 'limited';
      if (payload.sl !== undefined) {
        if (payload.sl !== 'limited' && payload.sl !== 'verified') {
          throw new Error('Invalid session level');
        }
        sessionLevel = payload.sl;
      }

      let effectiveRole = payload.role as Role;
      let riderIsOnline = false;

      if (this.usersService && typeof this.usersService.findById === 'function') {
        const dbUser = await this.usersService.findById(payload.sub);
        if (dbUser.isSuspended || dbUser.isActive === false) {
          throw new Error('User suspended or inactive');
        }
        effectiveRole = dbUser.role as Role;
        riderIsOnline = Boolean(dbUser.isOnline);
      }

      const ac = client as AuthenticatedSocket;
      ac.userId = payload.sub;
      ac.role = effectiveRole;
      ac.sessionId = payload.sid || `legacy:${payload.sub}`;
      ac.sessionLevel = sessionLevel;

      if (ac.role === Role.RIDER) {
        await client.join(`user:${ac.userId}`);
        await client.join(`session:${ac.sessionId}`);
        await client.join('riders');
        if (typeof this.usersService?.touchLastSeen === 'function') {
          await this.usersService.touchLastSeen(ac.userId);
        }
        if (riderIsOnline) {
          await client.join('riders:available');
        }
        this.logger.log(`Rider ${ac.userId} connected (online=${riderIsOnline})`);
      } else if (ac.role === Role.CUSTOMER) {
        await client.join(`session:${ac.sessionId}`);
        await client.join('customers');
        // Verified sessions only join account room; limited sessions stay isolated in session:<sid>
        if (ac.sessionLevel === 'verified') {
          await client.join(`user:${ac.userId}`);
        }
        this.logger.log(`Customer session ${ac.sessionId} (${ac.sessionLevel}) connected`);
      } else if (ac.role === Role.ADMIN || ac.role === Role.STAFF) {
        await client.join('restaurant:main');
        this.logger.log(`Staff ${ac.userId} joined restaurant:main`);
      }
    } catch {
      this.logger.warn('Rejected unauthenticated, invalid-claim, or suspended socket connection');
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.joinRateLimits.delete(client.id);
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // ── Join order room (ownership + session-level verified, throttled) ──
  @SubscribeMessage('join:order')
  async handleJoinOrder(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!client.userId || !data?.orderId || !Types.ObjectId.isValid(data.orderId)) return;

    const now = Date.now();
    const socketKey = client.id || client.sessionId || client.userId;
    const rl = this.joinRateLimits.get(socketKey);
    if (rl && rl.resetAt > now) {
      if (rl.count >= 20) {
        this.logger.warn(`Throttled join:order from socket ${socketKey}`);
        return;
      }
      rl.count += 1;
    } else {
      this.joinRateLimits.set(socketKey, { count: 1, resetAt: now + 10_000 });
    }

    if (client.role === Role.ADMIN || client.role === Role.STAFF) {
      await client.join(`order:${data.orderId}`);
      return;
    }

    const order = await this.orderModel
      .findById(data.orderId)
      .select('customerId claimedByUserId placedBySessionId riderId')
      .lean();
    if (!order) return;

    let isOwner = false;
    if (client.role === Role.RIDER) {
      isOwner = order.riderId?.toString() === client.userId;
    } else if (client.role === Role.CUSTOMER) {
      const sl: SessionLevel = client.sessionLevel ?? 'limited';
      if (sl === 'limited') {
        isOwner = Boolean(client.sessionId && (order as any).placedBySessionId === client.sessionId);
      } else {
        isOwner =
          order.customerId?.toString() === client.userId ||
          (order as any).claimedByUserId?.toString() === client.userId ||
          Boolean(client.sessionId && (order as any).placedBySessionId === client.sessionId);
      }
    }

    if (!isOwner) {
      this.logger.warn(`Denied join:order for user ${client.userId} on order ${data.orderId}`);
      return;
    }

    await client.join(`order:${data.orderId}`);
  }

  // ── Leave order room on unmount (PF-16) ──
  @SubscribeMessage('leave:order')
  async handleLeaveOrder(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!data?.orderId || !Types.ObjectId.isValid(data.orderId)) return;
    await client.leave?.(`order:${data.orderId}`);
  }

  // ── Rider: emit location (rate-limited, assignment + bounds verified) ─
  @SubscribeMessage(SocketEvents.RIDER_LOCATION_EMIT)
  async handleRiderLocation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { orderId: string; lat: number; lng: number },
  ) {
    if (client.role !== Role.RIDER || !client.userId) return;
    if (
      !data?.orderId ||
      !Types.ObjectId.isValid(data.orderId) ||
      typeof data.lat !== 'number' ||
      typeof data.lng !== 'number' ||
      !Number.isFinite(data.lat) ||
      !Number.isFinite(data.lng) ||
      data.lat < -90 ||
      data.lat > 90 ||
      data.lng < -180 ||
      data.lng > 180
    ) {
      return;
    }

    const now = Date.now();
    if (this.lastLocationEmit.size > 500) {
      for (const [k, ts] of this.lastLocationEmit.entries()) {
        if (now - ts > 5 * 60_000) this.lastLocationEmit.delete(k);
      }
    }

    const key = `${client.userId}:${data.orderId}`;
    const last = this.lastLocationEmit.get(key) ?? 0;
    if (now - last < 3500) return;

    const order = await this.orderModel
      .findById(data.orderId)
      .select('riderId status')
      .lean();
    if (
      !order ||
      order.riderId?.toString() !== client.userId ||
      (order.status !== OrderStatus.RIDER_ASSIGNED && order.status !== OrderStatus.PICKED_UP)
    ) {
      this.logger.warn(`Denied rider:location for rider ${client.userId} on order ${data.orderId}`);
      return;
    }

    this.lastLocationEmit.set(key, now);
    this.sloMetrics?.recordTrackingFreshness(0);

    await this.redis.setRiderLocation(client.userId, data.lat, data.lng);
    if (typeof this.usersService?.touchLastSeen === 'function') {
      void this.usersService.touchLastSeen(client.userId);
    }

    // Forward immediately to that order's room for customer live tracking
    this.server.to(`order:${data.orderId}`).emit(SocketEvents.RIDER_LOCATION_UPDATE, {
      lat: data.lat,
      lng: data.lng,
      orderId: data.orderId,
    });

    // Queue batched broadcast for admin fleet map (flushed every 1.5s when active)
    this.pendingFleetLocations.set(client.userId, {
      riderId: client.userId,
      lat: data.lat,
      lng: data.lng,
      orderId: data.orderId,
      ts: now,
    });
    if (!this.fleetFlushTimer) {
      this.flushFleetLocations();
    }
  }

  // ── Room sync & disconnect helpers ────────────────────
  syncRiderAvailabilityRoom(riderId: string, isOnline: boolean) {
    if (!this.server?.in) return;
    if (isOnline) {
      this.server.in(`user:${riderId}`).socketsJoin('riders:available');
    } else {
      this.server.in(`user:${riderId}`).socketsLeave('riders:available');
    }
  }

  disconnectUser(userId: string) {
    if (!this.server?.in) return;
    this.server.in(`user:${userId}`).disconnectSockets(true);
  }

  // ── Server-side emit helpers ──────────────────────────
  emitToRestaurant(event: string, data: unknown) {
    this.server.to('restaurant:main').emit(event, data);
  }

  emitToOrder(orderId: string, event: string, data: unknown) {
    this.server.to(`order:${orderId}`).emit(event, data);
  }

  emitToCustomer(customerId: string, event: string, data: unknown) {
    this.server.to(`user:${customerId}`).emit(event, data);
  }

  emitToSession(sessionId: string, event: string, data: unknown) {
    this.server.to(`session:${sessionId}`).emit(event, data);
  }

  emitToCustomers(event: string, data: unknown) {
    this.server.to('customers').emit(event, data);
  }

  emitToAvailableRiders(event: string, data: unknown) {
    this.server.to('riders:available').emit(event, data);
  }

  emitToRiders(event: string, data: unknown) {
    this.server.to('riders').emit(event, data);
  }
}
