import { withTenantHeaders } from "@/lib/tenant";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: withTenantHeaders({
      Authorization: `Bearer ${token}`,
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init.headers as Record<string, string> ?? {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(formatApiError(text || res.statusText, "No se pudo completar la operación de RH."));
  }
  if (res.status === 204) return null;
  return res.json();
}

export function obtenerExpediente(token: string, userId: number) {
  return apiFetch(`hr/expediente/${userId}`, token);
}

/** Datos sensibles del expediente (solo RH y dirección). La API valida la CLABE y pone el banco. */
export function guardarSensibles(token: string, userId: number, datos: Record<string, unknown>) {
  return apiFetch(`hr/expediente/${userId}/sensibles`, token, { method: "PATCH", body: JSON.stringify(datos) });
}

export function obtenerAlertasRh(token: string) {
  return apiFetch("hr/expediente/alertas", token);
}

export function previewImportPersonal(token: string, file: File) {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch("hr/personal-import/preview", token, { method: "POST", body: fd });
}

export function confirmarImportPersonal(token: string, body: unknown) {
  return apiFetch("hr/personal-import/confirmar", token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function solicitarCambioRh(token: string, body: unknown) {
  return apiFetch("hr/expediente/cambios", token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function decidirSolicitudRh(token: string, id: number, aprobar: boolean, motivo?: string) {
  return apiFetch(`hr/expediente/solicitudes/${id}/decidir`, token, {
    method: "POST",
    body: JSON.stringify({ aprobar, motivo }),
  });
}

export function listarMisSolicitudesRh(token: string) {
  return apiFetch("hr/solicitudes-aprobacion/mis-pendientes", token);
}

/** Un cambio mal capturado, antes de que dirección lo decida. */
export function cancelarCambioRh(token: string, id: number) {
  return apiFetch(`hr/expediente/solicitudes/${id}/cancelar`, token, { method: "POST" });
}

/** Área y fin de contrato. Vacío borra. */
export function guardarPerfilLaboral(token: string, userId: number, datos: { area?: string; contratoVenceAt?: string }) {
  return apiFetch(`hr/expediente/${userId}/perfil`, token, { method: "PATCH", body: JSON.stringify(datos) });
}

export function agregarDocumentoRh(token: string, datos: { userId: number; tipo: string; archivoUrl: string; expiresAt?: string }) {
  return apiFetch("hr/expediente/documentos", token, { method: "POST", body: JSON.stringify(datos) });
}

export function quitarDocumentoRh(token: string, id: number) {
  return apiFetch(`hr/expediente/documentos/${id}`, token, { method: "DELETE" });
}

export function listarPersonalRh(token: string): Promise<{ id: number; nombre?: string; isActive?: boolean }[]> {
  return apiFetch("users/hr-staff", token);
}
