import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ViaticosModule } from '../viaticos/viaticos.module.js';
import { ToolRequestsModule } from '../tool-requests/tool-requests.module.js';
import { DesempenoModule } from '../desempeno/desempeno.module.js';
import { PerfilUnicoController } from './perfil-unico.controller.js';
import { PerfilUnicoService } from './perfil-unico.service.js';

/** Perfil único (6.6): junta lo de viáticos, herramienta y Desempeño; nadie depende de este módulo. */
@Module({
  imports: [PrismaModule, ViaticosModule, ToolRequestsModule, DesempenoModule],
  controllers: [PerfilUnicoController],
  providers: [PerfilUnicoService],
})
export class PerfilUnicoModule {}
