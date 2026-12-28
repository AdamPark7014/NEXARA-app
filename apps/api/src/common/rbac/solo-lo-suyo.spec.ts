import { AuthService } from '../../auth/auth.service';
import { puedeDejarActividadA } from '../../activities/asignacion-departamento';
import { puedeGestionarActividades } from '../../activities/puede-gestionar';
import { ligaEntreTodas, exigirActividad } from '../../asignaciones/acceso-asignar';
import { AsignacionesService } from '../../asignaciones/asignaciones.service';
import { puedeAsignarA } from '../../me/equipo-alcance';
import { cadenasDeMando, reglaDeRevision, revisaTodo } from '../../me/revision-evidencias';
import { OperativoService } from '../../operativo/operativo.service';
import { puedeIntegrarAlEquipo } from '../../projects/proyecto-equipo-alcance';
import { PERMISSIONS } from '../permissions';
import { VisibilidadService } from '../visibilidad/visibilidad.service';
import { sinEvidenciaAjena, soloSusTareas } from './solo-lo-suyo';

/** Adam, 28-12-2026: Lizeth no ve evidencias; Lizeth, ventas y finanzas solo ven y agregan sus propias tareas. */
const YO = 9;
const DE_OFICINA = ['coord_admin', 'administrativo', 'coord_ventas', 'vendedor'];
const quien = (roleKey: string, extra = {}) => ({ id: YO, email: 'alguien@ejemplo.test', roleKey, permissions: [PERMISSIONS.ACTIVITIES_MANAGE], ...extra });
const gente = [
  { id: 1, email: 'jefe@ejemplo.test', managerId: null },
  { id: YO, email: 'alguien@ejemplo.test', managerId: 1 },
  { id: 20, email: 'campo@ejemplo.test', managerId: YO },
];

describe('Solo sus tareas', () => {
  it.each(DE_OFICINA)('%s no le asigna a nadie, ni a su gente ni a su departamento', (rol) => {
    expect(soloSusTareas(quien(rol))).toBe(true);
    expect(puedeGestionarActividades(quien(rol))).toBe(false);
    expect(puedeAsignarA(quien(rol), gente, 20)).toBe(false);
    const actor = { ...quien(rol), departmentId: 2 };
    expect(puedeDejarActividadA(actor, { ...gente[2]!, departmentId: 2 }, gente)).toBe(false);
    expect(puedeDejarActividadA(actor, { ...gente[1]!, departmentId: 2 }, gente)).toBe(true);
  });

  it('dirección, operaciones, obra, soporte y RH siguen igual', () => {
    for (const rol of ['ceo', 'dir_operaciones', 'coord_operaciones', 'arquitecto', 'enc_soporte', 'rh']) {
      expect(soloSusTareas(quien(rol))).toBe(false);
      expect(puedeGestionarActividades(quien(rol))).toBe(true);
    }
    expect(soloSusTareas(quien('coord_admin', { isSuperAdmin: true }))).toBe(false);
  });

  it('armar el equipo de un proyecto no cambia', () => {
    expect(puedeIntegrarAlEquipo(quien('coord_admin'), gente, 1)).toBe(true);
  });

  const operativo = () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const create = jest.fn().mockResolvedValue({ id: 1, anNumber: 'AN-1' });
    const prisma = { activity: { findMany, count }, clienteFinal: { count }, salesLead: { count }, user: { findFirst: jest.fn().mockResolvedValue({ id: YO }) } };
    return { s: new OperativoService(prisma as never, { create } as never), findMany, count, create };
  };

  it.each(DE_OFICINA)('%s solo lista y cuenta las suyas, aunque pida las de otra persona', async (rol) => {
    const { s, findMany, count } = operativo();
    await s.actividades(quien(rol), 1, { tipo: 'tarea', responsableId: 20 });
    expect(findMany.mock.calls[0][0].where.responsableId).toBe(YO);
    await s.resumen(1, quien(rol));
    expect(count.mock.calls[0][0].where.responsableId).toBe(YO);
  });

  it('operaciones sigue viendo todas', async () => {
    const { s, findMany } = operativo();
    await s.actividades(quien('coord_operaciones'), 1, { tipo: 'tarea' });
    expect(findMany.mock.calls[0][0].where.responsableId).toBeUndefined();
  });

  it.each(DE_OFICINA)('%s agrega una suya y no la de otra persona', async (rol) => {
    const { s, create } = operativo();
    await expect(s.crearActividad(quien(rol), 1, { tipo: 'tarea', titulo: 'Ordenar facturas', responsableId: 20 })).rejects.toThrow(/Solo puedes/);
    expect(create).not.toHaveBeenCalled();
    await s.crearActividad(quien(rol), 1, { tipo: 'tarea', titulo: 'Ordenar facturas' });
    expect(create.mock.calls[0][0]).toMatchObject({ responsableId: YO, creadoPorId: YO });
  });
});

