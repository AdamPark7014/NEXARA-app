"use client";

import { useRef, useState } from "react";
import { Alert, Button, Field, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Cajon from "@/components/ui/Cajon";
import { formatApiError } from "@/lib/erp-api";
import { fechasEnPalabras, solicitarAusencia, type TipoAusencia } from "@/lib/ausencias-api";
import { hoyMx, sumarDias } from "@/lib/horarios-api";
import { HORA, Horas } from "./DarDias";
import MesParaElegir from "./MesParaElegir";
import s from "./ausencias.module.css";

type Que = "vacaciones" | "dia" | "horas" | "incapacidad";
const QUE: Array<{ id: Que; nombre: string }> = [
  { id: "vacaciones", nombre: "Vacaciones" },
  { id: "dia", nombre: "Faltar uno o más días" },
  { id: "horas", nombre: "Salir antes o unas horas" },
  { id: "incapacidad", nombre: "Incapacidad" },
];

/** Los días tocados, juntos en rangos seguidos: cada rango es una solicitud. */
export function enRangos(fechas: string[]): Array<{ desde: string; hasta: string }> {
  const r: Array<{ desde: string; hasta: string }> = [];
  for (const f of [...new Set(fechas)].sort()) {
    const u = r[r.length - 1];
    if (u && sumarDias(u.hasta, 1) === f) u.hasta = f;
    else r.push({ desde: f, hasta: f });
  }
  return r;
}

/** Pedir vacaciones o un permiso: qué, qué días y por qué. */
export default function PedirDias({ token, onCerrar, onGuardado }: { token: string; onCerrar: () => void; onGuardado: () => void }) {
  const hoy = hoyMx();
  const [que, setQue] = useState<Que>("vacaciones");
  const [conGoce, setConGoce] = useState(true);
  const [fechas, setFechas] = useState<string[]>([]);
  const [desde, setDesde] = useState("16:00");
  const [hasta, setHasta] = useState("18:00");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cerrojo = useRef(false);

  const tocar = (f: string) =>
    setFechas((l) => (que === "horas" ? [f] : l.includes(f) ? l.filter((x) => x !== f) : [...l, f].sort()));

  const enviar = async () => {
    if (cerrojo.current) return;
    if (!fechas.length) return setError("Toca en el calendario los días que necesitas.");
    if (que === "horas" && !(HORA.test(desde) && HORA.test(hasta) && desde < hasta)) return setError("Revisa las horas: la de regreso va después.");
    if (que !== "vacaciones" && motivo.trim().length < 3) return setError("Escribe el motivo, aunque sea corto.");
    cerrojo.current = true;
    setOcupado(true);
    setError(null);
    const tipo: TipoAusencia = que === "vacaciones" ? "VACATION" : que === "incapacidad" ? "SICK" : conGoce ? "PERSONAL" : "UNPAID";
    let faltan = fechas;
    try {
      for (const r of enRangos(fechas)) {
        await solicitarAusencia(token, { tipo, ...r, ...(que === "horas" ? { horaDesde: desde, horaHasta: hasta } : {}), motivo: motivo.trim() });
        faltan = faltan.filter((f) => f < r.desde || f > r.hasta);
      }
      toast.success("Solicitud enviada. Te avisamos en cuanto la aprueben.");
      onGuardado();
    } catch (e) {
      // Lo que ya se mandó no se repite al reintentar.
      setFechas(faltan);
      setError(formatApiError(e, "No se pudo enviar. Lo que elegiste sigue aquí para reintentar."));
    } finally {
      cerrojo.current = false;
      setOcupado(false);
    }
  };

  return (
    <Cajon
      titulo="Pedir días o permiso"
      onCerrar={() => {
        if (!ocupado) onCerrar();
      }}
      pie={
        <>
          <Button variant="ghost" disabled={ocupado} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button variant="primary" loading={ocupado} onClick={() => void enviar()}>
            {que === "vacaciones" ? "Pedir vacaciones" : que === "incapacidad" ? "Avisar incapacidad" : "Pedir permiso"}
          </Button>
        </>
      }
    >
      <fieldset className={s.bloque}>
        <legend className={s.etiqueta}>Qué necesitas</legend>
        <div className={s.fichas}>
          {QUE.map((x) => (
            <button
              key={x.id}
              type="button"
              className={s.ficha}
              aria-pressed={que === x.id}
              onClick={() => {
                setQue(x.id);
                if (x.id === "horas") setFechas((l) => l.slice(0, 1));
              }}
            >
              {x.nombre}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className={s.bloque}>
        <legend className={s.etiqueta}>{que === "horas" ? "Qué día" : "Qué días"}</legend>
        <MesParaElegir mesInicial={hoy.slice(0, 7)} minimo={que === "incapacidad" ? undefined : hoy} elegidos={fechas} onCambiar={tocar} />
        {fechas.length ? <p className={s.nota}>{fechasEnPalabras(fechas)}</p> : null}
      </fieldset>
      {que === "horas" ? <Horas desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta} /> : null}
      {que === "dia" || que === "horas" ? (
        <div className={s.fichas} role="group" aria-label="Con o sin goce de sueldo">
          <button type="button" className={s.ficha} aria-pressed={conGoce} onClick={() => setConGoce(true)}>
            Con goce
          </button>
          <button type="button" className={s.ficha} aria-pressed={!conGoce} onClick={() => setConGoce(false)}>
            Sin goce
          </button>
        </div>
      ) : null}
      <Field label="Motivo" optional={que === "vacaciones"}>
        <Textarea rows={3} maxLength={500} value={motivo} placeholder={que === "horas" ? "Cita médica" : "Viaje familiar"} onChange={(e) => setMotivo(e.target.value)} />
      </Field>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </Cajon>
  );
}
