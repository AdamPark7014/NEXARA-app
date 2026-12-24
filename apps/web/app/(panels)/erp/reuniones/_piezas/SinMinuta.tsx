"use client";

import { useState } from "react";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import { Alert, Button, Textarea } from "@/components/base";
import DictadoBoton from "@/components/DictadoBoton";
import Modal from "@/components/ui/Modal";
import { limpiarTranscripcion } from "@/lib/acta-ia";
import { formatApiError } from "@/lib/erp-api";
import { minutaDesdeTexto, type EstadoGrabacion } from "@/lib/grabacion-api";
import { unirDictado } from "@/lib/use-dictado";
import s from "./tablero.module.css";

const PALABRAS_MINIMAS = 15;

/** Una reunión sin minuta: grabarla, o pegar, dictar o subir las notas. Las dos siguen el mismo camino. */
export default function SinMinuta({
  token,
  meetingId,
  puedeGrabar,
  yaPaso,
  onGrabar,
  onEscrita,
}: {
  token: string;
  meetingId: number;
  /** El servidor de voz responde. Sin él se escribe con las notas. */
  puedeGrabar: boolean;
  yaPaso: boolean;
  onGrabar: () => void;
  onEscrita: (e: EstadoGrabacion) => void;
}) {
  const [pegando, setPegando] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const palabras = texto.trim() ? texto.trim().split(/\s+/).length : 0;

  const leerArchivo = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) return setError("El archivo es muy grande. Sube la transcripción en texto (.txt, .vtt o .srt).");
    setError(null);
    setTexto(limpiarTranscripcion(await file.text()));
  };
  const escribir = async () => {
    setEnviando(true);
    setError(null);
    try {
      const r = await minutaDesdeTexto(token, meetingId, texto);
      setPegando(false);
      onEscrita(r);
    } catch (e) {
      setError(formatApiError(e, "No se pudo enviar el texto."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className={s.seccion}>
      <h3 className={s.subtitulo}>{yaPaso ? "Sin minuta" : "La minuta"}</h3>
      <p className={s.pista}>
        {puedeGrabar
          ? "Graba la reunión y al concluir NEXARA escribe la minuta con sus acuerdos. También sirve pegar o dictar tus notas."
          : "Pega, dicta o sube tus notas y NEXARA escribe la minuta con sus acuerdos. Grabar no está disponible por ahora."}
      </p>
      <div className={s.junto}>
        {puedeGrabar ? (
          <Button iconStart={<FiberManualRecordRoundedIcon aria-hidden sx={{ color: "var(--ui-danger)" }} />} onClick={onGrabar}>
            Comenzar a grabar
          </Button>
        ) : null}
        <Button variant={puedeGrabar ? "ghost" : "secondary"} onClick={() => setPegando(true)}>
          Usar mis notas
        </Button>
      </div>
      <Modal
        open={pegando}
        onClose={() => setPegando(false)}
        dirty={Boolean(texto.trim())}
        size="lg"
        title="Escribir la minuta con tus notas"
        description="Pega la transcripción, escribe o dicta. NEXARA la ordena y la revisas antes de repartirla."
        footer={
          <Button variant="primary" loading={enviando} disabled={palabras < PALABRAS_MINIMAS} onClick={() => void escribir()}>
            Escribir la minuta
          </Button>
        }
      >
        <div className={s.campos}>
          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : null}
          <Textarea
            rows={10}
            aria-label="Transcripción o notas de la reunión"
            placeholder="Qué se habló, qué se decidió y a quién le toca qué"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className={s.renglon}>
            <span className={s.junto}>
              <DictadoBoton onTexto={(frase) => setTexto((t) => unirDictado(t, frase))} disabled={enviando} />
              <span className={s.archivo}>
                <Button tabIndex={-1} aria-hidden="true">
                  Subir archivo
                </Button>
                <input
                  type="file"
                  accept=".txt,.vtt,.srt,text/plain"
                  aria-label="Subir transcripción"
                  onChange={(e) => void leerArchivo(e.target.files?.[0])}
                />
              </span>
            </span>
            <span className={s.pista}>
              {palabras < PALABRAS_MINIMAS ? `Escribe al menos ${PALABRAS_MINIMAS} palabras` : `${palabras.toLocaleString("es-MX")} palabras`}
            </span>
          </div>
        </div>
      </Modal>
    </section>
  );
}
