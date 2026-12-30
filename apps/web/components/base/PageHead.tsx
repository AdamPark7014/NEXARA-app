"use client";

import Link from "next/link";
import { usePathnameSeguro } from "@/components/ui/usePathnameSeguro";
import { isValidElement, useContext, useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ModuloTile from "@/components/ui/ModuloTile";
import IconoColor, { tieneIconoColor } from "@/components/ui/IconoColor";
import { FlechaDeLaBarraContext } from "@/components/app-shell/menu-context";
import { useAreaActiva } from "@/lib/area-activa";
import { moduloDeRuta } from "@/lib/modulo-de-ruta";
import { rotuloDeRuta } from "@/lib/rotulo-de-ruta";
import s from "./base.module.css";

export type PageHeadCrumb = { label: ReactNode; href?: string };

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Encabezado de página: familia y módulo en chico, título grande, una línea de descripción, acciones a la derecha
 * y, si hay, pestañas debajo. Es el mismo en todos los módulos del panel.
 *
 * Acciones: `tertiaryActions` → `secondaryActions` → `actions` → `primaryAction`, en
 * ese orden de izquierda a derecha, para que el primario siempre quede al final.
 */
export function PageHead({
  title,
  description,
  actions,
  back: regreso,
  meta,
  tabs,
  eyebrow,
  area,
  icon,
  retrato,
  breadcrumbs,
  primaryAction,
  secondaryActions,
  tertiaryActions,
  variant = "default",
  density = "default",
  className,
  style,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Enlace chico arriba del título («‹ Asistencias»). */
  back?: { href: string; label: ReactNode };
  /** Insignias o datos cortos debajo de la descripción. */
  meta?: ReactNode;
  /** Pestañas (<Tabs/>) pegadas al borde inferior del encabezado. */
  tabs?: ReactNode;
  /** Texto chico sobre el título donde la ruta no es de ningún módulo, o un nodo con enlace para volver. */
  eyebrow?: ReactNode;
  /** El mismo renglón chico, cuando la página sabe más que la ruta («Comercial · Clientes finales», «Desempeño · semana 50»). */
  area?: ReactNode;
  /** Icono del módulo en una pastilla de marca junto al título. */
  icon?: ReactNode;
  /** La foto de la persona de la página, junto a su nombre. Va en lugar del icono y se ve en todos los tamaños. */
  retrato?: ReactNode;
  /** Migas sobre el título: arreglo `{ label, href }` o nodo propio. */
  breadcrumbs?: PageHeadCrumb[] | ReactNode;
  /** La acción a la que vino la persona: una sola, va al final. */
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  /** Acciones de texto o menú «···»; van primero, separadas por una raya. */
  tertiaryActions?: ReactNode;
  variant?: "default" | "hero";
  density?: "default" | "ops";
  className?: string;
  style?: CSSProperties;
}) {
  // La flecha de la barra de arriba ya lleva a ese lugar: no se dice dos veces.
  const flecha = useContext(FlechaDeLaBarraContext);
  const back = regreso && regreso.href === flecha ? undefined : regreso;
  const migas = Array.isArray(breadcrumbs) && !isValidElement(breadcrumbs) ? (breadcrumbs as PageHeadCrumb[]) : null;
  const crumbs = migas && flecha && migas.length <= 2 && migas[0]?.href === flecha ? null : migas;
  // Cada pantalla de módulo lleva el mosaico y la tinta de su módulo (dirección v2); el hero y lo que no es de ningún módulo, no.
  const ruta = usePathnameSeguro();
  const deLaRuta = moduloDeRuta(ruta);
  // Comercial y Operativo comparten dirección: el ícono es el del área que la pantalla anunció.
  const areaActiva = useAreaActiva();
  const moduloId = deLaRuta === "erp-operativo" && areaActiva?.clave === "comercial" ? areaActiva.clave : deLaRuta;
  // «Recursos · Vehículos»: lo dice la ruta. El `eyebrow` de la página cuenta donde no hay módulo o cuando lleva un enlace para volver.
  // No se repite lo que ya dice el título («Servicios» sobre «Servicios»), ni va cuando arriba ya están las pestañas del área (`area={null}`).
  const rotuloPedido = area ?? (isValidElement(eyebrow) ? eyebrow : (rotuloDeRuta(ruta) ?? eyebrow));
  // «Personas · Usuarios y roles» sobre «Usuarios y roles» se queda en «Personas».
  const cola = typeof title === "string" ? ` · ${title}`.toLowerCase() : null;
  const rotulo =
    area === null || (typeof rotuloPedido === "string" && rotuloPedido === title)
      ? null
      : typeof rotuloPedido === "string" && cola && rotuloPedido.toLowerCase().endsWith(cola)
        ? rotuloPedido.slice(0, -cola.length)
        : rotuloPedido;
  const hayAcciones = Boolean(tertiaryActions || secondaryActions || actions || primaryAction);
  const restoDeAcciones = Boolean(secondaryActions || actions || primaryAction);
  return (
    <header className={[s.head, className].filter(Boolean).join(" ")} data-variant={variant} data-density={density} style={style}>
      {crumbs ? (
        <nav aria-label="Ruta de la página" className={s.headCrumbs}>
          <ol>
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              return (
                <li key={i}>
                  {c.href && !last ? <Link href={c.href}>{c.label}</Link> : <span aria-current={last ? "page" : undefined}>{c.label}</span>}
                </li>
              );
            })}
          </ol>
        </nav>
      ) : breadcrumbs && !migas ? (
        <div className={s.headCrumbs}>{breadcrumbs as ReactNode}</div>
      ) : null}
      <div className={s.headTop}>
        <div className={s.headText}>
          {back ? (
            <Link href={back.href} className={s.headBack}>
              <Chevron />
              {back.label}
            </Link>
          ) : null}
          {rotulo && !back ? <div className={s.headEyebrow}>{rotulo}</div> : null}
          <div className={s.headTitleRow}>
            {retrato ? (
              <span className={s.headRetrato}>{retrato}</span>
            ) : moduloId && variant !== "hero" ? (
              <span className={s.headTile}>
                {/* El mismo ícono relleno a color del cuadro de Inicio (maqueta de vertientes, 21-12): se reconoce el módulo al entrar. */}
                {tieneIconoColor(moduloId) ? (
                  <span className={s.headIconoColor}>
                    <IconoColor clave={moduloId} size={28} />
                  </span>
                ) : (
                  <ModuloTile moduleId={moduloId} size={28} />
                )}
              </span>
            ) : icon ? (
              <span className={s.headIcon} aria-hidden="true">
                {icon}
              </span>
            ) : null}
            <h1 className={s.headTitle} data-largo={typeof title === "string" && title.length > 34 ? "" : undefined}>
              {title}
            </h1>
          </div>
          {description ? <p className={s.headDesc}>{description}</p> : null}
          {meta ? <div className={s.headMeta}>{meta}</div> : null}
        </div>
        {hayAcciones ? (
          <div className={s.headActions} data-scroll-x="">
            {tertiaryActions ? <div className={s.headActionsGroup}>{tertiaryActions}</div> : null}
            {tertiaryActions && restoDeAcciones ? <span className={s.headDivider} aria-hidden="true" /> : null}
            {secondaryActions}
            {actions}
            {primaryAction}
          </div>
        ) : null}
      </div>
      {tabs ? <div className={s.headTabs}>{tabs}</div> : null}
    </header>
  );
}

