import { checkUrlAccess } from '../common/rbac/url-matrix';
import { ROLES } from '../common/rbac/roles.v2';
import { completarTiempos } from '../activities/tiempo-entrega';
import {
  areaDeTrabajo,
  armarSugerencias,
  limpiarPendiente,
  LISTA_FIJA,
  MAX_SUGERENCIAS,
  normalizarTitulo,
  planDeSugerencia,
  sugerenciaDeDeposito,
  sugerenciaDeCobrar,
  sugerenciaDeTickets,
  sugerenciaDeTimbrar,
  debiaSalir,
  sugerenciasDeAlmacen,
  sugerenciasDeCoordinacion,
  sugerenciaParaAviso,
  type DatosQueSigue,
  sugerenciaDePlan,
} from './que-sigue';

const AHORA = new Date('2026-11-04T16:00:00.000Z');

function datos(cambios: Partial<DatosQueSigue> = {}): DatosQueSigue {
  return {
    area: 'comercial',
    abiertas: [],
    pendientes: [],
    cotizaciones: [],
    contactos: [],
    porRevisar: 0,
    obraSinLigar: 0,
    bancoSinConciliar: 0,
    ultima: null,
    hechasHoy: new Set(),
    hechasSemana: new Set(),
    ahora: AHORA,
    ...cambios,
  };
}

const cotizacion = (id: number, validUntil: string, total = 1000) => ({
  id,
  folio: `NEX-${id}`,
  cliente: `Cliente ${id}`,
  proyecto: null,
  validUntil: new Date(`${validUntil}T00:00:00.000Z`),
  total,
});

const contacto = { id: 3, nombre: 'Eduardo', email: 'e@x.mx', phone: '222', notas: 'Quiere cámaras', createdAt: new Date('2026-11-03T18:00:00.000Z') };

describe('a qué área le toca qué', () => {
  it.each([
    [{ roleKey: 'administrativo', puesto: 'Encargada comercial' }, 'comercial'],
    [{ roleKey: 'administrativo', puesto: 'Administrativo' }, 'comercial'],
    [{ roleKey: 'administrativo', puesto: 'Contador(a) General' }, 'contabilidad'],
    [{ roleKey: 'administrativo', puesto: 'Contabilidad' }, 'contabilidad'],
    [{ roleKey: 'administrativo', puesto: 'Auxiliar Administrativa' }, 'oficina'],
    [{ roleKey: 'ing_soporte', puesto: 'Ingeniero de Campo / Técnico de Campo' }, 'soporte'],
    [{ roleKey: 'ing_campo', puesto: 'Técnico Instalador' }, 'instalacion'],
    [{ roleKey: 'coord_operaciones' }, 'encargado'],
    [{ roleKey: 'enc_soporte' }, 'encargado'],
    [{ roleKey: 'arquitecto' }, 'encargado'],
  ])('%j → %s', (p, area) => {
    expect(areaDeTrabajo(p)).toBe(area);
  });

  it('a dirección no le aplica', () => {
    expect(areaDeTrabajo({ roleKey: 'ceo' })).toBeNull();
    expect(areaDeTrabajo({ roleKey: 'cliente' })).toBeNull();
    expect(areaDeTrabajo({})).toBeNull();
  });
});

