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
exports.OrdersService = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const bullmq_1 = require("@nestjs/bullmq");
const crypto_1 = require("crypto");
const order_schema_1 = require("./order.schema");
const order_counter_schema_1 = require("./order-counter.schema");
const shared_types_1 = require("@fastfood/shared-types");
const order_state_machine_1 = require("./order.state-machine");
const menu_service_1 = require("../menu/menu.service");
const notifications_service_1 = require("../notifications/notifications.service");
const realtime_gateway_1 = require("../../realtime/realtime.gateway");
const users_service_1 = require("../users/users.service");
const riders_module_1 = require("../riders/riders.module");
const rider_dispatch_processor_1 = require("../../jobs/rider-dispatch.processor");
const env_1 = require("../../common/env");
function calculateHaversineDistanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth radius in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}
let OrdersService = class OrdersService {
    orderModel;
    counterModel;
    menuService;
    notifications;
    gateway;
    usersService;
    ridersService;
    dispatchQueue;
    constructor(orderModel, counterModel, menuService, notifications, gateway, usersService, ridersService, dispatchQueue) {
        this.orderModel = orderModel;
        this.counterModel = counterModel;
        this.menuService = menuService;
        this.notifications = notifications;
        this.gateway = gateway;
        this.usersService = usersService;
        this.ridersService = ridersService;
        this.dispatchQueue = dispatchQueue;
    }
    async getNextOrderNumber() {
        const counter = await this.counterModel.findOneAndUpdate({ _id: 'order_number' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
        // First request after a fresh deploy: seed from the highest existing order
        // number so we never reuse FD-N. The $max and second $inc make this safe if
        // another request increments the counter while we are seeding.
        if (counter.seq === 1) {
            let highest = 1000;
            try {
                const [latest] = await this.orderModel.aggregate([
                    { $match: { orderNumber: /^FD-\d+$/ } },
                    { $addFields: { seq: { $toInt: { $substrCP: ['$orderNumber', 3, 20] } } } },
                    { $sort: { seq: -1 } },
                    { $limit: 1 },
                ]);
                if (latest?.seq)
                    highest = Math.max(highest, Number(latest.seq));
            }
            catch {
                // Fallback to 1000 if the collection is empty or aggregation fails
            }
            await this.counterModel.findOneAndUpdate({ _id: 'order_number' }, { $max: { seq: highest } }, { new: true, upsert: true });
            const next = await this.counterModel.findOneAndUpdate({ _id: 'order_number' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
            return `FD-${next?.seq ?? highest + 1}`;
        }
        return `FD-${counter.seq}`;
    }
    // ── Create Order ───────────────────────────────────────
    async create(customerId, body) {
        // Idempotency — prevent duplicate orders. The lookup MUST be scoped to the
        // customer, otherwise a client-supplied key could return another customer's
        // order (address, items, total). Empty/whitespace keys are treated as absent
        // so they cannot collide on the unique index.
        const idempotencyKey = body.idempotencyKey?.trim() || undefined;
        if (idempotencyKey && idempotencyKey.length > 128) {
            throw new common_1.BadRequestException('Idempotency key is too long (max 128 characters)');
        }
        if (idempotencyKey) {
            const dup = await this.orderModel
                .findOne({ idempotencyKey, customerId })
                .lean();
            if (dup)
                return dup;
        }
        // Validate delivery service area
        const restaurantLat = (0, env_1.envFloat)(process.env.RESTAURANT_LAT, 31.5204);
        const restaurantLng = (0, env_1.envFloat)(process.env.RESTAURANT_LNG, 74.3587);
        const maxRadiusKm = (0, env_1.envFloat)(process.env.MAX_DELIVERY_RADIUS_KM, 25);
        const distanceKm = calculateHaversineDistanceKm(restaurantLat, restaurantLng, body.deliveryAddress.lat, body.deliveryAddress.lng);
        if (distanceKm > maxRadiusKm) {
            throw new common_1.BadRequestException(`Delivery address is outside our delivery area (${Math.round(distanceKm)} km away, maximum is ${maxRadiusKm} km)`);
        }
        // Server calculates price — never trusting the client
        const { itemSnapshots, totalPaisa: subtotalPaisa } = await this.menuService.validateCartAndPrice(body.items);
        // Calculate delivery fee on server
        const freeThreshold = (0, env_1.envInt)(process.env.FREE_DELIVERY_OVER_PAISA, 100000);
        const standardFee = (0, env_1.envInt)(process.env.DELIVERY_FEE_PAISA, 10000);
        const deliveryFeePaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
        const totalPaisa = subtotalPaisa + deliveryFeePaisa;
        // Generate delivery OTP (6 digits)
        const otp = (0, crypto_1.randomInt)(100000, 1000000).toString();
        // Atomic order number
        const orderNumber = await this.getNextOrderNumber();
        let order;
        try {
            order = await new this.orderModel({
                orderNumber,
                customerId,
                status: shared_types_1.OrderStatus.PLACED,
                items: itemSnapshots,
                subtotalPaisa,
                deliveryFeePaisa,
                totalPaisa,
                deliveryAddress: body.deliveryAddress,
                payment: { method: body.payment.method ?? shared_types_1.PaymentMethod.COD, status: shared_types_1.PaymentStatus.PENDING },
                notes: body.notes,
                idempotencyKey,
                deliveryOtp: otp,
                statusHistory: [{ status: shared_types_1.OrderStatus.PLACED, by: customerId, at: new Date() }],
            }).save();
        }
        catch (err) {
            // Two identical requests can both pass the lookup above; the unique index
            // on idempotencyKey then rejects one. Return the winning order to that
            // client instead of surfacing a raw 500.
            if (err.code === 11000 && idempotencyKey) {
                const dup = await this.orderModel
                    .findOne({ idempotencyKey, customerId })
                    .lean();
                if (dup)
                    return dup;
                throw new common_1.ConflictException('This order was already submitted');
            }
            throw err;
        }
        // Notify restaurant via socket (include customer contact for admin live board)
        let customerName;
        let customerPhone;
        try {
            const cust = await this.usersService.findById(customerId);
            customerName = cust.name;
            customerPhone = cust.phone;
        }
        catch {
            // ignore
        }
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_NEW, {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            totalPaisa: order.totalPaisa,
            itemCount: order.items.length,
            customerName,
            customerPhone,
        });
        return order;
    }
    async enrichOrders(orders, opts) {
        if (orders.length === 0 || (!opts.includeCustomer && !opts.includeRider)) {
            return orders;
        }
        const ids = [];
        for (const o of orders) {
            if (opts.includeCustomer && o.customerId)
                ids.push(o.customerId.toString());
            if (opts.includeRider && o.riderId)
                ids.push(o.riderId.toString());
        }
        const users = typeof this.usersService.findManyByIds === 'function'
            ? await this.usersService.findManyByIds(ids)
            : [];
        const userMap = new Map(users.map((u) => [u._id, u]));
        return orders.map((o) => {
            const out = { ...o };
            if (opts.includeCustomer && o.customerId) {
                const cust = userMap.get(o.customerId.toString());
                if (cust) {
                    out.customer = cust;
                    out.customerName = cust.name;
                    out.customerPhone = cust.phone;
                }
            }
            if (opts.includeRider && o.riderId) {
                const rider = userMap.get(o.riderId.toString());
                if (rider) {
                    out.rider = rider;
                    out.riderName = rider.name;
                    out.riderPhone = rider.phone;
                }
            }
            return out;
        });
    }
    // ── Customer: list orders ──────────────────────────────
    async listForCustomer(customerId, page = 1, limit = 20) {
        const safePage = Math.max(1, Math.floor(page) || 1);
        const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 20), 50);
        const skip = (safePage - 1) * safeLimit;
        return this.orderModel
            .find({ customerId })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean();
    }
    // ── Get order by ID (with ownership check) ─────────────
    async getById(orderId, userId, role) {
        const order = await this.orderModel.findById(orderId).lean();
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (role === shared_types_1.Role.CUSTOMER && order.customerId.toString() !== userId) {
            throw new common_1.ForbiddenException('Access denied');
        }
        if (role === shared_types_1.Role.RIDER && order.riderId?.toString() !== userId) {
            throw new common_1.ForbiddenException('Access denied');
        }
        const includeCustomer = role === shared_types_1.Role.ADMIN || role === shared_types_1.Role.STAFF || role === shared_types_1.Role.RIDER;
        const includeRider = role === shared_types_1.Role.ADMIN || role === shared_types_1.Role.STAFF || role === shared_types_1.Role.CUSTOMER;
        const [enriched] = await this.enrichOrders([order], { includeCustomer, includeRider });
        return enriched;
    }
    // ── Admin: all orders (paginated) ──────────────────────
    async listAll(status, page = 1, limit = 50) {
        const filter = {};
        if (status)
            filter['status'] = status;
        const safePage = Math.max(1, Math.floor(page) || 1);
        const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 50), 100);
        const skip = (safePage - 1) * safeLimit;
        const [orders, total] = await Promise.all([
            this.orderModel
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(safeLimit)
                .lean(),
            this.orderModel.countDocuments(filter),
        ]);
        const items = await this.enrichOrders(orders, { includeCustomer: true, includeRider: true });
        return { items, total, page: safePage, limit: safeLimit };
    }
    // ── State transition (all actors) ─────────────────────
    async transition(orderId, toStatus, actorId, role, note) {
        if (toStatus === shared_types_1.OrderStatus.DELIVERED) {
            throw new common_1.BadRequestException('Use /orders/:id/deliver with delivery OTP to complete delivery');
        }
        const order = await this.orderModel.findById(orderId);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (role === shared_types_1.Role.RIDER && order.riderId?.toString() !== actorId) {
            throw new common_1.ForbiddenException('Not assigned rider');
        }
        if (!(0, order_state_machine_1.canTransition)(order.status, toStatus, role)) {
            throw new common_1.BadRequestException(`Cannot move from ${order.status} → ${toStatus} as ${role}`);
        }
        const previousStatus = order.status;
        const set = { status: toStatus };
        if (toStatus === shared_types_1.OrderStatus.REJECTED && note)
            set.rejectionReason = note;
        if (toStatus === shared_types_1.OrderStatus.CANCELLED && note)
            set.cancellationReason = note;
        if (toStatus === shared_types_1.OrderStatus.DELIVERY_FAILED && note)
            set.failureReason = note;
        // Compare-and-swap: only apply if the status is still the one we validated.
        // Concurrent actors (e.g. staff accept + customer cancel) can no longer both
        // write; the loser gets a clear 409 and can refresh.
        const saved = await this.orderModel.findOneAndUpdate({ _id: orderId, status: previousStatus }, {
            $set: set,
            $push: {
                statusHistory: { status: toStatus, by: actorId, at: new Date(), note },
            },
        }, { new: true });
        if (!saved) {
            throw new common_1.ConflictException('Order status changed. Refresh and try again.');
        }
        if (toStatus === shared_types_1.OrderStatus.CANCELLED && previousStatus === shared_types_1.OrderStatus.READY) {
            this.gateway.emitToAvailableRiders(shared_types_1.SocketEvents.DELIVERY_REQUEST_CANCELLED, {
                orderId: saved._id.toString(),
                orderNumber: saved.orderNumber,
                reason: 'cancelled',
            });
        }
        if (toStatus === shared_types_1.OrderStatus.CANCELLED && saved.riderId) {
            this.gateway.emitToCustomer(saved.riderId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
                orderId: saved._id.toString(),
                status: shared_types_1.OrderStatus.CANCELLED,
            });
        }
        // ── Post-transition side-effects ──────────────────────
        await this.handlePostTransition(saved, actorId);
        return saved;
    }
    // ── Admin / Staff: assign specific rider ──────────────
    async assignRider(orderId, riderId, actorId) {
        const rider = await this.usersService.findById(riderId);
        if (!rider || rider.role !== shared_types_1.Role.RIDER || rider.isSuspended) {
            throw new common_1.BadRequestException('Target user is not an active rider');
        }
        const order = await this.orderModel.findOneAndUpdate({ _id: orderId, status: shared_types_1.OrderStatus.READY, riderId: null }, {
            $set: { status: shared_types_1.OrderStatus.RIDER_ASSIGNED, riderId },
            $push: {
                statusHistory: {
                    status: shared_types_1.OrderStatus.RIDER_ASSIGNED,
                    by: actorId,
                    at: new Date(),
                    note: `Assigned to rider ${rider.name}`,
                },
            },
        }, { new: true });
        if (!order)
            throw new common_1.ConflictException('Order already assigned or not in READY status');
        this.gateway.emitToAvailableRiders(shared_types_1.SocketEvents.DELIVERY_REQUEST_CANCELLED, {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            reason: 'accepted',
        });
        const customer = await this.usersService.findById(order.customerId.toString());
        if (customer?.fcmToken) {
            await this.notifications.notifyCustomerOrderStatus(customer.fcmToken, order.orderNumber, shared_types_1.OrderStatus.RIDER_ASSIGNED, order._id.toString());
        }
        if (rider.fcmToken) {
            await this.notifications.notifyRiderDeliveryRequest(rider.fcmToken, order.orderNumber, order._id.toString());
        }
        this.gateway.emitToCustomer(order.customerId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: order._id.toString(), status: shared_types_1.OrderStatus.RIDER_ASSIGNED,
        });
        this.gateway.emitToCustomer(riderId, shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: order._id.toString(), status: shared_types_1.OrderStatus.RIDER_ASSIGNED, riderId,
        });
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: order._id.toString(), status: shared_types_1.OrderStatus.RIDER_ASSIGNED, riderId,
        });
        return order;
    }
    // ── Rider accept (ATOMIC — prevents race condition) ────
    async riderAccept(orderId, riderId) {
        // A suspended/deleted rider may still hold a valid access token for up to
        // 15 minutes; verify the account before assigning the delivery.
        const rider = await this.usersService.findById(riderId);
        if (rider.role !== shared_types_1.Role.RIDER || rider.isSuspended) {
            throw new common_1.ForbiddenException('Rider account is not active');
        }
        const order = await this.orderModel.findOneAndUpdate({ _id: orderId, status: shared_types_1.OrderStatus.READY, riderId: null }, {
            $set: { status: shared_types_1.OrderStatus.RIDER_ASSIGNED, riderId },
            $push: {
                statusHistory: { status: shared_types_1.OrderStatus.RIDER_ASSIGNED, by: riderId, at: new Date() },
            },
        }, { new: true });
        if (!order)
            throw new common_1.ConflictException('Order already taken or not available');
        this.gateway.emitToAvailableRiders(shared_types_1.SocketEvents.DELIVERY_REQUEST_CANCELLED, {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            reason: 'accepted',
        });
        // Notify customer their rider is assigned
        const customer = await this.usersService.findById(order.customerId.toString());
        if (customer?.fcmToken) {
            await this.notifications.notifyCustomerOrderStatus(customer.fcmToken, order.orderNumber, shared_types_1.OrderStatus.RIDER_ASSIGNED, order._id.toString());
        }
        this.gateway.emitToCustomer(order.customerId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: order._id.toString(), status: shared_types_1.OrderStatus.RIDER_ASSIGNED,
        });
        // Let restaurant know
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: order._id.toString(), status: shared_types_1.OrderStatus.RIDER_ASSIGNED, riderId,
        });
        return order;
    }
    // ── Delivery: verify OTP (ATOMIC + attempt cap) ───────
    async verifyOtpAndDeliver(orderId, riderId, otp, cashCollectedPaisa) {
        const cleanOtp = otp.trim();
        if (!cleanOtp)
            throw new common_1.BadRequestException('OTP is required');
        const saved = await this.orderModel.findOneAndUpdate({
            _id: orderId,
            riderId,
            status: shared_types_1.OrderStatus.PICKED_UP,
            deliveryOtp: cleanOtp,
            $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
        }, {
            $set: {
                status: shared_types_1.OrderStatus.DELIVERED,
                'payment.amountCollectedPaisa': cashCollectedPaisa,
                'payment.status': shared_types_1.PaymentStatus.COLLECTED,
            },
            $push: {
                statusHistory: { status: shared_types_1.OrderStatus.DELIVERED, by: riderId, at: new Date() },
            },
        }, { new: true });
        if (!saved) {
            const existing = await this.orderModel.findById(orderId).select('+deliveryOtp');
            if (!existing)
                throw new common_1.NotFoundException('Order not found');
            if (existing.riderId?.toString() !== riderId)
                throw new common_1.ForbiddenException('Not assigned rider');
            if (existing.status === shared_types_1.OrderStatus.DELIVERED) {
                throw new common_1.ConflictException('Order has already been delivered');
            }
            if (existing.status !== shared_types_1.OrderStatus.PICKED_UP) {
                throw new common_1.BadRequestException('Order must be PICKED_UP before delivery');
            }
            if ((existing.deliveryOtpAttempts ?? 0) >= 5) {
                throw new common_1.BadRequestException('Too many invalid OTP attempts. Contact support to complete delivery.');
            }
            const bumped = await this.orderModel.findOneAndUpdate({
                _id: orderId,
                riderId,
                status: shared_types_1.OrderStatus.PICKED_UP,
                $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
            }, { $inc: { deliveryOtpAttempts: 1 } }, { new: true });
            const remaining = Math.max(0, 5 - (bumped?.deliveryOtpAttempts ?? 5));
            throw new common_1.BadRequestException(remaining > 0
                ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
                : 'Too many invalid OTP attempts. Contact support to complete delivery.');
        }
        // Always record the authoritative order total in the rider's cash ledger (never rider-supplied cash)
        if (saved.payment?.method === shared_types_1.PaymentMethod.COD || !saved.payment?.method) {
            await this.ridersService.addUnsettledCash(riderId, saved.totalPaisa);
        }
        // Notify customer
        const customer = await this.usersService.findById(saved.customerId.toString());
        if (customer?.fcmToken) {
            await this.notifications.notifyCustomerOrderStatus(customer.fcmToken, saved.orderNumber, shared_types_1.OrderStatus.DELIVERED, saved._id.toString());
        }
        this.gateway.emitToCustomer(saved.customerId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: saved._id.toString(), status: shared_types_1.OrderStatus.DELIVERED,
        });
        this.gateway.emitToOrder(saved._id.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: saved._id.toString(), status: shared_types_1.OrderStatus.DELIVERED,
        });
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: saved._id.toString(), status: shared_types_1.OrderStatus.DELIVERED,
        });
        return saved;
    }
    // ── Customer: cancel ───────────────────────────────────
    async cancel(orderId, customerId, reason) {
        const order = await this.orderModel.findById(orderId);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (order.customerId.toString() !== customerId)
            throw new common_1.ForbiddenException('Access denied');
        if (!(0, order_state_machine_1.canTransition)(order.status, shared_types_1.OrderStatus.CANCELLED, shared_types_1.Role.CUSTOMER)) {
            throw new common_1.BadRequestException(`Orders can only be cancelled while in PLACED status (current: ${order.status}). For assistance, please call the restaurant directly.`);
        }
        // Compare-and-swap so a cancellation racing staff acceptance cannot both win.
        const saved = await this.orderModel.findOneAndUpdate({ _id: orderId, customerId, status: order.status }, {
            $set: { status: shared_types_1.OrderStatus.CANCELLED, cancellationReason: reason },
            $push: {
                statusHistory: { status: shared_types_1.OrderStatus.CANCELLED, by: customerId, at: new Date(), note: reason },
            },
        }, { new: true });
        if (!saved) {
            throw new common_1.ConflictException('Order status changed. Please refresh before cancelling.');
        }
        // Emit to order room (so customer on tracking screen updates) & restaurant
        this.gateway.emitToOrder(saved._id.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: saved._id.toString(), status: shared_types_1.OrderStatus.CANCELLED,
        });
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId: saved._id.toString(), status: shared_types_1.OrderStatus.CANCELLED,
        });
        if (saved.riderId) {
            this.gateway.emitToCustomer(saved.riderId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
                orderId: saved._id.toString(), status: shared_types_1.OrderStatus.CANCELLED,
            });
        }
        return saved;
    }
    // ── Get order OTP (for customer tracking screen only) ──
    async getOtpForCustomer(orderId, customerId) {
        const order = await this.orderModel.findById(orderId).select('+deliveryOtp');
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (order.customerId.toString() !== customerId)
            throw new common_1.ForbiddenException('Access denied');
        return order.deliveryOtp ?? '';
    }
    // ── Rider: available orders list (NO customer PII or street address) ──
    async getAvailableOrders() {
        return this.orderModel
            .find({ status: shared_types_1.OrderStatus.READY, riderId: null })
            .sort({ createdAt: 1 })
            .select('-deliveryOtp -deliveryAddress.addressLine -deliveryAddress.landmark')
            .lean();
    }
    // ── Rider: active order ───────────────────────────────
    async getRiderActiveOrder(riderId) {
        const order = await this.orderModel
            .findOne({
            riderId,
            status: { $in: [shared_types_1.OrderStatus.RIDER_ASSIGNED, shared_types_1.OrderStatus.PICKED_UP] },
        })
            .lean();
        if (!order)
            return null;
        const [enriched] = await this.enrichOrders([order], { includeCustomer: true, includeRider: false });
        return enriched;
    }
    // ── Admin analytics (Asia/Karachi UTC+5) ────────────────
    async getAnalytics(days = 30) {
        const safeDays = Math.min(Math.max(Math.floor(days) || 30, 1), 365);
        const PKT_OFFSET_MS = 5 * 3_600_000;
        const pktNow = new Date(Date.now() + PKT_OFFSET_MS);
        const startPktDay = new Date(Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate() - (safeDays - 1)));
        const fromUtc = new Date(startPktDay.getTime() - PKT_OFFSET_MS);
        const [revenueDaily, statusData, hourlyRaw, topItemsRaw] = await Promise.all([
            this.orderModel.aggregate([
                { $match: { createdAt: { $gte: fromUtc }, status: shared_types_1.OrderStatus.DELIVERED } },
                {
                    $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Karachi' } },
                        revenuePaisa: { $sum: '$totalPaisa' },
                        count: { $sum: 1 },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
            this.orderModel.aggregate([
                { $match: { createdAt: { $gte: fromUtc } } },
                { $group: { _id: '$status', count: { $sum: 1 } } },
            ]),
            this.orderModel.aggregate([
                { $match: { createdAt: { $gte: fromUtc } } },
                {
                    $group: {
                        _id: { $hour: { date: '$createdAt', timezone: 'Asia/Karachi' } },
                        orders: { $sum: 1 },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
            this.orderModel.aggregate([
                { $match: { createdAt: { $gte: fromUtc }, status: shared_types_1.OrderStatus.DELIVERED } },
                { $unwind: '$items' },
                {
                    $group: {
                        _id: { $ifNull: ['$items.menuItemId', '$items.name'] },
                        name: { $first: '$items.name' },
                        qty: { $sum: { $ifNull: ['$items.quantity', 1] } },
                        revenuePaisa: {
                            $sum: {
                                $ifNull: [
                                    '$items.lineTotalPaisa',
                                    { $multiply: [{ $ifNull: ['$items.unitPricePaisa', 0] }, { $ifNull: ['$items.quantity', 1] }] },
                                ],
                            },
                        },
                    },
                },
                { $sort: { qty: -1 } },
                { $limit: 5 },
            ]),
        ]);
        const dailyMap = new Map(revenueDaily.map((d) => [String(d._id), { revenuePaisa: d.revenuePaisa ?? 0, count: d.count ?? 0 }]));
        const revenueTrend = Array.from({ length: safeDays }, (_, i) => {
            const dayUtc = new Date(startPktDay.getTime() + i * 86_400_000);
            const isoDate = dayUtc.toISOString().slice(0, 10);
            const label = dayUtc.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
            const entry = dailyMap.get(isoDate);
            return {
                isoDate,
                date: label,
                revenuePaisa: entry?.revenuePaisa ?? 0,
                orders: entry?.count ?? 0,
            };
        });
        const hourMap = new Map(hourlyRaw.map((h) => [Number(h._id), Number(h.orders ?? 0)]));
        const hourlyBreakdown = Array.from({ length: 24 }, (_, h) => ({
            hour: `${String(h).padStart(2, '0')}:00`,
            orders: hourMap.get(h) ?? 0,
        }));
        const totalRevenuePaisa = revenueDaily.reduce((s, r) => s + (r.revenuePaisa ?? 0), 0);
        const deliveredCount = revenueDaily.reduce((s, r) => s + (r.count ?? 0), 0);
        const totalOrdersCount = statusData.reduce((s, r) => s + (r.count ?? 0), 0);
        const avgOrderValuePaisa = deliveredCount > 0 ? Math.round(totalRevenuePaisa / deliveredCount) : 0;
        return {
            rangeDays: safeDays,
            timezone: 'Asia/Karachi',
            summary: {
                totalRevenuePaisa,
                deliveredCount,
                totalOrdersCount,
                avgOrderValuePaisa,
            },
            revenueTrend,
            statusBreakdown: statusData.map((s) => ({ status: String(s._id), count: Number(s.count ?? 0) })),
            hourlyBreakdown,
            topItems: topItemsRaw.map((it) => ({
                menuItemId: String(it._id),
                name: String(it.name ?? 'Menu Item'),
                qty: Number(it.qty ?? 0),
                revenuePaisa: Number(it.revenuePaisa ?? 0),
            })),
        };
    }
    // ── Private: post-transition side-effects ─────────────
    async handlePostTransition(order, _actorId) {
        const orderId = order._id.toString();
        const { status, orderNumber, customerId } = order;
        // 1. Notify customer via socket + FCM on every status change
        this.gateway.emitToCustomer(customerId.toString(), shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId, status,
        });
        this.gateway.emitToOrder(orderId, shared_types_1.SocketEvents.ORDER_STATUS, {
            orderId, status,
        });
        this.gateway.emitToRestaurant(shared_types_1.SocketEvents.ORDER_STATUS, { orderId, status });
        const customer = await this.usersService.findById(customerId.toString());
        if (customer?.fcmToken) {
            await this.notifications.notifyCustomerOrderStatus(customer.fcmToken, orderNumber, status, orderId);
        }
        // 2. When READY: dispatch to riders via socket + FCM + start 60s timeout job
        if (status === shared_types_1.OrderStatus.READY) {
            // Find all online riders and send delivery request
            const onlineRiders = await this.usersService.findOnlineRiders();
            const riderFcmTokens = {};
            // Socket push to all available riders (rough coords only — NO customer PII or street address)
            this.gateway.emitToAvailableRiders(shared_types_1.SocketEvents.DELIVERY_REQUEST, {
                orderId,
                orderNumber,
                totalPaisa: order.totalPaisa,
                itemCount: order.items.length,
                riderPayoutPaisa: (0, env_1.envInt)(process.env.RIDER_PAYOUT_PAISA, 15000),
                pickupAddress: process.env.RESTAURANT_ADDRESS ?? `${process.env.RESTAURANT_NAME ?? 'FastFood'} Kitchen`,
                restaurantLat: (0, env_1.envFloat)(process.env.RESTAURANT_LAT, 31.5204),
                restaurantLng: (0, env_1.envFloat)(process.env.RESTAURANT_LNG, 74.3587),
                deliveryAddress: {
                    lat: order.deliveryAddress?.lat,
                    lng: order.deliveryAddress?.lng,
                },
                expiresAt: new Date(Date.now() + 30_000).toISOString(),
            });
            // FCM backup to riders
            for (const rider of onlineRiders) {
                if (rider.fcmToken) {
                    riderFcmTokens[rider._id.toString()] = rider.fcmToken;
                }
            }
            const tokens = Object.values(riderFcmTokens);
            if (tokens.length) {
                await this.notifications.notifyRiderDeliveryRequest(tokens[0], orderNumber, orderId);
                if (tokens.length > 1) {
                    await this.notifications.sendToTokens(tokens.slice(1), '🏍️ New Delivery Request', `Order #${orderNumber} is ready for pickup`, { type: 'DELIVERY_REQUEST', orderId });
                }
            }
            // Enqueue 60s timeout job — if nobody accepts, alert admin
            if (this.dispatchQueue) {
                await this.dispatchQueue.add(rider_dispatch_processor_1.JOB_DISPATCH_OFFER, { orderId, orderNumber, riderFcmTokens }, { delay: 60_000, attempts: 1, removeOnComplete: true, removeOnFail: true });
            }
        }
    }
};
exports.OrdersService = OrdersService;
exports.OrdersService = OrdersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(order_schema_1.Order.name)),
    __param(1, (0, mongoose_1.InjectModel)(order_counter_schema_1.OrderCounter.name)),
    __param(7, (0, common_1.Optional)()),
    __param(7, (0, bullmq_1.InjectQueue)(rider_dispatch_processor_1.RIDER_DISPATCH_QUEUE)),
    __metadata("design:paramtypes", [mongoose_2.Model,
        mongoose_2.Model,
        menu_service_1.MenuService,
        notifications_service_1.NotificationsService,
        realtime_gateway_1.RealtimeGateway,
        users_service_1.UsersService,
        riders_module_1.RidersService, Object])
], OrdersService);
//# sourceMappingURL=orders.service.js.map