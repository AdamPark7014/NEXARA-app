import type { SeccionDeVertiente } from "@/components/base/FranjaVertiente";
import { canUserAccessPath } from "@/lib/user-access";

/**
 * Las secciones de cada área (maquetas aprobadas, 24-12-2026). Proyectos y Comercial se reparten en varias pantallas: cada una
 * arma la misma franja con estas funciones, y la sección que vive en otra pantalla lleva su dirección.
 *
 * Una sección a la que la persona no puede entrar no sale; una cuenta que esta pantalla no conoce se queda sin número.
 */
type Quien = Parameters<typeof canUserAccessPath>[0];

export type SeccionProyectos = "proyectos" | "cotizaciones" | "clientes";
export type SeccionServicios = "clientes" | "abiertos" | "mios" | "cotizaciones";
export type SeccionComercial = "prospectos" | "ventas" | "clientes" | "cotizaciones";

type Cuentas<T extends string> = Partial<Record<T, number | null | undefined>>;

/** Módulos que la empresa le esconde a quien entra (`useHiddenModuleIds`). */
type Ocultos = ReadonlySet<string>;

/** Las cotizaciones propias de cada sala (Adam, 30-12-2026). El módulo Cotizaciones las trae todas. */
const COTIZACIONES_DE = { proyectos: "/erp/proyectos/cotizaciones", servicios: "/erp/servicios/cotizaciones", comercial: "/erp/operativo/cotizaciones" } as const;

function pestanaDeCotizaciones(user: Quien, sala: keyof typeof COTIZACIONES_DE, aqui: boolean, count?: number | null, ocultos?: Ocultos) {
  if (!aqui && (ocultos?.has("erp-cotizaciones") || !canUserAccessPath(user, "/erp/cotizaciones"))) return [];
  return [{ id: "cotizaciones" as const, label: "Cotizaciones", count, href: aqui ? undefined : COTIZACIONES_DE[sala] }];
}

/** Proyectos · Cotizaciones · Clientes de proyecto. `aqui`: la pantalla que la pinta. */
export function seccionesDeProyectos(
  user: Quien,
  { aqui, cuentas = {}, conClientes = true, ocultos }: { aqui: "proyectos" | "cotizaciones"; cuentas?: Cuentas<SeccionProyectos>; conClientes?: boolean; ocultos?: Ocultos },
): SeccionDeVertiente<SeccionProyectos>[] {
  const enProyectos = aqui === "proyectos";
  const abreProyectos = enProyectos || canUserAccessPath(user, "/erp/proyectos");
  return [
    ...(abreProyectos ? [{ id: "proyectos" as const, label: "Proyectos", count: cuentas.proyectos, href: enProyectos ? undefined : "/erp/proyectos" }] : []),
    ...pestanaDeCotizaciones(user, "proyectos", !enProyectos, cuentas.cotizaciones, ocultos),
    ...(abreProyectos && conClientes
      ? [{ id: "clientes" as const, label: "Clientes de proyecto", count: cuentas.clientes, href: enProyectos ? undefined : "/erp/proyectos?vista=clientes" }]
      : []),
  ];
}

/** Clientes · Tickets · Los míos · Cotizaciones. Quien no gestiona Servicios solo tiene sus tickets. */
export function seccionesDeServicios(
  user: Quien,
  { aqui, cuentas = {}, gestion = true, conMios = false, ocultos }: { aqui: "servicios" | "cotizaciones"; cuentas?: Cuentas<SeccionServicios>; gestion?: boolean; conMios?: boolean; ocultos?: Ocultos },
): SeccionDeVertiente<SeccionServicios>[] {
  if (!gestion) return [{ id: "mios", label: "Mis tickets", count: cuentas.mios }];
  const enServicios = aqui === "servicios";
  const abreServicios = enServicios || canUserAccessPath(user, "/erp/servicios");
  return [
    ...(abreServicios
      ? [
          { id: "clientes" as const, label: "Clientes", count: cuentas.clientes, href: enServicios ? undefined : "/erp/servicios" },
          { id: "abiertos" as const, label: "Tickets", count: cuentas.abiertos, href: enServicios ? undefined : "/erp/servicios?vista=abiertos" },
        ]
      : []),
    ...(enServicios && conMios ? [{ id: "mios" as const, label: "Los míos", count: cuentas.mios }] : []),
    ...pestanaDeCotizaciones(user, "servicios", !enServicios, cuentas.cotizaciones, ocultos),
  ];
}

/**
 * Prospectos · Ventas · Cotizaciones · Clientes finales. Quien vende trabaja sus prospectos en Ventas (embudo incluido);
 * quien no, los ve en Operativo, que solo enseña los que llegaron del sitio.
 */
export function seccionesDeComercial(
  user: Quien,
  { aqui, cuentas = {}, ocultos }: { aqui: "prospectos" | "operativo" | "cotizaciones"; cuentas?: Cuentas<SeccionComercial>; ocultos?: Ocultos },
): SeccionDeVertiente<SeccionComercial>[] {
  const enOperativo = aqui === "operativo";
  const vende = aqui === "prospectos" || canUserAccessPath(user, "/erp/ventas");
  const abreOperativo = enOperativo || canUserAccessPath(user, "/erp/operativo");
  const fuera = (vista: string) => (enOperativo ? undefined : `/erp/operativo?area=comercial&vista=${vista}`);
  const prospectos = aqui === "prospectos" ? undefined : vende ? "/erp/ventas" : fuera("prospectos");
  return [
    ...(vende || abreOperativo ? [{ id: "prospectos" as const, label: "Prospectos", count: cuentas.prospectos, href: prospectos }] : []),
    ...(abreOperativo ? [{ id: "ventas" as const, label: "Ventas", count: cuentas.ventas, href: fuera("comercial") }] : []),
    ...pestanaDeCotizaciones(user, "comercial", aqui === "cotizaciones", cuentas.cotizaciones, ocultos),
    ...(abreOperativo ? [{ id: "clientes" as const, label: "Clientes finales", count: cuentas.clientes, href: fuera("clientes") }] : []),
  ];
}
