import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Matches, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class RegisterFcmTokenDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsOptional()
  @IsString()
  @IsIn(['android', 'ios'])
  platform?: string;
}

/** Token VoIP del iPhone (PushKit), en hexadecimal. */
export class RegisterVoipTokenDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[0-9a-fA-F]{32,200}$/)
  token!: string;

  @IsOptional()
  @IsBoolean()
  sandbox?: boolean;
}

class WebPushKeysDto {
  @IsString()
  p256dh!: string;

  @IsString()
  auth!: string;
}

class WebPushSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  endpoint!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => WebPushKeysDto)
  keys!: WebPushKeysDto;

  /** Lo envía el navegador en PushSubscription.toJSON() */
  @IsOptional()
  @IsNumber()
  expirationTime?: number | null;
}

export class RegisterWebPushDto {
  @IsObject()
  @ValidateNested()
  @Type(() => WebPushSubscriptionDto)
  subscription!: WebPushSubscriptionDto;
}
