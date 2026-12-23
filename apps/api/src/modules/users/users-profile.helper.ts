import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { Role } from '@fastfood/shared-types';
import { normalizePakistaniPhone, phoneLookupCandidates } from '@fastfood/utils';
import { UserDocument, SavedAddressEntry, DeviceTokenEntry } from './user.schema';
import { BlockedPhone, BlockedPhoneDocument } from './blocked-phone.schema';
import { UpdateAddressDto, EditAddressDto } from './users.dto';
import { AuditService } from '../audit/audit.module';

function normalizeAddrCoords(a: { lat: number; lng: number; addressLine: string; landmark?: string }) {
  return {
    lat: Number(a.lat).toFixed(5),
    lng: Number(a.lng).toFixed(5),
    line: a.addressLine.trim().toLowerCase(),
    landmark: (a.landmark ?? '').trim().toLowerCase(),
  };
}

export async function persistSavedAddressesHelper(
  userModel: Model<UserDocument>,
  id: string,
  list: SavedAddressEntry[],
): Promise<UserDocument> {
  const primary = list.find((a) => a.isDefault) ?? list[0];
  const update: Record<string, unknown> = {
    $set: {
      savedAddresses: list,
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

  const user = await userModel.findByIdAndUpdate(id, update, { new: true }).exec();
  if (!user) throw new NotFoundException('User not found');
  return user;
}

export async function updateSavedAddressHelper(
  userModel: Model<UserDocument>,
  existing: UserDocument,
  id: string,
  dto: UpdateAddressDto,
): Promise<UserDocument> {
  const list: SavedAddressEntry[] = Array.isArray(existing.savedAddresses)
    ? existing.savedAddresses.map((a) => ({ ...a }))
    : [];

  const incomingSig = normalizeAddrCoords(dto);
  const dupIdx = dto.id?.trim()
    ? list.findIndex((a) => a.id === dto.id!.trim())
    : list.findIndex((a) => {
        const s = normalizeAddrCoords(a);
        return (
          s.lat === incomingSig.lat &&
          s.lng === incomingSig.lng &&
          s.line === incomingSig.line &&
          s.landmark === incomingSig.landmark
        );
      });

  const entryId = (dupIdx >= 0 ? list[dupIdx].id : undefined) || dto.id?.trim() || uuidv4();
  const label = dto.label?.trim() || (dupIdx >= 0 ? list[dupIdx].label : 'Home');
  const nextEntry: SavedAddressEntry = {
    id: entryId,
    label,
    lat: dto.lat,
    lng: dto.lng,
    addressLine: dto.addressLine.trim(),
    landmark: dto.landmark?.trim() || undefined,
    isDefault: dto.isDefault ?? true,
  };

  if (nextEntry.isDefault) {
    list.forEach((a) => {
      a.isDefault = false;
    });
  }
  if (dupIdx >= 0) {
    list[dupIdx] = nextEntry;
  } else {
    list.unshift(nextEntry);
  }
  const capped = list.slice(0, 10);
  return persistSavedAddressesHelper(userModel, id, capped);
}

export async function editSavedAddressHelper(
  userModel: Model<UserDocument>,
  existing: UserDocument,
  id: string,
  addressId: string,
  dto: EditAddressDto,
): Promise<UserDocument> {
  const list: SavedAddressEntry[] = Array.isArray(existing.savedAddresses)
    ? existing.savedAddresses.map((a) => ({ ...a }))
    : [];
  const idx = list.findIndex((a) => a.id === addressId);
  if (idx < 0) throw new NotFoundException('Saved address not found');

  const prev = list[idx];
  const nextEntry: SavedAddressEntry = {
    id: prev.id,
    label: dto.label !== undefined ? dto.label.trim() || 'Home' : prev.label,
    addressLine: dto.addressLine !== undefined ? dto.addressLine.trim() : prev.addressLine,
    landmark: dto.landmark !== undefined ? dto.landmark.trim() || undefined : prev.landmark,
    lat: dto.lat !== undefined ? dto.lat : prev.lat,
    lng: dto.lng !== undefined ? dto.lng : prev.lng,
    isDefault: dto.isDefault !== undefined ? dto.isDefault : prev.isDefault,
  };

  if (nextEntry.isDefault) {
    list.forEach((a) => {
      a.isDefault = false;
    });
  }
  list[idx] = nextEntry;
  return persistSavedAddressesHelper(userModel, id, list);
}

export async function deleteSavedAddressHelper(
  userModel: Model<UserDocument>,
  existing: UserDocument,
  id: string,
  addressId: string,
): Promise<UserDocument> {
  const filtered = (existing.savedAddresses ?? []).filter((a) => a.id !== addressId);
  if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
    filtered[0].isDefault = true;
  }
  return persistSavedAddressesHelper(userModel, id, filtered);
}

export async function saveFcmTokenHelper(
  userModel: Model<UserDocument>,
  userId: string,
  fcmToken: string,
  sessionId = 'default',
  platform = 'android',
): Promise<void> {
  const cleanToken = fcmToken.trim();
  if (!cleanToken) return;
  const now = new Date();

  await userModel
    .updateMany(
      { _id: { $ne: userId }, $or: [{ fcmToken: cleanToken }, { 'deviceTokens.token': cleanToken }] },
      {
        $unset: { fcmToken: 1 },
        $pull: { deviceTokens: { token: cleanToken } },
      },
    )
    .exec();

  const user = await userModel.findById(userId).exec();
  if (!user) return;
  const existing: DeviceTokenEntry[] = Array.isArray((user as any).deviceTokens)
    ? [...(user as any).deviceTokens]
    : [];
  const filtered = existing.filter((d) => d.sessionId !== sessionId && d.token !== cleanToken);
  filtered.unshift({ token: cleanToken, sessionId, platform, createdAt: now, lastSeenAt: now });
  const capped = filtered.slice(0, 10);

  await userModel
    .findByIdAndUpdate(userId, { $set: { fcmToken: cleanToken, deviceTokens: capped } })
    .exec();
}

export async function clearFcmTokenHelper(
  userModel: Model<UserDocument>,
  userId: string,
  sessionId?: string,
): Promise<void> {
  if (sessionId) {
    await userModel
      .findByIdAndUpdate(userId, { $pull: { deviceTokens: { sessionId } } })
      .exec();
    const user = await userModel.findById(userId).lean();
    const latest = (user as any)?.deviceTokens?.[0]?.token;
    await userModel
      .findByIdAndUpdate(
        userId,
        latest ? { $set: { fcmToken: latest } } : { $unset: { fcmToken: 1 } },
      )
      .exec();
    return;
  }
  await userModel
    .findByIdAndUpdate(userId, { $unset: { fcmToken: 1 }, $set: { deviceTokens: [] } })
    .exec();
}

export async function isPhoneBlockedHelper(
  blockedPhoneModel: Model<BlockedPhoneDocument> | undefined,
  phone: string,
): Promise<BlockedPhone | null> {
  if (!blockedPhoneModel) return null;
  const candidates = phoneLookupCandidates(phone);
  if (candidates.length === 0) return null;
  return blockedPhoneModel.findOne({ phone: { $in: candidates } }).lean();
}

export async function blockPhoneHelper(
  blockedPhoneModel: Model<BlockedPhoneDocument> | undefined,
  userModel: Model<UserDocument>,
  suspendUserFn: (id: string, reason: string, actorId: string) => Promise<void>,
  audit: AuditService | undefined,
  phone: string,
  reason: string | undefined,
  actorId: string,
) {
  if (!blockedPhoneModel) return null;
  const normalized = normalizePakistaniPhone(phone);
  if (!normalized || normalized.length < 7) {
    throw new BadRequestException('A valid phone number is required');
  }
  const record = await blockedPhoneModel.findOneAndUpdate(
    { phone: normalized },
    { $set: { phone: normalized, reason: reason?.trim() || 'Blocked by admin', blockedBy: actorId } },
    { upsert: true, new: true },
  );
  const candidates = phoneLookupCandidates(normalized);
  const matchingUser = await userModel.findOne({ phone: { $in: candidates }, role: Role.CUSTOMER }).lean();
  if (matchingUser) {
    await suspendUserFn(matchingUser._id.toString(), reason ?? 'Phone blocked', actorId);
  }
  await audit
    ?.record({
      actorId,
      action: 'phone:block',
      targetId: normalized,
      reason: reason?.trim(),
    })
    .catch(() => {});
  return record;
}

export async function unblockPhoneHelper(
  blockedPhoneModel: Model<BlockedPhoneDocument> | undefined,
  audit: AuditService | undefined,
  phone: string,
  actorId = 'system',
) {
  if (!blockedPhoneModel) return { removed: false };
  const candidates = phoneLookupCandidates(phone);
  await blockedPhoneModel.deleteMany({ phone: { $in: candidates } });
  await audit
    ?.record({
      actorId,
      action: 'phone:unblock',
      targetId: phone,
    })
    .catch(() => {});
  return { removed: true };
}
