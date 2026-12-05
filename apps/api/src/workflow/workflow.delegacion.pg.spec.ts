/**
 * La decisión «en nombre de» de punta a punta contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`):
 * delegación creada con el servicio de verdad (con el `AuthService` de verdad para saber quién puede aprobar), bandeja,
 * decisión, historial y «Tu firma» sobre filas reales de `workflow_*`, `Expense`, `User` y `Role`.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55971/nexara_molde npx jest --runInBand src/workflow/workflow.delegacion.pg
 *
 * Mismas reglas que `common/piloto/base-desechable.ts` (molde ya migrado, copia por prueba). Las filas se siembran con
 * SQL y las llaves foráneas apagadas solo durante la siembra (`session_replication_role = replica`): aquí importan las
 * consultas, no el resto del esquema.
 */
import { ForbiddenException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { workDateKey } from '../common/time/workday';
import { DelegacionAprobacionesService } from './delegacion-aprobaciones.service';
import { MiFirmaService } from './mi-firma.service';
import { WorkflowService } from './workflow.service';

const EMPRESA = 7;
// Ids altos para no chocar con lo que ya siembran las migraciones (roles 1-7 y 16 usuarios).
const LUIS = 9001; // dirección: respaldo de todo paso sin aprobador
const SOFIA = 9003; // dir_admin: la que cubre a Luis
const TERE = 9020; // quien pidió el gasto
const dia = (dias = 0) => workDateKey(new Date(Date.now() + dias * 86_400_000));

conBaseDesechable('«cuando no esté» de punta a punta contra Postgres real', (base) => {
  const notificaciones: Array<{ userId: number; type: string }> = [];

  async function sembrar(opciones: { solicitante?: number; duenoDelGasto?: number } = {}) {
    const solicitante = opciones.solicitante ?? TERE;
    const dueno = opciones.duenoDelGasto ?? TERE;
    await base.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
      await tx.$executeRawUnsafe(`insert into company_profile (id, "legalName", rfc, "updatedAt") values (${EMPRESA}, 'Prueba SA', 'XAXX010101000', now())`);
      await tx.$executeRawUnsafe(`insert into "Role" (id, nombre, "accesoConsoleAdmin") values (9001, 'Dirección de prueba', true), (9002, 'Administración de prueba', false)`);
      await tx.$executeRawUnsafe(`insert into "User" (id, nombre, email, "passwordHash", "roleId", "departmentId", "roleKey") values
        (${LUIS}, 'Luis', 'luis@prueba.test', 'x', 9001, 1, 'ceo'),
        (${SOFIA}, 'Sofía', 'sofia@prueba.test', 'x', 9002, 1, 'dir_admin'),
        (${TERE}, 'Tere', 'tere@prueba.test', 'x', 9002, 1, 'coord_admin')`);
      await tx.$executeRawUnsafe(`insert into user_companies ("userId", "companyId") values (${LUIS}, ${EMPRESA}), (${SOFIA}, ${EMPRESA}), (${TERE}, ${EMPRESA})`);
      await tx.$executeRawUnsafe(`insert into workflow_definitions (id, name, "entityType", "companyId", "updatedAt") values (1, 'Gasto mayor', 'EXPENSE', ${EMPRESA}, now())`);
      await tx.$executeRawUnsafe(`insert into workflow_steps (id, "workflowId", "stepNumber", name) values (1, 1, 1, 'Dirección')`);
      await tx.$executeRawUnsafe(`insert into workflow_instances (id, "workflowId", "entityId", "entityType", "startedById", "companyId") values (1, 1, 42, 'EXPENSE', ${solicitante}, ${EMPRESA})`);
      await tx.$executeRawUnsafe(`insert into workflow_approvals (id, "instanceId", "stepId") values (1, 1, 1)`);
      await tx.$executeRawUnsafe(`insert into "Expense" (id, "actividadId", "usuarioId", "montoSolicitado", "companyId", "createdById", concepto) values (42, 1, ${dueno}, 7500.50, ${EMPRESA}, ${dueno}, 'Hospedaje')`);
    });
  }

  function servicios() {
    notificaciones.length = 0;
    const aviso = {
      createNotification: jest.fn(async (n: { userId: number; type: string }) => {
        notificaciones.push({ userId: n.userId, type: n.type });
        return {};
      }),
    };
    const auth = new AuthService({} as never, {} as never);
    const delegaciones = new DelegacionAprobacionesService(base.prisma as never, aviso as never, auth);
    const workflow = new WorkflowService(base.prisma as never, aviso as never, { publishEntityLifecycle: jest.fn() } as never, delegaciones);
    return { delegaciones, workflow, firma: new MiFirmaService(base.prisma as never) };
  }
  const delegarALuisEnSofia = (d: DelegacionAprobacionesService, desde = dia(0)) =>
    d.crear({ id: LUIS }, { delegadoId: SOFIA, desde, hasta: dia(7), motivo: 'Viaje a Monterrey' }, EMPRESA);
  const aprobacion = () => base.prisma.workflowApproval.findUniqueOrThrow({ where: { id: 1 } });

  it('Sofía ve lo de Luis en su bandeja solo mientras la delegación está vigente', async () => {
    await sembrar();
    const { delegaciones, workflow } = servicios();
    expect(await workflow.listMyPending(SOFIA, EMPRESA)).toHaveLength(0);

    const d = await delegarALuisEnSofia(delegaciones);
    const [fila] = (await workflow.listMyPending(SOFIA, EMPRESA)) as any[];
    expect(fila).toMatchObject({ id: 1, delegadoDe: { id: LUIS, nombre: 'Luis', delegacionId: d.id }, resumen: { monto: 7500.5 } });
    // Luis lo sigue viendo como suyo, sin marca.
    expect(((await workflow.listMyPending(LUIS, EMPRESA)) as any[])[0].delegadoDe).toBeNull();

    await delegaciones.cancelar({ id: LUIS }, d.id, EMPRESA);
    expect(await workflow.listMyPending(SOFIA, EMPRESA)).toHaveLength(0);
  });

  it('una delegación que empieza mañana todavía no le da nada', async () => {
    await sembrar();
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones, dia(1));
    expect(await workflow.listMyPending(SOFIA, EMPRESA)).toHaveLength(0);
  });

  it('Sofía aprueba en nombre de Luis: queda quién decidió, por quién y por cuál delegación; Luis se entera; aparece en «Tu firma»', async () => {
    await sembrar();
    const { delegaciones, workflow, firma } = servicios();
    const d = await delegarALuisEnSofia(delegaciones);

    const r = await workflow.decide(1, SOFIA, 'APPROVED', 'Va', EMPRESA);
    expect(r).toEqual({ decided: true, complete: true, enNombreDe: { id: LUIS, nombre: 'Luis' } });

    expect(await aprobacion()).toMatchObject({ status: 'APPROVED', decidedById: SOFIA, enNombreDeId: LUIS, delegacionId: d.id, comments: 'Va' });
    expect(await base.prisma.workflowInstance.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ isComplete: true, isCancelled: false });
    expect(notificaciones).toContainEqual({ userId: LUIS, type: 'WORKFLOW_APPROVED' });

    const instancia: any = await workflow.getInstance(1, EMPRESA);
    expect(instancia.approvals[0].enNombreDe).toEqual({ id: LUIS, nombre: 'Luis' });

    const f = await firma.resumen(SOFIA, EMPRESA, {});
    expect(f.totales).toMatchObject({ aprobadas: 1, rechazadas: 0, montoAprobado: 7500.5, enNombreDe: 1, personasDestrabadas: 1 });
    expect(f.semanas.at(-1)).toMatchObject({ aprobadas: 1, montoAprobado: 7500.5 });
    // Luis no decidió nada: su firma no cambia.
    expect((await firma.resumen(LUIS, EMPRESA, {})).totales.aprobadas).toBe(0);
  });

  it('rechazar por delegación cierra y cancela la solicitud', async () => {
    await sembrar();
    const { delegaciones, workflow, firma } = servicios();
    await delegarALuisEnSofia(delegaciones);
    await workflow.decide(1, SOFIA, 'REJECTED', 'No procede', EMPRESA);
    expect(await aprobacion()).toMatchObject({ status: 'REJECTED', enNombreDeId: LUIS });
    expect(await base.prisma.workflowInstance.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ isCancelled: true });
    expect((await firma.resumen(SOFIA, EMPRESA, {})).totales).toMatchObject({ rechazadas: 1, montoRechazado: 7500.5 });
  });

  it('sin delegación, Sofía no puede aprobar lo de Luis (403) y no se escribe nada', async () => {
    await sembrar();
    const { workflow } = servicios();
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await aprobacion()).toMatchObject({ status: 'PENDING', decidedById: null, enNombreDeId: null });
  });

  it('con la delegación cancelada, tampoco', async () => {
    await sembrar();
    const { delegaciones, workflow } = servicios();
    const d = await delegarALuisEnSofia(delegaciones);
    await delegaciones.cancelar({ id: SOFIA }, d.id, EMPRESA);
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await aprobacion()).toMatchObject({ status: 'PENDING' });
  });

  it('nadie aprueba lo suyo: lo que Sofía misma pidió no lo aprueba por delegación', async () => {
    await sembrar({ solicitante: SOFIA, duenoDelGasto: SOFIA });
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones);
    expect(await workflow.listMyPending(SOFIA, EMPRESA)).toHaveLength(0);
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No puedes aprobar lo que tú mismo solicitaste.');
    expect(await aprobacion()).toMatchObject({ status: 'PENDING' });
  });

  it('nadie aprueba lo suyo: un gasto de Sofía aunque otra persona haya iniciado el flujo', async () => {
    await sembrar({ solicitante: TERE, duenoDelGasto: SOFIA });
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones);
    expect(await workflow.listMyPending(SOFIA, EMPRESA)).toHaveLength(0);
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('tampoco lo que Luis mismo pidió', async () => {
    await sembrar({ solicitante: LUIS, duenoDelGasto: LUIS });
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones);
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, EMPRESA)).rejects.toThrow(/en nombre de Luis/);
  });

  it('otra empresa no ve ni decide nada', async () => {
    await sembrar();
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones);
    await expect(workflow.listMyPending(SOFIA, 99)).resolves.toEqual([]);
    await expect(workflow.decide(1, SOFIA, 'APPROVED', undefined, 99)).rejects.toBeDefined();
    expect(await aprobacion()).toMatchObject({ status: 'PENDING' });
  });

  it('Luis y Sofía deciden a la vez: gana una sola decisión', async () => {
    await sembrar();
    const { delegaciones, workflow } = servicios();
    await delegarALuisEnSofia(delegaciones);
    const rs = await Promise.allSettled([
      workflow.decide(1, LUIS, 'APPROVED', 'Luis', EMPRESA),
      workflow.decide(1, SOFIA, 'REJECTED', 'Sofía', EMPRESA),
    ]);
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const a = await aprobacion();
    expect(['APPROVED', 'REJECTED']).toContain(a.status);
    expect(a.decidedById).toBe(a.status === 'APPROVED' ? LUIS : SOFIA);
    expect(a.enNombreDeId).toBe(a.status === 'APPROVED' ? null : LUIS);
  });
});
