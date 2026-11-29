import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import {
  CLAVES_REGLA,
  REGLAS,
  decidirRegla,
  diasDeAprendizaje,
  esVerdadero,
  interpretarModoRegla,
  modoEfectivo,
  ventanaVencida,
} from './reglas-nuevas';
import { ReglasNuevasController, ReglasNuevasService } from './reglas-nuevas.service';

const CERO = { evaluadas: 0, choques: 0, aplicadas: 0 };

describe('reglas nuevas · piezas puras', () => {
  it('todas nacen en aprendizaje', () => {
    expect(CLAVES_REGLA.length).toBeGreaterThanOrEqual(4);
    for (const clave of CLAVES_REGLA) expect(REGLAS[clave].defecto).toBe('aprendizaje');
  });

  it('un valor ilegible nunca es «activa»: rige el de fábrica', () => {
    expect(interpretarModoRegla(' Activa ')).toBe('activa');
    expect(interpretarModoRegla('APAGADA')).toBe('apagada');
    for (const basura of ['', 'si', 'true', 'activar', null, 7, undefined]) {
      expect(interpretarModoRegla(basura)).toBeNull();
      expect(modoEfectivo('idempotencia_checada', basura, null)).toBe('aprendizaje');
    }
  });

  it('el botón rojo apaga aunque la regla esté activa', () => {
    expect(modoEfectivo('idempotencia_comida', 'activa', 'true')).toBe('apagada');
    expect(modoEfectivo('idempotencia_comida', 'activa', 'false')).toBe('activa');
  });

  it('el botón rojo falla hacia apagar: «sí» en cualquier idioma y cualquier texto que no sea claramente «no»', () => {
    for (const oprimido of ['true', 'TRUE', ' True ', '1', 'si', 'sí', 'on', 'activo', 'Activado', 'encendido', 'yes', 'Y', 'apagadas', 'apagado', 'verdadero', 'Verdadero', 'apagar todo', 'tru', true, 1]) {
      expect(`${String(oprimido)} → ${esVerdadero(oprimido)}`).toBe(`${String(oprimido)} → true`);
      expect(modoEfectivo('idempotencia_comida', 'activa', oprimido)).toBe('apagada');
    }
  });

  it('el botón rojo suelto: vacío, ausente o claramente «no» no apaga nada', () => {
    for (const suelto of ['', '   ', 'false', 'FALSE', '0', 'no', 'No', 'off', 'OFF', 'falso', 'n', 'desactivado', 'inactivo', null, undefined, false, 0]) {
      expect(`${String(suelto)} → ${esVerdadero(suelto)}`).toBe(`${String(suelto)} → false`);
      expect(modoEfectivo('idempotencia_comida', 'activa', suelto)).toBe('activa');
    }
  });

  it('aprendizaje cuenta y no actúa; activa actúa solo si chocaría; apagada ni cuenta', () => {
    expect(decidirRegla('aprendizaje', true, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 1, aplicadas: 0 } });
    expect(decidirRegla('aprendizaje', false, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 0, aplicadas: 0 } });
    expect(decidirRegla('activa', true, CERO)).toEqual({ aplicar: true, conteo: { evaluadas: 1, choques: 1, aplicadas: 1 } });
    expect(decidirRegla('activa', false, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 0, aplicadas: 0 } });
    expect(decidirRegla('apagada', true, CERO)).toEqual({ aplicar: false, conteo: CERO });
  });

  it('días y ventana', () => {
    expect(diasDeAprendizaje('idempotencia_checada', '10')).toBe(10);
    expect(diasDeAprendizaje('idempotencia_checada', '0')).toBe(7);
    expect(diasDeAprendizaje('idempotencia_checada', 'muchos')).toBe(7);
    expect(ventanaVencida('2026-12-01', 3, '2026-12-03')).toBe(false);
    expect(ventanaVencida('2026-12-01', 3, '2026-12-04')).toBe(true);
    expect(ventanaVencida(null, 3, '2026-12-04')).toBe(false);
    expect(ventanaVencida('ayer', 3, '2026-12-04')).toBe(false);
  });
});

