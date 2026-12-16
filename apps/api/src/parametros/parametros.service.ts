import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CATALOGO_PARAMETROS, defDe, leerValor, validarValor } from './catalogo.js';

const CACHE_MS = 60_000;

/**
 * Parámetros de empresa con valor por omisión (PAR-07). Lee `system_settings` (empresa sobre
 * plataforma) con caché de 60 s que se borra al guardar. Un solo lugar para leerlos: los servicios
 * ya no repiten la consulta cada uno a su manera.
 */
@Injectable()
export class ParametrosService {
  private cache = new Map<number, { hasta: number; valores: Map<string, string | null> }>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private async crudos(companyId: number | null): Promise<Map<string, string | null>> {
    const cid = companyId != null && companyId > 0 ? companyId : 0;
    const vivo = this.cache.get(cid);
    if (vivo && vivo.hasta > Date.now()) return vivo.valores;
    const filas = await this.prisma.systemSetting.findMany({
      where: {
        key: { in: CATALOGO_PARAMETROS.map((p) => p.clave) },
        ...(cid ? { OR: [{ companyId: null }, { companyId: cid }] } : { companyId: null }),
      },
      select: { key: true, value: true, companyId: true },
    });
    const valores = new Map<string, string | null>();
    for (const f of filas.filter((x) => x.companyId == null)) valores.set(f.key, f.value);
    for (const f of filas.filter((x) => x.companyId != null)) valores.set(f.key, f.value);
    this.cache.set(cid, { hasta: Date.now() + CACHE_MS, valores });
    return valores;
  }

  async numero(clave: string, companyId: number | null): Promise<number> {
    const def = defDe(clave);
    if (!def) throw new Error(`Parámetro desconocido: ${clave}`);
    return Number(leerValor(def, (await this.crudos(companyId)).get(clave)));
  }

  async texto(clave: string, companyId: number | null): Promise<string> {
    const def = defDe(clave);
    if (!def) throw new Error(`Parámetro desconocido: ${clave}`);
    return String(leerValor(def, (await this.crudos(companyId)).get(clave)));
  }

  /**
   * Reglas del ranking de Desempeño (Parámetros › Desempeño): holgura, mínimo para tener lugar, peso de la
   * «No cumplida», tope por actividad y qué puestos compiten en campo. Crudas: `reglasDesde` las acota.
   */
  async desempenoRanking(companyId: number | null): Promise<{
    holguraPct: number;
    minimoMedidas: number;
    castigoNoCumplida: number;
    tope: number;
    rolesCampo: string[];
  }> {
    const [holguraPct, minimoMedidas, castigoNoCumplida, tope, roles] = await Promise.all([
      this.numero('desempeno.holgura_pct', companyId),
      this.numero('desempeno.minimo_actividades', companyId),
      this.numero('desempeno.castigo_no_cumplida', companyId),
      this.numero('desempeno.tope_actividad', companyId),
      this.texto('desempeno.roles_campo', companyId),
    ]);
    return { holguraPct, minimoMedidas, castigoNoCumplida, tope, rolesCampo: roles.split(',').map((r) => r.trim()).filter(Boolean) };
  }

  /** Insistencia de los avisos (Parámetros › Avisos). Crudas: `reglasInsistenciaDesde` las acota. */
  async insistencia(companyId: number | null): Promise<{
    cadaSinActividadMin: number;
    topeSinActividadDia: number;
    cadaPorVencerMin: number;
    jefeSinActividadDesde: number;
    jefeSinEntradaTrasMin: number;
    cadaSinEntradaMin: number;
  }> {
    const [cadaSinActividadMin, topeSinActividadDia, cadaPorVencerMin, jefeSinActividadDesde, jefeSinEntradaTrasMin, cadaSinEntradaMin] = await Promise.all(
      [
        'avisos.sin_actividad_cada_min',
        'avisos.sin_actividad_tope_dia',
        'avisos.por_vencer_cada_min',
        'avisos.jefe_sin_actividad_desde',
        'avisos.jefe_sin_entrada_min',
        'avisos.sin_entrada_cada_min',
      ].map((clave) => this.numero(clave, companyId)),
    );
    return { cadaSinActividadMin, topeSinActividadDia, cadaPorVencerMin, jefeSinActividadDesde, jefeSinEntradaTrasMin, cadaSinEntradaMin };
  }

  /**
   * Reglas de cotizaciones (Parámetros › Cotizaciones): cuándo se pregunta por un borrador, los dos seguimientos y desde
   * qué diferencia se avisa del costo en CT. Crudas: `reglasSeguimientoDesde` y `umbralAvisoDesde` las acotan.
   */
  async cotizaciones(companyId: number | null): Promise<{
    borradorAvisoH: number;
    seguimiento1Dias: number;
    seguimiento2Dias: number;
    alertaCostoPct: number;
    /** 1 = no sale al cliente ni se aprueba sin destino (proyecto, servicio o cliente final); 0 = no se exige. */
    exigirDestino: number;
  }> {
    const [borradorAvisoH, seguimiento1Dias, seguimiento2Dias, alertaCostoPct, exigirDestino] = await Promise.all(
      [
        'cotizaciones.borrador_aviso_h', 'cotizaciones.seguimiento_1_dias', 'cotizaciones.seguimiento_2_dias',
        'cotizaciones.alerta_costo_pct', 'cotizaciones.exigir_destino',
      ].map((clave) => this.numero(clave, companyId)),
    );
    return { borradorAvisoH, seguimiento1Dias, seguimiento2Dias, alertaCostoPct, exigirDestino };
  }

