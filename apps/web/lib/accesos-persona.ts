/**
 * Quién ve qué: los accesos que dirección general prende por persona en Usuarios (claves de `User.accesos`).
 * La API las valida en `apps/api/src/common/visibilidad/visibilidad.ts`; `accesos-persona.spec.ts` cuida que
 * las dos listas no se separen.
 */
export const ACCESOS_PERSONA = [
  { clave: "precios.ver", etiqueta: "Ver precios", ayuda: "Ve costos y precios aunque su puesto no los vea." },
  { clave: "cotizaciones.ver_todas", etiqueta: "Ver todas las cotizaciones", ayuda: "Ve las cotizaciones de todos, no solo las suyas." },
  {
    clave: "proyectos.ver_todos",
    etiqueta: "Ver todos los proyectos",
    ayuda: "Abre cualquier proyecto, no solo los que lleva o en los que está. El dinero lo sigue decidiendo «Ver precios».",
  },
  {
    clave: "ventas.vender",
    etiqueta: "También vende (entra a Ventas)",
    ayuda: "Para quien está en campo y trae clientes: le aparece Ventas con sus prospectos y su embudo.",
  },
  {
    clave: "boveda.clientes",
    etiqueta: "Abre la caja fuerte de los clientes",
    ayuda: "Ve las contraseñas de todos los clientes de servicio y sus sucursales. Cada vez que la abre queda registrado.",
  },
] as const;

export function accesosCambiaron(a: string[], b: string[]): boolean {
  return a.length !== b.length || a.some((x) => !b.includes(x));
}
