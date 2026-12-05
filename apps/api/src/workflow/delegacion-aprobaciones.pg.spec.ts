/**
 * «Cuando no esté» contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`). Comprueba lo que la base de
 * mentira no puede: que el candado de la empresa (`pg_advisory_xact_lock(hashtext(...))`) de verdad serialice las altas
 * simultáneas, que cancelar y decidir «en nombre de» no se crucen, y que la migración deje las tablas y columnas que el
 * servicio escribe.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55971/nexara_molde npx jest --runInBand src/workflow/delegacion-aprobaciones.pg
 *
 * Mismas reglas que `common/piloto/base-desechable.ts`: el molde ya está migrado y cada prueba trabaja en una copia que
 * se borra. Aquí no hay usuarios: `capacidad` (quién puede aprobar) se simula, porque eso ya lo prueban las pruebas de
 * `delegacion-aprobaciones.service.spec.ts` con el `AuthService` de verdad; aquí importa solo el SQL.
 */
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { workDateKey } from '../common/time/workday';
import { DelegacionAprobacionesService } from './delegacion-aprobaciones.service';

const EMPRESA = 7;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

conBaseDesechable('delegación de aprobaciones contra Postgres real', (base) => {
  const hoy = () => workDateKey(new Date());
  const manana = () => workDateKey(new Date(Date.now() + 86_400_000));
  const dentroDe = (dias: number) => workDateKey(new Date(Date.now() + dias * 86_400_000));

  function servicio() {
    const auth = new AuthService({} as never, {} as never);
    const s = new DelegacionAprobacionesService(base.prisma as never, { createNotification: jest.fn(async () => ({})) } as never, auth);
    // Todos pueden aprobar: aquí se prueba el SQL, no los permisos.
    jest.spyOn(s as never, 'capacidad' as never).mockResolvedValue({ encontrada: true, puede: true, nombre: 'Prueba' } as never);
    return s;
  }
  const cuerpo = (delegadoId: number, extra: Record<string, unknown> = {}) => ({
    delegadoId,
    desde: manana(),
    hasta: dentroDe(8),
    motivo: 'Viaje',
    ...extra,
  });
  const filas = () => base.prisma.delegacionAprobacion.findMany({ orderBy: { id: 'asc' } });
  const resultado = async <T>(p: Promise<T>) => p.then((valor) => ({ valor }), (error) => ({ error }));

  it('la migración dejó la tabla y las columnas que se escriben', async () => {
    const s = servicio();
    const d = await s.crear({ id: 1 }, cuerpo(2), EMPRESA);
    expect(d).toMatchObject({ delegador: { id: 1 }, delegado: { id: 2 }, estado: 'programada' });
    const [fila] = await filas();
    expect(fila).toMatchObject({ companyId: EMPRESA, delegadorId: 1, delegadoId: 2, canceladaAt: null });
    expect(fila.desde.toISOString().slice(0, 10)).toBe(manana());
    // Las columnas nuevas de la aprobación existen (la migración las agregó).
    const columnas = await base.prisma.$queryRaw<Array<{ column_name: string }>>`
      select column_name from information_schema.columns
      where table_name = 'workflow_approvals' and column_name in ('enNombreDeId', 'delegacionId')`;
    expect(columnas.map((c) => c.column_name).sort()).toEqual(['delegacionId', 'enNombreDeId']);
  });

  it('ocho altas simultáneas de la misma persona con fechas que se traslapan: entra una sola', async () => {
    const s = servicio();
    const rs = await Promise.all([2, 3, 4, 5, 6, 7, 8, 9].map((delegado) => resultado(s.crear({ id: 1 }, cuerpo(delegado), EMPRESA))));
    expect(rs.filter((r) => 'valor' in r)).toHaveLength(1);
    const fallas = rs.filter((r) => 'error' in r) as Array<{ error: unknown }>;
    expect(fallas).toHaveLength(7);
    expect(fallas.every((f) => f.error instanceof ConflictException)).toBe(true);
    expect(await filas()).toHaveLength(1);
  });

  it('el doble toque (la misma delegación, a la vez) deja una sola fila y todos reciben la misma', async () => {
    const s = servicio();
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => s.crear({ id: 1 }, cuerpo(2), EMPRESA)));
    expect(new Set(rs.map((r) => r.id)).size).toBe(1);
    expect(await filas()).toHaveLength(1);
  });

  it('A delega en B y B delega en C al mismo tiempo: no pueden quedar las dos (el delegado no puede estar ausente)', async () => {
    const s = servicio();
    const rs = await Promise.all([resultado(s.crear({ id: 1 }, cuerpo(2), EMPRESA)), resultado(s.crear({ id: 2 }, cuerpo(3), EMPRESA))]);
    expect(rs.filter((r) => 'valor' in r)).toHaveLength(1);
    expect(await filas()).toHaveLength(1);
  });

  it('altas de empresas distintas no se estorban', async () => {
    const s = servicio();
    await Promise.all([s.crear({ id: 1 }, cuerpo(2), 7), s.crear({ id: 1 }, cuerpo(2), 8)]);
    expect(await filas()).toHaveLength(2);
  });

  it('cancelar espera a que termine la decisión que ya empezó: nunca se cancela «a la mitad» de una decisión', async () => {
    const s = servicio();
    const d = await s.crear({ id: 1 }, cuerpo(2, { desde: hoy() }), EMPRESA);
    let finDecision = 0;
    let finCancelar = 0;
    const decision = s.conDelegacionVigente(d.id, 2, EMPRESA, async () => {
      await dormir(400); // la decisión tarda
      finDecision = Date.now();
      return 'decidido';
    });
    await dormir(80); // la decisión ya tiene el candado
    const cancelacion = s.cancelar({ id: 1 }, d.id, EMPRESA).then((r) => {
      finCancelar = Date.now();
      return r;
    });
    await expect(decision).resolves.toBe('decidido');
    await expect(cancelacion).resolves.toMatchObject({ estado: 'cancelada' });
    expect(finCancelar).toBeGreaterThanOrEqual(finDecision);
  });

  it('una vez cancelada, decidir en su nombre ya no se puede (403) y no escribe', async () => {
    const s = servicio();
    const d = await s.crear({ id: 1 }, cuerpo(2, { desde: hoy() }), EMPRESA);
    await s.cancelar({ id: 1 }, d.id, EMPRESA);
    const escribir = jest.fn(async () => 'escrito');
    await expect(s.conDelegacionVigente(d.id, 2, EMPRESA, escribir)).rejects.toBeInstanceOf(ForbiddenException);
    expect(escribir).not.toHaveBeenCalled();
  });

  it('decidir y cancelar a la vez: gana quien tome el candado primero y el otro lo respeta, sin mezclas', async () => {
    const s = servicio();
    for (let ronda = 0; ronda < 5; ronda++) {
      const d = await s.crear({ id: 10 + ronda }, cuerpo(20 + ronda, { desde: hoy() }), EMPRESA);
      let escrito = false;
      const [decision, cancelacion] = await Promise.all([
        resultado(s.conDelegacionVigente(d.id, 20 + ronda, EMPRESA, async () => { escrito = true; return 'ok'; })),
        resultado(s.cancelar({ id: 10 + ronda }, d.id, EMPRESA)),
      ]);
      expect('valor' in cancelacion).toBe(true); // cancelar nunca falla: o cancela, o ya estaba cancelada
      // Si la decisión se escribió, se hizo antes de la cancelación; si no, fue porque ya estaba cancelada.
      expect(escrito).toBe('valor' in decision);
      const [fila] = await base.prisma.delegacionAprobacion.findMany({ where: { id: d.id } });
      expect(fila.canceladaAt).not.toBeNull();
    }
  });

  it('delegantesVigentes y delegadosVigentesDe leen con las fechas de México', async () => {
    const s = servicio();
    await s.crear({ id: 1 }, cuerpo(2, { desde: hoy(), hasta: hoy() }), EMPRESA);
    expect(await s.delegadosVigentesDe(1, EMPRESA)).toEqual([2]);
    expect(await s.delegadosVigentesDe(1, EMPRESA, new Date(Date.now() + 2 * 86_400_000))).toEqual([]);
    expect(await s.delegadosVigentesDe(1, 99)).toEqual([]);
  });
});
