"use client";

import Link from "next/link";
import { useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import { Badge, Button, type Tone } from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { primerNombre } from "@/lib/celebraciones";
import { formatApiError } from "@/lib/erp-api";
import { useUser } from "@/components/UserContext";
import { soloSusTareas } from "@/lib/solo-sus-tareas";
import { AGREEMENT_KIND_LABEL, actividadParaAcuerdo, updateAgreement, updateMyAgreement, type Agreement, type AgreementStatus, type AvisoDeActividad } from "@/lib/meetings-api";
import { claveDia, diaCorto } from "@/lib/reuniones-tablero";
import type { PersonaDelEquipo } from "./Comunes";
import FormAcuerdo from "./FormAcuerdo";
import s from "./tablero.module.css";

/** Cómo va un acuerdo, en una insignia. */
export function estadoDeAcuerdo(a: Agreement): { texto: string; tono: Tone } {
  if (a.tipo !== "ACUERDO") return { texto: AGREEMENT_KIND_LABEL[a.tipo], tono: a.tipo === "RIESGO" ? "warning" : "info" };
  if (a.estado === "CUMPLIDO" || a.cumplidoPorActividad) return { texto: "Cumplido", tono: "success" };
  if (a.estado === "CANCELADO") return { texto: "Cancelado", tono: "neutral" };
  if (a.vencido) return { texto: a.diasVencido === 1 ? "1 día tarde" : `${a.diasVencido} días tarde`, tono: "danger" };
  if (a.estado === "EN_PROCESO") return { texto: "En proceso", tono: "info" };
  return a.activity ? { texto: "Actividad creada", tono: "success" } : { texto: "Pendiente", tono: "neutral" };
}

const abierto = (a: Agreement) => a.tipo === "ACUERDO" && !a.cumplidoPorActividad && (a.estado === "PENDIENTE" || a.estado === "EN_PROCESO");

/** Lo que ya quedó registrado de la reunión: cómo va cada acuerdo y lo que le toca hacer a quien mira. */
export default function AcuerdosGuardados({
  token,
  meetingId,
  acuerdos,
  conduce,
  yo,
  personas,
  onCambio,
}: {
  token: string;
  meetingId: number;
  acuerdos: Agreement[];
  conduce: boolean;
  yo: number;
  personas: PersonaDelEquipo[];
  onCambio: () => Promise<void> | void;
}) {
  const [form, setForm] = useState<{ acuerdo?: Agreement } | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const hacer = async (a: Agreement, fn: () => Promise<unknown>, listo: string) => {
    if (ocupado) return;
    setOcupado(a.id);
    try {
      const { avisoActividad, solicitada } = ((await fn()) ?? {}) as AvisoDeActividad;
      if (avisoActividad && !solicitada) toast.error(avisoActividad);
      else toast.success(avisoActividad ?? listo);
      await onCambio();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo actualizar el acuerdo."));
    } finally {
      setOcupado(null);
    }
  };
  // Lo propio va por su ruta: quien no conduce solo mueve lo suyo.
  const mover = (a: Agreement, estado: AgreementStatus, listo: string) =>
    hacer(a, () => (conduce ? updateAgreement(token, meetingId, a.id, { estado }) : updateMyAgreement(token, a.id, estado)), listo);

  return (
    <section className={s.seccion} aria-label="Acuerdos de la reunión">
      <div className={s.renglon}>
        <h3 className={s.subtitulo}>Acuerdos</h3>
        {conduce ? (
          <Button size="sm" variant="ghost" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setForm({})}>
            Registrar
          </Button>
        ) : null}
      </div>
      {acuerdos.length ? (
        <ul className={s.acuerdos}>
          {acuerdos.map((a) => (
            <RenglonAcuerdo
              key={a.id}
              a={a}
              mueve={conduce || a.responsableId === yo}
              conduce={conduce}
              ocupado={ocupado === a.id}
              onMover={(estado, listo) => void mover(a, estado, listo)}
              onActividad={() => void hacer(a, () => actividadParaAcuerdo(token, meetingId, a.id), "Ya es actividad")}
              onCorregir={() => setForm({ acuerdo: a })}
            />
          ))}
        </ul>
      ) : (
        <p className={s.pista}>No quedó nada registrado de esta reunión.</p>
      )}
      {form ? (
        <FormAcuerdo token={token} meetingId={meetingId} personas={personas} acuerdo={form.acuerdo} onCerrar={() => setForm(null)} onGuardado={onCambio} />
      ) : null}
    </section>
  );
}

