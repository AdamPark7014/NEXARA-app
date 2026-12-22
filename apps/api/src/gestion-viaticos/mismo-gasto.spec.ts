import { compararPapeles, dudaDeLectura, mismoTicketEnOtro, papelDe, parejaDe, parejasPorPreguntar, repetidosSinConfirmar, type Papel } from './mismo-gasto.js';

const papel = (o: Partial<Papel>): Papel => ({ id: 1, estado: 'PENDIENTE', monto: 250.5, dia: '2026-12-11', hora: null, ...o });

describe('dos papeles del mismo gasto', () => {
  it('la misma foto es el mismo gasto, aunque se lea distinto', () => {
    expect(compararPapeles(papel({ hash: 'x', monto: 250.5 }), papel({ id: 2, hash: 'x', monto: 25.05 }))).toBe('mismo');
  });
  it('el voucher de la terminal y la nota del mismo día e importe son un gasto', () => {
    const voucher = papel({ documento: 'PAGO', hora: '14:02', folio: '998', comercio: 'OPERADORA SA DE CV' });
    const nota = papel({ id: 2, documento: 'NOTA', hora: '13:58', folio: 'A-12', comercio: 'La Fonda' });
    expect(compararPapeles(voucher, nota)).toBe('mismo');
    expect(compararPapeles(voucher, { ...nota, hora: null })).toBe('mismo');
  });
  it('la nota y su factura pedida días después son un gasto por confirmar, no dos', () => {
    expect(compararPapeles(papel({ documento: 'NOTA' }), papel({ id: 2, documento: 'FACTURA', dia: '2026-12-15' }))).toBe('posible');
    expect(compararPapeles(papel({ documento: 'NOTA' }), papel({ id: 2, documento: 'FACTURA' }))).toBe('mismo');
  });
  it('dos casetas del mismo precio a distinta hora son dos gastos', () => {
    const ida = papel({ documento: 'NOTA', hora: '08:10', folio: '1', comercio: 'Capufe' });
    const vuelta = papel({ id: 2, documento: 'NOTA', hora: '18:45', folio: '2', comercio: 'Capufe' });
    expect(compararPapeles(ida, vuelta)).toBeNull();
    // Igual si el lector no dijo qué clase de papel es.
    expect(compararPapeles({ ...ida, documento: null }, { ...vuelta, documento: null })).toBeNull();
  });
  it('otro día u otro importe: dos gastos', () => {
    expect(compararPapeles(papel({ documento: 'PAGO' }), papel({ id: 2, documento: 'NOTA', dia: '2026-12-12' }))).toBeNull();
    expect(compararPapeles(papel({ documento: 'PAGO' }), papel({ id: 2, documento: 'NOTA', monto: 250.51 }))).toBeNull();
  });
  it('el mismo ticket fotografiado dos veces: mismo folio, o misma hora y negocio', () => {
    expect(compararPapeles(papel({ folio: 'A 12' }), papel({ id: 2, folio: 'a-12' }))).toBe('mismo');
    expect(compararPapeles(papel({ hora: '14:00', comercio: 'La Fonda' }), papel({ id: 2, hora: '14:00', comercio: 'LA FONDA' }))).toBe('mismo');
    // Dos folios distintos a la misma hora: se pregunta.
    const a = papel({ hora: '14:00', comercio: 'La Fonda', folio: '12' });
    expect(compararPapeles(a, { ...a, id: 2, folio: '13' })).toBe('posible');
  });
  it('mismo importe y sin datos para saberlo: se pregunta', () => {
    expect(compararPapeles(papel({ dia: null }), papel({ id: 2 }))).toBe('posible');
    expect(compararPapeles(papel({ documento: 'PAGO', dia: null }), papel({ id: 2, documento: 'NOTA' }))).toBe('posible');
  });
});

