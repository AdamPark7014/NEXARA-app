import { coincideCliente, finalesParecidos, mismoNombre, ultimoMovimiento, ventasEnOrden } from './clientes-finales.js';

const MENDEZ = { id: 1, nombre: 'Consultorio Dra. Méndez', contacto: 'Martha Méndez', telefono: '222 318 4410', correo: 'consultorio@ejemplo.mx', rfc: 'MEMM800101AB1', archivadoAt: null };
const ESTRELLA = { id: 2, nombre: 'Papelería La Estrella', contacto: null, telefono: null, correo: null, rfc: null, archivadoAt: new Date('2026-12-01') };

describe('clientes finales', () => {
  it('se encuentran sin acentos, en cualquier orden, por RFC, correo o teléfono con espacios', () => {
    for (const q of ['mendez', 'mendez consultorio', 'memm8001', 'consultorio@ejemplo', '2223184410', '318 44', '']) expect(coincideCliente(MENDEZ, q)).toBe(true);
    for (const q of ['estrella', '999', '2229990000']) expect(coincideCliente(MENDEZ, q)).toBe(false);
  });

  it('un nombre con números no se confunde con un teléfono', () => {
    expect(coincideCliente({ nombre: 'Farmacia 2000' }, 'farmacia 2000')).toBe(true);
  });

  it('en la ficha va primero lo abierto y luego lo más nuevo, aunque el folio diga otra cosa', () => {
    const v = (id: number, abierta: boolean, asignada: string, fin: string | null) => ({ id, abierta, fechaAsignacion: new Date(asignada), fechaFinalizacion: fin ? new Date(fin) : null });
    const enOrden = ventasEnOrden([v(9, false, '2026-04-01', '2026-04-08'), v(3, true, '2026-02-01', null), v(5, false, '2026-11-01', '2026-11-20'), v(4, false, '2026-12-01', null)]);
    expect(enOrden.map((x) => x.id)).toEqual([3, 4, 5, 9]);
  });

  it('lo último es lo más reciente entre la venta y la cotización', () => {
    const venta = { estatus: 'Finalizada', fechaAsignacion: new Date('2026-12-01'), fechaFinalizacion: new Date('2026-12-12') };
    const cot = { status: 'SENT', createdAt: new Date('2026-12-02'), sentAt: new Date('2026-12-10') };
    expect(ultimoMovimiento(venta, cot)).toEqual({ que: 'venta', fecha: venta.fechaFinalizacion, estado: 'Finalizada' });
    expect(ultimoMovimiento({ ...venta, fechaFinalizacion: null }, cot)?.que).toBe('cotizacion');
    expect(ultimoMovimiento(null, cot)?.que).toBe('cotizacion');
    expect(ultimoMovimiento(null, null)).toBeNull();
  });

  it('avisa del parecido, también si está archivado, y no de sí mismo al editar', () => {
    const [p] = finalesParecidos({ nombre: 'Papeleria la estrella' }, [MENDEZ, ESTRELLA]);
    expect(p).toMatchObject({ id: 2, archivado: true, seguro: true });
    expect(finalesParecidos({ nombre: 'Papelería La Estrella', excluirId: 2 }, [MENDEZ, ESTRELLA])).toEqual([]);
    expect(finalesParecidos({ nombre: 'Otro', rfc: 'memm800101ab1' }, [MENDEZ])[0]?.porque).toBe('Tiene el mismo RFC');
  });

  it('el mismo nombre no depende de acentos ni mayúsculas', () => {
    expect(mismoNombre('PAPELERIA LA ESTRELLA', 'Papelería La Estrella')).toBe(true);
    expect(mismoNombre('Papelería Estrella', 'Papelería La Estrella')).toBe(false);
  });
});
