"use client";

import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import MoreHorizRoundedIcon from "@mui/icons-material/MoreHorizRounded";
import KeyboardReturnRoundedIcon from "@mui/icons-material/KeyboardReturnRounded";
import { Button } from "@/components/base";
import { smartQuoteSearch, type SmartOffer } from "@/lib/smart-quote-api";
import { suggestApiWarehouseFromRows } from "@/lib/ct-warehouse-labels";
import {
  GRUPOS_PARTIDA,
  GRUPO_LABEL,
  buscarPartidasFrecuentes,
  formatoMoneda,
  type GrupoPartida,
  type PartidaFrecuente,
} from "@/lib/cotizaciones-api";
import {
  UNIDADES,
  importeDeLinea,
  mover,
  partidaNueva,
  precioConMargen,
  type PartidaEditor,
  type Totales,
} from "@/lib/cotizacion-documento";
import { valoresVigentes } from "@/lib/cotizacion-valores";
import { avisoDeSugerencia, crearAviso, leerAviso } from "@/lib/aviso-costo-ct";
import { columnasDeTabla, type ColumnasOpcionales } from "@/lib/cotizacion-personalizacion";
import { normalizarLista, traeVineta } from "@/lib/vinetas-texto";
import AvisoCosto from "./AvisoCosto";
import { TextoAuto } from "./campos";

/** Al pegar una ficha con viñetas en la misma línea, cada una baja a su renglón. */
function pegarLista(actual: string, e: ClipboardEvent<HTMLTextAreaElement>, aplicar: (valor: string) => void) {
  const pegado = e.clipboardData.getData("text/plain");
  if (!traeVineta(pegado)) return;
  e.preventDefault();
  const el = e.currentTarget;
  const ini = el.selectionStart ?? actual.length;
  const fin = el.selectionEnd ?? ini;
  const formateado = normalizarLista(pegado);
  const antes = actual.slice(0, ini);
  const despues = actual.slice(fin);
  const saltoAntes = antes.length > 0 && !antes.endsWith("\n") ? "\n" : "";
  const saltoDespues = despues.length > 0 && !despues.startsWith("\n") ? "\n" : "";
  aplicar(`${antes}${saltoAntes}${formateado}${saltoDespues}${despues}`);
}
import styles from "./editor.module.css";

const SIN_EXTRAS: ColumnasOpcionales = { marcaModelo: false, imagen: false, descuento: false, precioUnitario: true };
const hayExtras = (c: ColumnasOpcionales) => c.marcaModelo || c.descuento || c.imagen;

/** Miniatura de la imagen del producto; clic para pegar o cambiar la URL. */
function CeldaImagen({
  url,
  editable,
  etiqueta,
  onUrl,
}: {
  url?: string | null;
  editable: boolean;
  etiqueta: string;
  onUrl: (u: string | null) => void;
}) {
  const [pidiendo, setPidiendo] = useState<PedirTextoEstado | null>(null);
  const pedir = () =>
    setPidiendo({
      titulo: "Imagen del producto",
      etiqueta: "URL de la imagen",
      descripcion: "Déjala vacía para quitarla.",
      confirmar: "Guardar",
      inicial: url ?? "",
      fn: (nueva) => onUrl(nueva || null),
    });
  return (
    <>
    <PedirTexto estado={pidiendo} onCerrar={() => setPidiendo(null)} />
    <button
      type="button"
      className={styles.celdaImagen}
      onClick={editable ? pedir : undefined}
      disabled={!editable && !url}
      aria-label={etiqueta}
      title={url ?? "Agregar imagen"}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" />
      ) : (
        <span aria-hidden>+</span>
      )}
    </button>
    </>
  );
}

type Columna = "desc" | "unidad" | "cant" | "precio";
const NUEVA = "nueva";

/** Unidades del catálogo más la que ya traiga la partida (para no perder una unidad rara). */
function opcionesUnidad(actual?: string | null) {
  const lista: string[] = [...UNIDADES];
  if (actual && !lista.some((u) => u.toLowerCase() === actual.toLowerCase())) lista.push(actual);
  return lista;
}

const aTexto = (n: number) => (Number.isFinite(n) ? String(n) : "");
const formatoCelda = (n: number, decimales: number) =>
  n.toLocaleString("es-MX", { minimumFractionDigits: decimales, maximumFractionDigits: Math.max(decimales, 2) });
const aNumero = (texto: string) => {
  const limpio = texto.replace(/[$,\s]/g, "");
  return limpio === "" ? Number.NaN : Number(limpio);
};

/**
 * Celda numérica de hoja de cálculo: texto a la derecha (sin flechitas de `type=number`), acepta
 * «1,250.50» y no pierde el punto mientras se escribe «12.».
 */
