import { DesempenoService } from './desempeno.service';

const EMPRESA = 2;
const dia = (hora: string) => new Date(`2026-12-14T${hora}:00-06:00`);

type Asignacion = { userId: number; horasPlan: number | null; inicioRealAt: Date | null; finRealAt: Date | null; activity: Record<string, unknown> };

function armar(opciones: { usuarios: Array<Record<string, unknown>>; asignaciones: Asignacion[]; parametros?: Record<string, unknown> | 'falla' }) {
  const prisma = {
    user: {
      findMany: jest.fn(async () => opciones.usuarios),
      findFirst: jest.fn(async ({ where }: { where: { id: number } }) => opciones.usuarios.find((u) => u.id === where.id) ?? null),
    },
    activityAssignee: {
      findMany: jest.fn(async ({ where }: { where: { userId: { in: number[] } } }) =>
        opciones.asignaciones.filter((a) => where.userId.in.includes(a.userId)),
      ),
    },
    activityWorkSession: { findMany: jest.fn(async () => []) },
  };
  const parametros =
    opciones.parametros === undefined
      ? undefined
      : {
          desempenoRanking: jest.fn(async () => {
            if (opciones.parametros === 'falla') throw new Error('sin base');
            return opciones.parametros;
          }),
        };
  return { servicio: new DesempenoService(prisma as never, parametros as never), prisma };
}

const persona = (id: number, nombre: string, roleKey: string) => ({ id, nombre, email: `${id}@demo.invalid`, roleKey, puesto: null, avatarUrl: null });

let folio = 0;
const actividad = (userId: number, planH: number, realMin: number | null, extra: Record<string, unknown> = {}): Asignacion => ({
  userId,
  horasPlan: planH,
  inicioRealAt: dia('09:00'),
  finRealAt: realMin == null ? null : new Date(dia('09:00').getTime() + realMin * 60_000),
  activity: {
    id: ++folio, anNumber: `AN-${folio}`, titulo: 'Instalar cámara', estatus: 'Finalizada', periodoInicio: null,
    fechaInicio: dia('09:00'), fechaAsignacion: dia('08:00'), fechaFinalizacion: null, tiempoEstimadoMin: planH * 60, estandarCambiadoMotivo: null,
    ...extra,
  },
});

const SEMANA = { desde: '2026-12-14', hasta: '2026-12-20' };
const CAMPO = [persona(10, 'Ana', 'ing_campo'), persona(11, 'Beto', 'ing_soporte'), persona(12, 'Caro', 'administrativo')];

describe('DesempenoService', () => {
  it('cada quien ve el ranking de su rango y no puede pedir el otro', async () => {
    const { servicio } = armar({ usuarios: CAMPO, asignaciones: [] });
    const r = await servicio.ranking({ id: 10, roleKey: 'ing_campo' }, EMPRESA, SEMANA);
    expect(r.grupo).toBe('campo');
    expect(r.grupos.map((g) => g.id)).toEqual(['campo']);
    expect(r.filas.map((f) => f.persona.nombre).sort()).toEqual(['Ana', 'Beto']);
    expect(r.filas.find((f) => f.persona.id === 10)?.soyYo).toBe(true);
    await expect(servicio.ranking({ id: 10, roleKey: 'ing_campo' }, EMPRESA, { ...SEMANA, grupo: 'mandos' })).rejects.toThrow('tu rango');
    await expect(servicio.detalle({ id: 10, roleKey: 'ing_campo' }, EMPRESA, 12, SEMANA)).rejects.toThrow('tu rango');
  });

  it('dirección ve los dos rangos', async () => {
    const { servicio } = armar({ usuarios: CAMPO, asignaciones: [] });
    const r = await servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, { ...SEMANA, grupo: 'mandos' });
    expect(r.grupos.map((g) => g.id)).toEqual(['campo', 'mandos']);
    expect(r.filas.map((f) => f.persona.nombre)).toEqual(['Caro']);
  });

  it('las reglas de Parámetros mandan: holgura, mínimo y quién es de campo', async () => {
    const asignaciones = [actividad(10, 2, 132), actividad(12, 2, 120)];
    const fabrica = armar({ usuarios: CAMPO, asignaciones });
    const r1 = await fabrica.servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    expect(r1.minimoMedidas).toBe(3);
    expect(r1.holguraPct).toBe(10);
    expect(r1.filas.find((f) => f.persona.id === 10)?.lugar).toBeNull();

    const ajustado = armar({
      usuarios: CAMPO,
      asignaciones,
      parametros: { holguraPct: 5, minimoMedidas: 1, castigoNoCumplida: 2, tope: 3, rolesCampo: ['ing_campo', 'administrativo'] },
    });
    const r2 = await ajustado.servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    expect(r2.minimoMedidas).toBe(1);
    expect(r2.holguraPct).toBe(5);
    expect(r2.comoSeCalcula.join(' ')).toContain('5 %');
    // Caro (administrativo) ahora compite en campo y va primero: hizo justo el plan; Ana tardó 10 % más (bajo con 5 %).
    expect(r2.filas.map((f) => [f.persona.nombre, f.lugar, f.resumen.nivel])).toEqual([
      ['Caro', 1, 'EN_TIEMPO'],
      ['Ana', 2, 'BAJO'],
    ]);
  });

  it('si Parámetros no se puede leer, el ranking sale con las reglas de fábrica', async () => {
    const { servicio } = armar({ usuarios: CAMPO, asignaciones: [], parametros: 'falla' });
    const r = await servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    expect(r.minimoMedidas).toBe(3);
  });

  it('un reloj que quedó abierto se corta en el cierre de la actividad, no sigue hasta hoy', async () => {
    const abierta = actividad(10, 2, null, { fechaFinalizacion: dia('11:30') });
    const { servicio } = armar({ usuarios: CAMPO, asignaciones: [abierta] });
    const d = await servicio.detalle({ id: 10, roleKey: 'ing_campo' }, EMPRESA, 10, SEMANA);
    expect(d.actividades[0].realMin).toBe(150);
    expect(d.actividades[0].resultado).toBe('BAJO');
  });

  it('el periodo no pasa de tres meses ni va al revés', () => {
    const { servicio } = armar({ usuarios: [], asignaciones: [] });
    expect(() => servicio.rango('2026-01-01', '2026-06-01')).toThrow('tres meses');
    expect(() => servicio.rango('2026-12-10', '2026-12-01')).toThrow('anterior');
    expect(servicio.rango('2026-12-14')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' });
  });
});

