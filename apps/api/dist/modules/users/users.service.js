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
const shared_types_1 = require("@fastfood/shared-types");
const user_schema_1 = require("./user.schema");
let UsersService = class UsersService {
    userModel;
    constructor(userModel) {
        this.userModel = userModel;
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
        return this.userModel.findOne({ phone }).select('+password').exec();
    }
    async findByEmail(email) {
        return this.userModel.findOne({ email }).select('+password').exec();
    }
    async create(data) {
        const user = new this.userModel(data);
        return user.save();
    }
    async createStaff(dto) {
        const cleanPhone = dto.phone.trim();
        const cleanEmail = dto.email?.trim().toLowerCase() || undefined;
        const dup = await this.userModel
            .findOne(cleanEmail ? { $or: [{ phone: cleanPhone }, { email: cleanEmail }] } : { phone: cleanPhone })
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
            await this.userModel.db.collection('riders').updateOne({ userId: created._id.toString() }, {
                $setOnInsert: {
                    userId: created._id.toString(),
                    isOnline: false,
                    totalDeliveries: 0,
                    unsettledCashPaisa: 0,
                    fixedSalaryPaisa: 0,
                    settlements: [],
                },
                $set: {
                    fixedSalaryPaisa: typeof dto.fixedSalaryPaisa === 'number' ? dto.fixedSalaryPaisa : 0,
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
        const user = await this.userModel
            .findByIdAndUpdate(id, { $set: { savedAddress: dto } }, { new: true })
            .exec();
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return user;
    }
    async saveFcmToken(userId, fcmToken) {
        await this.userModel.findByIdAndUpdate(userId, { $set: { fcmToken } }).exec();
    }
    async clearFcmToken(userId) {
        await this.userModel.findByIdAndUpdate(userId, { $unset: { fcmToken: 1 } }).exec();
    }
    async suspendUser(id, reason) {
        await this.userModel
            .findByIdAndUpdate(id, { $set: { isSuspended: true, suspensionReason: reason ?? null } })
            .exec();
        // Revoke all refresh tokens immediately so suspended user cannot mint new JWTs
        await this.userModel.db.collection('refreshtokens').deleteMany({ userId: id });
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
            .find({ role: 'rider', isOnline: true, isSuspended: false })
            .select('_id fcmToken name')
            .lean();
    }
    async listAllPaginated(role, page = 1, limit = 50) {
        const filter = {};
        if (role)
            filter['role'] = role;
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
    __metadata("design:paramtypes", [mongoose_2.Model])
], UsersService);
//# sourceMappingURL=users.service.js.map