describe('el orden de las sugerencias', () => {
  it('primero lo abierto, luego sus pendientes y lo que sabe el sistema; con algo abierto no hay relleno', () => {
    const { sugerencias } = armarSugerencias(
      datos({
        abiertas: [{ id: 9, anNumber: 'AN-0412', titulo: 'Cableado' }],
        pendientes: [{ id: 1, texto: 'Pedir la fianza' }],
        cotizaciones: [cotizacion(70, '2026-11-05', 27685)],
        contactos: [contacto],
      }),
    );
    expect(sugerencias.map((s) => s.tipo)).toEqual(['abierta', 'pendiente', 'cotizacion', 'contacto']);
    const libre = armarSugerencias(datos({ pendientes: [{ id: 1, texto: 'Pedir la fianza' }], cotizaciones: [cotizacion(70, '2026-11-05', 27685)], contactos: [contacto] })).sugerencias;
    expect(libre.map((s) => s.tipo)).toEqual(['pendiente', 'cotizacion', 'contacto', 'fija', 'fija']);
    expect(libre).toHaveLength(MAX_SUGERENCIAS);
    expect(sugerencias[0]).toMatchObject({ accion: 'abrir', href: '/erp/actividades/9' });
    // El nombre abre el aviso, sin «Empieza:» delante: el teléfono corta el título y se perdía lo que importa.
    expect(sugerencias[0].aviso.title).not.toMatch(/^(Empieza|Retoma): /);
    expect(sugerencias[2].detalle).toContain('vence el 05-11');
    expect(sugerencias[2].aviso.title).toBe('Cliente 70 vence el 05-11');
  });

  it('«Retomar» solo si ya la empezó; si no, «Empezar»', () => {
    const titulos = armarSugerencias(
      datos({
        abiertas: [
          { id: 9, anNumber: 'AN-0412', titulo: 'Cableado', empezada: true },
          { id: 10, anNumber: 'AN-0413', titulo: 'Rack', empezada: false },
        ],
      }),
    ).sugerencias.map((s) => s.titulo);
    expect(titulos.slice(0, 2)).toEqual(['Retomar AN-0412', 'Empezar AN-0413']);
  });

  it('sin nada suyo, sale la lista fija de su área', () => {
    const { sugerencias } = armarSugerencias(datos({ area: 'instalacion' }));
    expect(sugerencias.map((s) => s.titulo)).toEqual(LISTA_FIJA.instalacion.map((f) => f.titulo));
  });

  it('lo que debe va antes que las ideas: recoger el vehículo aprobado y comprobar sus viáticos', () => {
    const uno = armarSugerencias(datos({ vehiculoPorRecoger: { id: 7, unidad: 'Nissan NP300' }, viaticosPorComprobar: [{ id: 4, motivo: 'Taxi con equipo' }] })).sugerencias;
    expect(uno.slice(0, 2)).toMatchObject([
      { clave: 'vehiculo:7', titulo: 'Recoger Nissan NP300', accion: 'abrir', href: '/erp/vehiculos' },
      { clave: 'viatico:4', titulo: 'Comprobar tu viático', detalle: 'Taxi con equipo. Faltan tickets.', href: '/erp/finance/viatics' },
    ]);
    const dos = armarSugerencias(datos({ viaticosPorComprobar: [{ id: 5, motivo: null }, { id: 4, motivo: 'Taxi' }] })).sugerencias;
    expect(dos[0]).toMatchObject({ titulo: 'Comprobar 2 viáticos', detalle: 'Faltan tickets.' });
  });

  it('sin nadie a cargo no le pide revisar los tiempos de su equipo', () => {
    const claves = (tieneEquipo: boolean) => armarSugerencias(datos({ area: 'encargado', tieneEquipo })).sugerencias.map((s) => s.clave);
    expect(claves(true)).toContain('fija:tiempos');
    expect(claves(false)).not.toContain('fija:tiempos');
  });

  it('a los encargados les dice lo que espera de su gente, y a Josué la obra sin ligar', () => {
    const { sugerencias } = armarSugerencias(datos({ area: 'encargado', porRevisar: 14, obraSinLigar: 76 }));
    expect(sugerencias[0]).toMatchObject({ tipo: 'revisar', titulo: '14 evidencias de tu equipo esperan', href: '/erp/pizarra?vista=revision' });
    expect(sugerencias[1]).toMatchObject({ tipo: 'obra', href: '/erp/proyectos/obra' });
  });

  it('no repite lo que ya creó: la lista fija por día, la cotización y el contacto por semana', () => {
    const hechas = datos({
      cotizaciones: [cotizacion(70, '2026-11-05'), cotizacion(71, '2026-11-06')],
      contactos: [contacto],
      hechasHoy: new Set([normalizarTitulo(LISTA_FIJA.comercial[0].titulo)]),
      hechasSemana: new Set([normalizarTitulo('Seguir cotización de Cliente 70'), normalizarTitulo('Llamar a Eduardo')]),
    });
    const titulos = armarSugerencias(hechas).sugerencias.map((s) => s.titulo);
    expect(titulos).toContain('Seguir cotización de Cliente 71');
    expect(titulos).not.toContain('Seguir cotización de Cliente 70');
    expect(titulos).not.toContain('Llamar a Eduardo');
    expect(titulos).not.toContain(LISTA_FIJA.comercial[0].titulo);
  });

  it('sigue con su última actividad solo si fue de obra o de un trabajo largo', () => {
    const obra = armarSugerencias(datos({ area: 'instalacion', ultima: { id: 5, titulo: 'Cableado biblioteca Tlaxcala', coreKind: 'tarea' } }));
    expect(obra.sugerencias[0]).toMatchObject({ tipo: 'seguir', clave: 'seguir:5', titulo: 'Seguir con Cableado biblioteca Tlaxcala' });
    const larga = armarSugerencias(datos({ area: 'soporte', ultima: { id: 6, titulo: 'CURSO PANDUIT', tiempoEstandarMin: 410 } }));
    expect(larga.sugerencias[0].tipo).toBe('seguir');
    const corta = armarSugerencias(datos({ area: 'soporte', ultima: { id: 7, titulo: 'Reiniciar un módem', tiempoEstandarMin: 30 } }));
    expect(corta.sugerencias[0].tipo).toBe('fija');
    const yaHoy = armarSugerencias(
      datos({ area: 'instalacion', ultima: { id: 5, titulo: 'Cableado biblioteca', coreKind: 'tarea' }, hechasHoy: new Set(['cableado biblioteca']) }),
    );
    expect(yaHoy.sugerencias[0].tipo).toBe('fija');
  });

  it('el resumen cuenta lo que vence en 7 días, con el dinero', () => {
    const r = armarSugerencias(datos({ cotizaciones: [cotizacion(1, '2026-11-05', 100000), cotizacion(2, '2026-11-08', 134080), cotizacion(3, '2026-12-01', 5)] }));
    expect(r.resumen).toBe('También tienes 2 cotizaciones que vencen esta semana, por $234,080.');
    expect(armarSugerencias(datos({ cotizaciones: [cotizacion(1, '2026-11-05')] })).resumen).toBeNull();
  });
});

