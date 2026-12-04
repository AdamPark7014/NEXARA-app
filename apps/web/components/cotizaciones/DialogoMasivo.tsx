"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Field, Select, Textarea } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import {
  asignarCotizacion,
  companerosQueCotizan,
  marcarRevisada,
  rechazarCotizacion,
  type CompaneroQueCotiza,
  type CotizacionRow,
} from "@/lib/cotizaciones-api";
import { aptasPara, correrEnSerie, frasePositiva, type AccionMasiva, type ResultadoMasivo } from "@/lib/cotizaciones-masivo";
import { formatApiError } from "@/lib/erp-api";
import s from "./dialogo-masivo.module.css";

const TITULO: Record<AccionMasiva, string> = {
  pasar: "Pasar a un compañero",
  revisar: "Marcar como revisadas",
  descartar: "Descartar borradores",
};

const MIN_MOTIVO = 5;

/**
 * La acción sobre las filas marcadas, en tres pasos: qué va a pasar (y a cuáles no aplica, con el porqué), correr
 * en serie y el resultado (qué sí, qué no y por qué). Las mismas funciones de la API que ya usa cada cotización.
 */
export default function DialogoMasivo({
  accion,
  filas,
  onCerrar,
  onTerminar,
}: {
  accion: AccionMasiva;
  filas: CotizacionRow[];
  onCerrar: () => void;
  /** Al cerrar tras correr: las que sí pasaron, para refrescar la lista y soltar la selección. */
  onTerminar: (hechas: CotizacionRow[]) => void;
}) {
  const { token } = useUser();
  const { aptas, omitidas } = aptasPara(accion, filas);
  const [companeros, setCompaneros] = useState<CompaneroQueCotiza[] | null>(null);
  const [falloCompaneros, setFalloCompaneros] = useState<string | null>(null);
  const [destinatario, setDestinatario] = useState("");
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const [corriendo, setCorriendo] = useState<{ hechas: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<ResultadoMasivo<CotizacionRow> | null>(null);

  useEffect(() => {
    if (accion !== "pasar" || !token) return;
    let vivo = true;
    companerosQueCotizan(token)
      .then((lista) => vivo && setCompaneros(lista))
      .catch((e) => vivo && setFalloCompaneros(formatApiError(e, "No se pudo leer quién puede cotizar")));
    return () => {
      vivo = false;
    };
  }, [accion, token]);

  const motivoLimpio = motivo.trim();
  const puede =
    aptas.length > 0 &&
    !corriendo &&
    !resultado &&
    (accion === "pasar" ? Boolean(destinatario) : accion === "descartar" ? motivoLimpio.length >= MIN_MOTIVO : true);

  async function correr() {
    if (!token || !puede) return;
    setCorriendo({ hechas: 0, total: aptas.length });
    const hacer =
      accion === "pasar"
        ? (f: CotizacionRow) => asignarCotizacion(token, f.id, Number(destinatario), nota)
        : accion === "revisar"
          ? (f: CotizacionRow) => marcarRevisada(token, f.id)
          : (f: CotizacionRow) => rechazarCotizacion(token, f.id, motivoLimpio);
    const r = await correrEnSerie(aptas, hacer, (e) => formatApiError(e, "No se pudo completar"), (hechas, total) => setCorriendo({ hechas, total }));
    setCorriendo(null);
    setResultado(r);
  }

  const cerrar = () => {
    if (corriendo) return;
    if (resultado) onTerminar(resultado.hechas);
    else onCerrar();
  };

  return (
    <Modal
      open
      onClose={cerrar}
      title={TITULO[accion]}
      size="md"
      footer={
        resultado ? (
          <Button variant="primary" onClick={cerrar}>
            Listo
          </Button>
        ) : (
          <>
            <Button variant="tertiary" onClick={cerrar} disabled={Boolean(corriendo)}>
              Cancelar
            </Button>
            <Button
              variant={accion === "descartar" ? "danger" : "primary"}
              loading={Boolean(corriendo)}
              disabled={!puede}
              onClick={() => void correr()}
            >
              {corriendo
                ? `${corriendo.hechas} de ${corriendo.total}…`
                : accion === "pasar"
                  ? aptas.length === 1
                    ? "Pasar"
                    : `Pasar ${aptas.length}`
                  : accion === "revisar"
                    ? "Marcar revisadas"
                    : aptas.length === 1
                      ? "Descartar"
                      : `Descartar ${aptas.length}`}
            </Button>
          </>
        )
      }
    >
      {resultado ? (
        <div className={s.cuerpo} aria-live="polite">
          {resultado.hechas.length ? <Alert tone="success">{frasePositiva(accion, resultado.hechas.length)}</Alert> : null}
          {resultado.fallidas.length ? (
            <Alert tone="danger" role="alert">
              {resultado.fallidas.length === 1 ? "1 no se pudo:" : `${resultado.fallidas.length} no se pudieron:`}
              <ul className={s.lista}>
                {resultado.fallidas.map(({ fila, mensaje }) => (
                  <li key={fila.id}>
                    <b>{fila.folio}</b>: {mensaje}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </div>
      ) : (
        <div className={s.cuerpo}>
          <p className={s.texto}>
            {accion === "pasar"
              ? "Quedan a cargo de tu compañero y le llega el aviso. El folio no cambia: sigue siendo de quien la elaboró."
              : accion === "revisar"
                ? "Quedas registrado como «Revisó» en cada una. Sus siglas entran al folio cuando se envíe."
                : "Quedan descartadas con el motivo que escribas, que se guarda en su historial y le llega a su cadena de mando."}
          </p>

          {accion === "pasar" ? (
            <>
              <Field label="A quién" hint="Solo sale quien puede cotizar.">
                <Select value={destinatario} disabled={!companeros} onChange={(e) => setDestinatario(e.target.value)}>
                  <option value="">{companeros ? "Elige a un compañero…" : falloCompaneros ? "No se pudo cargar" : "Cargando…"}</option>
                  {(companeros ?? []).map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.nombre}
                      {c.puesto ? ` · ${c.puesto}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              {falloCompaneros ? <Alert tone="danger" role="alert">{falloCompaneros}</Alert> : null}
              {companeros?.length === 0 ? <p className={s.texto}>No hay nadie más que pueda cotizar ahora mismo.</p> : null}
              <Field label="Nota" optional hint="Va en el aviso que le llega.">
                <Textarea value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Falta el precio del NVR; revísalo y mándala tú." />
              </Field>
            </>
          ) : null}

          {accion === "descartar" ? (
            <Field label="Motivo" hint={`Al menos ${MIN_MOTIVO} caracteres.`}>
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. El cliente eligió otro proveedor por precio." />
            </Field>
          ) : null}

          <p className={s.cuenta}>
            {aptas.length === 0
              ? "Ninguna de las marcadas admite esta acción."
              : aptas.length === 1
                ? "Se aplica a 1 cotización:"
                : `Se aplica a ${aptas.length} cotizaciones:`}
          </p>
          {aptas.length ? <p className={s.folios}>{aptas.map((f) => f.folio).join(" · ")}</p> : null}
          {omitidas.length ? (
            <Alert tone="warning">
              {omitidas.length === 1 ? "1 se queda fuera:" : `${omitidas.length} se quedan fuera:`}
              <ul className={s.lista}>
                {omitidas.map(({ fila, motivo: porQue }) => (
                  <li key={fila.id}>
                    <b>{fila.folio}</b>: {porQue}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
