import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { TENANT_SCOPED_MODELS } from './tenant-models';
import { LECTORES_DE_AJUSTE_SIN_EMPRESA, MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE } from './modelos-fuera-de-alcance';
import { CLAVE_RETENCION_BITACORA } from '../../audit/audit-retencion';
import { CLAVE_INTERRUPTOR } from '../visibilidad/visibilidad';
import { CLAVE_CAPTURA_GUIADA } from '../../vehicles/interruptor-vehiculos';
import { SettingsService } from '../../settings/settings.service';
import { CompanyService } from '../../company/company.service';

const SRC = join(__dirname, '..', '..');

/** Un archivo de `apps/api/src` (ruta desde `src`), con saltos de línea normales. */
const leer = (relativo: string) => readFileSync(join(SRC, relativo), 'utf8').replace(/\r\n/g, '\n');

/** Todo el código de `src` que corre en producción: sin pruebas ni tipos. Se lee una sola vez. */
let codigoCache: string[] | null = null;
function codigoDeProduccion(): string[] {
  if (codigoCache) return codigoCache;
  const textos: string[] = [];
  const recorrer = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      const ruta = join(dir, e.name);
      if (e.isDirectory()) recorrer(ruta);
      else if (e.name.endsWith('.ts') && !/\.(spec|d)\.ts$/.test(e.name)) textos.push(readFileSync(ruta, 'utf8'));
    }
  };
  recorrer(SRC);
  codigoCache = textos;
  return textos;
}

const NO_SON_METODOS = new Set(['if', 'for', 'while', 'switch', 'catch', 'constructor', 'return']);

