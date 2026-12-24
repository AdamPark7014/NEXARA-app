import * as jwt from 'jsonwebtoken';
import {
  buscarPorNombre,
  CONFIG_POR_OMISION,
  configDesde,
  resolverNombres,
  tandasDisponibles,
} from './rutas';
import {
  decidirPorReglas,
  decisionDesdeIa,
  decisionPorBoton,
  folioMencionado,
  peticionRecepcion,
  type ContextoCliente,
} from './recepcion';
import { codigoInvitados, configVideo, firmarPase } from './sala-token';
import { ESPERA_ULTIMA_PARTE_MS, aceptaParteDeAudio } from './audio-minuta';

const PERSONAS = [
  { id: 13, nombre: 'Carolina Juárez Álvarez' },
  { id: 15, nombre: 'Alejandro González Bustamante' },
  { id: 39, nombre: 'José Antonio Ramírez' },
  { id: 6, nombre: 'Daniela Galindo Almazán' },
  { id: 5, nombre: 'Mónica García Guzmán' },
  { id: 8, nombre: 'David Morales Zenón' },
  { id: 1, nombre: 'Christian Eduardo Del Pozo Sánchez' },
  { id: 2, nombre: 'Adam Del Pozo' },
];

describe('rutas de llamadas', () => {
  it('la configuración por omisión encuentra a cada quien por nombre, sin acentos', () => {
    const c = resolverNombres(CONFIG_POR_OMISION, PERSONAS);
    expect(c.carriles.SOPORTE).toEqual([{ userIds: [13, 15] }, { userIds: [39] }]);
    expect(c.carriles.COMERCIAL).toEqual([{ userIds: [6, 5] }, { userIds: [8] }]);
    expect(c.carriles.DIRECCION).toEqual([{ userIds: [1] }]);
    expect(c.activo).toBe(false);
  });

  it('un nombre que da con dos personas no adivina', () => {
    expect(buscarPorNombre('Del Pozo', PERSONAS)).toBeNull();
    expect(buscarPorNombre('Adam Del Pozo', PERSONAS)).toBe(2);
    expect(buscarPorNombre('', PERSONAS)).toBeNull();
  });

  it('lo guardado se limpia: timbre acotado, ids repetidos fuera, tandas vacías fuera', () => {
    const c = configDesde({ activo: true, timbreSeg: 999, carriles: { SOPORTE: [{ userIds: [13, 13, 'x', -1] }, { userIds: [] }] } });
    expect(c.activo).toBe(true);
    expect(c.timbreSeg).toBe(60);
    expect(c.carriles.SOPORTE).toEqual([{ userIds: [13] }]);
    // Lo que no vino toma el valor por omisión.
    expect(c.carriles.DIRECCION[0].nombres).toEqual(['Christian Del Pozo']);
    expect(configDesde(null).timbreSeg).toBe(20);
  });

  it('suenan solo los disponibles, en orden, y la tanda sin nadie se salta', () => {
    const tandas = [{ userIds: [13, 15] }, { userIds: [39] }, { userIds: [15, 8] }];
    expect(tandasDisponibles(tandas, new Set([15, 39, 8]))).toEqual([[15], [39], [8]]);
    expect(tandasDisponibles(tandas, new Set([39]), new Set([39]))).toEqual([]);
  });
});

const CTX: ContextoCliente = {
  cliente: 'Clínica Santa Lucía',
  sucursal: 'Centro',
  cuentaClave: false,
  ticketsAbiertos: [{ folio: 'CSL-0482', titulo: 'Cámara 3 de recepción sin imagen', horas: 26 }],
};

