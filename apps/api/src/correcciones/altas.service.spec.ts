import { Prisma } from '@prisma/client';
import { armarDecisiones, CUBRE } from '../me/decisiones.service.js';
import { deAltas, deCorrecciones } from '../me/decisiones-extra.js';
import { alDiaDeHoy, AltasService, loQueFalta } from './altas.service.js';
import { CorreccionesService } from './correcciones.service.js';

/** «Solicitar» de Asignar con IA, de ida y vuelta. Nombres inventados. */
const persona = (id: number, nombre: string, roleKey: string, managerId: number | null) => ({ id, nombre, email: `p${id}@ejemplo.mx`, roleKey, managerId, puesto: null });
const GENTE = [persona(1, 'Dora Directora', 'ceo', null), persona(8, 'Coral Campo', 'coord_operaciones', 1), persona(64, 'Gil Cuadrilla', 'ing_campo', 8)];
const actor = (id: number) => ({ ...GENTE.find((g) => g.id === id)!, isSuperAdmin: false, permissions: [] });
const actividad = (x: Record<string, unknown> = {}) => ({
  titulo: 'Instalar cámaras', prioridad: 'Media', coreKind: 'proyecto', tipoClave: 'proyectos.instalacion', responsableId: 64, creadoPorId: 64,
  clienteNuevo: 'Hotel Miranda', proyectoNuevo: 'Cámaras — Hotel Miranda', ...x,
});

function montar() {
  const filas: any[] = [];
  const casa = (f: any, w: any) => Object.entries(w).every(([k, v]) => f[k] === v);
  const prisma: any = {
    user: { findMany: jest.fn(async () => GENTE), count: jest.fn(async ({ where }: any) => GENTE.filter((g) => g.managerId === where.managerId).length) },
    solicitudCorreccion: {
      create: jest.fn(async ({ data }: any) => {
        if (filas.some((f) => f.estado === 'PENDIENTE' && casa(f, { personaId: data.personaId, modulo: data.modulo, registro: data.registro, clave: data.clave })))
          throw new Prisma.PrismaClientKnownRequestError('repetida', { code: 'P2002', clientVersion: 'x' });
        const f = { id: filas.length + 1, estado: 'PENDIENTE', createdAt: new Date(), ...data };
        filas.push(f);
        return { ...f };
      }),
      findFirst: jest.fn(async ({ where }: any) => { const f = filas.find((x) => casa(x, where)); return f ? { ...f } : null; }),
      updateMany: jest.fn(async ({ where, data }: any) => { const f = filas.filter((x) => casa(x, where)); f.forEach((x) => Object.assign(x, data)); return { count: f.length }; }),
    },
  };
  const avisos: any[] = [];
  const propuesta: any = { resolver: jest.fn(async (d: any) => d) };
  const actividades: any = { create: jest.fn(async () => ({ id: 900 })) };
  const equipo = { addMember: jest.fn(async () => ({})) };
  const campos = { definirCampos: jest.fn(async () => ({})) };
  const herramientas = { definirRequisitos: jest.fn(async () => ({})) };
  const servicios: Record<string, unknown> = {
    UsersService: { findAssignableUsers: async () => [{ id: 64 }, { id: 65 }] },
    ActivityTeamService: equipo, ActivityEvidenceFieldsService: campos, ActivityToolsService: herramientas,
  };
  const altas = new AltasService(prisma, propuesta, actividades, { get: (c: { name: string }) => servicios[c.name] } as any);
  const nada: any = { modulo: 'x' };
  const s = new CorreccionesService(prisma, { createNotification: async (a: any) => { avisos.push(a); } } as any, nada, nada, nada, nada, nada, nada, nada, nada, nada, nada, nada, nada, altas);
  return { s, filas, avisos, propuesta, actividades, equipo, campos, herramientas };
}

