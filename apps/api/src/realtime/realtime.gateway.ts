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
import { Logger, Optional } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Role, SocketEvents, OrderStatus } from '@fastfood/shared-types';
import { RedisService } from '../redis/redis.service';
import { Order, OrderDocument } from '../modules/orders/order.schema';
import { isOriginAllowed, parseCorsOrigins, CorsConfig } from '../common/cors';
import { UsersService } from '../modules/users/users.service';

interface AuthenticatedSocket extends Socket {
  userId: string;
  role: Role;
}

@WebSocketGateway({
  cors: {
    origin: true, // Enforced dynamically inside allowRequest in afterInit using ConfigService
    credentials: true,
  },
  transports: ['websocket'],
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private lastLocationEmit = new Map<string, number>();
  private corsConfig: CorsConfig | null = null;
  private redisPubClient: Redis | null = null;
  private redisSubClient: Redis | null = null;

  constructor(
    private jwtService: JwtService,
    private config: ConfigService,
    private redis: RedisService,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @Optional() private readonly usersService?: UsersService,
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

    // Wire Socket.IO Redis adapter when REDIS_URL is configured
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
  }

  // ── Connection: validate JWT + live DB status on handshake ──
  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token as string;
      if (!token) throw new Error('No token');

      const payload = this.jwtService.verify<{ sub: string; role: Role }>(token, {
        secret: this.config.get('JWT_SECRET'),
      });

      let effectiveRole = payload.role;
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

      if (ac.role === Role.RIDER) {
        await client.join(`user:${ac.userId}`);
        if (riderIsOnline) {
          await client.join('riders:available');
        }
        this.logger.log(`Rider ${ac.userId} connected (online=${riderIsOnline})`);
      } else if (ac.role === Role.CUSTOMER) {
        await client.join(`user:${ac.userId}`);
        this.logger.log(`Customer ${ac.userId} connected`);
      } else if (ac.role === Role.ADMIN || ac.role === Role.STAFF) {
        await client.join('restaurant:main');
        this.logger.log(`Staff ${ac.userId} joined restaurant:main`);
      }
    } catch {
      this.logger.warn('Rejected unauthenticated or suspended socket connection');
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // ── Join order room (ownership verified) ──────────────
  @SubscribeMessage('join:order')
  async handleJoinOrder(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!client.userId || !data?.orderId || !Types.ObjectId.isValid(data.orderId)) return;

    if (client.role === Role.ADMIN || client.role === Role.STAFF) {
      await client.join(`order:${data.orderId}`);
      return;
    }

    const order = await this.orderModel
      .findById(data.orderId)
      .select('customerId riderId')
      .lean();
    if (!order) return;

    const isOwner =
      (client.role === Role.CUSTOMER && order.customerId?.toString() === client.userId) ||
      (client.role === Role.RIDER && order.riderId?.toString() === client.userId);

    if (!isOwner) {
      this.logger.warn(`Denied join:order for user ${client.userId} on order ${data.orderId}`);
      return;
    }

    await client.join(`order:${data.orderId}`);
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
    // Prune stale rate-limit entries periodically so map stays bounded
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

    // Persist ephemeral location (Redis or local TTL fallback)
    await this.redis.setRiderLocation(client.userId, data.lat, data.lng);

    // Forward ONLY to that order's room for customer tracking
    this.server.to(`order:${data.orderId}`).emit(SocketEvents.RIDER_LOCATION_UPDATE, {
      lat: data.lat,
      lng: data.lng,
      orderId: data.orderId,
    });

    // Also notify admin fleet map
    this.server.to('restaurant:main').emit(SocketEvents.RIDER_LOCATIONS_UPDATE, {
      riderId: client.userId,
      lat: data.lat,
      lng: data.lng,
      orderId: data.orderId,
      ts: now,
    });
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

  emitToAvailableRiders(event: string, data: unknown) {
    this.server.to('riders:available').emit(event, data);
  }
}
