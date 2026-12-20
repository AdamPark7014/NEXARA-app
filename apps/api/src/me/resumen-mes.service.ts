import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { workDateKey } from '../common/time/workday.js';
import { KpisEquipoService } from './kpis-equipo.service.js';
import { armarResumenMes, ingresoComoDia, jornadaDelMes, resolverMes, type ResumenMes } from './resumen-mes.js';

type Viewer = { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean };

/**
 * `GET me/resumen-mes`: «Mis números del mes» del Perfil de las apps.
 *
 * Reutiliza `KpisEquipoService.getMios` (el mismo cálculo de asistencia y entregas que Desempeño y el tablero del jefe)
 * y solo agrega la jornada que le tocaba en el mes. Cada quien ve únicamente lo suyo y de la empresa activa.
 */
@Injectable()
export class ResumenMesService {
  constructor(private readonly kpis: KpisEquipoService) {}

  async resumen(viewer: Viewer, companyId: number | null, mes?: string | null, ahora: Date = new Date()): Promise<ResumenMes> {
    if (!companyId) throw new ForbiddenException('Sin empresa activa.');
    const hoy = workDateKey(ahora);
    const r = resolverMes(mes, hoy);
    if (!r.ok) throw new BadRequestException(r.error);
    const { rango } = r;

    // El cálculo llega hasta el último día que ya pasó; los festivos, las faltas justificadas y las checadas se
    // leen del mes entero porque la jornada del mes (el «de 144 h») también cuenta lo que falta por venir.
    const mios = await this.kpis.getMios(viewer, companyId, { desde: rango.desde, hasta: rango.hasta }, ahora);
    if (!mios.seMide) return armarResumenMes({ rango, seMide: false, totales: null, jornada: null, ahora });

    const jornada = jornadaDelMes({
      rango,
      horario: mios.horario,
      festivos: mios.festivos,
      justificadas: mios.justificadas,
      ingreso: ingresoComoDia(mios.fechaIngreso, ahora),
    });
    return armarResumenMes({ rango, seMide: true, totales: mios.totales, jornada, ahora });
  }
}
