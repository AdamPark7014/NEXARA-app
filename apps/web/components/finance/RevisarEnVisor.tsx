"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input } from "@/components/base";
import { preguntaSiSeRepite, type LecturaDeFoto } from "@/lib/gestion-viaticos-api";
import s from "./RevisarEnVisor.module.css";

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

/**
 * «Aprobar» y «Rechazar» dentro de la ventana de la foto, con el total a la vista (22-12-2026): la IA lo lee y quien revisa lo
 * aprueba o lo corrige. Si la acción falla, lo dice aquí y no se cierra.
 */
export default function RevisarEnVisor({
  leer,
  monto,
  aviso,
  onAprobar,
  onMismo,
  onRechazar,
  onListo,
}: {
  /** La foto suelta de un viático de antes no trae importe: la IA lo lee al abrirla. */
  leer?: () => Promise<LecturaDeFoto>;
  /** El importe con el que ya está registrado el ticket. */
  monto?: number;
  /** Lo que hay que ver antes de aprobar (el total no coincide con lo leído, otra fecha…). */
  aviso?: string;
  /** `distinto`: quien revisa ya vio con cuál se repite y dice que es otro gasto. */
  onAprobar: (total: number, distinto?: boolean) => Promise<void>;
  /** «Es el mismo ticket», con lo que avisó la API. Sin esto, el aviso sale como error. */
  onMismo?: (aviso: string) => Promise<void>;
  onRechazar: (motivo: string) => Promise<void>;
  onListo: () => void;
}) {
  const pideTotal = leer != null || monto != null;
  const [total, setTotal] = useState(monto != null ? String(monto) : "");
  const [leyendo, setLeyendo] = useState(leer != null);
  const [lectura, setLectura] = useState<LecturaDeFoto | null>(null);
  /** `null` = todavía no se está rechazando. */
  const [motivo, setMotivo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Con cuál se repite: se contesta aquí, con la foto a la vista. */
  const [repetido, setRepetido] = useState<string | null>(null);
  const pedida = useRef(false);
  /** Lo que ya escribió quien revisa no lo pisa una lectura que llega después. */
  const escrito = useRef(false);

  useEffect(() => {
    if (!leer || pedida.current) return;
    pedida.current = true;
    leer()
      .then((r) => {
        if (r.importe != null && !escrito.current) setTotal(String(r.importe));
        setLectura(r);
      })
      .catch(() => setLectura({ importe: null, mensaje: "No se pudo leer la foto. Escribe el total que se ve." }))
      .finally(() => setLeyendo(false));
  }, [leer]);

  const falta = pideTotal && !(Number(total) > 0);
  const leido = lectura?.importe ?? null;
  // Con el botón apagado siempre se dice por qué, y si el total cambió, contra qué.
  const nota = leyendo
    ? "Leyendo el total de la foto… Si prefieres, escríbelo."
    : falta
      ? leido == null && lectura
        ? lectura.mensaje
        : "Escribe el total para aprobar."
      : leido != null && Number(total) !== leido
        ? `La IA leyó ${MXN.format(leido)}. Se aprueba con lo que escribiste.`
        : monto != null && Number(total) !== monto
          ? `Estaba registrado con ${MXN.format(monto)}. Se aprueba con lo que escribiste.`
          : leido != null
            ? lectura?.mensaje
            : aviso;

  const correr = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      await accion();
      onListo();
    } catch (e) {
      if (onMismo && preguntaSiSeRepite(e)) setRepetido(e.message);
      else setError(e instanceof Error ? e.message : "No se pudo guardar la revisión.");
      setOcupado(false);
    }
  };

  return (
    <div className={s.revisar}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {repetido ? <Alert tone="warning">{repetido}</Alert> : null}
      {nota && motivo === null && !repetido ? (
        <p className={s.nota} role="status">
          {nota}
        </p>
      ) : null}
      <div className={s.fila}>
        {motivo !== null ? (
          <>
            <Input
              aria-label="Motivo del rechazo"
              placeholder="Motivo: quien lo subió lo va a leer"
              value={motivo}
              autoFocus
              onChange={(e) => setMotivo(e.target.value)}
            />
            <Button disabled={ocupado} onClick={() => setMotivo(null)}>
              Volver
            </Button>
            <Button variant="danger" disabled={ocupado || motivo.trim().length < 3} onClick={() => void correr(() => onRechazar(motivo.trim()))}>
              Rechazar
            </Button>
          </>
        ) : repetido && onMismo ? (
          <>
            <Button disabled={ocupado} onClick={() => setRepetido(null)}>
              Volver
            </Button>
            <Button disabled={ocupado} onClick={() => void correr(() => onAprobar(Number(total), true))}>
              Es otro gasto: aprobar
            </Button>
            <Button variant="primary" disabled={ocupado} onClick={() => void correr(() => onMismo(repetido))}>
              Es el mismo ticket
            </Button>
          </>
        ) : (
          <>
            {pideTotal ? (
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                aria-label="Total del ticket"
                placeholder="Total del ticket"
                aria-busy={leyendo || undefined}
                value={total}
                onChange={(e) => {
                  escrito.current = true;
                  setTotal(e.target.value);
                }}
              />
            ) : null}
            <Button disabled={ocupado} onClick={() => setMotivo("")}>
              Rechazar
            </Button>
            <Button variant="primary" disabled={ocupado || falta} onClick={() => void correr(() => onAprobar(Number(total)))}>
              Aprobar
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