function CeldaNumero({
  valor,
  onValor,
  etiqueta,
  editable,
  refCelda,
  onKeyDown,
  placeholder,
  decimales = 0,
  tabIndex,
  movida = false,
}: {
  /** Decimales fijos al mostrarla fuera de foco (precio: 2; cantidad: 0). */
  decimales?: number;
  valor: number;
  onValor: (n: number) => void;
  etiqueta: string;
  editable: boolean;
  refCelda?: (el: HTMLInputElement | null) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  /** -1 para sacarla del recorrido de Tab (detalle: costo/margen) sin dejar de ser clicleable. */
  tabIndex?: number;
  /** La movió un botón del aviso de CT: se marca para que se vea. */
  movida?: boolean;
}) {
  const [texto, setTexto] = useState(aTexto(valor));
  const [enfocada, setEnfocada] = useState(false);
  useEffect(() => {
    // Cambió desde fuera (paquete, deshacer): se muestra; mientras se escribe, se respeta el texto.
    const actual = aNumero(texto);
    if (!(Number.isNaN(actual) && Number.isNaN(valor)) && actual !== valor) setTexto(aTexto(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  // Fuera de foco se lee como hoja de cálculo («10,594.51»); al entrar, el número tal cual.
  const visible = enfocada || !Number.isFinite(valor) ? texto : formatoCelda(valor, decimales);
  return (
    <input
      ref={refCelda}
      className={`${styles.celda} ${styles.celdaNum} ${movida ? styles.celdaMovida : ""}`}
      inputMode="decimal"
      value={visible}
      placeholder={placeholder}
      disabled={!editable}
      aria-label={etiqueta}
      tabIndex={tabIndex}
      onFocus={() => setEnfocada(true)}
      onBlur={() => setEnfocada(false)}
      onChange={(e) => {
        const limpio = e.target.value.replace(/[^\d.,$\s-]/g, "");
        setTexto(limpio);
        onValor(aNumero(limpio));
      }}
      onKeyDown={onKeyDown}
    />
  );
}

/** Menú de la fila: grupo (decide los términos) y mover/quitar. */
function MenuFila({
  partida,
  indice,
  total,
  onGrupo,
  onMover,
  onQuitar,
}: {
  partida: PartidaEditor;
  indice: number;
  total: number;
  onGrupo: (g: GrupoPartida | null) => void;
  onMover: (delta: number) => void;
  onQuitar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);
  const n = indice + 1;
  const elegir = (accion: () => void) => {
    accion();
    setAbierto(false);
  };
  return (
    <div
      className={styles.menuFila}
      ref={caja}
      onKeyDown={(e) => {
        if (e.key === "Escape") setAbierto(false);
      }}
    >
      <Button
        variant="ghost"
        size="sm"
        icon
        className={styles.menuFilaBtn}
        title={`Grupo: ${partida.grupo ? GRUPO_LABEL[partida.grupo as GrupoPartida] ?? partida.grupo : "automático"} · subir, bajar, quitar`}
        aria-label={`Opciones de la partida ${n}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <MoreHorizRoundedIcon aria-hidden="true" />
      </Button>
      {abierto ? (
        <div className={styles.menuFilaLista} role="menu" aria-label={`Partida ${n}`}>
          <p className={styles.menuFilaTitulo}>Grupo</p>
          {[null, ...GRUPOS_PARTIDA].map((g) => (
            <button
              key={g ?? "auto"}
              type="button"
              role="menuitemradio"
              aria-checked={(partida.grupo ?? null) === g}
              className={styles.menuFilaOpcion}
              onClick={() => elegir(() => onGrupo(g))}
            >
              {g ? GRUPO_LABEL[g] : "Automático"}
            </button>
          ))}
          <hr className={styles.menuFilaLinea} />
          <button type="button" role="menuitem" className={styles.menuFilaOpcion} disabled={indice === 0} onClick={() => elegir(() => onMover(-1))}>
            Subir
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuFilaOpcion}
            disabled={indice === total - 1}
            onClick={() => elegir(() => onMover(1))}
          >
            Bajar
          </button>
          <button type="button" role="menuitem" className={`${styles.menuFilaOpcion} ${styles.menuFilaPeligro}`} onClick={() => elegir(onQuitar)}>
            Quitar partida
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 04 · Partidas como hoja de cálculo: una fila por partida (descripción, unidad, cantidad, precio,
 * total), edición en la celda y teclado de hoja de cálculo.
 *
 * Teclado: Enter agrega una fila debajo · Tab/Mayús+Tab recorren las celdas · ↑/↓ cambian de fila
 * en la misma columna · Retroceso en una descripción vacía quita la fila. La última fila busca en
 * el catálogo mientras se escribe.
 */
export default function TablaPartidas({
  partidas,
  setPartidas,
  editable,
  moneda,
  token,
  totales,
  columnas = SIN_EXTRAS,
  margenPorcentaje = null,
  margenMonto = 0,
  cotizacionId = null,
}: {
  partidas: PartidaEditor[];
  setPartidas: (f: (p: PartidaEditor[]) => PartidaEditor[]) => void;
  editable: boolean;
  moneda: string;
  token: string | null;
  totales: Totales;
  /** La cotización en edición: sus propias partidas no cuentan como «usadas antes». */
  cotizacionId?: number | null;
  /**
   * Porcentaje ya aplicado al total. Null o 0: el total es subtotal + IVA. Con el margen antes del IVA
   * (`totales.margenModo`) el margen va dentro del subtotal y no tiene renglón propio.
   */
  margenPorcentaje?: number | null;
  /** Lo que el margen suma al total; solo se enseña con el margen después del IVA. */
  margenMonto?: number;
  /** Columnas opcionales de «Personalizar» (marca/modelo, descuento, imagen). */
  columnas?: ColumnasOpcionales;
}) {
  const celdas = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>());
  const enfocar = useRef<{ key: string; col: Columna } | null>(null);

  useEffect(() => {
    if (!enfocar.current) return;
    const { key, col } = enfocar.current;
    enfocar.current = null;
    const el = celdas.current.get(`${key}:${col}`);
    el?.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  });

  const refDe = (key: string, col: Columna) => (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null) => {
    if (el) celdas.current.set(`${key}:${col}`, el);
    else celdas.current.delete(`${key}:${col}`);
  };

  const claves = [...partidas.map((p) => p.key), ...(editable ? [NUEVA] : [])];
  const enfocarCelda = (key: string, col: Columna) => {
    const el = celdas.current.get(`${key}:${col}`) ?? celdas.current.get(`${key}:desc`);
    el?.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  };

  const cambiar = (key: string, cambio: Partial<PartidaEditor>) =>
    setPartidas((lista) => lista.map((p) => (p.key === key ? { ...p, ...cambio } : p)));

  /** Costo interno. Con margen % ya puesto, el precio al cliente se recalcula de inmediato. */
  const ponerCosto = (p: PartidaEditor, costo: number) => {
    const unitCost = Number.isFinite(costo) && costo > 0 ? costo : null;
    const precio = precioConMargen(unitCost, p.marginPercent);
    cambiar(p.key, precio == null ? { unitCost } : { unitCost, unitPrice: precio });
  };

  /** Margen % de la partida. Con costo interno, recalcula el precio al cliente; sin costo, solo se guarda. */
  const ponerMargenPartida = (p: PartidaEditor, margen: number) => {
    const marginPercent = Number.isFinite(margen) ? margen : null;
    const precio = precioConMargen(p.unitCost, marginPercent);
    cambiar(p.key, precio == null ? { marginPercent } : { marginPercent, unitPrice: precio });
  };

  const ponerPrecio = (p: PartidaEditor, precio: number) => {
    const unitPrice = Number.isFinite(precio) ? Math.max(0, precio) : 0;
    cambiar(p.key, { unitPrice });
  };

  const insertarDespues = (key: string) => {
    const nueva = partidaNueva();
    enfocar.current = { key: nueva.key, col: "desc" };
    setPartidas((lista) => {
      const i = lista.findIndex((p) => p.key === key);
      return [...lista.slice(0, i + 1), nueva, ...lista.slice(i + 1)];
    });
  };

  /** Teclado común a todas las celdas de una fila existente. */
  const teclado = (key: string, col: Columna) => (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && e.shiftKey) return;
    const fila = claves.indexOf(key);
    if (e.key === "Enter" && !e.altKey) {
      e.preventDefault();
      insertarDespues(key);
      return;
    }
    if (e.currentTarget instanceof HTMLTextAreaElement) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !(e.currentTarget instanceof HTMLSelectElement) && !e.altKey) {
      const destino = claves[fila + (e.key === "ArrowDown" ? 1 : -1)];
      if (destino) {
        e.preventDefault();
        enfocarCelda(destino, col);
      }
      return;
    }
    if (e.key === "Backspace" && col === "desc" && e.currentTarget.value === "") {
      const partida = partidas.find((p) => p.key === key);
      if (partida && !partida.name && !partida.unitPrice) {
        e.preventDefault();
        const anterior = claves[fila - 1];
        if (anterior) enfocar.current = { key: anterior, col: "desc" };
        setPartidas((lista) => lista.filter((p) => p.key !== key));
      }
    }
  };

  /** El aviso de CT según las cifras de la fila en este momento. */
  const lecturaDeCt = (p: PartidaEditor) =>
    editable && p.avisoCt
      ? leerAviso({
          aviso: p.avisoCt,
          unitCost: p.unitCost,
          unitPrice: p.unitPrice,
          moneda,
          margenBase: valoresVigentes().marginPercent,
          rotuloBase: ", el de siempre",
          descuento: p.discount,
          margenGeneral: margenPorcentaje,
        })
      : null;

  const avisoDeCt = (p: PartidaEditor) => {
    const lectura = lecturaDeCt(p);
    const { avisoCt } = p;
    if (!lectura || !avisoCt) return null;
    return (
      <div role="cell" className={styles.celdaAviso} data-area="aviso">
        <AvisoCosto
          lectura={lectura}
          // El margen de la celda se quita: con él, el precio se movería solo. Lo copiado suele traerlo.
          onUsar={() => cambiar(p.key, { unitCost: avisoCt.hoy.costo, marginPercent: null })}
          onSubir={() => lectura.subir && cambiar(p.key, { unitPrice: lectura.subir.precio, marginPercent: lectura.subir.margen })}
          onDeshacer={() => cambiar(p.key, { unitCost: avisoCt.costoGuardado, unitPrice: avisoCt.precioGuardado, marginPercent: avisoCt.margenFila })}
        />
      </div>
    );
  };

  const gruposConImporte = GRUPOS_PARTIDA.filter((g) => totales.porGrupo[g] > 0);

  const extras = hayExtras(columnas);

  return (
    <div
      className={`${styles.tabla} ${extras ? styles.tablaExtras : ""}`}
      role="table"
      aria-label="Partidas"
      style={{ ["--cols" as string]: columnasDeTabla(columnas) }}
    >
      <div className={styles.filaCabeza} role="row">
        <span role="columnheader" className={styles.celdaIndice}>
          #
        </span>
        <span role="columnheader">Descripción</span>
        <span role="columnheader">Unidad</span>
        <span role="columnheader" className={styles.derecha}>
          Cant.
        </span>
        <span role="columnheader" className={styles.derecha} title="Costo interno de la partida. No se imprime en el PDF final.">
          Costo
        </span>
        <span
          role="columnheader"
          className={styles.derecha}
          title="Margen % de esta partida. Con costo, el precio sale de ahí (costo × margen). No se imprime en el PDF final."
        >
          Margen %
        </span>
        <span
          role="columnheader"
          className={`${styles.derecha} ${columnas.precioUnitario ? "" : styles.cabeceraApagada}`}
          title={columnas.precioUnitario ? undefined : "A precio alzado: el PDF solo imprime el total del renglón"}
        >
          Precio
        </span>
        {extras ? (
          <span className={styles.celdaExtras} role="presentation">
            {columnas.marcaModelo ? (
              <>
                <span role="columnheader">Marca</span>
                <span role="columnheader">Modelo</span>
              </>
            ) : null}
            {columnas.descuento ? (
              <span role="columnheader" className={styles.derecha}>
                Desc. %
              </span>
            ) : null}
            {columnas.imagen ? <span role="columnheader">Img.</span> : null}
          </span>
        ) : null}
        <span role="columnheader" className={styles.derecha}>
          Total
        </span>
        <span role="columnheader" aria-label="Opciones" />
      </div>

      {partidas.map((p, i) => (
        <div className={styles.fila} role="row" key={p.key}>
          <span role="cell" className={styles.celdaIndice} data-area="idx">
            <input
              className={`${styles.celda} ${styles.celdaPartida}`}
              value={p.partida ?? ""}
              placeholder={String(i + 1)}
              disabled={!editable}
              aria-label={`Partida ${i + 1}`}
              title="Número de partida (1, 1.1…)"
              onChange={(e) => cambiar(p.key, { partida: e.target.value.slice(0, 16) })}
            />
          </span>
          <span role="cell" className={styles.celdaDesc} data-area="desc">
            <span className={styles.celdaDescCabeza}>
              <TextoAuto
                ref={refDe(p.key, "desc")}
                variante="celda"
                value={p.name}
                title={p.name}
                placeholder="Título de la partida"
                disabled={!editable}
                aria-label={`Descripción de la partida ${i + 1}`}
                onValor={(v) => cambiar(p.key, { name: v })}
                onPaste={(e) => pegarLista(p.name, e, (v) => cambiar(p.key, { name: v }))}
                onKeyDown={teclado(p.key, "desc")}
              />
              {p.paqueteClave ? (
                <span className={styles.pastilla} title="Viene de un paquete: se reescribe si vuelves a aplicarlo">
                  ×{p.paqueteCantidad ?? "?"}
                </span>
              ) : null}
            </span>
            {/* Detalle (marca, modelo, descripción del PDF): no interrumpe el Tab de la hoja de cálculo
                (descripción → unidad → cantidad → costo → margen → precio). */}
            <span className={styles.detallePartida}>
              <input
                className={styles.celda}
                value={p.brand ?? ""}
                placeholder="Marca"
                disabled={!editable}
                aria-label={`Marca de la partida ${i + 1}`}
                tabIndex={-1}
                onChange={(e) => cambiar(p.key, { brand: e.target.value || null })}
              />
              <input
                className={styles.celda}
                value={p.model ?? ""}
                placeholder="Modelo"
                disabled={!editable}
                aria-label={`Modelo de la partida ${i + 1}`}
                tabIndex={-1}
                onChange={(e) => cambiar(p.key, { model: e.target.value || null })}
              />
              <TextoAuto
                variante="celda"
                className={styles.detalleAmplio}
                value={p.description ?? ""}
                placeholder="Descripción para el PDF. El costo y el margen no se imprimen. Los saltos de línea y las viñetas se imprimen."
                disabled={!editable}
                aria-label={`Detalle de la partida ${i + 1}`}
                tabIndex={-1}
                onValor={(v) => cambiar(p.key, { description: v || null })}
                onPaste={(e) => pegarLista(p.description ?? "", e, (v) => cambiar(p.key, { description: v || null }))}
              />
            </span>
          </span>
          <span role="cell" data-area="unidad">
            <select
              ref={refDe(p.key, "unidad")}
              className={styles.celda}
              value={p.unit ?? "Pieza"}
              disabled={!editable}
              aria-label={`Unidad de la partida ${i + 1}`}
              onChange={(e) => cambiar(p.key, { unit: e.target.value })}
              onKeyDown={teclado(p.key, "unidad")}
            >
              {opcionesUnidad(p.unit).map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </span>
          <span role="cell" data-area="cant">
            <CeldaNumero
              refCelda={refDe(p.key, "cant")}
              valor={p.qty}
              editable={editable}
              etiqueta={`Cantidad de la partida ${i + 1}`}
              onValor={(n) => cambiar(p.key, { qty: n })}
              onKeyDown={teclado(p.key, "cant")}
            />
          </span>
          <span role="cell" data-area="costo">
            <CeldaNumero
              valor={p.unitCost == null ? Number.NaN : Number(p.unitCost)}
              editable={editable}
              etiqueta={`Costo interno de la partida ${i + 1}`}
              placeholder="Costo"
              decimales={2}
              movida={lecturaDeCt(p)?.deshacer}
              onValor={(n) => ponerCosto(p, n)}
            />
          </span>
          <span role="cell" data-area="margen">
            <CeldaNumero
              valor={p.marginPercent == null ? Number.NaN : Number(p.marginPercent)}
              editable={editable}
              etiqueta={`Margen % de la partida ${i + 1}`}
              placeholder="Margen %"
              decimales={2}
              movida={lecturaDeCt(p)?.tono === "verde" && p.marginPercent != null}
              onValor={(n) => ponerMargenPartida(p, n)}
            />
          </span>
          <span role="cell" data-area="precio">
            <CeldaNumero
              refCelda={refDe(p.key, "precio")}
              valor={p.unitPrice}
              editable={editable}
              etiqueta={`Precio unitario de la partida ${i + 1}`}
              placeholder="0.00"
              decimales={2}
              movida={lecturaDeCt(p)?.tono === "verde"}
              onValor={(n) => ponerPrecio(p, n)}
              onKeyDown={teclado(p.key, "precio")}
            />
          </span>
          {extras ? (
            <span className={styles.celdaExtras} data-area="extras" role="presentation">
              {columnas.marcaModelo ? (
                <>
                  <span role="cell">
                    <input
                      className={styles.celda}
                      value={p.brand ?? ""}
                      placeholder="Marca"
                      disabled={!editable}
                      aria-label={`Marca de la partida ${i + 1}`}
                      onChange={(e) => cambiar(p.key, { brand: e.target.value || null })}
                    />
                  </span>
                  <span role="cell">
                    <input
                      className={styles.celda}
                      value={p.model ?? ""}
                      placeholder="Modelo"
                      disabled={!editable}
                      aria-label={`Modelo de la partida ${i + 1}`}
                      onChange={(e) => cambiar(p.key, { model: e.target.value || null })}
                    />
                  </span>
                </>
              ) : null}
              {columnas.descuento ? (
                <span role="cell">
                  <CeldaNumero
                    valor={Number(p.discount ?? 0)}
                    editable={editable}
                    etiqueta={`Descuento de la partida ${i + 1} (%)`}
                    placeholder="0"
                    onValor={(n) => cambiar(p.key, { discount: Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0 })}
                  />
                </span>
              ) : null}
              {columnas.imagen ? (
                <span role="cell">
                  <CeldaImagen
                    url={p.imagenUrl}
                    editable={editable}
                    etiqueta={`Imagen de la partida ${i + 1}`}
                    onUrl={(u) => cambiar(p.key, { imagenUrl: u })}
                  />
                </span>
              ) : null}
            </span>
          ) : null}
          <span role="cell" className={styles.celdaTotal} data-area="total">
            {p.name.trim() ? formatoMoneda(importeDeLinea(p), moneda) : ""}
          </span>
          <span role="cell" className={styles.celdaMenu} data-area="menu">
            {editable ? (
              <MenuFila
                partida={p}
                indice={i}
                total={partidas.length}
                onGrupo={(g) => cambiar(p.key, { grupo: g })}
                onMover={(delta) => setPartidas((l) => mover(l, i, i + delta))}
                onQuitar={() => setPartidas((l) => l.filter((x) => x.key !== p.key))}
              />
            ) : null}
          </span>
          {avisoDeCt(p)}
        </div>
      ))}

      {editable ? (
        <FilaNueva
          numero={partidas.length + 1}
          columnas={columnas}
          token={token}
          moneda={moneda}
          cotizacionId={cotizacionId}
          refDe={refDe}
          alSubir={() => {
            const ultima = partidas[partidas.length - 1];
            if (ultima) enfocarCelda(ultima.key, "desc");
          }}
          alAgregar={(p, opciones) => {
            // Con Enter se sigue capturando en la fila nueva; si se agrega sola (porque se salió de
            // la fila) el foco ya está donde la persona lo puso: no se le quita.
            if (opciones?.conFoco !== false) enfocar.current = { key: NUEVA, col: "desc" };
            setPartidas((l) => [...l, p]);
          }}
        />
      ) : null}

      <div className={styles.tablaTotales} aria-label="Totales">
        {gruposConImporte.length > 1
          ? gruposConImporte.map((g) => (
              <div className={`${styles.filaTotal} ${styles.filaTotalGrupo}`} key={g}>
                <span>{GRUPO_LABEL[g]}</span>
                <span>{formatoMoneda(totales.porGrupo[g], moneda)}</span>
              </div>
            ))
          : null}
        <div className={styles.filaTotal}>
          <span>Subtotal</span>
          <span>{formatoMoneda(totales.subtotal, moneda)}</span>
        </div>
        {/* Con el margen antes del IVA ya va dentro del subtotal y del IVA: no se suma otra vez, solo se dice cuánto es. */}
        {margenPorcentaje != null && margenPorcentaje !== 0 && totales.margenModo === "ANTES_IVA" ? (
          <div className={`${styles.filaTotal} ${styles.filaTotalNota}`} data-testid="margen-incluido">
            <span>Incluye margen {margenPorcentaje} %</span>
            <span>{formatoMoneda(totales.margenSubtotal, moneda)}</span>
          </div>
        ) : null}
        <div className={styles.filaTotal}>
          <span>IVA</span>
          <span>{totales.conIva === false ? "Sin IVA (sin factura)" : formatoMoneda(totales.iva, moneda)}</span>
        </div>
        {margenPorcentaje != null && margenPorcentaje !== 0 && totales.margenModo !== "ANTES_IVA" ? (
          <div className={styles.filaTotal}>
            <span>Margen {margenPorcentaje}%</span>
            <span>{formatoMoneda(margenMonto, moneda)}</span>
          </div>
        ) : null}
        <div className={`${styles.filaTotal} ${styles.filaTotalFinal}`}>
          <span>
            Total <small className={styles.totalMoneda}>{moneda}</small>
          </span>
          <span data-testid="total-cotizacion">{formatoMoneda(totales.total, moneda)}</span>
        </div>
      </div>
    </div>
  );
}

/** «Cámara  IP» y «camara ip» son la misma partida: sin acentos, sin mayúsculas, espacios simples. */
const sinAdornos = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Primer renglón del título (los hay con viñetas y varios párrafos), para la lista de sugerencias. */
const tituloCorto = (texto: string) => {
  const linea = texto.split("\n")[0]?.trim() ?? "";
  return linea.length > 110 ? `${linea.slice(0, 110)}…` : linea;
};

/**
 * A 390 px, marca, modelo, veces y precio de cada sugerencia van en su renglón.
 * En escritorio siguen en una sola línea, separados con « · ».
 */
const ESTILO_DETALLE_SUGERENCIA = `
@media (max-width: 390px) {
  .nx-cot-sugerencia-detalle {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .nx-cot-sugerencia-sep {
    display: none;
  }
}
`;

type Sugerencia =
  | { clave: string; tipo: "usada"; usada: PartidaFrecuente }
  | { clave: string; tipo: "catalogo"; oferta: SmartOffer };

/**
 * Última fila: se escribe y Enter la agrega. Mientras se escribe ofrece primero las partidas que la
 * empresa ya cotizó («Usadas antes», con lo de su última vez) y después el catálogo del mayorista.
 */
function FilaNueva({
  numero,
  columnas,
  token,
  moneda,
  cotizacionId,
  refDe,
  alAgregar,
  alSubir,
}: {
  numero: number;
  columnas: ColumnasOpcionales;
  token: string | null;
  moneda: string;
  cotizacionId: number | null;
  refDe: (key: string, col: Columna) => (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null) => void;
  alAgregar: (p: PartidaEditor, opciones?: { conFoco?: boolean }) => void;
  alSubir: () => void;
}) {
  const fila = useRef<HTMLDivElement>(null);
  const [nombre, setNombre] = useState("");
  const [unidad, setUnidad] = useState("Pieza");
  const [cantidad, setCantidad] = useState(1);
  const [precio, setPrecio] = useState(Number.NaN);
  const [usadas, setUsadas] = useState<PartidaFrecuente[]>([]);
  const [ofertas, setOfertas] = useState<SmartOffer[]>([]);
  /** Sugerencia marcada con las flechas, por su clave: las dos listas llegan a destiempo. */
  const [activa, setActiva] = useState<string | null>(null);
  const [sinCatalogo, setSinCatalogo] = useState(false);
  const [sinUsadas, setSinUsadas] = useState(false);
  /** Lo último que devolvió la búsqueda: la lista se cierra al salir de la celda, esto no. */
  const conocidas = useRef<PartidaFrecuente[]>([]);

  // Lo ya cotizado se busca desde la segunda letra y antes que el catálogo: es lo que más se repite.
  useEffect(() => {
    const q = nombre.trim();
    if (!token || q.length < 2 || sinUsadas) {
      setUsadas([]);
      return;
    }
    const control = new AbortController();
    const t = setTimeout(() => {
      buscarPartidasFrecuentes(token, q, { moneda, excluir: cotizacionId, signal: control.signal })
        .then((r) => {
          const lista = Array.isArray(r) ? r : [];
          conocidas.current = lista;
          setUsadas(lista);
        })
        .catch((e) => {
          if ((e as Error)?.name === "AbortError") return;
          // Sin permiso o sin servicio: se sigue capturando a mano, sin insistir en cada tecla.
          setSinUsadas(true);
          setUsadas([]);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      control.abort();
    };
  }, [nombre, token, moneda, cotizacionId, sinUsadas]);

  useEffect(() => {
    const q = nombre.trim();
    if (!token || q.length < 3 || sinCatalogo) {
      setOfertas([]);
      return;
    }
    const control = new AbortController();
    const t = setTimeout(() => {
      smartQuoteSearch(token, { q, take: 6, inStockOnly: false }, { signal: control.signal })
        .then((r) => {
          setOfertas(r.data ?? []);
        })
        .catch((e) => {
          if ((e as Error)?.name === "AbortError") return;
          // Sin catálogo conectado se captura como línea libre.
          setSinCatalogo(true);
          setOfertas([]);
        });
    }, 350);
    return () => {
      clearTimeout(t);
      control.abort();
    };
  }, [nombre, token, sinCatalogo]);

  const limpiar = () => {
    setNombre("");
    setCantidad(1);
    setPrecio(Number.NaN);
    setUnidad("Pieza");
    setUsadas([]);
    setOfertas([]);
    setActiva(null);
    conocidas.current = [];
  };

  const cantidadSana = Math.max(1, Math.round(Number.isFinite(cantidad) ? cantidad : 1));

  const sugerencias: Sugerencia[] = [
    ...usadas.map((usada): Sugerencia => ({ clave: `u:${sinAdornos(usada.name)}|${sinAdornos(usada.model ?? "")}`, tipo: "usada", usada })),
    ...ofertas.map((oferta): Sugerencia => ({ clave: `c:${oferta.id}`, tipo: "catalogo", oferta })),
  ];
  const indiceActiva = sugerencias.findIndex((s) => s.clave === activa);

  /**
   * Una partida ya cotizada entra con lo de su última vez (descripción, marca, modelo, unidad, costo
   * y precio) y **sin margen**: en esta cotización puede ser otro. Sin margen el precio queda tal
   * cual, editable a mano; en cuanto se escribe un margen, sale de costo × (1 + margen/100), igual
   * que en cualquier otra partida. Lo que la persona ya tecleó en la fila (precio, unidad) manda.
   */
  const agregarUsada = (u: PartidaFrecuente, opciones?: { conFoco?: boolean; nombre?: string }) => {
    const costo = Number(u.unitCost);
    const unitCost = Number.isFinite(costo) && costo > 0 ? costo : null;
    const unitPrice = Math.max(0, Number.isFinite(precio) ? precio : Number(u.unitPrice) || 0);
    alAgregar(
      partidaNueva({
        name: opciones?.nombre ?? u.name,
        description: u.description ?? null,
        brand: u.brand ?? null,
        model: u.model ?? null,
        unit: unidad !== "Pieza" ? unidad : u.unit || unidad,
        qty: cantidadSana,
        unitCost,
        unitPrice,
        marginPercent: null,
        grupo: u.grupo ?? null,
        imagenUrl: u.imagenUrl ?? null,
        // Quien escribe el nombre completo no ve la lista: el aviso se queda en la fila.
        avisoCt: crearAviso(u.costoDeHoy, unitCost, unitPrice, u.unitPrice),
      }),
      opciones,
    );
    limpiar();
  };

  const agregarLibre = (opciones?: { conFoco?: boolean }) => {
    if (!nombre.trim()) return;
    // Se escribió completa una partida ya cotizada: se reconoce y entra con sus datos de siempre,
    // aunque no se haya elegido de la lista (o ya se haya pasado a la cantidad o al precio).
    const reconocida = conocidas.current.find((u) => sinAdornos(u.name) === sinAdornos(nombre));
    if (reconocida) {
      agregarUsada(reconocida, { ...opciones, nombre: nombre.trim() });
      return;
    }
    alAgregar(
      partidaNueva({
        name: nombre.trim(),
        unit: unidad,
        qty: cantidadSana,
        unitPrice: Math.max(0, Number.isFinite(precio) ? precio : 0),
      }),
      opciones,
    );
    limpiar();
  };

  /**
   * Lo escrito aquí se ve como una partida más (hasta enseña su total), pero solo cuenta en el
   * subtotal y en el PDF cuando se agrega. Antes había que acordarse de dar Enter o «↵»: quien no
   * lo hacía creía tenerla y no salía. Ahora se agrega sola al salir de la fila.
   */
  const alSalirDeLaFila = () => {
    if (!nombre.trim()) return;
    // Se mira ya asentado el foco: si sigue dentro de la fila (otra celda, el botón ↵, el catálogo o
    // solo se cambió de ventana) todavía se está capturando.
    setTimeout(() => {
      if (fila.current?.contains(document.activeElement)) return;
      agregarLibre({ conFoco: false });
    }, 0);
  };

  const agregarOferta = (o: SmartOffer) => {
    alAgregar(
      partidaNueva({
        name: o.nombre || o.clave || nombre.trim() || "Concepto",
        description: o.descripcion ?? null,
        unit: "Pieza",
        qty: cantidadSana,
        unitCost: Number(o.costMxn) > 0 ? Number(o.costMxn) : null,
        unitPrice: Number(o.sellPriceSuggested || o.precio || o.costMxn || 0),
        grupo: "EQUIPOS",
        brand: o.marca ?? null,
        model: o.modelo ?? null,
        imagenUrl: o.imagen ?? null,
        // Liga con CT: sin ella la cotización ganada no arma el borrador de compra al proveedor.
        productCtId: o.id,
        sku: o.clave ?? null,
        partNumber: o.numParte ?? null,
        supplierSku: o.clave ?? null,
        supplierCode: "CT",
        supplierWarehouseCode: suggestApiWarehouseFromRows(o.stockByWarehouse),
        stockSnapshot: Number.isFinite(o.stockTotal) ? o.stockTotal : null,
      }),
    );
    limpiar();
  };

  const alTeclear = (e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.nativeEvent.isComposing) return;
    const enDescripcion = e.currentTarget instanceof HTMLInputElement && e.currentTarget.dataset["col"] === "desc";
    if (e.key === "ArrowDown" && sugerencias.length && enDescripcion) {
      e.preventDefault();
      setActiva(sugerencias[Math.min(sugerencias.length - 1, indiceActiva + 1)]?.clave ?? null);
    } else if (e.key === "ArrowUp" && sugerencias.length && enDescripcion && indiceActiva >= 0) {
      e.preventDefault();
      setActiva(indiceActiva > 0 ? sugerencias[indiceActiva - 1]!.clave : null);
    } else if (e.key === "ArrowUp" && !(e.currentTarget instanceof HTMLSelectElement)) {
      e.preventDefault();
      alSubir();
    } else if (e.key === "Escape") {
      setUsadas([]);
      setOfertas([]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const elegida = indiceActiva >= 0 ? sugerencias[indiceActiva] : null;
      if (elegida?.tipo === "usada") agregarUsada(elegida.usada);
      else if (elegida?.tipo === "catalogo") agregarOferta(elegida.oferta);
      else agregarLibre();
    }
  };

  const opcion = (s: Sugerencia) => {
    const marcada = s.clave === activa;
    const elegir = () => (s.tipo === "usada" ? agregarUsada(s.usada) : agregarOferta(s.oferta));
    const detalle =
      s.tipo === "usada"
        ? [
            s.usada.brand,
            s.usada.model,
            s.usada.veces === 1 ? "usada 1 vez" : `usada ${s.usada.veces} veces`,
            `último precio ${formatoMoneda(s.usada.unitPrice, moneda)}`,
          ]
        : [
            s.oferta.marca,
            s.oferta.modelo,
            formatoMoneda(s.oferta.sellPriceSuggested || s.oferta.precio),
            s.oferta.stockTotal > 0 ? "en stock" : "sobre pedido",
          ];
    const partes = detalle.filter(Boolean);
    const delCt = s.tipo === "usada" && s.usada.costoDeHoy ? avisoDeSugerencia(s.usada.costoDeHoy, s.usada.unitPrice, moneda) : null;
    return (
      <li
        key={s.clave}
        // Con las dos listas ya no caben todas a la vista: la marcada con las flechas se trae.
        ref={marcada ? (el) => el?.scrollIntoView?.({ block: "nearest" }) : undefined}
        role="option"
        aria-selected={marcada}
        className={`${styles.opcion} ${marcada ? styles.opcionActiva : ""}`}
        onMouseDown={(e) => {
          e.preventDefault();
          elegir();
        }}
        onMouseEnter={() => setActiva(s.clave)}
      >
        <span>{s.tipo === "usada" ? tituloCorto(s.usada.name) : s.oferta.nombre ?? s.oferta.clave}</span>
        <small className="nx-cot-sugerencia-detalle">
          {partes.map((parte, i) => (
            <span key={i}>
              {i > 0 ? <span className="nx-cot-sugerencia-sep">{" · "}</span> : null}
              {parte}
            </span>
          ))}
        </small>
        {delCt ? (
          <small className={`nx-cot-sugerencia-detalle ${styles.sugerenciaCt} ${delCt.alerta ? styles.sugerenciaCtAlerta : ""}`}>
            {delCt.partes.map((parte, i) => (
              <span key={i}>
                {i > 0 ? <span className="nx-cot-sugerencia-sep">{" · "}</span> : null}
                {parte}
              </span>
            ))}
          </small>
        ) : null}
      </li>
    );
  };

  return (
    <div ref={fila} className={`${styles.fila} ${styles.filaNueva}`} role="row" onBlur={alSalirDeLaFila}>
      <span role="cell" className={styles.celdaIndice} aria-hidden data-area="idx">
        {numero}
      </span>
      <span role="cell" className={`${styles.celdaDesc} ${styles.combo}`} data-area="desc">
        <input
          ref={refDe(NUEVA, "desc")}
          data-col="desc"
          className={styles.celda}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          onKeyDown={alTeclear}
          onBlur={() =>
            setTimeout(() => {
              setUsadas([]);
              setOfertas([]);
            }, 150)
          }
          placeholder="Nueva partida"
          aria-label="Descripción de la nueva partida"
          role="combobox"
          aria-expanded={sugerencias.length > 0}
          aria-autocomplete="list"
        />
        {sugerencias.length ? (
          <>
            <style>{ESTILO_DETALLE_SUGERENCIA}</style>
            <ul
              className={styles.sugerencias}
              role="listbox"
              aria-label="Sugerencias"
              onMouseDown={(e) => e.preventDefault()}
            >
              {usadas.length ? (
                <li role="presentation" className={styles.sugerenciasGrupo}>
                  Usadas antes
                </li>
              ) : null}
              {sugerencias.filter((s) => s.tipo === "usada").map(opcion)}
              {ofertas.length ? (
                <li role="presentation" className={styles.sugerenciasGrupo}>
                  Catálogo
                </li>
              ) : null}
              {sugerencias.filter((s) => s.tipo === "catalogo").map(opcion)}
            </ul>
          </>
        ) : null}
      </span>
      <span role="cell" data-area="unidad">
        <select
          ref={refDe(NUEVA, "unidad")}
          className={styles.celda}
          value={unidad}
          onChange={(e) => setUnidad(e.target.value)}
          onKeyDown={alTeclear}
          aria-label="Unidad de la nueva partida"
        >
          {opcionesUnidad(unidad).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
      </span>
      <span role="cell" data-area="cant">
        <CeldaNumero
          refCelda={refDe(NUEVA, "cant")}
          valor={cantidad}
          editable
          etiqueta="Cantidad de la nueva partida"
          onValor={setCantidad}
          onKeyDown={alTeclear}
        />
      </span>
      <span role="cell" data-area="precio">
        <CeldaNumero
          refCelda={refDe(NUEVA, "precio")}
          valor={precio}
          editable
          etiqueta="Precio unitario de la nueva partida"
          placeholder="0.00"
          decimales={2}
          onValor={setPrecio}
          onKeyDown={alTeclear}
        />
      </span>
      {hayExtras(columnas) ? (
        <span className={`${styles.celdaExtras} ${styles.celdaExtrasVacias}`} data-area="extras" role="presentation">
          {columnas.marcaModelo ? (
            <>
              <span role="cell" />
              <span role="cell" />
            </>
          ) : null}
          {columnas.descuento ? <span role="cell" /> : null}
          {columnas.imagen ? <span role="cell" /> : null}
        </span>
      ) : null}
      <span role="cell" className={styles.celdaTotal} data-area="total">
        {nombre.trim() ? formatoMoneda(cantidadSana * (Number.isFinite(precio) ? precio : 0), moneda) : ""}
      </span>
      <span role="cell" className={styles.celdaMenu} data-area="menu">
        <Button
          variant={nombre.trim() ? "tonal" : "ghost"}
          size="sm"
          icon
          className={`${styles.menuFilaBtn} ${nombre.trim() ? styles.menuFilaPendiente : ""}`}
          onClick={() => agregarLibre()}
          disabled={!nombre.trim()}
          aria-label="Agregar la partida"
          title="Agregar (Enter)"
        >
          <KeyboardReturnRoundedIcon aria-hidden="true" />
        </Button>
      </span>
    </div>
  );
}
