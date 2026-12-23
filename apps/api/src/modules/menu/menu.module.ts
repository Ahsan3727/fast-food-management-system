import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Category, CategorySchema, MenuItem, MenuItemSchema } from './menu.schema';
import { MenuService } from './menu.service';
import { MenuInventoryService } from './menu-inventory.service';
import { MenuController } from './menu.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Category.name, schema: CategorySchema },
      { name: MenuItem.name, schema: MenuItemSchema },
    ]),
  ],
  providers: [MenuService, MenuInventoryService],
  controllers: [MenuController],
  exports: [MenuService, MenuInventoryService],
})
export class MenuModule {}