describe('lo que crea «Empezar»', () => {
  const d = datos({
    area: 'comercial',
    pendientes: [{ id: 1, texto: 'Pedir la fianza' }],
    cotizaciones: [cotizacion(70, '2026-11-05')],
    contactos: [contacto],
    ultima: { id: 5, titulo: 'Cableado biblioteca', coreKind: 'tarea' },
  });

  it('sale de los datos del servidor, con su tiempo', () => {
    expect(planDeSugerencia('pendiente:1', d)).toEqual({ titulo: 'Pedir la fianza', pendienteId: 1 });
    expect(planDeSugerencia('cotizacion:70', d)).toMatchObject({ titulo: 'Seguir cotización de Cliente 70', minutos: 30 });
    expect(planDeSugerencia('fija:prospectos', d)).toEqual({ titulo: 'Buscar 5 prospectos nuevos', minutos: 60 });
    expect(planDeSugerencia('seguir:5', d)).toEqual({ titulo: 'Cableado biblioteca', copiaDe: 5 });
  });

  it('un contacto a tu nombre dice que es tuyo, y sin teléfono toca escribirle', () => {
    const tuyo = { ...contacto, id: 4, phone: null, esTuyo: true };
    const { sugerencias } = armarSugerencias({ ...d, contactos: [tuyo] });
    const s = sugerencias.find((x) => x.tipo === 'contacto');
    expect(s).toMatchObject({ titulo: 'Escribirle a Eduardo', detalle: 'Está a tu nombre y nadie le ha hablado' });
    expect(s?.aviso?.message).toBe('Está a tu nombre y nadie le ha hablado.');
  });

  it('el contacto lleva sus datos para poder llamarle, porque Core no tiene pantalla de prospectos', () => {
    const plan = planDeSugerencia('contacto:3', d);
    expect(plan).toMatchObject({ titulo: 'Llamar a Eduardo', contactoId: 3, minutos: 20 });
    expect(plan?.indicaciones).toContain('222');
    expect(plan?.indicaciones).toContain('e@x.mx');
    expect(plan?.indicaciones).toContain('Quiere cámaras');
  });

  it('una clave que no es suya o que ya no está no crea nada', () => {
    expect(planDeSugerencia('cotizacion:999', d)).toBeNull();
    expect(planDeSugerencia('pendiente:999', d)).toBeNull();
    expect(planDeSugerencia('seguir:6', d)).toBeNull();
    expect(planDeSugerencia('fija:no-existe', d)).toBeNull();
    expect(planDeSugerencia('abierta:9', d)).toBeNull();
    expect(planDeSugerencia('', d)).toBeNull();
  });
});