describe('Lizeth no ve evidencias ajenas', () => {
  const liz = quien('coord_admin', { permissions: [PERMISSIONS.EVIDENCES_REVIEW] });

  it('no recibe el permiso de revisar, y conserva ver y subir la suya', () => {
    const p = new AuthService({} as any, {} as any).resolveUserPermissions({ email: 'alguien@ejemplo.test', roleKey: 'coord_admin' } as any, false);
    expect(p).not.toContain(PERMISSIONS.EVIDENCES_REVIEW);
    expect(p).toEqual(expect.arrayContaining([PERMISSIONS.EVIDENCES_VIEW, PERMISSIONS.EVIDENCES_CREATE, PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VEHICLES_REVIEW]));
  });

  it('no revisa ni siendo responsable o jefa', () => {
    expect(sinEvidenciaAjena(liz)).toBe(true);
    expect(revisaTodo(liz)).toBe(false);
    const t = new Date('2026-12-28T15:00:00Z');
    const m = { userId: 20, rol: 'TECNICO', asignadoAt: t, retiradoAt: null };
    const base = { viewerId: YO, todo: false, esResponsable: true, despacho: false, cadena: [m], jefesDe: cadenasDeMando(gente, [20]) };
    expect(reglaDeRevision(base).puedeRevisar(m)).toBe(true);
    expect(reglaDeRevision({ ...base, soloLaSuya: true }).puedeRevisar(m)).toBe(false);
  });

  it('en cualquier actividad solo se le manda la evidencia que ella subió', async () => {
    const v = new VisibilidadService({} as never);
    expect(await v.autoresVisibles(liz as never, 1)).toEqual([YO]);
    expect(await v.puedeVerAutor(liz as never, 20, 1)).toBe(false);
    expect(await v.puedeVerAutor(liz as never, YO, 1)).toBe(true);
  });

  it('ventas y finanzas no cambian en evidencias', () => {
    expect(sinEvidenciaAjena(quien('administrativo'))).toBe(false);
  });
});

describe('Ligar un viático o un vehículo a su actividad', () => {
  it.each(DE_OFICINA)('%s busca entre todas; un técnico elige entre las suyas', (rol) => {
    expect(ligaEntreTodas(quien(rol))).toBe(true);
    expect(ligaEntreTodas(quien('ing_campo', { permissions: [] }))).toBe(false);
  });

  it('manda solo lo que sirve para reconocerla', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 7, anNumber: 'AN-7', titulo: 'Montar cámaras', estatus: 'Finalizada', fechaMaxima: null, projectId: 3, project: { title: 'Torre Sur' }, client: null, clienteFinal: null, responsable: { nombre: 'Pablo Nieto' } },
    ]);
    const s = new AsignacionesService({ activity: { findMany } } as never);
    expect(await s.buscarParaLigar(1, { buscar: 'torre pablo', terminadas: '1' })).toEqual([
      { id: 7, folio: 'AN-7', titulo: 'Montar cámaras', fecha: null, de: 'Torre Sur', proyectoId: 3, responsable: 'Pablo Nieto', terminada: true },
    ]);
    const { where, select } = findMany.mock.calls[0][0];
    expect(where).toMatchObject({ companyId: 1, deletedAt: null });
    expect(where.AND).toHaveLength(3);
    expect(Object.keys(select)).not.toContain('activityEvidences');
    // Un técnico, con el mismo buscador, solo entre las suyas.
    await s.buscarParaLigar(1, {}, 20);
    expect(JSON.stringify(findMany.mock.calls[1][0].where.AND)).toContain('"responsableId":20');
  });

  it('lo que se asigna lleva actividad', () => {
    expect(() => exigirActividad(null, [])).toThrow(/Elige la actividad/);
    expect(() => exigirActividad([7])).not.toThrow();
    expect(() => exigirActividad(undefined, [7, 8])).not.toThrow();
  });
});
