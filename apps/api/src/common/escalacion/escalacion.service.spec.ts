import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { getTenantStore, runWithTenantAsync } from '../tenant/tenant-context';
import { armarOrganigrama, CLAVES_CONFIG } from './escalacion';
import {
  CATEGORIA_ESCALACION,
  EscalacionController,
  EscalacionService,
  TIPO_AVISO_ESCALACION,
  VIGENCIA_RESUMEN_MS,
} from './escalacion.service';
import { nivelesPropiosDeFirma } from './fuentes-escalacion';

/** Hora de México (UTC−6) como instante. */
const mx = (texto: string) => new Date(`${texto}-06:00`);

// Jueves 26 de noviembre de 2026, 10:00. El viático lleva desde el lunes 23 a las 10:00: 3 jornadas = 24 h.
const AHORA = mx('2026-11-26T10:00:00');
const LUNES = mx('2026-11-23T10:00:00');

type Fila = Record<string, unknown>;
type Datos = {
  modo?: string | null;
  config?: Record<string, string>;
  usuarios?: Fila[];
  miembros?: Fila[];
  viaticos?: Fila[];
  evidencias?: Fila[];
  flujos?: Fila[];
  rh?: Fila[];
  herramientas?: Fila[];
  bajas?: Fila[];
  gastos?: Fila[];
  extras?: Fila[];
  multas?: Fila[];
  pagos?: Fila[];
  festivos?: Fila[];
  /** Como en producción (29-11): ningún rol tiene acceso de administración, así que el respaldo de las firmas sale vacío. */
  sinRespaldo?: boolean;
  /** Modelos cuya lectura falla. */
  fallan?: string[];
};

const USUARIOS: Fila[] = [
  { id: 1, managerId: null, isActive: true, roleKey: 'ceo', roleId: 1, email: 'christian@nexara.example.mx', puesto: 'CEO' },
  { id: 2, managerId: 1, isActive: true, roleKey: 'dir_operaciones', roleId: 2, email: 'luis@nexara.example.mx', puesto: 'Director de operaciones' },
  { id: 3, managerId: 2, isActive: true, roleKey: 'coord_operaciones', roleId: 3, email: 'pm@nexara.example.mx', puesto: 'Project manager' },
  { id: 4, managerId: 3, isActive: true, roleKey: 'ing_campo', roleId: 4, email: 'tecnico@nexara.example.mx', puesto: 'Ingeniero de campo' },
  { id: 5, managerId: 3, isActive: false, roleKey: 'ing_campo', roleId: 4, email: 'baja@nexara.example.mx', puesto: 'Ingeniero de campo' },
];
const MIEMBROS: Fila[] = USUARIOS.map((u) => ({ userId: u.id, companyId: 1 }));

const viatico = (extra: Fila = {}): Fila => ({
  id: 12,
  usuarioId: 4,
  companyId: 1,
  fechaSolicitud: LUNES,
  approvalStep: 0,
  approvalTrail: [],
  montoSolicitado: 1200,
  ...extra,
});

const evidencia = (extra: Fila = {}): Fila => ({
  id: 5,
  userId: 4,
  companyId: 1,
  activityId: 77,
  status: 'COMPLETED',
  reviewStatus: 'PENDING',
  completedAt: LUNES,
  correctionSubmittedAt: null,
  activity: { estatus: 'Por Validar' },
  ...extra,
});

/**
 * Prisma de mentira. Solo tiene lecturas: cualquier otro método (escribir, borrar, actualizar) lanza, así que una
 * corrida que termina bien PRUEBA que no escribió nada. Las lecturas son perezosas como las de verdad y anotan si el
 * filtro de empresa estaba quitado cuando se esperaron.
 */
