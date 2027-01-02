import { armarDecisiones, disponibilidadDeVehiculo, CUBRE, DecisionesService, puedeDecidir, puedeDecidirExtra } from './decisiones.service';
import { alAprobarVencida, anioDeTrabajo, COMO_SE_DECIDE, contextoDeAusencia, costoEstimado, deFirmas, deRequisiciones, deRh, diasDePrestamo, horarioDeVehiculo, loQueHay, salidaVencida, deMateriales, resumenRh, paraQueTrabajo } from './decisiones-extra';

const contadora = { id: 7, roleKey: 'contabilidad', permissions: ['contabilidad.manage'], email: 'conta@x.mx' };

describe('«Lo que me toca decidir»', () => {
  it('cada grupo sale solo con su permiso; herramientas además exige dirección o Iván', () => {
    expect(puedeDecidir(contadora)).toEqual({ gastos: true, vehiculos: false, herramientas: false, cotizaciones: false });
    expect(puedeDecidir({ id: 1, isSuperAdmin: true }).vehiculos).toBe(true);
    expect(puedeDecidir({ id: 3, permissions: ['tools.manage'], email: 'alguien@x.mx' }).herramientas).toBe(false);
  });

  it('con el permiso pero sin paso en la matriz de rutas no se ofrece: contestaría 403', () => {
    expect(puedeDecidir({ id: 4, roleKey: 'arquitecto', permissions: ['vehicles.review'] }).vehiculos).toBe(false);
    expect(puedeDecidir({ id: 5, roleKey: 'coord_admin', permissions: ['vehicles.review'] }).vehiculos).toBe(true);
    expect(puedeDecidirExtra({ id: 6, roleKey: 'dir_operaciones', permissions: ['procurement.approve', 'console.admin'] })).toMatchObject({ requisiciones: false, multas: false });
    expect(puedeDecidirExtra({ id: 2, roleKey: 'coord_operaciones', permissions: ['activities.manage'] }).multas).toBe(true);
  });

  it('un gasto grande lo enseña pero sin aprobar aquí, con el motivo', () => {
    const r = armarDecisiones({
      actor: contadora,
      gastos: [
        { id: 1, concepto: 'Cable', categoria: 'OFICINA', fechaGasto: new Date('2026-12-20T02:00:00Z'), ticketEvidenciaUrl: '/uploads/expenses/a.jpg', montoSolicitado: '500', usuarioId: 9, fechaSolicitud: new Date('2026-12-19'), usuario: { nombre: 'Ana' } },
        { id: 2, concepto: 'Andamio', montoSolicitado: '999999', usuarioId: 9, usuario: { nombre: 'Ana' } },
      ],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [],
    });
    expect(r.total).toBe(2);
    const [g] = r.grupos;
    expect(g.clave).toBe('gastos');
    expect(g.importe).toBe(1000499);
    expect(g.elementos[0].aprobable).toBe(true);
    // Se decide viendo el ticket: viaja con el gasto y, si falta, se dice.
    expect(g.elementos[0]).toMatchObject({ detalle: 'Oficina · Del 19 dic', comprobante: '/uploads/expenses/a.jpg' });
    expect(g.elementos[1].detalle).toBe('Sin comprobante');
    expect(g.elementos[1].aprobable).toBe(false);
    expect(g.elementos[1].motivoNo).toMatch(/dirección/);
  });

  it('un gasto que la persona capturó para otro no se lo aprueba ella misma', () => {
    const r = armarDecisiones({
      actor: contadora,
      gastos: [{ id: 3, concepto: 'Gas', montoSolicitado: 100, usuarioId: 9, createdById: 7 }],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [],
    });
    expect(r.grupos[0].elementos[0].aprobable).toBe(false);
  });

  it('grupos vacíos no salen; las cotizaciones se abren, no se aprueban a ciegas', () => {
    const r = armarDecisiones({
      actor: { id: 5 },
      gastos: [],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [{ id: 8, folioEnviado: 'NEX-1', clientCompany: 'Acme', projectName: 'CCTV', total: '1200.5' }],
    });
    expect(r.grupos.map((g) => g.clave)).toEqual(['cotizaciones']);
    expect(r.grupos[0].elementos[0]).toMatchObject({ titulo: 'NEX-1 · Acme', detalle: 'CCTV', monto: 1200.5, aprobable: false, href: '/erp/cotizaciones/8' });
  });

  it('lo que se aprueba trae cuándo, para qué y qué', () => {
    const { grupos } = armarDecisiones({
      actor: { id: 1, isSuperAdmin: true },
      gastos: [],
      vehiculos: [
        { id: 3, nombreVehiculo: 'Tornado', fechaInicioSolicitada: new Date('2026-12-27T15:00:00Z'), fechaFinSolicitada: new Date('2026-12-28T00:30:00Z'), proyecto: { title: 'Plantel Norte' }, motivoUso: 'Llevar cable' },
      ],
      herramientas: [{ id: 4, toolName: 'Escalera', startDate: new Date('2026-12-27T00:00:00Z'), expectedReturnDate: new Date('2026-12-30T00:00:00Z'), servicioCliente: { nombre: 'Acme' }, reason: 'Subir cámaras' }],
      cotizaciones: [],
    });
    expect(grupos[0]!.elementos[0]!.detalle).toBe('dom 27 dic, de 09:00 a 18:30 · Plantel Norte · Llevar cable');
    expect(grupos[1]!.elementos[0]!.detalle).toBe('27 dic al 30 dic · Acme · Subir cámaras');
    // Con la primera firma puesta se dice qué falta: volvía a salir igual y parecía que no se había aprobado.
    const conUna = armarDecisiones({ actor: { id: 1, isSuperAdmin: true }, gastos: [], vehiculos: [{ id: 3, approvalStep: 1, motivoUso: 'Llevar cable' }], herramientas: [], cotizaciones: [] });
    expect(conUna.grupos[0]!.elementos[0]!.detalle).toBe('Falta la firma final · Llevar cable');
    expect(horarioDeVehiculo('2026-12-27T15:00:00Z', '2026-12-28T16:00:00Z')).toBe('de dom 27 dic, 09:00 a lun 28 dic, 10:00');
    expect(horarioDeVehiculo(null, null)).toBeNull();
    // Con la hora de quien mira, las mismas palabras que Vehículos en las apps y la web: «hoy», «mañana», «ayer».
    const ahora = new Date('2026-12-27T18:00:00Z');
    expect(horarioDeVehiculo('2026-12-27T15:00:00Z', '2026-12-28T00:30:00Z', ahora)).toBe('hoy, de 09:00 a 18:30');
    expect(horarioDeVehiculo('2026-12-27T15:00:00Z', '2026-12-28T16:00:00Z', ahora)).toBe('de hoy, 09:00 a mañana, 10:00');
    expect(horarioDeVehiculo('2026-12-26T15:00:00Z', null, ahora)).toBe('desde ayer, 09:00');
    expect(horarioDeVehiculo('2026-12-30T15:00:00Z', '2026-12-30T23:00:00Z', ahora)).toBe('mié 30 dic, de 09:00 a 17:00');
    expect(diasDePrestamo('2026-12-27', '2026-12-27')).toBe('27 dic');
    const [, compras] = deRequisiciones([{ id: 1, items: [{ quantity: '2', description: 'Bobina' }, { quantity: '1', description: 'Rack' }], _count: { items: 5 } }]);
    expect(compras[0]!.detalle).toBe('2 × Bobina, 1 × Rack y 3 más · Sin costo estimado');
    // Sin estimado ni compra anterior se avisa en ámbar y se pregunta antes de aprobar: de un toque se aprobaba a ciegas.
    expect(compras[0]).toMatchObject({ alerta: 'Sin costo estimado', confirmar: expect.stringContaining('¿Aprobarla así?') });
    // Del catálogo: lo que ya hay libre en almacén y lo que costó la última vez, para no aprobar a ciegas.
    const bobina = { quantity: '2', description: 'Bobina', product: { stockLevels: [{ quantity: '5', reservedQty: '2' }], purchaseOrderItems: [{ unitPrice: '950' }] } };
    const rack = { quantity: '1', description: 'Rack', product: { stockLevels: [], purchaseOrderItems: [] } };
    expect(deRequisiciones([{ id: 1, items: [bobina] }])[1][0]!.detalle).toBe('2 × Bobina (hay 3) · La última vez costó $1,900.00');
    expect(deRequisiciones([{ id: 1, items: [bobina] }])[1][0]).not.toHaveProperty('confirmar');
    expect(deRequisiciones([{ id: 1, items: [{ quantity: '2', description: 'Bobina', estimatedCost: '900' }] }])[1][0]).not.toHaveProperty('alerta');
    expect(deRequisiciones([{ id: 1, items: [bobina, rack] }])[1][0]!.detalle).toBe('2 × Bobina (hay 3) y 1 × Rack (no hay) · Sin costo estimado');
    expect(costoEstimado([{ quantity: '2', estimatedCost: '900' }, { quantity: '1', estimatedCost: '100.5' }])).toBe(1900.5);
    expect(costoEstimado([{ quantity: '2', estimatedCost: '900' }, { quantity: '1', estimatedCost: null }])).toBeNull();
  });

  it('vehículo: dice si ya es de alguien en esas fechas, antes que lo demás', () => {
    const v = { id: 3, vehicleId: 7, nombreVehiculo: 'Tornado', fechaInicioSolicitada: '2026-12-27T15:00:00Z', fechaFinSolicitada: '2026-12-28T00:30:00Z', motivoUso: 'Llevar cable' };
    const otro = (o: object) => ({ id: 9, vehicleId: 7, fechaInicioAprobada: '2026-12-27T18:00:00Z', fechaFinAprobada: '2026-12-27T23:00:00Z', solicitante: { nombre: 'Ana Solís' }, ...o });
    expect(disponibilidadDeVehiculo(v, [otro({})]).choque).toMatch(/^Ocupado: lo tiene Ana Solís hasta el /);
    expect(disponibilidadDeVehiculo(v, [otro({ vehicleId: 8 }), otro({ id: 3 })])).toEqual({ choque: null, libre: 'Libre en esas fechas' });
    expect(disponibilidadDeVehiculo(v, [otro({ fechaInicioAprobada: '2026-12-29T18:00:00Z', fechaFinAprobada: '2026-12-29T23:00:00Z' })]).libre).toBe('Libre en esas fechas');
    // Sin unidad elegida no se promete nada.
    expect(disponibilidadDeVehiculo({ ...v, vehicleId: null }, [])).toEqual({ choque: null, libre: null });
    const r = armarDecisiones({ actor: { id: 1, isSuperAdmin: true }, gastos: [], vehiculos: [{ ...v, ...disponibilidadDeVehiculo(v, [otro({})]) }], herramientas: [], cotizaciones: [] });
    expect(r.grupos[0]!.elementos[0]!.detalle).toMatch(/^Ocupado: lo tiene Ana Solís .* · dom 27 dic, de 09:00 a 18:30 · Llevar cable$/);
    // Lo que cambia la decisión va también aparte, para pintarlo en ámbar.
    expect(r.grupos[0]!.elementos[0]!.alerta).toMatch(/^Ocupado: lo tiene Ana Solís hasta el /);
    const tarde = armarDecisiones({ actor: { id: 1, isSuperAdmin: true }, gastos: [], vehiculos: [{ ...v, vencida: salidaVencida(v.fechaInicioSolicitada, v.fechaFinSolicitada, new Date('2026-12-27T15:10:00Z')) }], herramientas: [], cotizaciones: [] });
    expect(tarde.grupos[0]!.elementos[0]).toMatchObject({ alerta: 'La hora de salida que pide ya pasó', detalle: 'La hora de salida que pide ya pasó · dom 27 dic, de 09:00 a 18:30 · Llevar cable' });
    expect(salidaVencida(v.fechaInicioSolicitada, v.fechaFinSolicitada, new Date('2026-12-27T14:00:00Z'))).toBeNull();
    expect(salidaVencida(v.fechaInicioSolicitada, v.fechaFinSolicitada, new Date('2026-12-29T14:00:00Z'))).toBe('Las fechas que pide ya pasaron');
    expect(salidaVencida(null, null, new Date())).toBeNull();
    expect(tarde.grupos[0]!.elementos[0]!.confirmar).toBe('La hora de salida que pide ya pasó. Al aprobar, el préstamo empieza desde ese momento y termina como lo pidió: 27 dic 18:30.');
    expect(alAprobarVencida(null, 'Las fechas que pide ya pasaron')).toContain('recházala');
  });

  it('material: dice si el almacén alcanza, contando solo lo libre', () => {
    const cable = (pedida: string, ...niveles: Array<[number, string, string]>) => ({
      pedida,
      product: { name: 'Cable UTP', tipoArticulo: 'MEDIDA', stockLevels: niveles.map(([warehouseId, quantity, reservedQty]) => ({ warehouseId, quantity, reservedQty })) },
    });
    expect(loQueHay([cable('80', [1, '610', '0'])])).toBe('Hay 610 m en almacén');
    expect(loQueHay([cable('80', [1, '610', '0']), cable('5', [1, '10', '0'])])).toBe('Hay de todo en almacén');
    expect(loQueHay([cable('80', [1, '100', '90'])])).toBe('Solo hay 10 m de Cable UTP');
    expect(loQueHay([cable('80', [1, '50', '0'], [2, '50', '0'])])).toBe('Cable UTP: repartido en varios almacenes');
    expect(loQueHay([cable('80')])).toBe('No hay Cable UTP');
    expect(loQueHay([{ pedida: '1', product: { name: 'Sin consultar' } }])).toBeNull();
  });

  it('préstamos de vehículo: solo los del paso que la persona firma; sin empresa no hay bandeja', async () => {
    const prisma: any = {
      expense: { findMany: jest.fn() },
      vehicleControl: { findMany: jest.fn().mockResolvedValue([{ id: 1, approvalStep: 0 }, { id: 2, approvalStep: 1 }]) },
      toolRequest: { findMany: jest.fn() },
      cotizacion: { findMany: jest.fn() },
    };
    const reglas: any = { cadena: jest.fn(async () => ({ chain: [{ role: 'coord_admin' }, { role: 'ceo' }] })) };
    const svc = new DecisionesService(prisma, reglas);
    const liz = { id: 3, roleKey: 'coord_admin', permissions: ['vehicles.review'] };
    const r = await svc.misDecisiones(liz, 1);
    expect(r.grupos[0].elementos.map((e) => e.id)).toEqual([1]);
    await expect(svc.misDecisiones(liz, null)).rejects.toThrow();
  });

  it('no consulta lo que la persona no puede decidir y nunca trae lo suyo', async () => {
    const prisma: any = {
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      vehicleControl: { findMany: jest.fn().mockResolvedValue([]) },
      toolRequest: { findMany: jest.fn().mockResolvedValue([]) },
      cotizacion: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const r = await new DecisionesService(prisma).misDecisiones(contadora, 1);
    expect(r).toEqual({ grupos: [], total: 0, cubre: CUBRE });
    expect(prisma.vehicleControl.findMany).not.toHaveBeenCalled();
    expect(prisma.toolRequest.findMany).not.toHaveBeenCalled();
    expect(prisma.cotizacion.findMany).not.toHaveBeenCalled();
    const where = prisma.expense.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 1, estatusPago: 'Pendiente', NOT: [{ usuarioId: 7 }, { createdById: 7 }] });
  });
});

