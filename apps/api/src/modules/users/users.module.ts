import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './user.schema';
import { BlockedPhone, BlockedPhoneSchema } from './blocked-phone.schema';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { LoyaltyReferralsService } from './loyalty-referrals.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: BlockedPhone.name, schema: BlockedPhoneSchema },
    ]),
  ],
  providers: [UsersService, LoyaltyReferralsService],
  controllers: [UsersController],
  exports: [UsersService, LoyaltyReferralsService],
})
export class UsersModule {}