/** El método de clase (sangría de 2 espacios) que contiene la línea `linea` (desde 1), o null si cuelga de una función suelta. */
function metodoQueContiene(archivo: string, linea: number): string | null {
  const lineas = leer(archivo).split('\n');
  for (let i = Math.min(linea, lineas.length) - 1; i >= 0; i--) {
    const m = /^ {2}(?:(?:public|private|protected|static|async|override)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\(/.exec(lineas[i]!);
    if (m && !NO_SON_METODOS.has(m[1]!)) return m[1]!;
  }
  return null;
}

/** ¿Alguna línea de `src` (sin pruebas) llama `.metodo(`? Los scripts de `apps/api/scripts` y las pruebas no cuentan. */
function loLlamanDesdeElCodigo(metodo: string): boolean {
  const patron = new RegExp(`\\.${metodo.replace(/\$/g, '\\$')}\\s*\\(`);
  return codigoDeProduccion().some((texto) => patron.test(texto));
}

/** El texto de la llamada `systemSetting.findFirst( … )` completa, con sus paréntesis en su sitio. */
function llamadaFindFirst(texto: string): string | null {
  const inicio = texto.indexOf('systemSetting.findFirst(');
  if (inicio < 0) return null;
  let abiertos = 0;
  for (let i = texto.indexOf('(', inicio); i < texto.length; i++) {
    if (texto[i] === '(') abiertos++;
    else if (texto[i] === ')' && --abiertos === 0) return texto.slice(inicio, i + 1);
  }
  return null;
}

const ESQUEMA = () =>
  readFileSync(join(__dirname, '..', '..', '..', 'prisma', 'schema.prisma'), 'utf8').replace(/\r\n/g, '\n');

/** Modelos del esquema que declaran una columna `companyId`. */
function modelosConEmpresa(): string[] {
  const salida: string[] = [];
  for (const m of ESQUEMA().matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (/^\s+companyId\s+Int\??/m.test(m[2]!)) salida.push(m[1]!);
  }
  return salida;
}

/** Todos los modelos del esquema, con o sin `companyId`. */
function todosLosModelos(): string[] {
  return [...ESQUEMA().matchAll(/^model (\w+) \{/gm)].map((m) => m[1]!);
}

/**
 * Las FUGA que siguen abiertas. Eran 12 el 29-11-2026; ese mismo día se cerraron CommercialRule (H3), FeatureFlag (H5) y
 * las 10 de Integra y NOC (H1 y H2). Hoy no queda ninguna: una FUGA nueva hace fallar esta prueba.
 */
const FUGAS_MAXIMAS = 0;

describe('tablas con empresa fuera del filtro automático', () => {
  const conEmpresa = modelosConEmpresa();
  const fuera = Object.keys(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE);
  const filas = Object.entries(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE);

  it('el esquema se leyó de verdad', () => {
    expect(conEmpresa.length).toBeGreaterThan(200);
    expect(conEmpresa).toContain('Activity');
  });

  it('toda tabla con companyId está en tenant-models.ts o en la lista explícita, con su nota', () => {
    const sinDecidir = conEmpresa.filter((m) => !TENANT_SCOPED_MODELS.has(m) && !fuera.includes(m));
    expect(sinDecidir).toEqual([]);
    for (const [modelo, dato] of filas) {
      expect(`${modelo}: ${dato.nota.length > 10}`).toBe(`${modelo}: true`);
    }
  });

  it('la lista explícita no tiene sobrantes: ni tablas que ya no existen ni tablas que ya tienen el filtro', () => {
    expect(fuera.filter((m) => !conEmpresa.includes(m))).toEqual([]);
    expect(fuera.filter((m) => TENANT_SCOPED_MODELS.has(m))).toEqual([]);
  });

  it('cada tabla dice por qué es segura (global, por su padre o filtra a mano) o dónde se fuga', () => {
    const modelos = new Set(todosLosModelos());
    const malas: string[] = [];
    for (const [modelo, d] of filas) {
      if (d.estado === 'REVISADO') {
        if (!d.clase) malas.push(`${modelo}: REVISADO sin clase`);
        if (d.clase === 'POR_PADRE' && !(d.padre && modelos.has(d.padre))) malas.push(`${modelo}: POR_PADRE sin un padre que exista`);
        if (d.clase !== 'POR_PADRE' && d.padre) malas.push(`${modelo}: solo POR_PADRE lleva padre`);
        if (d.donde || d.gravedad || d.viva !== undefined) malas.push(`${modelo}: REVISADO con datos de fuga`);
      } else if (d.estado === 'FUGA') {
        if (d.clase) malas.push(`${modelo}: FUGA con clase segura`);
        if (!d.gravedad) malas.push(`${modelo}: FUGA sin gravedad`);
        if (typeof d.viva !== 'boolean') malas.push(`${modelo}: FUGA sin decir si está viva`);
        if (!d.donde?.length) malas.push(`${modelo}: FUGA sin archivo y línea`);
      } else {
        malas.push(`${modelo}: estado ${String(d.estado)} no vale; se decide al agregar la tabla`);
      }
    }
    expect(malas).toEqual([]);
  });

  it('cada fuga señala un archivo que existe, con su línea', () => {
    const src = join(__dirname, '..', '..');
    const malas: string[] = [];
    for (const [modelo, d] of filas) {
      for (const donde of d.donde ?? []) {
        const m = /^([\w./-]+\.ts):(\d+)$/.exec(donde);
        if (!m) {
          malas.push(`${modelo}: «${donde}» no es archivo:línea`);
          continue;
        }
        if (!existsSync(join(src, m[1]!))) malas.push(`${modelo}: ${m[1]} no existe`);
      }
    }
    expect(malas).toEqual([]);
  });

  it('las fugas no crecen: como mucho las que siguen abiertas (FUGAS_MAXIMAS)', () => {
    const fugas = filas.filter(([, d]) => d.estado === 'FUGA').map(([m]) => m);
    expect(fugas.length).toBeLessThanOrEqual(FUGAS_MAXIMAS);
  });

  it('las que se cerraron el 29-11-2026 siguen cerradas: ya no figuran como fuga y su arreglo sigue en el código', () => {
    for (const cerrada of ['CommercialRule', 'FeatureFlag']) {
      expect(`${cerrada}: ${MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE[cerrada]?.estado}`).toBe(`${cerrada}: REVISADO`);
    }
    // H3: la regla comercial se actualiza con su empresa, nunca por id solo.
    const reglas = leer('smart-quote/rules/commercial-rules.service.ts');
    expect(/commercialRule\.update\(/.test(reglas)).toBe(false);
    expect(/commercialRule\.updateMany\(\{\s*where: \{ id, \.\.\.companyWhere\(cid\) \}/.test(reglas)).toBe(true);
    // Y el id se valida como entero antes: `updateMany` acepta filtros en `id` y un `{ gt: 0 }` tocaría todas las de la empresa.
    expect(/const id = idDeRegla\(body\.id\);/.test(reglas)).toBe(true);
    // H5: las banderas solo se escribían desde Lab (`lab/lab.controller.ts`, con super administrador). Lab se quitó
    // el 11-12-2026: ahora ningún código de producción escribe banderas. Si vuelve a haber escritura, que pida
    // super administrador como Lab (código archivado en datos/proyectos-claude/nexara/modulos-archivados).
    const escriturasDeBanderas = codigoDeProduccion().filter((texto) =>
      /featureFlag\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/.test(texto),
    );
    expect(escriturasDeBanderas.length).toBe(0);
    // H4: la persona que entra al equipo se busca con la empresa de la sesión.
    const equipo = leer('activities/activity-team.service.ts');
    expect((equipo.match(/companyMemberships: \{ some: \{ companyId: (tenantId|requireCompanyId\(companyId\)) \} \}/g) ?? []).length).toBe(3);
    expect(/companyMemberships: \{ some: \{ companyId: cid \} \}/.test(leer('me/peer-requests.service.ts'))).toBe(true);
  });

  it('cada fuga cae dentro de un método que alguien llama desde el código, o dentro de un controlador', () => {
    // Una FUGA solo cuenta si una ruta la alcanza. Un método que nadie llama desde `src` (solo un script o una prueba)
    // no es alcanzable: así se coló `equiposParaAviso` como evidencia de IntegraDevice en la primera revisión.
    const sinLlamador: string[] = [];
    for (const [modelo, d] of filas) {
      for (const donde of d.donde ?? []) {
        const [archivo, linea] = donde.split(':') as [string, string];
        if (archivo.endsWith('.controller.ts')) continue; // cada método de un controlador es una ruta
        if (!existsSync(join(SRC, archivo))) continue; // ya lo dice la prueba de archivos que existen
        const metodo = metodoQueContiene(archivo, Number(linea));
        if (!metodo) continue; // cuelga de una función suelta: no se puede decir de quién
        if (!loLlamanDesdeElCodigo(metodo)) sinLlamador.push(`${modelo}: ${donde} está en ${metodo}(), que nadie llama desde src`);
      }
    }
    expect(sinLlamador).toEqual([]);
  });

  it('ese chequeo atrapa a equiposParaAviso (solo la llama un script) y deja pasar las que sí tienen ruta', () => {
    const archivo = 'integra/integra-push.service.ts';
    const lineas = leer(archivo).split('\n');
    const inicio = lineas.findIndex((l) => /async equiposParaAviso\(/.test(l));
    expect(inicio).toBeGreaterThan(0);
    const consulta = lineas.findIndex((l, i) => i > inicio && /integraDevice\.findMany/.test(l));
    expect(consulta).toBeGreaterThan(inicio);
    expect(metodoQueContiene(archivo, consulta + 1)).toBe('equiposParaAviso');
    expect(loLlamanDesdeElCodigo('equiposParaAviso')).toBe(false);
    for (const metodo of ['wireDevices', 'unwireDevices', 'syncSite', 'listDevices']) {
      expect(`${metodo}: ${loLlamanDesdeElCodigo(metodo)}`).toBe(`${metodo}: true`);
    }
    // Y ninguna cita de la clasificación cae ya dentro de esa función.
    const citas = Object.values(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE).flatMap((d) => d.donde ?? []);
    for (const cita of citas.filter((c) => c.startsWith(`${archivo}:`))) {
      expect(`${cita}: ${metodoQueContiene(archivo, Number(cita.split(':')[1]))}`).not.toContain('equiposParaAviso');
    }
  });

  describe('ajustes de plataforma que se leen sin empresa: es el diseño, no se arregla en el lector', () => {
    it('la lista dice la clave real de cada lector y la nota de SystemSetting las nombra', () => {
      expect(LECTORES_DE_AJUSTE_SIN_EMPRESA.map((l) => l.clave).sort()).toEqual(
        [CLAVE_RETENCION_BITACORA, CLAVE_INTERRUPTOR, CLAVE_CAPTURA_GUIADA].sort(),
      );
      const nota = MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE.SystemSetting!.nota;
      for (const { clave } of LECTORES_DE_AJUSTE_SIN_EMPRESA) expect(`${clave}: ${nota.includes(clave)}`).toBe(`${clave}: true`);
      expect(MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE.SystemSetting!.estado).toBe('REVISADO');
    });

    it('ningún lector fija companyId: miran cualquier fila porque PUT /api/settings guarda con la empresa de quien llama', () => {
      const malos: string[] = [];
      for (const { clave, archivo } of LECTORES_DE_AJUSTE_SIN_EMPRESA) {
        const llamada = llamadaFindFirst(leer(archivo));
        if (!llamada) malos.push(`${archivo}: no se encontró systemSetting.findFirst`);
        else if (/companyId/.test(llamada)) malos.push(`${archivo}: la lectura de ${clave} fija companyId y dejaría de ver lo que se fije por la API`);
      }
      expect(malos).toEqual([]);
    });

    it('el detector sí ve el cambio que se proponía por error: agregar companyId: null al lector', () => {
      const real = leer('audit/audit-retencion.ts');
      expect(/companyId/.test(llamadaFindFirst(real)!)).toBe(false);
      const mala = real.replace('where: { key: CLAVE_RETENCION_BITACORA }', 'where: { key: CLAVE_RETENCION_BITACORA, companyId: null }');
      expect(mala).not.toBe(real);
      expect(/companyId/.test(llamadaFindFirst(mala)!)).toBe(true);
    });

    it('la premisa: la fila se guarda con la empresa de la sesión y la de un super administrador nunca es nula', async () => {
      const create = jest.fn(async ({ data }: { data: Record<string, unknown> }) => data);
      const ajustes = new SettingsService({ systemSetting: { findFirst: jest.fn(async () => null), create } } as never);
      await ajustes.upsert(CLAVE_RETENCION_BITACORA, '180', 'sistema', undefined, 1);
      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0]![0].data).toMatchObject({ key: CLAVE_RETENCION_BITACORA, companyId: 1 });

      const empresas = new CompanyService({
        companyProfile: {
          findFirst: jest.fn(async () => ({ id: 1 })),
          findUnique: jest.fn(async ({ where }: { where: { id: number } }) => ({ id: where.id })),
        },
      } as never);
      await expect(empresas.resolveForUser({ userId: 9, isSuperAdmin: true })).resolves.toMatchObject({ id: 1 });
      await expect(empresas.resolveForUser({ userId: 9, isSuperAdmin: true, companyId: 2 })).resolves.toMatchObject({ id: 2 });
    });
  });
});
