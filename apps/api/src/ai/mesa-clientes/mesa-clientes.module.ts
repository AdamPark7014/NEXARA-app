import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { ChatModule } from '../../chat/chat.module.js';
import { MesaClientesController } from './mesa-clientes.controller.js';
import { MesaClientesService } from './mesa-clientes.service.js';

/** Mesa de clientes: los prospectos del sitio como hilos privados dentro del Chat. No agrega tablas: usa las audiencias. */
@Module({
  imports: [PrismaModule, ChatModule],
  controllers: [MesaClientesController],
  providers: [MesaClientesService],
  // El asistente del sitio abre aquí el hilo de quien deja sus datos.
  exports: [MesaClientesService],
})
export class MesaClientesModule {}
