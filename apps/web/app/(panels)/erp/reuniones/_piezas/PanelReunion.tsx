"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import { Alert, Badge, Button, LinkButton, SkeletonRows } from "@/components/base";
import Presencia from "@/components/asistente/Presencia";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import Modal from "@/components/ui/Modal";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";
import { formatApiError } from "@/lib/erp-api";
import {
  borrarGrabacion,
  concluirGrabacion,
  enviarMinuta,
  estadoGrabacion,
  minutaParaLeer,
  regenerarMinuta,
  transcripcionGrabacion,
  type EstadoGrabacion,
  type GrabacionExistente,
  type Minuta,
  type MinutaParaLeer,
} from "@/lib/grabacion-api";
import { closeMeeting, downloadMeetingPdf, getMeeting, updateMeeting, type MeetingDetail } from "@/lib/meetings-api";
import { contar } from "@/lib/plural";
import { claveDia, horaCorta, insigniaDeFila, rotuloDia, textoMedio, type Insignia } from "@/lib/reuniones-tablero";
import { duracionLegible } from "@/lib/voz-api";
import EditarMinuta from "../EditarMinuta";
import GrabarReunion from "../GrabarReunion";
import NotasEnVivo from "../NotasEnVivo";
import AcuerdosGuardados from "./AcuerdosGuardados";
import { Gente, Sello, type PersonaDelEquipo } from "./Comunes";
import Convocar from "./Convocar";
import DatosReunion from "./DatosReunion";
import Escuchar from "./Escuchar";
import LoQueSeDijo from "./LoQueSeDijo";
import MinutaCompleta from "./MinutaCompleta";
import PorAprobar from "./PorAprobar";
import SinMinuta from "./SinMinuta";
import type { QueGrabar } from "./useGrabar";
import s from "./tablero.module.css";

const CONSULTA_MS = 4_000;
/** Cuánto se queda dicho «Minuta repartida» a quien vuelve a abrirla. */
const RECIEN_MS = 5 * 60_000;
type Ventana = "editar-reunion" | "completa" | "editar-minuta" | "notas" | { transcripcion: string };

/**
 * Una reunión de cerca (maqueta del 24-12-2026): su minuta con los acuerdos por aprobar, o lo que le falta para
 * tenerla. Los botones salen de `acceso`, lo que la API de verdad le deja hacer a quien mira.
 */