describe('el número impreso en el ticket', () => {
  const a = papel({ folio: 'T-20450', comercio: 'Gasolinera Ejemplo', hora: '12:55' });
  const b = (o: Partial<Papel>) => ({ ...a, id: 2, ...o });
  it('es el mismo ticket aunque se escriba distinto, se lea cortado o falte la hora', () => {
    expect(compararPapeles(a, b({ folio: 't 20450', hora: null }))).toBe('mismo');
    expect(compararPapeles(papel({ folio: '20450 - T9' }), papel({ id: 2, folio: '20450' }))).toBe('mismo');
    expect(compararPapeles(a, b({ folio: '00T20450', dia: null }))).toBe('mismo');
  });
  it('si algo más no coincide, se pregunta: la lectura se equivoca en la fecha, el importe o la hora', () => {
    expect(compararPapeles(a, b({ dia: '2026-11-12' }))).toBe('posible');
    expect(compararPapeles(a, b({ monto: 205.5 }))).toBe('posible');
    expect(compararPapeles(a, b({ hora: '19:10' }))).toBe('posible');
    expect(compararPapeles(a, b({ comercio: 'Gas Ejemp1o' }))).toBe('posible');
  });
  it('el mismo número en otro negocio no basta', () => {
    expect(compararPapeles(a, b({ comercio: 'La Fonda', monto: 80 }))).toBeNull();
    expect(compararPapeles(a, b({ comercio: 'La Fonda', dia: '2026-12-13' }))).toBeNull();
    expect(mismoTicketEnOtro(a, b({ comercio: 'La Fonda', monto: 80 }))).toBe(false);
    // Con otro nombre pero el mismo RFC sí es el mismo negocio.
    expect(compararPapeles({ ...a, rfc: 'EJE010101AAA' }, b({ comercio: 'Operadora', rfc: 'EJE010101AAA' }))).toBe('mismo');
  });
  it('un número corto que se repite otro día es otra compra', () => {
    const fonda = papel({ folio: '12', comercio: 'La Fonda', monto: 80 });
    expect(compararPapeles(fonda, { ...fonda, id: 2, dia: '2026-12-12' })).toBeNull();
  });
  it('se pregunta aunque el respaldo de ese gasto traiga otra hora', () => {
    const v = papel({ id: 3, documento: 'PAGO', hora: '12:40', estado: 'RESPALDO', respaldoDeId: 1 });
    expect(parejaDe(b({ id: 4, documento: 'NOTA', dia: '2026-12-10' }), [{ ...a, documento: 'NOTA' }, v])).toEqual({ ticketId: 1, relacion: 'posible' });
  });
  it('en otro viático: por archivo, por número o por negocio, importe y minuto; nunca solo por importe', () => {
    expect(mismoTicketEnOtro(papel({ hash: 'x' }), papel({ id: 2, hash: 'x', monto: 1 }))).toBe(true);
    expect(mismoTicketEnOtro(a, b({ dia: '2026-11-12' }))).toBe(true);
    expect(mismoTicketEnOtro({ ...a, folio: null }, b({}))).toBe(true);
    // Dos carros en la misma caseta en el mismo minuto: cada ticket trae su número.
    expect(mismoTicketEnOtro(a, b({ folio: 'T-20451' }))).toBe(false);
    // Dos personas comen lo mismo el mismo día.
    expect(mismoTicketEnOtro(papel({ comercio: 'La Fonda' }), papel({ id: 2, comercio: 'La Fonda' }))).toBe(false);
  });
});

describe('un número leído sin seguridad pregunta, no decide (22-12-2026: «que en serio lo lea muy bien»)', () => {
  const a = papel({ folio: 'T-20450', comercio: 'La Fonda', hora: '14:20' });
  const b = (o: Partial<Papel> = {}) => ({ ...a, id: 2, hora: null, ...o });
  it('el mismo número, dudoso en uno: posible, ya no mismo', () => {
    expect(compararPapeles(a, b())).toBe('mismo');
    expect(compararPapeles(a, b({ folioDudoso: true }))).toBe('posible');
    expect(mismoTicketEnOtro(a, b({ folioDudoso: true }))).toBe(true);
  });
  it('la O leída como 0 o la I como 1 se reconoce, y pregunta', () => {
    expect(compararPapeles(a, b({ folio: 'T-2O45O' }))).toBe('posible');
    expect(mismoTicketEnOtro(papel({ folio: 'B-1180', comercio: 'La Fonda' }), papel({ id: 2, folio: '8-ll80', comercio: 'La Fonda' }))).toBe(true);
  });
  it('en otro viático, una cifra que se confunde no lo esconde si todo lo demás es igual', () => {
    const c = b({ hora: '14:20' });
    expect(mismoTicketEnOtro(a, { ...c, folio: 'T-20458' })).toBe(true); // 0 por 8
    expect(mismoTicketEnOtro(a, { ...c, folio: 'T-20451' })).toBe(false); // el ticket que sigue
    expect(mismoTicketEnOtro(a, { ...c, folio: 'T-20451', folioDudoso: true })).toBe(true);
    expect(mismoTicketEnOtro(a, { ...c, folio: 'T-20458', monto: 80 })).toBe(false);
  });
  it('lo que quedó en las notas se lee de regreso: número dudoso y fecha que no cuenta', () => {
    const fila = { id: 1, estado: 'PENDIENTE', monto: 80, fechaHora: '2026-12-11T18:00:00Z', horaTicket: '12:00', folioTicket: 'T-20450' };
    expect(papelDe({ ...fila, notas: `Revisar: ${dudaDeLectura(['fecha', 'folio'])} Otra duda.` })).toMatchObject({ dia: null, folioDudoso: true });
    expect(papelDe({ ...fila, notas: `Revisar: ${dudaDeLectura(['comercio'])} La fecha del ticket es rara.` })).toMatchObject({ dia: '2026-12-11', folioDudoso: false });
    expect(papelDe(fila)).toMatchObject({ dia: '2026-12-11', folioDudoso: false });
    expect(dudaDeLectura(['total'])).toBeNull();
    expect(dudaDeLectura(['comercio', 'folio', 'fecha'])).toBe('No se lee con seguridad: el número del ticket, la fecha y el negocio.');
  });
});

