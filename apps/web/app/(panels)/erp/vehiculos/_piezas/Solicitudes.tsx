"use client";

import { useEffect, useState } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import { Badge, Button, LinkButton } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import { ETIQUETA_DESTINO, decidirSolicitudVehiculo, type SolicitudVehiculo } from "@/lib/gastos-panel-api";
import { periodoDe } from "@/lib/vehiculos-prestamos";
import s from "./vehiculos.module.css";

/** Se decide de una en una, la que sigue abajo de la firma: así la flotilla no se va de la pantalla. */
const A_LA_VISTA = 1;

const primero = (nombre: string) => nombre.trim().split(/\s+/)[0] || nombre;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Lo que piden: quién, qué, cuándo y qué conviene saber antes de firmar. */
export default function Solicitudes({ solicitudes, resaltada, onCambio }: { solicitudes: SolicitudVehiculo[]; resaltada: number | null; onCambio: () => Promise<void> | void }) {
  const [todas, setTodas] = useState(false);
  const [ocupada, setOcupada] = useState<number | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);

  // Primero las que le tocan a quien mira, la más próxima arriba; las que esperan a otra persona van al final.
  const orden = [...solicitudes].sort(
    (a, b) =>
      Number(b.id === resaltada) - Number(a.id === resaltada) ||
      Number(b.puedeDecidir !== false) - Number(a.puedeDecidir !== false) ||
      (a.desde ?? "9").localeCompare(b.desde ?? "9"),
  );
  const visibles = todas ? orden : orden.slice(0, A_LA_VISTA);

  useEffect(() => {
    if (resaltada) document.getElementById(`solicitud-${resaltada}`)?.scrollIntoView?.({ block: "center" });
  }, [resaltada]);

  if (!orden.length) return null;

  const aprobar = async (x: SolicitudVehiculo) => {
    if (ocupada) return;
    setOcupada(x.id);
    try {
      await decidirSolicitudVehiculo(x.id, "approve");
      toast.success(x.despues ? `Listo. Ahora la autoriza ${x.despues}.` : `Aprobada. ${primero(x.persona.nombre)} ya puede pasar por él.`);
      await onCambio();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo aprobar"));
    } finally {
      setOcupada(null);
    }
  };

  const rechazar = (x: SolicitudVehiculo) =>
    setPedir({
      titulo: "Rechazar la solicitud",
      descripcion: `${x.persona.nombre} recibe el motivo en su aviso.`,
      etiqueta: "Por qué no",
      placeholder: "Ej. ese día va a servicio",
      confirmar: "Rechazar",
      peligro: true,
      minimo: 5,
      fn: async (nota) => {
        await decidirSolicitudVehiculo(x.id, "reject", nota);
        toast.success(`Rechazada. Se le avisó a ${primero(x.persona.nombre)}.`);
        await onCambio();
      },
    });

  return (
    <section className={s.solicitudes} aria-label="Solicitudes de vehículo">
      {visibles.map((x) => {
        const decide = x.puedeDecidir !== false;
        return (
          <article key={x.id} id={`solicitud-${x.id}`} className={s.solicitud} data-resaltada={x.id === resaltada ? "" : undefined}>
            <div className={s.renglon}>
              <span className={s.rotulo}>{decide ? "Te piden un vehículo" : "Ya la firmaste"}</span>
              <Badge tone={decide ? "warning" : "neutral"} dot>
                {decide ? "Por aprobar" : `Espera a ${x.faltaDe ?? "otra firma"}`}
              </Badge>
            </div>
            <div className={s.quien}>
              <Persona nombre={x.persona.nombre} avatarUrl={x.persona.avatarUrl} tam={40} />
              <div className={s.texto}>
                <h2 className={s.pide}>
                  {x.persona.nombre} pide {x.vehiculo ?? "un vehículo"}
                </h2>
                <p>
                  {mayuscula(periodoDe(x.desde, x.hasta))} · {x.destino && x.destino !== "OPERATIVO" ? x.destinoNombre : ETIQUETA_DESTINO.OPERATIVO}
                </p>
                {x.motivo ? <p>{x.motivo}</p> : null}
              </div>
            </div>
            {x.lectura ? (
              <p className={s.lectura} data-tono={x.lectura.tono}>
                {x.lectura.tono === "ok" ? <CheckCircleOutlineRoundedIcon aria-hidden /> : <ErrorOutlineRoundedIcon aria-hidden />}
                {x.lectura.texto}
              </p>
            ) : null}
            {decide ? (
              <>
                <div className={s.decide}>
                  <Button onClick={() => rechazar(x)} disabled={ocupada === x.id} aria-label={`Rechazar la solicitud de ${x.persona.nombre}`}>
                    Rechazar
                  </Button>
                  <Button
                    variant="primary"
                    iconStart={<CheckRoundedIcon aria-hidden />}
                    loading={ocupada === x.id}
                    disabled={Boolean(ocupada)}
                    onClick={() => void aprobar(x)}
                    aria-label={`Aprobar la solicitud de ${x.persona.nombre}`}
                  >
                    Aprobar
                  </Button>
                </div>
                <p className={s.pie}>{x.despues ? `Después de ti la autoriza ${x.despues}. ` : "Con tu firma queda aprobada. "}Rechazar pide un motivo.</p>
              </>
            ) : null}
          </article>
        );
      })}
      {orden.length > A_LA_VISTA ? (
        <LinkButton onClick={() => setTodas((v) => !v)}>
          {todas ? "Ver menos" : orden.length - A_LA_VISTA === 1 ? "Ver otra solicitud" : `Ver otras ${orden.length - A_LA_VISTA} solicitudes`}
        </LinkButton>
      ) : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </section>
  );
}
