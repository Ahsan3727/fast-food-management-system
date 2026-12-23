import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Headers,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { createHash } from 'crypto';
import { IsIn, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { MenuService } from './menu.service';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  ReorderCategoriesDto,
  CreateMenuItemDto,
  UpdateMenuItemDto,
} from './menu.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@fastfood/shared-types';
import { Public } from '../auth/decorators/public.decorator';

class ListMenuQueryDto {
  @IsOptional() @IsMongoId() categoryId?: string;
  @IsOptional() @IsIn(['true', 'false']) includeUnavailable?: string;
}

class SearchMenuQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  private respondWithEtag(res: Response, ifNoneMatch: string | undefined, data: unknown) {
    const etag = `W/"${createHash('sha1').update(JSON.stringify(data)).digest('base64url')}"`;
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.setHeader('ETag', etag);
    if (ifNoneMatch && ifNoneMatch === etag) {
      res.status(304);
      return;
    }
    return data;
  }

  // ── Categories ─────────────────────────────
  @Get('categories')
  @Public()
  async getCategories(
    @Query('includeInactive') includeInactive: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.menuService.getCategories(includeInactive === 'true');
    return this.respondWithEtag(res, ifNoneMatch, data);
  }

  @Post('categories')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.menuService.createCategory(dto);
  }

  @Patch('categories/reorder')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  reorderCategories(@Body() dto: ReorderCategoriesDto) {
    return this.menuService.reorderCategories(dto);
  }

  @Patch('categories/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  updateCategory(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.menuService.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  deleteCategory(@Param('id') id: string) {
    return this.menuService.deleteCategory(id);
  }

  // ── Menu Items ─────────────────────────────
  @Get()
  @Public()
  async getMenu(
    @Query() query: ListMenuQueryDto,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const include = query.includeUnavailable === 'true';
    const data = await this.menuService.getMenu(query.categoryId, include);
    return this.respondWithEtag(res, ifNoneMatch, data);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  create(@Body() dto: CreateMenuItemDto) {
    return this.menuService.createMenuItem(dto);
  }

  @Post('items')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  createItem(@Body() dto: CreateMenuItemDto) {
    return this.menuService.createMenuItem(dto);
  }

  @Patch('items/:id/toggle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  toggleAvailability(@Param('id') id: string) {
    return this.menuService.toggleAvailability(id);
  }

  @Get('search')
  @Public()
  search(@Query() query: SearchMenuQueryDto) {
    return this.menuService.searchMenu(query.q ?? '');
  }

  @Get(':id')
  @Public()
  getItem(@Param('id') id: string) {
    return this.menuService.getItemById(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.STAFF)
  updateItem(@Param('id') id: string, @Body() dto: UpdateMenuItemDto) {
    return this.menuService.updateMenuItem(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  deleteItem(@Param('id') id: string) {
    return this.menuService.deleteMenuItem(id);
  }
}
