"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ENTRADA_LISTA, ESPERA_ESCENA } from "../entrada";
import { PAUSA_EVENTO, aplicarPausa, leerPausa } from "../pausa";
import { cargarEscena } from "./cargar";
import type { Escena } from "./escena";
import type { Rotulo } from "./guion";
import { abreDeNoche, puedeCon3d } from "./servicios";
import t from "./tienda.module.css";

const TIENDA = "data-tienda";
/** El tema del sitio público vive en `<html>` y quien lo muestra (el botón de la barra) escucha este aviso. */
const TEMA = "data-public-theme";
const TEMA_EVENTO = "nexara:public-theme";
function ponerTema(tema: "dark" | "light") {
  document.documentElement.setAttribute(TEMA, tema);
  window.dispatchEvent(new CustomEvent(TEMA_EVENTO, { detail: tema }));
}
/** En qué paso del recorrido va la escena; lo lleva anotado el escenario (el servidor lo pinta en 0). */
const PASO = "data-paso";
/** La entrada se ve una vez por sesión; al recargar a propósito se vuelve a ver (entrada-guion.ts). */
const VISTA = "nx:intro";

const NOTAS: { id: Rotulo; color?: string; texto: string }[] = [
  { id: "sitio", texto: "Sitio de ejemplo: una tienda" },
  { id: "cam1", color: "var(--senal-cian)", texto: "CAM 01 · Acceso" },
  { id: "cam4", color: "var(--senal-cian)", texto: "CAM 04 · Piso de venta" },
  { id: "ap1", color: "var(--senal-teal)", texto: "AP 01 · Piso de venta" },
  { id: "rack", color: "var(--senal-ambar)", texto: "Rack principal" },
];
const ESTADOS = [
  { color: "var(--senal-cian)", nombre: "Videovigilancia", estado: "Todas en línea" },
  { color: "var(--senal-teal)", nombre: "Red y Wi‑Fi", estado: "Estable" },
  { color: "var(--senal-ambar)", nombre: "Respaldos", estado: "Completado" },
  { color: "var(--senal-magenta)", nombre: "Soporte", estado: "Sin pendientes" },
];
const color = (c?: string) => (c ? ({ "--c": c } as CSSProperties) : undefined);

/**
 * El lienzo de la portada: carga la escena 3D aparte (trae three.js) y la conecta con lo que el servidor ya pintó.
 * Todo lo que hay aquí dentro es adorno para quien ve (va con `aria-hidden`), menos los dos controles: repetir la
 * entrada y la pausa del sitio. Si la escena no puede arrancar, o el equipo no puede con ella, quita la marca
 * `data-tienda` y la página vuelve a su disposición normal, con el plano en vectores. Lo mismo mientras la ventana
 * sea muy baja para el recorrido (un teléfono acostado): al enderezarlo, la escena regresa.
 */
