import { DesempenoService } from './desempeno.service';

const EMPRESA = 2;
const dia = (hora: string) => new Date(`2026-12-14T${hora}:00-06:00`);

type Asignacion = { userId: number; horasPlan: number | null; inicioRealAt: Date | null; finRealAt: Date | null; activity: Record<string, unknown> };

function armar(opciones: {
  usuarios: Array<Record<string, unknown>>;
  asignaciones: Asignacion[];
  parametros?: Record<string, unknown> | 'falla';
  /** Aplica el periodo de la consulta (por `fechaInicio` de la actividad), como lo haría la base. */
  filtrarPorFecha?: boolean;
  herramientas?: Array<Record<string, unknown>>;
}) {
  type DondeAsignacion = { userId: { in: number[] }; activity: { OR: Array<{ fechaInicio?: { gte: Date; lte: Date } }> } };
  const prisma = {
    user: {
      findMany: jest.fn(async () => opciones.usuarios),
      findFirst: jest.fn(async ({ where }: { where: { id: number } }) => opciones.usuarios.find((u) => u.id === where.id) ?? null),
    },
    activityAssignee: {
      findMany: jest.fn(async ({ where }: { where: DondeAsignacion }) =>
        opciones.asignaciones.filter((a) => {
          if (!where.userId.in.includes(a.userId)) return false;
          if (!opciones.filtrarPorFecha) return true;
          const periodo = where.activity.OR[1]?.fechaInicio;
          const inicio = a.activity['fechaInicio'] as Date;
          return !periodo || (inicio >= periodo.gte && inicio <= periodo.lte);
        }),
      ),
    },
    activityWorkSession: { findMany: jest.fn(async () => []) },
    toolRequest: { findMany: jest.fn(async () => opciones.herramientas ?? []) },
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


describe('DesempenoService · en tiempo y forma, y quién ve qué', () => {
  const conJefe = (p: ReturnType<typeof persona>, managerId: number | null) => ({ ...p, managerId });
  // Luis (operaciones) tiene a todos; David, a Ana. Beto no cuelga de David.
  const GENTE = [
    conJefe(persona(7, 'Luis', 'dir_operaciones'), 1),
    conJefe(persona(8, 'David', 'coord_operaciones'), 7),
    conJefe(persona(10, 'Ana', 'ing_campo'), 8),
    conJefe(persona(11, 'Beto', 'ing_soporte'), 7),
    conJefe(persona(12, 'Caro', 'administrativo'), 7),
  ];
  const ev = (userId: number, x: Record<string, unknown> = {}) => ({
    activityEvidences: [{ userId, status: 'COMPLETED', completedAt: dia('11:00'), reviewStatus: 'APPROVED', eficienciaScore: 5, ...x }],
  });
  const asignaciones = [
    actividad(10, 1, 60, ev(10)),
    actividad(10, 1, 60, ev(10, { completedAt: null, status: 'EVIDENCE_PHOTOS', reviewStatus: 'PENDING', eficienciaScore: null })),
    actividad(10, 1, 60, { estatus: 'No cumplida', nonCompliances: [{ origen: 'CIERRE_JORNADA', causa: 'SIN_ENTREGA' }] }),
    actividad(11, 1, 60, ev(11, { eficienciaScore: 3 })),
  ];

  it('resume lo cumplido, la evidencia y las estrellas; lo de un compañero va sin estrellas', async () => {
    const { servicio } = armar({ usuarios: GENTE, asignaciones });
    const dir = await servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    const ana = dir.filas.find((f) => f.persona.id === 10)!;
    expect(ana.forma).toEqual({ total: 3, hechas: 2, enForma: 1, enFormaPct: 33, evidenciaPct: 50, estrellas: 5, calificadas: 1, noCumplidas: 1 });
    expect(dir.equipoForma).toMatchObject({ total: 4, enFormaPct: 50, estrellas: 4, noCumplidas: 1 });
    const par = await servicio.ranking({ id: 11, roleKey: 'ing_soporte' }, EMPRESA, SEMANA);
    expect(par.filas.find((f) => f.persona.id === 10)).toMatchObject({ veDetalle: false, forma: { enFormaPct: 33, estrellas: null } });
    expect(par.filas.find((f) => f.persona.id === 11)).toMatchObject({ veDetalle: true, forma: { estrellas: 3 } });
    expect(par.equipoForma.estrellas).toBeNull();
  });

  it('un jefe ve a su gente aunque compita en otro rango: Luis a todos, David solo a la suya', async () => {
    const { servicio } = armar({ usuarios: GENTE, asignaciones });
    const luis = await servicio.ranking({ id: 7, roleKey: 'dir_operaciones' }, EMPRESA, { ...SEMANA, grupo: 'campo' });
    expect(luis.grupos.map((g) => g.id)).toEqual(['campo', 'mandos']);
    expect(luis.filas.map((f) => f.persona.nombre).sort()).toEqual(['Ana', 'Beto']);
    const david = await servicio.ranking({ id: 8, roleKey: 'coord_operaciones' }, EMPRESA, { ...SEMANA, grupo: 'campo' });
    expect(david).toMatchObject({ soloMiGente: true, equipoForma: { total: 3 } });
    expect(david.filas.map((f) => f.persona.nombre)).toEqual(['Ana']);
    expect(JSON.stringify(david)).not.toContain('Beto');
    // Sin pedir grupo, cada quien abre en el suyo.
    expect((await servicio.ranking({ id: 8, roleKey: 'coord_operaciones' }, EMPRESA, SEMANA)).grupo).toBe('mandos');
    await expect(servicio.detalle({ id: 8, roleKey: 'coord_operaciones' }, EMPRESA, 11, SEMANA)).rejects.toThrow('tu rango');
  });

  it('el cambio compara contra el periodo anterior y pide el mínimo en los dos', async () => {
    const lunes = (d: string) => ({ fechaInicio: new Date(`${d}T09:00:00-06:00`) });
    const tres = (userId: number, min: number, d: string) => Array.from({ length: 3 }, () => actividad(userId, 1, min, lunes(d)));
    const { servicio } = armar({
      usuarios: GENTE,
      filtrarPorFecha: true,
      asignaciones: [...tres(10, 50, '2026-12-14'), ...tres(10, 60, '2026-12-07'), ...tres(11, 60, '2026-12-14')],
    });
    const r = await servicio.ranking({ id: 1, roleKey: 'ceo' }, EMPRESA, SEMANA);
    expect(r.filas.map((f) => [f.persona.nombre, f.cambio])).toEqual([['Ana', 20], ['Beto', null]]);
  });

  it('la ficha dice qué bajó la semana a su jefe y a ella; a un compañero solo le llega el resultado', async () => {
    const herramientas = [
      { id: 1, toolName: 'Rotomartillo', expectedReturnDate: new Date('2026-12-15T18:00:00Z'), returnDate: new Date('2026-12-17T18:00:00Z') },
      { id: 2, toolName: 'Escalera', expectedReturnDate: new Date('2026-12-15T18:00:00Z'), returnDate: new Date('2026-12-15T23:00:00Z') },
    ];
    const { servicio } = armar({ usuarios: GENTE, asignaciones, herramientas });
    const jefe = await servicio.detalle({ id: 8, roleKey: 'coord_operaciones' }, EMPRESA, 10, SEMANA);
    expect(jefe.veDetalle).toBe(true);
    expect(jefe.actividades.map((a) => a.forma!.motivos)).toEqual([['cierre'], ['evidencia'], []]);
    expect(jefe.herramientasTarde).toEqual([{ id: 1, nombre: 'Rotomartillo', dias: 2, devuelta: true }]);
    expect(jefe.lectura).toContain('2 de las 2 se juntaron el lunes 14');
    const ella = await servicio.detalle({ id: 10, roleKey: 'ing_campo' }, EMPRESA, 10, SEMANA);
    expect(ella).toMatchObject({ veDetalle: true, lectura: null });
    const par = await servicio.detalle({ id: 11, roleKey: 'ing_soporte' }, EMPRESA, 10, SEMANA);
    expect(par).toMatchObject({ veDetalle: false, lectura: null, herramientasTarde: [], forma: { estrellas: null } });
    expect(par.actividades.flatMap((a) => a.forma!.motivos)).toEqual([]);
  });
});


describe('DesempenoService · tu lugar del Inicio', () => {
  // Miércoles 16-12-2026 (hora de México): semana 14 al 20 y mes de diciembre; antes, la semana 7 al 13 y noviembre.
  const AHORA = new Date('2026-12-16T18:00:00Z');
  const diaDe = (aaaammdd: string) => new Date(`${aaaammdd}T09:00:00-06:00`);
  /** `n` actividades de 1 h planeada que se tardaron `realMin` minutos, el día indicado. */
  const lote = (userId: number, n: number, realMin: number, dia: string) =>
    Array.from({ length: n }, () => actividad(userId, 1, realMin, { fechaInicio: diaDe(dia) }));
  const EQUIPO = [
    persona(10, 'Ana', 'ing_campo'),
    persona(11, 'Beto', 'ing_soporte'),
    persona(12, 'Caro', 'administrativo'),
    persona(13, 'Dani', 'ing_campo'),
    persona(1, 'Christian', 'ceo'),
    persona(2, 'Tere', 'rh'),
  ];

  it('da la posición entre los de su rango y no revela nombres ni datos de otros', async () => {
    const { servicio } = armar({
      usuarios: EQUIPO,
      filtrarPorFecha: true,
      asignaciones: [
        ...lote(10, 3, 60, '2026-12-14'), // índice 100
        ...lote(11, 3, 50, '2026-12-15'), // índice 120
        ...lote(13, 3, 75, '2026-12-14'), // índice 80
        ...lote(12, 5, 10, '2026-12-14'), // otro rango: no cuenta
      ],
    });
    const l = await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, { periodo: 'semana' }, AHORA);
    expect(l).toMatchObject({
      periodo: 'semana', desde: '2026-12-14', hasta: '2026-12-20', grupo: 'campo', tituloGrupo: 'Campo y soporte',
      posicion: 2, total: 3, indice: 100, promedioGrupo: 100, mejorIndice: 120, sinLugar: null,
    });
    const json = JSON.stringify(l);
    for (const nombre of ['Beto', 'Dani', 'Caro', 'Christian']) expect(json).not.toContain(nombre);
  });

  it('el mismo número de actividades de otro rango no mueve su posición: administración compite aparte', async () => {
    const { servicio } = armar({
      usuarios: EQUIPO,
      asignaciones: [...lote(12, 3, 40, '2026-12-14'), ...lote(10, 3, 60, '2026-12-14')],
    });
    const caro = await servicio.miLugar({ id: 12, roleKey: 'administrativo' }, EMPRESA, {}, AHORA);
    expect(caro).toMatchObject({ grupo: 'mandos', tituloGrupo: 'Administración y mandos', posicion: 1, total: 1, indice: 150 });
  });

  it('periodo=mes toma el mes completo y por omisión es la semana', async () => {
    const { servicio } = armar({ usuarios: EQUIPO, filtrarPorFecha: true, asignaciones: [...lote(10, 3, 60, '2026-12-02'), ...lote(10, 1, 60, '2026-12-14')] });
    const mes = await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, { periodo: 'mes' }, AHORA);
    expect(mes).toMatchObject({ periodo: 'mes', desde: '2026-12-01', hasta: '2026-12-31', medidas: 4, posicion: 1 });
    const semana = await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, {}, AHORA);
    expect(semana).toMatchObject({ periodo: 'semana', medidas: 1, posicion: null });
    expect(semana.sinLugar?.codigo).toBe('pocas_actividades');
    // Un periodo raro cae a la semana, no truena.
    expect((await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, { periodo: 'año' }, AHORA)).periodo).toBe('semana');
  });

  it('la tendencia compara contra la semana anterior de quien pregunta', async () => {
    const { servicio } = armar({
      usuarios: EQUIPO,
      filtrarPorFecha: true,
      asignaciones: [...lote(10, 3, 50, '2026-12-14'), ...lote(10, 3, 60, '2026-12-07')], // 120 ahora, 100 antes
    });
    const l = await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, { periodo: 'semana' }, AHORA);
    expect(l.indice).toBe(120);
    expect(l.tendencia).toEqual({ indiceAnterior: 100, delta: 20, sentido: 'sube' });
  });

  it('dirección, RH y quien no está en la empresa reciben sinLugar', async () => {
    const { servicio, prisma } = armar({ usuarios: EQUIPO, asignaciones: lote(10, 3, 60, '2026-12-14') });
    for (const viewer of [{ id: 1, roleKey: 'ceo' }, { id: 2, roleKey: 'rh' }, { id: 999, roleKey: 'ing_campo' }]) {
      const l = await servicio.miLugar(viewer, EMPRESA, {}, AHORA);
      expect(l.sinLugar?.codigo).toBe('no_se_mide');
      expect(l).toMatchObject({ grupo: null, posicion: null, total: 0 });
    }
    // Ni siquiera se midió a nadie para contestarles.
    expect(prisma.activityAssignee.findMany).not.toHaveBeenCalled();
  });

  it('el rango sale de la base, no del token: un rol viejo en el JWT no lo cambia de grupo', async () => {
    const { servicio } = armar({ usuarios: EQUIPO, asignaciones: lote(12, 3, 60, '2026-12-14') });
    const l = await servicio.miLugar({ id: 12, roleKey: 'ing_campo' }, EMPRESA, {}, AHORA);
    expect(l.grupo).toBe('mandos');
  });

  it('cuesta pocas consultas: una de personas, dos del rango y dos del periodo anterior', async () => {
    const { servicio, prisma } = armar({ usuarios: EQUIPO, asignaciones: lote(10, 3, 60, '2026-12-14') });
    await servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, EMPRESA, {}, AHORA);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.activityAssignee.findMany).toHaveBeenCalledTimes(2); // rango y periodo anterior
    expect(prisma.activityWorkSession.findMany.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('sin empresa activa no responde', async () => {
    const { servicio } = armar({ usuarios: EQUIPO, asignaciones: [] });
    await expect(servicio.miLugar({ id: 10, roleKey: 'ing_campo' }, null, {}, AHORA)).rejects.toThrow('empresa');
  });
});
