import { destinoEnGrupo, foliosComoLigas } from './destino-respuesta.js';

describe('destinoEnGrupo: qué se publica cuando arroban al asistente en un grupo', () => {
  it.each(['saludo', 'gracias', 'capacidades', 'fuera-de-tema', 'ayuda', 'ia'] as const)(
    'lo que es conocimiento («%s») se publica para todos',
    (tipo) => {
      expect(destinoEnGrupo(tipo)).toEqual({ publicar: true });
    },
  );

  it.each(['pendientes', 'mi-asistencia', 'jornada'] as const)('lo personal («%s») va solo a quien preguntó', (tipo) => {
    const d = destinoEnGrupo(tipo);
    expect(d.publicar).toBe(false);
    expect(d).toMatchObject({ motivo: 'personal' });
    if (!d.publicar) expect(d.aviso).toMatch(/solo tú/i);
  });

  it.each(['reporte-falla', 'sugerencia'] as const)('soporte («%s») nunca sale al grupo: lleva sus registros o va a quien administra', (tipo) => {
    const d = destinoEnGrupo(tipo);
    expect(d.publicar).toBe(false);
    expect(d).toMatchObject({ motivo: 'personal' });
    if (!d.publicar) expect(d.aviso).toMatch(/solo tú/i);
  });

  it('una asignación nunca se propone a la vista del grupo', () => {
    expect(destinoEnGrupo('asignar')).toMatchObject({ publicar: false, motivo: 'accion' });
  });

  it('un folio se publica: cada quien ve su tarjeta según su permiso', () => {
    expect(destinoEnGrupo('folios')).toEqual({ publicar: true });
  });
});

describe('foliosComoLigas: en un grupo el folio va sin título, estado ni monto', () => {
  it('deja solo el folio como liga; la tarjeta la arma el cliente de cada quien', () => {
    const texto = foliosComoLigas([
      { folio: 'AN-0351', href: '/erp/actividades/351' },
      { folio: 'NEX-2026-0044', href: '/erp/cotizaciones/44' },
    ]);
    expect(texto).toBe('Aquí están. Cada quien ve lo que su perfil permite:\n• [AN-0351](/erp/actividades/351)\n• [NEX-2026-0044](/erp/cotizaciones/44)');
  });

  it('sin ligas que enseñar lo dice', () => {
    expect(foliosComoLigas([])).toMatch(/No encontré/);
  });
});
