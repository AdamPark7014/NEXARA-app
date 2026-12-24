"use client";

import { Alert, Field, LinkButton, Segmented, Select, Switch } from "@/components/base";
import { contar } from "@/lib/plural";
import { nombreMicrofono } from "@/lib/microfono";
import { FUENTES_AUDIO, llamadaDisponible } from "@/lib/fuente-audio";
import { useMotor } from "@/components/reuniones/GrabacionProvider";
import { AVISO_MS, SILENCIO_MS } from "@/components/reuniones/useMotorGrabacion";
import NotasEnVivo from "./NotasEnVivo";
import TranscripcionEnVivo from "./TranscripcionEnVivo";
import s from "./_piezas/tablero.module.css";

/**
 * La junta en curso en la pantalla de Reuniones: «Grabando · 12:34», pausa y «Concluir reunión», el
 * texto y las notas que van apareciendo. La grabación no vive aquí sino en el layout de `/erp`
 * (`GrabacionProvider`): salir de esta pantalla no la corta, y la barra de abajo la sigue mostrando.
 */
export default function GrabarReunion() {
  const motor = useMotor();
  if (!motor) return null;
  const {
    sesion,
    estado,
    notas,
    enCola,
    sinRed,
    error,
    concluyendo,
    textos,
    baseTexto,
    grabadora,
    frases,
    dictado,
    vistaPrevia,
    cambiarVistaPrevia,
    escuchar,
    microfonos,
    cambiandoMic,
    cambiarMicrofono,
    fuente,
    cambiarFuente,
    aviso,
    concluir,
    descartar,
  } = motor;

  if (!grabadora.soportado) {
    return <Alert tone="warning">Este navegador no puede grabar audio. Usa Chrome, Edge o Safari actualizados.</Alert>;
  }

  const minutos = Math.floor(grabadora.transcurrido / 60_000);
  const enTexto = estado?.listas ?? 0;
  // Cada parte son 20 s de audio: «6 ya en texto» parecía que solo se grababan esos pedazos (09-11).
  const minutosEnTexto = Math.floor((enTexto * 20) / 60);
  const etiqueta = concluyendo ? "Concluyendo" : grabadora.pausado ? "En pausa" : grabadora.grabando ? "Grabando" : "Detenida";
  const enVivo = grabadora.grabando && !grabadora.pausado && !concluyendo;
  // Con la llamada, el silencio es de la llamada: no se acusa al micrófono.
  const mudo = enVivo && fuente === "mic" && grabadora.silencioMs >= SILENCIO_MS;
  const previaActiva = escuchar && dictado.escuchando;

  // Reloj, pausa y concluir viven en la islita (Adam, 11-12-2026: «quita el panel de arriba»). Aquí solo el audio, el
  // texto y las notas de la reunión en curso.
  return (
    <section className={s.seccion} style={{ gap: 14 }} aria-label="Audio y texto de la grabación">
      <p className={s.pista}>
        {concluyendo
          ? enCola
            ? `Subiendo lo último de la grabación (${contar(enCola, "parte")}).`
            : "Guardando la grabación para escribir la minuta."
          : `${etiqueta} · ${contar(minutos, "minuto grabado", "minutos grabados")}, ${minutosEnTexto} ya en texto. Sigue aunque cambies de módulo, pestaña o aplicación.`}
        {!concluyendo && enCola > 1 ? ` Faltan ${enCola} partes por subir.` : ""}
      </p>

      {grabadora.micCaido ? <Alert tone="warning">El micrófono se desconectó y se está reabriendo. Lo que ya se grabó está a salvo.</Alert> : null}
      {mudo && !grabadora.micCaido ? (
        <Alert tone="warning">No se oye nada con «{nombreMicrofono(grabadora.microfono?.label)}». Elige otro micrófono o revisa que no esté silenciado.</Alert>
      ) : null}
      {sinRed ? (
        <Alert tone="warning">
          Sin conexión con el servidor: {contar(enCola, "parte espera", "partes esperan")} y se {enCola === 1 ? "sube sola" : "suben solas"} al volver la red.
          No cierres esta pestaña.
        </Alert>
      ) : null}
      {grabadora.transcurrido >= AVISO_MS && !concluyendo ? (
        <Alert tone="warning">Faltan menos de 10 minutos para el máximo de 3 horas. Al llegar, la reunión se concluye sola.</Alert>
      ) : null}
      {error || grabadora.error ? (
        <Alert tone="danger" role="alert">
          {grabadora.error ?? error}
        </Alert>
      ) : null}
      {aviso ? <Alert tone="info">{aviso}</Alert> : null}

      {grabadora.grabando || textos.length ? (
        <TranscripcionEnVivo
          textos={textos}
          base={baseTexto}
          frases={frases}
          parcial={dictado.parcial}
          vistaPrevia={previaActiva}
          pendientes={(estado?.pendientes ?? 0) + enCola}
        />
      ) : null}

      <NotasEnVivo notas={notas} grabando={grabadora.grabando && !concluyendo} />

      {!concluyendo ? (
        <details className={s.plegable}>
          <summary>Micrófono y ajustes</summary>
          <div className={s.campos}>
            {grabadora.grabando && llamadaDisponible() ? (
              <Field
                label="Qué se graba"
                hint={
                  fuente === "llamada"
                    ? "El audio de la pestaña o pantalla que compartiste. Tu micrófono no entra."
                    : fuente === "ambos"
                      ? "Tu micrófono y el audio de la llamada, juntos."
                      : undefined
                }
              >
                <Segmented
                  items={FUENTES_AUDIO.map((f) => ({ id: f.valor, label: f.etiqueta }))}
                  value={fuente}
                  onChange={(f) => {
                    if (!cambiandoMic) void cambiarFuente(f);
                  }}
                  ariaLabel="Qué se graba"
                />
              </Field>
            ) : null}
            {grabadora.grabando && microfonos.length && fuente !== "llamada" ? (
              <Field label="Micrófono">
                <Select
                  value={grabadora.microfono?.deviceId ?? ""}
                  disabled={cambiandoMic}
                  onChange={(e) => void cambiarMicrofono(e.target.value)}
                  aria-invalid={mudo || undefined}
                >
                  {!microfonos.some((m) => m.deviceId === grabadora.microfono?.deviceId) ? (
                    <option value={grabadora.microfono?.deviceId ?? ""}>{nombreMicrofono(grabadora.microfono?.label)}</option>
                  ) : null}
                  {microfonos.map((m) => (
                    <option key={m.deviceId} value={m.deviceId}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            {dictado.soportado ? (
              <Switch
                label="Ver el texto al momento, con el reconocimiento de voz del navegador"
                checked={vistaPrevia}
                onChange={(e) => cambiarVistaPrevia(e.target.checked)}
              />
            ) : null}
            <p className={s.pista}>La minuta se hace con el texto de nuestro servidor. El audio se borra en cuanto se transcribe.</p>
          </div>
        </details>
      ) : null}
      {!concluyendo ? (
        <span>
          <LinkButton onClick={descartar}>Detener sin concluir</LinkButton>
        </span>
      ) : null}
    </section>
  );
}
