import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod, Role } from '@fastfood/shared-types';
import { Public } from '../auth/decorators/public.decorator';
import { AllowLimited } from '../auth/decorators/allow-limited.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import { PaymentsService } from './payments.service';

class CreateIntentDto {
  @IsString()
  orderId!: string;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;
}

class RefundPaymentDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaisa?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

class ReconciliationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('methods')
  @Public()
  getEnabledMethods() {
    return this.paymentsService.getEnabledMethods();
  }

  @Post('intent')
  @AllowLimited({ ownOrderOnly: true })
  createIntent(
    @Body() body: CreateIntentDto,
    @Request() req: { user: AuthenticatedUser },
  ) {
    return this.paymentsService.createIntentForOrder(
      body.orderId,
      body.method,
      req.user,
    );
  }

  @Post('webhook/:provider')
  @Public()
  handleWebhook(
    @Param('provider') provider: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-payment-signature') signature = '',
    @Request() req: { rawBody?: Buffer | string },
  ) {
    const cleanProvider = String(provider).toLowerCase() as PaymentMethod;
    if (!Object.values(PaymentMethod).includes(cleanProvider)) {
      throw new BadRequestException('Unknown payment provider');
    }
    const rawBody =
      typeof req?.rawBody === 'string'
        ? req.rawBody
        : Buffer.isBuffer(req?.rawBody)
          ? req.rawBody.toString('utf8')
          : JSON.stringify(body ?? {});
    return this.paymentsService.processWebhook(cleanProvider, body, signature, rawBody);
  }

  @Post(':orderId/refund')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  refundOrderPayment(
    @Param('orderId') orderId: string,
    @Body() body: RefundPaymentDto,
    @Request() req: { user: AuthenticatedUser },
  ) {
    return this.paymentsService.refundOrderPayment(
      orderId,
      req.user.userId,
      body.amountPaisa,
      body.reason,
    );
  }

  @Get('reconciliation')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getReconciliation(@Query() query: ReconciliationQueryDto) {
    return this.paymentsService.getDailyReconciliation(query.days ?? 1);
  }
}
