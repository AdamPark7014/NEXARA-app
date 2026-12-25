"use client";

import { createContext, useContext } from "react";

/** Un módulo del menú que ya se le armó a la persona (mismos permisos que el guard de ruta). */
export type ModuloDelMenu = { id: string; label: string; description?: string; url: string; cuenta?: string | null };

export type MenuDeCuadros = {
  /** Módulos a los que la persona puede entrar, en el orden del menú. */
  modulos: ModuloDelMenu[];
  nombre: string;
  /** Falso mientras la sesión y el menú del servidor no terminan de llegar. */
  listo: boolean;
};

const VACIO: MenuDeCuadros = { modulos: [], nombre: "", listo: false };

/** El Inicio de cuadros (`/erp/inicio`) lee de aquí; el AppShell es el único que decide qué módulos hay. */
export const MenuDeCuadrosContext = createContext<MenuDeCuadros>(VACIO);

/** A dónde lleva la flecha de la barra de arriba; null donde no hay. Así el encabezado de la página no la repite. */
export const FlechaDeLaBarraContext = createContext<string | null>(null);

export function useMenuDeCuadros(): MenuDeCuadros {
  return useContext(MenuDeCuadrosContext);
}