describe('DesempenoService · teléfono de la persona', () => {
  const conTelefono = [
    { ...persona(10, 'Ana', 'ing_campo'), perfil: { telefono: ' 222 111 0010 ' } },
    { ...persona(11, 'Beto', 'ing_soporte'), perfil: { telefono: '222 111 0011' } },
    { ...persona(13, 'Dani', 'ing_campo'), perfil: null },
  ];
  const telefonos = (r: { filas: Array<{ persona: { id: number; telefono: string | null } }> }) =>
    Object.fromEntries(r.filas.map((f) => [f.persona.id, f.persona.telefono]));

  it('pide el teléfono del perfil a la base (una consulta, no una por persona)', async () => {
    const { servicio, prisma } = armar({ usuarios: conTelefono, asignaciones: [] });
    await servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect((prisma.user.findMany.mock.calls[0] as unknown as [{ select: Record<string, unknown> }])[0].select['perfil']).toEqual({ select: { telefono: true } });
  });

  it('dirección y RH ven el teléfono de todos en el ranking (recortado), y null de quien no lo capturó', async () => {
    for (const viewer of [{ id: 1, roleKey: 'ceo' }, { id: 2, roleKey: 'rh' }]) {
      const { servicio } = armar({ usuarios: conTelefono, asignaciones: [] });
      expect(telefonos(await servicio.ranking(viewer, EMPRESA, SEMANA))).toEqual({ 10: '222 111 0010', 11: '222 111 0011', 13: null });
    }
  });

  it('un compañero del mismo rango ve el ranking pero solo el teléfono propio: el de los demás va null', async () => {
    const { servicio } = armar({ usuarios: conTelefono, asignaciones: [] });
    const r = await servicio.ranking({ id: 10, roleKey: 'ing_campo' }, EMPRESA, SEMANA);
    expect(telefonos(r)).toEqual({ 10: '222 111 0010', 11: null, 13: null });
    // Y el número de otros no viaja en ninguna parte de la respuesta.
    expect(JSON.stringify(r)).not.toContain('0011');
  });

  it('el detalle de una persona: dirección lo ve; ella misma también; un compañero no', async () => {
    const dir = armar({ usuarios: conTelefono, asignaciones: [] });
    expect((await dir.servicio.detalle({ id: 1, roleKey: 'ceo' }, EMPRESA, 11, SEMANA)).persona.telefono).toBe('222 111 0011');
    const yo = armar({ usuarios: conTelefono, asignaciones: [] });
    expect((await yo.servicio.detalle({ id: 10, roleKey: 'ing_campo' }, EMPRESA, 10, SEMANA)).persona.telefono).toBe('222 111 0010');
    const par = armar({ usuarios: conTelefono, asignaciones: [] });
    expect((await par.servicio.detalle({ id: 10, roleKey: 'ing_campo' }, EMPRESA, 11, SEMANA)).persona.telefono).toBeNull();
  });
});

