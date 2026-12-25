/**
 * Alta de usuarios por quien tiene el permiso delegado (Antonio, David, Luis) o por dirección.
 * Consume `GET /users/delegated/roles` y `POST /users/delegated` (`apps/api/src/users`).
 *
 * La contraseña se escribe (o se genera aquí, en el navegador) y viaja una sola vez al API, que la guarda
 * solo como hash: nunca vuelve en ninguna respuesta.
 */
import { buildApiUrl } from "@/lib/api-base";

/** `partes`: lo que ese puesto trae y se le puede quitar a una persona. Solo llega en el formulario completo. */
export type TipoUsuario = { roleKey: string; etiqueta: string; partes?: string[] };

/** Una parte del menú que se le puede quitar a una persona sin cambiarle el puesto. */
export type ParteDelPerfil = { id: string; etiqueta: string; ayuda: string };

export type OpcionAlta = { id: number; nombre: string };

export type PersonaEquipo = {
  id: number;
  nombre: string;
  avatarUrl: string | null;
  telefono: string | null;
  roleKey: string | null;
  departmentId: number | null;
  managerId: number | null;
  employeeNumber: string | null;
  /** Dirección ve también a quien está desactivado. Sin el dato (API vieja) cuenta como activo. */
  activo?: boolean;
  /** Partes de su perfil que no ve. */
  ocultas?: string[];
};

export type ContextoAlta = {
  formulario: "basico" | "completo";
  tipos: TipoUsuario[];
  rolAutomatico: boolean;
  jefeAutomatico: boolean;
  telefonoObligatorio: boolean;
  puede: boolean;
  departamentos: OpcionAlta[];
  jefes: OpcionAlta[];
  equipo: PersonaEquipo[];
  /** Nombre de cada parte. Vacío con una API que todavía no las manda: la sección no aparece. */
  partes: ParteDelPerfil[];
};

export type UsuarioCreado = {
  id: number;
  nombre: string;
  email: string;
  roleKey: string;
  departmentId: number | null;
  employeeNumber: string | null;
  managerId: number | null;
  avatarUrl?: string | null;
  telefono?: string | null;
};

export type AltaUsuario = {
  nombre: string;
  email: string;
  password: string;
  roleKey?: string;
  telefono?: string;
  departmentId?: number;
  managerId?: number;
  employeeNumber?: string;
  puesto?: string;
  ocultas?: string[];
  foto?: File | null;
};

const CONTEXTO_VACIO: ContextoAlta = {
  formulario: "basico",
  tipos: [],
  rolAutomatico: false,
  jefeAutomatico: true,
  telefonoObligatorio: true,
  puede: false,
  departamentos: [],
  jefes: [],
  equipo: [],
  partes: [],
};

function esTipo(t: unknown): t is TipoUsuario {
  return Boolean(t) && typeof (t as TipoUsuario).roleKey === "string" && typeof (t as TipoUsuario).etiqueta === "string";
}

function opciones(lista: unknown): OpcionAlta[] {
  if (!Array.isArray(lista)) return [];
  return lista.filter(
    (o): o is OpcionAlta => Boolean(o) && typeof (o as OpcionAlta).id === "number" && typeof (o as OpcionAlta).nombre === "string",
  );
}

/** Acepta el objeto nuevo y, por si acaso, la lista plana de tipos que devolvía el API antes. */
export function interpretarContexto(data: unknown): ContextoAlta {
  if (Array.isArray(data)) {
    const tipos = data.filter(esTipo);
    const uno = tipos.length === 1;
    return {
      ...CONTEXTO_VACIO,
      tipos,
      formulario: tipos.length > 1 ? "completo" : "basico",
      rolAutomatico: uno,
      jefeAutomatico: tipos.length <= 1,
      telefonoObligatorio: uno,
      puede: tipos.length > 0,
    };
  }
  if (!data || typeof data !== "object") return CONTEXTO_VACIO;
  const d = data as Partial<ContextoAlta>;
  const tipos = Array.isArray(d.tipos) ? d.tipos.filter(esTipo) : [];
  if (!d.puede || tipos.length === 0) return CONTEXTO_VACIO;
  const formulario = d.formulario === "completo" ? "completo" : "basico";
  return {
    formulario,
    tipos,
    rolAutomatico: typeof d.rolAutomatico === "boolean" ? d.rolAutomatico : formulario === "basico" && tipos.length === 1,
    jefeAutomatico: typeof d.jefeAutomatico === "boolean" ? d.jefeAutomatico : formulario === "basico",
    telefonoObligatorio: typeof d.telefonoObligatorio === "boolean" ? d.telefonoObligatorio : formulario === "basico",
    puede: true,
    departamentos: opciones(d.departamentos),
    jefes: opciones(d.jefes),
    equipo: Array.isArray(d.equipo)
      ? d.equipo.filter(
          (p): p is PersonaEquipo =>
            Boolean(p) && typeof (p as PersonaEquipo).id === "number" && typeof (p as PersonaEquipo).nombre === "string",
        )
      : [],
    partes: Array.isArray(d.partes)
      ? d.partes.filter((p): p is ParteDelPerfil => Boolean(p) && typeof p.id === "string" && typeof p.etiqueta === "string")
      : [],
  };
}