describe('lo que espera depósito', () => {
  it('uno dice de quién es; varios, cuántos y cuánto suman', () => {
    expect(sugerenciaDeDeposito([])).toBeNull();
    expect(sugerenciaDeDeposito([{ id: 4, persona: 'Pablo', monto: 350 }])).toMatchObject({ tipo: 'viatico', titulo: 'Depositar un viático', detalle: 'Pablo · $350', href: '/erp/finance/viatics' });
    expect(sugerenciaDeDeposito([{ id: 4, persona: 'Pablo', monto: 350 }, { id: 5, persona: null, monto: 650 }])).toMatchObject({
      titulo: 'Depositar 2 viáticos',
      detalle: 'Ya autorizados · suman $1,000',
    });
  });
});

describe('lo que espera a cada puesto', () => {
  it('una salida que ya pasó su hora se dice, con 15 minutos de gracia', () => {
    const seis40 = new Date('2027-01-01T12:40:00Z');
    expect(debiaSalir(seis40, new Date('2027-01-01T12:50:00Z'))).toBeNull();
    expect(debiaSalir(seis40, new Date('2027-01-01T13:11:00Z'))).toBe('06:40');
    expect(debiaSalir(new Date('2026-12-30T12:40:00Z'), seis40)).toBe('30 dic, 06:40');
    expect(debiaSalir(null, seis40)).toBeNull();
    expect(sugerenciasDeCoordinacion({ salen: 2, sinSalir: 1, fuera: 0, tarde: 0, cual: 'Nissan NP300 · Ana Solís', sinComprobar: [] })).toMatchObject([
      { titulo: '1 vehículo no ha salido', detalle: 'Nissan NP300 · Ana Solís · Ya pasó su hora · 1 por entregar hoy' },
    ]);
  });

  it('vehículos: primero lo que no ha vuelto, luego lo que sale hoy', () => {
    expect(sugerenciasDeCoordinacion({ salen: 0, fuera: 0, tarde: 0, sinComprobar: [] })).toEqual([]);
    expect(sugerenciasDeCoordinacion({ salen: 2, fuera: 1, tarde: 0, sinComprobar: [] })).toMatchObject([
      { tipo: 'vehiculo', titulo: '2 vehículos por entregar hoy', detalle: '1 anda fuera', href: '/erp/vehiculos' },
    ]);
    expect(sugerenciasDeCoordinacion({ salen: 1, fuera: 2, tarde: 1, sinComprobar: [{ persona: 'Ana Solís', falta: 260 }, { persona: 'Pablo Nieto', falta: 40 }, { persona: 'Ana Solís', falta: 100 }] })).toMatchObject([
      { titulo: '1 vehículo no ha regresado', detalle: 'Ya pasó su hora · 1 por entregar hoy · 1 anda fuera' },
      { tipo: 'viatico', titulo: '3 viáticos sin tickets', detalle: 'Ana Solís y Pablo Nieto · faltan $400', href: '/erp/finance/viatics' },
    ]);
    expect(sugerenciasDeCoordinacion({ salen: 0, fuera: 1, tarde: 0, sinComprobar: [] })).toMatchObject([{ titulo: '1 vehículo anda fuera', detalle: null }]);
    expect(sugerenciasDeCoordinacion({ salen: 1, fuera: 0, tarde: 0, cual: 'Tornado · Pablo Nieto', sinComprobar: [] })).toMatchObject([{ titulo: '1 vehículo por entregar hoy', detalle: 'Tornado · Pablo Nieto' }]);
    expect(sugerenciasDeCoordinacion({ salen: 0, fuera: 0, tarde: 0, sinComprobar: [{ persona: 'Ana Solís', falta: 260 }] })).toMatchObject([{ titulo: 'Ana Solís debe tickets', detalle: 'Ya se depositó · faltan $260' }]);
  });

  it('al almacén, lo aprobado que falta entregar', () => {
    expect(sugerenciasDeAlmacen({ herramientas: [], material: [] })).toEqual([]);
    expect(sugerenciasDeAlmacen({ herramientas: [{ nombre: 'Ponchadora', persona: 'Marco Ruiz' }], material: [{ persona: 'Ana' }, { persona: 'Ana' }] })).toMatchObject([
      { tipo: 'puesto', titulo: '1 herramienta por entregar', detalle: 'Ponchadora · Marco Ruiz', href: '/erp/almacen/herramientas' },
      { titulo: '2 pedidos de material por entregar', detalle: 'Ana · ya está apartado', href: '/erp/almacen' },
    ]);
    expect(sugerenciasDeAlmacen({ herramientas: [{ nombre: 'A', persona: 'Uno' }, { nombre: 'B', persona: 'Dos' }, { nombre: 'C', persona: 'Tres' }], material: [] })).toMatchObject([{ titulo: '3 herramientas por entregar', detalle: 'Uno, Dos y 1 más' }]);
  });

  it('a la contadora, lo vencido sin cobrar, sin sumar monedas distintas', () => {
    const f = (cliente: string | null, falta: number, moneda = 'MXN') => ({ cliente, falta, moneda });
    expect(sugerenciaDeCobrar([])).toBeNull();
    expect(sugerenciaDeCobrar([f('Acme', 0)])).toBeNull();
    expect(sugerenciaDeCobrar([f('Acme', 1160)])).toMatchObject({ titulo: '1 factura vencida sin cobrar', detalle: 'Acme · faltan $1,160', href: '/erp/invoicing' });
    expect(sugerenciaDeCobrar([f('Acme', 1000), f('Beta', 500)])).toMatchObject({ titulo: '2 facturas vencidas sin cobrar', detalle: '2 clientes · faltan $1,500' });
    expect(sugerenciaDeCobrar([f('Acme', 1000), f('Acme', 500, 'USD')])?.detalle).toBe('Acme');
  });

  it('a la contadora, los tickets por facturar y cuál se vence primero', () => {
    const t = (monto: number, limite: string | null) => ({ monto, limite: limite ? new Date(limite) : null });
    const hoy = '2026-12-30';
    expect(sugerenciaDeTickets([], hoy)).toBeNull();
    expect(sugerenciaDeTickets([t(480, null)], hoy)).toMatchObject({ titulo: '1 ticket por facturar', detalle: '$480', href: '/erp/finance/viatics' });
    expect(sugerenciaDeTickets([t(480, '2026-12-30')], hoy)?.detalle).toBe('$480 · vence hoy');
    expect(sugerenciaDeTickets([t(480, '2027-01-04'), t(120, '2026-12-31')], hoy)).toMatchObject({ titulo: '2 tickets por facturar', detalle: '$600 · el primero vence el 31-12' });
    expect(sugerenciaDeTickets([t(480, '2026-12-29')], hoy)?.detalle).toBe('$480 · ya venció su plazo');
    expect(sugerenciaDeTickets([t(480, '2026-12-29'), t(20, null)], hoy)?.detalle).toBe('$500 · hay plazos vencidos');
  });

  it('a la contadora, lo que falta timbrar', () => {
    expect(sugerenciaDeTimbrar([])).toBeNull();
    expect(sugerenciaDeTimbrar([0])).toMatchObject({ titulo: '1 factura por timbrar', detalle: 'Está completa y no tiene folio fiscal.', href: '/erp/invoicing' });
    expect(sugerenciaDeTimbrar([0, 0, 0, 0])).toMatchObject({ titulo: '4 facturas por timbrar', detalle: 'Están completas y no tienen folio fiscal.' });
    expect(sugerenciaDeTimbrar([6])?.detalle).toBe('Antes hay que completarla: le faltan datos para timbrarla.');
    expect(sugerenciaDeTimbrar([2], ['RFC del receptor', 'uso de CFDI'])?.detalle).toBe('Antes hay que completarla: le falta RFC y uso de CFDI.');
    expect(sugerenciaDeTimbrar([4], ['RFC del receptor', 'CP fiscal del receptor (CFDI 4.0)', 'RFC del emisor', 'uso de CFDI'])?.detalle).toBe(
      'Antes hay que completarla: le falta RFC, CP fiscal y 1 dato más.',
    );
    expect(sugerenciaDeTimbrar([0, 2])?.detalle).toBe('A 1 le faltan datos.');
    expect(sugerenciaDeTimbrar([1, 2])?.detalle).toContain('a todas');
  });
});

