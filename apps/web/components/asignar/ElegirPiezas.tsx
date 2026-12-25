"use client";

/** Buscar en el almacén y agregar: lo usan herramienta y material, al pedir y al asignar. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import SearchIcon from "@mui/icons-material/Search";
import { FotoAlmacen } from "@/components/almacen/PiezasAlmacen";
import { Field, Input } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import s from "./ElegirPiezas.module.css";

export type Pieza = {
  id: number;
  nombre: string;
  detalle?: string | null;
  foto?: string | null;
  /** Por qué no se puede elegir. */
  bloqueo?: string | null;
};

export default function ElegirPiezas<T extends Pieza>({
  etiqueta,
  placeholder,
  tipo,
  elegidas,
  maximo,
  buscar,
  onCambio,
  extra,
  disabled,
  alAbrir = false,
}: {
  etiqueta: string;
  placeholder: string;
  tipo: "herramienta" | "producto";
  elegidas: T[];
  maximo: number;
  buscar: (q: string) => Promise<T[]>;
  onCambio: (piezas: T[]) => void;
  /** Lo que lleva cada elegida a la derecha, por ejemplo la cantidad. */
  extra?: (pieza: T) => ReactNode;
  disabled?: boolean;
  /** Enseña lo que hay antes de escribir. */
  alAbrir?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [hallados, setHallados] = useState<T[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const buscarRef = useRef(buscar);
  buscarRef.current = buscar;
  const lleno = elegidas.length >= maximo;
  const q = texto.trim();
  const busca = abierto && !lleno && (q.length >= 2 || (alAbrir && !q));

  useEffect(() => {
    if (!busca) {
      setHallados([]);
      setAviso(null);
      setCargando(false);
      return;
    }
    let vivo = true;
    setCargando(true);
    const espera = setTimeout(
      () => {
        buscarRef.current(q).then(
          (r) => {
            if (!vivo) return;
            setHallados(r);
            setAviso(r.length ? null : q ? `No hay nada disponible con «${q}».` : "El almacén aún no tiene existencias.");
            setCargando(false);
          },
          (e) => {
            if (!vivo) return;
            setHallados([]);
            setAviso(formatApiError(e, "No se pudo buscar. Inténtalo de nuevo."));
            setCargando(false);
          },
        );
      },
      q ? 280 : 0,
    );
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [busca, q]);

  const yaEsta = new Set(elegidas.map((p) => p.id));
  const opciones = hallados.filter((p) => !yaEsta.has(p.id));

  return (
    <div
      className={s.caja}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false);
      }}
    >
      {lleno ? null : (
        <Field label={etiqueta} required={elegidas.length === 0}>
          <Input
            type="search"
            autoComplete="off"
            iconStart={<SearchIcon fontSize="inherit" />}
            value={texto}
            placeholder={elegidas.length ? (tipo === "herramienta" ? "Agregar otra" : "Agregar otro") : placeholder}
            disabled={disabled}
            onClick={() => setAbierto(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setAbierto(true);
            }}
            onChange={(e) => {
              setTexto(e.target.value);
              setAbierto(true);
            }}
          />
        </Field>
      )}
      {busca && cargando && !opciones.length ? (
        <p className={s.aviso} role="status">
          Buscando…
        </p>
      ) : null}
      {busca && !cargando && aviso ? (
        <p className={s.aviso} role="status">
          {aviso}
        </p>
      ) : null}
      {busca && opciones.length ? (
        <ul className={s.opciones} aria-label="Encontrado en almacén">
          {opciones.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={s.fila}
                disabled={disabled || Boolean(p.bloqueo)}
                onClick={() => {
                  onCambio([...elegidas, p]);
                  setTexto("");
                  setAbierto(false);
                }}
              >
                <FotoAlmacen src={p.foto} tipo={tipo} size={36} />
                <span className={s.texto}>
                  <b>{p.nombre}</b>
                  {p.detalle ? <span>{p.detalle}</span> : null}
                </span>
                {p.bloqueo ? <span className={s.bloqueo}>{p.bloqueo}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {elegidas.length ? (
        <ul className={s.elegidas} aria-label="Elegido">
          {elegidas.map((p) => (
            <li key={p.id} className={s.fila}>
              <FotoAlmacen src={p.foto} tipo={tipo} size={36} />
              <span className={s.texto}>
                <b>{p.nombre}</b>
                {p.detalle ? <span>{p.detalle}</span> : null}
              </span>
              {extra?.(p)}
              <button type="button" className={s.quitar} aria-label={`Quitar ${p.nombre}`} disabled={disabled} onClick={() => onCambio(elegidas.filter((x) => x.id !== p.id))}>
                <CloseRoundedIcon fontSize="small" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