async function mensajeDeError(res: Response, fallback: string): Promise<string> {
  try {
    const cuerpo = (await res.json()) as { message?: string | string[] };
    const m = Array.isArray(cuerpo?.message) ? cuerpo.message.join(" ") : cuerpo?.message;
    if (m) return m;
  } catch {
    /* se queda el mensaje general */
  }
  return fallback;
}

/** Un 403 oculta el formulario; los errores operativos se muestran con opción de reintentar. */
export async function cargarContextoAlta(token: string): Promise<ContextoAlta> {
  const res = await fetch(buildApiUrl("users/delegated/contexto"), {
    headers: { Authorization: `Bearer ${token}` }, credentials: "include", cache: "no-store",
  });
  if (res.status === 403) return CONTEXTO_VACIO;
  if (!res.ok) throw new Error(await mensajeDeError(res, "No se pudo cargar el equipo. Intenta de nuevo."));
  return interpretarContexto(await res.json());
}

/** Tipos que esta persona puede dar de alta. Cualquier fallo = ninguno (no se ofrece el botón). */
export async function listarTiposCreables(token: string): Promise<TipoUsuario[]> {
  try { return (await cargarContextoAlta(token)).tipos; } catch { return []; }
}

export async function crearUsuarioDelegado(token: string, alta: AltaUsuario): Promise<UsuarioCreado> {
  const cuerpo = new FormData();
  cuerpo.append("nombre", alta.nombre);
  cuerpo.append("email", alta.email);
  cuerpo.append("password", alta.password);
  if (alta.roleKey) cuerpo.append("roleKey", alta.roleKey);
  if (alta.telefono) cuerpo.append("telefono", alta.telefono);
  if (alta.departmentId) cuerpo.append("departmentId", String(alta.departmentId));
  if (alta.managerId) cuerpo.append("managerId", String(alta.managerId));
  if (alta.employeeNumber) cuerpo.append("employeeNumber", alta.employeeNumber);
  if (alta.puesto) cuerpo.append("puesto", alta.puesto);
  if (alta.ocultas?.length) cuerpo.append("ocultas", alta.ocultas.join(","));
  if (alta.foto) cuerpo.append("avatar", alta.foto, alta.foto.name || "avatar.jpg");
  const res = await fetch(buildApiUrl("users/delegated"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    credentials: "include",
    body: cuerpo,
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, "No se pudo dar de alta al usuario: intenta de nuevo."));
  return (await res.json()) as UsuarioCreado;
}

/** El formulario de alta que salió de una frase. Nada se guarda hasta «Crear usuario». */
export type PerfilPropuesto = {
  origen: "ia" | "regla";
  /** `null`: no se entendió qué perfil se necesita. */
  roleKey: string | null;
  puesto: string | null;
  departmentId: number | null;
  managerId: number | null;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  ocultas: string[];
  resumen: string;
  avisos: string[];
};

export type PerfilActual = { roleKey: string; puesto: string; departmentId: number | null; managerId: number | null; ocultas: string[] };

/** «Necesito un arquitecto, pero sin diseño de cámaras» → el formulario lleno. `actual`: corrige lo que ya está. */
export async function proponerPerfil(token: string, texto: string, actual?: PerfilActual): Promise<PerfilPropuesto> {
  const res = await fetch(buildApiUrl("ai/perfil/proponer"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ texto, actual }),
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, "No se pudo armar el perfil. Intenta de nuevo o llena el formulario."));
  return (await res.json()) as PerfilPropuesto;
}

export type EdicionPersona = {
  foto?: File | null;
  telefono?: string;
  nombre?: string;
  /** Estos cuatro solo los respeta el API si quien edita es dirección. */
  roleKey?: string;
  departmentId?: number;
  managerId?: number;
  employeeNumber?: string;
  /** Sin el dato no se toca; la lista vacía le regresa todo. */
  ocultas?: string[];
};

export type PersonaEditada = {
  id: number;
  nombre: string;
  avatarUrl: string | null;
  telefono: string | null;
  roleKey: string | null;
  departmentId: number | null;
  managerId: number | null;
  employeeNumber: string | null;
};

