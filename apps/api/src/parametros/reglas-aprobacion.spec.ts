import { buildApprovalChain } from '../common/rbac/hierarchical-approval';
import { cadenaDeFabrica, cadenaDesdeReglas, validarPasos, type FilaRegla } from './reglas-aprobacion';

const d = (s: string) => new Date(s);
function fila(p: Partial<FilaRegla>): FilaRegla {
  return {
    id: 1,
    flujo: 'viaticos',
    paso: 1,
    etiqueta: 'Paso',
    tipoAprobador: 'ROL',
    rolKey: 'coord_admin',
    montoDesde: null,
    vigenteDesde: d('2026-12-01T00:00:00Z'),
    vigenteHasta: null,
    ...p,
  };
}

describe('cadenaDesdeReglas', () => {
  it('sin filas rige la cadena de fábrica, idéntica a buildApprovalChain', () => {
    for (const flujo of ['viaticos', 'vehicles', 'multas'] as const) {
      for (const monto of [0, 999, 1_000_000]) {
        const r = cadenaDesdeReglas([], flujo, monto, new Date());
        expect(r.origen).toBe('fabrica');
        expect(r.chain).toEqual(buildApprovalChain(flujo, monto));
      }
    }
  });

  it('con filas vigentes usa sus pasos en orden y marca el último como final', () => {
    const filas = [
      fila({ id: 2, paso: 2, rolKey: 'ceo', etiqueta: 'Christian' }),
      fila({ id: 1, paso: 1, rolKey: 'rh', etiqueta: 'RH revisa' }),
    ];
    const r = cadenaDesdeReglas(filas, 'viaticos', 100, d('2026-12-06T00:00:00Z'));
    expect(r.origen).toBe('reglas');
    expect(r.chain.map((s) => s.role)).toEqual(['rh', 'ceo']);
    expect(r.chain[1].isFinal).toBe(true);
    expect(r.chain[0].isFinal).toBeUndefined();
    expect(r.reglaIds).toEqual([1, 2]);
  });

  it('un documento anterior a la regla conserva la cadena con la que nació', () => {
    const filas = [fila({ rolKey: 'rh', vigenteDesde: d('2026-12-06T12:00:00Z') })];
    expect(cadenaDesdeReglas(filas, 'viaticos', 0, d('2026-12-06T11:59:59Z')).origen).toBe('fabrica');
    expect(cadenaDesdeReglas(filas, 'viaticos', 0, d('2026-12-06T12:00:00Z')).chain[0].role).toBe('rh');
  });

  it('una regla cerrada ya no aplica a lo nuevo pero sí a lo que se pidió mientras regía', () => {
    const filas = [
      fila({ id: 1, rolKey: 'rh', vigenteHasta: d('2026-12-05T00:00:00Z') }),
      fila({ id: 2, rolKey: 'dir_admin', vigenteDesde: d('2026-12-05T00:00:00Z') }),
    ];
    expect(cadenaDesdeReglas(filas, 'viaticos', 0, d('2026-12-03T00:00:00Z')).chain[0].role).toBe('rh');
    expect(cadenaDesdeReglas(filas, 'viaticos', 0, d('2026-12-06T00:00:00Z')).chain[0].role).toBe('dir_admin');
  });

  it('los pasos con monto mínimo solo aplican desde ese monto (acepta Decimal como texto)', () => {
    const filas = [
      fila({ id: 1, paso: 1, rolKey: 'coord_admin' }),
      fila({ id: 2, paso: 2, rolKey: 'ceo', montoDesde: '5000.00' }),
    ];
    expect(cadenaDesdeReglas(filas, 'viaticos', 4999.99, d('2026-12-06T00:00:00Z')).chain.map((s) => s.role)).toEqual(['coord_admin']);
    expect(cadenaDesdeReglas(filas, 'viaticos', 5000, d('2026-12-06T00:00:00Z')).chain.map((s) => s.role)).toEqual(['coord_admin', 'ceo']);
  });

  it('ignora otros flujos, tipos que el motor aún no entiende y roles que no existen', () => {
    const filas = [
      fila({ id: 1, flujo: 'multas', rolKey: 'rh' }),
      fila({ id: 2, tipoAprobador: 'PERSONA', rolKey: null }),
      fila({ id: 3, rolKey: 'rol_inventado' }),
      fila({ id: 4, rolKey: 'cliente' }),
    ];
    expect(cadenaDesdeReglas(filas, 'viaticos', 0, d('2026-12-06T00:00:00Z')).origen).toBe('fabrica');
  });
});

describe('cadenaDeFabrica', () => {
  it('enseña la cadena completa con el CEO al final', () => {
    expect(cadenaDeFabrica('viaticos').map((s) => s.role)).toEqual(['coord_operaciones', 'ceo']);
    expect(cadenaDeFabrica('vehicles').map((s) => s.role)).toEqual(buildApprovalChain('vehicles', 0).map((s) => s.role));
  });
});

describe('validarPasos', () => {
  it('acepta una cadena correcta y limpia espacios y montos con formato', () => {
    const r = validarPasos([
      { rolKey: 'coord_admin', etiqueta: '  Gestora   revisa ' },
      { rolKey: 'ceo', etiqueta: 'Christian', montoDesde: '$5,000.456' },
    ]);
    expect(r).toEqual({
      ok: true,
      pasos: [
        { paso: 1, rolKey: 'coord_admin', etiqueta: 'Gestora revisa', montoDesde: null },
        { paso: 2, rolKey: 'ceo', etiqueta: 'Christian', montoDesde: 5000.46 },
      ],
    });
  });

  it.each([
    [[], 'al menos un paso'],
    [[{ rolKey: 'nadie', etiqueta: 'x' }], 'rol'],
    [[{ rolKey: 'super_admin', etiqueta: 'x' }], 'rol'],
    [[{ rolKey: 'ceo', etiqueta: '   ' }], 'nombre'],
    [[{ rolKey: 'ceo', etiqueta: 'x', montoDesde: -1 }], 'monto'],
    [[{ rolKey: 'ceo', etiqueta: 'x', montoDesde: 'abc' }], 'monto'],
    [[{ rolKey: 'ceo', etiqueta: 'x', montoDesde: 10 }], 'sin monto mínimo'],
    [Array.from({ length: 7 }, () => ({ rolKey: 'ceo', etiqueta: 'x' })), 'máximo'],
  ])('rechaza %j', (pasos, texto) => {
    const r = validarPasos(pasos);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain(String(texto).toLowerCase());
  });
});
