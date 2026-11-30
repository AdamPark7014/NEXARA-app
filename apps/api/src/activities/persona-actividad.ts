/**
 * Lo único que viaja de una persona cuando se lee una actividad (creador y responsable).
 *
 * Antes se incluía la fila `User` completa (`creador: true`): con ella salían a quien abriera la actividad el último
 * acceso (IP y equipo), los intentos fallidos, el bloqueo, MFA, los módulos y el contrato. Las pantallas de web,
 * Android e iOS solo leen `id`, `nombre`, `avatarUrl` y `managerId` (comprobado con grep el 30-11-2026).
 */
export const PERSONA_ACTIVIDAD = {
  select: {
    id: true,
    nombre: true,
    email: true,
    employeeNumber: true,
    puesto: true,
    avatarUrl: true,
    departmentId: true,
    managerId: true,
    roleKey: true,
    isActive: true,
  },
} as const;

/**
 * Lo que ve un cliente externo (portal de clientes y de sucursales) del técnico que atendió: nombre, puesto y foto.
 * Nunca su correo, su número de empleado ni datos de acceso.
 */
export const PERSONA_PORTAL = {
  select: { id: true, nombre: true, puesto: true, avatarUrl: true },
} as const;