describe('solicitar un cliente o un proyecto nuevo', () => {
  it('le llega a quien lleva Proyectos, con aviso', async () => {
    const { s, filas, avisos } = montar();
    const r = await s.pedirAlta({ actividades: [actividad()] }, actor(64), 1);
    expect(r).toMatchObject({ estado: 'pedida', mensaje: expect.stringContaining('Coral Campo') });
    expect(filas[0]).toMatchObject({ modulo: 'alta', clave: 'cliente', decidenIds: [8], titulo: 'Crear el cliente «Hotel Miranda» y su proyecto «Cámaras — Hotel Miranda»' });
    expect(filas[0].registro.length).toBeLessThanOrEqual(40);
    expect(avisos).toEqual([expect.objectContaining({ userId: 8, title: 'Gil solicita un cliente nuevo', priority: 'high' })]);
  });

  it('un doble toque no la repite; otra actividad del mismo cliente se junta', async () => {
    const { s, filas, avisos } = montar();
    await s.pedirAlta({ actividades: [actividad()] }, actor(64), 1);
    expect((await s.pedirAlta({ actividades: [actividad()] }, actor(64), 1)).mensaje).toMatch(/^Ya se lo pediste/);
    await s.pedirAlta({ actividades: [actividad({ titulo: 'Tender cable' })] }, actor(64), 1);
    expect(filas).toHaveLength(1);
    expect(filas[0].datos.actividades).toHaveLength(2);
    expect(avisos).toHaveLength(1);
  });

  it('al aprobarla crea y asigna con los permisos de quien aprueba, y le avisa a quien la pidió', async () => {
    const { s, filas, avisos, propuesta, actividades } = montar();
    await s.pedirAlta({ actividades: [actividad(), actividad({ titulo: 'Tender cable' })] }, actor(64), 1);
    const r = await s.decidir(1, { aprobar: true }, actor(8), 1);
    expect(r).toMatchObject({ estado: 'aplicada', mensaje: expect.stringMatching(/se asignaron 2 actividades/) });
    expect(propuesta.resolver).toHaveBeenCalledWith(expect.objectContaining({ clienteNuevo: 'Hotel Miranda', creadoPorId: 8 }), expect.objectContaining({ id: 8 }), 1);
    expect(actividades.create).toHaveBeenCalledTimes(2);
    expect(filas[0].estado).toBe('APLICADA');
    expect(avisos[1]).toMatchObject({ userId: 64, title: 'Coral contestó tu solicitud' });
  });

  it('al aprobarla quedan también el equipo, los puntos de foto y las herramientas', async () => {
    const { s, equipo, campos, herramientas, actividades } = montar();
    const extras = {
      equipo: [{ userId: 64, rol: 'LEAD', horasPlan: 5 }, { userId: 65, rol: 'JEFE' }, { userId: 0 }],
      campos: [{ nombre: 'Cámara 1', momentos: ['ANTES', 'DESPUES'] }],
      herramientas: [{ descripcion: 'Escalera', cantidad: 2 }, { descripcion: ' ' }],
    };
    await s.pedirAlta({ actividades: [actividad()], extras: [extras] }, actor(64), 1);
    // Que falle el equipo no tira la actividad ni lo demás.
    equipo.addMember.mockRejectedValueOnce(new Error('sin red'));
    await expect(s.decidir(1, { aprobar: true }, actor(8), 1)).resolves.toMatchObject({ estado: 'aplicada' });
    expect(actividades.create).toHaveBeenCalledTimes(1);
    expect(equipo.addMember).toHaveBeenNthCalledWith(1, 900, { userId: 64, rol: 'LEAD', horasPlan: 5 }, 1, 8);
    expect(equipo.addMember).toHaveBeenNthCalledWith(2, 900, { userId: 65, rol: 'TECNICO' }, 1, 8);
    expect(equipo.addMember).toHaveBeenCalledTimes(2);
    expect(campos.definirCampos).toHaveBeenCalledWith(900, extras.campos, 1);
    expect(herramientas.definirRequisitos).toHaveBeenCalledWith(900, expect.objectContaining({ requisitos: [{ descripcion: 'Escalera', cantidad: 2 }] }), 1);
    await expect(s.pedirAlta({ actividades: [actividad({ clienteNuevo: 'Otro Hotel' })], extras: [{ equipo: [{ userId: 1 }] }] }, actor(64), 1)).rejects.toThrow('tu gente');
  });

  it('si falla a la mitad sigue pendiente y al reintentar no repite lo hecho', async () => {
    const { s, filas, actividades } = montar();
    await s.pedirAlta({ actividades: [actividad(), actividad({ titulo: 'Tender cable' })] }, actor(64), 1);
    actividades.create.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error('sin red'));
    await expect(s.decidir(1, { aprobar: true }, actor(8), 1)).rejects.toThrow('sin red');
    expect(filas[0]).toMatchObject({ estado: 'PENDIENTE', datos: { hechas: 1 } });
    await s.decidir(1, { aprobar: true }, actor(8), 1);
    expect(actividades.create).toHaveBeenCalledTimes(3);
  });

  it('rechazarla dice por qué; quien la pidió no la decide', async () => {
    const { s, avisos, actividades } = montar();
    await s.pedirAlta({ actividades: [actividad()] }, actor(64), 1);
    await expect(s.decidir(1, { aprobar: true }, actor(64), 1)).rejects.toThrow('no te toca');
    await s.decidir(1, { aprobar: false, nota: 'Ya está como Miranda Hoteles' }, actor(8), 1);
    expect(avisos[1].message).toContain('No se creó: Ya está como Miranda Hoteles');
    expect(actividades.create).not.toHaveBeenCalled();
  });

  it('no pasa lo que no se podría crear', async () => {
    const { s } = montar();
    await expect(s.pedirAlta({ actividades: [] }, actor(64), 1)).rejects.toThrow('ninguna actividad');
    await expect(s.pedirAlta({ actividades: [actividad({ inventado: 1 })] }, actor(64), 1)).rejects.toThrow();
    await expect(s.pedirAlta({ actividades: [actividad({ responsableId: 1 })] }, actor(64), 1)).rejects.toThrow('tu gente');
    await expect(s.pedirAlta({ actividades: [actividad()] }, actor(8), 1)).rejects.toThrow('Tú puedes crearlo');
    await expect(s.pedirAlta({ actividades: [actividad(), actividad({ clienteNuevo: 'Otro' })] }, actor(64), 1)).rejects.toThrow('por separado');
  });

  it('sale en «Te toca decidir» en su propio grupo', () => {
    const fila = { id: 3, modulo: 'alta', titulo: 'Crear el cliente «X»', motivo: 'Instalar', datos: { actividades: [1, 2] }, createdAt: new Date() };
    const r = armarDecisiones({ actor: actor(8), gastos: [], vehiculos: [], herramientas: [], cotizaciones: [], extras: [deAltas([fila]), deCorrecciones([fila])] });
    expect(r.grupos).toEqual([expect.objectContaining({ clave: 'altas', accion: 'Crear y asignar', cantidad: 1 })]);
    expect(CUBRE).toContain('altas');
  });

  it('si el día ya pasó se recorre a hoy con su misma duración', () => {
    const r = alDiaDeHoy({ fechaInicio: '2026-12-20T15:00:00.000Z', fechaMaxima: '2026-12-21T00:00:00.000Z', periodoInicio: '2026-12-20', periodoFin: '2026-12-22' }, new Date('2026-12-27T18:00:00Z'));
    expect(r).toEqual({ fechaInicio: '2026-12-27T15:00:00.000Z', fechaMaxima: '2026-12-28T00:00:00.000Z', periodoInicio: '2026-12-27', periodoFin: '2026-12-29' });
    const futura = { fechaInicio: '2026-12-30T15:00:00.000Z' };
    expect(alDiaDeHoy(futura, new Date('2026-12-27T18:00:00Z'))).toBe(futura);
    expect(loQueFalta({ clienteNuevo: null, proyectoNuevo: 'Y' })).toBe('el proyecto «Y»');
  });
});