const armar = (datos: Datos = {}) => {
  const lecturas: Array<{ modelo: string; bypass: boolean | undefined }> = [];
  const avisos: Fila[] = [];
  const creados: Array<Record<string, any>> = [];
  const usuarios = datos.usuarios ?? USUARIOS;

  const lectura = (modelo: string, trabajo: (args: any) => unknown) => (args?: any) =>
    ({
      then(resolver: (v: unknown) => unknown, rechazo?: (e: unknown) => unknown) {
        lecturas.push({ modelo, bypass: getTenantStore()?.bypass });
        return Promise.resolve()
          .then(() => {
            if (datos.fallan?.includes(modelo)) throw new Error(`falla secreta@correo.com en ${modelo}`);
            return trabajo(args);
          })
          .then(resolver, rechazo);
      },
    }) as unknown as Promise<unknown>;

  const soloLeer = <T extends object>(modelo: string, metodos: T): T =>
    new Proxy(metodos, {
      get(destino, propiedad) {
        if (propiedad in destino) return (destino as any)[propiedad];
        if (propiedad === 'then') return undefined;
        throw new Error(`NO SE ESCRIBE: ${modelo}.${String(propiedad)}`);
      },
    });
  const lista = (modelo: string, filas?: Fila[]) => soloLeer(modelo, { findMany: lectura(modelo, () => filas ?? []) });

  const usuariosFindMany = (args: any) => {
    const w = args?.where ?? {};
    if (!w.isActive && args?.select?.managerId) return usuarios.map((u) => ({ id: u.id, managerId: u.managerId, isActive: u.isActive }));
    const activos = usuarios.filter((u) => u.isActive !== false);
    if (w.roleKey?.in) return activos.filter((u) => w.roleKey.in.includes(u.roleKey));
    if (w.roleId != null) return activos.filter((u) => u.roleId === w.roleId);
    if (w.OR) return datos.sinRespaldo ? [] : activos.filter((u) => w.OR.some((o: any) => o.roleKey?.in.includes(u.roleKey)));
    if (w.email?.in) return activos.filter((u) => u.roleKey === 'coord_operaciones' || u.roleKey === 'ceo');
    return [];
  };

  const prisma = {
    systemSetting: soloLeer('systemSetting', {
      findFirst: lectura('systemSetting', () => (datos.modo === undefined || datos.modo === null ? null : { value: datos.modo })),
      findMany: lectura('systemSetting', () => Object.entries(datos.config ?? {}).map(([key, value]) => ({ key, value }))),
    }),
    user: soloLeer('user', { findMany: lectura('user', usuariosFindMany) }),
    userCompany: lista('userCompany', datos.miembros ?? MIEMBROS),
    activityEvidence: lista('activityEvidence', datos.evidencias),
    revisorEvidencia: lista('revisorEvidencia', []),
    viatico: lista('viatico', datos.viaticos),
    workflowApproval: lista('workflowApproval', datos.flujos),
    solicitudAprobacionRh: lista('solicitudAprobacionRh', datos.rh),
    toolRequest: lista('toolRequest', datos.herramientas),
    userDeactivationRequest: lista('userDeactivationRequest', datos.bajas),
    expense: lista('expense', datos.gastos),
    overtimeApproval: lista('overtimeApproval', datos.extras),
    fine: lista('fine', datos.multas),
    employeePayment: lista('employeePayment', datos.pagos),
    diaFestivo: lista('diaFestivo', datos.festivos),
    notification: soloLeer('notification', {
      findMany: lectura('notification', () => {
        if (datos.fallan?.includes('notification')) throw new Error('sin lectura');
        return avisos.map((a) => ({ userId: a.userId, entityType: a.entityType, relatedEntityId: a.relatedEntityId }));
      }),
    }),
  };

  const notifications = {
    createNotification: jest.fn(async (payload: Record<string, any>) => {
      if (datos.fallan?.includes('createNotification') && creados.length === 0) {
        creados.push({ intento: 'falló' });
        throw new Error('push caído de secreta@correo.com');
      }
      creados.push(payload);
      avisos.push({ userId: payload.userId, entityType: payload.entityType, relatedEntityId: payload.relatedEntityId });
      return { id: creados.length };
    }),
  };
  const svc = new EscalacionService(prisma as never, notifications as never);
  return { svc, prisma, notifications, lecturas, creados, avisos };
};

const enviados = (creados: Array<Record<string, any>>) => creados.filter((c) => c.userId != null);

beforeEach(() => reiniciarCachePiloto());

