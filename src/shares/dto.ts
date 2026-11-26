import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { Channel, CHANNELS } from '../domain/types';

export class CreateShareDto {
  @ApiProperty({ example: 'doc_contrato_acme' })
  @IsString() @Length(1, 100)
  documentId: string;

  @ApiProperty({ enum: CHANNELS, example: 'EMAIL' })
  @IsIn(CHANNELS)
  channel: Channel;

  @ApiProperty({ example: 'legal@cliente-ficticio.test', description: 'Email (EMAIL), teléfono E.164 (WHATSAPP) o referencia (LINK)' })
  @IsString() @Length(3, 200)
  recipient: string;

  @ApiPropertyOptional({ example: 'Paula Fuentes' })
  @IsOptional() @IsString() @Length(1, 120)
  recipientName?: string;

  @ApiProperty({ example: 'Revisión del contrato antes de la firma', description: 'Motivo de negocio (queda en la auditoría)' })
  @IsString() @Length(5, 300)
  purpose: string;

  @ApiPropertyOptional({ example: 24, description: 'Horas de vigencia. Se recorta al máximo permitido por clasificación.' })
  @IsOptional() @IsInt() @Min(1) @Max(24 * 30)
  expiresInHours?: number;

  @ApiPropertyOptional({ example: 3, description: 'Cantidad máxima de aperturas del link' })
  @IsOptional() @IsInt() @Min(1) @Max(50)
  maxAccess?: number;
}

export class RevokeShareDto {
  @ApiProperty({ example: 'Se envió al destinatario equivocado' })
  @IsString() @Length(3, 300)
  reason: string;
}

export class AskAuditDto {
  @ApiProperty({ example: '¿Quién compartió el contrato ACME esta semana y por qué medio?' })
  @IsString() @Length(3, 500)
  question: string;
}
