/**
 * Empresa ficticia para recorrer las apps con cada perfil contra el servidor DE VERDAD (`android-perfiles.yml`).
 * Solo corre en una base local y desechable. Personas, clientes y montos son inventados; los correos son los de cada
 * puesto porque varias reglas de permiso los usan. La contraseña llega por `PERFILES_CLAVE` y se genera en cada corrida.
 *
 *   PERFILES_CLAVE=… DATABASE_URL=…@localhost… API=http://localhost:4000/api node scripts/perfiles/sembrar.cjs cuentas|dia
 *
 * `cuentas` escribe en la base; `dia` hace todo por la API, con los mismos cuerpos que mandan las apps, y dice qué falló.
 */
const CLAVE = process.env.PERFILES_CLAVE;
const API = process.env.API || 'http://localhost:4000/api';
if (!CLAVE) throw new Error('Falta PERFILES_CLAVE');

const DOMINIO = '@nexara.com.mx';
// [cuenta, nombre, rol, puesto, jefe]
const PERSONAS = [
  ['gerencia', 'Andrés Villalba', 'ceo', 'Director general', null],
  ['direccion.operaciones', 'Fernando Lara', 'dir_operaciones', 'Supervisor general', 'gerencia'],
  ['operaciones', 'Diego Santillán', 'coord_operaciones', 'Encargado de proyectos', 'direccion.operaciones'],
  ['lizeth.antonio', 'Carmen Ibarra', 'coord_admin', 'Viáticos y vehículos', 'gerencia'],
  ['tere.garcia', 'Rosa Méndez', 'rh', 'Recursos Humanos', 'gerencia'],
  // Como en la empresa: quien lleva herramientas y almacén es de campo, y lo comercial es otra persona.
  ['administracion.ventas', 'Hugo Paredes', 'ing_campo', 'Técnico instalador', 'operaciones'],
  ['daniela.hernandez', 'Irene Montes', 'administrativo', 'Encargada comercial', 'direccion.operaciones'],
  ['finanzas', 'Elena Castro', 'administrativo', 'Contabilidad', 'gerencia'],
  ['qa.arquitecto', 'Jorge Luna', 'arquitecto', 'Arquitecto de obra', 'direccion.operaciones'],
  ['qa.campo', 'Pablo Nieto', 'ing_campo', 'Ingeniero de campo', 'operaciones'],
  ['qa.campo2', 'Marco Ruiz', 'ing_campo', 'Ingeniero de campo', 'operaciones'],
  ['qa.soporte', 'Ana Solís', 'ing_soporte', 'Ingeniera de soporte', 'operaciones'],
  ['qa.diseno', 'Sofía Vega', 'lider_diseno', 'Diseño', 'gerencia'],
];