describe('escalación · interruptor piloto.escalacion', () => {
  it('apagado: no consulta nada y no avisa a nadie', async () => {
    const { svc, lecturas, notifications } = armar({ modo: 'apagado', viaticos: [viatico()] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ modo: 'apagado', motivo: 'apagado', esperando: 0, enviados: 0 });
    expect(lecturas.every((l) => l.modelo === 'systemSetting')).toBe(true);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(await svc.resumen(AHORA)).toMatchObject({ modo: 'apagado', calculadoAt: null, config: null, totales: { esperando: 0 }, fuentes: [] });
    // Un valor que no se entiende también apaga.
    reiniciarCachePiloto();
    expect((await armar({ modo: 'quiensabe', viaticos: [viatico()] }).svc.correr(AHORA)).modo).toBe('apagado');
  });

  it('el viático de un proyecto de arquitecto lo reclama a él y, pasado un día, también al project manager que lo cubre', async () => {
    const arquitecto = { id: 6, managerId: 1, isActive: true, roleKey: 'arquitecto', roleId: 6, email: 'arq@nexara.example.mx', puesto: 'Arquitecto' };
    const usuarios = [...USUARIOS, arquitecto];
    const { svc, prisma } = armar({ usuarios, miembros: usuarios.map((u) => ({ userId: u['id'], companyId: 1 })), viaticos: [viatico({ destino: 'PROYECTO', proyectoId: 5 })] });
    (prisma as any).operationalProject = { findFirst: async () => ({ responsable: { ...arquitecto, nombre: 'Arquitecta', companyMemberships: [{ companyId: 1 }] } }) };
    const atorado = (await svc.resumen(AHORA)).atoradas.find((a) => a.fuente === 'viatico')!;
    expect([...atorado.avisaA.nivel1].sort()).toEqual([3, 6]);
  });

  it('sin fila = observar: calcula, deja el resumen consultable y NO avisa', async () => {
    const { svc, notifications, creados } = armar({ viaticos: [viatico()], evidencias: [evidencia()] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ modo: 'observar', motivo: 'observar', esperando: 2, nivel1: 2, nivel2: 2, avisosPorEnviar: 2, enviados: 0, fallidos: 0, recortados: 0 });
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(creados).toEqual([]);

    const resumen = await svc.resumen(AHORA);
    expect(resumen).toMatchObject({ modo: 'observar', totales: { esperando: 2, nivel1: 2, nivel2: 2 } });
    expect(resumen.config).toEqual({ horasAviso: 8, horasSuperior: 24, jornada: '10:00-18:00', sinJefe: 'direccion', repetirPropias: false, topeAvisos: 40 });
    expect(resumen.ultimaCorrida).toMatchObject({ modo: 'observar', avisosPorEnviar: 2, enviados: 0 });
    const viaticos = resumen.fuentes.find((f) => f.fuente === 'viatico')!;
    expect(viaticos).toMatchObject({ esperando: 1, nivel2: 1, masViejoHoras: 24 });
    // La evidencia espera igual de tiempo pero su propio motor ya la avisa: se cuenta y no se duplica.
    expect(resumen.fuentes.find((f) => f.fuente === 'evidencia')).toMatchObject({ esperando: 1, cubiertas: 1 });
    expect(resumen.atoradas.map((a) => `${a.fuente}#${a.id}`).sort()).toEqual(['evidencia#5', 'viatico#12']);
    expect(resumen.atoradas.find((a) => a.fuente === 'viatico')!.avisaA).toEqual({ nivel1: [3], nivel2: [2] });
    expect(resumen.atoradas.find((a) => a.fuente === 'evidencia')!.avisaA).toEqual({ nivel1: [], nivel2: [] });
  });

  it('observar: «observar» escrito en la fila hace lo mismo que sin fila', async () => {
    const { svc, notifications } = armar({ modo: 'observar', viaticos: [viatico()] });
    expect(await svc.correr(AHORA)).toMatchObject({ modo: 'observar', avisosPorEnviar: 2, enviados: 0 });
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });
});

