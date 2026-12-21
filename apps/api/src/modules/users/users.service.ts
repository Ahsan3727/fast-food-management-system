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
import { v4 as uuidv4 } from 'uuid';
import { Role } from '@fastfood/shared-types';
import { normalizePakistaniPhone, phoneLookupCandidates } from '@fastfood/utils';
import { User, UserDocument, SavedAddressEntry } from './user.schema';
import { BlockedPhone, BlockedPhoneDocument } from './blocked-phone.schema';
import { UpdateProfileDto, UpdateAddressDto, CreateStaffDto } from './users.dto';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @Optional() @InjectModel(BlockedPhone.name) private blockedPhoneModel?: Model<BlockedPhoneDocument>,
    @Optional() private readonly gateway?: RealtimeGateway,
  ) {}

  async findById(id: string): Promise<UserDocument> {
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async findManyByIds(ids: string[]): Promise<Array<{ _id: string; name: string; phone?: string }>> {
    const unique = [...new Set(ids.filter((id) => Types.ObjectId.isValid(id)))];
    if (unique.length === 0) return [];
    const rows = await this.userModel
      .find({ _id: { $in: unique } })
      .select('_id name phone')
      .lean();
    return rows.map((r) => ({ _id: r._id.toString(), name: r.name, phone: r.phone }));
  }

  async findByPhone(phone: string): Promise<UserDocument | null> {
    const candidates = phoneLookupCandidates(phone);
    if (candidates.length === 0) return null;
    if (candidates.length === 1) {
      return this.userModel.findOne({ phone: candidates[0] }).select('+password').exec();
    }
    return this.userModel.findOne({ phone: { $in: candidates } }).select('+password').exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.trim().toLowerCase() }).select('+password').exec();
  }

  async create(data: Partial<User>): Promise<UserDocument> {
    const user = new this.userModel(data);
    return user.save();
  }

  async createStaff(dto: CreateStaffDto): Promise<Record<string, any>> {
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
    }).save();

    if (dto.role === Role.RIDER) {
      const salary = typeof dto.fixedSalaryPaisa === 'number' ? dto.fixedSalaryPaisa : 0;
      // Keep fixedSalaryPaisa strictly in $set so Mongo never raises ConflictingUpdateOperators (code 40).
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
    const list: SavedAddressEntry[] = Array.isArray(existing.savedAddresses)
      ? existing.savedAddresses.map((a) => ({ ...a }))
      : [];

    const entryId = dto.id?.trim() || uuidv4();
    const label = dto.label?.trim() || 'Home';
    const nextEntry: SavedAddressEntry = {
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
    } else {
      list.unshift(nextEntry);
    }
    const capped = list.slice(0, 10);
    const primary = capped.find((a) => a.isDefault) ?? capped[0];

    const user = await this.userModel
      .findByIdAndUpdate(
        id,
        {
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
        },
        { new: true },
      )
      .exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async deleteAddress(id: string, addressId: string): Promise<UserDocument> {
    const existing = await this.findById(id);
    const filtered = (existing.savedAddresses ?? []).filter((a) => a.id !== addressId);
    if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
      filtered[0].isDefault = true;
    }
    const primary = filtered.find((a) => a.isDefault) ?? filtered[0];

    const update: Record<string, unknown> = {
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
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async saveFcmToken(userId: string, fcmToken: string): Promise<void> {
    const cleanToken = fcmToken.trim();
    if (!cleanToken) return;
    // Prevent token leakage when multiple users sign in on the same device
    await this.userModel
      .updateMany({ _id: { $ne: userId }, fcmToken: cleanToken }, { $unset: { fcmToken: 1 } })
      .exec();
    await this.userModel.findByIdAndUpdate(userId, { $set: { fcmToken: cleanToken } }).exec();
  }

  async clearFcmToken(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { $unset: { fcmToken: 1 } }).exec();
  }

  async adjustLoyaltyPoints(userId: string, deltaPoints: number): Promise<number> {
    if (!Number.isInteger(deltaPoints) || deltaPoints === 0) {
      const u = await this.findById(userId);
      return u.loyaltyPointsBalance ?? 0;
    }
    if (deltaPoints < 0) {
      const need = Math.abs(deltaPoints);
      const updated = await this.userModel
        .findOneAndUpdate(
          { _id: userId, loyaltyPointsBalance: { $gte: need } },
          { $inc: { loyaltyPointsBalance: deltaPoints } },
          { new: true },
        )
        .exec();
      if (!updated) {
        throw new BadRequestException('Insufficient loyalty points balance');
      }
      return updated.loyaltyPointsBalance ?? 0;
    }
    const updated = await this.userModel
      .findByIdAndUpdate(userId, { $inc: { loyaltyPointsBalance: deltaPoints } }, { new: true })
      .exec();
    return updated?.loyaltyPointsBalance ?? 0;
  }

  async suspendUser(id: string, reason?: string): Promise<void> {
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

  async activateUser(id: string): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(id, { $set: { isSuspended: false }, $unset: { suspensionReason: 1 } })
      .exec();
  }

  async setOnlineStatus(id: string, isOnline: boolean): Promise<void> {
    await this.userModel.findByIdAndUpdate(id, { $set: { isOnline } }).exec();
  }

  // Find all riders who are currently online (for delivery dispatch)
  async findOnlineRiders(): Promise<UserDocument[]> {
    return this.userModel
      .find({ role: 'rider', isOnline: true, isSuspended: false, isActive: { $ne: false } })
      .select('_id fcmToken name phone')
      .lean() as unknown as UserDocument[];
  }

  // ── Phone Blocklist ───────────────────────────────────
  async isPhoneBlocked(phone: string): Promise<BlockedPhone | null> {
    if (!this.blockedPhoneModel) return null;
    const candidates = phoneLookupCandidates(phone);
    if (candidates.length === 0) return null;
    return this.blockedPhoneModel.findOne({ phone: { $in: candidates } }).lean();
  }

  async listBlockedPhones() {
    if (!this.blockedPhoneModel) return [];
    return this.blockedPhoneModel.find({}).sort({ createdAt: -1 }).lean();
  }

  async blockPhone(phone: string, reason: string | undefined, actorId: string) {
    if (!this.blockedPhoneModel) return null;
    const normalized = normalizePakistaniPhone(phone);
    if (!normalized || normalized.length < 7) {
      throw new BadRequestException('A valid phone number is required');
    }
    const record = await this.blockedPhoneModel.findOneAndUpdate(
      { phone: normalized },
      { $set: { phone: normalized, reason: reason?.trim() || 'Blocked by admin', blockedBy: actorId } },
      { upsert: true, new: true },
    );
    // Also suspend any customer user holding that phone
    const candidates = phoneLookupCandidates(normalized);
    const matchingUser = await this.userModel.findOne({ phone: { $in: candidates }, role: Role.CUSTOMER }).lean();
    if (matchingUser) {
      await this.suspendUser(matchingUser._id.toString(), reason ?? 'Phone blocked');
    }
    return record;
  }

  async unblockPhone(phone: string) {
    if (!this.blockedPhoneModel) return { removed: false };
    const candidates = phoneLookupCandidates(phone);
    await this.blockedPhoneModel.deleteMany({ phone: { $in: candidates } });
    return { removed: true };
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
