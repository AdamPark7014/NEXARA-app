import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { FoliosService } from './folios.service.js';

/**
 * Global y OPCIONAL: ningún servicio lo necesita para funcionar. `ActivitiesService` y `MaintenanceContractsService`
 * arman su propio `FoliosService` con el `PrismaService` y el `ReglasNuevasService` (global) que ya reciben, de modo
 * que la pieza actúa con solo agregar la regla al catálogo. Este módulo existe para quien quiera inyectar
 * `FoliosService` directo (otra serie, otro módulo): importarlo en `app.module.ts` es suficiente.
 */
@Global()
@Module({
  imports: [PrismaModule],
  providers: [FoliosService],
  exports: [FoliosService],
})
export class FoliosModule {}
