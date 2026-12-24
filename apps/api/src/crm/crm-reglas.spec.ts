import {
  ETAPAS_ABIERTAS,
  claveDeTipo,
  embudoDe,
  etiquetaEtapa,
  finDeHoyMx,
  inicioDeMesMx,
  limpiarCambioOportunidad,
  limpiarOportunidad,
  limpiarProspecto,
  limpiarResultado,
  limpiarSeguimiento,
  probabilidadDeEtapa,
  puedeVender,
  siguienteEstadoProspecto,
  veTodoElEquipo,
} from './crm-reglas.js';

describe('crm-reglas', () => {
  describe('quién entra a Ventas', () => {
    it('vendedores, coordinación de ventas y dirección entran por su puesto', () => {
      for (const roleKey of ['vendedor', 'coord_ventas', 'ceo', 'dir_admin', 'dir_operaciones']) {
        expect(puedeVender({ id: 1, roleKey })).toBe(true);
      }
      expect(puedeVender({ id: 1, isSuperAdmin: true })).toBe(true);
    });

    it('alguien de campo entra solo si le prendieron «También vende»', () => {
      expect(puedeVender({ id: 9, roleKey: 'ing_campo' })).toBe(false);
      expect(puedeVender({ id: 9, roleKey: 'ing_campo', accesos: ['ventas.vender'] })).toBe(true);
      expect(puedeVender({ id: 9, roleKey: 'ing_campo', accesos: ['precios.ver'] })).toBe(false);
      expect(puedeVender(null)).toBe(false);
    });

    it('el equipo completo solo lo ven dirección y coordinación de ventas', () => {
      expect(veTodoElEquipo({ id: 1, roleKey: 'coord_ventas' })).toBe(true);
      expect(veTodoElEquipo({ id: 1, roleKey: 'ceo' })).toBe(true);
      expect(veTodoElEquipo({ id: 1, isSuperAdmin: true })).toBe(true);
      expect(veTodoElEquipo({ id: 1, roleKey: 'vendedor' })).toBe(false);
      expect(veTodoElEquipo({ id: 9, roleKey: 'ing_campo', accesos: ['ventas.vender'] })).toBe(false);
    });
  });

  describe('prospecto nuevo', () => {
    it('pide a quién y cómo encontrarlo', () => {
      expect(limpiarProspecto({})).toEqual({ error: 'Escribe el nombre de la persona o de la empresa.' });
      expect(limpiarProspecto({ nombre: 'Ana Ruiz' })).toEqual({ error: 'Deja un teléfono o un correo para poder buscarlo.' });
    });

    it('avisa si el correo o el teléfono están mal escritos', () => {
      expect(limpiarProspecto({ nombre: 'Ana', correo: 'ana@' })).toEqual({ error: 'El correo no se ve bien escrito.' });
      expect(limpiarProspecto({ nombre: 'Ana', telefono: '123' })).toEqual({ error: 'El teléfono lleva al menos 7 dígitos.' });
    });

    it('deja los datos limpios y el origen que dijo el vendedor', () => {
      expect(
        limpiarProspecto({ nombre: '  Ana   Ruiz ', empresa: ' Bodegas del Sur ', correo: 'Ana@Bodegas.MX', telefono: '222 123 4567', origen: 'recomendacion', notas: ' Quiere 12 cámaras ' }),
      ).toEqual({
        datos: { name: 'Ana Ruiz', company: 'Bodegas del Sur', email: 'ana@bodegas.mx', phone: '222 123 4567', source: 'recomendacion', notes: 'Quiere 12 cámaras' },
      });
    });

    it('un origen que no conocemos queda como «otro»', () => {
      const r = limpiarProspecto({ empresa: 'Bodegas del Sur', telefono: '2221234567', origen: 'marcianos' });
      expect('datos' in r && r.datos.source).toBe('otro');
    });
  });

  describe('estado del prospecto', () => {
    it('calificar, perder con motivo y reabrir', () => {
      expect(siguienteEstadoProspecto('NEW', 'calificar')).toEqual({ estado: 'QUALIFIED' });
      expect(siguienteEstadoProspecto('NURTURING', 'calificar')).toEqual({ estado: 'QUALIFIED' });
      expect(siguienteEstadoProspecto('QUALIFIED', 'perder', 'Ya compró con otro')).toEqual({ estado: 'LOST', motivo: 'Ya compró con otro' });
      expect(siguienteEstadoProspecto('LOST', 'reabrir')).toEqual({ estado: 'NURTURING' });
    });

    it('perder sin decir por qué no se acepta', () => {
      expect(siguienteEstadoProspecto('NEW', 'perder', '  ')).toEqual({ error: 'Di por qué se perdió: sirve para vender mejor.' });
    });

    it('lo que no tiene sentido se rechaza con palabras claras', () => {
      expect(siguienteEstadoProspecto('CONVERTED', 'calificar')).toEqual({ error: 'Ese prospecto ya se convirtió.' });
      expect(siguienteEstadoProspecto('NEW', 'reabrir')).toEqual({ error: 'Solo se reabre un prospecto perdido.' });
      expect(siguienteEstadoProspecto('LOST', 'perder', 'x')).toEqual({ error: 'Ese prospecto ya está perdido.' });
      expect(siguienteEstadoProspecto('NEW', 'bailar')).toEqual({ error: 'Acción desconocida.' });
    });
  });

  describe('oportunidad', () => {
    it('pide de qué se trata y acepta el monto y la fecha de cierre', () => {
      expect(limpiarOportunidad({})).toEqual({ error: 'Escribe de qué es la oportunidad.' });
      expect(limpiarOportunidad({ titulo: ' CCTV bodega norte ', valor: '185000.50', cierre: '2027-01-20' })).toEqual({
        datos: { title: 'CCTV bodega norte', value: 185000.5, expectedCloseDate: new Date('2027-01-20T12:00:00.000Z'), description: null },
      });
    });

    it('sin monto vale cero; un monto negativo o una fecha rara se rechazan', () => {
      const r = limpiarOportunidad({ titulo: 'Cableado' });
      expect('datos' in r && r.datos.value).toBe(0);
      expect(limpiarOportunidad({ titulo: 'Cableado', valor: -5 })).toEqual({ error: 'El monto no puede ser negativo.' });
      expect(limpiarOportunidad({ titulo: 'Cableado', cierre: 'mañana' })).toEqual({ error: 'La fecha de cierre no se entiende.' });
    });

    it('cada etapa tiene su nombre y su probabilidad de fábrica', () => {
      expect(ETAPAS_ABIERTAS).toEqual(['DISCOVERY', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'CLOSING']);
      expect(ETAPAS_ABIERTAS.map(etiquetaEtapa)).toEqual(['Primer contacto', 'Levantamiento', 'Cotización enviada', 'Negociación', 'Por cerrar']);
      expect(ETAPAS_ABIERTAS.map(probabilidadDeEtapa)).toEqual([10, 25, 50, 70, 90]);
      expect(etiquetaEtapa('WON')).toBe('Ganada');
      expect(probabilidadDeEtapa('WON')).toBe(100);
      expect(probabilidadDeEtapa('LOST')).toBe(0);
    });

    it('mover de etapa pone su probabilidad; ganar o perder la cierra', () => {
      const ahora = new Date('2026-12-16T06:00:00Z');
      expect(limpiarCambioOportunidad({ etapa: 'PROPOSAL' }, ahora)).toEqual({ datos: { stage: 'PROPOSAL', probability: 50, closedAt: null } });
      expect(limpiarCambioOportunidad({ etapa: 'WON' }, ahora)).toEqual({ datos: { stage: 'WON', probability: 100, closedAt: ahora } });
      expect(limpiarCambioOportunidad({ etapa: 'LOST', motivo: 'Precio' }, ahora)).toEqual({ datos: { stage: 'LOST', probability: 0, closedAt: ahora }, motivo: 'Precio' });
    });

    it('perder una oportunidad pide el motivo; una etapa inventada no pasa', () => {
      expect(limpiarCambioOportunidad({ etapa: 'LOST' })).toEqual({ error: 'Di por qué se perdió: sirve para vender mejor.' });
      expect(limpiarCambioOportunidad({ etapa: 'CASI' })).toEqual({ error: 'Esa etapa no existe.' });
    });

    it('también deja corregir título, monto y fecha sin mover la etapa', () => {
      expect(limpiarCambioOportunidad({ titulo: ' CCTV bodega sur ', valor: 90000, cierre: null })).toEqual({
        datos: { title: 'CCTV bodega sur', value: 90000, expectedCloseDate: null },
      });
      expect(limpiarCambioOportunidad({})).toEqual({ error: 'No hay nada que cambiar.' });
    });
  });

  describe('embudo', () => {
    it('agrupa por etapa en orden, con cuántas hay, cuánto suman y cuánto se espera', () => {
      const r = embudoDe([
        { id: 1, stage: 'DISCOVERY', value: 100000, probability: 10 },
        { id: 2, stage: 'PROPOSAL', value: 200000, probability: 50 },
        { id: 3, stage: 'PROPOSAL', value: 50000, probability: 50 },
        { id: 4, stage: 'WON', value: 999, probability: 100 },
      ]);
      expect(r.columnas.map((c) => [c.etapa, c.etiqueta, c.cuantas, c.total, c.esperado])).toEqual([
        ['DISCOVERY', 'Primer contacto', 1, 100000, 10000],
        ['QUALIFICATION', 'Levantamiento', 0, 0, 0],
        ['PROPOSAL', 'Cotización enviada', 2, 250000, 125000],
        ['NEGOTIATION', 'Negociación', 0, 0, 0],
        ['CLOSING', 'Por cerrar', 0, 0, 0],
      ]);
      expect(r.columnas[2].oportunidades.map((o) => o.id)).toEqual([2, 3]);
      expect(r.abierto).toEqual({ cuantas: 3, total: 350000, esperado: 135000 });
    });
  });

  describe('seguimientos', () => {
    // 23-12 a las 22:30 en México = 24-12 04:30 UTC.
    const NOCHE = new Date('2026-12-24T04:30:00Z');

    it('«hoy» es el día de México, también de noche', () => {
      expect(finDeHoyMx(NOCHE).toISOString()).toBe('2026-12-24T06:00:00.000Z');
      expect(finDeHoyMx(new Date('2026-12-24T06:00:00Z')).toISOString()).toBe('2026-12-25T06:00:00.000Z');
      expect(inicioDeMesMx(new Date('2027-01-01T03:00:00Z')).toISOString()).toBe('2026-12-01T06:00:00.000Z');
    });

    it('pide cómo y cuándo; el mismo día se vale, ayer no', () => {
      expect(limpiarSeguimiento({ tipo: 'llamada', cuando: '2026-12-23T18:00:00Z', nota: '  Precio ' }, NOCHE)).toEqual({ datos: { tipo: 'llamada', cuando: new Date('2026-12-23T18:00:00Z'), nota: 'Precio' } });
      expect(limpiarSeguimiento({ tipo: 'llamada', cuando: '2026-12-22T18:00:00Z' }, NOCHE)).toEqual({ error: 'Ese día ya pasó.' });
      expect(limpiarSeguimiento({ tipo: 'llamada', cuando: '2029-01-01T18:00:00Z' }, NOCHE)).toHaveProperty('error');
      expect(limpiarSeguimiento({ tipo: 'llamada' }, NOCHE)).toEqual({ error: 'Pon el día del seguimiento.' });
      expect(limpiarSeguimiento({ tipo: 'constructor', cuando: '2026-12-24T18:00:00Z' }, NOCHE)).toHaveProperty('error');
    });

    it('al cerrarlo se anota qué dijo; el siguiente es opcional pero, si va, completo', () => {
      expect(limpiarResultado({ resultado: 'Quiere visita' }, NOCHE)).toEqual({ resultado: 'Quiere visita', siguiente: null });
      expect(limpiarResultado({ resultado: '' }, NOCHE)).toHaveProperty('error');
      expect(limpiarResultado({ resultado: 'ok', siguiente: { tipo: 'visita' } }, NOCHE)).toEqual({ error: 'Pon el día del seguimiento.' });
    });

    it('un tipo viejo que no es de ventas se lee como «otro»', () => {
      expect(claveDeTipo('VISIT')).toBe('visita');
      expect(claveDeTipo('NOTE')).toBe('otro');
    });
  });
});