describe('escalación · activo', () => {
  it('manda UNA notificación a quien decide al pasar el primer umbral y UNA a su superior al pasar el segundo', async () => {
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ modo: 'activo', motivo: 'avisado', avisosPorEnviar: 2, enviados: 2, fallidos: 0, recortados: 0 });
    expect(enviados(creados)).toHaveLength(2);

    const aQuienDecide = creados.find((c) => c.userId === 3)!;
    expect(aQuienDecide).toMatchObject({
      type: TIPO_AVISO_ESCALACION,
      category: CATEGORIA_ESCALACION,
      entityType: 'esc:viatico:n1',
      relatedEntityId: 12,
      relatedUrl: '/erp/finance/viatics?highlight=12',
      priority: 'normal',
      companyId: 1,
      dedupeSeconds: 0,
    });
    expect(aQuienDecide.title).toBe('Te falta decidir: Viático #12');
    expect(aQuienDecide.message).toContain('3 días de trabajo');
    const aSuSuperior = creados.find((c) => c.userId === 2)!;
    expect(aSuSuperior).toMatchObject({ entityType: 'esc:viatico:n2', relatedEntityId: 12, priority: 'high', companyId: 1 });
    expect(aSuSuperior.title).toBe('Sin respuesta en tu equipo: Viático #12');
    // Nada de nombres ni de importes en lo que sale.
    expect(JSON.stringify(creados)).not.toMatch(/1,?200|MXN|\$/);
    expect(JSON.stringify(creados)).not.toMatch(/liz|luis|christian/i);
    // Ni a quien lo pidió ni a quien no es de la lista.
    expect(creados.map((c) => c.userId)).not.toContain(4);
  });

  it('a las 8 horas solo avisa a quien decide; a las 24, también a su superior', async () => {
    // El viático es de la mañana del mismo día: 8 h exactas el martes a las 10:00.
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()] });
    const r1 = await svc.correr(mx('2026-11-24T10:00:00'));
    expect(r1).toMatchObject({ nivel1: 1, nivel2: 0, enviados: 1 });
    expect(creados.map((c) => `${c.userId}:${c.entityType}`)).toEqual(['3:esc:viatico:n1']);
    // Al día siguiente de trabajo: el primer aviso NO se repite y sale el del superior.
    const r2 = await svc.correr(mx('2026-11-26T10:00:00'));
    expect(r2).toMatchObject({ nivel2: 1, enviados: 1 });
    expect(creados.map((c) => `${c.userId}:${c.entityType}`)).toEqual(['3:esc:viatico:n1', '2:esc:viatico:n2']);
  });

  it('sin repetir: la corrida siguiente, aunque pase el tiempo, no manda el mismo aviso otra vez', async () => {
    const { svc, creados, notifications } = armar({ modo: 'activo', viaticos: [viatico()] });
    await svc.correr(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    const otra = await svc.correr(mx('2026-11-26T12:00:00'));
    expect(otra).toMatchObject({ motivo: 'sin_avisos', avisosPorEnviar: 0, enviados: 0 });
    const otraMas = await svc.correr(mx('2026-12-03T12:00:00'));
    expect(otraMas.enviados).toBe(0);
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    expect(enviados(creados)).toHaveLength(2);
  });

  it('lo que su propio motor ya avisa (evidencias) no se duplica; con repetir_propias sí', async () => {
    const solo = armar({ modo: 'activo', evidencias: [evidencia()] });
    expect(await solo.svc.correr(AHORA)).toMatchObject({ esperando: 1, nivel2: 1, avisosPorEnviar: 0, enviados: 0, motivo: 'sin_avisos' });
    expect(solo.notifications.createNotification).not.toHaveBeenCalled();

    reiniciarCachePiloto();
    const repetir = armar({ modo: 'activo', evidencias: [evidencia()], config: { [CLAVES_CONFIG.REPETIR_PROPIAS]: 'true' } });
    const r = await repetir.svc.correr(AHORA);
    expect(r.enviados).toBe(2);
    expect(repetir.creados.map((c) => `${c.userId}:${c.entityType}`).sort()).toEqual(['2:esc:evidencia:n2', '3:esc:evidencia:n1']);
  });

  it('LISTA ROJA: gastos, horas extra, multas y pagos solo se cuentan; nadie recibe aviso por ellos', async () => {
    const viejo = mx('2026-10-06T12:00:00');
    const { svc, creados, notifications } = armar({
      modo: 'activo',
      gastos: [{ id: 1, companyId: 1, fechaSolicitud: viejo }],
      extras: [{ id: 9, companyId: 1, at: LUNES }],
      multas: [{ id: 3, companyId: 1, fechaCreacion: viejo }],
      pagos: [{ id: 8, companyId: 1, createdAt: viejo }],
    });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ esperando: 4, nivel2: 4, avisosPorEnviar: 0, enviados: 0 });
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(creados).toEqual([]);
    const resumen = await svc.resumen(AHORA);
    for (const f of ['gasto', 'horas_extra', 'multa', 'pago']) {
      expect(resumen.fuentes.find((x) => x.fuente === f)).toMatchObject({ avisa: false, esperando: 1, nivel2: 1, sinAprobador: 0 });
    }
    expect(resumen.atoradas.every((a) => a.avisaA.nivel1.length === 0 && a.avisaA.nivel2.length === 0)).toBe(true);
  });

  it('un festivo entre medias retrasa el aviso: con el martes festivo, el lunes a jueves solo son 16 h', async () => {
    const festivo = { fecha: new Date('2026-11-24T00:00:00Z'), nombre: 'Día de la empresa', origen: 'EMPRESA', modo: 'NO_SE_LABORA', personas: [] };
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()], festivos: [festivo] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ nivel1: 1, nivel2: 0, enviados: 1 });
    expect(creados.map((c) => c.userId)).toEqual([3]);
  });

  it('el tope por corrida limita la ráfaga y lo que sobra sale en la siguiente', async () => {
    const viaticos = [viatico({ id: 12 }), viatico({ id: 13 }), viatico({ id: 14 })];
    const { svc, creados } = armar({ modo: 'activo', viaticos, config: { [CLAVES_CONFIG.TOPE_AVISOS]: '4' } });
    const primera = await svc.correr(AHORA);
    expect(primera).toMatchObject({ avisosPorEnviar: 6, enviados: 4, recortados: 2 });
    const segunda = await svc.correr(AHORA);
    expect(segunda).toMatchObject({ avisosPorEnviar: 2, enviados: 2, recortados: 0 });
    expect(new Set(creados.map((c) => `${c.userId}|${c.entityType}|${c.relatedEntityId}`)).size).toBe(6);
  });

  it('si no se puede revisar lo ya avisado, no manda nada (repetir es peor que llegar tarde)', async () => {
    const { svc, notifications } = armar({ modo: 'activo', viaticos: [viatico()], fallan: ['notification'] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ motivo: 'no_se_pudo_revisar_avisos_previos', enviados: 0, esperando: 1 });
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('un aviso que falla no detiene a los demás y se cuenta', async () => {
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()], fallan: ['createNotification'] });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ motivo: 'avisado', enviados: 1, fallidos: 1 });
    expect(enviados(creados)).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain('secreta');
  });

  it('el superior que no es de la empresa de la cosa no se entera', async () => {
    const miembros = MIEMBROS.filter((m) => m.userId !== 2);
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()], miembros });
    const r = await svc.correr(AHORA);
    expect(r.enviados).toBe(1);
    expect(creados.map((c) => c.userId)).toEqual([3]);
  });

  it('si quien decide ya no está activo y nadie más tiene el paso, el aviso va a la dirección real (nunca a la persona dada de baja)', async () => {
    const usuarios = USUARIOS.map((u) => (u.id === 3 ? { ...u, isActive: false } : u));
    // Con el project manager de baja, el rol «coord_operaciones» ya no tiene a nadie activo: nadie decide y va a la dirección real.
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()], usuarios });
    const r = await svc.correr(AHORA);
    expect(r.enviados).toBeGreaterThan(0);
    expect(creados.map((c) => c.userId)).not.toContain(3);
    expect(creados.map((c) => c.userId)).not.toContain(4);
    const resumen = await svc.resumen(AHORA);
    expect(resumen.fuentes.find((f) => f.fuente === 'viatico')!.sinAprobador).toBe(1);
  });

  it('nunca escribe nada más que sus avisos: ninguna lectura de módulo es de escritura (el Prisma de prueba lanza si lo intenta)', async () => {
    const { svc, creados } = armar({
      modo: 'activo',
      viaticos: [viatico()],
      evidencias: [evidencia()],
      flujos: [{ id: 3, createdAt: LUNES, step: { stepNumber: 1, approverUserId: 3, approverRoleId: null, timeoutHours: 24 }, instance: { id: 9, entityType: 'PURCHASE_ORDER', entityId: 44, companyId: 1, startedById: 4, currentStep: 1 } }],
      rh: [{ id: 2, companyId: 1, tipo: 'CAMBIO_PUESTO', userId: 4, aprobadorActualId: null, createdAt: LUNES, escaladoAt: null }],
      herramientas: [{ id: 6, usuarioId: 4, companyId: 1, requestDate: LUNES }],
      bajas: [{ id: 1, companyId: 1, userId: 5, createdAt: LUNES }],
    });
    await expect(svc.correr(AHORA)).resolves.toMatchObject({ modo: 'activo', motivo: 'avisado' });
    expect(creados.length).toBeGreaterThan(0);
    // La persona de la baja no recibe aviso de su propia baja.
    expect(creados.filter((c) => c.entityType === 'esc:baja:n1').map((c) => c.userId)).not.toContain(5);
  });
});