export type TabItem<T extends string> = {
  id: T;
  label: ReactNode;
  icon?: ComponentType<{ "aria-hidden"?: boolean | "true" }>;
  count?: number;
};

/**
 * Pestañas subrayadas. `modo="pestanas"` usa roles tablist/tab; `modo="filtro"` es un
 * grupo de botones con `aria-pressed` (para filtros que se prenden y apagan).
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  modo = "pestanas",
  todasVisibles = false,
}: {
  items: ReadonlyArray<TabItem<T>>;
  value: T | null;
  onChange: (id: T) => void;
  ariaLabel: string;
  modo?: "pestanas" | "filtro";
  /** Para el módulo que debe enseñar todas sus secciones en una fila, sin «Más». */
  todasVisibles?: boolean;
}) {
  const esTab = modo === "pestanas";
  const [masAbierto, setMasAbierto] = useState(false);
  const [masPos, setMasPos] = useState<{ top: number; left: number } | null>(null);
  const masBoton = useRef<HTMLButtonElement>(null);
  const masMenu = useRef<HTMLDivElement>(null);

  // Más de seis secciones no se leen de un vistazo: cinco a la vista y el resto en «Más»; la abierta siempre se ve.
  // En el teléfono caben menos: con más de cinco, cuatro a la vista y «Más».
  const [estrecho, setEstrecho] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const consulta = window.matchMedia("(max-width: 519px)");
    const leer = () => setEstrecho(consulta.matches);
    leer();
    consulta.addEventListener("change", leer);
    return () => consulta.removeEventListener("change", leer);
  }, []);

  // En el teléfono «Más» abre una fila de opciones EN LÍNEA, debajo de las pestañas y dentro del flujo: sin capa
  // fija que flote sobre el contenido, tape botones o se quede colgada al desplazar (capataz «fijo-atrapado» y
  // «boton-tapado» en Asistencias, 19-12). En pantallas anchas sigue siendo un menú flotante.
  const enLinea = estrecho;

  useEffect(() => {
    if (!masAbierto) return;
    if (!enLinea) {
      const r = masBoton.current?.getBoundingClientRect();
      if (r) setMasPos({ top: r.bottom + 6, left: Math.min(r.left, window.innerWidth - 228) });
    }
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!masMenu.current?.contains(t) && !masBoton.current?.contains(t)) setMasAbierto(false);
    };
    const cerrar = () => setMasAbierto(false);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMasAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    // El menú flotante se desancla al desplazar; la fila en línea se desplaza con la página y no necesita cerrarse.
    if (!enLinea) window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
      if (!enLinea) window.removeEventListener("scroll", cerrar, true);
      window.removeEventListener("resize", cerrar);
    };
  }, [masAbierto, enLinea]);

  const aLaVista = estrecho ? 4 : 5;
  const conMas = esTab && !todasVisibles && items.length > aLaVista + 1;
  const primeras = conMas ? items.slice(0, aLaVista) : items;
  const abiertaOculta = conMas && !primeras.some((i) => i.id === value) ? items.find((i) => i.id === value) : undefined;
  const visibles = abiertaOculta ? [...primeras.slice(0, aLaVista - 1), abiertaOculta] : primeras;
  const resto = conMas ? items.filter((i) => !visibles.some((v) => v.id === i.id)) : [];

  const opcionesMas = resto.map(({ id, label, icon: Icon, count }) => (
    <button
      key={id}
      type="button"
      role="menuitem"
      className={s.tabsMenuItem}
      onClick={() => {
        setMasAbierto(false);
        onChange(id);
      }}
    >
      {Icon ? <Icon aria-hidden="true" /> : null}
      {label}
      {count != null ? <span className={s.count}>{count}</span> : null}
    </button>
  ));

  return (
    <>
      <div className={s.tabs} role={esTab ? "tablist" : "group"} aria-label={ariaLabel} data-scroll-x>
        {visibles.map(({ id, label, icon: Icon, count }) => {
          const on = value === id;
          return (
            <button
              key={id}
              type="button"
              className={s.tab}
              {...(esTab ? { role: "tab", "aria-selected": on } : { "aria-pressed": on })}
              onClick={() => onChange(id)}
            >
              {Icon ? <Icon aria-hidden="true" /> : null}
              {label}
              {count != null ? <span className={s.count}>{count}</span> : null}
            </button>
          );
        })}
        {resto.length > 0 ? (
          <button
            ref={masBoton}
            type="button"
            className={s.tab}
            // Dentro de un tablist todo hijo es pestaña (axe aria-required-children, capataz 19-12).
            {...(esTab ? { role: "tab", "aria-selected": false } : {})}
            aria-haspopup="menu"
            aria-expanded={masAbierto}
            onClick={() => setMasAbierto((v) => !v)}
          >
            Más
            <span className={s.count}>{resto.length}</span>
          </button>
        ) : null}
        {masAbierto && masPos && !enLinea
          ? createPortal(
              <div ref={masMenu} role="menu" aria-label={`Más: ${ariaLabel}`} className={s.tabsMenu} style={masPos}>
                {opcionesMas}
              </div>,
              document.body,
            )
          : null}
      </div>
      {masAbierto && enLinea && resto.length > 0 ? (
        <div ref={masMenu} role="menu" aria-label={`Más: ${ariaLabel}`} className={s.tabsEnLinea}>
          {opcionesMas}
        </div>
      ) : null}
    </>
  );
}
