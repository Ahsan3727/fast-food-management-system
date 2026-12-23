import {
  Module,
  Controller,
  Post,
  UseGuards,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@fastfood/shared-types';
import { v2 as cloudinary } from 'cloudinary';
import { detectImageMimeFromMagicBytes } from './image-magic-bytes';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

interface MulterFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('uploads')
class UploadsController {
  private readonly configured: boolean;

  constructor(private config: ConfigService) {
    const cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = config.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = config.get<string>('CLOUDINARY_API_SECRET');
    this.configured = Boolean(cloudName && apiKey && apiSecret);

    if (this.configured) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
      });
    }
  }

  @Post('image')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
          cb(new BadRequestException('Only JPEG, PNG, WebP, or AVIF images are allowed'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadImage(@UploadedFile() file: MulterFile) {
    if (!this.configured) {
      throw new ServiceUnavailableException(
        'Image upload is not configured (set CLOUDINARY_* env vars or paste an image URL)',
      );
    }
    if (!file) throw new BadRequestException('No file provided');

    const sniffedMime = detectImageMimeFromMagicBytes(file.buffer);
    if (!sniffedMime || !ALLOWED_IMAGE_MIME_TYPES.has(sniffedMime)) {
      throw new BadRequestException('File contents do not match a valid JPEG, PNG, WebP, or AVIF image');
    }

    const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'fastfood', resource_type: 'image', quality: 'auto', fetch_format: 'auto' },
        (err, res) => {
          if (err) reject(err);
          else resolve(res as { secure_url: string });
        },
      );
      stream.end(file.buffer);
    });

    return { url: result.secure_url };
  }
}

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
