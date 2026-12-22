import { cotejarLecturas } from './cotejar-lecturas.js';
import { ESQUEMA_TICKET, PROMPT_TICKET, folioDelTicket, limpiarTicket } from './lectura-ia.js';
import { medidasTicket } from './foto-ticket.js';

const crudo = { total: 663, fecha: '2026-12-10', hora: '14:20', comercio: 'La Fonda', folio: 'T-20450', tipo: 'COMIDA', esTicket: true, legible: true, dudosos: [] as string[] };
const lee = (extra: Record<string, unknown> = {}) => limpiarTicket({ ...crudo, ...extra });

describe('dos lecturas del mismo ticket', () => {
  it('si coinciden, no hay duda', () => {
    const r = cotejarLecturas(lee(), lee({ comercio: 'LA FONDA SA DE CV', folio: 'T 20450' }));
    expect(r).toMatchObject({ importe: 663, folio: 'T-20450', fecha: '2026-12-10', dudosos: [], revisar: false, motivoRevision: null });
  });

  it('dos totales distintos: dice los dos y pide revisión', () => {
    const r = cotejarLecturas(lee(), lee({ total: 683 }));
    expect(r).toMatchObject({ importe: 663, revisar: true, confianza: 'baja', dudosos: ['total'] });
    expect(r.motivoRevision).toBe('El total no se lee con seguridad: puede ser $663.00 o $683.00.');
  });

  it('dos totales que se confirman cada uno en su lectura también piden revisión', () => {
    const r = cotejarLecturas(lee({ totalEnLetra: 663 }), lee({ total: 683, totalEnLetra: 683 }));
    expect(r).toMatchObject({ revisar: true, confianza: 'baja' });
  });

  it('el total que otra cifra confirma le gana a una lectura que no cuadra consigo misma', () => {
    const r = cotejarLecturas(lee({ total: 683, subtotal: 500, iva: 80 }), lee({ subtotal: 571.55, iva: 91.45 }));
    expect(r).toMatchObject({ importe: 663, confianza: 'alta', revisar: false, motivoRevision: null });
  });

  it('un total que solo salió en una lectura es dudoso, salvo que otra cifra lo confirme', () => {
    expect(cotejarLecturas(lee({ total: null, legible: false }), lee()).motivoRevision).toContain('solo salió en una de dos lecturas');
    expect(cotejarLecturas(lee({ total: null, legible: false }), lee({ totalEnLetra: 663 }))).toMatchObject({ importe: 663, motivoRevision: null });
  });

  it.each([
    ['T-20456', 'otro dígito', 'T-20450'],
    [null, 'solo una lo leyó', 'T-20450'],
    ['20450-0098', 'una lo leyó cortado', '20450-0098'],
  ])('el número %s (%s) queda dudoso', (folio, _caso, guardado) => {
    const base = folio === '20450-0098' ? lee({ folio: '20450' }) : lee();
    expect(cotejarLecturas(base, lee({ folio }))).toMatchObject({ folio: guardado, dudosos: ['folio'], motivoRevision: null });
  });

  it('la fecha distinta es dudosa; la hora y el RFC que no coinciden se dejan sin leer', () => {
    const r = cotejarLecturas(lee({ rfc: 'AAA010101AAA' }), lee({ fecha: '2026-12-16', hora: '11:20', rfc: 'AAA010101AAB' }));
    expect(r).toMatchObject({ dudosos: ['fecha'], hora: null, rfc: null });
  });

  it('dos negocios sin nada en común: dudoso', () => {
    expect(cotejarLecturas(lee(), lee({ comercio: 'Gasolinera Ejemplo' })).dudosos).toEqual(['comercio']);
  });

  it('una sola lectura que duda no basta si las dos leyeron lo mismo; si dudan las dos, sí', () => {
    const duda = { dudosos: ['total', 'folio', 'fecha'] };
    expect(cotejarLecturas(lee(duda), lee())).toMatchObject({ dudosos: [], motivoRevision: null, revisar: false });
    expect(cotejarLecturas(lee(duda), lee(duda))).toMatchObject({ dudosos: ['total', 'folio', 'fecha'], revisar: true });
  });

  it('si una dice que no es un ticket, se queda con la otra y lo avisa', () => {
    expect(cotejarLecturas(lee({ esTicket: false }), lee())).toMatchObject({ esTicket: true, importe: 663, revisar: true });
  });
});

describe('lo que la IA dice que no ve bien', () => {
  it('se conserva por dato, sin inventar los que no leyó', () => {
    const r = lee({ folio: null, dudosos: ['total', 'folio', 'fecha', 'otra cosa'] });
    expect(r).toMatchObject({ dudosos: ['total', 'fecha'], revisar: true, confianza: 'baja', motivoRevision: 'El total no se lee con seguridad.' });
  });
  it('un total confirmado por otra cifra del ticket ya no es dudoso', () => {
    expect(lee({ totalEnLetra: 663, dudosos: ['total'] })).toMatchObject({ dudosos: [], confianza: 'alta', revisar: false });
  });
  it('un día que no existe no es una fecha', () => {
    expect(lee({ fecha: '2026-02-31' }).fecha).toBeNull();
    expect(lee({ fecha: '2026-13-01' }).fecha).toBeNull();
  });
  it.each(['PL/1234/EXP/ES/2015', '10/12/2026', '2026-12-10', '14:20'])('«%s» no es el número del ticket', (v) => {
    expect(folioDelTicket(v)).toBeNull();
  });
  it('un número con año o con guiones sí lo es', () => {
    expect(folioDelTicket('2026-1234')).toBe('2026-1234');
    expect(folioDelTicket('PL-20450')).toBe('PL-20450');
    expect(folioDelTicket('01-02-123456')).toBe('01-02-123456');
    expect(folioDelTicket('12-34-5678')).toBe('12-34-5678');
  });
  it('el esquema no pasa de los 16 campos que admiten null', () => {
    const campos = Object.values((ESQUEMA_TICKET as any).properties) as any[];
    expect(campos.filter((c) => c.anyOf).length).toBeLessThanOrEqual(16);
    expect(PROMPT_TICKET).toContain('dudosos');
  });
});

describe('tamaño de la foto para la IA', () => {
  it('un ticket largo y angosto conserva el ancho; antes la letra chica se perdía', () => {
    expect(medidasTicket(1200, 3600)).toEqual({ ancho: 800, alto: 2400 });
  });
  it('nunca agranda ni pasa de lo que la IA ve', () => {
    expect(medidasTicket(480, 640)).toEqual({ ancho: 480, alto: 640 });
    for (const [w, h] of [[4000, 4000], [1000, 9000], [3000, 4000]]) {
      const m = medidasTicket(w, h);
      expect(Math.max(m.ancho, m.alto)).toBeLessThanOrEqual(2576);
      expect(Math.ceil(m.ancho / 28) * Math.ceil(m.alto / 28)).toBeLessThanOrEqual(4784);
    }
  });
});
