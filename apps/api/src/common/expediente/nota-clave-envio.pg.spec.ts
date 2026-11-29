/**
 * La nota con `Idempotency-Key` contra un Postgres de verdad. Se salta si no hay base. Para correrlo: un Postgres
 * DESECHABLE (confirma con `show data_directory` que es el tuyo) con las tablas `audit_logs` y "User" como las dejan
 * las migraciones, y `IDEMPOTENCIA_PG_URL` apuntando a esa base:
 *
 *   IDEMPOTENCIA_PG_URL=postgresql://postgres@127.0.0.1:58431/idem npx jest src/common/expediente/nota-clave-envio.pg
 *
 * Comprueba lo que la base de mentira no puede: que el filtro JSON (`changes.claveEnvio`) encuentre la fila de verdad,
 * y que `pg_advisory_xact_lock` haga turnar a peticiones simultáneas que vienen de DOS conexiones distintas (como si
 * fueran dos instancias de la API).
 */
import { PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { ExpedienteService } from './expediente.service';

const URL_BASE = process.env['IDEMPOTENCIA_PG_URL'];
const describeSiHayBase = URL_BASE ? describe : describe.skip;

const AHORA = new Date();
const marco = { id: 5, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const luis = { id: 8, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const CLAVE = 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60';
const OTRA = 'b7e2d3c4-6a5f-4e81-9b02-1c3d4e5f6a71';

describeSiHayBase('notas con Idempotency-Key contra Postgres real', () => {
  let a: PrismaClient;
  let b: PrismaClient;

  /** Lo que ve el servicio: los modelos de verdad de `audit_logs` y la transacción; el resto, de mentira. */
  const envoltura = (cliente: PrismaClient) => ({
    auditLog: cliente.auditLog,
    $transaction: cliente.$transaction.bind(cliente),
    systemSetting: { findFirst: async () => null },
    activity: { findFirst: async ({ where }: { where: { id: number; companyId: number } }) => (where.id === 5 && where.companyId === 1 ? { id: 5, companyId: 1 } : null) },
    user: { findMany: async () => [] },
  });

  beforeAll(async () => {
    a = new PrismaClient({ datasourceUrl: URL_BASE });
    b = new PrismaClient({ datasourceUrl: URL_BASE });
    await a.$connect();
    await b.$connect();
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'audit_logs'`) as Array<{ n: number }>;
    expect(n).toBe(1);
  });
  beforeEach(async () => {
    reiniciarCachePiloto();
    await a.$executeRaw`DELETE FROM audit_logs`;
  });
  afterAll(async () => {
    await a.$executeRaw`DELETE FROM audit_logs`;
    await a.$disconnect();
    await b.$disconnect();
  });

  const filas = async () => (await a.$queryRaw`SELECT "id", "userId", "companyId", "changes" FROM audit_logs ORDER BY "id"`) as Array<Record<string, any>>;

  it('el reenvío con la misma clave contesta la nota guardada (el filtro JSON encuentra la fila) y no guarda otra', async () => {
    const servicio = new ExpedienteService(envoltura(a) as never);
    const primera = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, AHORA, CLAVE);
    const segunda = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, new Date(AHORA.getTime() + 3_600_000), CLAVE);
    expect(segunda).toEqual(primera);
    expect(primera).toMatchObject({ clase: 'comentario', nota: 'Llegan el lunes.', autor: { id: 5, nombre: 'Marco Antonio Rosales' } });
    const guardadas = await filas();
    expect(guardadas).toHaveLength(1);
    expect(guardadas[0]!['changes'].claveEnvio).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(guardadas)).not.toContain(CLAVE);
  });

  it('sin límite de tiempo: una nota guardada hace un año se encuentra por su clave', async () => {
    const servicio = new ExpedienteService(envoltura(a) as never);
    const primera = await servicio.comentar('Activity', 5, 'Vieja.', 1, marco, AHORA, CLAVE);
    await a.$executeRaw`UPDATE audit_logs SET "createdAt" = "createdAt" - interval '400 days'`;
    const otra = await servicio.comentar('Activity', 5, 'Vieja.', 1, marco, AHORA, CLAVE);
    expect(otra.id).toBe(primera.id);
    expect(await filas()).toHaveLength(1);
  });

  it('otra persona con la misma clave guarda la suya; otra clave con la misma nota (más de 30 s después) es otra nota', async () => {
    const servicio = new ExpedienteService(envoltura(a) as never);
    const deMarco = await servicio.comentar('Activity', 5, 'Hola.', 1, marco, AHORA, CLAVE);
    const deLuis = await servicio.comentar('Activity', 5, 'Hola.', 1, luis, AHORA, CLAVE);
    expect(deLuis.id).not.toBe(deMarco.id);
    await a.$executeRaw`UPDATE audit_logs SET "createdAt" = "createdAt" - interval '5 minutes'`;
    const conOtraClave = await servicio.comentar('Activity', 5, 'Hola.', 1, marco, AHORA, OTRA);
    expect(conOtraClave.id).not.toBe(deMarco.id);
    expect(await filas()).toHaveLength(3);
  });

  it('diez envíos simultáneos con la misma clave desde DOS conexiones: una sola nota y todos contestan la misma', async () => {
    const servicios = [new ExpedienteService(envoltura(a) as never), new ExpedienteService(envoltura(b) as never)];
    const salidas = await Promise.all(Array.from({ length: 10 }, (_, i) => servicios[i % 2]!.comentar('Activity', 5, 'Doble toque.', 1, marco, AHORA, CLAVE)));
    expect(new Set(salidas.map((s) => s.id)).size).toBe(1);
    const guardadas = await filas();
    expect(guardadas.filter((f) => f['changes'].clase === 'comentario')).toHaveLength(1);
  });

  it('repetido varias veces, también en tandas: sigue siendo una sola nota', async () => {
    const servicios = [new ExpedienteService(envoltura(a) as never), new ExpedienteService(envoltura(b) as never)];
    for (let tanda = 0; tanda < 3; tanda += 1) {
      await Promise.all(Array.from({ length: 6 }, (_, i) => servicios[i % 2]!.comentar('Activity', 5, 'Otra tanda.', 1, marco, AHORA, OTRA)));
    }
    expect((await filas()).filter((f) => f['changes'].clase === 'comentario')).toHaveLength(1);
  });
});
