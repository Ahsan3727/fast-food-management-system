import { ForbiddenException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac } from 'crypto';
import { Role } from '@fastfood/shared-types';
import { maskPhone } from '@fastfood/utils';
import { UsersService } from '../users/users.service';

export function getOtpPepper(config?: ConfigService): string {
  return (
    config?.get<string>('OTP_PEPPER_SECRET') ||
    config?.get<string>('JWT_SECRET') ||
    'dev-otp-pepper'
  );
}

export function hashOtpValue(config: ConfigService | undefined, phone: string, code: string): string {
  return createHmac('sha256', getOtpPepper(config))
    .update(`${phone}:${code}`)
    .digest('hex');
}

export function hashRefreshTokenValue(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function sendOtpDispatchMessage(
  config: ConfigService,
  logger: Logger,
  phone: string,
  code: string,
  customMessage?: string,
): Promise<void> {
  const twilioSid = config.get<string>('TWILIO_ACCOUNT_SID');
  const twilioToken = config.get<string>('TWILIO_AUTH_TOKEN');
  const twilioWaFrom = config.get<string>('TWILIO_WHATSAPP_FROM');
  const twilioSmsFrom = config.get<string>('TWILIO_FROM_NUMBER');
  const webhookUrl = config.get<string>('SMS_WEBHOOK_URL');
  const isProd = config.get<string>('NODE_ENV') === 'production';

  const message = customMessage ?? `Your FastFood verification code is ${code}. It expires in 5 minutes.`;

  if (twilioSid && twilioToken && (twilioWaFrom || twilioSmsFrom)) {
    const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const useWhatsApp = Boolean(twilioWaFrom);
    const from = useWhatsApp
      ? twilioWaFrom!.startsWith('whatsapp:') ? twilioWaFrom! : `whatsapp:${twilioWaFrom!}`
      : twilioSmsFrom!;
    const to = useWhatsApp ? `whatsapp:${phone}` : phone;
    const body = new URLSearchParams({ To: to, From: from, Body: message });

    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      logger.error(`Twilio OTP failed (${res.status}): ${text}`);
      throw new ServiceUnavailableException('Unable to send verification code. Please try again later.');
    }
    return;
  }

  if (webhookUrl) {
    const secret = config.get<string>('SMS_WEBHOOK_SECRET');
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify({ phone, code, message }),
    });
    if (!res.ok) {
      logger.error(`SMS webhook failed (${res.status})`);
      throw new ServiceUnavailableException('Unable to send verification code. Please try again later.');
    }
    return;
  }

  if (!isProd) {
    logger.warn(`[AUTH OTP] Dev verification code generated for ${maskPhone(phone)}`);
    return;
  }

  logger.error('No SMS/WhatsApp provider configured');
  throw new ServiceUnavailableException('OTP verification service is currently unavailable.');
}

export async function findOrCreateCustomerHelper(
  usersService: UsersService,
  cleanPhone: string,
  name?: string,
  allowRename = false,
) {
  let user = await usersService.findByPhone(cleanPhone);
  if (user) {
    if (user.role !== Role.CUSTOMER || user.isSuspended || user.isActive === false) {
      throw new ForbiddenException('This phone number cannot be used for customer checkout');
    }
    const cleanName = name?.trim();
    if (
      allowRename &&
      cleanName &&
      cleanName.length >= 2 &&
      cleanName !== user.name &&
      typeof usersService.updateProfile === 'function'
    ) {
      const updated = await usersService.updateProfile(user._id.toString(), { name: cleanName });
      if (updated) user = updated;
    }
    return user;
  }

  try {
    return await usersService.create({
      name: name?.trim() || 'Customer',
      phone: cleanPhone,
      role: Role.CUSTOMER,
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const raced = await usersService.findByPhone(cleanPhone);
      if (raced) {
        if (raced.role !== Role.CUSTOMER || raced.isSuspended || raced.isActive === false) {
          throw new ForbiddenException('This phone number cannot be used for customer checkout');
        }
        return raced;
      }
    }
    throw err;
  }
}