export default function Lienzo() {
  const marco = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const escena = useRef<Escena | null>(null);
  /** La escena no arrancó, o el equipo no pudo con ella: en esta visita ya no se vuelve a intentar. */
  const fallida = useRef(false);
  /**
   * Si la entrada ya se vio se decide una vez por visita a la portada. En desarrollo React repite los efectos al
   * montar, y la segunda pasada leería como «ya vista» la marca que acaba de guardar la primera.
   */
  const decidida = useRef(false);
  const [viva, setViva] = useState(false);
  const [pausa, setPausa] = useState(false);
  /** Veces que la pantalla giró y con eso cambió si hay 3D: cada una apaga la escena o la vuelve a encender. */
  const [giros, setGiros] = useState(0);

  // Al llegar a la portada con el menú los scripts en línea no corren: aquí se aplican sus mismas reglas antes de
  // pintar (si hay 3D, si la entrada ya se vio en esta sesión y la noche para quien no ha elegido tema). Al salir, el
  // sitio vuelve al claro con que abren las demás páginas, salvo que la persona haya elegido tema entre tanto.
  useLayoutEffect(() => {
    const html = document.documentElement;
    const ventana = window as unknown as { __nxTienda3d?: number; __nxGuion?: number; __nxNoche?: number };
    let noche = ventana.__nxNoche === 1;
    if (ventana.__nxTienda3d !== 1) {
      if (puedeCon3d()) html.setAttribute(TIENDA, "3d");
      if (abreDeNoche()) {
        ponerTema("dark");
        noche = true;
      }
    }
    ventana.__nxNoche = 0;
    if (!decidida.current && ventana.__nxGuion !== 1) {
      try {
        if (sessionStorage.getItem(VISTA)) html.setAttribute("data-intro", "visto");
        else sessionStorage.setItem(VISTA, "1");
      } catch {
        /* almacenamiento bloqueado: la entrada se repite */
      }
    }
    decidida.current = true;
    ventana.__nxTienda3d = 0;
    ventana.__nxGuion = 0;
    return () => {
      html.removeAttribute(TIENDA);
      if (noche && abreDeNoche()) ponerTema("light");
    };
  }, []);

  // Girar el teléfono cambia el alto que le queda a la escena, y acostado no cabe: se decide otra vez. Solo cuando
  // cambia el ancho, porque la barra del navegador que se esconde al bajar también cambia el alto y eso no debe
  // apagar ni encender nada a media lectura.
  useEffect(() => {
    const html = document.documentElement;
    let ancho = window.innerWidth;
    const alRedimensionar = () => {
      if (window.innerWidth === ancho) return;
      ancho = window.innerWidth;
      const puede = !fallida.current && puedeCon3d();
      if (puede === (html.getAttribute(TIENDA) === "3d")) return;
      if (puede) html.setAttribute(TIENDA, "3d");
      else {
        html.removeAttribute(TIENDA);
        setViva(false);
      }
      setGiros((n) => n + 1);
    };
    window.addEventListener("resize", alRedimensionar);
    return () => window.removeEventListener("resize", alRedimensionar);
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const caja = marco.current;
    const c = lienzo.current;
    const raiz = caja?.parentElement;
    if (!caja || !c || !raiz || html.getAttribute(TIENDA) !== "3d") return;
    let cancelada = false;
    // Quien espera a que termine la entrada (el aviso de cookies) se entera una sola vez: cuando el emblema queda
    // armado, o cuando ya no hay entrada que esperar porque la escena no sirvió o la persona se fue de la portada.
    let anunciada = false;
    const anunciar = () => {
      if (anunciada) return;
      anunciada = true;
      window.dispatchEvent(new Event(ENTRADA_LISTA));
    };
    // El asidero de las capturas se va con su escena: si se quedara puesto, la escena ya destruida, su lienzo y todo
    // el documento de la portada seguirían alcanzables el resto de la visita.
    const asidero = window as unknown as { __nxEscena?: Escena };
    const soltar = () => {
      if (escena.current && asidero.__nxEscena === escena.current) delete asidero.__nxEscena;
      escena.current = null;
    };
    let espera = 0;
    const sin3d = () => {
      window.clearTimeout(espera);
      fallida.current = true;
      soltar();
      html.removeAttribute(TIENDA);
      raiz.setAttribute(PASO, "0");
      setViva(false);
      anunciar();
    };
    const enPausa = leerPausa();
    setPausa(enPausa);
    // Si el archivo de la escena no termina de llegar (la red se quedó colgada, sin dar error), la portada no se queda
    // esperándolo con el lugar del emblema vacío: pasado el tope vuelve a su disposición normal. Y si llega después ya
    // no se monta: cambiar la página de forma a media lectura sería peor que quedarse sin escena.
    espera = window.setTimeout(() => {
      cancelada = true;
      sin3d();
    }, ESPERA_ESCENA);
    cargarEscena()
      .then(({ crearEscena }) => {
        if (cancelada) return;
        window.clearTimeout(espera);
        const uno = <T extends HTMLElement>(sel: string) => raiz.querySelector<T>(sel);
        const tira = uno("[data-tienda-tira]");
        const velo = uno("[data-tienda-velo]");
        const cajas = Array.from(raiz.querySelectorAll<HTMLElement>("[data-tienda-caja]"));
        if (!tira || !velo || cajas.length !== 7) return sin3d();
        const notas: Partial<Record<Rotulo, HTMLElement>> = {};
        for (const el of raiz.querySelectorAll<HTMLElement>("[data-ancla]")) notas[el.dataset.ancla as Rotulo] = el;
        const e = crearEscena({
          lienzo: c,
          marco: caja,
          escenario: raiz,
          tira,
          cajas,
          velo,
          notas,
          tablero: uno("[data-tienda-tablero]"),
          avisoTitulo: uno("[data-tienda-aviso]"),
          avisoTexto: uno("[data-tienda-aviso-2]"),
          piezas: Array.from(raiz.querySelectorAll<HTMLElement>("[data-tienda-pieza]")),
          // Al volver de un giro la entrada ya se vio en esta visita: el emblema regresa armado. Y con el sitio en
          // pausa el reloj de la escena no corre: una entrada que no avanza dejaría la portada sin emblema.
          armado: giros > 0 || enPausa || html.getAttribute("data-intro") === "visto",
          enPausa,
          alCambiarPaso: (paso) => raiz.setAttribute(PASO, String(paso)),
          alArmar: anunciar,
          alFallar: sin3d,
        });
        escena.current = e;
        // Asidero para las capturas del capataz y las pruebas en navegador (reloj fijo y cuadro a pedido).
        asidero.__nxEscena = e;
        setViva(true);
      })
      .catch(sin3d);
    return () => {
      cancelada = true;
      window.clearTimeout(espera);
      escena.current?.destruir();
      soltar();
      raiz.setAttribute(PASO, "0");
      anunciar();
    };
  }, [giros]);

  // La pausa es de todo el sitio: también se cambia desde el pie.
  useEffect(() => {
    const alCambiar = (ev: Event) => {
      const enPausa = (ev as CustomEvent<boolean>).detail;
      setPausa(enPausa);
      escena.current?.pausar(enPausa);
    };
    window.addEventListener(PAUSA_EVENTO, alCambiar);
    return () => window.removeEventListener(PAUSA_EVENTO, alCambiar);
  }, []);

  const repetir = () => {
    if (pausa) aplicarPausa(false);
    escena.current?.repetir();
    if (window.scrollY > 4) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div ref={marco} className={t.lienzo}>
      <canvas ref={lienzo} aria-hidden="true" />
      <div className={t.velo} data-tienda-velo="" />
      <div className={t.notas} aria-hidden="true">
        {NOTAS.map((n) => (
          <div key={n.id} className={`${t.nota} ${n.id === "sitio" ? t.notaSitio : ""}`} data-ancla={n.id} style={color(n.color)}>
            <i />
            <b>{n.texto}</b>
          </div>
        ))}
        <div className={t.nota} data-ancla="aviso" style={color("var(--senal-magenta)")}>
          <i />
          <b>
            <span data-tienda-aviso="">Cámara de acceso sin señal</span>
            <small data-tienda-aviso-2="">Ticket recibido. Técnico asignado.</small>
          </b>
        </div>
        <div className={t.tablero} data-tienda-tablero="">
          <div className={t.tableroCabeza}>
            <span>Centro de monitoreo</span>
            <span>Ejemplo</span>
          </div>
          <ul>
            {ESTADOS.map((e) => (
              <li key={e.nombre} style={color(e.color)}>
                <span>{e.nombre}</span>
                <span>{e.estado}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {viva ? (
        <div className={t.controles}>
          {/* El nombre de cada control empieza con el texto que se ve en él (quien lo dicta por voz dice lo que lee). */}
          <button type="button" className={t.control} onClick={repetir} aria-label="Repetir entrada del emblema">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4" />
              <path d="M2.2 1.8v3h3" />
            </svg>
            <span>Repetir entrada</span>
          </button>
          <button type="button" className={t.control} onClick={() => aplicarPausa(!pausa)} aria-label={pausa ? "Reanudar las animaciones" : "Pausar las animaciones"}>
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={pausa ? "M4.5 2.8v10.4L13 8z" : "M4 3h3v10H4zM9 3h3v10H9z"} />
            </svg>
            <span>{pausa ? "Reanudar" : "Pausar"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