describe('escalación · firmas de flujo: quién decide de verdad y qué ya avisa su motor viejo', () => {
  /** Una firma en curso desde el lunes. Por omisión como los 16 pasos de producción: sin aprobador por persona ni por rol. */
  const firma = (step: Fila = {}, id = 3): Fila => ({
    id,
    createdAt: LUNES,
    step: { stepNumber: 1, approverUserId: null, approverRoleId: null, timeoutHours: 48, ...step },
    instance: { id: 9, entityType: 'PURCHASE_ORDER', entityId: 44, companyId: 1, startedById: 4, currentStep: 1 },
  });
  const quien = (creados: Array<Record<string, any>>) => creados.map((c) => `${c.userId}:${c.entityType}`).sort();

  it('forma real de producción (sin aprobador, plazo de 48 h, respaldo vacío): a las 24 h la dirección se entera y no se da por cubierta', async () => {
    const { svc, creados } = armar({ modo: 'activo', flujos: [firma()], sinRespaldo: true });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ motivo: 'avisado', esperando: 1, nivel2: 1, enviados: 2 });
    // Dirección real de la prueba: el CEO (1) y el director de operaciones (2). Quien pidió la firma (4) no recibe nada.
    expect(quien(creados)).toEqual(['1:esc:flujo:n1', '2:esc:flujo:n1']);
    expect(creados.map((c) => c.userId)).not.toContain(4);
    const resumen = await svc.resumen(AHORA);
    expect(resumen.fuentes.find((f) => f.fuente === 'flujo')).toMatchObject({ esperando: 1, cubiertas: 0, sinAprobador: 1 });
    expect(resumen.atoradas[0]).toMatchObject({
      fuente: 'flujo',
      cubiertaPorSuMotor: false,
      alertas: ['sin_aprobador'],
      avisaA: { nivel1: [1, 2], nivel2: [] },
    });
  });

  it('con respaldo vacío y sin_jefe = nadie, no avisa a nadie pero la alerta queda en el resumen', async () => {
    const { svc, creados } = armar({
      modo: 'activo',
      flujos: [firma()],
      sinRespaldo: true,
      config: { [CLAVES_CONFIG.SIN_JEFE]: 'nadie' },
    });
    await svc.correr(AHORA);
    expect(creados).toEqual([]);
    expect((await svc.resumen(AHORA)).fuentes.find((f) => f.fuente === 'flujo')).toMatchObject({ sinAprobador: 1, cubiertas: 0 });
  });

  it('paso asignado a un rol: su motor viejo avisa a quien pidió la firma, así que aquí sí se avisa a quien decide y a su jefe', async () => {
    const { svc, creados } = armar({ modo: 'activo', flujos: [firma({ approverRoleId: 3, timeoutHours: 24 })] });
    await svc.correr(AHORA);
    expect(quien(creados)).toEqual(['2:esc:flujo:n2', '3:esc:flujo:n1']);
    expect((await svc.resumen(AHORA)).fuentes.find((f) => f.fuente === 'flujo')).toMatchObject({ cubiertas: 0 });
  });

  it('paso asignado a una persona activa con plazo: su motor viejo ya le avisa a ella, así que aquí solo sube el nivel 2', async () => {
    const { svc, creados } = armar({ modo: 'activo', flujos: [firma({ approverUserId: 3, timeoutHours: 24 })] });
    await svc.correr(AHORA);
    expect(quien(creados)).toEqual(['2:esc:flujo:n2']);
    expect((await svc.resumen(AHORA)).fuentes.find((f) => f.fuente === 'flujo')).toMatchObject({ cubiertas: 1 });
  });

  it('paso asignado a una persona dada de baja: su motor viejo le avisa a alguien que ya no está; su jefe activo sí se entera', async () => {
    const { svc, creados } = armar({ modo: 'activo', flujos: [firma({ approverUserId: 5, timeoutHours: 24 })] });
    await svc.correr(AHORA);
    expect(quien(creados)).toEqual(['2:esc:flujo:n2', '3:esc:flujo:n1']);
    expect(creados.map((c) => c.userId)).not.toContain(5);
  });

  it('nivelesPropiosDeFirma: solo cuenta como cubierta con plazo Y una persona activa que decide', () => {
    const org = armarOrganigrama([
      { id: 3, managerId: 2, isActive: true },
      { id: 5, managerId: 3, isActive: false },
    ]);
    expect(nivelesPropiosDeFirma({ approverUserId: 3, timeoutHours: 24 }, org)).toBe(1);
    expect(nivelesPropiosDeFirma({ approverUserId: 3, timeoutHours: null }, org)).toBe(0);
    expect(nivelesPropiosDeFirma({ approverUserId: 3, timeoutHours: 0 }, org)).toBe(0);
    expect(nivelesPropiosDeFirma({ approverUserId: null, timeoutHours: 48 }, org)).toBe(0);
    expect(nivelesPropiosDeFirma({ approverUserId: 5, timeoutHours: 24 }, org)).toBe(0);
    expect(nivelesPropiosDeFirma({ approverUserId: 99, timeoutHours: 24 }, org)).toBe(0);
    expect(nivelesPropiosDeFirma(undefined, org)).toBe(0);
  });
});

