"use client";

import { usePathname } from "next/navigation";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ContextRail from "@/components/ui/ContextRail";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { useUser } from "@/components/UserContext";
import { canUserAccessPath } from "@/lib/user-access";
import s from "./HrModuleRail.module.css";

/**
 * Las secciones de Recursos Humanos, en una sola fila (maqueta aprobada por Adam, 30-12-2026). Antes eran tres filas de
 * pestañas encimadas: Usuarios/Plantilla, los submódulos y las vistas de la plantilla. En el teléfono son un solo selector.
 *
 * Solo aparecen las secciones que quien mira puede abrir: decide `canUserAccessPath`, la misma función de la guarda de
 * ruta y del menú. Antes salían todas a todos y algunas llevaban a una página que negaba el paso.
 */
export type SeccionDePersonas = "personas" | "permisos" | "evaluaciones";

const SECCIONES = [
  { id: "personas", label: "Personas", href: "/erp/hr" },
  { id: "permisos", label: "Permisos", href: "/erp/hr?seccion=permisos" },
  { id: "evaluaciones", label: "Evaluaciones", href: "/erp/hr?seccion=evaluaciones" },
  { id: "incidencias", label: "Incidencias y sanciones", href: "/erp/hr/incidencias" },
  { id: "prenomina", label: "Prenómina", href: "/erp/hr/prenomina" },
  { id: "org", label: "Organigrama", href: "/erp/organigrama" },
  { id: "kpis", label: "Indicadores", href: "/erp/hr/kpis" },
  { id: "cuentas", label: "Cuentas y roles", href: "/erp/users" },
] as const;

/** Medidas, cargos por pérdida y las multas de antes son parte de «Incidencias y sanciones». */
const DE_INCIDENCIAS = /^\/erp\/hr\/(incidencias|fines|medidas|cargos-perdida)(\/|$)/;

function seccionDeRuta(ruta: string, seccion: SeccionDePersonas): string | undefined {
  if (ruta === "/erp/hr") return seccion;
  if (/^\/erp\/hr\/\d+(\/|$)/.test(ruta)) return "personas";
  if (DE_INCIDENCIAS.test(ruta)) return "incidencias";
  return SECCIONES.find((x) => x.href !== "/erp/hr" && (ruta === x.href || ruta.startsWith(`${x.href}/`)))?.id;
}

export default function HrModuleRail({
  seccion = "personas",
  permisosPorAprobar = 0,
}: {
  /** La vista abierta dentro de la plantilla; las demás secciones las dice la ruta. */
  seccion?: SeccionDePersonas;
  permisosPorAprobar?: number;
}) {
  const ruta = usePathname() ?? "";
  const { user } = useUser();
  const visibles = SECCIONES.filter((x) => canUserAccessPath(user, x.href.split("?")[0]));

  // Una fila con una sola pestaña no lleva a ningún lado.
  if (visibles.length < 2) return null;

  const activa = seccionDeRuta(ruta, seccion);
  const abierta = visibles.find((x) => x.id === activa)?.label ?? "Recursos Humanos";
  const texto = (x: (typeof SECCIONES)[number]) =>
    x.id === "permisos" && permisosPorAprobar > 0 ? (
      <>
        {x.label} <span className={s.cuenta} aria-label={`${permisosPorAprobar} por aprobar`}>{permisosPorAprobar}</span>
      </>
    ) : (
      x.label
    );

  return (
    <>
      <div className={s.fila}>
        <ContextRail
          ariaLabel="Secciones de Recursos Humanos"
          items={visibles.map((x) => ({ id: x.id, label: texto(x), href: x.href, active: x.id === activa }))}
        />
      </div>
      <div className={s.selector}>
        <Desplegable
          etiqueta={`${abierta} ${visibles.length} secciones, cambiar de sección`}
          alinear="inicio"
          claseBoton={s.boton}
          boton={
            <>
              <strong>{abierta}</strong>{" "}
              <span className={s.cuantas}>
                {visibles.length} secciones <ExpandMoreRoundedIcon fontSize="small" aria-hidden />
              </span>
            </>
          }
        >
          {(cerrar) => (
            // Entre Personas, Permisos y Evaluaciones no cambia la página, así que el menú se cierra aquí.
            <div className={s.opciones} onClick={cerrar}>
              {visibles.map((x) => (
                <OpcionDeMenu key={x.id} href={x.href}>
                  {texto(x)}
                </OpcionDeMenu>
              ))}
            </div>
          )}
        </Desplegable>
      </div>
    </>
  );
}