/** Edita a alguien que ya está en el equipo: foto, teléfono, nombre y, si eres dirección, rol/departamento/jefe/número. */
export async function editarPersonaEquipo(token: string, userId: number, cambio: EdicionPersona): Promise<PersonaEditada> {
  const cuerpo = new FormData();
  if (cambio.telefono) cuerpo.append("telefono", cambio.telefono);
  if (cambio.nombre) cuerpo.append("nombre", cambio.nombre);
  if (cambio.roleKey) cuerpo.append("roleKey", cambio.roleKey);
  if (cambio.departmentId) cuerpo.append("departmentId", String(cambio.departmentId));
  if (cambio.managerId) cuerpo.append("managerId", String(cambio.managerId));
  if (cambio.employeeNumber) cuerpo.append("employeeNumber", cambio.employeeNumber);
  if (cambio.ocultas) cuerpo.append("ocultas", cambio.ocultas.join(",") || "ninguna");
  if (cambio.foto) cuerpo.append("avatar", cambio.foto, cambio.foto.name || "avatar.jpg");
  const res = await fetch(buildApiUrl(`users/delegated/${userId}`), {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    credentials: "include",
    body: cuerpo,
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, "No se pudo guardar el cambio."));
  return (await res.json()) as PersonaEditada;
}

/** Activa o desactiva un perfil (solo dirección). Desactivar no borra nada: se puede reactivar. */
export async function cambiarActivoPersona(token: string, userId: number, activo: boolean): Promise<{ id: number; nombre: string; activo: boolean }> {
  const res = await fetch(buildApiUrl(`users/delegated/${userId}/activo`), {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ activo }),
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, "No se pudo cambiar el estado del perfil."));
  return (await res.json()) as { id: number; nombre: string; activo: boolean };
}

// Sin 0/O, 1/l/I: se lee y se dicta sin confusiones.
const MAYUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUSCULAS = "abcdefghijkmnpqrstuvwxyz";
const NUMEROS = "23456789";
const ALFABETO = MAYUSCULAS + MINUSCULAS + NUMEROS;

function aleatorio(max: number): number {
  const buf = new Uint32Array(1);
  const limite = Math.floor(0x100000000 / max) * max; // sin sesgo
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limite);
  return buf[0] % max;
}

/** Contraseña aleatoria legible (14 por omisión) con mayúscula, minúscula y número. */
export function generarContrasena(largo = 14): string {
  const n = Math.max(10, largo);
  const chars = [
    MAYUSCULAS[aleatorio(MAYUSCULAS.length)],
    MINUSCULAS[aleatorio(MINUSCULAS.length)],
    NUMEROS[aleatorio(NUMEROS.length)],
  ];
  while (chars.length < n) chars.push(ALFABETO[aleatorio(ALFABETO.length)]);
  // Baraja para que las tres obligatorias no queden siempre al inicio.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = aleatorio(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Igual que el API: 8+ caracteres con letra y número. */
export function contrasenaAceptable(valor: string): boolean {
  return valor.length >= 8 && valor.length <= 72 && /[A-Za-z]/.test(valor) && /\d/.test(valor);
}

export type MotivoBaja = 'RENUNCIA' | 'ABANDONO' | 'DESPIDO' | 'FIN_CONTRATO' | 'OTRO';

export type BajaRequest = {
  id: number;
  userId: number;
  estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'REVERTIDA';
  modo: 'SOLICITUD' | 'APLICADA_CON_VOBO';
  motivo: MotivoBaja;
  fechaBaja: string;
  comentario?: string | null;
  justificacion?: string | null;
  user?: { id: number; nombre: string; email?: string };
  solicitadoPor?: { id: number; nombre: string };
};

export async function solicitarBaja(
  token: string,
  body: {
    userId: number;
    motivo: MotivoBaja;
    fechaBaja: string;
    comentario?: string;
    yaAutorizadoPorDireccion?: boolean;
    justificacion?: string;
  },
): Promise<BajaRequest> {
  const res = await fetch(buildApiUrl('users/bajas'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, 'No se pudo solicitar la baja.'));
  return (await res.json()) as BajaRequest;
}

export async function listarBajas(token: string, estado?: string): Promise<BajaRequest[]> {
  const q = estado ? `?estado=${encodeURIComponent(estado)}` : '';
  const res = await fetch(buildApiUrl(`users/bajas${q}`), {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, 'No se pudieron cargar las bajas.'));
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function decidirBaja(
  token: string,
  id: number,
  accion: 'aprobar' | 'rechazar' | 'revertir' | 'confirmar',
  motivo?: string,
): Promise<BajaRequest> {
  const res = await fetch(buildApiUrl(`users/bajas/${id}/${accion}`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(accion === 'rechazar' ? { motivo } : {}),
  });
  if (!res.ok) throw new Error(await mensajeDeError(res, 'No se pudo actualizar la baja.'));
  return (await res.json()) as BajaRequest;
}