describe('el plan de mañana', () => {
  it('se recuerda desde mediodía, dice la hora y en fin de semana no sale', () => {
    expect(sugerenciaDePlan('lunes 4 de enero', { hour: 11, minute: 0, weekday: 5 }, '17:00')).toBeNull();
    expect(sugerenciaDePlan('lunes 4 de enero', { hour: 14, minute: 0, weekday: 6 }, '17:00')).toBeNull();
    expect(sugerenciaDePlan('lunes 4 de enero', { hour: 14, minute: 0, weekday: 5 }, '17:00')).toMatchObject({
      titulo: 'Manda tu plan para el lunes 4 de enero', detalle: 'Antes de las 17:00', tipo: 'puesto', href: '/erp/supervision',
    });
    expect(sugerenciaDePlan('lunes 4 de enero', { hour: 17, minute: 29, weekday: 5 }, '17:30')?.detalle).toBe('Antes de las 17:30');
    expect(sugerenciaDePlan('lunes 4 de enero', { hour: 17, minute: 0, weekday: 5 }, '17:00')?.detalle).toBe('Era para antes de las 17:00: mándalo ya');
  });
});

describe('el aviso', () => {
  const { sugerencias } = armarSugerencias(datos({ area: 'oficina' }));

  it('cada aviso del día sugiere algo distinto, y da la vuelta', () => {
    expect(sugerenciaParaAviso(sugerencias, 0)).toBe(sugerencias[0]);
    expect(sugerenciaParaAviso(sugerencias, 1)).toBe(sugerencias[1]);
    expect(sugerenciaParaAviso(sugerencias, sugerencias.length)).toBe(sugerencias[0]);
    expect(sugerenciaParaAviso([], 3)).toBeNull();
  });
});

