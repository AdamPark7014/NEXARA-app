import { BadRequestException } from '@nestjs/common';
import { ParametrosService } from './parametros.service';

function armar(filas: Array<{ key: string; value: string; companyId: number | null }>) {
  const prisma: any = {
    systemSetting: {
      findMany: jest.fn(async () => filas),
      findFirst: jest.fn(async ({ where }: any) => {
        const f = filas.find((x) => x.key === where.key && x.companyId === where.companyId);
        return f ? { id: 1, ...f } : null;
      }),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      delete: jest.fn(async () => ({})),
    },
  };
  const audit: any = { log: jest.fn(async () => undefined) };
  return { s: new ParametrosService(prisma, audit), prisma, audit };
}

describe('ParametrosService', () => {
  it('la empresa manda sobre la plataforma y sin fila rige el de fábrica', async () => {
    const { s } = armar([
      { key: 'actividades.radio_geocerca_m', value: '700', companyId: null },
      { key: 'actividades.radio_geocerca_m', value: '900', companyId: 1 },
    ]);
    expect(await s.numero('actividades.radio_geocerca_m', 1)).toBe(900);
    expect(await s.numero('evidencias.lote_max', 1)).toBe(100);
  });

  it('guarda con validación, deja bitácora y borra la caché', async () => {
    const { s, prisma, audit } = armar([]);
    await s.numero('actividades.radio_geocerca_m', 1);
    await s.guardar(1, 'actividades.radio_geocerca_m', '800', 7);
    expect(prisma.systemSetting.create).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalled();
    await s.numero('actividades.radio_geocerca_m', 1);
    expect(prisma.systemSetting.findMany).toHaveBeenCalledTimes(2); // la primera lectura y la de después de guardar
  });

  it('rechaza valores fuera de rango o claves que no existen', async () => {
    const { s } = armar([]);
    await expect(s.guardar(1, 'actividades.radio_geocerca_m', '10', 7)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.guardar(1, 'no.existe', '1', 7)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('vacío vuelve al valor de fábrica', async () => {
    const { s, prisma } = armar([{ key: 'evidencias.lote_max', value: '50', companyId: 1 }]);
    const r = await s.guardar(1, 'evidencias.lote_max', '', 7);
    expect(prisma.systemSetting.delete).toHaveBeenCalled();
    expect(r).toMatchObject({ valor: 100, esPorOmision: true });
  });

  it('un parámetro que el sistema aún no lee no se deja guardar', async () => {
    const { s } = armar([]);
    // La foto la comprimen las apps con un valor propio: mientras no lo lean de aquí, no se deja guardar.
    await expect(s.guardar(1, 'evidencias.foto_max_px', '1600', 7)).rejects.toThrow(/todavía está fijo/);
    // La hora del plan ya la lee la tarea de supervisión.
    await expect(s.guardar(1, 'avisos.plan_hora', '16:00', 7)).resolves.toBeDefined();
  });

  it('junta las reglas de planeación de proyectos, con la holgura que ya rige en Desempeño', async () => {
    const { s } = armar([
      { key: 'proyectos.jornada_h', value: '9', companyId: 1 },
      { key: 'proyectos.h_camara', value: '2', companyId: 1 },
      { key: 'desempeno.holgura_pct', value: '15', companyId: 1 },
    ]);
    expect(await s.planeacionProyectos(1)).toEqual({
      jornadaH: 9, jornadaMaximaH: 12, diasSemana: 6, holguraPct: 15,
      rendimientos: { camara: 2, tuberiaM: 0.2, cableM: 0.05, monitor: 1, nvrRack: 4 },
    });
  });

  it('junta las reglas de insistencia de los avisos', async () => {
    const { s } = armar([{ key: 'avisos.jefe_sin_entrada_min', value: '45', companyId: 1 }]);
    expect(await s.insistencia(1)).toEqual({
      cadaSinActividadMin: 60, topeSinActividadDia: 60, cadaPorVencerMin: 30, jefeSinActividadDesde: 4, jefeSinEntradaTrasMin: 45, cadaSinEntradaMin: 60,
    });
  });

  it('junta las reglas de cotizaciones: seguimiento y alerta de costo', async () => {
    const { s } = armar([
      { key: 'cotizaciones.seguimiento_1_dias', value: '2', companyId: 1 },
      { key: 'cotizaciones.alerta_costo_pct', value: '5', companyId: 1 },
    ]);
    expect(await s.cotizaciones(1)).toEqual({ borradorAvisoH: 48, seguimiento1Dias: 2, seguimiento2Dias: 7, alertaCostoPct: 5, exigirDestino: 1 });
  });
});
