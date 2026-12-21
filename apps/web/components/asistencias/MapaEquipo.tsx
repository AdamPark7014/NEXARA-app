"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { CENTRO_PREDETERMINADO, ESTILO_MAPA_URL, cargarMapLibre, type MapLibreModule } from "@/lib/maplibre-cargar";
import { resolveAssetUrl } from "@/lib/evidence-display";
import type { PersonaEnMapa } from "@/lib/recorridos-equipo";
import { geojsonRecorrido, type PuntoMapa } from "./RecorridoMapa";
import s from "./mapa-equipo.module.css";

/**
 * Mapa del equipo dentro de la plataforma (Adam, 17-12-2026: «debe estar embebido»).
 *
 * Cada persona es su foto en un cuadro blanco con aro de color (verde en jornada, azul ya salió).
 * Al elegir a alguien se dibuja su recorrido del día —entrada, puntos y salida— y los demás se
 * atenúan. MapLibre + OpenFreeMap, como el resto de los mapas del panel: sin clave ni costo.
 */

const COLOR_RUTA = "#2563eb";
const COLOR_INICIO = "#16a34a";
const COLOR_FIN = "#1d4ed8";

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
}

function elementoMarcador(p: PersonaEnMapa, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = s.marcador!;
  b.dataset.estado = p.estado;
  b.setAttribute("aria-label", `Ver el recorrido de ${p.nombre}`);
  b.title = p.nombre;
  const marco = document.createElement("span");
  marco.className = s.marcoFoto!;
  const src = p.avatarUrl ? resolveAssetUrl(p.avatarUrl) : null;
  const ini = document.createElement("span");
  ini.className = s.iniciales!;
  ini.textContent = iniciales(p.nombre);
  marco.appendChild(ini);
  if (src) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = src;
    img.addEventListener("error", () => img.remove());
    marco.appendChild(img);
  }
  b.appendChild(marco);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export default function MapaEquipo({
  personas,
  elegido,
  onElegir,
  ruta,
  foco,
  altura = 440,
  avisoVacio = "Nadie de este día tiene ubicación para mostrar.",
}: {
  personas: PersonaEnMapa[];
  elegido: number | null;
  onElegir: (userId: number | null) => void;
  /** Recorrido de la persona elegida (entrada → puntos → salida). */
  ruta: PuntoMapa[] | null;
  /** Punto al que acercar el mapa (un renglón del recorrido). */
  foco: (PuntoMapa & { n: number }) | null;
  altura?: number;
  /** Lo que dice el mapa sin nadie con punto; null = nada (Inicio ya lo dice en su chip). */
  avisoVacio?: string | null;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<MapLibreModule | null>(null);
  const marcadoresRef = useRef<Map<number, Marker>>(new Map());
  const onElegirRef = useRef(onElegir);
  onElegirRef.current = onElegir;
  const [estado, setEstado] = useState<"cargando" | "listo" | "fallo">("cargando");

  const conPunto = useMemo(() => personas.filter((p) => p.lat != null && p.lng != null), [personas]);
  const datosRuta = useMemo(() => geojsonRecorrido(ruta ?? []), [ruta]);

  // El mapa se crea una vez.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelado = false;
    let falla: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      try {
        const lib = await cargarMapLibre();
        if (cancelado) return;
        libRef.current = lib;
        const map = new lib.Map({
          container: host,
          style: ESTILO_MAPA_URL,
          center: CENTRO_PREDETERMINADO,
          zoom: 11,
          attributionControl: { compact: true },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
        map.on("click", () => onElegirRef.current(null));
        map.on("load", () => {
          if (cancelado) return;
          if (falla) clearTimeout(falla);
          map.addSource("ruta", { type: "geojson", data: geojsonRecorrido([]).ruta });
          map.addSource("puntos", { type: "geojson", data: geojsonRecorrido([]).puntos });
          map.addLayer({
            id: "ruta-linea",
            type: "line",
            source: "ruta",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": COLOR_RUTA, "line-width": 4, "line-opacity": 0.85 },
          });
          map.addLayer({
            id: "ruta-puntos",
            type: "circle",
            source: "puntos",
            paint: {
              "circle-radius": ["match", ["get", "tipo"], "punto", 4.5, 7],
              "circle-color": ["match", ["get", "tipo"], "inicio", COLOR_INICIO, "fin", COLOR_FIN, COLOR_RUTA],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
            },
          });
          setEstado("listo");
        });
        falla = setTimeout(() => {
          if (!cancelado && !map.loaded()) setEstado("fallo");
        }, 12_000);
      } catch {
        if (!cancelado) setEstado("fallo");
      }
    })();
    const marcadores = marcadoresRef.current;
    return () => {
      cancelado = true;
      if (falla) clearTimeout(falla);
      for (const m of marcadores.values()) m.remove();
      marcadores.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Fotos del equipo: se rehacen cuando cambia la lista.
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!map || !lib || estado !== "listo") return;
    const marcadores = marcadoresRef.current;
    for (const m of marcadores.values()) m.remove();
    marcadores.clear();
    for (const p of conPunto) {
      const el = elementoMarcador(p, () => onElegirRef.current(p.userId));
      const m = new lib.Marker({ element: el, anchor: "bottom" }).setLngLat([p.lng!, p.lat!]).addTo(map);
      marcadores.set(p.userId, m);
    }
  }, [conPunto, estado]);

  // Quién está elegido: los demás se atenúan.
  useEffect(() => {
    for (const [id, m] of marcadoresRef.current) {
      const el = m.getElement();
      el.dataset.elegido = elegido === id ? "true" : "false";
      el.dataset.atenuado = elegido != null && elegido !== id ? "true" : "false";
      el.style.zIndex = elegido === id ? "3" : "1";
    }
  }, [elegido, conPunto, estado]);

  // La ruta de la persona elegida, y el encuadre: su ruta, o todo el equipo.
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!map || !lib || estado !== "listo") return;
    (map.getSource("ruta") as GeoJSONSource | undefined)?.setData(datosRuta.ruta);
    (map.getSource("puntos") as GeoJSONSource | undefined)?.setData(datosRuta.puntos);

    const persona = elegido != null ? conPunto.find((p) => p.userId === elegido) : undefined;
    const coords: [number, number][] =
      elegido != null
        ? [
            ...datosRuta.puntos.features.map((f) => f.geometry.coordinates as [number, number]),
            ...(persona ? [[persona.lng!, persona.lat!] as [number, number]] : []),
          ]
        : conPunto.map((p) => [p.lng!, p.lat!] as [number, number]);
    if (!coords.length) return;
    if (coords.length === 1) {
      map.easeTo({ center: coords[0]!, zoom: 15, duration: 500 });
      return;
    }
    const bounds = new lib.LngLatBounds(coords[0]!, coords[0]!);
    for (const c of coords) bounds.extend(c);
    map.fitBounds(bounds, { padding: 64, maxZoom: 16, duration: 500 });
  }, [datosRuta, elegido, conPunto, estado]);

  // Un renglón del recorrido acerca el mapa a ese punto.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !foco || estado !== "listo") return;
    map.easeTo({ center: [foco.lng, foco.lat], zoom: 17, duration: 600 });
  }, [foco, estado]);

  return (
    <div className={s.marco} style={{ height: altura }} data-estado={estado}>
      <div
        ref={hostRef}
        className={s.mapa}
        role="region"
        aria-label={`Mapa del equipo: ${conPunto.length} ${conPunto.length === 1 ? "persona" : "personas"} con ubicación`}
      />
      {estado === "cargando" ? <div className={s.aviso}>Cargando mapa…</div> : null}
      {estado === "fallo" ? <div className={s.aviso}>No se pudo dibujar el mapa. Revisa la conexión y vuelve a abrir la pestaña.</div> : null}
      {estado === "listo" && conPunto.length === 0 && avisoVacio ? <div className={s.aviso}>{avisoVacio}</div> : null}
    </div>
  );
}
