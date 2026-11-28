import { readFileSync } from 'fs';
import { join } from 'path';
import { TENANT_SCOPED_MODELS } from './tenant-models';
import { MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE } from './modelos-fuera-de-alcance';

/** Modelos del esquema que declaran una columna `companyId`. */
function modelosConEmpresa(): string[] {
  const esquema = readFileSync(join(__dirname, '..', '..', '..', 'prisma', 'schema.prisma'), 'utf8').replace(/\r\n/g, '\n');
  const salida: string[] = [];
  for (const m of esquema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (/^\s+companyId\s+Int\??/m.test(m[2]!)) salida.push(m[1]!);
  }
  return salida;
}

describe('tablas con empresa fuera del filtro automático', () => {
  const conEmpresa = modelosConEmpresa();
  const fuera = Object.keys(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE);

  it('el esquema se leyó de verdad', () => {
    expect(conEmpresa.length).toBeGreaterThan(200);
    expect(conEmpresa).toContain('Activity');
  });

  it('toda tabla con companyId está en tenant-models.ts o en la lista explícita, con su nota', () => {
    const sinDecidir = conEmpresa.filter((m) => !TENANT_SCOPED_MODELS.has(m) && !fuera.includes(m));
    expect(sinDecidir).toEqual([]);
    for (const [modelo, dato] of Object.entries(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE)) {
      expect(`${modelo}: ${dato.nota.length > 10}`).toBe(`${modelo}: true`);
    }
  });

  it('la lista explícita no tiene sobrantes: ni tablas que ya no existen ni tablas que ya tienen el filtro', () => {
    expect(fuera.filter((m) => !conEmpresa.includes(m))).toEqual([]);
    expect(fuera.filter((m) => TENANT_SCOPED_MODELS.has(m))).toEqual([]);
  });

  it('la deuda no crece: como mucho las 53 pendientes del 28-11-2026', () => {
    const pendientes = Object.values(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE).filter((d) => d.estado === 'PENDIENTE').length;
    expect(pendientes).toBeLessThanOrEqual(53);
  });
});