describe('pendientes', () => {
  it('limpia espacios, y rechaza vacío o demasiado largo', () => {
    expect(limpiarPendiente('  Pedir   la fianza ')).toBe('Pedir la fianza');
    expect(limpiarPendiente('   ')).toBeNull();
    expect(limpiarPendiente(null)).toBeNull();
    expect(limpiarPendiente('x'.repeat(201))).toBeNull();
  });
});

describe('tiempo de lo que sale de una lista', () => {
  const base = { titulo: 'Limpiar y ordenar el escritorio', creadoPorId: 8, responsableId: 8 };

  it('manda el de la lista, sin leer el título', () => {
    const { cambios } = completarTiempos(base as never, { lectura: {} as never, ahora: AHORA, tiempoFijoMin: 15 });
    expect(cambios).toMatchObject({ tiempoEstimadoMin: 15, tiempoEstandarMin: 15 });
    expect(cambios.fechaEntregaEsperada).toBeTruthy();
  });

  it('sin él, sigue calculándose como siempre', () => {
    const { cambios } = completarTiempos(base as never, { lectura: {} as never, ahora: AHORA });
    expect(cambios.tiempoEstandarMin).toBeGreaterThan(0);
    expect(cambios.estandarDesglose?.[0]?.concepto).not.toBe('Tiempo de la lista de sugerencias');
  });
});

describe('permisos', () => {
  const PERSONAL = [ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.ENC_SOPORTE, ROLES.COORD_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.ARQUITECTO]; // RH supervisa sin actividades (18-11)

  it.each(PERSONAL)('%s llega a lo suyo', (rol) => {
    expect(checkUrlAccess(rol, '/api/me/que-sigue', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/que-sigue/empezar', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/pendientes', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/pendientes', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/pendientes/5/hecho', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/pendientes/5/empezar', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/me/pendientes/5', 'DELETE').allowed).toBe(true);
  });

  it('un cliente no escribe aquí', () => {
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/me/que-sigue/empezar', 'POST').allowed).toBe(false);
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/me/pendientes', 'POST').allowed).toBe(false);
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/me/pendientes/5', 'DELETE').allowed).toBe(false);
  });
});
