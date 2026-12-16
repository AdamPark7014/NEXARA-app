"use client";

/**
 * La ficha del cliente de proyecto, dentro de Proyectos (punto 2.3: «Clientes de proyecto viven en Proyectos»).
 *
 * Es la misma ficha del padrón (`/erp/clientes/[id]`), no una copia: por la ruta sabe que está en Proyectos
 * (`casaDeLaFicha`), regresa a «Clientes de proyecto» y habla de archivar.
 */
import FichaDelCliente from "../../../clientes/[id]/page";

export default function FichaClienteDeProyecto() {
  return <FichaDelCliente />;
}
