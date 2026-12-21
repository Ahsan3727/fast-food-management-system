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
Object.defineProperty(exports, "__esModule", { value: true });
exports.UsersService = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const argon2_1 = __importDefault(require("argon2"));
const uuid_1 = require("uuid");
const shared_types_1 = require("@fastfood/shared-types");
const utils_1 = require("@fastfood/utils");
const user_schema_1 = require("./user.schema");
const blocked_phone_schema_1 = require("./blocked-phone.schema");
const realtime_gateway_1 = require("../../realtime/realtime.gateway");
let UsersService = class UsersService {
    userModel;
    blockedPhoneModel;
    gateway;
    constructor(userModel, blockedPhoneModel, gateway) {
        this.userModel = userModel;
        this.blockedPhoneModel = blockedPhoneModel;
        this.gateway = gateway;
    }
    async findById(id) {
        const user = await this.userModel.findById(id).exec();
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return user;
    }
    async findManyByIds(ids) {
        const unique = [...new Set(ids.filter((id) => mongoose_2.Types.ObjectId.isValid(id)))];
        if (unique.length === 0)
            return [];
        const rows = await this.userModel
            .find({ _id: { $in: unique } })
            .select('_id name phone')
            .lean();
        return rows.map((r) => ({ _id: r._id.toString(), name: r.name, phone: r.phone }));
    }
    async findByPhone(phone) {
        const candidates = (0, utils_1.phoneLookupCandidates)(phone);
        if (candidates.length === 0)
            return null;
        if (candidates.length === 1) {
            return this.userModel.findOne({ phone: candidates[0] }).select('+password').exec();
        }
        return this.userModel.findOne({ phone: { $in: candidates } }).select('+password').exec();
    }
    async findByEmail(email) {
        return this.userModel.findOne({ email: email.trim().toLowerCase() }).select('+password').exec();
    }
    async create(data) {
        const user = new this.userModel(data);
        return user.save();
    }
    async createStaff(dto) {
        const cleanPhone = (0, utils_1.normalizePakistaniPhone)(dto.phone);
        if (!cleanPhone || cleanPhone.length < 7) {
            throw new common_1.BadRequestException('A valid phone number is required');
        }
        const candidates = (0, utils_1.phoneLookupCandidates)(dto.phone);
        const cleanEmail = dto.email?.trim().toLowerCase() || undefined;
        const phoneFilter = candidates.length > 1 ? { phone: { $in: candidates } } : { phone: cleanPhone };
        const dup = await this.userModel
            .findOne(cleanEmail ? { $or: [phoneFilter, { email: cleanEmail }] } : phoneFilter)
            .lean();
        if (dup) {
            throw new common_1.ConflictException('A user with this phone number or email already exists');
        }
        const passwordHash = await argon2_1.default.hash(dto.password);
        const created = await new this.userModel({
            name: dto.name.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            password: passwordHash,
            role: dto.role,
        }).save();
        if (dto.role === shared_types_1.Role.RIDER) {
            const salary = typeof dto.fixedSalaryPaisa === 'number' ? dto.fixedSalaryPaisa : 0;
            // Keep fixedSalaryPaisa strictly in $set so Mongo never raises ConflictingUpdateOperators (code 40).
            await this.userModel.db.collection('riders').updateOne({ userId: created._id.toString() }, {
                $setOnInsert: {
                    userId: created._id.toString(),
                    isOnline: false,
                    totalDeliveries: 0,
                    unsettledCashPaisa: 0,
                    settlements: [],
                },
                $set: {
                    fixedSalaryPaisa: salary,
                },
            }, { upsert: true });
        }
        const { password: _pw, ...safe } = created.toObject();
        return safe;
    }
    async updateProfile(id, dto) {
        const user = await this.userModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .exec();
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return user;
    }
    async updateAddress(id, dto) {
        const existing = await this.findById(id);
        const list = Array.isArray(existing.savedAddresses)
            ? existing.savedAddresses.map((a) => ({ ...a }))
            : [];
        const entryId = dto.id?.trim() || (0, uuid_1.v4)();
        const label = dto.label?.trim() || 'Home';
        const nextEntry = {
            id: entryId,
            label,
            lat: dto.lat,
            lng: dto.lng,
            addressLine: dto.addressLine.trim(),
            landmark: dto.landmark?.trim() || undefined,
            isDefault: dto.isDefault ?? true,
        };
        const idx = list.findIndex((a) => a.id === entryId);
        if (nextEntry.isDefault) {
            list.forEach((a) => {
                a.isDefault = false;
            });
        }
        if (idx >= 0) {
            list[idx] = nextEntry;
        }
        else {
            list.unshift(nextEntry);
        }
        const capped = list.slice(0, 10);
        const primary = capped.find((a) => a.isDefault) ?? capped[0];
        const user = await this.userModel
            .findByIdAndUpdate(id, {
            $set: {
                savedAddresses: capped,
                savedAddress: primary
                    ? {
                        lat: primary.lat,
                        lng: primary.lng,
                        addressLine: primary.addressLine,
                        landmark: primary.landmark,
                    }
                    : undefined,
            },
        }, { new: true })
            .exec();
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return user;
    }
    async deleteAddress(id, addressId) {
        const existing = await this.findById(id);
        const filtered = (existing.savedAddresses ?? []).filter((a) => a.id !== addressId);
        if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
            filtered[0].isDefault = true;
        }
        const primary = filtered.find((a) => a.isDefault) ?? filtered[0];
        const update = {
            $set: {
                savedAddresses: filtered,
                ...(primary
                    ? {
                        savedAddress: {
                            lat: primary.lat,
                            lng: primary.lng,
                            addressLine: primary.addressLine,
                            landmark: primary.landmark,
                        },
                    }
                    : {}),
            },
        };
        if (!primary) {
            update.$unset = { savedAddress: 1 };
        }
        const user = await this.userModel.findByIdAndUpdate(id, update, { new: true }).exec();
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return user;
    }
    async saveFcmToken(userId, fcmToken) {
        const cleanToken = fcmToken.trim();
        if (!cleanToken)
            return;
        // Prevent token leakage when multiple users sign in on the same device
        await this.userModel
            .updateMany({ _id: { $ne: userId }, fcmToken: cleanToken }, { $unset: { fcmToken: 1 } })
            .exec();
        await this.userModel.findByIdAndUpdate(userId, { $set: { fcmToken: cleanToken } }).exec();
    }
    async clearFcmToken(userId) {
        await this.userModel.findByIdAndUpdate(userId, { $unset: { fcmToken: 1 } }).exec();
    }
    async adjustLoyaltyPoints(userId, deltaPoints) {
        if (!Number.isInteger(deltaPoints) || deltaPoints === 0) {
            const u = await this.findById(userId);
            return u.loyaltyPointsBalance ?? 0;
        }
        if (deltaPoints < 0) {
            const need = Math.abs(deltaPoints);
            const updated = await this.userModel
                .findOneAndUpdate({ _id: userId, loyaltyPointsBalance: { $gte: need } }, { $inc: { loyaltyPointsBalance: deltaPoints } }, { new: true })
                .exec();
            if (!updated) {
                throw new common_1.BadRequestException('Insufficient loyalty points balance');
            }
            return updated.loyaltyPointsBalance ?? 0;
        }
        const updated = await this.userModel
            .findByIdAndUpdate(userId, { $inc: { loyaltyPointsBalance: deltaPoints } }, { new: true })
            .exec();
        return updated?.loyaltyPointsBalance ?? 0;
    }
    async suspendUser(id, reason) {
        await this.userModel
            .findByIdAndUpdate(id, {
            $set: { isSuspended: true, isOnline: false, suspensionReason: reason ?? null },
        })
            .exec();
        await this.userModel.db.collection('riders').updateOne({ userId: id }, { $set: { isOnline: false } });
        // Revoke all refresh tokens immediately so suspended user cannot mint new JWTs
        await this.userModel.db.collection('refreshtokens').deleteMany({ userId: id });
        this.gateway?.disconnectUser(id);
    }
    async activateUser(id) {
        await this.userModel
            .findByIdAndUpdate(id, { $set: { isSuspended: false }, $unset: { suspensionReason: 1 } })
            .exec();
    }
    async setOnlineStatus(id, isOnline) {
        await this.userModel.findByIdAndUpdate(id, { $set: { isOnline } }).exec();
    }
    // Find all riders who are currently online (for delivery dispatch)
    async findOnlineRiders() {
        return this.userModel
            .find({ role: 'rider', isOnline: true, isSuspended: false, isActive: { $ne: false } })
            .select('_id fcmToken name phone')
            .lean();
    }
    // ── Phone Blocklist ───────────────────────────────────
    async isPhoneBlocked(phone) {
        if (!this.blockedPhoneModel)
            return null;
        const candidates = (0, utils_1.phoneLookupCandidates)(phone);
        if (candidates.length === 0)
            return null;
        return this.blockedPhoneModel.findOne({ phone: { $in: candidates } }).lean();
    }
    async listBlockedPhones() {
        if (!this.blockedPhoneModel)
            return [];
        return this.blockedPhoneModel.find({}).sort({ createdAt: -1 }).lean();
    }
    async blockPhone(phone, reason, actorId) {
        if (!this.blockedPhoneModel)
            return null;
        const normalized = (0, utils_1.normalizePakistaniPhone)(phone);
        if (!normalized || normalized.length < 7) {
            throw new common_1.BadRequestException('A valid phone number is required');
        }
        const record = await this.blockedPhoneModel.findOneAndUpdate({ phone: normalized }, { $set: { phone: normalized, reason: reason?.trim() || 'Blocked by admin', blockedBy: actorId } }, { upsert: true, new: true });
        // Also suspend any customer user holding that phone
        const candidates = (0, utils_1.phoneLookupCandidates)(normalized);
        const matchingUser = await this.userModel.findOne({ phone: { $in: candidates }, role: shared_types_1.Role.CUSTOMER }).lean();
        if (matchingUser) {
            await this.suspendUser(matchingUser._id.toString(), reason ?? 'Phone blocked');
        }
        return record;
    }
    async unblockPhone(phone) {
        if (!this.blockedPhoneModel)
            return { removed: false };
        const candidates = (0, utils_1.phoneLookupCandidates)(phone);
        await this.blockedPhoneModel.deleteMany({ phone: { $in: candidates } });
        return { removed: true };
    }
    async listAllPaginated(role, page = 1, limit = 50, search) {
        const filter = {};
        if (role === 'team') {
            filter['role'] = { $in: [shared_types_1.Role.STAFF, shared_types_1.Role.ADMIN] };
        }
        else if (role) {
            filter['role'] = role;
        }
        const q = search?.trim();
        if (q) {
            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escaped, 'i');
            const phoneCandidates = (0, utils_1.phoneLookupCandidates)(q);
            filter['$or'] = [
                { name: regex },
                { email: regex },
                { phone: regex },
                ...(phoneCandidates.length > 0 ? [{ phone: { $in: phoneCandidates } }] : []),
            ];
        }
        const safePage = Math.max(1, Math.floor(page) || 1);
        const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 50), 100);
        const skip = (safePage - 1) * safeLimit;
        const [users, total] = await Promise.all([
            this.userModel
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(safeLimit)
                .select('-password')
                .lean(),
            this.userModel.countDocuments(filter),
        ]);
        let items = users;
        if (role === 'rider' && users.length > 0) {
            const userIds = users.map((u) => u._id.toString());
            const riderRows = await this.userModel.db
                .collection('riders')
                .find({ userId: { $in: userIds } })
                .toArray();
            const riderMap = new Map(riderRows.map((r) => [String(r.userId), r]));
            items = users.map((u) => {
                const ledger = riderMap.get(u._id.toString());
                return {
                    ...u,
                    isOnline: Boolean(ledger?.isOnline ?? u.isOnline ?? false),
                    unsettledCashPaisa: Number(ledger?.unsettledCashPaisa ?? 0),
                    totalDeliveries: Number(ledger?.totalDeliveries ?? 0),
                    fixedSalaryPaisa: Number(ledger?.fixedSalaryPaisa ?? 0),
                    ratingAvg: typeof ledger?.ratingAvg === 'number' ? ledger.ratingAvg : undefined,
                    ratingCount: Number(ledger?.ratingCount ?? 0),
                };
            });
        }
        return { items, total, page: safePage, limit: safeLimit };
    }
    async listAll(role, page = 1, limit = 50) {
        const res = await this.listAllPaginated(role, page, limit);
        return res.items;
    }
};
exports.UsersService = UsersService;
exports.UsersService = UsersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(user_schema_1.User.name)),
    __param(1, (0, common_1.Optional)()),
    __param(1, (0, mongoose_1.InjectModel)(blocked_phone_schema_1.BlockedPhone.name)),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [mongoose_2.Model,
        mongoose_2.Model,
        realtime_gateway_1.RealtimeGateway])
], UsersService);
//# sourceMappingURL=users.service.js.map