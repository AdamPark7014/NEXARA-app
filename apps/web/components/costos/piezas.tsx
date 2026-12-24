"use client";

/**
 * Piezas de Costos: la página con sus secciones y el hook de acceso (maqueta aprobada del 24-12-2026). Los estilos
 * viven en `costos.module.scss` con tokens `--ui-*`.
 */

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, ButtonLink, EmptyState, ModulePage } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { getAcceso, type Acceso, type Tono } from "@/lib/costos";
import { formatApiError } from "@/lib/erp-api";
import { canUserAccessPath } from "@/lib/user-access";
import c from "./costos.module.scss";

export { c };

const SECCIONES = [
  { href: "/erp/costos", texto: "Horas sin proyecto", requiere: "puedeLigar" },
  { href: "/erp/costos/por-proyecto", texto: "Por proyecto", requiere: "veTodo" },
  { href: "/erp/costos/tarifas", texto: "Tarifas de costo", requiere: "veTodo" },
] as const;

/** El encabezado de las tres pantallas de Costos. Las secciones solo salen a quien puede abrir más de una. */
export function PaginaCostos({
  acceso,
  area,
  titulo,
  subtitulo,
  acciones,
  cifras,
  aviso,
  children,
}: {
  acceso: Acceso | null;
  area?: ReactNode;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  acciones?: ReactNode;
  cifras?: ReactNode;
  aviso?: ReactNode;
  children?: ReactNode;
}) {
  const ruta = usePathname();
  const secciones = SECCIONES.filter((p) => acceso?.[p.requiere]);
  return (
    <ModulePage
      card={false}
      area={area}
      title={titulo}
      description={subtitulo}
      secondaryActions={acciones}
      tabs={
        secciones.length > 1 ? (
          <nav className={c.secciones} aria-label="Secciones de costos" data-scroll-x="">
            {secciones.map((p) => (
              <Link key={p.href} href={p.href} className={c.seccion} aria-current={ruta === p.href ? "page" : undefined}>
                {p.texto}
              </Link>
            ))}
          </nav>
        ) : undefined
      }
      stats={cifras}
      before={aviso}
    >
      {children}
    </ModulePage>
  );
}

/** Una cifra de la banda de la pestaña «Costos» de un proyecto. */
export function Kpi({ cifra, texto, tono }: { cifra: ReactNode; texto: ReactNode; tono?: Tono }) {
  return (
    <div className={c.kpi} data-tone={tono}>
      <b>{cifra}</b>
      <span>{texto}</span>
    </div>
  );
}

/**
 * Lo que puede hacer quien entró, según la API. `null` mientras carga. Si la API no contestó (sin red,
 * servidor caído) sigue sin dar acceso, pero lo dice con `sinRespuesta` para que la pantalla no le
 * diga «esta sección no es tuya» a quien sí puede verla; `reintentar` vuelve a preguntar.
 */
export type AccesoCostos = Acceso & { sinRespuesta?: boolean; motivo?: string; reintentar?: () => void };

export function useAccesoCostos(token: string | null | undefined): AccesoCostos | null {
  const [acceso, setAcceso] = useState<AccesoCostos | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    getAcceso(token)
      .then((a) => vivo && setAcceso(a))
      .catch((e: unknown) => {
        if (!vivo) return;
        setAcceso({
          veTodo: false,
          puedeLigar: false,
          sinRespuesta: !fueNegado(e),
          motivo: formatApiError(e, "El servidor no contestó como se esperaba. Vuelve a intentarlo en un momento."),
          reintentar: () => {
            setAcceso(null);
            setIntento((n) => n + 1);
          },
        });
      });
    return () => {
      vivo = false;
    };
  }, [token, intento]);
  return acceso;
}

/** La API no contestó al preguntar el acceso: se dice eso y se ofrece reintentar. */
export function CostosSinRespuesta({ acceso, titulo }: { acceso: AccesoCostos; titulo: string }) {
  return (
    <PaginaCostos acceso={acceso} titulo={titulo}>
      <EmptyState
        tone="danger"
        title={`No se pudo abrir ${titulo}`}
        description={acceso.motivo ?? "El servidor no contestó. Vuelve a intentarlo en un momento."}
        action={<Button onClick={() => acceso.reintentar?.()}>Reintentar</Button>}
      />
    </PaginaCostos>
  );
}

/** El servidor contestó «no puedes» (401 o 403); cualquier otra falla es que no contestó bien. */
function fueNegado(e: unknown): boolean {
  const texto = e instanceof Error ? e.message : "";
  return /"status(Code)?"\s*:\s*40[13]\b/.test(texto) || /^HTTP 40[13]\b/.test(texto);
}

/** Costos no está en el menú: se entra desde Proyectos, y solo le sale a quien de verdad puede ligar horas. */
export function EntradaACostos() {
  const { user, token } = useUser();
  const acceso = useAccesoCostos(canUserAccessPath(user, "/erp/costos") ? token : null);
  return acceso?.puedeLigar || acceso?.veTodo ? <ButtonLink href="/erp/costos">Horas sin proyecto</ButtonLink> : null;
}
