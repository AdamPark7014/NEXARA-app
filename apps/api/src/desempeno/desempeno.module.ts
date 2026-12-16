import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { DesempenoController } from './desempeno.controller.js';
import { DesempenoService } from './desempeno.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [DesempenoController],
  providers: [DesempenoService],
})
export class DesempenoModule {}
