import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EmployeePaymentsController } from './employee-payments.controller.js';
import { EmployeePaymentsService } from './employee-payments.service.js';
import { ControlNominaController } from './control-nomina.controller.js';
import { ControlNominaService } from './control-nomina.service.js';
import { NominaPagoService } from './nomina-pago.service.js';
import { AccountingModule } from '../accounting/accounting.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { MeModule } from '../me/me.module.js';
import { ExcelModule } from '../common/excel.module.js';
import { ModulePolicyModule } from '../common/tenant/module-policy.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RecibosNominaService } from './recibos/recibos-nomina.service.js';
import { ReciboBrevoClient } from './recibos/recibo-correo.js';
import { MisRecibosNominaController } from './recibos/mis-recibos-nomina.controller.js';

import { PagosPeriodoController } from './periodos/pagos-periodo.controller.js';
import { PagosPeriodoService } from './periodos/pagos-periodo.service.js';

@Module({
  imports: [PrismaModule, AccountingModule, AuditModule, AuthModule, MeModule, ExcelModule, ModulePolicyModule, NotificationsModule],
  // El control semanal va primero: sus rutas (`control-semanal/...`, `periodos/...`) no deben caer en las
  // genéricas de pagos (`:id`, `:id/pagado`).
  controllers: [ControlNominaController, PagosPeriodoController, EmployeePaymentsController, MisRecibosNominaController],
  providers: [EmployeePaymentsService, ControlNominaService, NominaPagoService, RecibosNominaService, ReciboBrevoClient, PagosPeriodoService],
  exports: [RecibosNominaService],
})
export class EmployeePaymentsModule {}