describe('escalación · la dirección de respaldo no sube el aviso hacia abajo (organigrama de producción: dos CEO y un director que le reporta a uno)', () => {
  // 1 y 6: CEO sin jefe (en producción, 1 y 70). 2: director de operaciones, le reporta al CEO 1. 3 y 4 igual que arriba.
  const CEO_2 = { id: 6, managerId: null, isActive: true, roleKey: 'ceo', roleId: 1, email: 'direccion@nexara.example.mx', puesto: 'Dirección General' };
  const usuarios = [...USUARIOS, CEO_2];
  const miembros = [...MIEMBROS, { userId: 6, companyId: 1 }];
  const quien = (creados: Array<Record<string, any>>) => creados.map((c) => `${c.userId}:${c.entityType}`).sort();

  it('un viático atorado en el paso del CEO: avisa a los dos CEO y el director de operaciones no recibe el aviso de su propio jefe', async () => {
    const atorado = viatico({ id: 20, approvalStep: 1, approvalTrail: [{ action: 'approve', at: LUNES.toISOString() }] });
    const { svc, creados } = armar({ modo: 'activo', viaticos: [atorado], usuarios, miembros });
    const r = await svc.correr(AHORA);
    expect(r).toMatchObject({ motivo: 'avisado', nivel2: 1, enviados: 2 });
    expect(quien(creados)).toEqual(['1:esc:viatico:n1', '6:esc:viatico:n1']);
    expect(creados.map((c) => c.userId)).not.toContain(2);
    expect((await svc.resumen(AHORA)).fuentes.find((f) => f.fuente === 'viatico')).toMatchObject({ esperando: 1, sinSuperior: 1 });
  });

  it('las evidencias de un director cuyo revisor es el CEO: de fábrica no se duplica nada; con repetir lo propio, el otro CEO y no el director', async () => {
    const delDirector = evidencia({ id: 9, userId: 2 });
    const fabrica = armar({ modo: 'activo', evidencias: [delDirector], usuarios, miembros });
    expect(await fabrica.svc.correr(AHORA)).toMatchObject({ esperando: 1, nivel2: 1, avisosPorEnviar: 0, enviados: 0 });
    expect(fabrica.creados).toEqual([]);

    reiniciarCachePiloto();
    const repetir = armar({
      modo: 'activo',
      evidencias: [delDirector],
      usuarios,
      miembros,
      config: { [CLAVES_CONFIG.REPETIR_PROPIAS]: 'true' },
    });
    await repetir.svc.correr(AHORA);
    expect(quien(repetir.creados)).toEqual(['1:esc:evidencia:n1', '6:esc:evidencia:n2']);
    // Nadie recibe aviso de lo suyo, y el director es el dueño.
    expect(repetir.creados.map((c) => c.userId)).not.toContain(2);
  });
});

