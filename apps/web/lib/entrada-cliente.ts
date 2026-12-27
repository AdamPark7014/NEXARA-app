import { buildApiUrl } from "@/lib/api-base";
import { writeBranchSession, writeClientSession } from "@/lib/portal-session";

/** Dónde guarda su sesión el portal de servicio (`app/servicio/page.tsx`). */
export const LLAVE_PORTAL_SERVICIO = "nexara_servicio_portal";

/** Lo que contesta la API cuando el correo no es del personal o la contraseña no coincide. Los demás avisos (bloqueo, inactivo, código) no pasan de aquí. */
export const CREDENCIALES_INVALIDAS = "Credenciales inválidas";

async function pedir(ruta: string, cuerpo: Record<string, string>): Promise<any | null> {
  const res = await fetch(buildApiUrl(ruta), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return res.ok ? await res.json().catch(() => null) : null;
}

/**
 * El cliente entra por el mismo login que el personal (Adam, 27-12-2026): si la cuenta no es del personal, se prueba en
 * los dos portales de cliente. Devuelve la página de su portal, o null si tampoco es de un cliente. Nunca crea una
 * sesión del ERP: cada portal guarda la suya y la API solo le da lo suyo.
 */
export async function entrarComoCliente(correo: string, contrasena: string): Promise<string | null> {
  const servicio = await pedir("servicios/portal/entrar", { correo, contrasena });
  if (servicio?.token) {
    window.localStorage.setItem(LLAVE_PORTAL_SERVICIO, servicio.token);
    return "/servicio";
  }

  const portal = await pedir("portal/login", { email: correo, password: contrasena });
  if (portal?.access_token && portal.branch) {
    writeBranchSession({ token: portal.access_token, branch: portal.branch });
    return `/tickets/${encodeURIComponent(portal.branch.branchNumber || `branch-${portal.branch.id}`)}`;
  }
  if (portal?.access_token && portal.client) {
    writeClientSession({ token: portal.access_token, client: portal.client });
    return "/tickets";
  }
  return null;
}