describe('la IA que contesta: primero las reglas', () => {
  it('una falla va a soporte y toma el único ticket abierto', () => {
    const d = decidirPorReglas('La cámara 3 de recepción no da imagen desde ayer', CTX)!;
    expect(d).toMatchObject({ carril: 'SOPORTE', ticketFolio: 'CSL-0482', fuente: 'reglas' });
    expect(d.respuesta).toBe('Veo su ticket CSL-0482. Le comunico con soporte técnico, un momento.');
  });

  it('cotizar va a clientes y cotizaciones', () => {
    expect(decidirPorReglas('Quiero una cotización para ampliar a otra sucursal', CTX)?.carril).toBe('COMERCIAL');
  });

  it('pedir la gerencia: cuenta clave a dirección; si no, a clientes', () => {
    expect(decidirPorReglas('Quiero hablar con el gerente', CTX)?.carril).toBe('COMERCIAL');
    expect(decidirPorReglas('Quiero hablar con el gerente', { ...CTX, cuentaClave: true })?.carril).toBe('DIRECCION');
  });

  it('las dos cosas o ninguna: no decide, le toca a la IA', () => {
    expect(decidirPorReglas('La cámara falla y quiero cotizar otra', CTX)).toBeNull();
    expect(decidirPorReglas('Buenas tardes', CTX)).toBeNull();
  });

  it('reconoce el folio que dice el cliente', () => {
    expect(folioMencionado('es sobre el ticket 482', CTX)).toBe('CSL-0482');
    expect(folioMencionado('el CSL-0482', CTX)).toBe('CSL-0482');
    expect(folioMencionado('ticket 9', CTX)).toBeNull();
  });
});

describe('la IA que contesta: lo que devuelve Haiku nunca se usa tal cual', () => {
  it('un folio que no es del cliente se descarta; dirección sin cuenta clave baja a clientes', () => {
    const d = decisionDesdeIa({ carril: 'DIRECCION', pregunta: '', motivo: 'Quiere renegociar', ticketFolio: 'OTRO-1' }, CTX, 'x');
    expect(d).toMatchObject({ carril: 'COMERCIAL', ticketFolio: null, motivo: 'Quiere renegociar' });
  });

  it('sin carril, repite su pregunta corta', () => {
    const d = decisionDesdeIa({ carril: null, pregunta: '¿Es sobre la cámara o sobre una compra?', motivo: '', ticketFolio: null }, CTX, 'hola');
    expect(d).toMatchObject({ carril: null, respuesta: '¿Es sobre la cámara o sobre una compra?' });
  });

  it('el botón de dirección sin cuenta clave también baja a clientes', () => {
    expect(decisionPorBoton('DIRECCION', CTX, '').carril).toBe('COMERCIAL');
  });

  it('la petición lleva tickets y conversación, nunca más de 6 turnos', () => {
    const turnos = Array.from({ length: 9 }, (_, i) => ({ rol: 'cliente' as const, texto: `turno ${i}` }));
    const p = peticionRecepcion(CTX, turnos);
    expect(p.modelo).toBe('claude-haiku-5-5');
    expect(p.usuario).toContain('CSL-0482');
    expect(p.usuario).not.toContain('turno 2');
    expect(p.usuario).toContain('turno 8');
  });
});

describe('pase a la sala de video', () => {
  const cfg = { url: 'wss://video.example', llave: 'APIabc', secreto: 'x'.repeat(40) };

  it('sin las tres variables (o con secreto corto) no hay video', () => {
    expect(configVideo({})).toBeNull();
    expect(configVideo({ LIVEKIT_URL: 'wss://a', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 'corto' })).toBeNull();
    expect(configVideo({ LIVEKIT_URL: 'wss://a', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 'y'.repeat(32) })).not.toBeNull();
  });

  it('firma lo que LiveKit espera y un invitado en espera no publica', () => {
    const t = firmarPase(cfg, { sala: 'nx-1', identidad: 'g:K7P', nombre: 'Iván', puedePublicar: false }, 1_000_000);
    const p = jwt.verify(t, cfg.secreto, { clockTimestamp: 1_000_001 }) as Record<string, any>;
    expect(p).toMatchObject({ iss: 'APIabc', sub: 'g:K7P', name: 'Iván', video: { room: 'nx-1', roomJoin: true, canPublish: false } });
    expect(p.exp - p.nbf).toBe(605);
  });

  it('el código del link no usa letras que se confunden', () => {
    const c = codigoInvitados(new Uint8Array([0, 1, 2, 3, 4, 30]));
    expect(c).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
    expect(c).not.toMatch(/[01OIL]/);
  });
});

