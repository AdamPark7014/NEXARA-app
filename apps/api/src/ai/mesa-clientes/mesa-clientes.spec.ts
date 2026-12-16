import { claveDeLead, fichaDeProspecto, leadDeClave, NOMBRE_MESA, SLUG_MESA, whatsappDe } from './mesa-clientes.js';

describe('mesa de clientes: reglas puras', () => {
  it('el canal y la clave de cada hilo son estables', () => {
    expect(SLUG_MESA).toBe('mesa-clientes');
    expect(NOMBRE_MESA).toBe('Prospectos');
    expect(claveDeLead(41)).toBe('lead:41');
    expect(leadDeClave('lead:41')).toBe(41);
    expect(leadDeClave('cliente')).toBeNull();
    expect(leadDeClave('lead:abc')).toBeNull();
    expect(leadDeClave('sucursal:3')).toBeNull();
  });

  describe('enlace de WhatsApp al prospecto', () => {
    it('un celular de México de 10 dígitos sale con el 52 y un saludo con su primer nombre', () => {
      const w = whatsappDe('222 123 4567', 'ana maría lópez');
      expect(w).toBe(`https://wa.me/522221234567?text=${encodeURIComponent('Hola, Ana. Te escribo de NEXARA por lo que preguntaste en nuestro sitio.')}`);
    });
    it('acepta +52, el 521 viejo y separadores', () => {
      expect(whatsappDe('+52 (222) 123-4567', 'Luis')).toContain('wa.me/522221234567?');
      expect(whatsappDe('5212221234567', 'Luis')).toContain('wa.me/522221234567?');
    });
    it('un número de otro país con su lada se respeta', () => {
      expect(whatsappDe('+1 415 555 0100', 'Kim')).toContain('wa.me/14155550100?');
    });
    it('sin teléfono o con uno que no alcanza para marcar, no hay enlace', () => {
      expect(whatsappDe(null, 'Ana')).toBeNull();
      expect(whatsappDe('12345', 'Ana')).toBeNull();
      expect(whatsappDe('', 'Ana')).toBeNull();
    });
    it('sin nombre saluda sin inventarlo', () => {
      expect(decodeURIComponent(whatsappDe('2221234567', '  ')!.split('text=')[1])).toBe('Hola. Te escribo de NEXARA por lo que preguntaste en nuestro sitio.');
    });
  });

  describe('ficha con la que se abre el hilo', () => {
    const base = { nombre: 'Ana López', telefono: '2221234567', correo: null, pagina: '/servicios', notas: 'Lo que preguntó en el asistente del sitio:\n• ¿Atienden en Mérida?' };
    it('trae quién es, cómo contactarlo, de qué página llegó y lo que preguntó', () => {
      const t = fichaDeProspecto({ ...base, nuevo: true });
      expect(t).toContain('Prospecto nuevo desde el sitio: Ana López');
      expect(t).toContain('WhatsApp: 222 123 4567');
      expect(t).toContain('Llegó desde: /servicios');
      expect(t).toContain('• ¿Atienden en Mérida?');
      expect(t).not.toContain('Correo');
    });
    it('la portada se dice «Inicio» y el correo sale si lo dejó', () => {
      const t = fichaDeProspecto({ ...base, pagina: '/', correo: 'ana@empresa.mx', telefono: null, nuevo: true });
      expect(t).toContain('Llegó desde: Inicio');
      expect(t).toContain('Correo: ana@empresa.mx');
      expect(t).not.toContain('WhatsApp');
    });
    it('quien ya era prospecto y vuelve a escribir se anuncia como regreso, sin repetir la ficha', () => {
      const t = fichaDeProspecto({ ...base, nuevo: false });
      expect(t).toMatch(/^Ana López volvió a escribir desde el sitio\./);
      expect(t).toContain('• ¿Atienden en Mérida?');
      expect(t).not.toContain('Prospecto nuevo');
    });
    it('nunca pasa del tamaño de un mensaje del chat', () => {
      expect(fichaDeProspecto({ ...base, notas: 'x'.repeat(20_000), nuevo: true }).length).toBeLessThanOrEqual(8000);
    });
  });
});
