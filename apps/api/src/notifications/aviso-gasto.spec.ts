import { destinatariosAvisoGasto, textoAvisoGasto, TIPO_AVISO_GASTO } from './aviso-gasto';

const gasto = { id: 6410, concepto: 'Cable THW y conectores', montoSolicitado: '1284.5', usuarioId: 7, createdById: 9 };

describe('avisos de gastos', () => {
  it('dice qué gasto, cuánto y qué pasó', () => {
    expect(textoAvisoGasto(gasto, 'approved')).toEqual({
      title: 'Gasto autorizado',
      message: 'Se autorizó tu gasto «Cable THW y conectores» de $1,284.50.',
    });
    expect(textoAvisoGasto(gasto, 'paid').message).toBe('Ya se pagó tu gasto «Cable THW y conectores» de $1,284.50.');
  });

  it('el rechazo lleva el motivo y no repite el «Rechazo:» que se pega a la razón', () => {
    const g = { ...gasto, concepto: null, razonGasto: 'Casetas · Rechazo: sin ticket' };
    expect(textoAvisoGasto(g, 'rejected', 'sin ticket').message).toBe('Se rechazó tu gasto «Casetas» de $1,284.50: sin ticket');
    expect(textoAvisoGasto({ ...gasto, concepto: '' }, 'rejected').message).toBe('Se rechazó tu gasto de $1,284.50.');
  });

  it('al regresar la decisión dice a qué estado volvió', () => {
    expect(textoAvisoGasto({ ...gasto, estatusPago: 'Pendiente' }, 'reopened', 'faltó la factura').message).toBe(
      'Tu gasto «Cable THW y conectores» de $1,284.50 volvió a pendiente de autorizar: faltó la factura',
    );
    expect(textoAvisoGasto({ ...gasto, estatusPago: 'Aprobado' }, 'reopened').message).toContain('se deshizo el pago');
  });

  it('avisa a quien lo pidió y a quien lo capturó, nunca a quien decidió', () => {
    expect(destinatariosAvisoGasto(gasto, 1)).toEqual([7, 9]);
    expect(destinatariosAvisoGasto(gasto, 9)).toEqual([7]);
    expect(destinatariosAvisoGasto({ ...gasto, createdById: 7 }, null)).toEqual([7]);
    expect(destinatariosAvisoGasto({ id: 1, usuarioId: null, createdById: null }, 1)).toEqual([]);
  });

  it('cada decisión tiene su tipo del enum', () => {
    expect(Object.values(TIPO_AVISO_GASTO)).toEqual(['EXPENSE_APPROVED', 'EXPENSE_REJECTED', 'EXPENSE_PAID', 'EXPENSE_REOPENED']);
  });
});
