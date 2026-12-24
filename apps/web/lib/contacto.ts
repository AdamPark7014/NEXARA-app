/** Ligas para llamar o escribir a un contacto desde una pantalla. `null` = ese teléfono no sirve para eso. */
export function digitosDeTelefono(telefono: string | null | undefined): string {
  return String(telefono ?? "").replace(/\D/g, "");
}

export function ligaDeLlamada(telefono: string | null | undefined): string | null {
  const d = digitosDeTelefono(telefono);
  if (d.length < 7) return null;
  return `tel:${String(telefono).trim().startsWith("+") ? "+" : ""}${d}`;
}

/** WhatsApp pide el número con país: a uno de diez dígitos (México) se le pone el 52. */
export function ligaDeWhatsapp(telefono: string | null | undefined, texto?: string): string | null {
  const d = digitosDeTelefono(telefono);
  const conPais = d.length === 10 ? `52${d}` : d;
  if (conPais.length < 11 || conPais.length > 15) return null;
  return `https://wa.me/${conPais}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}
