import {
  correoPorRevisar,
  destinoCorreo,
  estadoDeEventosBrevo,
  folioRecibo,
  huellaCorta,
  modoCorreo,
  normalizarFolioRecibo,
  periodoLargo,
  puedeEmitirRecibos,
  delPeriodo,
  tipoDePago,
  tituloPeriodo,
  siguienteConsecutivo,
  textoConformidad,
  validarFirma,
} from './recibo-reglas';
import { generarReciboPdf } from './recibo-pdf';
import { correoEmitido, correoFirmado } from './recibo-correo';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(900, 1)]);

describe('recibos de nómina: reglas', () => {
  it('emite quien paga la nómina: dirección y el súper admin', () => {
    expect(puedeEmitirRecibos({ email: 'gerencia@nexara.com.mx' })).toBe(true);
    expect(puedeEmitirRecibos({ email: 'GERENCIA@nexara.com.mx ' })).toBe(true);
    expect(puedeEmitirRecibos({ email: 'getzemani.delvalle@nexara.com.mx' })).toBe(true);
    expect(puedeEmitirRecibos({ email: 'otro@ejemplo.test', isSuperAdmin: true })).toBe(true);
    expect(puedeEmitirRecibos({ email: 'finanzas@nexara.com.mx' })).toBe(false);
    expect(puedeEmitirRecibos({ email: null })).toBe(false);
  });

  it('titula una semana como semana y lo demás por sus fechas', () => {
    expect(tituloPeriodo('2026-12-14', '2026-12-20')).toBe('Semana del 14 al 20 de diciembre de 2026');
    expect(tituloPeriodo('2026-12-01', '2026-12-15')).toBe('Del 1 al 15 de diciembre de 2026');
    expect(tituloPeriodo('2026-12-05', '2026-12-05')).toBe('Día 5 de diciembre de 2026');
    expect(delPeriodo('2026-12-14', '2026-12-20')).toBe('de la semana del 14 al 20 de diciembre de 2026');
    expect(tipoDePago('2026-12-01', '2026-12-15')).toBe('Pago de 15 días');
    expect(tipoDePago('2026-12-14', '2026-12-20')).toBe('Pago semanal');
  });

  it('folio consecutivo por año y folio escrito a mano', () => {
    expect(folioRecibo(2026, 12)).toBe('RN-2026-00012');
    expect(siguienteConsecutivo(null)).toBe(1);
    expect(siguienteConsecutivo('RN-2026-00041')).toBe(42);
    expect(normalizarFolioRecibo('rn-2026-12')).toBe('RN-2026-00012');
    expect(normalizarFolioRecibo('AN-0031')).toBeNull();
  });

  it('el correo va en modo prueba si nadie dice lo contrario', () => {
    expect(modoCorreo({})).toBe('prueba');
    expect(modoCorreo({ NOMINA_RECIBOS_CORREO: 'real' })).toBe('real');
    expect(modoCorreo({ NOMINA_RECIBOS_CORREO: 'apagado' })).toBe('apagado');
    expect(destinoCorreo('prueba', 'oscar@nexara.com.mx', 'adam@x.mx')).toEqual({ para: 'adam@x.mx', motivo: null });
    expect(destinoCorreo('prueba', 'oscar@nexara.com.mx', '').para).toBeNull();
    expect(destinoCorreo('real', 'oscar@nexara.com.mx', 'adam@x.mx').para).toBe('oscar@nexara.com.mx');
    expect(destinoCorreo('real', '', 'adam@x.mx').para).toBeNull();
    expect(destinoCorreo('apagado', 'oscar@nexara.com.mx', 'adam@x.mx').para).toBeNull();
  });

  it('lee los eventos de Brevo: apertura, entrega y rebote', () => {
    expect(estadoDeEventosBrevo('ENVIADO', [{ event: 'requests' }]).estado).toBe('ENVIADO');
    const e = estadoDeEventosBrevo('ENVIADO', [
      { event: 'delivered', date: '2026-12-20T10:00:05Z' },
      { event: 'opened', date: '2026-12-20T11:00:00Z' },
      { event: 'opened', date: '2026-12-20T10:30:00Z' },
    ]);
    expect(e.estado).toBe('ABIERTO');
    expect(e.abiertoAt?.toISOString()).toBe('2026-12-20T10:30:00.000Z');
    expect(estadoDeEventosBrevo('ENVIADO', [{ event: 'hardBounces', date: '2026-12-20T10:00:00Z' }]).estado).toBe('REBOTADO');
    expect(estadoDeEventosBrevo('ENVIADO', [{ event: 'delivered', date: '2026-12-20T10:00:00Z' }]).estado).toBe('ENTREGADO');
  });

  it('revisa con Brevo solo lo que falta saber', () => {
    const ahora = new Date('2026-12-20T12:00:00Z');
    expect(correoPorRevisar({ estado: 'ENVIADO', messageId: 'x', revisadoAt: null }, ahora)).toBe(true);
    expect(correoPorRevisar({ estado: 'ABIERTO', messageId: 'x', revisadoAt: null }, ahora)).toBe(false);
    expect(correoPorRevisar({ estado: 'ENVIADO', messageId: null, revisadoAt: null }, ahora)).toBe(false);
    expect(correoPorRevisar({ estado: 'ENVIADO', messageId: 'x', revisadoAt: new Date('2026-12-20T11:58:00Z') }, ahora)).toBe(false);
  });

  it('la firma: PNG con trazo y aceptar la conformidad', () => {
    expect(validarFirma(PNG, true)).toEqual({ ok: true });
    expect(validarFirma(PNG, 'true')).toEqual({ ok: true });
    expect(validarFirma(PNG, false)).toMatchObject({ ok: false });
    expect(validarFirma(null, true)).toMatchObject({ ok: false, error: 'Falta tu firma' });
    expect(validarFirma(Buffer.from('%PDF-1.4 algo largo de verdad'), true)).toMatchObject({ ok: false });
    expect(validarFirma(PNG.subarray(0, 100), true)).toMatchObject({ ok: false });
  });

  it('textos: periodo, conformidad sin paréntesis dobles y huella corta', () => {
    expect(periodoLargo('2026-12-14', '2026-12-20')).toBe('14 al 20 de diciembre de 2026');
    expect(periodoLargo('2026-12-28', '2027-01-03')).toBe('28 de diciembre de 2026 al 3 de enero de 2027');
    const t = textoConformidad({ nombre: 'Oscar', total: '$10.00', totalLetra: '(Diez pesos 00/100 M.N.)', periodo: 'x', empresa: 'NEXARA' });
    expect(t).not.toContain('((');
    expect(huellaCorta('a3f9c2d1e8b7a6f5c4d3')).toBe('A3F9 C2D1 E8B7 A6F5');
  });
});

