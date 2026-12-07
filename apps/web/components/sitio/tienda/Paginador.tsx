"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { APILADO, anclasDeTira, tarjetaEnTira } from "./guion";
import t from "./tienda.module.css";

export type Tarjeta = { nombre: string; color?: string };

type Props = {
  /** `id` de la tira que controla. */
  tira: string;
  /** Cómo se llama la tira para quien usa lector de pantalla. */
  nombre: string;
  /** Las tarjetas de la tira, en su orden. */
  tarjetas: Tarjeta[];
};

/** Marca en `<html>`: hay JavaScript y la tira lleva paginador (también la pone el script en línea, servicios.ts). */
const MARCA = "data-tira";
/** Marca en `<html>` de que la portada va con su escena 3D: la ponen y la quitan el script en línea y Lienzo.tsx. */
const TIENDA = "data-tienda";
/** Lo que el paginador le presta a la tira y a sus tarjetas mientras se deslizan de lado. */
const PRESTADOS = ["role", "aria-roledescription", "aria-label"];
const color = (c?: string) => (c ? ({ "--c": c } as CSSProperties) : undefined);

function Punta({ hacia }: { hacia: "izquierda" | "derecha" }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={hacia === "izquierda" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
    </svg>
  );
}

/**
 * Paginador de la tira de pasos, que solo se desliza de lado con la escena 3D en teléfono y en pantallas de pie
 * (`APILADO`): ahí cada tarjeta es un paso del recorrido. Sin escena no hay nada que recorrer y los servicios van en
 * lista, sin paginador. El servidor pinta las marcas de avance; con la tira deslizándose se suman «anterior» y
 * «siguiente» (no todos pueden o quieren deslizar, y con ratón la tira no tiene barra), un aviso para lectores de
 * pantalla y, con teclado, la tarjeta que recibe el foco pasa al frente.
 *
 * La tira manda. Los botones solo piden el movimiento; en qué tarjeta va, qué botón se apaga y qué se anuncia sale
 * de dónde quedó la tira, la haya movido un botón, un dedo, una liga de la primera tarjeta o el teclado. La
 * navegación tiene principio y fin: la posición de la tira es el recorrido de la escena, y darle la vuelta sería
 * rebobinarla.
 */