import { borradorResumenCliente } from './resumen-cliente.js';

describe('resumen corto para el cliente', () => {
  it('sale de la minuta: resumen y acuerdos con fecha, sin cifras ni riesgos', () => {
    const texto = borradorResumenCliente({
      fecha: new Date('2026-12-16T18:00:00Z'),
      motivo: 'falla en la cámara 3',
      ticketFolio: 'TK-0042',
      minuta: {
        resumenEjecutivo: 'Revisamos la cámara 3 que no graba.',
        acuerdos: [{ descripcion: 'Visita técnica para cambiar el disco', fechaCompromiso: '2026-12-18' } as any],
        proximosPasos: [],
      },
    });
    expect(texto).toContain('del 16 de diciembre');
    expect(texto).toContain('Lo que vimos: Revisamos la cámara 3');
    expect(texto).toContain('Ticket: TK-0042');
    expect(texto).toContain('• Visita técnica para cambiar el disco (para el 18 de diciembre)');
  });

  it('sin minuta usa lo que el cliente dijo', () => {
    const texto = borradorResumenCliente({ fecha: new Date('2026-12-16T05:00:00Z'), motivo: 'quiere cotizar', ticketFolio: null, minuta: null });
    expect(texto).toContain('del 15 de diciembre'); // 23:00 en CDMX
    expect(texto).toContain('Lo que vimos: quiere cotizar');
    expect(texto).not.toContain('acordamos');
  });
});


describe('quién puede subir audio para la minuta', () => {
  const ahora = new Date('2026-12-24T18:00:00Z').getTime();
  const hace = (ms: number) => new Date(ahora - ms);
  const enCurso = { estado: 'EN_CURSO', contestadaAt: hace(300_000), terminadaAt: null };
  const dentro = { estado: 'DENTRO', entroAt: hace(300_000), salioAt: null };

  it('quien está dentro de una llamada en curso', () => {
    expect(aceptaParteDeAudio(enCurso, dentro, ahora)).toBe(true);
  });

  it('quien acaba de colgar: su última parte llega después de avisar que salió', () => {
    const terminada = { ...enCurso, estado: 'TERMINADA', terminadaAt: hace(3_000) };
    const salio = { ...dentro, estado: 'SALIO', salioAt: hace(3_000) };
    expect(aceptaParteDeAudio(terminada, salio, ahora)).toBe(true);
    expect(aceptaParteDeAudio(enCurso, salio, ahora)).toBe(true);
  });

  it('pasada la espera ya no: la minuta se está escribiendo', () => {
    const terminada = { ...enCurso, estado: 'TERMINADA', terminadaAt: hace(ESPERA_ULTIMA_PARTE_MS + 1) };
    const salio = { ...dentro, estado: 'SALIO', salioAt: hace(ESPERA_ULTIMA_PARTE_MS + 1) };
    expect(aceptaParteDeAudio(terminada, salio, ahora)).toBe(false);
    expect(aceptaParteDeAudio(enCurso, salio, ahora)).toBe(false);
  });

  it('nadie que no haya entrado, ni en una llamada que nadie contestó', () => {
    expect(aceptaParteDeAudio(enCurso, { estado: 'SONANDO', entroAt: null, salioAt: null }, ahora)).toBe(false);
    expect(aceptaParteDeAudio(enCurso, { estado: 'RECHAZO', entroAt: null, salioAt: hace(1_000) }, ahora)).toBe(false);
    expect(aceptaParteDeAudio({ estado: 'SONANDO', contestadaAt: null, terminadaAt: null }, dentro, ahora)).toBe(false);
  });
});
