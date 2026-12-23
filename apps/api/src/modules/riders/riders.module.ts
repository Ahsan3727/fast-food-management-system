import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Rider, RiderSchema } from './rider.schema';
import { SettlementQrNonce, SettlementQrNonceSchema } from './settlement-qr-nonce.schema';
import { RidersService } from './riders.service';
import { RidersController } from './riders.controller';
import { UsersModule } from '../users/users.module';

export { Rider, RiderSchema } from './rider.schema';
export { RidersService } from './riders.service';
export { RidersController } from './riders.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Rider.name, schema: RiderSchema },
      { name: SettlementQrNonce.name, schema: SettlementQrNonceSchema },
    ]),
    UsersModule,
  ],
  providers: [RidersService],
  controllers: [RidersController],
  exports: [RidersService],
})
export class RidersModule { }