  /**
   * Reglas de planeación de proyectos (Parámetros › Proyectos) y rendimientos de arranque. La holgura es la de
   * Desempeño: una sola regla de «en tiempo» para la persona y para el proyecto. Crudas: `reglasPlaneacionDesde` las acota.
   */
  async planeacionProyectos(companyId: number | null): Promise<{
    jornadaH: number;
    jornadaMaximaH: number;
    diasSemana: number;
    holguraPct: number;
    rendimientos: { camara: number; tuberiaM: number; cableM: number; monitor: number; nvrRack: number };
  }> {
    const [jornadaH, jornadaMaximaH, diasSemana, holguraPct, camara, tuberiaM, cableM, monitor, nvrRack] = await Promise.all(
      [
        'proyectos.jornada_h',
        'proyectos.jornada_maxima_h',
        'proyectos.dias_semana',
        'desempeno.holgura_pct',
        'proyectos.h_camara',
        'proyectos.h_tuberia_m',
        'proyectos.h_cable_m',
        'proyectos.h_monitor',
        'proyectos.h_nvr_rack',
      ].map((clave) => this.numero(clave, companyId)),
    );
    return { jornadaH, jornadaMaximaH, diasSemana, holguraPct, rendimientos: { camara, tuberiaM, cableM, monitor, nvrRack } };
  }

  /**
   * Pesos del índice de desempeño y metas de Rendimiento (Parámetros › Desempeño). Si los cuatro pesos quedan en 0
   * regresa null y rigen los aprobados (un índice sin pesos no dice nada).
   */
  async desempeno(companyId: number | null): Promise<{
    pesos: { entregas: number; forma: number; estandar: number; asistencia: number };
    meta: { campo: number; oficina: number };
  } | null> {
    const [entregas, forma, estandar, asistencia, campo, oficina] = await Promise.all(
      [
        'desempeno.peso_confiabilidad',
        'desempeno.peso_calidad',
        'desempeno.peso_rendimiento',
        'desempeno.peso_disciplina',
        'desempeno.meta_campo',
        'desempeno.meta_oficina',
      ].map((c) => this.numero(c, companyId)),
    );
    if (entregas + forma + estandar + asistencia <= 0) return null;
    return { pesos: { entregas, forma, estandar, asistencia }, meta: { campo: campo / 100, oficina: oficina / 100 } };
  }

  /**
   * Jornada de la empresa para quien no tiene horario propio (respaldo de retardos, KPIs, comida y
   * extra). Mientras nadie la cambie es 10:00, 18:00 y 15 min.
   */
  async jornada(companyId: number | null): Promise<{ entrada: string; salida: string; graciaMin: number }> {
    const [entrada, salida, graciaMin] = await Promise.all([
      this.texto('jornada.entrada', companyId),
      this.texto('jornada.salida', companyId),
      this.numero('jornada.gracia_min', companyId),
    ]);
    return { entrada, salida, graciaMin };
  }

  /** La jornada de la empresa principal de una persona (para lo que no trae la empresa a la mano). */
  async jornadaDeUsuario(userId: number): Promise<{ entrada: string; salida: string; graciaMin: number }> {
    const m = await this.prisma.userCompany
      .findFirst({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { id: 'asc' }], select: { companyId: true } })
      .catch(() => null);
    return this.jornada(m?.companyId ?? null);
  }

  /** Para la pantalla: cada parámetro con su valor vigente y si es el de fábrica. */
  async todos(companyId: number | null) {
    const crudos = await this.crudos(companyId);
    return CATALOGO_PARAMETROS.map((def) => {
      const crudo = crudos.get(def.clave);
      return { ...def, valor: leerValor(def, crudo), esPorOmision: crudo == null || crudo.trim() === '' };
    });
  }

  /** Lo que web y apps necesitan sin red (va en `/me/navigation`). */
  async publicos(companyId: number | null): Promise<Record<string, string | number>> {
    const crudos = await this.crudos(companyId);
    return Object.fromEntries(CATALOGO_PARAMETROS.filter((d) => d.publico).map((d) => [d.clave, leerValor(d, crudos.get(d.clave))]));
  }

  async guardar(companyId: number, clave: string, valor: unknown, actorId: number) {
    const def = defDe(clave);
    if (!def) throw new BadRequestException('Ese parámetro no existe');
    if (!def.activo) throw new BadRequestException(`${def.etiqueta} todavía está fijo en el sistema: cambiarlo aquí no haría nada`);
    const antes = (await this.crudos(companyId)).get(clave) ?? null;
    // Vacío = volver al valor por omisión.
    const vacio = valor == null || String(valor).trim() === '';
    let nuevo: string | null = null;
    if (!vacio) {
      const r = validarValor(def, valor);
      if (!r.ok) throw new BadRequestException(r.error);
      nuevo = String(r.valor);
    }
    const existente = await this.prisma.systemSetting.findFirst({ where: { key: clave, companyId } });
    if (nuevo == null) {
      if (existente) await this.prisma.systemSetting.delete({ where: { id: existente.id } });
    } else if (existente) {
      await this.prisma.systemSetting.update({ where: { id: existente.id }, data: { value: nuevo } });
    } else {
      await this.prisma.systemSetting.create({ data: { key: clave, value: nuevo, category: 'parametros', label: def.etiqueta, companyId } });
    }
    this.cache.delete(companyId);
    await this.audit
      ?.log({ entityType: 'Parametro', entityId: 0, action: 'UPDATE', changes: { clave, antes, despues: nuevo, companyId } }, actorId)
      .catch(() => undefined);
    return { clave, valor: leerValor(def, nuevo), esPorOmision: nuevo == null };
  }
}
