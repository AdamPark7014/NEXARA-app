"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import DictadoBoton from "@/components/DictadoBoton";
import { Alert, Badge, Button, Field, LinkButton, Textarea, type Tone } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { entregarCierre, type CierreDelSupervisor, type CierresDeDireccion, type PersonaCierre, type ResumenCierre } from "@/lib/supervision-api";
import { contar } from "@/lib/plural";
import { cifrasDelDia, diaDe, enDoce, enOrdenDelCierre, hechasDe, horaDelDia, notaDe } from "@/lib/supervision-plan";
import useAccion from "./useAccion";
import s from "./supervision.module.css";

const BUCKET: Record<string, { label: string; tone: Tone }> = {
  terminada: { label: "Terminada", tone: "success" },
  en_revision: { label: "En revisión", tone: "info" },
  no_cumplida: { label: "No cumplida", tone: "danger" },
  en_curso: { label: "En curso", tone: "warning" },
  sin_empezar: { label: "Sin empezar", tone: "neutral" },
};

export function Cifras({ totales }: { totales: Record<string, number> }) {
  const c = cifrasDelDia(totales);
  return (
    <dl className={s.cifras}>
      <div>
        <dt>Planeado</dt>
        <dd>{c.planeado}</dd>
      </div>
      <div>
        <dt>Hecho</dt>
        <dd>{c.hecho}</dd>
        {c.enRevision ? <span>{c.enRevision} por revisar</span> : null}
      </div>
      <div>
        <dt>Fuera de plan</dt>
        <dd>{c.fuera}</dd>
      </div>
    </dl>
  );
}