describe('ReglasNuevasService', () => {
  const T0 = Date.parse('2026-12-01T18:00:00Z');
  type Fila = { key: string; value: string; updatedAt?: number; id?: number };
  type OrderBy = Array<Record<string, 'asc' | 'desc'>>;
  /**
   * Una base de mentira que se porta como la de verdad: aplica el `where` por prefijo, el `orderBy` que se le pide y
   * el `take`. Sin `orderBy` el orden es indefinido, y aquí sale al revés del de inserción para que se note.
   * Cada fila lleva `updatedAt` e `id` (por omisión, su posición).
   */
  const armar = (filas: Fila[]) => {
    const tabla = filas.map((f, i) => ({ id: f.id ?? i + 1, updatedAt: f.updatedAt ?? i, key: f.key, value: f.value }));
    const findMany = jest.fn(async (args: { where: { key: { startsWith: string } }; orderBy?: OrderBy; select?: unknown; take?: number }) => {
      let salida = tabla.filter((f) => f.key.startsWith(args.where.key.startsWith));
      if (args.orderBy) {
        salida = [...salida].sort((a, b) => {
          for (const criterio of args.orderBy!) {
            const [campo, sentido] = Object.entries(criterio)[0]! as ['updatedAt' | 'id', 'asc' | 'desc'];
            const dif = a[campo] - b[campo];
            if (dif !== 0) return sentido === 'asc' ? dif : -dif;
          }
          return 0;
        });
      } else salida = [...salida].reverse();
      return salida.slice(0, args.take ?? salida.length).map(({ key, value }) => ({ key, value }));
    });
    return { svc: new ReglasNuevasService({ systemSetting: { findMany } } as never), findMany };
  };

  it('sin filas: aprendizaje, cuenta por regla y no aplica', async () => {
    const { svc, findMany } = armar([]);
    expect(await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0 + 1000);
    await svc.decidir('idempotencia_evidencia', { companyId: 2, chocaria: true }, T0 + 2000);
    expect(findMany).toHaveBeenCalledTimes(1);
    const r = await svc.resumen(T0 + 3000);
    const regla = r.reglas.find((x) => x.clave === 'idempotencia_evidencia')!;
    expect(regla).toMatchObject({ modo: 'aprendizaje', dias: 3, listoParaDecidir: false, total: { evaluadas: 3, choques: 2, aplicadas: 0 } });
    expect(r.reglas.find((x) => x.clave === 'idempotencia_checada')!.total).toEqual(CERO);
  });

  it('activa aplica; con ventana vencida y con algo contado avisa que ya se puede decidir', async () => {
    const { svc } = armar([
      { key: 'reglas.idempotencia_comida.modo', value: 'activa' },
      { key: 'reglas.idempotencia_checada.desde', value: '2026-11-20' },
    ]);
    expect(await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: true, modo: 'activa' });
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: false }, T0);
    const r = await svc.resumen(T0);
    expect(r.reglas.find((x) => x.clave === 'idempotencia_checada')).toMatchObject({ modo: 'aprendizaje', listoParaDecidir: true, total: { evaluadas: 1 } });
    expect(r.reglas.find((x) => x.clave === 'idempotencia_comida')).toMatchObject({ modo: 'activa', listoParaDecidir: false, total: { aplicadas: 1 } });
  });

  it('con la ventana vencida pero nada contado (recién desplegado) todavía no hay con qué decidir', async () => {
    const { svc } = armar([{ key: 'reglas.idempotencia_checada.desde', value: '2026-11-20' }]);
    const antes = await svc.resumen(T0);
    expect(antes.reglas.find((x) => x.clave === 'idempotencia_checada')).toMatchObject({ modo: 'aprendizaje', listoParaDecidir: false, total: CERO });
    expect(antes.nota).toContain('se reinician en cada despliegue');
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0 + 1000);
    const despues = await svc.resumen(T0 + 2000);
    expect(despues.reglas.find((x) => x.clave === 'idempotencia_checada')).toMatchObject({ listoParaDecidir: true, total: { evaluadas: 1, choques: 1 } });
  });

  it('la fila más reciente gana: se le pide a la base el orden por fecha y luego por id, y rige el resultado', async () => {
    // Orden físico = orden de inserción; la última decisión de Adam (updatedAt mayor) es la segunda.
    const { svc, findMany } = armar([
      { key: 'reglas.idempotencia_comida.modo', value: 'apagada', updatedAt: 100, id: 4 },
      { key: 'reglas.idempotencia_comida.modo', value: 'activa', updatedAt: 200, id: 3 },
      // Misma fecha: gana la de mayor id (la segunda en el orden pedido, aunque esté primero en la tabla).
      { key: 'reglas.idempotencia_evidencia.modo', value: 'activa', updatedAt: 300, id: 9 },
      { key: 'reglas.idempotencia_evidencia.modo', value: 'apagada', updatedAt: 300, id: 5 },
    ]);
    expect((await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0)).modo).toBe('activa');
    expect((await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0)).modo).toBe('activa');
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: { startsWith: 'reglas.' } }, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: 200 }),
    );
  });

  it('botón rojo y base caída: apagada, sin lanzar', async () => {
    const rojo = armar([{ key: 'reglas.todas.apagadas', value: 'true' }, { key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
    expect(await rojo.svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'apagada' });
    expect((await rojo.svc.resumen(T0)).todasApagadas).toBe(true);

    const caida = armar([]);
    caida.findMany.mockRejectedValue(new Error('base caída'));
    expect(await caida.svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'apagada' });
    // No se insiste hasta pasados 30 s.
    await caida.svc.decidir('idempotencia_comida', { chocaria: true }, T0 + 5_000);
    expect(caida.findMany).toHaveBeenCalledTimes(1);
  });

  it('un botón rojo mal escrito en la base apaga todo igual (no deja las reglas encendidas)', async () => {
    for (const valor of ['activado', 'verdadero', 'encendido', 'yes', 'y', 'apagado', 'apagadas', 'Activo']) {
      const { svc } = armar([{ key: 'reglas.todas.apagadas', value: valor }, { key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
      expect(await svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'apagada' });
      const r = await svc.resumen(T0);
      expect(`${valor} → ${r.todasApagadas}`).toBe(`${valor} → true`);
      expect(r.lecturaOk).toBe(true);
      expect(r.reglas.every((x) => x.modo === 'apagada')).toBe(true);
    }
    // Un «no» claro, o la fila vacía, no apaga nada.
    for (const valor of ['false', 'no', '0', 'off', '']) {
      const { svc } = armar([{ key: 'reglas.todas.apagadas', value: valor }, { key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
      expect(await svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: true, modo: 'activa' });
      expect((await svc.resumen(T0)).todasApagadas).toBe(false);
    }
  });

  it('si la base falla después de haber leído, rige lo último conocido', async () => {
    const { svc, findMany } = armar([{ key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
    expect((await svc.decidir('idempotencia_comida', { chocaria: true }, T0)).modo).toBe('activa');
    findMany.mockRejectedValue(new Error('base caída'));
    expect((await svc.decidir('idempotencia_comida', { chocaria: true }, T0 + 31_000)).modo).toBe('activa');
  });

  describe('resumen distingue «no se pudo leer la base» del botón rojo', () => {
    it('lectura buena: lecturaOk true y la nota solo habla de los conteos', async () => {
      const { svc } = armar([]);
      const r = await svc.resumen(T0);
      expect(r).toMatchObject({ lecturaOk: true, todasApagadas: false, nota: 'Los conteos son de este proceso y se reinician en cada despliegue.' });
    });

    it('base caída desde el arranque: todo rige apagada, pero NO se dice que alguien oprimió el botón rojo', async () => {
      const caida = armar([]);
      caida.findMany.mockRejectedValue(new Error('base caída'));
      const r = await caida.svc.resumen(T0);
      expect(r.lecturaOk).toBe(false);
      expect(r.todasApagadas).toBe(false);
      expect(r.reglas.every((x) => x.modo === 'apagada' && !x.listoParaDecidir)).toBe(true);
      expect(r.nota).toContain('No se pudo leer la base');
      expect(r.nota).toContain('no es el botón rojo');
      expect(r.nota).toContain('se reinician en cada despliegue');
      // Y lo que rige sigue siendo apagada, sin contar nada.
      expect(await caida.svc.decidir('idempotencia_comida', { chocaria: true }, T0 + 1000)).toEqual({ aplicar: false, modo: 'apagada' });
      expect((await caida.svc.resumen(T0 + 2000)).reglas.find((x) => x.clave === 'idempotencia_comida')!.total).toEqual(CERO);
    });

    it('base caída después de haber leído: rige y se muestra lo último leído, con lecturaOk false y la nota lo explica', async () => {
      const sinBoton = armar([{ key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
      expect((await sinBoton.svc.resumen(T0)).lecturaOk).toBe(true);
      sinBoton.findMany.mockRejectedValue(new Error('base caída'));
      const r = await sinBoton.svc.resumen(T0 + 31_000);
      expect(r).toMatchObject({ lecturaOk: false, todasApagadas: false });
      expect(r.reglas.find((x) => x.clave === 'idempotencia_comida')!.modo).toBe('activa');
      expect(r.nota).toContain('No se pudo leer la base');
      expect(r.nota).toContain('lo último que se leyó');

      // Si lo último leído SÍ traía el botón rojo oprimido, eso sí se dice.
      const conBoton = armar([{ key: 'reglas.todas.apagadas', value: 'true' }]);
      await conBoton.svc.resumen(T0);
      conBoton.findMany.mockRejectedValue(new Error('base caída'));
      expect(await conBoton.svc.resumen(T0 + 31_000)).toMatchObject({ lecturaOk: false, todasApagadas: true });
    });

    it('cuando la base vuelve, lecturaOk vuelve a true', async () => {
      const { svc, findMany } = armar([]);
      findMany.mockRejectedValueOnce(new Error('base caída'));
      expect((await svc.resumen(T0)).lecturaOk).toBe(false);
      // Dentro de los 30 s no se insiste; pasados, sí.
      expect((await svc.resumen(T0 + 5_000)).lecturaOk).toBe(false);
      expect(findMany).toHaveBeenCalledTimes(1);
      expect((await svc.resumen(T0 + 31_000)).lecturaOk).toBe(true);
      expect(findMany).toHaveBeenCalledTimes(2);
    });
  });
});

describe('GET /api/reglas-nuevas/resumen · solo la plataforma', () => {
  const armarControlador = () => {
    const svc = new ReglasNuevasService({ systemSetting: { findMany: jest.fn(async () => []) } } as never);
    return new ReglasNuevasController(svc);
  };
  const ceoDeEmpresa = { id: 5, role: 'ADMIN', roleKey: 'ceo', isSuperAdmin: false, permissions: [PERMISSIONS.CONSOLE_ADMIN], companyId: 2 };

  it('mantiene el permiso de consola y además exige ser de la plataforma', () => {
    expect(Reflect.getMetadata('rbac', ReglasNuevasController.prototype.resumen)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
  });

  it('el CEO o el administrador de una empresa (con console.admin) recibe 403 y no ve nada', () => {
    const c = armarControlador();
    expect(() => c.resumen(ceoDeEmpresa)).toThrow(ForbiddenException);
    expect(() => c.resumen(ceoDeEmpresa)).toThrow(/Solo la plataforma/);
    expect(() => c.resumen(undefined)).toThrow(ForbiddenException);
    expect(() => c.resumen({ isSuperAdmin: false, superadmin: false })).toThrow(ForbiddenException);
  });

  it('el superadmin de la plataforma sí lo ve', async () => {
    const c = armarControlador();
    for (const user of [{ ...ceoDeEmpresa, isSuperAdmin: true }, { superadmin: true }, { role: 'super_admin' }, { roleKey: 'super_admin' }]) {
      expect(await c.resumen(user)).toMatchObject({ lecturaOk: true, todasApagadas: false });
    }
  });
});
