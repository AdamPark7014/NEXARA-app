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
export type SeccionComercial = "prospectos" | "ventas" | "clientes";

type Cuentas<T extends string> = Partial<Record<T, number | null | undefined>>;

/** Proyectos · Cotizaciones · Clientes de proyecto. `aqui`: la pantalla que la pinta. */
export function seccionesDeProyectos(
  user: Quien,
  { aqui, cuentas = {}, conClientes }: { aqui: "proyectos" | "cotizaciones"; cuentas?: Cuentas<SeccionProyectos>; conClientes?: boolean },
): SeccionDeVertiente<SeccionProyectos>[] {
  const enProyectos = aqui === "proyectos";
  const abreProyectos = enProyectos || canUserAccessPath(user, "/erp/proyectos");
  const abreCotizaciones = !enProyectos || canUserAccessPath(user, "/erp/cotizaciones");
  return [
    ...(abreProyectos ? [{ id: "proyectos" as const, label: "Proyectos", count: cuentas.proyectos, href: enProyectos ? undefined : "/erp/proyectos" }] : []),
    ...(abreCotizaciones ? [{ id: "cotizaciones" as const, label: "Cotizaciones", count: cuentas.cotizaciones, href: enProyectos ? "/erp/cotizaciones" : undefined }] : []),
    ...(abreProyectos && (conClientes ?? true)
      ? [{ id: "clientes" as const, label: "Clientes de proyecto", count: cuentas.clientes, href: enProyectos ? undefined : "/erp/proyectos?vista=clientes" }]
      : []),
  ];
}

/**
 * Prospectos · Ventas · Clientes finales. Quien vende trabaja sus prospectos en Ventas (embudo incluido); quien no, los ve en
 * Operativo, que solo enseña los que llegaron del sitio.
 */
export function seccionesDeComercial(
  user: Quien,
  { aqui, cuentas = {} }: { aqui: "prospectos" | "operativo"; cuentas?: Cuentas<SeccionComercial> },
): SeccionDeVertiente<SeccionComercial>[] {
  const enProspectos = aqui === "prospectos";
  const vende = enProspectos || canUserAccessPath(user, "/erp/ventas");
  const abreOperativo = !enProspectos || canUserAccessPath(user, "/erp/operativo");
  const fuera = (vista: string) => (enProspectos ? `/erp/operativo?area=comercial&vista=${vista}` : undefined);
  return [
    { id: "prospectos", label: "Prospectos", count: cuentas.prospectos, href: !enProspectos && vende ? "/erp/ventas" : undefined },
    ...(abreOperativo
      ? [
          { id: "ventas" as const, label: "Ventas", count: cuentas.ventas, href: fuera("comercial") },
          { id: "clientes" as const, label: "Clientes finales", count: cuentas.clientes, href: fuera("clientes") },
        ]
      : []),
  ];
}
