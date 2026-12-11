import { Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { KbService } from './kb.service.js';

/**
 * Base de conocimiento pública (portales de clientes y sucursales, apps). La administración
 * (`/kb`, pantalla /erp/kb) se quitó el 11-12-2026 con los módulos ocultos de la plataforma
 * anterior; su código vive en C:\dev\datos\proyectos-claude\nexara\modulos-archivados.
 */
@Controller('kb-public')
export class KbPublicController {
  constructor(private readonly service: KbService) {}

  @Get('articles')
  list(@Query('q') q?: string) {
    return this.service.listPublic(q);
  }

  @Get('articles/:slug')
  one(@Param('slug') slug: string) {
    return this.service.getArticle(slug, null, true);
  }

  @Get('categories')
  categories() {
    return this.service.listCategories('PUBLIC', null, true);
  }

  @Post('articles/:id/helpful')
  helpful(@Param('id', ParseIntPipe) id: number) {
    return this.service.markHelpful(id);
  }
}
