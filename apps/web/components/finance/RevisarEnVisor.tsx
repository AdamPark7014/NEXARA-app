"use client";

import { useState } from "react";
import { Alert, Button, Input } from "@/components/base";
import s from "./RevisarEnVisor.module.css";

/**
 * «Aprobar» y «Rechazar» dentro de la ventana de la foto (22-12-2026): administración abría el ticket, veía solo «Acercar» y
 * «Abrir en otra pestaña», y no encontraba dónde darlo por bueno. Si la acción falla, lo dice aquí y no se cierra.
 */
export default function RevisarEnVisor({
  pideTotal = false,
  onAprobar,
  onRechazar,
  onListo,
}: {
  /** La foto suelta de un viático de antes no trae importe: lo escribe quien la revisa. */
  pideTotal?: boolean;
  onAprobar: (total: number) => Promise<void>;
  onRechazar: (motivo: string) => Promise<void>;
  onListo: () => void;
}) {
  const [total, setTotal] = useState("");
  /** `null` = todavía no se está rechazando. */
  const [motivo, setMotivo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const correr = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      await accion();
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la revisión.");
      setOcupado(false);
    }
  };

  return (
    <div className={s.revisar}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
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
        ) : (
          <>
            {pideTotal ? (
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                aria-label="Total que se lee en la foto"
                placeholder="Total que se lee en la foto"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
              />
            ) : null}
            <Button disabled={ocupado} onClick={() => setMotivo("")}>
              Rechazar
            </Button>
            <Button variant="primary" disabled={ocupado || (pideTotal && !(Number(total) > 0))} onClick={() => void correr(() => onAprobar(Number(total)))}>
              Aprobar
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
