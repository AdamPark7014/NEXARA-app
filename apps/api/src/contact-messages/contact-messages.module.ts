import { Module } from '@nestjs/common';
import { ContactMessagesController } from './contact-messages.controller';
import { ContactMessagesService } from './contact-messages.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { NewsletterModule } from '../newsletter/newsletter.module';

@Module({
  imports: [PrismaModule, RealtimeModule, NewsletterModule],
  controllers: [ContactMessagesController],
  providers: [ContactMessagesService],
  // El asistente de la página pública deja aquí sus prospectos (mismo aviso a ventas que el formulario).
  exports: [ContactMessagesService],
})
export class ContactMessagesModule {}
