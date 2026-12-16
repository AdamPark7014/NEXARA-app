import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { OperativoModule } from '../operativo/operativo.module.js';
import { CrmController } from './crm.controller.js';
import { CrmService } from './crm.service.js';
import { VendedorGuard } from './vendedor.guard.js';

/** Ventas: prospectos y embudo del vendedor (9.1 y 9.2). */
@Module({
  imports: [PrismaModule, OperativoModule],
  controllers: [CrmController],
  providers: [CrmService, VendedorGuard],
})
export class CrmModule {}
