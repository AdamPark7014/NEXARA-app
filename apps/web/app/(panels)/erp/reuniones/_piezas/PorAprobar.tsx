"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { Alert, Button, Checkbox, LinkButton } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { formatApiError } from "@/lib/erp-api";
import {
  acuerdoAMano,
  aprobarMinuta,
  cuerposParaGuardar,
  deshacerAprobacion,
  estadoGrabacion,
  faltaResponsable,
  propuestasDe,
  type GrabacionExistente,
  type Propuesta,
} from "@/lib/grabacion-api";
import { contar } from "@/lib/plural";
import { mismoAsunto } from "@/lib/reuniones-tablero";
import AcuerdoPropuesto from "./AcuerdoPropuesto";
import Escuchar from "./Escuchar";
import type { PersonaDelEquipo } from "./Comunes";
import s from "./tablero.module.css";

const DESHACER_SEG = 10;
/** Lo corregido sin aprobar no se pierde al ver otra reunión. Vive en memoria: recargar vuelve al borrador de la IA. */
const borradores = new Map<string, Propuesta[]>();
const TIPO = { LECCION: "Lección", RIESGO: "Riesgo", ACUERDO: "Acuerdo" } as const;

/** La minuta por aprobar: sus acuerdos, que se corrigen aquí, y «Aprobar y repartir» con 10 segundos para deshacer. */
export default function PorAprobar({
  token,
  meetingId,
  titulo,
  g,
  asunto,
  personas,
  onEstado,
  onRepartida,
  onEditar,
  onVerTodos,
  children,
}: {
  token: string;
  meetingId: number;
  titulo: string;
  g: GrabacionExistente;
  asunto: string | null;
  personas: PersonaDelEquipo[];
  onEstado: (g: GrabacionExistente) => void;
  onRepartida: () => Promise<void> | void;
  onEditar: () => void;
  /** Quita el asunto elegido: el acuerdo que falta es de otro. */
  onVerTodos: () => void;
  /** Lo demás de la reunión: va antes de los botones, que se quedan al pie. */
  children?: ReactNode;
}) {
  const m = g.minuta!;
  const clave = `${meetingId}:${g.minutaAt ?? ""}`;
  const [lista, setLista] = useState<Propuesta[]>(() => borradores.get(clave) ?? propuestasDe(m));
  useEffect(() => void borradores.set(clave, lista), [clave, lista]);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [correo, setCorreo] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cambiar = (i: number, cambio: Partial<Propuesta>) => setLista((prev) => prev.map((p, j) => (j === i ? { ...p, ...cambio } : p)));

  const conIndice = lista.map((p, i) => ({ p, i }));
  const acuerdos = conIndice.filter(({ p }) => p.tipo === "ACUERDO");
  const enLista = acuerdos.filter(({ p }) => p.incluir);
  const visibles = asunto ? enLista.filter(({ p }) => mismoAsunto(p.asunto, asunto)) : enLista;
  const quitados = acuerdos.filter(({ p }) => !p.incluir && p.descripcion.trim());
  const otros = conIndice.filter(({ p }) => p.tipo !== "ACUERDO");
  const incompleto = enLista.find(({ p }) => faltaResponsable(p) || !p.descripcion.trim());
  const pendienteDeRepartir = Boolean(g.repartirAt);

  const aprobar = async () => {
    if (ocupado) return;
    if (incompleto) {
      setError(incompleto.p.descripcion.trim() ? "Falta a quién le toca este acuerdo. Asígnalo o quítalo." : "Hay un acuerdo sin texto. Escríbelo o quítalo.");
      setAbierto(incompleto.i);
      // Con un asunto elegido, el que falta puede estar escondido.
      if (!visibles.includes(incompleto)) onVerTodos();
      return;
    }
    setOcupado(true);
    setError(null);
    setAbierto(null);
    try {
      const r = await aprobarMinuta(token, meetingId, { acuerdos: cuerposParaGuardar(lista), correo });
      if (r.existe) onEstado(r);
    } catch (e) {
      setError(formatApiError(e, "No se pudo aprobar la minuta."));
      // Alguien más la aprobó mientras tanto: se enseña como quedó.
      const r = await estadoGrabacion(token, meetingId).catch(() => null);
      if (r?.existe && (r.acuerdosConfirmadosAt || r.repartirAt)) onEstado(r);
    } finally {
      setOcupado(false);
    }
  };

  if (pendienteDeRepartir)
    return (
      <>
        <Repartiendo token={token} meetingId={meetingId} g={g} onEstado={onEstado} onRepartida={onRepartida} />
        {children}
      </>
    );

  return (
    <>
      <section className={s.seccion} aria-label="Acuerdos">
        <div className={s.renglon}>
          <h3 className={s.subtitulo}>Acuerdos</h3>
          <span className={s.pista}>Cada acuerdo se vuelve actividad de un día</span>
        </div>
        {visibles.length ? (
          <ul className={s.acuerdos}>
            {visibles.map(({ p, i }) => (
              <AcuerdoPropuesto
                key={i}
                p={p}
                personas={personas}
                abierto={abierto === i}
                onAbrir={() => setAbierto(i)}
                onCerrar={() => setAbierto(null)}
                onCambio={(c) => cambiar(i, c)}
              />
            ))}
          </ul>
        ) : (
          <p className={s.pista}>{asunto ? `Nada quedó acordado de ${asunto}.` : "NEXARA no encontró compromisos en la reunión."}</p>
        )}
        <div className={s.junto}>
          <Button
            size="sm"
            variant="ghost"
            iconStart={<AddRoundedIcon aria-hidden />}
            onClick={() => {
              setLista((prev) => [...prev, { ...acuerdoAMano(), asunto }]);
              setAbierto(lista.length);
            }}
          >
            Agregar acuerdo
          </Button>
        </div>
        {quitados.length ? (
          <details className={s.plegable}>
            <summary>{contar(quitados.length, "acuerdo quitado", "acuerdos quitados")}</summary>
            <div className={s.quitados}>
              {quitados.map(({ p, i }) => (
                <div key={i} className={s.renglon}>
                  <span className={s.meta}>{p.descripcion}</span>
                  <LinkButton onClick={() => cambiar(i, { incluir: true })} aria-label={`Regresar: ${p.descripcion}`}>
                    Regresar
                  </LinkButton>
                </div>
              ))}
            </div>
          </details>
        ) : null}
        {otros.length ? (
          <details className={s.plegable}>
            <summary>
              Guardar también lecciones y riesgos · {otros.filter(({ p }) => p.incluir).length} de {otros.length}
            </summary>
            <div className={s.quitados}>
              {otros.map(({ p, i }) => (
                <Checkbox
                  key={i}
                  label={p.descripcion}
                  description={TIPO[p.tipo]}
                  checked={p.incluir}
                  onChange={(e) => cambiar(i, { incluir: e.target.checked })}
                />
              ))}
            </div>
          </details>
        ) : null}
      </section>
      <p className={s.nota}>
        <Ico nombre="eye" />
        <span>
          <strong>La ven:</strong> quienes estuvieron, sus jefes y Dirección. Si fue con un cliente, a él solo le llega el resumen corto y sus acuerdos.
        </span>
      </p>
      <Checkbox label="Mandarles el PDF por correo" checked={correo} onChange={(e) => setCorreo(e.target.checked)} />
      {error ? (
        <Alert tone="danger" role="alert" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      {children}
      <div className={s.sigue}>
        <p className={s.pista}>Nada se reparte hasta que la apruebas. Aprobar se puede deshacer {DESHACER_SEG} segundos.</p>
        <Escuchar
          titulo={titulo}
          m={m}
          acuerdos={enLista.map(({ p }) => ({ descripcion: p.descripcion, quien: personas.find((x) => String(x.id) === p.responsableId)?.nombre ?? null }))}
        />
        <Button iconStart={<Ico nombre="pencil" />} onClick={onEditar}>
          Editar
        </Button>
        <Button variant="primary" data-principal="" iconStart={<CheckRoundedIcon aria-hidden />} loading={ocupado} onClick={() => void aprobar()}>
          Aprobar y repartir
        </Button>
      </div>
    </>
  );
}

/** Los 10 segundos para arrepentirse y, después, cómo salió. */
function Repartiendo({
  token,
  meetingId,
  g,
  onEstado,
  onRepartida,
}: {
  token: string;
  meetingId: number;
  g: GrabacionExistente;
  onEstado: (g: GrabacionExistente) => void;
  onRepartida: () => Promise<void> | void;
}) {
  // La cuenta es de este aparato: con su reloj adelantado o atrasado, la hora del servidor no serviría.
  const [quedan, setQuedan] = useState(DESHACER_SEG);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vueltas = useRef(0);
  const [tardada, setTardada] = useState(false);
  const recibir = useRef({ onEstado, onRepartida });
  recibir.current = { onEstado, onRepartida };

  useEffect(() => {
    if (quedan <= 0) return;
    const t = window.setTimeout(() => setQuedan((q) => q - 1), 1000);
    return () => window.clearTimeout(t);
  }, [quedan]);

  const consultar = useCallback(async () => {
    const r = await estadoGrabacion(token, meetingId).catch(() => null);
    if (!r?.existe) return;
    // Se deshizo desde otro lado, o ya terminó de repartirse.
    if (!r.repartirAt && !r.acuerdosConfirmadosAt) recibir.current.onEstado(r);
    else if (r.acuerdosConfirmadosAt && (r.reparto?.resultado || r.reparto?.incompleto)) {
      recibir.current.onEstado(r);
      await recibir.current.onRepartida();
    }
  }, [token, meetingId]);
  useEffect(() => {
    if (quedan > 0) return;
    const t = window.setInterval(() => {
      vueltas.current += 1;
      if (vueltas.current > 20) setTardada(true);
      void consultar();
    }, 1500);
    return () => window.clearInterval(t);
  }, [quedan, consultar]);

  const deshacer = async () => {
    setOcupado(true);
    try {
      const r = await deshacerAprobacion(token, meetingId);
      if (r.existe) onEstado(r);
    } catch (e) {
      setError(formatApiError(e, "No se pudo deshacer."));
      void consultar();
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <Alert
        tone="success"
        role="status"
        title="Minuta aprobada"
        action={
          quedan > 0 ? (
            <Button size="sm" loading={ocupado} onClick={() => void deshacer()}>
              Deshacer
            </Button>
          ) : undefined
        }
      >
        {quedan > 0
          ? `Se reparte en ${quedan} ${quedan === 1 ? "segundo" : "segundos"}.`
          : tardada
            ? "Sigue repartiéndose. Puedes ver otra cosa: aquí queda cómo salió."
            : "Repartiendo los acuerdos, las actividades y el correo."}
      </Alert>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </>
  );
}