export default function PanelReunion({
  token,
  id,
  hoy,
  version,
  personas,
  grabando,
  onGrabar,
  onCambio,
}: {
  token: string;
  id: number;
  hoy: string;
  /** Cambia cuando la agenda dice que algo de esta reunión se movió. */
  version: string;
  personas: PersonaDelEquipo[];
  /** La reunión que se está grabando en esta pestaña. */
  grabando: number | null;
  onGrabar: (q: QueGrabar) => void;
  onCambio: () => Promise<void> | void;
}) {
  const { user } = useUser();
  const [d, setD] = useState<MeetingDetail | null>(null);
  const [g, setG] = useState<EstadoGrabacion | null>(null);
  const [leer, setLeer] = useState<MinutaParaLeer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asunto, setAsunto] = useState<string | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const viva = useRef(true);
  useEffect(() => {
    viva.current = true;
    return () => {
      viva.current = false;
    };
  }, []);

  const cargar = useCallback(async () => {
    try {
      const reunion = await getMeeting(token, id);
      if (!viva.current) return;
      setD(reunion);
      setError(null);
      // Quien conduce ve el borrador y lo aprueba; los demás, la minuta para leer.
      if (reunion.acceso?.conducir) {
        const r = await estadoGrabacion(token, id).catch((): EstadoGrabacion => ({ disponible: false, existe: false }));
        if (viva.current) setG(r);
      } else {
        const r = await minutaParaLeer(token, id).catch((): MinutaParaLeer => ({ existe: false }));
        if (viva.current) setLeer(r);
      }
    } catch (e) {
      if (viva.current) setError(formatApiError(e, "No se pudo abrir la reunión."));
    }
  }, [token, id]);
  useEffect(() => void cargar(), [cargar, version, grabando]);

  const cambio = useCallback(async () => {
    await Promise.all([cargar(), onCambio()]);
  }, [cargar, onCambio]);

  const existente = g?.existe ? g : null;
  const escribiendo = existente?.estado === "CONCLUYENDO";
  useEffect(() => {
    if (!escribiendo) return;
    const t = window.setInterval(async () => {
      const r = await estadoGrabacion(token, id).catch(() => null);
      if (!r?.existe || !viva.current) return;
      setG(r);
      // Terminó: cambió el título, quedó realizada y ya hay qué aprobar.
      if (r.estado !== "CONCLUYENDO") void cambio();
    }, CONSULTA_MS);
    return () => window.clearInterval(t);
  }, [escribiendo, token, id, cambio]);

  const hacer = async (clave: string, fn: () => Promise<unknown>, falla: string) => {
    if (ocupado) return;
    setOcupado(clave);
    try {
      await fn();
    } catch (e) {
      toast.error(formatApiError(e, falla));
    } finally {
      if (viva.current) setOcupado(null);
    }
  };

  if (error && !d) {
    return (
      <div className={s.panel}>
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      </div>
    );
  }
  if (!d || (!g && !leer)) {
    return (
      <div className={s.panel}>
        <SkeletonRows rows={5} label="Abriendo la reunión" />
      </div>
    );
  }

  const conduce = Boolean(d.acceso?.conducir);
  const cancelada = d.estado === "CANCELADA";
  const enVivo = grabando === id;
  const minuta: Minuta | null = existente ? (existente.estado === "LISTA" ? existente.minuta : null) : leer?.existe ? leer.minuta : null;
  const aprobadaAt = existente?.acuerdosConfirmadosAt ?? (leer?.existe ? leer.acuerdosConfirmadosAt : null);
  const aprobadaPor = existente?.aprobadaPor ?? (leer?.existe ? leer.aprobadaPor : null);
  const porAprobar = Boolean(minuta && !aprobadaAt && !cancelada);
  const dia = claveDia(d.fecha);
  const porVenir = d.estado === "PROGRAMADA" && dia >= hoy;
  const duracion = existente?.duracionMs ? Math.round(existente.duracionMs / 60_000) : d.duracionMin;
  const estado: Insignia = enVivo
    ? { texto: "Grabando", tono: "danger" }
    : minuta && existente?.repartirAt
      ? { texto: "Repartiéndose", tono: "info" }
      : porAprobar
        ? { texto: "Por aprobar", tono: "warning" }
        : insigniaDeFila(d, hoy);

  const pdf = (deAsunto?: string) => void hacer("pdf", () => downloadMeetingPdf(token, id, deAsunto), "No se pudo generar el PDF.");
  const enviar = () =>
    setConfirmar({
      title: "Mandar la minuta por correo",
      message: "Les llega el PDF a quienes estuvieron en la reunión.",
      confirmLabel: "Mandar",
      danger: false,
      fn: () =>
        hacer(
          "enviar",
          async () => {
            const { enviados } = await enviarMinuta(token, id);
            toast.success(`Minuta enviada a ${contar(enviados, "persona")}`);
          },
          "No se pudo enviar la minuta.",
        ),
    });
  const recibir = (r: EstadoGrabacion) => {
    setG(r);
    void onCambio();
  };
  const volverAEscribir = () => void hacer("regenerar", async () => recibir(await regenerarMinuta(token, id)), "No se pudo volver a escribir la minuta.");
  const pedirVolverAEscribir = () =>
    minuta?.editadaAt
      ? setConfirmar({
          title: "Volver a escribir la minuta",
          message: "NEXARA la escribe de nuevo y se pierden las correcciones que se hicieron a mano.",
          confirmLabel: "Volver a escribir",
          fn: volverAEscribir,
        })
      : volverAEscribir();
  const cancelar = () =>
    setConfirmar({
      title: "Cancelar la reunión",
      message: d.asistentes.length
        ? `Les llega el aviso a ${contar(d.asistentes.length, "persona")}. No se puede volver a programar: se convoca otra.`
        : "No se puede volver a programar: se convoca otra.",
      confirmLabel: "Cancelar la reunión",
      cancelLabel: "No, dejarla",
      fn: () =>
        hacer(
          "cancelar",
          async () => {
            await updateMeeting(token, id, { estado: "CANCELADA", avisar: true });
            toast.success("Reunión cancelada");
            await cambio();
          },
          "No se pudo cancelar la reunión.",
        ),
    });
  const realizada = () =>
    void hacer(
      "cerrar",
      async () => {
        await closeMeeting(token, id, d.notas ?? undefined);
        toast.success("Quedó como realizada");
        await cambio();
      },
      "No se pudo cerrar la reunión.",
    );
  const borrar = () =>
    setConfirmar({
      title: "Borrar la grabación",
      message: "Se borran la grabación, su transcripción, las notas y la minuta. Los acuerdos ya guardados se quedan.",
      confirmLabel: "Borrar para siempre",
      fn: () =>
        hacer(
          "borrar",
          async () => {
            await borrarGrabacion(token, id);
            await cambio();
          },
          "No se pudo borrar la grabación.",
        ),
    });
  const verTranscripcion = () =>
    void hacer(
      "transcripcion",
      async () => setVentana({ transcripcion: (await transcripcionGrabacion(token, id)).texto || "Esta reunión no tiene transcripción." }),
      "No se pudo leer la transcripción.",
    );

  const puedeTocar = conduce && !cancelada && !enVivo && !existente?.repartirAt;
  const lineaDos = [
    `${rotuloDia(dia, hoy)}${d.horaInicio ? ` ${horaCorta(d.horaInicio)}` : ""}`,
    duracion ? `${duracion} min` : null,
    textoMedio(d.medio).toLowerCase(),
    minuta?.fuente === "transcripcion" ? "transcrita en nuestro servidor" : minuta ? "escrita con las notas" : null,
  ];

  const aprueba = porAprobar && conduce && Boolean(existente);
  const guardados = (
    <AcuerdosGuardados
      token={token}
      meetingId={id}
      acuerdos={d.acuerdos}
      conduce={conduce && !cancelada}
      yo={Number(user?.id) || 0}
      personas={personas}
      onCambio={cambio}
    />
  );
  const losDatos = <DatosReunion token={token} d={d} onCambio={(c) => setD((x) => (x ? { ...x, ...c } : x))} onRecargar={() => void cargar()} onCorregida={cambio} />;
  // De una por venir es lo que importa; de una que ya pasó, se abre si hace falta.
  const datos = porVenir ? (
    losDatos
  ) : (
    <details className={s.plegable}>
      <summary>Datos de la reunión</summary>
      {losDatos}
    </details>
  );

  return (
    <div className={s.panel}>
      <div className={s.renglon}>
        <span className={s.que}>
          {minuta ? <Presencia talla={28} quieta /> : <Sello medio={d.medio} />}
          <p className={s.rotulo}>{minuta ? (porAprobar ? "Minuta · borrador de NEXARA" : "Minuta") : d.medio === "LLAMADA" ? "Llamada" : "Reunión"}</p>
        </span>
        <span className={s.junto}>
          <Badge tone={estado.tono} dot>
            {estado.texto}
          </Badge>
          {d.medio === "LLAMADA" && !minuta && !d.notas ? null : (
            <Desplegable etiqueta="Más de esta reunión" claseBoton={s.mas} boton={<Ico nombre="more" size={18} />}>
              {(cerrar) => {
                const opcion = (texto: string, icono: Parameters<typeof Ico>[0]["nombre"], fn: () => void, peligro = false) => (
                  <OpcionDeMenu key={texto} icono={<Ico nombre={icono} />} peligro={peligro} onClick={() => (cerrar(), fn())}>
                    {texto}
                  </OpcionDeMenu>
                );
                return (
                  <>
                    {opcion(minuta || d.notas ? "Descargar PDF" : "Descargar la hoja en PDF", "pdf", () => pdf())}
                    {puedeTocar ? opcion("Editar la reunión", "pencil", () => setVentana("editar-reunion")) : null}
                    {conduce && minuta && aprobadaAt ? opcion("Mandar por correo", "send", enviar) : null}
                    {existente && !enVivo && existente.total > 0 ? opcion("Ver la transcripción", "file", verTranscripcion) : null}
                    {existente && existente.totalNotas > 0 && minuta ? opcion("Notas por tramo", "layers", () => setVentana("notas")) : null}
                    {puedeTocar && minuta && !aprobadaAt ? opcion("Volver a escribir la minuta", "clock", pedirVolverAEscribir) : null}
                    {puedeTocar && d.estado === "PROGRAMADA" && !d.enCurso && dia <= hoy ? opcion("Marcar como realizada", "check", realizada) : null}
                    {puedeTocar && d.estado === "PROGRAMADA" && !d.enCurso ? opcion("Cancelar la reunión", "ban", cancelar, true) : null}
                    {puedeTocar && existente && puedeBorrarDefinitivo(user) ? opcion("Borrar la grabación", "x", borrar, true) : null}
                  </>
                );
              }}
            </Desplegable>
          )}
        </span>
      </div>
      <div className={s.encabezado}>
        <div className={s.texto}>
          <h2 className={s.titulo}>{d.titulo}</h2>
          <p className={s.meta}>{lineaDos.filter(Boolean).join(" · ")}</p>
        </div>
        <Gente personas={d.asistentes.flatMap((a) => (a.user ? [a.user] : []))} />
      </div>

      {enVivo ? (
        <GrabarReunion />
      ) : existente?.estado === "GRABANDO" ? (
        <GrabacionAbierta
          g={existente}
          enOtroLado={Boolean(d.enCurso)}
          ocupado={ocupado === "concluir"}
          onSeguir={() => onGrabar({ reunion: { id, titulo: d.titulo, baseMs: existente.duracionMs, baseParte: existente.ultima } })}
          onConcluir={() => void hacer("concluir", async () => recibir(await concluirGrabacion(token, id)), "No se pudo concluir.")}
        />
      ) : escribiendo && existente ? (
        <section className={s.seccion} aria-busy="true">
          <h3 className={s.subtitulo}>Escribiendo la minuta</h3>
          <p className={s.pista} aria-live="polite">
            {existente.pendientes
              ? "Pasando a texto lo último de la grabación."
              : "NEXARA está ordenando los temas y los acuerdos. Suele tardar uno o dos minutos; puedes ver otra cosa y volver."}
          </p>
          <div className={s.avance}>
            <span style={{ width: `${existente.total ? Math.round((existente.listas / existente.total) * 100) : 100}%` }} />
          </div>
        </section>
      ) : existente?.estado === "ERROR" || (existente?.estado === "LISTA" && !minuta) ? (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button size="sm" loading={ocupado === "regenerar"} onClick={volverAEscribir}>
              Volver a intentar
            </Button>
          }
        >
          {existente.error || "No se pudo escribir la minuta."}
        </Alert>
      ) : minuta ? (
        <LoQueSeDijo m={minuta} asunto={asunto} onAsunto={setAsunto} onVerCompleta={() => setVentana("completa")} onPdf={pdf} />
      ) : d.notas ? (
        <section className={s.seccion}>
          <h3 className={s.subtitulo}>Minuta</h3>
          <p className={s.corrido}>{d.notas}</p>
        </section>
      ) : leer?.existe && leer.estado !== "LISTA" ? (
        <p className={s.pista}>
          {leer.estado === "ERROR"
            ? "La minuta no se pudo escribir. Quien conduce la reunión puede volver a intentarlo."
            : leer.estado === "GRABANDO"
              ? "La minuta se escribe al concluir la reunión."
              : "NEXARA está escribiendo la minuta."}
        </p>
      ) : null}

      {existente?.reparto?.resultado && aprobadaAt && (existente.reparto.resultado.errores.length || Date.now() - Date.parse(aprobadaAt) < RECIEN_MS) ? (
        <ComoSalio g={existente} />
      ) : null}
      {existente?.reparto?.incompleto ? (
        <Alert tone="warning" role="status">
          El reparto se cortó a la mitad. Revisa abajo qué acuerdos quedaron y registra los que falten.
        </Alert>
      ) : null}

      {/* Con la minuta por aprobar los acuerdos son los del borrador; después, los guardados. */}
      {aprueba && existente ? (
        <PorAprobar
          key={existente.minutaAt ?? "borrador"}
          token={token}
          meetingId={id}
          titulo={d.titulo}
          g={existente}
          asunto={asunto}
          personas={personas}
          onEstado={recibir}
          onRepartida={cambio}
          onEditar={() => setVentana("editar-minuta")}
          onVerTodos={() => setAsunto(null)}
        >
          {d.acuerdos.length ? guardados : null}
          {datos}
        </PorAprobar>
      ) : (
        <>
          {porAprobar ? <p className={s.pista}>Es un borrador: falta que la apruebe quien conduce la reunión.</p> : null}
          {d.acuerdos.length || (conduce && !cancelada && !porVenir && !enVivo && !escribiendo) ? guardados : null}
          {porVenir ? datos : null}
          {/* Grabar y escribir la minuta: solo quien conduce reuniones. */}
          {conduce && !cancelada && g && !g.existe && d.medio !== "LLAMADA" && !d.enCurso ? (
            <SinMinuta
              token={token}
              meetingId={id}
              puedeGrabar={g.disponible}
              yaPaso={!porVenir}
              onGrabar={() => onGrabar({ reunion: { id, titulo: d.titulo } })}
              onEscrita={recibir}
            />
          ) : null}
          {porVenir ? null : datos}
        </>
      )}

      {minuta && aprobadaAt ? (
        <div className={s.sigue}>
          <p className={s.pista}>
            {aprobadaPor ? `La aprobó ${aprobadaPor.nombre}` : "Aprobada"} el{" "}
            {new Date(aprobadaAt).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          </p>
          <Escuchar
            titulo={d.titulo}
            m={minuta}
            acuerdos={d.acuerdos.filter((a) => a.tipo === "ACUERDO").map((a) => ({ descripcion: a.descripcion, quien: a.responsable?.nombre ?? null }))}
          />
          <Button iconStart={<Ico nombre="pdf" />} loading={ocupado === "pdf"} onClick={() => pdf()}>
            PDF
          </Button>
        </div>
      ) : null}

      {ventana === "editar-reunion" ? <Convocar token={token} personas={personas} reunion={d} onCerrar={() => setVentana(null)} onListo={cambio} /> : null}
      {ventana === "completa" && minuta ? (
        <MinutaCompleta
          titulo={d.titulo}
          m={minuta}
          bajando={ocupado === "pdf"}
          onPdf={pdf}
          onCerrar={() => setVentana(null)}
          onEditar={puedeTocar ? () => setVentana("editar-minuta") : undefined}
        />
      ) : null}
      {ventana === "editar-minuta" && minuta ? (
        <EditarMinuta
          token={token}
          meetingId={id}
          minuta={minuta}
          onCancelar={() => setVentana(null)}
          onGuardada={(r) => {
            setG(r);
            setVentana(null);
          }}
        />
      ) : null}
      {ventana === "notas" && existente ? (
        <Modal open onClose={() => setVentana(null)} size="lg" title="Notas por tramo" description="Lo que NEXARA fue anotando mientras hablaban.">
          <NotasEnVivo notas={existente.notas} grabando={false} />
        </Modal>
      ) : null}
      {ventana && typeof ventana === "object" ? (
        <Modal open onClose={() => setVentana(null)} size="lg" title="Transcripción" description="Se hizo en nuestro servidor; el audio ya se borró.">
          <p className={s.corrido}>{ventana.transcripcion}</p>
        </Modal>
      ) : null}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}

