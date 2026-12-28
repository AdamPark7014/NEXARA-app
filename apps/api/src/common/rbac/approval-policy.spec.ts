import { APPROVAL_CHAINS, canApproveStep, getRequiredApprovers } from './approval-policy.js';
import { ROLES } from './roles.v2.js';

describe('approval-policy (viaticos 21-12-2026, vehicles 15-11-2026)', () => {
  it('viaticos: primero project manager y luego dirección, sin umbral; administración no aprueba', () => {
    const steps = getRequiredApprovers('viaticos', 0);
    expect(steps.map((s) => s.role)).toEqual([ROLES.COORD_OPERACIONES, ROLES.CEO]);
    expect(steps[0].label).toBe('Project manager');
    expect(steps[1].isFinal).toBe(true);
    expect(getRequiredApprovers('viaticos', 999_999)).toEqual(steps);
    expect(APPROVAL_CHAINS.viaticos).toHaveLength(2);
  });

  it('vehicles: solo coord_admin y luego ceo, final directo', () => {
    const steps = getRequiredApprovers('vehicles', 0);
    expect(steps.map((s) => s.role)).toEqual([ROLES.COORD_ADMIN]);
    expect(steps[0].label).toBe('Gestión de vehículos');
    expect(steps[0].isFinal).toBe(true);
  });

  it('evidencias: coordinación de operaciones y luego administración; coordinación administrativa ya no (28-12-2026)', () => {
    const steps = getRequiredApprovers('evidencias');
    expect(steps.map((s) => s.role)).toEqual([ROLES.COORD_OPERACIONES, ROLES.ADMINISTRATIVO]);
  });

  it('canApproveStep respeta el rol del paso; super_admin aprueba cualquiera', () => {
    const primero = APPROVAL_CHAINS.viaticos[0];
    expect(canApproveStep(ROLES.COORD_OPERACIONES, primero)).toBe(true);
    expect(canApproveStep(ROLES.COORD_ADMIN, primero)).toBe(false);
    expect(canApproveStep(ROLES.ADMINISTRATIVO, primero)).toBe(false);
    expect(canApproveStep(ROLES.SUPER_ADMIN, primero)).toBe(true);
  });
});