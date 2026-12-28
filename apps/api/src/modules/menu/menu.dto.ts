import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  IsArray,
  IsMongoId,
  Min,
  Max,
  MinLength,
  MaxLength,
  ArrayMinSize,
  ValidateNested,
  ValidateIf,
  IsUrl,
} from 'class-validator';
import { Type } from 'class-transformer';

export class MenuOptionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label!: string;

  @IsInt()
  @Min(0)
  price!: number;
}

export class CreateCategoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  icon?: string;

  @IsOptional()
  @ValidateIf((_o, v) => typeof v === 'string' && v.trim().length > 0)
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  image?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  icon?: string;

  @IsOptional()
  @ValidateIf((_o, v) => typeof v === 'string' && v.trim().length > 0)
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  image?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ReorderCategoriesDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsMongoId({ each: true })
  orderedIds!: string[];
}

export class CreateMenuItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsMongoId()
  categoryId!: string;

  @IsInt()
  @Min(0)
  basePrice!: number; // integer paisa

  @IsOptional()
  @ValidateIf((_o, v) => typeof v === 'string' && v.trim().length > 0)
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  image?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  emoji?: string;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @IsBoolean()
  isDeal?: boolean;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsInt()
  @Min(0)
  originalPrice?: number | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(30)
  dealBadge?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  stockCount?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  prepTimeMinutes?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MenuOptionDto)
  sizes?: MenuOptionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MenuOptionDto)
  addOns?: MenuOptionDto[];
}

export class UpdateMenuItemDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  basePrice?: number;

  @IsOptional()
  @ValidateIf((_o, v) => typeof v === 'string' && v.trim().length > 0)
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  image?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  emoji?: string;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @IsBoolean()
  isDeal?: boolean;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsInt()
  @Min(0)
  originalPrice?: number | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(30)
  dealBadge?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  stockCount?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  prepTimeMinutes?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MenuOptionDto)
  sizes?: MenuOptionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MenuOptionDto)
  addOns?: MenuOptionDto[];
}
