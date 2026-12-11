import {
  RESUELVE,
  avisoSobra,
  mensajeAsignacionParaAsignado,
  pendientesQueResuelve,
  tituloAsignacion,
} from './avisos-inteligentes';

describe('avisos inteligentes (Adam, 11-12-2026)', () => {
  it('lo informativo ya no se genera para nadie', () => {
    expect(avisoSobra({ type: 'ATTENDANCE_CHECKIN' })).toBe(true);
    expect(avisoSobra({ type: 'EVIDENCE_APPROVED' })).toBe(true);
    expect(avisoSobra({ type: 'SALES_CLIENT_CREATED' })).toBe(true);
  });

  it('lo que pide algo sí llega', () => {
    expect(avisoSobra({ type: 'EVIDENCE_SUBMITTED' })).toBe(false);
    expect(avisoSobra({ type: 'QUOTE_ASSIGNED' })).toBe(false);
    expect(avisoSobra({ type: 'ACTIVITY_ASSIGNED' })).toBe(false);
    expect(avisoSobra({ type: 'QUOTE_EXPIRED' })).toBe(false);
    expect(avisoSobra({ type: 'EVIDENCE_REJECTED' })).toBe(false);
  });

  it('lo urgente y el resumen llegan aunque su tipo sea informativo', () => {
    expect(avisoSobra({ type: 'ATTENDANCE_CHECKIN', priority: 'high' })).toBe(false);
    expect(avisoSobra({ type: 'ACTIVITY_STARTED', category: 'resumen-ceo' })).toBe(false);
  });

  it('revisar la evidencia quita el «por revisar» de todos', () => {
    expect(pendientesQueResuelve('EVIDENCE_APPROVED')).toEqual(['EVIDENCE_SUBMITTED']);
    expect(pendientesQueResuelve('EVIDENCE_REJECTED')).toEqual(['EVIDENCE_SUBMITTED']);
  });

  it('enviar la cotización quita el «venció sin enviarse»', () => {
    expect(pendientesQueResuelve('QUOTE_SENT')).toEqual(expect.arrayContaining(['QUOTE_EXPIRED', 'QUOTE_EXPIRING']));
  });

  it('un aviso que no resuelve nada no borra nada', () => {
    expect(pendientesQueResuelve('ACTIVITY_ASSIGNED')).toEqual([]);
    expect(pendientesQueResuelve('LO_QUE_SEA')).toEqual([]);
  });

  it('ningún aviso se resuelve a sí mismo', () => {
    for (const [tipo, quita] of Object.entries(RESUELVE)) expect(quita).not.toContain(tipo);
  });

  it('dice «se autoasignó» o «le asignó»', () => {
    expect(
      tituloAsignacion({ quienAsigna: 'Salvador', asignado: 'Salvador Hernández', actividad: 'Traslado a oficina', autoasignada: true }),
    ).toBe('Salvador Hernández se autoasignó Traslado a oficina');
    expect(
      tituloAsignacion({ quienAsigna: 'Luis', asignado: 'Salvador Hernández', actividad: 'Traslado a oficina', autoasignada: false }),
    ).toBe('Luis le asignó Traslado a oficina a Salvador Hernández');
    expect(mensajeAsignacionParaAsignado({ quienAsigna: 'Luis', autoasignada: false })).toBe('Luis te la asignó');
    expect(mensajeAsignacionParaAsignado({ quienAsigna: 'Salvador', autoasignada: true })).toBe('Te la autoasignaste');
  });
});
