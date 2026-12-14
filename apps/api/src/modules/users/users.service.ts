import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import argon2 from 'argon2';
import { Role } from '@fastfood/shared-types';
import { User, UserDocument } from './user.schema';
import { UpdateProfileDto, UpdateAddressDto, CreateStaffDto } from './users.dto';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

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
    return this.userModel.findOne({ phone }).select('+password').exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).select('+password').exec();
  }

  async create(data: Partial<User>): Promise<UserDocument> {
    const user = new this.userModel(data);
    return user.save();
  }

  async createStaff(dto: CreateStaffDto): Promise<Record<string, any>> {
    const cleanPhone = dto.phone.trim();
    const cleanEmail = dto.email?.trim().toLowerCase() || undefined;
    const dup = await this.userModel
      .findOne(cleanEmail ? { $or: [{ phone: cleanPhone }, { email: cleanEmail }] } : { phone: cleanPhone })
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
      await this.userModel.db.collection('riders').updateOne(
        { userId: created._id.toString() },
        {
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
    const user = await this.userModel
      .findByIdAndUpdate(id, { $set: { savedAddress: dto } }, { new: true })
      .exec();
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async saveFcmToken(userId: string, fcmToken: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { $set: { fcmToken } }).exec();
  }

  async clearFcmToken(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { $unset: { fcmToken: 1 } }).exec();
  }

  async suspendUser(id: string, reason?: string): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(id, { $set: { isSuspended: true, suspensionReason: reason ?? null } })
      .exec();
    // Revoke all refresh tokens immediately so suspended user cannot mint new JWTs
    await this.userModel.db.collection('refreshtokens').deleteMany({ userId: id });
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
      .find({ role: 'rider', isOnline: true, isSuspended: false })
      .select('_id fcmToken name')
      .lean() as unknown as UserDocument[];
  }

  async listAllPaginated(
    role?: string,
    page = 1,
    limit = 50,
  ): Promise<{ items: Record<string, any>[]; total: number; page: number; limit: number }> {
    const filter: Record<string, unknown> = {};
    if (role) filter['role'] = role;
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
