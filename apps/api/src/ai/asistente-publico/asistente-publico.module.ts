import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { ParametrosModule } from '../../parametros/parametros.module.js';
import { ContactMessagesModule } from '../../contact-messages/contact-messages.module.js';
import { AiModule } from '../ai.module.js';
import { AsistenteChatModule } from '../asistente-chat/asistente-chat.module.js';
import { MesaClientesModule } from '../mesa-clientes/mesa-clientes.module.js';
import { AsistentePublicoController, AsistentePublicoDireccionController } from './asistente-publico.controller.js';
import { AsistentePublicoService } from './asistente-publico.service.js';

/** Asistente de la página pública (clientes). Comparte el `ClaudeService` y sus topes con el resto de la IA. */
@Module({
  imports: [PrismaModule, ParametrosModule, ContactMessagesModule, AiModule, AsistenteChatModule, MesaClientesModule],
  controllers: [AsistentePublicoController, AsistentePublicoDireccionController],
  providers: [AsistentePublicoService],
})
export class AsistentePublicoModule {}