async function cuentas() {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) throw new Error('Solo en una base local');
  const { PrismaClient } = require('@prisma/client');
  const bcrypt = require('bcryptjs');
  const p = new PrismaClient();
  const empresa = (await p.companyProfile.findFirst({ where: { isPrimary: true } }))
    || (await p.companyProfile.create({ data: { slug: 'nexara', legalName: 'Nexara de prueba', isPrimary: true } }));
  const roles = await p.role.findMany();
  const area = (await p.department.findFirst({ where: { nombre: 'Operaciones' } })) || (await p.department.findFirst());
  // Las migraciones viejas dejan cuentas: aquí no se ve ninguna.
  for (const u of await p.user.findMany({ select: { id: true } })) {
    await p.user.update({ where: { id: u.id }, data: { nombre: `Sin uso ${u.id}`, isActive: false } });
  }
  const passwordHash = await bcrypt.hash(CLAVE, 10);
  const id = {};
  for (const [cuenta, nombre, roleKey, puesto] of PERSONAS) {
    const rol = roles.find((r) => r.orgRoleKey === roleKey) || roles.find((r) => r.orgRoleKey === 'administrativo');
    const datos = {
      nombre, passwordHash, roleKey, roleId: rol.id, departmentId: area.id, puesto, isActive: true,
      passwordChangedAt: new Date(), fechaIngreso: new Date('2024-02-05T12:00:00Z'), locationConsent: true,
    };
    const u = await p.user.upsert({ where: { email: cuenta + DOMINIO }, update: datos, create: { email: cuenta + DOMINIO, ...datos } });
    id[cuenta] = u.id;
    const llave = { userId: u.id, companyId: empresa.id };
    await p.userCompany.upsert({ where: { userId_companyId: llave }, update: { isDefault: true }, create: { ...llave, isDefault: true } });
  }
  for (const [cuenta, , , , jefe] of PERSONAS) {
    if (jefe) await p.user.update({ where: { id: id[cuenta] }, data: { managerId: id[jefe] } });
  }
  // Con su último regreso (kilometraje y gasolina): así la lista y la hoja de cada unidad enseñan su estado, como una unidad con historia.
  for (const [nombre, placas, odometroKm, combustiblePct] of [['Nissan NP300 blanca', 'TRB-41-08', 88240, 60], ['Chevrolet Tornado', 'TSK-77-20', 63120, 50], ['Toyota Hilux gris', 'TPD-52-31', 41870, 75]]) {
    if (!(await p.vehicleAsset.findFirst({ where: { placas } }))) {
      await p.vehicleAsset.create({ data: { nombre, placas, companyId: empresa.id, devolucionFotos: { odometroKm, combustiblePct } } });
    }
  }
  const almacen = await p.warehouse.upsert({
    where: { companyId_code: { companyId: empresa.id, code: 'CENTRAL' } },
    update: { managerId: id['administracion.ventas'] },
    create: { companyId: empresa.id, code: 'CENTRAL', name: 'Almacén central', managerId: id['administracion.ventas'] },
  });
  for (const [sku, name, unitName, quantity] of [['UTP-C6', 'Cable UTP Cat 6', 'metro', 610], ['RJ45-C6', 'Conector RJ45 Cat 6', 'pieza', 200], ['TUB-34', 'Tubo conduit 3/4', 'pieza', 45], ['CAM-4MP', 'Cámara domo 4 MP', 'pieza', 6]]) {
    if (await p.product.findFirst({ where: { sku } })) continue;
    const producto = await p.product.create({ data: { sku, name, unitName, companyId: empresa.id } });
    await p.stockLevel.create({ data: { productId: producto.id, warehouseId: almacen.id, companyId: empresa.id, quantity } });
  }
  // Las entradas y salidas de los últimos días hábiles: sin ellas Nómina y «Mi semana» se veían como si nadie hubiera ido.
  // Una falta y un retardo, para que también se vean.
  const CHECAN = ['operaciones', 'qa.arquitecto', 'qa.campo', 'qa.campo2', 'qa.soporte', 'qa.diseno', 'administracion.ventas', 'daniela.hernandez', 'finanzas', 'direccion.operaciones'];
  const hoyMx = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  const habiles = [];
  for (let n = 1; n <= 14; n++) {
    const d = new Date(new Date(`${hoyMx}T12:00:00Z`).getTime() - n * 86_400_000);
    const clave = d.toISOString().slice(0, 10);
    if (d.getUTCDay() % 6 !== 0 && !['12-25', '01-01'].includes(clave.slice(5))) habiles.push(clave);
  }
  for (const [n, fecha] of habiles.entries()) {
    for (const [i, cuenta] of CHECAN.entries()) {
      if (cuenta === 'qa.campo2' && n === 4) continue;
      const llave = { companyId: empresa.id, userId: id[cuenta] };
      const workDate = new Date(`${fecha}T00:00:00Z`);
      // México no cambia de horario: siempre seis horas menos que UTC.
      const entrada = new Date(new Date(`${fecha}T15:50:00Z`).getTime() + ((i * 3 + n * 2) % 10) * 60_000 + (cuenta === 'qa.campo' && n === 3 ? 45 * 60_000 : 0));
      const salida = new Date(new Date(`${fecha}T18:00:00-06:00`).getTime() + ((i * 5 + n * 7) % 25) * 60_000);
      for (const [type, timestamp] of [['entrada', entrada], ['salida', salida]]) {
        const yaEsta = { ...llave, workDate, type };
        await p.attendance.upsert({ where: { companyId_userId_workDate_type: yaEsta }, update: {}, create: { ...yaEsta, timestamp, origen: 'ANDROID', sitioNombre: 'Oficina' } });
      }
      const minutos = Math.round((salida - entrada) / 60_000);
      await p.attendanceDay.upsert({ where: { companyId_userId_date: { ...llave, date: workDate } }, update: {}, create: { ...llave, date: workDate, totalMinutes: minutos, lastEntryAt: null, isOpen: false } });
    }
  }
  // La falta de Marco espera a Recursos Humanos, como cuando llega sola: su Inicio salía sin nada de su trabajo.
  const falto = habiles[4];
  const lunes = new Date(`${falto}T12:00:00Z`);
  lunes.setUTCDate(lunes.getUTCDate() - ((lunes.getUTCDay() + 6) % 7));
  const clave = `SIN_CHECADA:${id['qa.campo2']}:${falto}`;
  await p.incidenciaPersonal.upsert({
    where: { companyId_clave: { companyId: empresa.id, clave } },
    update: {},
    create: {
      companyId: empresa.id, userId: id['qa.campo2'], fecha: new Date(`${falto}T12:00:00Z`), tipo: 'OTRO', concepto: 'Sin checada de entrada',
      cantidad: 1, semanaNomina: lunes.toISOString().slice(0, 10), origen: 'ASISTENCIA', asunto: 'SIN_CHECADA', clave,
    },
  });
  // Lo que contabilidad persigue: una factura vencida sin cobrar y otra hecha sin timbrar. Inventadas, sin timbre.
  const cliente = (await p.salesClient.findFirst({ where: { name: 'Hotel Mirador', companyId: empresa.id } })) || (await p.salesClient.create({ data: { name: 'Hotel Mirador', companyId: empresa.id } }));
  // El día de México: de noche, el de UTC ya es mañana y la factura de hoy salía con fecha futura.
  const enDias = (n) => new Date(new Date(Date.now() + n * 86_400_000 - 6 * 3_600_000).toISOString().slice(0, 10));
  for (const [invoiceNumber, status, emitida, vence, subtotal] of [['F-0101', 'SENT', -36, -6, 18500], ['F-0102', 'DRAFT', 0, 30, 9200]]) {
    if (await p.invoice.findFirst({ where: { invoiceNumber, companyId: empresa.id } })) continue;
    await p.invoice.create({
      data: {
        invoiceNumber, type: 'ACCOUNTS_RECEIVABLE', status, issueDate: enDias(emitida), dueDate: enDias(vence), clientId: cliente.id, companyId: empresa.id,
        subtotal, taxAmount: subtotal * 0.16, totalAmount: subtotal * 1.16,
      },
    });
  }
  console.log(JSON.stringify(id));
  await p.$disconnect();
}