describe('escalación · lectura de cada fuente', () => {
  const todas = () =>
    armar({
      modo: 'observar',
      viaticos: [viatico(), viatico({ id: 13, approvalStep: 1, approvalTrail: [{ action: 'approve', at: mx('2026-11-25T12:00:00').toISOString() }] })],
      evidencias: [
        evidencia(),
        evidencia({ id: 6, reviewStatus: 'APPROVED' }),
        evidencia({ id: 7, activity: { estatus: 'Finalizada' } }),
        evidencia({ id: 8, correctionSubmittedAt: mx('2026-11-25T11:00:00') }),
      ],
      flujos: [
        { id: 3, createdAt: LUNES, step: { stepNumber: 1, approverUserId: 3, approverRoleId: null, timeoutHours: 24 }, instance: { id: 9, entityType: 'PURCHASE_ORDER', entityId: 44, companyId: 1, startedById: 4, currentStep: 1 } },
        { id: 4, createdAt: LUNES, step: { stepNumber: 2, approverUserId: 3, approverRoleId: null, timeoutHours: null }, instance: { id: 10, entityType: 'COTIZACION_MONTO', entityId: 45, companyId: 1, startedById: 4, currentStep: 1 } },
        { id: 5, createdAt: LUNES, step: { stepNumber: 1, approverUserId: null, approverRoleId: 3, timeoutHours: null }, instance: { id: 11, entityType: 'EXPENSE', entityId: 46, companyId: 1, startedById: 4, currentStep: 1 } },
      ],
      rh: [
        { id: 2, companyId: 1, tipo: 'CAMBIO_PUESTO', userId: 4, aprobadorActualId: null, createdAt: LUNES, escaladoAt: null },
        { id: 3, companyId: 1, tipo: 'VACACIONES', userId: 4, aprobadorActualId: 3, createdAt: LUNES, escaladoAt: mx('2026-11-25T10:00:00') },
      ],
      herramientas: [{ id: 6, usuarioId: 4, companyId: 1, requestDate: LUNES }],
      bajas: [{ id: 1, companyId: 1, userId: 5, createdAt: LUNES }],
    });

  it('cada fuente entra a su forma común, con su aprobador, su dueño y desde cuándo espera', async () => {
    const { svc } = todas();
    const resumen = await svc.resumen(AHORA);
    const de = (f: string) => resumen.fuentes.find((x) => x.fuente === f)!;
    // El viático 13 ya pasó la coordinación: espera al CEO desde que aquella aprobó (miércoles 12:00 = 6 h de jornada).
    expect(de('viatico')).toMatchObject({ esperando: 2, nivel2: 1, nivel1: 1 });
    expect(resumen.atoradas.filter((a) => a.fuente === 'viatico').map((a) => a.id)).toEqual([12]);
    // Evidencias: la aprobada y la de una actividad finalizada no cuentan; la corregida cuenta desde su reenvío.
    expect(de('evidencia').esperando).toBe(2);
    // Firmas: solo el paso en curso (el de stepNumber 2 con currentStep 1 es de otra etapa).
    expect(de('flujo').esperando).toBe(2);
    expect(resumen.atoradas.find((a) => a.fuente === 'flujo' && a.id === 3)).toMatchObject({ titulo: 'Firma de orden de compra #44', ruta: '/erp/approvals?highlight=9', cubiertaPorSuMotor: true });
    expect(de('rh')).toMatchObject({ esperando: 2, cubiertas: 1 });
    expect(de('herramienta')).toMatchObject({ esperando: 1 });
    expect(de('baja')).toMatchObject({ esperando: 1, nivel1: 1, nivel2: 0 });
    expect(resumen.atoradas.find((a) => a.fuente === 'herramienta')!.ruta).toBe('/erp/almacen/herramientas?tab=requests&highlight=6');
  });

  it('una fuente que no se puede leer queda «sin dato» y las demás se leen igual, sin enseñar el error', async () => {
    const { svc } = armar({ modo: 'observar', viaticos: [viatico()], evidencias: [evidencia()], fallan: ['viatico'] });
    const resumen = await svc.resumen(AHORA);
    expect(resumen.fuentes.find((f) => f.fuente === 'viatico')).toMatchObject({ sinDato: true, esperando: 0 });
    expect(resumen.fuentes.find((f) => f.fuente === 'evidencia')).toMatchObject({ sinDato: false, esperando: 1 });
    expect(JSON.stringify(resumen)).not.toContain('secreta');
  });

  it('si no se puede leer el organigrama, la corrida falla y no manda nada (nunca a medias)', async () => {
    const { svc, notifications } = armar({ modo: 'activo', viaticos: [viatico()], fallan: ['user'] });
    await expect(svc.correr(AHORA)).rejects.toThrow();
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });
});

