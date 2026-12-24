"use client";

import Link from "next/link";
import { useId, useState } from "react";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { Alert, Button, Field, Input, Textarea } from "@/components/base";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { Ico } from "@/components/cotizaciones/iconos";
import { formatApiError } from "@/lib/erp-api";
import type { Decidir, IncidenciaDetalle, OpcionQueProcede } from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

const LETRAS: Partial<Record<string, number>> = { JUSTIFICADA: 10, ADEUDO: 5 };

/** Qué pide cada medida antes de poder guardarla. */
function campoDe(o: OpcionQueProcede): { etiqueta: string; pista?: string; minimo: number } {
  if (o.clave === "JUSTIFICADA") return { etiqueta: "Por qué se justifica", pista: "Queda en Asistencia y en su expediente.", minimo: LETRAS.JUSTIFICADA! };
  if (o.clave === "DESCUENTO" && o.causa === "ADEUDO") return { etiqueta: "De qué es el adeudo", minimo: LETRAS.ADEUDO! };
  if (o.clave === "LLAMADA_ATENCION") return { etiqueta: "Qué se agrega en la hoja", pista: "Lo que pasó ya va escrito.", minimo: 0 };
  return { etiqueta: "Nota", minimo: 0 };
}

/** Las medidas que proceden (las que no, con su porqué) y los tres botones de la maqueta. */
export default function QueProcede({
  d,
  onDecidir,
  onPedirVersion,
}: {
  d: IncidenciaDetalle;
  onDecidir: (que: Decidir) => Promise<void>;
  onPedirVersion: () => Promise<void>;
}) {
  const grupo = useId();
  /** La leve que el sistema dejó como registro ya viene marcada; guardar pide elegir otra. */
  const actual = d.decision?.clave ?? null;
  const [clave, setClave] = useState<string | null>(actual);
  const [nota, setNota] = useState("");
  const [monto, setMonto] = useState("");
  const [ocupado, setOcupado] = useState<"guardar" | "version" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);

  const elegida = d.opciones.find((o) => o.clave === clave) ?? null;
  const campo = elegida ? campoDe(elegida) : null;
  const conMonto = elegida?.clave === "DESCUENTO" && elegida.causa === "ADEUDO";
  const sinProceder = d.opciones.filter((o) => o.noProcede);
  const falta =
    !elegida || elegida.clave === actual
      ? "Elige qué procede"
      : conMonto && !(Number(monto) > 0)
        ? "Escribe de cuánto es"
        : campo && nota.trim().length < campo.minimo
          ? `${campo.etiqueta}: al menos ${campo.minimo} letras`
          : null;

  const hacer = async (que: "guardar" | "version", accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(que);
    setError(null);
    try {
      await accion();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar. Lo que escribiste sigue aquí."));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <section className={s.seccion} aria-label="Qué procede">
        <div className={s.encabezado}>
          <h3 className={s.subtitulo}>Qué procede</h3>
          <span>{d.autoriza ? "Un descuento entra a la nómina al guardarlo" : "Tú propones; un descuento solo lo aplica Dirección"}</span>
        </div>
        <fieldset className={s.opciones} aria-label="Medida">
          {d.opciones.map((o) => (
            <label key={o.clave} className={s.opcion}>
              <input
                type="radio"
                name={grupo}
                value={o.clave}
                checked={clave === o.clave}
                disabled={Boolean(o.noProcede) || ocupado !== null}
                onChange={() => setClave(o.clave)}
              />
              <b>{o.titulo}</b>
              <span>{o.noProcede ? "Aquí no procede" : o.texto}</span>
            </label>
          ))}
        </fieldset>
        {sinProceder.map((o) => (
          <p key={o.clave} className={s.ayuda}>
            {o.noProcede}
          </p>
        ))}
        {d.puede.cargoPorPerdida ? (
          <p className={s.ayuda}>
            ¿Se perdió o se dañó? <Link href={`/erp/hr/cargos-perdida?incidencia=${d.id}`}>Abrir un cargo por pérdida</Link>
          </p>
        ) : null}
        {elegida && campo && elegida.clave !== actual ? (
          <div className={s.campos}>
            {conMonto ? (
              <Field label="De cuánto es" required hint="En pesos.">
                <Input type="number" inputMode="decimal" min={1} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} />
              </Field>
            ) : null}
            <Field label={campo.etiqueta} required={campo.minimo > 0} optional={campo.minimo === 0} hint={campo.pista}>
              <Textarea rows={2} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />
            </Field>
          </div>
        ) : null}
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
      </section>
      <footer className={s.pie}>
        <Button
          disabled={ocupado !== null}
          onClick={() =>
            setPedir({
              titulo: "Dejar sin efecto",
              etiqueta: "Por qué",
              descripcion: "Deja de contar en su expediente. Se puede abrir de nuevo.",
              confirmar: "Dejar sin efecto",
              minimo: 3,
              fn: (nota) => onDecidir({ medida: "SIN_EFECTO", nota }),
            })
          }
        >
          Dejar sin efecto
        </Button>
        {d.puede.pedirVersion ? (
          <Button
            loading={ocupado === "version"}
            disabled={ocupado !== null}
            iconStart={<ChatBubbleOutlineRoundedIcon aria-hidden />}
            onClick={() => void hacer("version", onPedirVersion)}
          >
            {d.versionPedida ? "Recordarle su versión" : "Pedirle su versión"}
          </Button>
        ) : null}
        <Button
          data-principal=""
          variant="primary"
          loading={ocupado === "guardar"}
          disabled={Boolean(falta) || ocupado !== null}
          title={falta ?? undefined}
          iconStart={<Ico nombre="check" size={17} />}
          onClick={() =>
            void hacer("guardar", () =>
              onDecidir({
                medida: elegida!.clave,
                nota: nota.trim() || undefined,
                ...(elegida!.clave === "DESCUENTO" ? { causa: elegida!.causa, ...(conMonto ? { monto: Number(monto) } : {}) } : {}),
              }),
            )
          }
        >
          {elegida?.clave === "DESCUENTO" ? (d.autoriza ? "Descontar en la nómina" : "Mandar a Dirección") : "Guardar la medida"}
        </Button>
      </footer>
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </>
  );
}
