"use client";

import { useEffect, useState } from "react";
import { Alert, Button, DateInput, Field, SkeletonRows } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { lunesDe } from "@/lib/control-nomina";
import { formatApiError } from "@/lib/erp-api";
import { cuandoFue, hoyMx, nombreDeTipo, pasarSemanaANomina, pesos, porPasarANomina, type PorPasar } from "@/lib/incidencias-rh";
import { contar } from "@/lib/plural";
import s from "./incidencias.module.css";

const domingoDe = (lunes: string) => {
  const d = new Date(`${lunes}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
};

/** Dirección pasa a la nómina lo que RH capturó con monto. Primero ve qué va a entrar y cuánto suma. */
export default function PasarANomina({
  token,
  desde,
  onCerrar,
  onListo,
}: {
  token: string;
  /** El día de la más vieja que espera: abre en su semana. */ desde?: string;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const [semana, setSemana] = useState(() => lunesDe(desde ?? hoyMx()));
  const [filas, setFilas] = useState<PorPasar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setFilas(null);
    setError(null);
    porPasarANomina(token, semana)
      .then((f) => vivo && setFilas(f))
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo leer esa semana.")));
    return () => {
      vivo = false;
    };
  }, [token, semana]);

  const pasar = async () => {
    if (ocupado || !filas?.length) return;
    setOcupado(true);
    setError(null);
    try {
      const r = await pasarSemanaANomina(token, semana);
      toast.success(r.aplicadas ? `${contar(r.aplicadas, "renglón", "renglones")} en la nómina de esa semana.` : "No había nada nuevo que pasar.");
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo pasar a la nómina."));
      setOcupado(false);
    }
  };

  const total = (filas ?? []).reduce((n, f) => n + f.monto, 0);
  return (
    <Modal
      open
      onClose={onCerrar}
      title="Pasar a la nómina"
      description="Préstamos, descuentos y faltas que Recursos Humanos capturó con monto."
      footer={
        <>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={ocupado} disabled={!filas?.length} onClick={() => void pasar()}>
            {filas?.length ? `Pasar ${pesos(total)}` : "Pasar"}
          </Button>
        </>
      }
    >
      <div className={s.campos}>
        <Field label="Semana" hint={`${cuandoFue(semana)} a ${cuandoFue(domingoDe(semana)).toLowerCase()}`}>
          <DateInput value={semana} disabled={ocupado} onChange={(e) => setSemana(lunesDe(e.target.value || hoyMx()))} />
        </Field>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {!filas ? (
          error ? null : (
            <SkeletonRows rows={2} label="Leyendo la semana" />
          )
        ) : filas.length ? (
          <ul className={s.renglones}>
            {filas.map((f) => (
              <li key={f.id}>
                <span className={s.texto}>
                  <b>{f.persona}</b>
                  <span>
                    {nombreDeTipo(f.tipo)} · {f.concepto}
                  </span>
                </span>
                <b>{pesos(f.monto)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.ayuda}>Esa semana no tiene nada por pasar.</p>
        )}
      </div>
    </Modal>
  );
}