describe('escalación · filtro de empresa y caché del resumen', () => {
  it('todas las lecturas de módulos corren con el filtro de empresa quitado, aunque la petición venga de otra empresa', async () => {
    const { svc, lecturas } = armar({ modo: 'observar', viaticos: [viatico()], evidencias: [evidencia()] });
    await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.resumen(AHORA, true));
    const delPiloto = lecturas.filter((l) => l.modelo !== 'systemSetting');
    expect(delPiloto.length).toBeGreaterThan(10);
    expect(delPiloto.filter((l) => l.bypass !== true).map((l) => l.modelo)).toEqual([]);
  });

  it('también la búsqueda de lo ya avisado cruza empresas', async () => {
    const { svc, lecturas } = armar({ modo: 'activo', viaticos: [viatico()] });
    await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.correr(AHORA));
    expect(lecturas.filter((l) => l.modelo === 'notification').every((l) => l.bypass === true)).toBe(true);
  });

  it('el resumen no se recalcula antes de 5 minutos; forzarlo o esperar sí lo recalcula; nunca manda avisos', async () => {
    const { svc, lecturas, notifications } = armar({ modo: 'activo', viaticos: [viatico()] });
    const t0 = AHORA.getTime();
    await svc.resumen(new Date(t0));
    const leidas = () => lecturas.filter((l) => l.modelo === 'viatico').length;
    expect(leidas()).toBe(1);
    await svc.resumen(new Date(t0 + 60_000));
    expect(leidas()).toBe(1);
    await svc.resumen(new Date(t0 + 60_000), true);
    expect(leidas()).toBe(2);
    await svc.resumen(new Date(t0 + 60_000 + VIGENCIA_RESUMEN_MS + 1));
    expect(leidas()).toBe(3);
    // Un resumen en modo activo no manda nada: solo la corrida del cron avisa.
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('dos consultas a la vez comparten una sola lectura', async () => {
    const { svc, lecturas } = armar({ modo: 'observar', viaticos: [viatico()] });
    const [a, b] = await Promise.all([svc.resumen(AHORA, true), svc.resumen(AHORA, true)]);
    expect(lecturas.filter((l) => l.modelo === 'viatico')).toHaveLength(1);
    expect(b.totales).toEqual(a.totales);
  });
});

describe('escalación · tarea programada', () => {
  it('la tarea corre dentro de su envoltura y, apagada, no hace nada pero no falla', async () => {
    const { svc, lecturas } = armar({ modo: 'apagado' });
    await expect(svc.cron()).resolves.toBeUndefined();
    expect(lecturas.every((l) => l.modelo === 'systemSetting')).toBe(true);
  });

  it('en activo la tarea avisa; la línea del log lleva cifras y nada de personas', async () => {
    const { svc, creados } = armar({ modo: 'activo', viaticos: [viatico()] });
    const log = jest.spyOn((svc as any).logger, 'log').mockImplementation(() => undefined);
    await svc.cron();
    expect(enviados(creados).length).toBeGreaterThan(0);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toMatch(/^modo=activo motivo=avisado esperando=\d+ nivel1=\d+ nivel2=\d+ porEnviar=\d+ enviados=\d+ fallidos=\d+ recortados=\d+$/);
    log.mockRestore();
  });
});

describe('GET /api/escalacion/resumen · solo la plataforma', () => {
  const armarControlador = () => new EscalacionController(armar({ modo: 'apagado' }).svc);
  const ceoDeEmpresa = { id: 5, role: 'ADMIN', roleKey: 'ceo', isSuperAdmin: false, permissions: [PERMISSIONS.CONSOLE_ADMIN], companyId: 2 };

  it('mantiene el permiso de consola y además exige ser super administrador', () => {
    expect(Reflect.getMetadata('rbac', EscalacionController.prototype.resumen)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
  });

  it('el CEO o el administrador de una empresa (con console.admin) recibe 403', () => {
    const c = armarControlador();
    expect(() => c.resumen(ceoDeEmpresa)).toThrow(ForbiddenException);
    expect(() => c.resumen(ceoDeEmpresa)).toThrow(/Solo la plataforma/);
    expect(() => c.resumen(undefined)).toThrow(ForbiddenException);
    expect(() => c.resumen({ isSuperAdmin: false, superadmin: false })).toThrow(ForbiddenException);
  });

  it('el super administrador sí lo ve', async () => {
    const c = armarControlador();
    for (const user of [{ ...ceoDeEmpresa, isSuperAdmin: true }, { superadmin: true }, { role: 'super_admin' }, { roleKey: 'super_admin' }]) {
      expect(await c.resumen(user)).toMatchObject({ modo: 'apagado', fuentes: [] });
    }
  });
});