describe('recibos de nómina: PDF y correos', () => {
  const datos = {
    nombre: 'Oscar Hernández',
    puesto: 'Técnico',
    area: 'Operaciones',
    numeroEmpleado: '14',
    correo: 'oscar@nexara.com.mx',
    semana: '2026-12-14',
    fin: '2026-12-20',
    totalLetra: '(Mil pesos 00/100 M.N.)',
    renglones: [{ concepto: 'Sueldo de la semana', detalle: null, importe: 1000 }],
    pagos: [{ fecha: '2026-12-19', monto: 1000, forma: 'transferencia', conComprobante: true, registroId: 1 }],
    emisor: { nombre: 'Director', puesto: 'Director General' },
    empresa: { nombre: 'NEXARA', rfc: 'XAXX010101000', domicilio: null },
  };

  it('genera el PDF en sus tres estados', async () => {
    for (const estado of ['PENDIENTE_FIRMA', 'FIRMADO', 'ANULADO']) {
      const pdf = await generarReciboPdf({ folio: 'RN-2026-00001', estado, total: 1000, datos, emitidoAt: new Date(), motivoAnulacion: 'prueba' });
      expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
      expect(pdf.length).toBeGreaterThan(2000);
    }
  });

  it('los correos escapan el nombre y llevan la liga al recibo', () => {
    const base = { nombre: '<b>Oscar</b> Ruiz', folio: 'RN-2026-00001', total: 1000, semana: '2026-12-14', fin: '2026-12-20', url: 'https://app.nexara.com.mx/erp/recibos-nomina/1', emisor: 'Director' };
    const c1 = correoEmitido(base);
    expect(c1.html).not.toContain('<b>Oscar</b>');
    expect(c1.html).toContain('/erp/recibos-nomina/1');
    expect(c1.asunto).toContain('firma tu recibo');
    const c2 = correoFirmado({ ...base, firmadoEl: '20/12/2026 10:00' });
    expect(c2.asunto).toBe('Tu recibo de nómina RN-2026-00001 firmado');
    expect(c2.texto).toContain('firmado');
  });
});
