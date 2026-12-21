import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { Role } from '@fastfood/shared-types';
import { RedisService } from '../redis/redis.service';
import { OrderDocument } from '../modules/orders/order.schema';
import { UsersService } from '../modules/users/users.service';
interface AuthenticatedSocket extends Socket {
    userId: string;
    role: Role;
}
export declare class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    private jwtService;
    private config;
    private redis;
    private orderModel;
    private readonly usersService?;
    server: Server;
    private readonly logger;
    private lastLocationEmit;
    private corsConfig;
    private redisPubClient;
    private redisSubClient;
    constructor(jwtService: JwtService, config: ConfigService, redis: RedisService, orderModel: Model<OrderDocument>, usersService?: UsersService | undefined);
    afterInit(server: Server): void;
    handleConnection(client: Socket): Promise<void>;
    handleDisconnect(client: Socket): void;
    handleJoinOrder(client: AuthenticatedSocket, data: {
        orderId: string;
    }): Promise<void>;
    handleRiderLocation(client: AuthenticatedSocket, data: {
        orderId: string;
        lat: number;
        lng: number;
    }): Promise<void>;
    syncRiderAvailabilityRoom(riderId: string, isOnline: boolean): void;
    disconnectUser(userId: string): void;
    emitToRestaurant(event: string, data: unknown): void;
    emitToOrder(orderId: string, event: string, data: unknown): void;
    emitToCustomer(customerId: string, event: string, data: unknown): void;
    emitToAvailableRiders(event: string, data: unknown): void;
}
export {};
//# sourceMappingURL=realtime.gateway.d.ts.map