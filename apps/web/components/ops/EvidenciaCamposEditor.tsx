"use client";

import { useEffect, useId, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeMotionOutlinedIcon from "@mui/icons-material/AutoAwesomeMotionOutlined";
import CheckIcon from "@mui/icons-material/Check";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import {
  MAX_CAMPOS,
  MAX_LARGO_NOMBRE,
  MAX_LARGO_NOTAS,
  MOMENTOS,
  MOMENTO_LABEL,
  PRESETS_CAMPOS,
  campoVacio,
  nombreLibre,
  ordenarMomentos,
  proponerCamposEstandar,
  sumarPropuesta,
  type CampoBorrador,
  type CantidadesEvidencia,
  type ErroresCampos,
  type Momento,
} from "@/lib/evidencia-campos";
import { Button, Input } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { contar } from "@/lib/plural";
import s from "./EvidenciaCamposEditor.module.css";

type Props = {
  value: CampoBorrador[];
  onChange: (next: CampoBorrador[]) => void;
  /** Errores de la validación completa; `null` mientras no se intente guardar. */
  errores?: ErroresCampos | null;
  disabled?: boolean;
  /** Tipo y subtipo de la actividad, para que «Por cantidades» pida los momentos de ese trabajo. Sin tipo: instalación. */
  tipo?: string | null;
  subtipo?: string | null;
  /** Con el catálogo de equipos arriba, los atajos de equipos (cámara, rack, NVR…) sobran: solo puntos libres y cantidades. */
  conCatalogo?: boolean;
};

/** Las cantidades del día, en el orden en que se dictan. La regla de los tramos vive en el servidor. */
const CANTIDADES: ReadonlyArray<{ clave: keyof CantidadesEvidencia; etiqueta: string }> = [
  { clave: "camaras", etiqueta: "Cámaras" },
  { clave: "cableM", etiqueta: "Cable (m)" },
  { clave: "tuberiaM", etiqueta: "Tubería (m)" },
  { clave: "nvr", etiqueta: "NVR" },
  { clave: "racks", etiqueta: "Racks" },
];

const SIN_CANTIDADES: Record<keyof CantidadesEvidencia, string> = { camaras: "", cableM: "", tuberiaM: "", nvr: "", racks: "" };

const aNumero = (v: string): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Editor de «qué hay que fotografiar»: una fila por cosa (Cámara 1, Rack…) con los momentos
 * en que se pide foto. Controlado: el padre guarda la lista y decide cuándo mandarla.
 */
export default function EvidenciaCamposEditor({ value, onChange, errores, disabled = false, tipo, subtipo, conCatalogo = false }: Props) {
  const idBase = useId();
  const [enfocar, setEnfocar] = useState<string | null>(null);
  const lleno = value.length >= MAX_CAMPOS;
  const token = (useUser() as { token?: string | null } | undefined)?.token ?? null;
  const [cantidades, setCantidades] = useState(SIN_CANTIDADES);
  const [generando, setGenerando] = useState(false);
  const [resultado, setResultado] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const pedidas: CantidadesEvidencia = {
    camaras: aNumero(cantidades.camaras),
    cableM: aNumero(cantidades.cableM),
    tuberiaM: aNumero(cantidades.tuberiaM),
    nvr: aNumero(cantidades.nvr),
    racks: aNumero(cantidades.racks),
  };
  const hayCantidades = Object.values(pedidas).some((n) => n > 0);

  /** Pide al servidor los puntos de esas cantidades y los suma a la lista, sin tocar lo que ya había. */
  const generar = async () => {
    if (!token || !hayCantidades || generando) return;
    setGenerando(true);
    setResultado(null);
    try {
      const propuesta = tipo
        ? await proponerCamposEstandar(token, pedidas, { tipo, subtipo: subtipo ?? null })
        : await proponerCamposEstandar(token, pedidas);
      if (!propuesta.cabe) {
        setResultado({ tono: "error", texto: propuesta.aviso ?? "Son más puntos de los que caben en una actividad." });
        return;
      }
      const suma = sumarPropuesta(value, propuesta.campos);
      if (suma.agregados > 0) onChange(suma.filas);
      if (suma.sinLugar > 0) {
        setResultado({
          tono: "error",
          texto: `Solo cupieron ${suma.agregados} de ${suma.agregados + suma.sinLugar}: la actividad admite ${MAX_CAMPOS} puntos. Divide el trabajo en más actividades.`,
        });
      } else if (suma.agregados === 0) {
        setResultado({ tono: "ok", texto: "Esos puntos ya estaban en la lista." });
      } else {
        setResultado({
          tono: "ok",
          texto: `Se agregaron ${contar(suma.agregados, "punto", "puntos")}, cada uno con su antes y su después.`,
        });
        setCantidades(SIN_CANTIDADES);
      }
    } catch (e) {
      setResultado({ tono: "error", texto: e instanceof Error && e.message ? e.message : "No se pudieron generar los puntos." });
    } finally {
      setGenerando(false);
    }
  };

  useEffect(() => {
    if (!enfocar) return;
    const el = document.getElementById(`${idBase}-${enfocar}-nombre`) as HTMLInputElement | null;
    el?.focus();
    setEnfocar(null);
  }, [enfocar, idBase]);

  const cambiar = (key: string, parcial: Partial<CampoBorrador>) =>
    onChange(value.map((f) => (f.key === key ? { ...f, ...parcial } : f)));

  const alternarMomento = (fila: CampoBorrador, momento: Momento) => {
    const tiene = fila.momentos.includes(momento);
    cambiar(fila.key, {
      momentos: ordenarMomentos(tiene ? fila.momentos.filter((m) => m !== momento) : [...fila.momentos, momento]),
    });
  };

  const agregar = (fila: CampoBorrador, enfocarNombre: boolean) => {
    if (lleno) return;
    onChange([...value, fila]);
    if (enfocarNombre) setEnfocar(fila.key);
  };

  const quitar = (key: string) => onChange(value.filter((f) => f.key !== key));

  return (
    <div className={s.editor}>
      {conCatalogo ? null : (
      <div className={s.rapido}>
        <span className={s.rapidoT}>Agregar rápido:</span>
        {PRESETS_CAMPOS.map((p) => (
          <Button
            key={p.nombre}
            size="sm"
            className={s.chip}
            disabled={lleno || disabled}
            iconStart={<AddIcon fontSize="inherit" />}
            onClick={() =>
              agregar(
                campoVacio(
                  nombreLibre(
                    p.nombre,
                    value.map((f) => f.nombre),
                    p.numerar,
                  ),
                  p.momentos,
                ),
                false,
              )
            }
          >
            {p.nombre}
          </Button>
        ))}
      </div>
      )}

      {/* Evidencia estándar (Adam, 14-12-2026): antes y después por cámara; cable y tubería por tramo; NVR y racks. */}
      <div className={s.rapido} role="group" aria-label="Generar puntos por cantidades">
        <span className={s.rapidoT}>Por cantidades:</span>
        {CANTIDADES.map((c) => (
          <label key={c.clave} className={s.cantidad}>
            <span className={s.cantidadT}>{c.etiqueta}</span>
            <Input
              controlSize="sm"
              type="number"
              inputMode="numeric"
              min={0}
              aria-label={c.etiqueta}
              value={cantidades[c.clave]}
              disabled={disabled || generando}
              onChange={(e) => setCantidades((prev) => ({ ...prev, [c.clave]: e.target.value }))}
            />
          </label>
        ))}
        <Button
          size="sm"
          disabled={disabled || !hayCantidades || !token}
          loading={generando}
          iconStart={<AutoAwesomeMotionOutlinedIcon fontSize="inherit" />}
          onClick={() => void generar()}
        >
          Generar puntos
        </Button>
      </div>
      {resultado ? (
        <p role={resultado.tono === "error" ? "alert" : "status"} className={resultado.tono === "error" ? s.error : s.cuenta}>
          {resultado.texto}
        </p>
      ) : null}

      {value.length > 0 ? (
        <ol className={s.filas}>
          {value.map((fila, i) => {
            const nombreId = `${idBase}-${fila.key}-nombre`;
            const errorId = `${idBase}-${fila.key}-error`;
            const mensaje =
              errores?.porFila[fila.key] ??
              (fila.momentos.length === 0 ? "Elige al menos un momento: antes, en progreso o después." : null);
            const nombreVisible = fila.nombre.trim() || `punto ${i + 1}`;
            return (
              <li key={fila.key} className={s.fila} data-error={mensaje ? "true" : undefined}>
                <div className={s.filaArriba}>
                  <label htmlFor={nombreId} className={s.nombre}>
                    <span className={s.etiqueta}>Punto {i + 1} · Qué fotografiar</span>
                    <Input
                      id={nombreId}
                      value={fila.nombre}
                      maxLength={MAX_LARGO_NOMBRE}
                      placeholder="Ej. Cámara 1, Rack, Canalización"
                      disabled={disabled}
                      aria-invalid={Boolean(mensaje)}
                      aria-describedby={mensaje ? errorId : undefined}
                      onChange={(e) => cambiar(fila.key, { nombre: e.target.value })}
                    />
                  </label>
                  <div role="group" aria-label={`Momentos en que se pide foto de ${nombreVisible}`} className={s.momentos}>
                    {MOMENTOS.map((m) => {
                      const on = fila.momentos.includes(m);
                      return (
                        <Button
                          key={m}
                          size="sm"
                          aria-pressed={on}
                          disabled={disabled}
                          onClick={() => alternarMomento(fila, m)}
                          className={s.chip}
                          iconStart={on ? <CheckIcon fontSize="inherit" /> : undefined}
                        >
                          {MOMENTO_LABEL[m]}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    size="sm"
                    variant="danger-ghost"
                    onClick={() => quitar(fila.key)}
                    disabled={disabled}
                    aria-label={`Quitar ${nombreVisible}`}
                    title="Quitar"
                    iconStart={<DeleteOutlineIcon fontSize="inherit" />}
                  >
                    Quitar
                  </Button>
                </div>
                <Input
                  controlSize="sm"
                  value={fila.notas}
                  maxLength={MAX_LARGO_NOTAS}
                  placeholder="Nota para quien toma la foto (opcional). Ej. que se vea la etiqueta"
                  aria-label={`Nota para la foto de ${nombreVisible} (opcional)`}
                  disabled={disabled}
                  onChange={(e) => cambiar(fila.key, { notas: e.target.value })}
                />
                {mensaje ? (
                  <p id={errorId} className={s.error}>
                    {mensaje}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}

      <div className={s.pie}>
        <Button
          size="sm"
          className={s.agregar}
          disabled={lleno || disabled}
          onClick={() => agregar(campoVacio(), true)}
          iconStart={<AddIcon fontSize="inherit" />}
        >
          Agregar punto
        </Button>
        {value.length > 0 ? (
          <span className={s.cuenta}>
            {value.length} de {MAX_CAMPOS} puntos
          </span>
        ) : null}
      </div>

      {errores?.general ? (
        <p role="alert" className={s.error}>
          {errores.general}
        </p>
      ) : null}
    </div>
  );
}
