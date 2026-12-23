import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import argon2 from 'argon2';
import { Role } from '@fastfood/shared-types';
import { normalizePakistaniPhone, phoneLookupCandidates } from '@fastfood/utils';
import { User, UserDocument } from './user.schema';
import { BlockedPhone, BlockedPhoneDocument } from './blocked-phone.schema';
import { UpdateProfileDto, UpdateAddressDto, EditAddressDto, CreateStaffDto } from './users.dto';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.module';
import {
  blockPhoneHelper,
  clearFcmTokenHelper,
  deleteSavedAddressHelper,
  editSavedAddressHelper,
  isPhoneBlockedHelper,
  saveFcmTokenHelper,
  unblockPhoneHelper,
  updateSavedAddressHelper,
} from './users-profile.helper';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @Optional() @InjectModel(BlockedPhone.name) private blockedPhoneModel?: Model<BlockedPhoneDocument>,
    @Optional() private readonly gateway?: RealtimeGateway,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async findById(id: string): Promise<UserDocument> {
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async findByIdWithSecrets(id: string): Promise<UserDocument> {
    const user = await this.userModel
      .findById(id)
      .select('+password +pinHash +pinAttempts +pinLockedUntil +passwordResetTokenHash +passwordResetExpiresAt +failedLoginAttempts +loginLockedUntil')
      .exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async findManyByIds(
    ids: string[],
  ): Promise<Array<{ _id: string; name: string; phone?: string; vehicleInfo?: string }>> {
    const unique = [...new Set(ids.filter((id) => Types.ObjectId.isValid(id)))];
    if (unique.length === 0) return [];
    const rows = await this.userModel
      .find({ _id: { $in: unique } })
      .select('_id name phone vehicleInfo')
      .lean();
    return rows.map((r) => ({
      _id: r._id.toString(),
      name: r.name,
      phone: r.phone,
      ...(r.vehicleInfo ? { vehicleInfo: r.vehicleInfo } : {}),
    }));
  }

  async findByPhone(phone: string): Promise<UserDocument | null> {
    const candidates = phoneLookupCandidates(phone);
    if (candidates.length === 0) return null;
    const selectFields = '+password +pinHash +pinAttempts +pinLockedUntil +passwordResetTokenHash +passwordResetExpiresAt +failedLoginAttempts +loginLockedUntil';
    if (candidates.length === 1) {
      return this.userModel.findOne({ phone: candidates[0] }).select(selectFields).exec();
    }
    return this.userModel.findOne({ phone: { $in: candidates } }).select(selectFields).exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .select('+password +passwordResetTokenHash +passwordResetExpiresAt +failedLoginAttempts +loginLockedUntil')
      .exec();
  }

  async create(data: Partial<User>): Promise<UserDocument> {
    const user = new this.userModel(data);
    return user.save();
  }

  async createStaff(dto: CreateStaffDto, actorId = 'system'): Promise<Record<string, any>> {
    const cleanPhone = normalizePakistaniPhone(dto.phone);
    if (!cleanPhone || cleanPhone.length < 7) {
      throw new BadRequestException('A valid phone number is required');
    }
    const candidates = phoneLookupCandidates(dto.phone);
    const cleanEmail = dto.email?.trim().toLowerCase() || undefined;
    const phoneFilter = candidates.length > 1 ? { phone: { $in: candidates } } : { phone: cleanPhone };
    const dup = await this.userModel
      .findOne(cleanEmail ? { $or: [phoneFilter, { email: cleanEmail }] } : phoneFilter)
      .lean();
    if (dup) {
      throw new ConflictException('A user with this phone number or email already exists');
    }

    const passwordHash = await argon2.hash(dto.password);
    const created = await new this.userModel({
      name: dto.name.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      password: passwordHash,
      role: dto.role,
      ...(dto.vehicleInfo?.trim() ? { vehicleInfo: dto.vehicleInfo.trim() } : {}),
    }).save();

    if (dto.role === Role.RIDER) {
      const salary = typeof dto.fixedSalaryPaisa === 'number' ? dto.fixedSalaryPaisa : 0;
      await this.userModel.db.collection('riders').updateOne(
        { userId: created._id.toString() },
        {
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
        },
        { upsert: true },
      );
    }

    await this.audit?.record({
      actorId,
      action: 'staff:create',
      targetId: created._id.toString(),
      after: { role: dto.role, name: created.name, phone: cleanPhone },
    }).catch(() => {});

    const { password: _pw, ...safe } = created.toObject();
    return safe;
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<UserDocument> {
    const user = await this.userModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateAddress(id: string, dto: UpdateAddressDto): Promise<UserDocument> {
    const existing = await this.findById(id);
    return updateSavedAddressHelper(this.userModel, existing, id, dto);
  }

  async editAddress(id: string, addressId: string, dto: EditAddressDto): Promise<UserDocument> {
    const existing = await this.findById(id);
    return editSavedAddressHelper(this.userModel, existing, id, addressId, dto);
  }

  async deleteAddress(id: string, addressId: string): Promise<UserDocument> {
    const existing = await this.findById(id);
    return deleteSavedAddressHelper(this.userModel, existing, id, addressId);
  }

  async saveFcmToken(
    userId: string,
    fcmToken: string,
    sessionId = 'default',
    platform = 'android',
  ): Promise<void> {
    return saveFcmTokenHelper(this.userModel, userId, fcmToken, sessionId, platform);
  }

  async clearFcmToken(userId: string, sessionId?: string): Promise<void> {
    return clearFcmTokenHelper(this.userModel, userId, sessionId);
  }

  async adjustLoyaltyPoints(userId: string, deltaPoints: number, session?: any): Promise<number> {
    if (!Number.isInteger(deltaPoints) || deltaPoints === 0) {
      const u = await this.findById(userId);
      return u.loyaltyPointsBalance ?? 0;
    }
    const opts: Record<string, unknown> = { new: true, ...(session ? { session } : {}) };
    if (deltaPoints < 0) {
      const need = Math.abs(deltaPoints);
      const updated = await this.userModel
        .findOneAndUpdate(
          { _id: userId, loyaltyPointsBalance: { $gte: need } },
          { $inc: { loyaltyPointsBalance: deltaPoints } },
          opts,
        )
        .exec();
      if (!updated) {
        throw new BadRequestException('Insufficient loyalty points balance');
      }
      return updated.loyaltyPointsBalance ?? 0;
    }
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $inc: { loyaltyPointsBalance: deltaPoints, loyaltyLifetimeEarned: deltaPoints } },
        opts,
      )
      .exec();
    return updated?.loyaltyPointsBalance ?? 0;
  }

  async suspendUser(id: string, reason?: string, actorId = 'system'): Promise<void> {
    if (actorId && actorId !== 'system' && id === actorId) {
      throw new BadRequestException('You cannot suspend your own account');
    }

    const target = await this.findById(id);
    if (target.role === Role.ADMIN && typeof this.userModel.countDocuments === 'function') {
      const otherAdmins = await this.userModel.countDocuments({
        _id: { $ne: id },
        role: Role.ADMIN,
        isSuspended: { $ne: true },
        isActive: { $ne: false },
      });
      if (otherAdmins < 1) {
        throw new BadRequestException('Cannot suspend the last active admin account');
      }
    }

    await this.userModel
      .findByIdAndUpdate(id, {
        $set: { isSuspended: true, isOnline: false, suspensionReason: reason ?? null },
      })
      .exec();
    await this.userModel.db?.collection?.('riders')?.updateOne({ userId: id }, { $set: { isOnline: false } });
    await this.userModel.db?.collection?.('refreshtokens')?.deleteMany({ userId: id });
    await this.audit?.record({
      actorId,
      action: 'user:suspend',
      targetId: id,
      reason: reason ?? undefined,
      before: { isSuspended: target.isSuspended },
      after: { isSuspended: true },
    }).catch(() => {});
    this.gateway?.disconnectUser(id);
  }

  async activateUser(id: string, actorId = 'system'): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(id, { $set: { isSuspended: false }, $unset: { suspensionReason: 1 } })
      .exec();
    await this.audit?.record({
      actorId,
      action: 'user:activate',
      targetId: id,
      after: { isSuspended: false },
    }).catch(() => {});
  }

  async setOnlineStatus(id: string, isOnline: boolean): Promise<void> {
    const update: Record<string, unknown> = isOnline
      ? { isOnline, lastSeenAt: new Date() }
      : { isOnline };
    await this.userModel.findByIdAndUpdate(id, { $set: update }).exec();
  }

  async touchLastSeen(id: string): Promise<void> {
    const now = new Date();
    await this.userModel.updateOne({ _id: id }, { $set: { lastSeenAt: now } }).catch(() => {});
    await this.userModel.db
      ?.collection?.('riders')
      ?.updateOne({ userId: id }, { $set: { lastSeenAt: now } })
      ?.catch(() => {});
  }

  async findOnlineRiders(): Promise<UserDocument[]> {
    return this.userModel
      .find({ role: Role.RIDER, isOnline: true, isSuspended: false, isActive: { $ne: false } })
      .select('_id fcmToken deviceTokens name phone lastSeenAt vehicleInfo')
      .lean() as unknown as UserDocument[];
  }

  async updateAuthFields(userId: string, set: Record<string, unknown>, unset?: Record<string, 1>): Promise<void> {
    const update: Record<string, unknown> = {};
    if (Object.keys(set).length > 0) update.$set = set;
    if (unset && Object.keys(unset).length > 0) update.$unset = unset;
    await this.userModel.updateOne({ _id: userId }, update).exec();
  }

  // ── Phone Blocklist ───────────────────────────────────
  async isPhoneBlocked(phone: string): Promise<BlockedPhone | null> {
    return isPhoneBlockedHelper(this.blockedPhoneModel, phone);
  }

  async listBlockedPhones() {
    if (!this.blockedPhoneModel) return [];
    return this.blockedPhoneModel.find({}).sort({ createdAt: -1 }).lean();
  }

  async blockPhone(phone: string, reason: string | undefined, actorId: string) {
    return blockPhoneHelper(
      this.blockedPhoneModel,
      this.userModel,
      (id, r, a) => this.suspendUser(id, r, a),
      this.audit,
      phone,
      reason,
      actorId,
    );
  }

  async unblockPhone(phone: string, actorId = 'system') {
    return unblockPhoneHelper(this.blockedPhoneModel, this.audit, phone, actorId);
  }

  async listAllPaginated(
    role?: string,
    page = 1,
    limit = 50,
    search?: string,
  ): Promise<{ items: Record<string, any>[]; total: number; page: number; limit: number }> {
    const filter: Record<string, unknown> = {};
    if (role === 'team') {
      filter['role'] = { $in: [Role.STAFF, Role.ADMIN] };
    } else if (role) {
      filter['role'] = role;
    }

    const q = search?.trim();
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const phoneCandidates = phoneLookupCandidates(q);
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

    let items: Record<string, any>[] = users as Record<string, any>[];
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
          lastSeenAt: ledger?.lastSeenAt ?? u.lastSeenAt ?? null,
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

  async listAll(role?: string, page = 1, limit = 50): Promise<Record<string, any>[]> {
    const res = await this.listAllPaginated(role, page, limit);
    return res.items;
  }
}