const sesiones = {};
const numero = {};
async function sesion(cuenta) {
  if (sesiones[cuenta]) return sesiones[cuenta];
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-platform': 'android' },
    body: JSON.stringify({ email: cuenta + DOMINIO, password: CLAVE }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${cuenta} no entra: ${r.status} ${j.message}`);
  numero[cuenta] = j.user?.id;
  return (sesiones[cuenta] = j.access_token || j.accessToken || j.token);
}

const fallas = [];
/** Igual que la app: mismo cuerpo, misma identificación. Lo que no salga queda en la lista y se sigue. */
async function pide(cuenta, metodo, ruta, cuerpo, que) {
  const forma = cuerpo instanceof FormData;
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: {
      authorization: `Bearer ${await sesion(cuenta)}`,
      'x-client-platform': 'android',
      'user-agent': 'NexaraApp/0 (Android 15; recorrido de perfiles)',
      ...(cuerpo && !forma ? { 'content-type': 'application/json' } : {}),
    },
    body: cuerpo ? (forma ? cuerpo : JSON.stringify(cuerpo)) : undefined,
  });
  const texto = await r.text();
  let j;
  try { j = JSON.parse(texto); } catch { j = texto; }
  if (que) {
    console.log(`${r.ok ? 'ok   ' : 'FALLA'} ${que} (${cuenta}) ${r.ok ? '' : `${r.status} ${j?.message ?? texto.slice(0, 200)}`}`);
    if (!r.ok) fallas.push(`${que} (${cuenta}): ${r.status} ${j?.message ?? ''}`);
  }
  return j || {};
}

const LUGAR = { latitude: 19.0414, longitude: -98.2063 };
// La oficina de las capturas está en LUGAR: solo una persona checa fuera, que es lo que la alerta debe señalar.
const LEJOS = { latitude: 19.0652, longitude: -98.2291 };
async function imagen() {
  const sharp = require('sharp');
  const c = () => 60 + Math.floor(Math.random() * 150);
  return sharp({ create: { width: 480, height: 360, channels: 3, background: { r: c(), g: c(), b: c() }, noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).jpeg().toBuffer();
}
const foto = async () => `data:image/jpeg;base64,${(await imagen()).toString('base64')}`;
// Retratos FICTICIOS (generados, nadie real), los mismos de las capturas de Android. Andrés se queda con sus iniciales a propósito.
const CARAS = {
  'direccion.operaciones': 10, operaciones: 2, 'lizeth.antonio': 1, 'tere.garcia': 3, 'administracion.ventas': 12, 'daniela.hernandez': 5,
  finanzas: 9, 'qa.arquitecto': 6, 'qa.campo': 7, 'qa.campo2': 4, 'qa.soporte': 11, 'qa.diseno': 8,
};
const cara = (cuenta) => CARAS[cuenta] && require('fs').readFileSync(require('path').join(
  __dirname, '../../apps/mobile-native/android/app/src/test/resources/caras', `cara-${String(CARAS[cuenta]).padStart(2, '0')}.jpg`,
));
const selfie = async (cuenta) => (cara(cuenta) ? `data:image/jpeg;base64,${cara(cuenta).toString('base64')}` : foto());
async function forma(campos, archivos = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v != null) f.append(k, String(v));
  for (const k of Object.keys(archivos)) f.append(k, new Blob([await imagen()], { type: 'image/jpeg' }), 'foto.jpg');
  return f;
}
const hora = (n) => new Date(Date.now() + n * 36e5).toISOString();
// El día de México, no el de UTC: por la noche un gasto de hoy salía con la fecha de mañana.
const dia = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(Date.now() + n * 864e5));

async function jornada() {
  for (const [cuenta] of PERSONAS) await sesion(cuenta);
  const id = numero;
  if (!id.gerencia) throw new Error('No pude leer a las personas');
  // En un festivo nadie checa entrada: dirección marca que hoy sí se trabaja, como lo haría en Días festivos.
  const festivo = await pide('gerencia', 'GET', '/festivos/mio');
  if (festivo?.festivoHoy) await pide('gerencia', 'PUT', `/festivos/${dia(0)}`, { modo: 'COMPLETA', avisar: false }, 'trabajar hoy, que es festivo');
  for (const c of ['operaciones', 'qa.arquitecto', 'qa.campo', 'qa.campo2', 'qa.soporte', 'qa.diseno', 'administracion.ventas', 'daniela.hernandez', 'finanzas', 'direccion.operaciones']) {
    await pide(c, 'POST', '/attendance', { type: 'entrada', capturedAt: hora(0), ...(c === 'qa.campo2' ? LEJOS : LUGAR), accuracyM: 12, fixAgeMs: 900, mockLocation: false, photoBase64: await selfie(c) }, 'checar entrada');
  }

  // Después de la entrada: sin ella la API no deja trabajar.
  for (const c of Object.keys(CARAS)) {
    const f = new FormData();
    f.append('foto', new Blob([cara(c)], { type: 'image/jpeg' }), 'foto.jpg');
    await pide(c, 'POST', '/me/foto', f, 'foto de perfil');
  }

  const cliente = await pide('daniela.hernandez', 'POST', '/ventas/clientes', { name: 'Colegio Montebello', sectors: ['COMERCIAL'], billingEmail: 'compras@montebello.example' }, 'alta de cliente');
  const proyecto = await pide('operaciones', 'POST', '/operational-projects/alta-rapida', { title: 'Cámaras Plantel Norte', salesClientId: cliente.id }, 'alta rápida de proyecto');
  const proyectoId = proyecto.id ?? proyecto.project?.id;

  const asigna = (de, a, titulo, fin, mas = {}) => pide(de, 'POST', '/activities', {
    titulo, indicaciones: 'Dejar el área limpia y tomar foto de cada equipo.', activityType: 'INTERNAL', creadoPorId: id[de], responsableId: id[a],
    tiempoEstimadoMin: 60, fechaAsignacion: hora(0), fechaEntregaEsperada: hora(fin), fechaMaxima: hora(fin), evidencePhotoRequired: 2, ...mas,
  }, `asignar «${titulo}»`);
  // Lo de escritorio va con su tipo, como al asignar desde la app: sin él, conciliar gastos pedía fotos de cada equipo.
  const OFICINA = { tipoClave: 'operativo.oficina', coreKind: 'administrativa', ticketType: 'OTRO', ticketTypeCustom: 'ADMINISTRATIVA', indicaciones: 'Dejarlo listo hoy y avisar si falta algo.', evidencePhotoRequired: undefined };
  // El trabajo de obra va en su proyecto, como en la vida real: sin él, el Inicio no decía de qué cliente es ni a dónde ir.
  const OBRA = (tipoClave, coreKind, ticketType, ticketTypeCustom, mas = {}) => ({ projectId: proyectoId, tipoClave, coreKind, ticketType, ticketTypeCustom, ...mas });
  const revisada = await asigna('operaciones', 'qa.campo', 'Instalar 4 cámaras en el acceso', 2, OBRA('proyectos.instalacion', 'obra', 'INSTALACION'));
  const grabador = await asigna('operaciones', 'qa.campo', 'Configurar el grabador', 3, OBRA('proyectos.configuracion', 'proyecto', 'OTRO', 'Configuración y soporte remoto'));
  const corriendo = await asigna('operaciones', 'qa.campo2', 'Canalizar el pasillo B', 2, OBRA('proyectos.cableado', 'obra', 'INSTALACION'));
  const enlace = await asigna('operaciones', 'qa.soporte', 'Revisar el enlace del Plantel Norte', 3, OBRA('proyectos.correccion', 'proyecto', 'OTRO', 'Corrección o soporte'));
  await asigna('direccion.operaciones', 'operaciones', 'Revisar material de la semana', 3, OFICINA);
  await asigna('direccion.operaciones', 'qa.arquitecto', 'Levantamiento del Plantel Norte', 3, OBRA('proyectos.levantamiento', 'proyecto', 'OTRO', 'Levantamiento', { indicaciones: 'Medir recorridos y ubicar cada cámara.' }));
  await asigna('gerencia', 'direccion.operaciones', 'Plan de trabajo de mañana', 3, OFICINA);
  await asigna('gerencia', 'qa.diseno', 'Lámina de accesos para el cliente', 3, OBRA('proyectos.planos', 'proyecto', 'OTRO', 'Diseño, CAD y memoria técnica', { indicaciones: 'Una lámina por acceso, con medidas.', evidencePhotoRequired: undefined }));
  await asigna('direccion.operaciones', 'daniela.hernandez', 'Cotizar accesos del Colegio Montebello', 3, { ...OFICINA, indicaciones: 'Con el precio de esta semana.' });
  await asigna('gerencia', 'finanzas', 'Conciliar gastos de la semana', 3, { ...OFICINA, indicaciones: 'Cada gasto con su comprobante.' });

  // Un cliente de Servicios con sucursales: su lista y su ficha nunca se habían visto en las capturas. Inventadas.
  const cadena = await pide('gerencia', 'POST', '/servicios/clientes', { nombre: 'Farmacias Alameda', prefijo: 'FAL' }, 'alta de cliente de servicio');
  for (const [clave, nombre, direccion, ciudad, contactoNombre] of [
    ['A-001', 'Alameda Centro', 'Av. Reforma 120, Centro', 'Puebla', 'Rosa Medina'],
    ['A-002', 'Alameda Angelópolis', 'Blvd. del Niño Poblano 2510', 'Puebla', 'Jorge Lara'],
    ['A-003', 'Alameda Cholula', 'Calle 5 de Mayo 14', 'San Pedro Cholula', null],
    ['A-004', 'Alameda Atlixco', null, 'Atlixco', null],
  ]) await pide('gerencia', 'POST', `/servicios/clientes/${cadena.id}/sucursales`, { clave, nombre, direccion, ciudad, estado: 'Puebla', contactoNombre, contactoTelefono: contactoNombre ? '222 555 0100' : null }, `alta de ${nombre}`);

  const e = `/activity-evidence/${revisada.id}`;
  await pide('qa.campo', 'POST', `/me/activities/${revisada.id}/iniciar`, {}, 'iniciar actividad');
  await pide('qa.campo', 'POST', `${e}/entry-photo`, { photoUrl: await foto(), ...LUGAR }, 'foto de entrada');
  for (let n = 0; n < 2; n++) await pide('qa.campo', 'POST', `${e}/evidence-photos/draft`, { photoUrl: await foto(), photoGeo: LUGAR }, 'foto de evidencia');
  await pide('qa.campo', 'POST', `${e}/evidence-photos`, { photoUrls: [], photoGeo: [] }, 'enviar evidencias');
  await pide('qa.campo', 'POST', `${e}/service-sheet-data`, { observaciones: 'Cuatro cámaras funcionando y grabando.' }, 'hoja de servicio');
  await pide('qa.campo', 'POST', `${e}/exit-photo`, { photoUrl: await foto(), ...LUGAR }, 'foto final');
  await pide('qa.campo2', 'POST', `/me/activities/${corriendo.id}/iniciar`, {}, 'iniciar actividad');

  // Todo viático y todo vehículo va ligado a una actividad que ya existe (Adam, 28-12-2026).
  const viatico = async (de, monto, motivo, categoria, actividad) => pide(de, 'POST', '/viatics', await forma({ montoSolicitado: monto, motivo, categoria, actividadId: actividad.id }), `pedir viático de $${monto}`);
  await viatico('qa.campo', 350, 'Gasolina al Plantel Norte', 'COMBUSTIBLE', grabador);
  const porFirmar = await viatico('qa.campo2', 480, 'Comida del equipo', 'ALIMENTACION', corriendo);
  const pagado = await viatico('qa.soporte', 260, 'Taxi con equipo', 'TRANSPORTE', enlace);
  for (const v of [porFirmar, pagado]) await pide('operaciones', 'PATCH', `/viatics/${v.id}/approve`, { action: 'approve' }, 'visto bueno del encargado');
  await pide('gerencia', 'PATCH', `/viatics/${pagado.id}/approve`, { action: 'approve' }, 'autorizar viático');
  await pide('lizeth.antonio', 'POST', `/viatics/panel/${pagado.id}/pagar`, await forma({ monto: 260 }, { comprobante: 1 }), 'pagar viático');

  const unidades = await pide('qa.campo', 'GET', '/vehicles/inventory', null, 'ver unidades');
  const pideUnidad = (de, n, desde, hasta, motivoUso, actividad) => pide(de, 'POST', '/vehicles', { actividadId: actividad.id, vehicleId: unidades.find((u) => u.nombre.startsWith(n))?.id, motivoUso, fechaInicioSolicitada: hora(desde), fechaFinSolicitada: hora(hasta) }, 'pedir vehículo');
  await pideUnidad('qa.campo', 'Chevrolet', 0.1, 5, 'Llevar cámaras y escalera', grabador);
  const prestada = await pideUnidad('qa.soporte', 'Nissan', 0.1, 4, 'Mantenimiento en sitio', enlace);
  for (const q of ['lizeth.antonio', 'gerencia']) await pide(q, 'PATCH', `/vehicles/${prestada.id}/approve`, { action: 'approve' }, 'autorizar vehículo');

  for (const [toolName, model, serialNumber] of [['Taladro inalámbrico', 'DCD771', 'TL-0091'], ['Ponchadora de red', 'RJ45 Pro', 'PN-0233'], ['Escalera de tijera', '6 peldaños', 'ES-0014']]) {
    await pide('administracion.ventas', 'POST', '/tool-requests/inventory', await forma({ toolName, model, serialNumber }, { panoramicPhoto: 1, serialPhoto: 1 }), `alta de herramienta ${toolName}`);
  }
  const libres = await pide('qa.campo', 'GET', '/tool-requests/inventory/search?q=a');
  if (libres[0]) await pide('qa.campo', 'POST', '/tool-requests', { usuarioId: id['qa.campo'], inventoryItemId: libres[0].id, reason: 'Fijar las cámaras del acceso', startDate: hora(1), expectedReturnDate: hora(6), destino: 'PROYECTO', proyectoId }, 'pedir herramienta');
  const encargado = 'administracion.ventas';
  if (libres[1]) await pide(encargado, 'POST', '/tool-requests/asignar', { usuarioId: id['qa.campo2'], inventoryItemIds: [libres[1].id], actividadId: corriendo.id, startDate: hora(0.1), expectedReturnDate: hora(6) }, 'asignar herramienta');

  const material = async (de, q, cantidad) => ({ productId: (await pide(de, 'GET', `/stock/material/catalogo?q=${encodeURIComponent(q)}`))[0]?.productId, cantidad });
  await pide('qa.campo', 'POST', '/stock/material', { items: [await material('qa.campo', 'cable', 80), await material('qa.campo', 'conector', 20)], destino: 'PROYECTO', proyectoId, nota: 'Para el acceso' }, 'pedir material');
  await pide(encargado, 'POST', '/stock/material/asignar', { usuarioId: id['qa.campo2'], items: [await material(encargado, 'tubo', 12)], actividadId: corriendo.id }, 'asignar material');

  await pide('qa.campo', 'POST', '/ausencias/solicitar', { tipo: 'PERSONAL', desde: dia(12), hasta: dia(12), motivo: 'Cita médica', horaDesde: '16:00', horaHasta: '18:00' }, 'pedir permiso');
  await pide('qa.soporte', 'POST', '/ausencias/solicitar', { tipo: 'VACATION', desde: dia(20), hasta: dia(24), motivo: 'Viaje familiar' }, 'pedir vacaciones');
  await pide('daniela.hernandez', 'POST', '/me/pedidos-compra', { title: 'Cable para Plantel Norte', priority: 'MEDIA', items: [{ description: 'Bobina UTP Cat 6', quantity: 2 }] }, 'pedir compra');
  await pide('finanzas', 'POST', '/expenses', await forma({ concepto: 'Papelería', monto: 850, categoria: 'Papelería', esRecurrente: false, fecha: dia(0) }, { ticketEvidencia: 1 }), 'registrar gasto');

  await pide('daniela.hernandez', 'POST', '/cotizaciones', {
    segmento: 'COMERCIAL', salesClientId: cliente.id, clientName: 'Colegio Montebello', trabajo: 'OTRO', projectName: 'Accesos del Plantel Norte',
    issueDate: dia(0), validUntil: dia(15), depositPercent: 50, marginPercent: 20, conIva: true, currency: 'MXN', marginMode: 'ANTES_IVA',
    items: [{ name: 'Cámara IP 4 MP', unit: 'pza', qty: 4, unitPrice: 1890, unitCost: 1200, discount: 0, tax: 16 }, { name: 'Grabador de 16 canales', unit: 'pza', qty: 1, unitPrice: 7450, unitCost: 5100, discount: 0, tax: 16 }],
  }, 'crear cotización');
  await pide('tere.garcia', 'POST', '/reuniones', { tipo: 'DIARIA', fecha: dia(1), titulo: 'Arranque del día', asistentes: [id.operaciones, id['qa.campo']] }, 'agendar reunión');

  console.log(fallas.length ? `\n${fallas.length} no salieron:\n- ${fallas.join('\n- ')}` : '\nTodo salió.');
}

({ cuentas, dia: jornada })[process.argv[2]]().catch((e) => { console.error(e.message); process.exit(1); });
