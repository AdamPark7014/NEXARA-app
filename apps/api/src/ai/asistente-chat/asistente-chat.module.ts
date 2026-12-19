import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { UsersModule } from '../../users/users.module.js';
import { ChatModule } from '../../chat/chat.module.js';
import { AiModule } from '../ai.module.js';
import { AsistenteActividadesService } from '../asistente/asistente-actividades.service.js';
import { AsistenteChatController } from './asistente-chat.controller.js';
import { AsistenteChatService } from './asistente-chat.service.js';
import { AsistenteMemoriaService } from './asistente-memoria.service.js';
import { AsistenteConocimientoService } from './asistente-conocimiento.service.js';
import { ParametrosModule } from '../../parametros/parametros.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { SoporteService } from './soporte/soporte.service.js';
import { DocumentosModule } from '../../documentos/documentos.module.js';
import { NexiAccionesService } from './acciones/nexi-acciones.service.js';

/**
 * Módulo propio del asistente del chat: no toca `AiModule` (su `ClaudeService` exportado se comparte,
 * con el mismo tope diario) y provee aquí el asistente de actividades que reusa para «asígnale a…».
 */
@Module({
  imports: [PrismaModule, UsersModule, ChatModule, AiModule, ParametrosModule, NotificationsModule, DocumentosModule],
  controllers: [AsistenteChatController],
  providers: [AsistenteChatService, AsistenteActividadesService, AsistenteMemoriaService, AsistenteConocimientoService, SoporteService, NexiAccionesService],
  // El asistente público (página de clientes) lee de aquí lo que dirección escribió para los clientes.
  exports: [AsistenteConocimientoService],
})
export class AsistenteChatModule {}
