import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { AiModule } from '../ai/ai.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { LlamadasController, LlamadasPortalController, SalaInvitadosController } from './llamadas.controller.js';
import { LlamadasService } from './llamadas.service.js';
import { ResumenClienteService } from './resumen-cliente.service.js';
import { InvitarClienteService } from './invitar-cliente.service.js';
import { ChatModule } from '../chat/chat.module.js';

/** Llamadas y videollamadas (Adam, 16-12-2026). RealtimeModule es global. */
@Module({
  imports: [PrismaModule, DevicesModule, AiModule, ServiciosModule, MeetingsModule, ChatModule],
  controllers: [LlamadasController, LlamadasPortalController, SalaInvitadosController],
  providers: [LlamadasService, ResumenClienteService, InvitarClienteService],
  exports: [LlamadasService],
})
export class LlamadasModule {}
