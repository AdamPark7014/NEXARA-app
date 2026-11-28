import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaHealthIndicator } from './prisma.health';
import { InfraHealthIndicator } from './infra.health';
import { PulsoModule } from '../pulso/pulso.module';
import { EstadoController } from './estado.controller';
import { LlaveSaludGuard } from './llave-salud.guard';
import { SaludIntegracionesService } from './salud-integraciones.service';

@Module({
  imports: [TerminusModule, PrismaModule, PulsoModule],
  // `JobQueueService` viene de `JobsModule`, que es global. La IA se pide perezosa (ver el servicio).
  controllers: [HealthController, EstadoController],
  providers: [PrismaHealthIndicator, InfraHealthIndicator, SaludIntegracionesService, LlaveSaludGuard],
})
export class HealthModule {}
