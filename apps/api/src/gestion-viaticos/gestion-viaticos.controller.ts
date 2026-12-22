import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { readFile, rename, unlink } from 'node:fs/promises';
import { esPdf } from '../costos/vehiculos/foto-ticket.js';
import { AuthGuard } from '@nestjs/passport';
import { FileFieldsInterceptor, FileInterceptor } from '../common/files/interceptores-subida.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { GestionViaticosService } from './gestion-viaticos.service.js';

@Controller('gestion-viaticos')
@UseGuards(AuthGuard('jwt'), UrlAccessGuard)
export class GestionViaticosController {
  constructor(private readonly service: GestionViaticosService) {}

  @Get('bandeja')
  bandeja(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.bandeja(user, companyId);
  }

  @Get('mis-tickets')
  misTickets(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.misTickets(user, companyId);
  }

  @Get('por-facturar')
  porFacturar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.porFacturar(user, companyId);
  }

  @Post('tickets')
  @UseInterceptors(FileInterceptor('foto', { dest: getUploadSubdir(__dirname, 'viatico-tickets'),
    limits: { fileSize: 12 * 1024 * 1024 },
    // Foto del ticket o, desde el 18-12-2026, PDF de la factura o del comprobante del banco (Adam: «sí por supuesto»).
    fileFilter: (_req, file, cb) => {
      const ok = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype);
      cb(ok ? null : new BadRequestException('Sube una foto (JPG, PNG o WebP) o un PDF.'), ok);
    },
  }))
  crearTicket(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: any,
    @UploadedFile() file?: { filename?: string; path?: string },
  ) {
    const fotoUrl = file?.filename ? `/uploads/viatico-tickets/${file.filename}` : '';
    if (!fotoUrl) throw new BadRequestException('Sube la foto del ticket.');
    return this.guardarTicket(user, companyId, body ?? {}, fotoUrl, file?.path);
  }

  /** La IA lee la foto ya guardada; si el ticket no se crea (falta el total, viático ajeno…), la foto se borra. */
  private async guardarTicket(user: any, companyId: number | null, body: any, fotoUrl: string, ruta?: string) {
    const foto = ruta ? await readFile(ruta).catch(() => undefined) : undefined;
    // Un PDF se guarda con su extensión para que se abra como PDF (la foto sigue sin extensión, como siempre).
    if (ruta && esPdf(foto)) {
      await rename(ruta, `${ruta}.pdf`);
      ruta = `${ruta}.pdf`;
      fotoUrl = `${fotoUrl}.pdf`;
    }
    try {
      const r = await this.service.crearTicket(user, companyId, body, fotoUrl, foto);
      // La misma foto ya estaba guardada: esta copia sobra.
      if (r.yaEstaba && r.fotoUrl !== fotoUrl && ruta) await unlink(ruta).catch(() => undefined);
      return r;
    } catch (e) {
      if (ruta) await unlink(ruta).catch(() => undefined);
      throw e;
    }
  }

  /** Solicitado contra comprobado por persona y por mes. `?mes=AAAA-MM` o `?desde=&hasta=` (días de México). */
  @Get('reporte')
  reporte(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query() q: { desde?: string; hasta?: string; mes?: string; usuarioId?: string },
  ) {
    return this.service.reporte(user, companyId, q ?? {});
  }

  /** Cuánto lleva comprobado y cuánto le falta, con sus tickets. Quien gastó y la gestora. */
  @Get('viaticos/:id/comprobacion')
  comprobacion(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.comprobacion(user, companyId, id);
  }

  /** El total que la IA lee en la foto suelta de un viático de antes. Solo lo propone a quien la revisa. */
  @Post('viaticos/:id/leer-foto')
  leerFoto(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.leerFoto(user, companyId, id);
  }

  /** Quien revisa aprueba la foto suelta de un viático de antes con su total, o la rechaza con motivo: queda entre los tickets. */
  @Post('viaticos/:id/registrar-foto')
  registrarFoto(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number,
    @Body() body: { accion?: string; monto?: unknown; motivo?: string; distinto?: boolean }) {
    return this.service.registrarFoto(user, companyId, id, body ?? {});
  }

  @Post('tickets/:id/revisar')
  revisar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { accion?: 'aprobar' | 'rechazar'; motivo?: string; distinto?: boolean },
  ) {
    if (!body || !['aprobar', 'rechazar'].includes(body.accion ?? '')) throw new BadRequestException('Elige aprobar o rechazar.');
    const accion = body.accion!;
    return this.service.revisarTicket(user, companyId, id, { accion, motivo: body?.motivo, distinto: body?.distinto === true });
  }

  /** Corregir el importe de un ticket sin revisar (quien gastó o quien lo revisa). Contesta la comprobación al día. */
  @Post('tickets/:id/corregir')
  corregir(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number,
    @Body() body: { monto?: unknown }) {
    return this.service.corregirTicket(user, companyId, id, body ?? {});
  }

  /** Quien gastó quita un ticket sin revisar que subió de más. */
  @Post('tickets/:id/quitar')
  quitar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.quitarTicket(user, companyId, id);
  }

  /** «Es el mismo gasto»: este papel queda como respaldo de `otroId` y no suma. */
  @Post('tickets/:id/mismo-gasto')
  mismoGasto(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number,
    @Body() body: { otroId?: unknown }) {
    return this.service.mismoGasto(user, companyId, id, body ?? {});
  }

  /** «Es otro gasto»: el respaldo vuelve a contar como ticket y pasa a revisión. */
  @Post('tickets/:id/otro-gasto')
  otroGasto(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.otroGasto(user, companyId, id);
  }

  @Post('tickets/:id/facturar')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'facturaXml', maxCount: 1 },
        { name: 'facturaPdf', maxCount: 1 },
      ],
      { dest: getUploadSubdir(__dirname, 'viatico-tickets'), limits: { fileSize: 12 * 1024 * 1024 },
        fileFilter: (_req, file, cb) => {
          const valido = file.fieldname === 'facturaXml'
            ? /^(application|text)\/xml$/.test(file.mimetype) && /\.xml$/i.test(file.originalname)
            : file.mimetype === 'application/pdf' && /\.pdf$/i.test(file.originalname);
          cb(valido ? null : new BadRequestException('Adjunta un archivo XML o PDF válido.'), valido);
        },
      },
    ),
  )
  facturar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      accion?: 'facturado' | 'no_facturable';
      notas?: string;
      facturaXmlUrl?: string;
      facturaPdfUrl?: string;
    },
    @UploadedFiles()
    files?: { facturaXml?: Array<{ filename?: string }>; facturaPdf?: Array<{ filename?: string }> },
  ) {
    const xml =
      files?.facturaXml?.[0]?.filename
        ? `/uploads/viatico-tickets/${files.facturaXml[0].filename}`
        : undefined;
    const pdf =
      files?.facturaPdf?.[0]?.filename
        ? `/uploads/viatico-tickets/${files.facturaPdf[0].filename}`
        : undefined;
    if (!body || !['facturado', 'no_facturable'].includes(body.accion ?? '')) throw new BadRequestException('Elige facturado o no facturable.');
    const accion = body.accion!;
    return this.service.facturarTicket(user, companyId, id, {
      accion,
      notas: body?.notas,
      facturaXmlUrl: xml,
      facturaPdfUrl: pdf,
    });
  }

  @Post('leer-ticket')
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: 12 * 1024 * 1024 } }))
  leerTicket(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: { buffer?: Buffer },
  ) {
    return this.service.leerTicketIa(user, companyId, file?.buffer);
  }
}