describe('a qué gasto pertenece un papel nuevo', () => {
  const v1 = papel({ id: 1, documento: 'PAGO', hora: '09:00' });
  const n1 = papel({ id: 2, documento: 'NOTA', hora: '09:01', estado: 'RESPALDO', respaldoDeId: 1 });
  it('dos compras iguales el mismo día, cada una con voucher y nota: dos gastos con dos papeles', () => {
    const v2 = papel({ id: 3, documento: 'PAGO', hora: '09:40' });
    expect(parejaDe(v2, [v1, n1])).toBeNull();
    expect(parejaDe(papel({ id: 4, documento: 'NOTA', hora: '09:41' }), [v1, n1, v2])).toEqual({ ticketId: 3, relacion: 'mismo' });
  });
  it('la foto repetida de un respaldo se va con su gasto', () => {
    expect(parejaDe(papel({ id: 5, hash: 'z' }), [v1, { ...n1, hash: 'z' }])).toEqual({ ticketId: 1, relacion: 'mismo' });
  });
  it('lo rechazado o retirado no cuenta como pareja', () => {
    expect(parejaDe(papel({ id: 2, hash: 'x' }), [papel({ hash: 'x', estado: 'RECHAZADO' }), papel({ id: 9, hash: 'x', estado: 'RETIRADO' })])).toBeNull();
  });
  it('lo confirmado como gasto aparte ya no se pregunta, pero un tercero sí', () => {
    const a = papel({ id: 1 });
    const b = papel({ id: 2, gastoDistinto: true });
    expect(parejasPorPreguntar([a, b]).size).toBe(0);
    expect(parejasPorPreguntar([a, b, papel({ id: 3 })]).get(3)).toBe(1);
  });
  it('dos tickets de antes, sin clase de papel, se preguntan', () => {
    expect([...parejasPorPreguntar([papel({ id: 7 }), papel({ id: 8 })])]).toEqual([[8, 7]]);
  });
});

describe('lo que no suma mientras no se confirme', () => {
  const ids = (m: Map<number, number>) => [...m.keys()];
  it('tres iguales sin leer: suma el primero', () => {
    expect(ids(repetidosSinConfirmar([papel({ id: 1 }), papel({ id: 2 }), papel({ id: 3 })]))).toEqual([2, 3]);
  });
  it('si ya hay uno aprobado, suma ese y no el más antiguo', () => {
    expect(ids(repetidosSinConfirmar([papel({ id: 1 }), papel({ id: 2, estado: 'APROBADO' })]))).toEqual([1]);
  });
  it('dos aprobados suman los dos: eso ya lo decidió una persona', () => {
    expect(repetidosSinConfirmar([papel({ id: 1, estado: 'APROBADO' }), papel({ id: 2, estado: 'APROBADO' })]).size).toBe(0);
  });
  it('confirmado por administración, o dicho por quien gastó, suma; el siguiente igual, no', () => {
    expect(repetidosSinConfirmar([papel({ id: 1 }), papel({ id: 2, gastoDistinto: true })]).size).toBe(0);
    expect(repetidosSinConfirmar([papel({ id: 1 }), papel({ id: 2, dichoDistinto: true })]).size).toBe(0);
    expect(ids(repetidosSinConfirmar([papel({ id: 1 }), papel({ id: 2, gastoDistinto: true }), papel({ id: 3 })]))).toEqual([3]);
  });
  it('dos casetas a distinta hora suman; un papel que solo ya cubre el anticipo, repetido, no', () => {
    const ida = papel({ id: 1, documento: 'NOTA', hora: '08:10', comercio: 'Capufe' });
    const vuelta = papel({ id: 2, documento: 'NOTA', hora: '18:45', comercio: 'Capufe' });
    expect(repetidosSinConfirmar([ida, vuelta], 1000).size).toBe(0);
    expect(ids(repetidosSinConfirmar([ida, vuelta], 250))).toEqual([2]);
    expect(ids(repetidosSinConfirmar([ida, { ...vuelta, dia: '2026-12-13' }], 250))).toEqual([2]);
  });
  it('un papel dudoso en medio no descarta a los que sí son gastos distintos', () => {
    const a = papel({ id: 1, hora: '08:10', comercio: 'Capufe' });
    const b = papel({ id: 2 });
    const c = papel({ id: 3, hora: '18:45', comercio: 'Capufe' });
    expect(ids(repetidosSinConfirmar([a, b, c], 1000))).toEqual([2]);
  });
});