export default function Paginador({ tira, nombre, tarjetas }: Props) {
  const anterior = useRef<HTMLButtonElement>(null);
  const siguiente = useRef<HTMLButtonElement>(null);
  /** Lo arma el efecto que escucha a la tira: avanza o regresa tantas tarjetas. */
  const mover = useRef<(cuantas: number) => void>(() => {});
  const [viva, setViva] = useState(false);
  /** La tarjeta que está al frente, o a la que ya se pidió ir: mueve la marca en cuanto la persona decide. */
  const [aqui, setAqui] = useState(0);
  /** La tarjeta donde la tira se quedó quieta: de ella dependen los botones. */
  const [asentada, setAsentada] = useState(0);
  const [aviso, setAviso] = useState("");
  const nombres = tarjetas.map((tj) => tj.nombre).join("\n");

  // Antes de pintar: al llegar a la portada con el menú el script en línea no corre y la marca la pone el componente.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.setAttribute(MARCA, "viva");
    const pantalla = window.matchMedia(APILADO);
    const alCambiar = () => setViva(pantalla.matches && html.getAttribute(TIENDA) === "3d");
    alCambiar();
    pantalla.addEventListener("change", alCambiar);
    // La escena puede apagarse o volver con la página abierta (falló, o el teléfono se acostó y luego se enderezó).
    const vigia = new MutationObserver(alCambiar);
    vigia.observe(html, { attributes: true, attributeFilter: [TIENDA] });
    return () => {
      vigia.disconnect();
      pantalla.removeEventListener("change", alCambiar);
      html.removeAttribute(MARCA);
    };
  }, []);

  useEffect(() => {
    const pista = document.getElementById(tira);
    if (!viva || !pista) return;
    const pasos = Array.from(pista.children) as HTMLElement[];
    const n = pasos.length;
    const titulos = nombres.split("\n");
    const anclas = () => anclasDeTira(pasos.map((p) => p.offsetLeft), Math.max(0, pista.scrollWidth - pista.clientWidth));
    const cerca = () => Math.round(tarjetaEnTira(pista.scrollLeft, anclas()));
    /** La tarjeta a la que se pidió ir y todavía no llega; -1 si la tira va por su cuenta. */
    let pendiente = -1;
    /** Dónde estaba la tira cuando se pidió ese movimiento. */
    let origen = 0;
    let ultima = cerca();
    let cuadro = 0;
    let espera = 0;
    setAqui(ultima);
    setAsentada(ultima);

    // Mientras se desliza, la tira es un carrusel: cada tarjeta dice su lugar en vez de anunciarse como una región más.
    const rotulos = pasos.map((p) => p.getAttribute("aria-labelledby"));
    pista.setAttribute("role", "group");
    pista.setAttribute("aria-roledescription", "carrusel");
    pista.setAttribute("aria-label", nombre);
    pasos.forEach((p, i) => {
      p.removeAttribute("aria-labelledby");
      p.setAttribute("role", "group");
      p.setAttribute("aria-roledescription", "diapositiva");
      p.setAttribute("aria-label", `${i + 1} de ${n}`);
    });

    /** La tira se quedó quieta: de aquí salen el aviso y qué botón se apaga. */
    const asentar = () => {
      const i = cerca();
      if (pendiente >= 0) {
        // Es el final de un desplazamiento anterior: el que se pidió todavía no arranca.
        if (i !== pendiente && Math.abs(pista.scrollLeft - origen) < 1) return;
        pendiente = -1;
      }
      setAqui(i);
      if (i === ultima) return;
      ultima = i;
      setAviso(`${titulos[i] ?? ""}, ${i + 1} de ${n}`);
      // Un botón que se apaga con el foco puesto lo deja caer: se lo pasa al otro, ya encendido.
      const foco = document.activeElement;
      const relevo = i === 0 && foco === anterior.current ? siguiente : i === n - 1 && foco === siguiente.current ? anterior : null;
      if (!relevo) return setAsentada(i);
      flushSync(() => setAsentada(i));
      relevo.current?.focus();
    };

    const irA = (destino: number) => {
      const i = Math.min(n - 1, Math.max(0, destino));
      const izquierda = anclas()[i];
      if (Math.abs(izquierda - pista.scrollLeft) < 1) {
        // Ya está ahí: no habrá desplazamiento que avise.
        pendiente = -1;
        return asentar();
      }
      pendiente = i;
      origen = pista.scrollLeft;
      setAqui(i);
      // Si el movimiento es suave o de golpe lo decide la hoja de estilos (`scroll-behavior`, según «reducir movimiento»).
      pista.scrollTo({ left: izquierda });
    };
    // Dos toques seguidos cuentan desde la tarjeta que ya se pidió, no desde donde va la tira.
    mover.current = (cuantas) => irA((pendiente >= 0 ? pendiente : cerca()) + cuantas);

    const fin = new AbortController();
    const escucha = { signal: fin.signal, passive: true } as const;
    // La marca sigue a la tira una vez por cuadro; no mientras un botón la lleva (recalcular en cada cuadro de un
    // desplazamiento suave hace tartamudear a Safari).
    pista.addEventListener(
      "scroll",
      () => {
        if (pendiente >= 0 || cuadro) return;
        cuadro = requestAnimationFrame(() => {
          cuadro = 0;
          if (pendiente < 0) setAqui(cerca());
        });
      },
      escucha,
    );
    // Un solo aviso de llegada: «scrollend», o que la tira deje de moverse donde el navegador no lo conoce.
    if ("onscrollend" in window) pista.addEventListener("scrollend", asentar, escucha);
    else {
      pista.addEventListener(
        "scroll",
        () => {
          window.clearTimeout(espera);
          espera = window.setTimeout(asentar, 140);
        },
        escucha,
      );
    }
    // Quien toma la tira con el dedo o la rueda cancela lo que un botón había pedido.
    const soltar = () => {
      pendiente = -1;
    };
    pista.addEventListener("pointerdown", soltar, escucha);
    pista.addEventListener("wheel", soltar, escucha);
    // Con teclado el navegador no trae al frente la tarjeta de la liga enfocada (la tira vuelve a su punto de anclaje).
    pista.addEventListener(
      "focusin",
      (ev) => {
        const i = pasos.findIndex((p) => p.contains(ev.target as Node));
        if (i >= 0 && i !== (pendiente >= 0 ? pendiente : cerca())) irA(i);
      },
      escucha,
    );

    return () => {
      fin.abort();
      cancelAnimationFrame(cuadro);
      window.clearTimeout(espera);
      mover.current = () => {};
      for (const prestado of PRESTADOS) pista.removeAttribute(prestado);
      pasos.forEach((p, i) => {
        for (const prestado of PRESTADOS) p.removeAttribute(prestado);
        const rotulo = rotulos[i];
        if (rotulo) p.setAttribute("aria-labelledby", rotulo);
      });
    };
  }, [viva, tira, nombre, nombres]);

  return (
    // `data-cede-aviso`: el aviso de cookies cae en teléfono justo sobre estos botones, y se aparta mientras los taparía.
    <div className={t.paginador} data-tienda-paginador="" data-cede-aviso="">
      {viva ? (
        <button ref={anterior} type="button" className={t.pagina} aria-controls={tira} aria-label="Tarjeta anterior" disabled={asentada === 0} onClick={() => mover.current(-1)}>
          <Punta hacia="izquierda" />
        </button>
      ) : null}
      <div className={t.paginas} aria-hidden="true">
        {tarjetas.map((tj, i) => (
          <i key={tj.nombre} data-aqui={i === aqui ? "" : undefined} style={color(tj.color)} />
        ))}
      </div>
      {viva ? (
        <>
          <button
            ref={siguiente}
            type="button"
            className={t.pagina}
            aria-controls={tira}
            aria-label="Tarjeta siguiente"
            disabled={asentada === tarjetas.length - 1}
            onClick={() => mover.current(1)}
          >
            <Punta hacia="derecha" />
          </button>
          <p className={t.soloLector} role="status">
            {aviso}
          </p>
        </>
      ) : null}
    </div>
  );
}
