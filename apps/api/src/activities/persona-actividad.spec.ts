import { readFileSync } from 'fs';
import { join } from 'path';
import { PERSONA_ACTIVIDAD, PERSONA_PORTAL } from './persona-actividad';

const PROHIBIDOS = [
  'passwordHash', 'mfaSecret', 'mfaEnabled', 'mfaEnabledAt', 'lastLoginAt', 'lastLoginIp', 'lastLoginDevice',
  'failedLoginCount', 'lockedUntil', 'passwordChangedAt', 'moduleAccess', 'oidcProvider', 'oidcSubject',
  'tipoContrato', 'estadoRRHH', 'fechaIngreso', 'locationConsent',
];

describe('persona de una actividad (auditoría de módulos 29-11-2026, fila 2)', () => {
  it('no deja salir datos de acceso, MFA ni contrato', () => {
    for (const campo of PROHIBIDOS) {
      expect(PERSONA_ACTIVIDAD.select).not.toHaveProperty(campo);
      expect(PERSONA_PORTAL.select).not.toHaveProperty(campo);
    }
    expect(PERSONA_ACTIVIDAD.select).toMatchObject({ id: true, nombre: true, avatarUrl: true, managerId: true });
  });

  it('al cliente externo no le llega el correo ni el número de empleado del técnico', () => {
    expect(PERSONA_PORTAL.select).toEqual({ id: true, nombre: true, puesto: true, avatarUrl: true });
  });

  it('ningún servicio de actividades ni portal vuelve a incluir la fila User completa', () => {
    const archivos = [
      'activities/activities.service.ts',
      'branch-portal/branch-portal.controller.ts',
      'client-portal/client-portal.controller.ts',
      'evidences/evidences.service.ts',
      'service-clients/service-clients.service.ts',
      'service-sheets/service-sheets.service.ts',
    ];
    for (const a of archivos) {
      const texto = readFileSync(join(__dirname, '..', a), 'utf8');
      expect({ a, hit: /\b(creador|responsable):\s*true\b/.test(texto) }).toEqual({ a, hit: false });
    }
  });
});
