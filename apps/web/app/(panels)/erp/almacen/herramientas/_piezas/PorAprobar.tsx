"use client";

import { useEffect, useState } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import { Badge, Button } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import { cuandoLaPidio, periodoDelPrestamo, type SolicitudDeHerramienta } from "@/lib/herramientas-api";
import { approveToolRequest, rejectToolRequest } from "@/lib/tool-requests-api";
import OtraFecha, { type PrestamoPorMover } from "./OtraFecha";
import ParaQueChip from "./ParaQueChip";
import s from "./herramientas.module.css";

const primero = (nombre: string) => nombre.trim().split(/\s+/)[0] || nombre;

/** Quién pide qué, para cuándo y para qué: se contesta aquí mismo, sin abrir nada. */
export default function PorAprobar({
  token,
  hoy,
  solicitudes,
  resaltada,
  onCambio,
}: {
  token: string;
  hoy: string;
  solicitudes: SolicitudDeHerramienta[];
  resaltada: number | null;
  onCambio: () => Promise<void> | void;
}) {
  const [ocupada, setOcupada] = useState<number | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const [mover, setMover] = useState<PrestamoPorMover | null>(null);

  useEffect(() => {
    if (resaltada) document.getElementById(`herramienta-pedida-${resaltada}`)?.scrollIntoView?.({ block: "center" });
  }, [resaltada]);

  if (solicitudes.length === 0) {
    return (
      <p className={s.nadie}>
        <CheckRoundedIcon aria-hidden /> Nadie espera respuesta.
      </p>
    );
  }

  const aprobar = async (x: SolicitudDeHerramienta) => {
    if (ocupada) return;
    setOcupada(x.id);
    try {
      await approveToolRequest(token, x.id);
      toast.success(`Aprobada. A ${primero(x.persona.nombre)} le llegó su código para recogerla.`);
      await onCambio();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo aprobar"));
    } finally {
      setOcupada(null);
    }
  };

  const rechazar = (x: SolicitudDeHerramienta) =>
    setPedir({
      titulo: `Rechazar ${x.herramienta}`,
      descripcion: `${x.persona.nombre} recibe el motivo en su aviso.`,
      etiqueta: "Por qué no",
      placeholder: "Ej. ese día la ocupa otra obra",
      confirmar: "Rechazar",
      peligro: true,
      minimo: 5,
      fn: async (motivo) => {
        await rejectToolRequest(token, x.id, motivo);
        toast.success(`Rechazada. Se le avisó a ${primero(x.persona.nombre)}.`);
        await onCambio();
      },
    });

  return (
    <section className={s.solicitudes} aria-label="Solicitudes por aprobar">
      {solicitudes.map((x) => (
        <article key={x.id} id={`herramienta-pedida-${x.id}`} className={s.solicitud} data-resaltada={x.id === resaltada ? "" : undefined}>
          <div className={s.quien}>
            <Persona nombre={x.persona.nombre} avatarUrl={x.persona.avatarUrl} tam={40} />
            <div className={s.texto}>
              <h2>
                {x.persona.nombre} pide {x.herramienta}
              </h2>
              <p>
                {periodoDelPrestamo(x.desde, x.hasta, hoy)} · {cuandoLaPidio(x.pedidaEl, hoy)}
              </p>
            </div>
          </div>
          <div className={s.datos}>
            <Badge tone="warning" size="sm" dot>
              Por aprobar
            </Badge>
            <ParaQueChip para={x.para} />
            {x.motivo ? <span className={s.motivo}>{x.motivo}</span> : null}
          </div>
          {x.estorbo ? (
            <p className={s.estorbo}>
              <ErrorOutlineRoundedIcon aria-hidden /> {x.estorbo}
            </p>
          ) : null}
          {x.esMia ? (
            <p className={s.nota}>La pediste tú: la aprueba dirección.</p>
          ) : (
            <div className={s.decide}>
              <Button
                variant="primary"
                iconStart={<CheckRoundedIcon aria-hidden />}
                loading={ocupada === x.id}
                disabled={Boolean(ocupada)}
                onClick={() => void aprobar(x)}
                aria-label={`Aprobar ${x.herramienta} para ${x.persona.nombre}`}
              >
                Aprobar
              </Button>
              <Button
                variant="secondary"
                disabled={ocupada === x.id}
                onClick={() => setMover({ id: x.id, herramienta: x.herramienta, persona: x.persona.nombre, vuelve: x.hasta, desde: x.desde })}
                aria-label={`Otra fecha para ${x.herramienta} de ${x.persona.nombre}`}
              >
                Otra fecha
              </Button>
              <Button variant="ghost" disabled={ocupada === x.id} onClick={() => rechazar(x)} aria-label={`Rechazar ${x.herramienta} de ${x.persona.nombre}`}>
                Rechazar
              </Button>
            </div>
          )}
        </article>
      ))}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
      <OtraFecha
        token={token}
        hoy={hoy}
        prestamo={mover}
        onCerrar={() => setMover(null)}
        onListo={(mensaje) => {
          toast.success(mensaje);
          void onCambio();
        }}
      />
    </section>
  );
}
