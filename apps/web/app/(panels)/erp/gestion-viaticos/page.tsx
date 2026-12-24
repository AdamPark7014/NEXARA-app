import { redirect } from "next/navigation";

/**
 * «Gestión de viáticos» se unió a Viáticos el 24-12-2026 (una sola pantalla con los cinco pasos). La dirección se conserva
 * porque la usan avisos ya enviados y las apps anteriores: `?vista=tickets|por-facturar|reporte` abre lo mismo allá.
 */
export default async function GestionViaticosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [clave, valor] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(valor) ? valor : valor === undefined ? [] : [valor]) query.append(clave, v);
  }
  const texto = query.toString();
  redirect(texto ? `/erp/finance/viatics?${texto}` : "/erp/finance/viatics");
}
