/**
 * Expediente laboral: qué datos se editan, qué documentos se guardan y qué se manda a la API. Gemelo de `ExpedienteRules`
 * en Android y en iPhone.
 */
export const DOCUMENTOS_RH: Record<string, string> = {
  INE: "INE",
  COMPROBANTE_DOMICILIO: "Comprobante de domicilio",
  CONTRATO: "Contrato",
  CSF: "Constancia de situación fiscal",
  ACTA: "Acta de nacimiento",
  CURP: "CURP",
  NSS: "Número de seguridad social",
  REGLAMENTO: "Reglamento interior de trabajo",
};

export const documentoRh = (tipo?: string | null) => DOCUMENTOS_RH[String(tipo ?? "").toUpperCase()] ?? (tipo || "Documento");

export type CampoRh = { clave: string; etiqueta: string; largo: number; tipo?: "tel" | "email" | "date" | "numeric" };

/** En el orden en que se leen en el expediente. */
export const DATOS_RH: CampoRh[] = [
  { clave: "telefono", etiqueta: "Teléfono", largo: 30, tipo: "tel" },
  { clave: "correoContacto", etiqueta: "Correo personal", largo: 150, tipo: "email" },
  { clave: "fechaNacimiento", etiqueta: "Fecha de nacimiento", largo: 10, tipo: "date" },
  { clave: "rfc", etiqueta: "RFC", largo: 20 },
  { clave: "curp", etiqueta: "CURP", largo: 30 },
  { clave: "nss", etiqueta: "NSS", largo: 30, tipo: "numeric" },
  { clave: "clabe", etiqueta: "CLABE para la nómina", largo: 22, tipo: "numeric" },
  { clave: "direccion", etiqueta: "Calle y número", largo: 200 },
  { clave: "colonia", etiqueta: "Colonia", largo: 120 },
  { clave: "ciudad", etiqueta: "Ciudad", largo: 120 },
  { clave: "estado", etiqueta: "Estado", largo: 60 },
  { clave: "codigoPostal", etiqueta: "Código postal", largo: 10, tipo: "numeric" },
  { clave: "contactoEmergenciaNombre", etiqueta: "Contacto de emergencia", largo: 120 },
  { clave: "contactoEmergenciaTelefono", etiqueta: "Teléfono de emergencia", largo: 30, tipo: "tel" },
];

export type DatosRh = Record<string, string>;

export function datosIniciales(sensibles: Record<string, unknown> | null | undefined): DatosRh {
  return Object.fromEntries(
    DATOS_RH.map(({ clave, tipo }) => {
      const valor = String(sensibles?.[clave] ?? "");
      return [clave, tipo === "date" ? valor.slice(0, 10) : valor];
    }),
  );
}

/** Solo lo que cambió: vacío borra el dato. */
export function cambiosDeDatos(antes: DatosRh, ahora: DatosRh): DatosRh {
  return Object.fromEntries(
    DATOS_RH.map(({ clave }) => [clave, (ahora[clave] ?? "").trim()] as const).filter(([clave, valor]) => valor !== (antes[clave] ?? "").trim()),
  );
}

export const CAMBIOS_RH = [
  { clave: "AJUSTE_SUELDO", etiqueta: "Sueldo semanal" },
  { clave: "CAMBIO_PUESTO", etiqueta: "Puesto" },
  { clave: "CAMBIO_JEFE", etiqueta: "Jefe directo" },
] as const;

export type TipoCambioRh = (typeof CAMBIOS_RH)[number]["clave"];

/** Por qué todavía no se puede mandar, o `null`. */
export function faltaCambio(tipo: TipoCambioRh, valor: string): string | null {
  const limpio = valor.trim();
  if (tipo === "CAMBIO_JEFE") return limpio ? null : "Elige a su jefe.";
  if (tipo === "CAMBIO_PUESTO") return limpio.length >= 2 ? null : "Escribe el puesto nuevo.";
  const monto = Number(limpio.replace(/[$,\s]/g, ""));
  return limpio && Number.isFinite(monto) && monto > 0 ? null : "Escribe el sueldo semanal.";
}

/** El sueldo llega como «$2,500»: a la API va solo el número. */
export const valorDeCambio = (tipo: TipoCambioRh, valor: string) => (tipo === "AJUSTE_SUELDO" ? valor.replace(/[$,\s]/g, "") : valor.trim());

const pesos = (v: unknown) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(v) || 0);

/** «Sueldo semanal: de $1,000.00 a $2,500.00», para quien pidió el cambio y para quien lo decide. */
export function resumenDeCambio(tipo?: string | null, payload?: Record<string, unknown> | null): string {
  const p = payload ?? {};
  if (tipo === "AJUSTE_SUELDO") {
    return p.sueldoAnterior != null ? `Sueldo semanal: de ${pesos(p.sueldoAnterior)} a ${pesos(p.sueldoNuevo)}` : `Sueldo semanal: ${pesos(p.sueldoNuevo)}`;
  }
  if (tipo === "CAMBIO_PUESTO") return `Puesto: ${p.puestoAnterior ? `de ${p.puestoAnterior} a ` : ""}${p.puestoNuevo ?? "sin registrar"}`;
  if (tipo === "CAMBIO_JEFE") return `Jefe directo: ${p.jefeNombre ?? "sin registrar"}`;
  return "Solicitud de personal";
}

/** Un movimiento de la historia laboral. Sin detalle (a un jefe no le llega) se dice solo qué pasó. */
export function eventoRh(tipo?: string | null, detalle?: Record<string, unknown> | null): string {
  const pedido = detalle?.tipo ? String(detalle.tipo) : "";
  const nombre = (clave?: string | null) => CAMBIOS_RH.find((c) => c.clave === clave)?.etiqueta;
  if (tipo === "ALTA") return "Alta";
  if (tipo === "BAJA") return "Baja";
  if (tipo === "DOCUMENTO") return pedido ? `${detalle?.quitado === true ? "Se quitó" : "Se agregó"}: ${documentoRh(pedido)}` : "Documento agregado";
  if (nombre(tipo)) return detalle && Object.keys(detalle).length ? resumenDeCambio(tipo, detalle) : `${nombre(tipo)}: cambió`;
  const cambio = nombre(pedido)?.toLowerCase();
  if (!cambio) return "Otro movimiento";
  return detalle?.estado === "CANCELADA" ? `Se canceló el cambio de ${cambio}` : `Se pidió cambiar ${cambio}`;
}