/** La grabación quedó abierta: seguirla donde se quedó o escribir la minuta con lo que hay. */
function GrabacionAbierta({
  g,
  enOtroLado,
  ocupado,
  onSeguir,
  onConcluir,
}: {
  g: GrabacionExistente;
  enOtroLado: boolean;
  ocupado: boolean;
  onSeguir: () => void;
  onConcluir: () => void;
}) {
  if (enOtroLado) {
    return (
      <>
        <p className={s.pista}>Se está grabando ahora. Las notas aparecen conforme hablan y la minuta se escribe al concluir.</p>
        <NotasEnVivo notas={g.notas} grabando />
      </>
    );
  }
  return (
    <section className={s.seccion}>
      <h3 className={s.subtitulo}>La grabación quedó sin concluir</h3>
      <p className={s.pista}>Hay {duracionLegible(g.duracionMs)} grabados. Puedes seguir donde se quedó o escribir la minuta con lo que hay.</p>
      <div className={s.junto}>
        <Button variant="primary" iconStart={<CheckRoundedIcon aria-hidden />} loading={ocupado} onClick={onConcluir}>
          Concluir y escribir la minuta
        </Button>
        <Button iconStart={<FiberManualRecordRoundedIcon aria-hidden sx={{ color: "var(--ui-danger)" }} />} onClick={onSeguir}>
          Seguir grabando
        </Button>
      </div>
      {g.notas.length ? <NotasEnVivo notas={g.notas} grabando={false} /> : null}
    </section>
  );
}

/** Cómo salió «Aprobar y repartir». Se cierra; lo que falló se queda dicho. */
function ComoSalio({ g }: { g: GrabacionExistente }) {
  const [visto, setVisto] = useState(false);
  const r = g.reparto!.resultado!;
  if (visto) return null;
  const partes = [
    contar(r.guardados, "acuerdo guardado", "acuerdos guardados"),
    contar(r.actividades, "actividad creada", "actividades creadas"),
    g.reparto!.correo ? `correo a ${contar(r.enviados, "persona")}` : null,
  ].filter(Boolean);
  return (
    <Alert
      tone={r.errores.length ? "warning" : "success"}
      role="status"
      title={r.errores.length ? "Se repartió, con pendientes" : "Minuta repartida"}
      onDismiss={() => setVisto(true)}
    >
      {partes.join(", ")}.{r.errores.length ? ` No se pudo: ${r.errores.slice(0, 3).join("; ")}.` : ""}
    </Alert>
  );
}
