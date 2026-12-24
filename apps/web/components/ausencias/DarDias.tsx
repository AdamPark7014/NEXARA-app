"use client";

import { useRef, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/base";
import { toast } from "@/components/Toast";
import HoraInput24 from "@/components/ops/HoraInput24";
import Cajon from "@/components/ui/Cajon";
import { formatApiError } from "@/lib/erp-api";
import { asignarAusencias, fechasEnPalabras, rangoCorto, TIPOS, type ResultadoAsignar, type TipoAusencia } from "@/lib/ausencias-api";
import s from "./ausencias.module.css";

export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Confirma los días elegidos en el calendario: qué son y por qué. Cada persona conserva los suyos. */
export default function DarDias({
  token,
  elegidas,
  onCerrar,
  onGuardado,
}: {
  token: string;
  elegidas: Array<{ userId: number; nombre: string; fechas: string[] }>;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [tipo, setTipo] = useState<TipoAusencia>("VACATION");
  const [porHoras, setPorHoras] = useState(false);
  const [desde, setDesde] = useState("16:00");
  const [hasta, setHasta] = useState("18:00");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [omitidos, setOmitidos] = useState<ResultadoAsignar["omitidos"]>([]);
  const [ocupado, setOcupado] = useState(false);
  const cerrojo = useRef(false);
  const total = elegidas.reduce((n, e) => n + e.fechas.length, 0);
  const admiteHoras = tipo === "PERSONAL" || tipo === "UNPAID";
  const conHoras = admiteHoras && porHoras;

  const guardar = async () => {
    if (cerrojo.current) return;
    if (conHoras && !(HORA.test(desde) && HORA.test(hasta) && desde < hasta)) return setError("Revisa las horas: la de regreso va después.");
    cerrojo.current = true;
    setOcupado(true);
    setError(null);
    try {
      const r = await asignarAusencias(token, {
        tipo,
        asignaciones: elegidas.map(({ userId, fechas }) => ({ userId, fechas })),
        ...(conHoras ? { horaDesde: desde, horaHasta: hasta } : {}),
        motivo: motivo.trim() || undefined,
      });
      if (r.omitidos.length) {
        setOmitidos(r.omitidos);
        if (r.creadas.length) toast.success("Lo demás ya quedó guardado y avisado.");
      } else {
        toast.success("Listo. Ya le avisamos a cada quien.");
        onGuardado();
      }
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar. Tu selección sigue aquí para reintentar."));
    } finally {
      cerrojo.current = false;
      setOcupado(false);
    }
  };

  if (omitidos.length) {
    return (
      <Cajon titulo="Hubo días que no se dieron" onCerrar={onGuardado} pie={<Button variant="primary" onClick={onGuardado}>Entendido</Button>}>
        <ul className={s.lista}>
          {omitidos.map((o) => (
            <li key={`${o.userId}${o.fecha}`} className={s.resumen}>
              <strong>{o.nombre}</strong>
              <span className={s.meta}>
                {rangoCorto(o.fecha, o.fecha)}: {o.motivo}
              </span>
            </li>
          ))}
        </ul>
      </Cajon>
    );
  }

  return (
    <Cajon
      titulo="Dar días"
      subtitulo={`${total} ${total === 1 ? "día" : "días"} de ${elegidas.length === 1 ? elegidas[0].nombre : `${elegidas.length} personas`}`}
      onCerrar={() => {
        if (!ocupado) onCerrar();
      }}
      pie={
        <>
          <Button variant="ghost" disabled={ocupado} onClick={onCerrar}>
            Cambiar días
          </Button>
          <Button variant="primary" loading={ocupado} onClick={() => void guardar()}>
            Dar {total === 1 ? "el día" : `${total} días`}
          </Button>
        </>
      }
    >
      <ul className={s.lista}>
        {elegidas.map((e) => (
          <li key={e.userId} className={s.resumen}>
            <strong>{e.nombre}</strong>
            <span className={s.meta}>
              {fechasEnPalabras(e.fechas)} · {e.fechas.length} {e.fechas.length === 1 ? "día" : "días"}
            </span>
          </li>
        ))}
      </ul>
      <fieldset className={s.bloque}>
        <legend className={s.etiqueta}>Qué son</legend>
        <div className={s.fichas}>
          {TIPOS.map((t) => (
            <button key={t.id} type="button" className={s.ficha} aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}>
              {t.nombre}
            </button>
          ))}
        </div>
        <p className={s.nota}>{TIPOS.find((t) => t.id === tipo)?.nota}</p>
      </fieldset>
      {admiteHoras ? (
        <fieldset className={s.bloque}>
          <legend className={s.etiqueta}>Cuánto</legend>
          <div className={s.fichas}>
            <button type="button" className={s.ficha} aria-pressed={!porHoras} onClick={() => setPorHoras(false)}>
              Todo el día
            </button>
            <button type="button" className={s.ficha} aria-pressed={porHoras} onClick={() => setPorHoras(true)}>
              Unas horas
            </button>
          </div>
          {porHoras ? <Horas desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta} /> : null}
        </fieldset>
      ) : null}
      <Field label="Motivo" optional>
        <Input value={motivo} maxLength={300} placeholder="Fiestas de fin de año" onChange={(e) => setMotivo(e.target.value)} />
      </Field>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </Cajon>
  );
}

export function Horas({ desde, hasta, onDesde, onHasta }: { desde: string; hasta: string; onDesde: (h: string) => void; onHasta: (h: string) => void }) {
  return (
    <div className={s.horas}>
      <Field label="Se va">
        <HoraInput24 value={desde} onChange={onDesde} aria-label="Se va" />
      </Field>
      <Field label="Regresa" hint={hasta === "18:00" ? "18:00 es la salida: ya no regresa" : undefined}>
        <HoraInput24 value={hasta} onChange={onHasta} aria-label="Regresa" />
      </Field>
    </div>
  );
}