function Fila({ p, abierta }: { p: PersonaCierre; abierta: boolean }) {
  const hechas = hechasDe(p);
  const tono = hechas >= p.programadas ? "bien" : p.no_cumplidas ? "mal" : "va";
  const nota = notaDe(p);
  return (
    <li>
      <details open={abierta || undefined}>
        <summary aria-label={`${p.nombre}: ${hechas} de ${p.programadas}${nota ? `. ${nota}` : ""}`}>
          <Persona nombre={p.nombre} avatarUrl={p.avatarUrl} tam={28} />
          <span className={s.barraTexto}>
            <span className={s.barraNombre}>
              <b>{p.nombre}</b>
              <span>{`${hechas} de ${p.programadas}`}</span>
            </span>
            <span className={s.barra} data-tono={tono}>
              <span style={{ width: `${Math.min(100, (hechas / p.programadas) * 100)}%` }} />
            </span>
            {nota ? <span className={s.pista}>{nota}</span> : null}
          </span>
          <Ico nombre="down" size={15} />
        </summary>
        <ul className={s.actividades}>
          {(p.actividades ?? []).map((a) => (
            <li key={a.id}>
              <Link href={`/erp/actividades/${a.id}`}>{a.titulo}</Link>
              <span>
                {a.fuera ? <Badge size="sm">Fuera de plan</Badge> : null}
                <Badge size="sm" dot tone={BUCKET[a.bucket]?.tone ?? "neutral"}>
                  {BUCKET[a.bucket]?.label ?? a.estatus}
                </Badge>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Cuántos caben al lado del plan sin esconder el comentario ni «Entregar a dirección». */
const AL_LADO = 5;

/** Cada quien con su barra; al tocarlo salen sus actividades. Quien no tenía nada va junto en un renglón. */
export function Personas({ personas, abiertas = false, onVerTodas }: { personas: PersonaCierre[]; abiertas?: boolean; onVerTodas?: () => void }) {
  const { con, sin } = enOrdenDelCierre(personas);
  if (!personas.length) return <p className={s.vacio}>No hay gente a cargo ese día.</p>;
  // Uno más no amerita el botón: ocupa lo mismo que mostrarlo.
  const corta = Boolean(onVerTodas) && con.length > AL_LADO + 1;
  const faltaron = sin.filter((p) => p.falta && !p.justificado).length;
  return (
    <>
      {con.length ? null : <p className={s.vacio}>Nadie tiene actividades ese día.</p>}
      <ul className={s.barras}>
        {(corta ? con.slice(0, AL_LADO) : con).map((p) => (
          <Fila key={p.userId} p={p} abierta={abiertas} />
        ))}
        {sin.length ? (
          <li>
            <details>
              <summary>
                <span className={s.barraTexto}>
                  <span className={s.barraNombre}>
                    <b>Sin actividades</b>
                    <span>{sin.length}</span>
                  </span>
                  {faltaron ? <span className={s.pista}>{contar(faltaron, "faltó", "faltaron")}</span> : null}
                </span>
                <Ico nombre="down" size={15} />
              </summary>
              <ul className={s.sinNada}>
                {sin.map((p) => (
                  <li key={p.userId}>
                    <Persona nombre={p.nombre} avatarUrl={p.avatarUrl} tam={24} />
                    <span>{p.nombre}</span>
                    <span className={s.pista}>{notaDe(p) || (p.checo ? "Checó" : "")}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ) : null}
      </ul>
      {corta ? <LinkButton onClick={onVerTodas}>{`Ver a los ${con.length} con actividades`}</LinkButton> : null}
    </>
  );
}

/** El cierre del supervisor: cómo quedó el día, su comentario y «Entregar a dirección». */
export function CierreDelDia({
  token,
  cierre,
  esHoy,
  horaPlan,
  conPersonas = true,
  comentario,
  onComentario,
  onVerTodas,
  onCambio,
}: {
  token: string;
  cierre: CierreDelSupervisor;
  esHoy: boolean;
  horaPlan: string;
  conPersonas?: boolean;
  /** Vive arriba: al cambiar de pestaña no se pierde lo escrito. */
  comentario: string;
  onComentario: (t: string | ((prev: string) => string)) => void;
  /** Al lado del plan la lista va corta; esto abre la pestaña del cierre completa. */
  onVerTodas?: () => void;
  onCambio: () => Promise<void> | void;
}) {
  const { ocupado, error, hacer } = useAccion(onCambio);
  const [corrige, setCorrige] = useState(false);
  const entregado = cierre.cierre;
  useEffect(() => setCorrige(false), [cierre.fecha, entregado?.id]);
  const escribe = cierre.puedeEntregar || (cierre.puedeCorregir && corrige);
  const titulo = esHoy ? "Cierre de hoy" : `Cierre del ${diaDe(cierre.fecha)}`;

  const { checadas = 0, retardos = 0, faltas = 0 } = cierre.totales;
  const sinProgramar = cierre.planVsReal?.sinProgramar ?? 0;
  const asistencia = [
    checadas ? contar(checadas, "checó", "checaron") : "",
    retardos ? contar(retardos, "retardo") : "",
    faltas ? contar(faltas, "falta") : "",
    sinProgramar ? `${contar(sinProgramar, "renglón", "renglones")} del plan sin programar` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const entregar = async () => {
    const r = await hacer("entregar", () => entregarCierre(token, { fecha: cierre.fecha, comentario: comentario.trim() || undefined }), entregado ? "Cierre corregido. Dirección ya lo sabe." : "Cierre entregado a dirección");
    if (r) setCorrige(false);
  };

  return (
    <div className={s.panel} aria-busy={Boolean(ocupado) || undefined}>
      <header className={s.cabeza}>
        <h2 className={s.titulo}>{cierre.soloLectura ? `Tu gente ${esHoy ? "hoy" : `el ${diaDe(cierre.fecha)}`}` : titulo}</h2>
        {cierre.soloLectura ? null : entregado ? (
          <Badge tone="success" dot>
            Entregado{entregado.createdAt ? ` ${horaDelDia(entregado.createdAt)}` : ""}
          </Badge>
        ) : esHoy ? (
          <Badge tone="warning" dot>
            Se entrega {enDoce(cierre.horaCierre)}
          </Badge>
        ) : (
          <Badge tone="warning" dot>
            Sin entregar
          </Badge>
        )}
      </header>
      <Cifras totales={cierre.totales} />
      {asistencia ? <p className={s.pista}>{asistencia}</p> : null}
      {conPersonas ? <Personas personas={cierre.personas} onVerTodas={onVerTodas} /> : null}
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {escribe ? (
        <>
          <div className={s.conDictado}>
            <Field label="Comentario para dirección" optional>
              <Textarea rows={3} maxLength={2000} value={comentario} placeholder="Qué no salió y por qué, y qué pasa a mañana" onChange={(e) => onComentario(e.target.value)} />
            </Field>
            <DictadoBoton disabled={Boolean(ocupado)} onTexto={(t) => onComentario((prev) => [prev.trim(), t.trim()].filter(Boolean).join(" "))} />
          </div>
          <Button className={s.ancho} variant="primary" iconStart={<SendRoundedIcon aria-hidden />} loading={ocupado === "entregar"} onClick={() => void entregar()}>
            {entregado ? "Entregar corregido" : "Entregar a dirección"}
          </Button>
          {corrige ? <LinkButton onClick={() => setCorrige(false)}>Dejarlo como estaba</LinkButton> : null}
        </>
      ) : entregado ? (
        <div className={s.comentario}>
          <p>{entregado.comentario || "Se entregó sin comentario."}</p>
          {cierre.puedeCorregir ? (
            <LinkButton
              onClick={() => {
                onComentario(entregado.comentario ?? "");
                setCorrige(true);
              }}
            >
              Corregir
            </LinkButton>
          ) : null}
        </div>
      ) : null}
      {cierre.soloLectura ? (
        <p className={s.pista}>El cierre a dirección lo entrega el supervisor general.</p>
      ) : esHoy ? (
        <p className={s.pista}>
          Avisos: {enDoce(horaPlan)} a quien no ha mandado su plan; {enDoce(cierre.horaCierre)} si el cierre no se ha entregado.
        </p>
      ) : null}
    </div>
  );
}

/** Lo que ve dirección: los cierres entregados y, mientras no lleguen, cómo va el día. */
export function CierresRecibidos({ datos, esHoy, onVerTodas }: { datos: CierresDeDireccion; esHoy: boolean; onVerTodas?: () => void }) {
  const dia = esHoy ? "hoy" : `el ${diaDe(datos.fecha)}`;
  if (!datos.cierres.length && !datos.pendientes.length) {
    return (
      <div className={s.panel}>
        <h2 className={s.titulo}>Cierre del día</h2>
        <p className={s.vacio}>No hay un supervisor general que lo entregue. Se elige en Usuarios.</p>
      </div>
    );
  }
  return (
    <div className={onVerTodas ? undefined : s.cierres}>
      {datos.cierres.map((c) => (
        <Uno
          key={c.id}
          nombre={c.supervisor?.nombre ?? "Supervisor general"}
          avatarUrl={c.supervisor?.avatarUrl}
          linea={`Entregó su cierre${c.createdAt ? ` a las ${horaDelDia(c.createdAt)}` : ""}`}
          badge={
            <Badge tone="success" dot>
              Entregado
            </Badge>
          }
          resumen={c.resumenJson ?? null}
          comentario={c.comentario || "Sin comentario."}
          onVerTodas={onVerTodas}
        />
      ))}
      {datos.pendientes.map((p) => (
        <Uno
          key={`p-${p.supervisor.id}`}
          nombre={p.supervisor.nombre}
          avatarUrl={p.supervisor.avatarUrl}
          linea={esHoy ? `Así va el día. Lo entrega a las ${enDoce(datos.horaCierre)}` : `No entregó su cierre ${dia}`}
          badge={
            <Badge tone="warning" dot>
              {esHoy ? "En curso" : "Sin entregar"}
            </Badge>
          }
          resumen={p}
          onVerTodas={onVerTodas}
        />
      ))}
    </div>
  );
}

function Uno({
  nombre,
  avatarUrl,
  linea,
  badge,
  resumen,
  comentario,
  onVerTodas,
}: {
  nombre: string;
  avatarUrl?: string | null;
  linea: string;
  badge: ReactNode;
  resumen: ResumenCierre | null;
  comentario?: string;
  onVerTodas?: () => void;
}) {
  return (
    <section className={s.panel} aria-label={`Cierre de ${nombre}`}>
      <header className={s.cabeza}>
        <Persona nombre={nombre} avatarUrl={avatarUrl} tam={36} />
        <div className={s.texto}>
          <h2 className={s.titulo}>{nombre}</h2>
          <p className={s.pista}>{linea}</p>
        </div>
        {badge}
      </header>
      {comentario ? <p className={s.dicho}>{comentario}</p> : null}
      {resumen ? (
        <>
          <Cifras totales={resumen.totales ?? {}} />
          <Personas personas={resumen.personas ?? []} onVerTodas={onVerTodas} />
        </>
      ) : (
        <p className={s.vacio}>Este cierre no trae el detalle por persona.</p>
      )}
    </section>
  );
}
