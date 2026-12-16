import { ProyectoPlaneacionService } from './proyecto-planeacion.service';

function armar(proyecto: Record<string, unknown>, parametros?: any) {
  const prisma: any = {
    operationalProject: {
      findFirst: jest.fn(async () => ({ id: 7, companyId: 1, foraneo: false, turno: 'DIA', horasPorDia: null, planeacion: null, ...proyecto })),
      update: jest.fn(async () => ({})),
    },
    activityAssignee: { aggregate: jest.fn(async () => ({ _sum: { horasReales: 115, horasPlan: 100 } })) },
  };
  return { s: new ProyectoPlaneacionService(prisma, parametros), prisma };
}

const DE_LA_EMPRESA = {
  planeacionProyectos: jest.fn(async () => ({
    jornadaH: 9, jornadaMaximaH: 10, diasSemana: 5, holguraPct: 20,
    rendimientos: { camara: 2, tuberiaM: 0.25, cableM: 0.06, monitor: 1.5, nvrRack: 6 },
  })),
};

describe('ProyectoPlaneacionService con Parámetros › Proyectos', () => {
  it('un proyecto sin plan nace con la jornada, los días y los rendimientos de la empresa', async () => {
    const { s } = armar({}, DE_LA_EMPRESA);
    const r = await s.leer(7, 1);
    expect(DE_LA_EMPRESA.planeacionProyectos).toHaveBeenCalledWith(1);
    expect(r.jornada).toBe(9);
    expect(r.jornadaMaxima).toBe(10);
    expect(r.diasPorSemana).toBe(5);
    expect(r.holguraPct).toBe(20);
    expect(r.sugeridas.map((p) => p.horasPorUnidad)).toEqual([2, 0.25, 0.06, 1.5, 6]);
  });

  it('mide el rendimiento con la holgura de la empresa', async () => {
    const plan = { personas: 2, partidas: [{ concepto: 'Cámaras', cantidad: 50, horasPorUnidad: 2 }] };
    // Terminado: solo así se juzga completo (vivo, dentro de la holgura sigue «en curso»).
    expect((await armar({ status: 'COMPLETED', planeacion: plan }, DE_LA_EMPRESA).s.leer(7, 1)).rendimiento.estado).toBe('EN_TIEMPO');
    expect((await armar({ status: 'COMPLETED', planeacion: plan }).s.leer(7, 1)).rendimiento.estado).toBe('DEFICIENTE');
    // Vivo y ya pasado de la holgura: deficiente desde ahora.
    expect((await armar({ status: 'ACTIVE', planeacion: plan }).s.leer(7, 1)).rendimiento.estado).toBe('DEFICIENTE');
  });

  it('un proyecto que sigue vivo no se declara eficiente por llevar pocas horas; terminado, sí', async () => {
    const plan = { personas: 2, partidas: [{ concepto: 'Cámaras', cantidad: 50, horasPorUnidad: 2 }] };
    const con = (status: string, reales: number) => {
      const a = armar({ status, planeacion: plan });
      a.prisma.activityAssignee.aggregate.mockResolvedValue({ _sum: { horasReales: reales, horasPlan: 100 } });
      return a.s.leer(7, 1);
    };
    expect((await con('PLANNED', 0)).rendimiento).toEqual({ estado: 'SIN_HORAS', desviacionPct: null, usadoPct: 0 });
    expect((await con('ACTIVE', 30)).rendimiento).toEqual({ estado: 'EN_CURSO', desviacionPct: null, usadoPct: 30 });
    expect((await con('COMPLETED', 30)).rendimiento).toEqual({ estado: 'EFICIENTE', desviacionPct: -70, usadoPct: 30 });
  });

  it('lo pactado en el proyecto manda, hasta el tope de la empresa', async () => {
    const { s } = armar({ horasPorDia: 12, planeacion: { personas: 1, diasPorSemana: 7, partidas: [] } }, DE_LA_EMPRESA);
    const r = await s.leer(7, 1);
    expect(r.jornada).toBe(10);
    expect(r.diasPorSemana).toBe(7);
    expect(r.jornadaNormal).toBe(9);
  });

  it('si Parámetros no se puede leer rigen las reglas de fábrica y la planeación no se cae', async () => {
    const roto = { planeacionProyectos: jest.fn(async () => { throw new Error('sin tabla'); }) };
    const r = await armar({}, roto).s.leer(7, 1);
    expect([r.jornada, r.jornadaMaxima, r.diasPorSemana, r.holguraPct]).toEqual([8, 12, 6, 10]);
    expect(r.sugeridas[0].horasPorUnidad).toBe(1.5);
  });

  it('al guardar sin días por semana toma los de la empresa y no deja pasar más horas que el tope', async () => {
    const { s, prisma } = armar({}, DE_LA_EMPRESA);
    await s.guardar(7, { foraneo: false, turno: 'DIA', horasPorDia: 12, personas: 3, partidas: [] } as any, 1);
    const data = prisma.operationalProject.update.mock.calls[0][0].data;
    expect(data.horasPorDia).toBe(10);
    expect(data.planeacion.diasPorSemana).toBe(5);
  });

  describe('fecha esperada (3.11)', () => {
    // Lunes 14-12-2026, mediodía en México.
    const AHORA = new Date('2026-12-14T18:00:00Z');
    const PLAN = { personas: 2, diasPorSemana: 5, partidas: [{ concepto: 'Cámaras', cantidad: 50, horasPorUnidad: 2 }] };
    const conHoras = (reales: number, proyecto: Record<string, unknown>) => {
      const a = armar({ status: 'ACTIVE', planeacion: PLAN, endDate: new Date('2026-12-18T00:00:00Z'), members: [], ...proyecto });
      a.prisma.activityAssignee.aggregate.mockResolvedValue({ _sum: { horasReales: reales, horasPlan: 100 } });
      return a;
    };

    it('con 80 de 100 horas por hacer y 2 personas termina el viernes: en fecha', async () => {
      const r = await conHoras(20, {}).s.leer(7, 1, AHORA);
      expect(r.fechaEsperada).toEqual({
        estado: 'EN_FECHA', fecha: '2026-12-18', diasDeTrabajoRestantes: 5, finPlaneado: '2026-12-18', diferenciaDias: 0,
        personas: 2, personasDelPlan: 2,
      });
    });

    it('si en el equipo solo queda una persona de campo, la fecha se alarga', async () => {
      const r = await conHoras(20, { members: [{ role: 'RESPONSABLE' }, { role: 'INSTALADOR' }, { role: 'ADMINISTRATIVO' }] }).s.leer(7, 1, AHORA);
      expect(r.fechaEsperada).toMatchObject({ estado: 'SE_ALARGA', fecha: '2026-12-25', diferenciaDias: 7, personas: 1, personasDelPlan: 2 });
    });

    it('si se suma gente de campo, se acorta', async () => {
      const cuatro = [{ role: 'INGENIERO' }, { role: 'INSTALADOR' }, { role: 'INSTALADOR' }, { role: 'APOYO' }];
      const r = await conHoras(20, { members: cuatro }).s.leer(7, 1, AHORA);
      expect(r.fechaEsperada).toMatchObject({ estado: 'SE_ACORTA', fecha: '2026-12-16', personas: 4, personasDelPlan: 2 });
    });

    it('lo ya trabajado la adelanta', async () => {
      const r = await conHoras(68, {}).s.leer(7, 1, AHORA);
      expect(r.fechaEsperada).toMatchObject({ estado: 'SE_ACORTA', fecha: '2026-12-15', diasDeTrabajoRestantes: 2 });
    });

    it('si el proyecto aún no empieza, cuenta desde su inicio planeado', async () => {
      const r = await conHoras(0, { status: 'PLANNED', startDate: new Date('2027-01-04T00:00:00Z'), endDate: new Date('2027-01-15T00:00:00Z') }).s.leer(7, 1, AHORA);
      // 100 h entre 2 de 8 h son 7 días de trabajo: del lunes 4 al martes 12 de enero.
      expect(r.fechaEsperada).toMatchObject({ estado: 'SE_ACORTA', fecha: '2027-01-12', diferenciaDias: -3 });
    });

    it('sin plan, o ya cerrado o cancelado, no hay fecha esperada', async () => {
      expect((await conHoras(0, { planeacion: null }).s.leer(7, 1, AHORA)).fechaEsperada).toBeNull();
      expect((await conHoras(20, { status: 'COMPLETED' }).s.leer(7, 1, AHORA)).fechaEsperada).toBeNull();
      expect((await conHoras(20, { status: 'CANCELLED' }).s.leer(7, 1, AHORA)).fechaEsperada).toBeNull();
    });
  });

  describe('ocupación de una persona antes de sumarla (3.10)', () => {
    const PLAN = { personas: 2, partidas: [{ concepto: 'Cámaras', cantidad: 40, horasPorUnidad: 2 }] };
    const armarOcupacion = (otros: unknown[], responsableId = 2, fechas: Record<string, unknown> = {}) => {
      const a = armar({ responsableId, ...fechas });
      a.prisma.operationalProject.findMany = jest.fn(async () => otros);
      a.prisma.activity = { count: jest.fn(async () => 3) };
      a.prisma.activityAssignee.aggregate.mockResolvedValue({ _sum: { horasReales: 0 } });
      return a;
    };
    const OTRO = {
      id: 4, title: 'CCTV Plaza Norte', status: 'ACTIVE', endDate: null, horasPorDia: 8, planeacion: PLAN, responsableId: 8,
      client: { name: 'Plaza Norte' }, _count: { members: 2 }, members: [{ id: 1 }],
    };

    it('dice en qué otro proyecto está, si es de su equipo y cuánto se atrasa aquel si sale', async () => {
      const r = await armarOcupacion([OTRO]).s.ocupacion(7, 15, 1, { id: 2 });
      expect(r.ocupado).toBe(true);
      expect(r.proyectos).toEqual([
        expect.objectContaining({
          proyectoId: 4, titulo: 'CCTV Plaza Norte', cliente: 'Plaza Norte', actividadesAbiertas: 3,
          enEquipo: true, esResponsable: false, diasDeAtrasoSiSale: 5,
        }),
      ]);
    });

    it('si es responsable de aquel proyecto lo marca: de ahí no se le puede sacar', async () => {
      const r = await armarOcupacion([{ ...OTRO, responsableId: 15 }]).s.ocupacion(7, 15, 1, { id: 2 });
      expect(r.proyectos[0]).toMatchObject({ esResponsable: true });
    });

    it('con solo actividades abiertas allá, pero fuera de su equipo, no hay de dónde sacarla', async () => {
      const r = await armarOcupacion([{ ...OTRO, members: [] }]).s.ocupacion(7, 15, 1, { id: 2 });
      expect(r.proyectos[0]).toMatchObject({ enEquipo: false });
    });

    // Adam, 16-12-2026: «que detecte cuando quieras poner a alguien en otro que ya está… planeado en esa misma fecha».
    describe('las fechas de los dos proyectos', () => {
      const ESTE = { startDate: new Date('2027-01-04T00:00:00Z'), endDate: new Date('2027-01-22T00:00:00Z') };
      const en = (startDate: string | null, endDate: string | null, extra: Record<string, unknown> = {}) => ({
        ...OTRO, startDate: startDate ? new Date(`${startDate}T00:00:00Z`) : null, endDate: endDate ? new Date(`${endDate}T00:00:00Z`) : null, ...extra,
      });

      it('marca el proyecto que se cruza con las fechas de este y dice sus fechas', async () => {
        const r = await armarOcupacion([en('2027-01-15', '2027-02-10')], 2, ESTE).s.ocupacion(7, 15, 1, { id: 2 });
        expect(r.proyectos[0]).toMatchObject({ inicioPlaneado: new Date('2027-01-15T00:00:00Z'), seCruza: true });
      });

      it('uno que termina antes de que este empiece no se cruza', async () => {
        const r = await armarOcupacion([en('2026-12-01', '2027-01-03')], 2, ESTE).s.ocupacion(7, 15, 1, { id: 2 });
        expect(r.proyectos[0]).toMatchObject({ seCruza: false });
      });

      it('los días de la orilla cuentan: si aquel termina el día que este empieza, se cruzan', async () => {
        const r = await armarOcupacion([en('2026-12-01', '2027-01-04')], 2, ESTE).s.ocupacion(7, 15, 1, { id: 2 });
        expect(r.proyectos[0]).toMatchObject({ seCruza: true });
      });

      it('sin fechas en alguno de los dos no se sabe: no lo afirma', async () => {
        expect((await armarOcupacion([en(null, null)], 2, ESTE).s.ocupacion(7, 15, 1, { id: 2 })).proyectos[0].seCruza).toBeNull();
        expect((await armarOcupacion([en('2027-01-15', '2027-02-10')]).s.ocupacion(7, 15, 1, { id: 2 })).proyectos[0].seCruza).toBeNull();
      });

      it('un proyecto sin fin cuenta desde su inicio en adelante', async () => {
        const r = await armarOcupacion([en('2027-01-10', null)], 2, ESTE).s.ocupacion(7, 15, 1, { id: 2 });
        expect(r.proyectos[0]).toMatchObject({ seCruza: true });
      });

      it('los que se cruzan van primero, y avisa cuántos son', async () => {
        const r = await armarOcupacion(
          [en('2026-11-01', '2026-12-01', { id: 3, title: 'Antes' }), en('2027-01-10', '2027-01-30', { id: 5, title: 'Encima' })],
          2,
          ESTE,
        ).s.ocupacion(7, 15, 1, { id: 2 });
        expect(r.proyectos.map((x: { proyectoId: number }) => x.proyectoId)).toEqual([5, 3]);
        expect(r.cruces).toBe(1);
      });
    });

    it('solo quien lleva este proyecto, o dirección, puede traerla de otro', async () => {
      expect((await armarOcupacion([OTRO]).s.ocupacion(7, 15, 1, { id: 2 })).puedesTraerla).toBe(true);
      expect((await armarOcupacion([OTRO]).s.ocupacion(7, 15, 1, { id: 30 })).puedesTraerla).toBe(false);
      expect((await armarOcupacion([OTRO]).s.ocupacion(7, 15, 1, { id: 1, isSuperAdmin: true })).puedesTraerla).toBe(true);
      expect((await armarOcupacion([OTRO]).s.ocupacion(7, 15, 1)).puedesTraerla).toBe(false);
    });
  });
});
