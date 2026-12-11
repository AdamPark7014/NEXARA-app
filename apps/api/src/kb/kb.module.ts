import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { KbService } from './kb.service.js';
import { KbPublicController } from './kb.controller.js';

@Module({
  imports: [PrismaModule, AuthModule],
  providers: [KbService],
  controllers: [KbPublicController],
  exports: [KbService],
})
export class KbModule {}
