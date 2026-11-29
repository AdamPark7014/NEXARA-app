import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { normalizarTipo } from '../registros/tipos-registro';
import { REGLAS_VIGILANTE, esConsultaSegura } from './reglas-vigilante';
import { MUESTRA_VIGILANTE, VigilanteReglasService } from './vigilante-reglas.service';

describe('reglas del vigilante · catálogo', () => {
  it('cada regla tiene número único, texto y una consulta de solo lectura con columna id', () => {
    const ids = REGLAS_VIGILANTE.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGLAS_VIGILANTE) {
      expect(r.id).toMatch(/^R\d{1,2}$/);
      expect(r.debe.length).toBeGreaterThan(15);
      expect(`${r.id}: ${esConsultaSegura(r.sql)}`).toBe(`${r.id}: true`);
      expect(`${r.id}: ${/\bid\b/.test(r.sql)}`).toBe(`${r.id}: true`);
      if (r.tipo) expect(normalizarTipo(r.tipo)).toBe(r.tipo);
    }
  });

  it('una consulta que escribe, encadena o trae su propio LIMIT no pasa', () => {
    for (const mala of [
      'UPDATE "User" SET "isActive" = true',
      'SELECT id FROM "User"; DROP TABLE "User"',
      'SELECT id FROM "User" -- comentario',
      'SELECT id INTO copia FROM "User"',
      'SELECT id FROM "User" LIMIT 5',
      'DELETE FROM "User"',
      'WITH x AS (DELETE FROM "User" RETURNING id) SELECT id FROM x',
    ]) {
      expect(`${mala} → ${esConsultaSegura(mala)}`).toBe(`${mala} → false`);
    }
  });
});

describe('VigilanteReglasService', () => {
  const regla = (id: string, extra = {}) => ({ id, area: 'actividades' as const, debe: 'Algo que debe ser cierto siempre.', tipo: 'Activity' as const, sql: `SELECT id FROM "Activity" WHERE 1 = ${id.slice(1)}`, importante: true, arregloSeguro: false, ...extra });
  const armar = (modo: string | null, respuestas: Record<string, unknown>) => {
    const consulta = jest.fn(async (sql: string) => {
      const r = respuestas[Object.keys(respuestas).find((k) => sql.includes(k)) ?? ''];
      if (r instanceof Error) throw r;
      return (r as unknown[]) ?? [];
    });
    const prisma = { systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) }, $queryRawUnsafe: consulta };
    return { svc: new VigilanteReglasService(prisma as never), consulta };
  };
  beforeEach(() => reiniciarCachePiloto());

  it('cuenta lo roto con muestra y ruta, marca lo que cumple y no enseña el texto de un error', async () => {
    const muchos = Array.from({ length: MUESTRA_VIGILANTE + 1 }, (_, i) => ({ id: i + 1 }));
    const { svc, consulta } = armar(null, { '1 = 1': [{ id: 407 }, { id: 'x' }], '1 = 3': muchos, '1 = 4': new Error('columna secreta@correo.com no existe') });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2', { importante: false }), regla('R3'), regla('R4')]);
    expect(r).toMatchObject({ modo: 'observar', rotas: 2, importantesRotas: 2, sinDato: 1 });
    expect(r.reglas[0]).toMatchObject({ estado: 'rota', rotos: 1, hayMas: false, muestra: [{ id: 407, ruta: '/erp/actividades/407' }] });
    expect(r.reglas[1]).toMatchObject({ estado: 'cumple', rotos: 0 });
    expect(r.reglas[2]).toMatchObject({ estado: 'rota', rotos: MUESTRA_VIGILANTE, hayMas: true });
    expect(r.reglas[2]!.muestra).toHaveLength(10);
    expect(r.reglas[3]).toMatchObject({ estado: 'sin_dato' });
    expect(JSON.stringify(r)).not.toContain('secreta');
    expect(consulta.mock.calls[0]![0]).toMatch(new RegExp(`LIMIT ${MUESTRA_VIGILANTE + 1}$`));
  });

  it('no repite las consultas dentro de 10 minutos; apagado no consulta nada', async () => {
    const { svc, consulta } = armar(null, {});
    await svc.resumen(1_000, false, [regla('R1')]);
    await svc.resumen(60_000, false, [regla('R1')]);
    expect(consulta).toHaveBeenCalledTimes(1);
    await svc.resumen(11 * 60_000, false, [regla('R1')]);
    expect(consulta).toHaveBeenCalledTimes(2);

    reiniciarCachePiloto();
    const apagado = armar('apagado', {});
    expect(await apagado.svc.resumen(1_000, true, [regla('R1')])).toMatchObject({ modo: 'apagado', reglas: [] });
    expect(apagado.consulta).not.toHaveBeenCalled();
  });

  it('una consulta insegura no se corre: sale sin dato', async () => {
    const { svc, consulta } = armar(null, {});
    const r = await svc.resumen(1_000, true, [regla('R1', { sql: 'DELETE FROM "Activity"' })]);
    expect(r.reglas[0]!.estado).toBe('sin_dato');
    expect(consulta).not.toHaveBeenCalled();
  });
});