/** Un acuerdo guardado. También lo usa la lista de los que siguen abiertos. */
export function RenglonAcuerdo({
  a,
  mueve,
  conduce,
  puedeCrear = conduce,
  ocupado,
  reunion,
  onMover,
  onActividad,
  onCorregir,
}: {
  a: Agreement;
  mueve: boolean;
  conduce: boolean;
  puedeCrear?: boolean;
  ocupado: boolean;
  /** De qué reunión salió y cómo abrirla (fuera de su reunión). */
  reunion?: { texto: string; onAbrir?: () => void };
  onMover: (estado: AgreementStatus, listo: string) => void;
  onActividad: () => void;
  onCorregir?: () => void;
}) {
  const { user } = useUser();
  // Quien solo agrega lo suyo (Lizeth, ventas y finanzas) la solicita a su superior; la API la manda.
  const solicita = soloSusTareas(user) && a.responsableId !== user?.id;
  const estado = estadoDeAcuerdo(a);
  const sigue = abierto(a);
  const crear = puedeCrear && sigue && !a.activity && Boolean(a.responsableId);
  const opciones = sigue && mueve;
  return (
    <li className={s.acuerdo} data-tarde={sigue && a.vencido ? "" : undefined} data-cerrado={a.tipo === "ACUERDO" && !sigue ? "" : undefined}>
      <div className={s.texto}>
        <p className={s.que2}>{a.descripcion}</p>
        <div className={s.quien}>
          {a.responsable ? (
            <>
              <Persona nombre={a.responsable.nombre} avatarUrl={a.responsable.avatarUrl} tam={24} />
              <span>
                {primerNombre(a.responsable.nombre)}
                {a.fechaCompromiso ? ` · ${diaCorto(claveDia(a.fechaCompromiso))}` : ""}
              </span>
            </>
          ) : null}
          {a.activity ? (
            <Link href={`/erp/actividades/${a.activity.id}`} title={a.activity.titulo}>
              {a.activity.anNumber}
            </Link>
          ) : null}
          {reunion ? (
            reunion.onAbrir ? (
              <button type="button" className={s.liga2} onClick={reunion.onAbrir}>
                {reunion.texto}
              </button>
            ) : (
              <span>{reunion.texto}</span>
            )
          ) : null}
        </div>
      </div>
      <div className={s.botones}>
        <Badge tone={estado.tono} dot>
          {estado.texto}
        </Badge>
        {crear ? (
          <Button size="sm" loading={ocupado} onClick={onActividad}>
            {solicita ? "Solicitar actividad" : "Crear actividad"}
          </Button>
        ) : null}
        {opciones || (conduce && onCorregir) ? (
          <Desplegable etiqueta={`Opciones de: ${a.descripcion}`} claseBoton={s.mas} boton={<Ico nombre="more" size={18} />}>
            {(cerrar) => (
              <>
                {opciones ? (
                  <OpcionDeMenu onClick={() => (cerrar(), onMover("CUMPLIDO", "Acuerdo cumplido"))} icono={<Ico nombre="check" />}>
                    Ya se cumplió
                  </OpcionDeMenu>
                ) : null}
                {opciones && a.estado !== "EN_PROCESO" ? (
                  <OpcionDeMenu onClick={() => (cerrar(), onMover("EN_PROCESO", "Quedó en proceso"))} icono={<Ico nombre="clock" />}>
                    Va en proceso
                  </OpcionDeMenu>
                ) : null}
                {conduce && onCorregir ? (
                  <OpcionDeMenu onClick={() => (cerrar(), onCorregir())} icono={<Ico nombre="pencil" />}>
                    Corregir
                  </OpcionDeMenu>
                ) : null}
                {opciones && conduce ? (
                  <OpcionDeMenu onClick={() => (cerrar(), onMover("CANCELADO", "Acuerdo cancelado"))} icono={<Ico nombre="ban" />} peligro>
                    Cancelar el acuerdo
                  </OpcionDeMenu>
                ) : null}
              </>
            )}
          </Desplegable>
        ) : null}
      </div>
    </li>
  );
}
