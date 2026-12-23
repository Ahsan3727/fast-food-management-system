import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class SetRiderStatusDto {
  @IsBoolean()
  isOnline!: boolean;
}

export class SettleRiderDto {
  @IsInt()
  @Min(1)
  amountPaisa!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class SetFixedSalaryDto {
  @IsInt()
  @Min(0)
  fixedSalaryPaisa!: number;
}

export class SettlementQrDto {
  @IsString()
  @MaxLength(512)
  token!: string;
}
