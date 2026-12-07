"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import PublicIcon from "@/app/components/PublicIcon";
import { useScrollLock } from "@/components/ui/useScrollLock";
import s from "./encabezado.module.css";
import base from "./sitio.module.css";
import { contactoDesde, ruta } from "./rutas";
import TemaBoton from "./TemaBoton";
import Flecha from "./Flecha";
import { MENU_INDUSTRIAS, MENU_SERVICIOS, type Opcion } from "./menu";

export { MENU_INDUSTRIAS, MENU_SERVICIOS };

const ENLACES = [
  { href: "/proyectos", label: "Proyectos" },
  { href: "/nosotros", label: "Nosotros" },
  { href: "/blog", label: "Blog" },
];

type MenuId = "servicios" | "industrias";

/** Evento con el que el botón «Buscar» abre la paleta de comandos (Paleta.tsx). */
export const ABRIR_PALETA = "sitio:paleta";

const Chevron = () => (
  <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 3.5l3 3 3-3" />
  </svg>
);

export default function Encabezado() {
  const camino = usePathname();
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [hoja, setHoja] = useState(false);
  const [hojaGrupo, setHojaGrupo] = useState<MenuId | null>(null);
  const [bajado, setBajado] = useState(false);
  // Cada página abre con un escenario de noche (`data-hero-noche`) y cierra con otro (`data-noche-zona`): mientras
  // uno queda detrás de la barra, la barra viste de noche también. `null` es «todavía no se mide» (servidor y primer
  // pintado): ahí decide el CSS con `:has()`.
  const [noche, setNoche] = useState<boolean | null>(null);
  const portada = camino === ruta("/");
  const [atajo, setAtajo] = useState("Ctrl K");
  const cierre = useRef<number | undefined>(undefined);
  const barra = useRef<HTMLElement>(null);
  const yaMontada = useRef(false);
  /** El panel abierto, ¿se fijó con un clic, un toque o el teclado? (si solo se pasó el ratón, el clic no lo cierra). */
  const fijo = useRef(false);
  const botones = useRef<Record<MenuId, HTMLButtonElement | null>>({ servicios: null, industrias: null });
  const botonHoja = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)) setAtajo("⌘K");
  }, []);

  // Antes de pintar: al cambiar de página la barra no parpadea con el color de la anterior.
  useLayoutEffect(() => {
    const alBajar = () => {
      setBajado(window.scrollY > 8);
      // ¿Qué hay detrás de la barra, a media altura (32 px)?
      let detras = false;
      for (const zona of document.querySelectorAll("[data-hero-noche], [data-noche-zona]")) {
        const r = zona.getBoundingClientRect();
        if (r.top <= 32 && r.bottom > 32) {
          detras = true;
          break;
        }
      }
      setNoche(detras);
    };
    alBajar();
    // Al cambiar de página, Next devuelve el scroll arriba después de este efecto (su manejador vive más abajo en el
    // árbol): la primera medida sale con el scroll de la página anterior. Se mide otra vez al terminar el commit,
    // antes de pintar, y la barra adopta ese estado de golpe (`data-salto` apaga sus transiciones un cuadro). Sin
    // esto, el vidrio claro de la página anterior se desvanecía 0.3 s sobre el escenario de noche de la nueva.
    let vivo = true;
    let cuadro = 0;
    const b = barra.current;
    if (yaMontada.current && b) {
      b.setAttribute("data-salto", "");
      queueMicrotask(() => {
        if (vivo) flushSync(alBajar);
      });
      cuadro = requestAnimationFrame(() => {
        cuadro = requestAnimationFrame(() => b.removeAttribute("data-salto"));
      });
    }
    yaMontada.current = true;
    window.addEventListener("scroll", alBajar, { passive: true });
    window.addEventListener("resize", alBajar, { passive: true });
    return () => {
      vivo = false;
      cancelAnimationFrame(cuadro);
      b?.removeAttribute("data-salto");
      window.removeEventListener("scroll", alBajar);
      window.removeEventListener("resize", alBajar);
    };
  }, [camino]);

  // Escape cierra lo que esté abierto y, si el foco estaba dentro, lo devuelve al botón que lo abrió (sin esto se
  // quedaba en un enlace que ya no existe y la persona perdía su lugar).
  useEffect(() => {
    if (!menu && !hoja) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const foco = document.activeElement;
      if (menu) {
        const boton = botones.current[menu];
        if (boton?.parentElement?.contains(foco)) boton.focus();
        setMenu(null);
      }
      if (hoja) {
        if (document.getElementById("sitio-hoja")?.contains(foco)) botonHoja.current?.focus();
        setHoja(false);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [menu, hoja]);

  // Un toque o un clic fuera del panel lo cierra (en pantallas táctiles no hay «quitar el ratón de encima»).
  useEffect(() => {
    if (!menu) return;
    const alPulsarFuera = (e: PointerEvent) => {
      const grupoAbierto = botones.current[menu]?.parentElement;
      if (grupoAbierto && e.target instanceof Node && !grupoAbierto.contains(e.target)) setMenu(null);
    };
    document.addEventListener("pointerdown", alPulsarFuera);
    return () => document.removeEventListener("pointerdown", alPulsarFuera);
  }, [menu]);

  // Con la hoja abierta la página de atrás no se mueve…
  useScrollLock(hoja);

  // …ni recibe el foco: sin esto, al seguir con Tab el foco se iba a enlaces tapados por la hoja.
  useEffect(() => {
    if (!hoja) return;
    const atras = Array.from(document.querySelectorAll<HTMLElement>("[data-sitio] main, [data-sitio] > footer"));
    atras.forEach((el) => el.setAttribute("inert", ""));
    return () => atras.forEach((el) => el.removeAttribute("inert"));
  }, [hoja]);

  useEffect(() => {
    setHoja(false);
    setMenu(null);
  }, [camino]);

  // Los paneles abren al pasar el ratón y también con clic, toque o teclado. Con el dedo no hay «pasar encima»: el
  // navegador manda entrar → soltar → salir → clic, y antes ese clic encontraba el panel abierto y lo cerraba (en
  // tabletas y laptops táctiles el menú parpadeaba y no se podía usar). Por eso el ratón es el único que abre al pasar.
  const abrirAlPasar = (id: MenuId) => {
    window.clearTimeout(cierre.current);
    if (menu !== id) fijo.current = false;
    setMenu(id);
  };
  const cerrarLuego = () => {
    window.clearTimeout(cierre.current);
    cierre.current = window.setTimeout(() => setMenu(null), 140);
  };
  const alternar = (id: MenuId) => {
    window.clearTimeout(cierre.current);
    // Si el panel ya estaba abierto solo por pasar el ratón, el clic lo deja fijo en vez de cerrarlo.
    if (menu === id && fijo.current) {
      setMenu(null);
      return;
    }
    fijo.current = true;
    setMenu(id);
  };

  // «Saltar al contenido»: el foco pasa al `<main>` de la página y el lector de pantalla lo anuncia. Sin JavaScript
  // el enlace lleva al ancla `#contenido` que el layout deja justo antes.
  const alSaltar = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const principal = document.querySelector<HTMLElement>("[data-sitio] main");
    if (!principal) return;
    e.preventDefault();
    principal.tabIndex = -1;
    principal.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };

  const actual = (href: string) => {
    const destino = ruta(href);
    return camino === destino || camino?.startsWith(`${destino}/`) ? "page" : undefined;
  };

  const grupo = (id: MenuId, etiqueta: string, opciones: Opcion[], pie: React.ReactNode) => (
    <div
      className={s.grupo}
      onPointerEnter={(e) => e.pointerType === "mouse" && abrirAlPasar(id)}
      onPointerLeave={(e) => e.pointerType === "mouse" && cerrarLuego()}
      // El foco salió del grupo hacia otro control: el panel se cierra para no tapar lo que sigue. Si no hay destino
      // (Safari no enfoca enlaces al hacer clic, o la ventana perdió el foco) se queda como está.
      onBlur={(e) => {
        const hacia = e.relatedTarget;
        if (hacia instanceof Node && !e.currentTarget.contains(hacia)) setMenu((m) => (m === id ? null : m));
      }}
    >
      <button
        ref={(el) => {
          botones.current[id] = el;
        }}
        type="button"
        className={s.navEnlace}
        data-nodo=""
        aria-expanded={menu === id}
        aria-controls={menu === id ? `menu-${id}` : undefined}
        onClick={() => alternar(id)}
      >
        {etiqueta}
        <Chevron />
      </button>
      {menu === id ? (
        <div className={s.panelPuente}>
          <div id={`menu-${id}`} className={`${s.panel} ${id === "industrias" ? s.panelAngosto : ""}`}>
            <div className={s.panelRejilla}>
              {opciones.map((o) => (
                <Link key={o.href} href={ruta(o.href)} className={s.opcion} onClick={() => setMenu(null)}>
                  <span className={s.opcionIcono}>
                    <PublicIcon name={o.icono} size={20} />
                  </span>
                  <span>
                    <span className={s.opcionTitulo}>{o.titulo}</span>
                    <span className={s.opcionTexto}>{o.texto}</span>
                  </span>
                </Link>
              ))}
            </div>
            <div className={s.panelPie}>{pie}</div>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <header
      ref={barra}
      className={`${s.barra} ${noche ? base.noche : ""}`}
      data-noche={noche === null ? "auto" : noche ? "si" : "no"}
      data-bajado={bajado || hoja ? "true" : "false"}
      data-cima={portada && noche !== false && !bajado && !hoja ? "true" : "false"}
    >
      <div className={`${base.contenedor} ${s.fila}`}>
        <a className={s.saltar} href="#contenido" onClick={alSaltar}>
          Saltar al contenido
        </a>
        <Link href={ruta("/")} className={s.marca} aria-label="NEXARA, inicio">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/nexara-mark-v2.png" alt="" className={s.marcaIso} width={30} height={30} />
          <span className={s.marcaNombre}>NEXARA</span>
        </Link>

        <nav className={s.nav} aria-label="Principal">
          {grupo(
            "servicios",
            "Servicios",
            MENU_SERVICIOS,
            <>
              <span>¿No sabes por dónde empezar?</span>
              <Link href={ruta("/contacto")} onClick={() => setMenu(null)}>
                Agenda un diagnóstico
                <Flecha />
              </Link>
            </>,
          )}
          {grupo(
            "industrias",
            "Industrias",
            MENU_INDUSTRIAS,
            <>
              <span>Cada industria tiene su riesgo típico.</span>
              <Link href={ruta("/servicios")} onClick={() => setMenu(null)}>
                Ver todos los servicios
                <Flecha />
              </Link>
            </>,
          )}
          {ENLACES.map((l) => (
            <Link key={l.href} href={ruta(l.href)} className={s.navEnlace} data-nodo="" aria-current={actual(l.href)}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className={s.lado}>
          <button
            type="button"
            className={s.buscar}
            onClick={() => {
              setHoja(false);
              window.dispatchEvent(new Event(ABRIR_PALETA));
            }}
            aria-keyshortcuts="Control+K Meta+K"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M20 20l-4.2-4.2" />
            </svg>
            <span className={s.buscarTexto}>Buscar</span>
            <kbd className={s.buscarTecla} suppressHydrationWarning>
              {atajo}
            </kbd>
          </button>
          <Link href={ruta("/contacto")} className={`${s.navEnlace} ${s.contacto}`} data-nodo="" aria-current={actual("/contacto")}>
            Contacto
          </Link>
          <TemaBoton className={s.icono} />
          <Link href={ruta(contactoDesde(camino))} className={s.cta} data-trazo="" data-track-conversion="header_cta">
            Cotizar
            <Flecha />
          </Link>
          <button
            ref={botonHoja}
            type="button"
            className={`${s.icono} ${s.menuBoton}`}
            aria-expanded={hoja}
            aria-controls={hoja ? "sitio-hoja" : undefined}
            aria-label={hoja ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setHoja((v) => !v)}
          >
            <span aria-hidden="true" />
          </button>
        </div>
      </div>

      {hoja ? (
        <nav id="sitio-hoja" className={s.hoja} aria-label="Menú">
          {(
            [
              ["servicios", "Servicios", MENU_SERVICIOS],
              ["industrias", "Industrias", MENU_INDUSTRIAS],
            ] as const
          ).map(([id, etiqueta, opciones]) => (
            <div key={id} className={s.hojaGrupo}>
              <button
                type="button"
                className={s.hojaEnlace}
                aria-expanded={hojaGrupo === id}
                onClick={() => setHojaGrupo((g) => (g === id ? null : id))}
              >
                {etiqueta}
                <Chevron />
              </button>
              {hojaGrupo === id ? (
                <div className={s.hojaSub}>
                  {opciones.map((o) => (
                    <Link key={o.href} href={ruta(o.href)} onClick={() => setHoja(false)}>
                      <span className={s.opcionIcono}>
                        <PublicIcon name={o.icono} size={18} />
                      </span>
                      {o.titulo}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {[...ENLACES, { href: "/contacto", label: "Contacto" }].map((l) => (
            <div key={l.href} className={s.hojaGrupo}>
              <Link href={ruta(l.href)} className={s.hojaEnlace} aria-current={actual(l.href)} onClick={() => setHoja(false)}>
                {l.label}
              </Link>
            </div>
          ))}
          <div className={s.hojaAcciones}>
            <Link href={ruta(contactoDesde(camino))} className={`${base.boton} ${base.botonPrimario}`} onClick={() => setHoja(false)}>
              Cotiza tu proyecto
            </Link>
          </div>
          <div className={s.hojaPie}>
            <a href="tel:+522226960350">+52 222 696 0350</a>
            <a href="mailto:gerencia@nexara.com.mx">gerencia@nexara.com.mx</a>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
