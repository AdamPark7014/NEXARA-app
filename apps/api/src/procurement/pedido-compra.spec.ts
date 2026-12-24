import { ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL } from '../common/platform-accounts';
import { PERMISSIONS } from '../common/permissions';
import { checkUrlAccess } from '../common/rbac/url-matrix';
import { ROLES } from '../common/rbac/roles.v2';
import { leerPedido, pedidoPropio } from './pedido-compra';
import { puedePedirCompra } from './pedir-compra-access';

const HOY = '2026-12-24';
const bueno = { title: 'Cable para IPADE', items: [{ description: 'Bobina UTP cat 6', quantity: 2 }] };

describe('quién pide una compra (Adam, 24-12-2026: «Iván, Luis y David»)', () => {
  it('Iván y David por correo; Luis por su permiso', () => {
    expect(puedePedirCompra({ email: ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL, permissions: [] })).toBe(true);
    expect(puedePedirCompra({ email: ' Operaciones@nexara.com.mx ', permissions: [] })).toBe(true);
    expect(puedePedirCompra({ email: 'luis@ejemplo.test', permissions: [PERMISSIONS.PROCUREMENT_REQUEST] })).toBe(true);
  });

  it('otra persona con el mismo rol que Iván o David, no', () => {
    expect(puedePedirCompra({ email: 'otra@ejemplo.test', permissions: [PERMISSIONS.ACTIVITIES_VIEW] })).toBe(false);
    expect(puedePedirCompra(null)).toBe(false);
  });

  it('pedir no abre Compras, y un cliente no llega ni a pedir', () => {
    for (const rol of [ROLES.ADMINISTRATIVO, ROLES.COORD_OPERACIONES]) {
      expect(checkUrlAccess(rol, '/api/me/pedidos-compra', 'POST').allowed).toBe(true);
    }
    // Administrativo pasa la matriz (Mónica captura compras); aprobar lo detiene PROCUREMENT_APPROVE, que no lleva.
    expect(checkUrlAccess(ROLES.COORD_OPERACIONES, '/api/procurement/requisitions/3/approve', 'PATCH').allowed).toBe(false);
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/me/pedidos-compra', 'POST').allowed).toBe(false);
  });
});

describe('lo que se pide', () => {
  it('guarda lo escrito, sin espacios de más y sin costos', () => {
    const p = leerPedido({ ...bueno, title: '  Cable para IPADE ', priority: 'URGENTE', requiredDate: '2026-12-26', items: [{ description: ' Bobina ', quantity: '2.5', estimatedCost: 900, notes: ' azul ' }] }, HOY);
    expect(p).toEqual({ title: 'Cable para IPADE', priority: 'URGENTE', requiredDate: '2026-12-26', items: [{ description: 'Bobina', quantity: 2.5, notes: 'azul' }] });
  });

  it.each([
    [undefined, /para qué/],
    [{ ...bueno, title: ' ' }, /para qué/],
    [{ ...bueno, items: [] }, /al menos un material/],
    [{ ...bueno, items: [{ description: '', quantity: 1 }] }, /renglón 1/],
    [{ ...bueno, items: [{ description: 'Cable', quantity: 0 }] }, /cantidad de «Cable»/],
    [{ ...bueno, items: [{ description: 'Cable' }] }, /cantidad de «Cable»/],
    [{ ...bueno, requiredDate: '2026-12-23' }, /ya pasó/],
    [{ ...bueno, requiredDate: '2026-13-40' }, /Revisa la fecha/],
  ])('%j se devuelve con su motivo', (body, motivo) => {
    expect(() => leerPedido(body, HOY)).toThrow(motivo as RegExp);
  });
});

describe('lo que ve quien pidió', () => {
  const fila = {
    id: 4, reqNumber: 'REQ-4', title: 'Cable', description: null, priority: 'NORMAL', status: 'SUBMITTED', requiredDate: null,
    createdAt: new Date(), approvedAt: null, rejectionReason: null, approvedBy: null,
    items: [{ id: 1, description: 'Bobina', quantity: '2', notes: null, estimatedCost: '900' }],
  };

  it('nunca el costo, y cancela solo mientras nadie decide', () => {
    const p = pedidoPropio(fila as never);
    expect(JSON.stringify(p)).not.toContain('900');
    expect(p).toMatchObject({ estadoTexto: 'Por aprobar', puedeCancelar: true, materiales: [{ cantidad: 2 }] });
    expect(pedidoPropio({ ...fila, status: 'APPROVED' } as never)).toMatchObject({ estadoTexto: 'Aprobado', puedeCancelar: false });
  });
});