/** Todo lo que se aprueba sale en el Inicio (21-12-2026), sin pasar por su módulo. */
describe('«Te toca decidir» · viáticos y lo demás que se aprueba', () => {
  const PM = { id: 2, roleKey: 'coord_operaciones', permissions: ['viatics.manage'] };
  const DUENO = { id: 1, roleKey: 'ceo', isSuperAdmin: true, email: 'dueno@x.mx' };
  const ADMIN = { id: 7, roleKey: 'coord_admin', permissions: ['viatics.manage'] };
  const viatico = (id: number, x: object = {}) => ({
    id, usuarioId: 20, companyId: 1, motivo: `Viaje ${id}`, categoria: 'HOSPEDAJE', montoSolicitado: '1200', estatus: 'Pendiente',
    approvalStep: 0, approvalTrail: null, origen: 'SOLICITUD', asignadoPorId: null, fechaSolicitud: new Date('2026-12-21T18:00:00Z'),
    User: { nombre: 'Ana', roleKey: 'ing_campo' }, asignadoPor: null, proyecto: null, ...x,
  });
  const base = (tablas: Record<string, any[]> = {}) =>
    new Proxy({} as any, { get: (_t, tabla: string) => ({ findMany: jest.fn(async () => tablas[tabla] ?? []), findUnique: jest.fn(async () => null) }) });
  const REGLA = { cadena: jest.fn(async (flujo: string) => ({ origen: 'reglas', chain: flujo === 'viaticos' ? [{ role: 'coord_operaciones', label: 'Project manager' }, { role: 'ceo', label: 'Dueño' }] : [{ role: 'coord_operaciones' }, { role: 'ceo' }] })) } as any;
  const claves = (r: { grupos: Array<{ clave: string }> }) => r.grupos.map((g) => g.clave);

  it('cada viático le sale solo a quien le toca firmarlo ahora: primero al project manager, luego al dueño, nunca a administración', async () => {
    const recorte = [{ role: 'coord_operaciones', userId: 2, action: 'approve', at: '', monto: 900 }];
    const tablas = { viatico: [viatico(1), viatico(2, { approvalStep: 1, approvalTrail: recorte })] };
    const svc = () => new DecisionesService(base(tablas), REGLA);
    const delPm = (await svc().misDecisiones(PM, 1)).grupos.find((g) => g.clave === 'viaticos')!;
    expect(delPm.elementos.map((e) => e.id)).toEqual([1]);
    const delDueno = (await svc().misDecisiones(DUENO, 1)).grupos.find((g) => g.clave === 'viaticos')!;
    expect(delDueno.elementos.map((e) => [e.id, e.monto])).toEqual([[2, 900]]);
    expect(delDueno.elementos[0]).toMatchObject({ persona: 'Ana', aprobable: true, href: '/erp/finance/viatics?id=2' });
    expect(claves(await svc().misDecisiones(ADMIN, 1))).not.toContain('viaticos');
  });

  it('el de un proyecto de arquitecto le sale a él y no al project manager (24-12-2026)', async () => {
    const arq = { id: 30, nombre: 'Arquitecta', roleKey: 'arquitecto', isActive: true, companyMemberships: [{ companyId: 1 }] };
    const fila: Record<string, unknown> = viatico(1, { destino: 'PROYECTO', proyectoId: 5, actividadId: null, fechaSolicitud: new Date() });
    // Solo entrega lo que se pide, como la base: si falta el proyecto en el `select`, nadie sabría que es de un arquitecto.
    const prisma = new Proxy({} as any, {
      get: (_t, tabla: string) => ({
        findMany: jest.fn(async ({ select }: any) => (tabla === 'viatico' ? [Object.fromEntries(Object.entries(fila).filter(([k]) => select?.[k]))] : [])),
        findUnique: jest.fn(async () => null),
        findFirst: jest.fn(async () => (tabla === 'operationalProject' ? { responsable: arq } : null)),
      }),
    });
    const de = async (u: object) => claves(await new DecisionesService(prisma, REGLA).misDecisiones(u, 1));
    expect(await de({ id: 30, roleKey: 'arquitecto', permissions: ['viatics.manage'] })).toContain('viaticos');
    expect(await de(PM)).not.toContain('viaticos');
  });

  it('el viático por autorizar dice de qué trabajo es, y si no tiene, también', async () => {
    const Activity = { titulo: 'Instalar cámaras', project: { title: 'Hotel Casa Azul' }, client: null };
    const r = await new DecisionesService(base({ viatico: [viatico(1, { Activity }), viatico(2)] }), REGLA).misDecisiones(PM, 1);
    const [con, sin] = r.grupos.find((g) => g.clave === 'viaticos')!.elementos;
    expect(con.detalle).toContain('Instalar cámaras · Hotel Casa Azul');
    expect(sin.detalle).toContain('Sin actividad ligada');
  });

  it('el grupo dice con qué ruta se decide, y es la misma del módulo', async () => {
    const r = await new DecisionesService(base({ viatico: [viatico(1)] }), REGLA).misDecisiones(PM, 1);
    expect(r.grupos[0]).toMatchObject({
      clave: 'viaticos',
      accion: 'Autorizar',
      decision: {
        aprobar: { metodo: 'PATCH', ruta: 'viatics/{id}/approve', cuerpo: { action: 'approve' } },
        rechazar: { metodo: 'PATCH', ruta: 'viatics/{id}/approve', cuerpo: { action: 'reject' }, campoMotivo: 'note' },
      },
    });
    for (const [clave, d] of Object.entries(COMO_SE_DECIDE)) {
      expect(CUBRE).toContain(clave);
      for (const paso of [d!.aprobar, d!.rechazar]) expect(paso.ruta).toMatch(/^[a-z][a-z\/-]*\/\{id\}(\/[a-z]+)?$/);
      expect(d!.rechazar.campoMotivo).toBeTruthy();
    }
  });

  it('los comprobantes por revisar le salen a administración y a dirección, no al project manager; se abren para ver la foto', async () => {
    const t = (id: number, estado = 'PENDIENTE', monto = 100) => ({ id, estado, monto, fechaHora: '2026-12-20T18:00:00Z', createdAt: '2026-12-21T18:00:00Z' });
    const pagado = viatico(4, { estatus: 'Pagado', montoSolicitado: 500, tickets: [t(1), t(2, 'PENDIENTE', 80), t(3, 'APROBADO', 20)] });
    // En la base simulada todo `viatico` es la misma tabla: a administración no le toca firmar ninguno.
    const r = await new DecisionesService(base({ viatico: [pagado] }), REGLA).misDecisiones(ADMIN, 1);
    expect(r.grupos.find((g) => g.clave === 'ticketsViaticos')).toMatchObject({
      cantidad: 1,
      importe: 180,
      elementos: [{ id: 4, persona: 'Ana', detalle: '2 tickets por revisar', monto: 180, aprobable: false, href: '/erp/finance/viatics?id=4' }],
    });
    expect(CUBRE).toContain('ticketsViaticos');
    expect(puedeDecidirExtra(PM).ticketsViaticos).toBe(false);
    expect(puedeDecidirExtra(DUENO).ticketsViaticos).toBe(true);
  });

  it('multas: su paso, no la que puso; bajas y cambios de personal solo a dirección', async () => {
    const tablas = {
      fine: [{ id: 1, razon: 'Tarde', monto: 100, approvalStep: 0, creadoPorId: 9 }, { id: 2, razon: 'Mía', monto: 100, approvalStep: 0, creadoPorId: 2 }, { id: 3, razon: 'Del otro paso', monto: 100, approvalStep: 1 }],
      userDeactivationRequest: [{ id: 5, motivo: 'RENUNCIA', user: { nombre: 'Beto' } }],
    };
    const pm = { ...PM, permissions: ['viatics.manage', 'activities.manage'] };
    const r = await new DecisionesService(base(tablas), REGLA).misDecisiones(pm, 1);
    expect(r.grupos.find((g) => g.clave === 'multas')!.elementos.map((e) => e.id)).toEqual([1]);
    expect(claves(r)).not.toContain('bajas');
    const d = await new DecisionesService(base(tablas), REGLA).misDecisiones(DUENO, 1);
    expect(d.grupos.find((g) => g.clave === 'bajas')!.elementos[0]).toMatchObject({ titulo: 'Baja de Beto', confirmar: expect.stringContaining('ya no podrá entrar') });
  });

  it('incidencias: a Recursos Humanos, las que faltan por decidir; a dirección, los descuentos por autorizar; a los demás, nada', async () => {
    const fecha = new Date('2026-12-22T00:00:00Z');
    const tablas = {
      incidenciaPersonal: [
        { id: 1, concepto: 'Sin checada de entrada', fecha, version: 'Se me acabó la pila', montoPropuesto: null, causaDescuento: 'DIA_NO_TRABAJADO', user: { nombre: 'Ana' } },
        { id: 2, concepto: 'Herramienta sin regresar', fecha, user: { nombre: 'Beto' } },
      ],
      cargoPorPerdida: [{ incidenciaId: 2 }],
    };
    const de = async (actor: any) => (await new DecisionesService(base(tablas), REGLA).misDecisiones(actor, 1)).grupos.find((g) => g.clave === 'incidencias');
    const rh = await de({ id: 24, roleKey: 'rh', permissions: [] });
    expect(rh).toMatchObject({ titulo: 'Incidencias por decidir', cantidad: 1 });
    expect(rh!.elementos[0]).toMatchObject({ id: 1, aprobable: false, href: '/erp/hr/incidencias?id=1', detalle: expect.stringContaining('Ya escribió su versión') });
    expect(await de(DUENO)).toMatchObject({ titulo: 'Descuentos por autorizar', cantidad: 2, accion: 'Autorizar' });
    expect(await de(PM)).toBeUndefined();
  });

  it('un cliente o una cuenta de sucursal no recibe nada de esto', () => {
    expect(Object.values(puedeDecidirExtra({ id: 1, isClient: true, isSuperAdmin: true, roleKey: 'ceo' })).some(Boolean)).toBe(false);
  });

  it('una fuente caída no deja al Inicio sin las demás', async () => {
    const db = base({ viatico: [viatico(1)] });
    const rota = new Proxy(db, { get: (t, tabla: string) => (tabla === 'solicitudAprobacionRh' ? { findMany: jest.fn(async () => { throw new Error('caída'); }) } : t[tabla]) });
    expect(claves(await new DecisionesService(rota, REGLA).misDecisiones(PM, 1))).toEqual(['viaticos']);
  });

  it('las firmas de flujo se deciden si se sabe qué son; el cierre de una actividad se abre para ver sus fotos', () => {
    const [, e] = deFirmas([
      { id: 1, instance: { id: 11, entityType: 'PURCHASE_ORDER', entityId: 4, workflow: { name: 'Orden de compra' } }, resumen: { titulo: 'Orden de compra OC-4', detalle: 'Proveedor', monto: 900, moneda: 'MXN' } },
      { id: 2, instance: { id: 12, entityType: 'ACTIVITY_CLOSURE', entityId: 5 }, resumen: { titulo: 'AN-5', detalle: null, monto: null, moneda: 'MXN' } },
      { id: 3, instance: { id: 13, entityType: 'RARO', entityId: 6, workflow: { name: 'Otro' } }, resumen: null },
      { id: 4, instance: { id: 14, entityType: 'PURCHASE_ORDER', entityId: 7 }, resumen: { titulo: 'OC', detalle: null, monto: 50, moneda: 'USD' } },
    ]);
    expect(e.map((x) => x.aprobable)).toEqual([true, false, false, true]);
    // En dólares el importe va en el texto: si fuera en `monto` se leería como pesos.
    expect(e[3]).toMatchObject({ monto: null, detalle: '50 USD' });
  });

  it('un gasto que también tiene firma de flujo sale una sola vez', () => {
    const extras = [deFirmas([{ id: 8, instance: { id: 1, entityType: 'EXPENSE', entityId: 3 }, resumen: { titulo: 'Andamio', detalle: null, monto: 9000, moneda: 'MXN' } }])];
    const gasto = { id: 3, concepto: 'Andamio', montoSolicitado: 9000, usuarioId: 9 };
    const nada = { vehiculos: [], herramientas: [], cotizaciones: [] };
    expect(claves(armarDecisiones({ actor: DUENO, gastos: [gasto], ...nada, extras }))).toEqual(['gastos']);
    const sinGasto = armarDecisiones({ actor: DUENO, gastos: [], ...nada, extras });
    expect(claves(sinGasto)).toEqual(['firmas']);
    expect(sinGasto.grupos[0].elementos[0]).not.toHaveProperty('gastoId');
  });

  it('un permiso dice las fechas y los días; un cambio de sueldo, cuánto', () => {
    expect(resumenRh('VACACIONES', { startDate: '2026-12-22', endDate: '2026-12-24', days: 3, reason: 'Viaje' })).toBe('Del mar 22 dic al jue 24 dic (3 días laborables) · Viaje');
    expect(resumenRh('PERMISO', { startDate: '2026-12-22', horaDesde: '16:00', horaHasta: '18:00' })).toBe('mar 22 dic de 16:00 a 18:00 · Sin motivo escrito');
    expect(contextoDeAusencia('VACACIONES', ['Ana', 'Marco', 'Sofía'], 4)).toBe('También faltan Ana, Marco y 1 más · Ha tomado 4 días de vacaciones este año');
    expect(contextoDeAusencia('PERMISO', ['Ana'], 4)).toBe('También falta Ana');
    expect(contextoDeAusencia('CAMBIO_JEFE')).toBe('');
    expect(contextoDeAusencia('VACACIONES', [], 4, false, { dias: 14, tomadas: 1 })).toBe('Nadie más de su equipo falta · Lleva 1 de los 14 días que le tocan por ley');
    expect(contextoDeAusencia('VACACIONES', [], 0, false, { dias: 14, tomadas: 0 })).toContain('No ha tomado ninguno de los 14 días que le tocan por ley');
    expect(contextoDeAusencia('VACACIONES', [], 0, false, { dias: 0, tomadas: 0 })).toContain('todavía no le tocan vacaciones');
    const ingreso = new Date('2024-03-10T00:00:00Z');
    expect(anioDeTrabajo(ingreso, new Date('2027-01-18T00:00:00Z'))).toEqual({ cumplidos: 2, desde: new Date('2026-03-10T00:00:00Z') });
    expect(anioDeTrabajo(ingreso, new Date('2027-03-10T00:00:00Z'))?.cumplidos).toBe(3);
    expect(anioDeTrabajo(ingreso, new Date('2024-01-01T00:00:00Z'))).toBeNull();
    expect(contextoDeAusencia('PERMISO', [], 0, true)).toBe('Cae en fin de semana y no tiene turno puesto · Nadie más de su equipo falta');
    expect(contextoDeAusencia('PERMISO', null, 0, true)).toBe('Cae en fin de semana y no tiene turno puesto');
    expect(resumenRh('AJUSTE_SUELDO', { sueldoAnterior: 1000, sueldoNuevo: 1200 })).toBe('De $1,000.00 a $1,200.00 a la semana');
    expect(deRh([{ id: 1, tipo: 'CAMBIO_JEFE', payload: { jefeNombre: 'Eva' }, user: { nombre: 'Ana' } }])[1][0]).toMatchObject({ titulo: 'Cambio de jefe · Ana', detalle: 'Reportaría a Eva' });
    const permiso = deRh([{ id: 2, tipo: 'PERMISO', payload: {}, user: { nombre: 'Ana' }, finDeSemana: true }, { id: 3, tipo: 'PERMISO', payload: {}, user: { nombre: 'Ana' } }])[1];
    expect(permiso.map((e) => e.alerta)).toEqual(['Cae en fin de semana y no tiene turno puesto', undefined]);
    // Abierto se lee por renglones con nombre, sin la alerta (va aparte, en ámbar).
    const [vacaciones] = deRh([{ id: 4, tipo: 'VACACIONES', payload: { startDate: '2026-12-22', endDate: '2026-12-24', days: 3, reason: 'Viaje' }, user: { nombre: 'Ana' }, choques: [], tomadas: 1, ley: { dias: 14, tomadas: 1 }, finDeSemana: true }])[1];
    expect(vacaciones.datos).toEqual([
      { nombre: 'Cuándo', valor: 'Del mar 22 dic al jue 24 dic (3 días laborables)' },
      { nombre: 'Motivo', valor: 'Viaje' },
      { nombre: 'Su equipo', valor: 'Nadie más de su equipo falta' },
      { nombre: 'Vacaciones', valor: 'Lleva 1 de los 14 días que le tocan por ley' },
    ]);
    expect(deRh([{ id: 5, tipo: 'CAMBIO_JEFE', payload: { jefeNombre: 'Eva' }, user: { nombre: 'Ana' } }])[1][0]).not.toHaveProperty('datos');
  });
});

describe('para qué trabajo se pide', () => {
  it('dice la actividad y su proyecto, sin repetir lo que ya trae el motivo', () => {
    const x = { activity: { titulo: 'Cambiar cámara' }, proyecto: { title: 'Plaza Norte' } };
    expect(paraQueTrabajo(x)).toBe('Cambiar cámara · Plaza Norte');
    expect(paraQueTrabajo(x, 'cambiar cámara')).toBe('Plaza Norte');
    expect(paraQueTrabajo({ actividad: { titulo: 'Entrega' }, servicioCliente: { nombre: 'Entrega' } })).toBe('Entrega');
    expect(paraQueTrabajo({})).toBeNull();
  });

  it('el material trae para cuándo, la actividad y el proyecto', () => {
    const [, [m]] = deMateriales([{ id: 1, items: [], paraCuando: '2026-12-30', activity: { titulo: 'Cablear' }, proyecto: { title: 'Plaza Norte' }, nota: 'Urge' }]);
    expect(m!.detalle).toBe('Para el 30 dic · Cablear · Plaza Norte · Urge');
  });
});
