/**
 * Una sesión de la app móvil sin usarse este tiempo ya no se renueva y pide iniciar sesión otra vez.
 * Vive aquí (y no en `auth.service.ts`) para que el listado de dispositivos del Perfil use la misma cifra sin cargar
 * todo el servicio de autenticación.
 */
export const MOBILE_SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
