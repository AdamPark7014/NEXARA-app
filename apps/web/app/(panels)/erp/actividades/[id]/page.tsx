"use client";

// Detalle de la actividad. Vivía en /ops/activities/[id] y Core la reexportaba;
// ahora vive aquí, que es la única superficie alcanzable. La cabecera (folio, estado,
// pasos, pestañas y datos clave) la pinta `ActivityDetailShell`; aquí va el contenido.

import Corregir from "@/components/correcciones/Corregir";
import PreguntaProyecto from "@/components/costos/PreguntaProyecto";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { buildApiUrl } from "@/lib/api-base";
import { formatDateTime } from "@/components/detail/DetailFrame";
import EquipoEvidencias, { Visor, type Foto } from "@/components/ops/EquipoEvidencias";
import EvidenciaPorCampos from "@/components/ops/EvidenciaPorCampos";
import { obtenerCamposEvidencia, puedeSubirFotoDePunto, type CampoEvidencia } from "@/lib/evidencia-campos";
import HerramientasChecklist from "@/components/ops/HerramientasChecklist";
import VehiculoDeActividad from "@/components/vehiculos/VehiculoDeActividad";
import AsignarAActividad from "@/components/asignar/AsignarAActividad";
import CotizacionDeActividad, { type CotizacionLigada } from "@/components/erp/CotizacionDeActividad";
import ArchivosDeActividad from "@/components/erp/ArchivosDeActividad";
import ResumenActividad from "@/components/erp/actividad/ResumenActividad";
import ComoSeHace, { type LigadoItem } from "@/components/erp/actividad/ComoSeHace";
import DatosDeEquipos from "@/components/erp/actividad/DatosDeEquipos";
import RevisionConIA from "@/components/erp/RevisionConIA";
import CotizacionAbiertaTarjeta from "@/components/erp/CotizacionAbiertaTarjeta";
import ActivityIssuesPanel from "@/components/ops/ActivityIssuesPanel";
import ActivitySuperiorActions from "@/components/ops/ActivitySuperiorActions";
import AvisoIncumplimiento from "@/components/ops/AvisoIncumplimiento";
import { quienMira, useActivityDetail } from "@/components/ops/ActivityDetailShell";
import { useUser } from "@/components/UserContext";
import { enlaceSiPuede, resolveV2RoleKey } from "@/lib/user-access";
import { formatosVisibles, puedeVerFormatos } from "@/lib/formatos-actividad";
import { getMissingEvidence, parseApiErrorWithEvidence } from "@/lib/parse-missing-evidence";
import { formatApiError } from "@/lib/erp-api";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";
import { puedeEditarActividad } from "@/lib/actividad-edicion";
import { obtenerTiposActividad, type CatalogoTipos } from "@/lib/tipos-actividad";
import SistemaCampo from "@/components/ops/SistemaCampo";
import { sistemaParaGuardar, validarSistema } from "@/lib/sistemas-actividad";
import { deleteActivity } from "@/lib/ops-activities-api";
import { evidenceStepsForKind, textosDeInicioYCierre } from "@/lib/evidence-flow-helpers";
import { pasoDeFotoHecho, resolveAssetUrl } from "@/lib/evidence-display";
import PrioritySemaforo from "@/components/ops/PrioritySemaforo";
import { SesionPropia } from "@/components/pizarra/SesionActividad";
import { normalizarPrioridad } from "@/lib/actividad-tiempos";
import { fechasCambiadas, fechasParaEditar } from "@/lib/campo-fecha";
import { conVersion, elegirVersion, leerConflicto, versionDe, type ConflictoEdicion } from "@/lib/edicion-simultanea";
import AvisoEdicionSimultanea from "@/app/(panels)/erp/proyectos/_componentes/AvisoEdicionSimultanea";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DateInput,
  EvidenceGallery,
  EvidenceSlot,
  Field,
  FieldGrid,
  Input,
  Progress,
  RecordSection,
  Select,
  Textarea,
} from "@/components/base";
import { IcoCamara, IcoDocumento, IcoFormulario, ProtectedEvidencePhoto, type MenuAction } from "@/components/ops/_piezas";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import LibraryAddCheckOutlinedIcon from "@mui/icons-material/LibraryAddCheckOutlined";
import s from "./detalle.module.css";

const STATUSES = [
  "Pendiente",
  "Asignada",
  "En Proceso",
  "Por Validar",
  "Finalizada",
  "Rechazada",
  "Cancelada",
];

function flowStepForStatus(estatus: string): string {
  if (/cancel/i.test(estatus)) return "Cancelada";
  if (/rechaz/i.test(estatus)) return "Rechazada";
  if (/finaliz|complet/i.test(estatus)) return "Finalizada";
  if (/validar|validaci/i.test(estatus)) return "Por Validar";
  if (/proceso|curso/i.test(estatus)) return "En Proceso";
  if (/asignad/i.test(estatus)) return "Asignada";
  return "Pendiente";
}

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> ?? {}) },
  });
  if (!res.ok) {
    const raw = await res.text().catch(() => `HTTP ${res.status}`);
    // El cuerpo queda en el error: el 409 de edición simultánea trae `codigo` y `actual` (lib/edicion-simultanea.ts).
    throw Object.assign(parseApiErrorWithEvidence(raw, res.status), { cuerpo: raw });
  }
  if (res.status === 204) return null;
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

type EditForm = {
  estatus: string;
  prioridad: string;
  descripcion: string;
  indicaciones: string;
  fechaInicio: string;
  fechaEntregaEsperada: string;
  fechaFinalizacion: string;
  /** Tipo de los 28 (19-12, F6): se puede corregir al editar; vacío = el que tiene. */
  tipoClave: string;
  /** «Sistema» del trabajo (20-12): el de la lista u «Otro: texto»; vacío = ninguno. */
  sistema: string;
};

function hora(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
}

export default function ActivityDetailPage() {
  const { activity, error, reload, id, hrefs, core, actionsSlot } = useActivityDetail();
  const { user } = useUser();
  const router = useRouter();
  // Quien mira sin participar no ve «Evidencias del equipo» (el servidor responde 403).
  const [sinEquipo, setSinEquipo] = useState(false);
  const marcarSinEquipo = useCallback(() => setSinEquipo(true), []);
  const token = user?.token ?? "";
  const puedeEliminar = puedeBorrarDefinitivo(user);
  const v2 = resolveV2RoleKey(user);

  // Editar va con el permiso que exige el PATCH (activities.manage), no con el rol: antes ing_campo veía
  // «Editar» y el guardado daba 403. El responsable sigue ejecutando con «Iniciar»/«Terminar».
  const canEdit = puedeEditarActividad(user);

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EditForm>({
    estatus: "",
    prioridad: "",
    descripcion: "",
    indicaciones: "",
    fechaInicio: "",
    fechaEntregaEsperada: "",
    fechaFinalizacion: "",
    tipoClave: "",
    sistema: "",
  });
  const [catalogo, setCatalogo] = useState<CatalogoTipos | null>(null);
  // «Sistema» (20-12): se pregunta al editar si el tipo lo pide o si la actividad ya trae uno.
  const pideSistemaAlEditar =
    Boolean(form.sistema) ||
    Boolean(activity?.sistema) ||
    Boolean(catalogo?.tipos.find((t) => t.clave === form.tipoClave)?.pideSistema);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  // Otra persona guardó la actividad mientras se editaba: lo escrito se queda y se avisa (edición simultánea).
  const [conflicto, setConflicto] = useState<ConflictoEdicion | null>(null);
  const [missingEvidence, setMissingEvidence] = useState<string[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmState | null>(null);
  const [visor, setVisor] = useState<number | null>(null);
  /** Cambia al asignar algo desde aquí: el bloque del vehículo se vuelve a leer. */
  const [asignados, setAsignados] = useState(0);
  const [camposEvidenciaFicha, setCamposEvidenciaFicha] = useState<CampoEvidencia[] | null>(null);

  useEffect(() => {
    if (!token || !activity?.id) return;
    let vivo = true;
    void obtenerCamposEvidencia(token, activity.id)
      .then((rows) => {
        if (vivo) setCamposEvidenciaFicha(rows);
      })
      .catch(() => {
        if (vivo) setCamposEvidenciaFicha([]);
      });
    return () => {
      vivo = false;
    };
  }, [token, activity?.id]);

  const openEdit = useCallback(() => {
    if (!activity) return;
    setForm({
      estatus: flowStepForStatus(activity.estatus ?? "Pendiente"),
      prioridad: activity.prioridad ? normalizarPrioridad(activity.prioridad) : "MEDIA",
      descripcion: activity.descripcion ?? "",
      indicaciones: activity.indicaciones ?? "",
      // En la hora de quien edita: recortar el instante del API metía la hora universal.
      ...fechasParaEditar(activity),
      tipoClave: (activity as { tipoClave?: string | null }).tipoClave ?? "",
      sistema: activity.sistema ?? "",
    });
    if (!catalogo && token) obtenerTiposActividad(token).then(setCatalogo).catch(() => setCatalogo(null));
    setSaveErr(null);
    setMissingEvidence(null);
    setConflicto(null);
    setEditing(true);
  }, [activity, catalogo, token]);

  const pedirEliminar = useCallback(() => {
    if (!activity || !puedeEliminar) return;
    const folio = activity.anNumber?.trim() || "esta actividad";
    setConfirmDelete({
      title: "Eliminar actividad",
      message: `¿Eliminar ${folio}? Deja de verse en la pizarra, en Mi equipo, en las listas y en las búsquedas.`,
      confirmLabel: "Eliminar actividad",
      danger: true,
      fn: async () => {
        try {
          await deleteActivity(token, activity.id);
          router.push(hrefs.back);
        } catch (e) {
          setSaveErr(formatApiError(e, "No se pudo eliminar la actividad"));
        }
      },
    });
  }, [activity, puedeEliminar, token, router, hrefs.back]);

  /** `versionForzada` es solo de «Guardar de todos modos»: la versión nueva (o `null`) en lugar de la que se cargó. */
  const saveEdit = useCallback(async (versionForzada?: string | null) => {
    if (!token || !id) return;
    const errorSistema = validarSistema(form.sistema);
    if (errorSistema) {
      setSaveErr(errorSistema);
      return;
    }
    setSaving(true);
    setSaveErr(null);
    setMissingEvidence(null);
    setConflicto(null);
    try {
      const payload: Record<string, string | null> = {
        estatus: form.estatus,
        prioridad: form.prioridad || null,
        descripcion: form.descripcion || null,
        indicaciones: form.indicaciones || null,
      };
      // Las fechas solo se mandan si se cambiaron. La entrega es un parámetro que solo ajusta un
      // superior (y en la autoasignación la fija el sistema): reenviarla igual la daría por
      // cambiada; y un inicio reenviado se volvía a validar contra la ventana de «desde ayer».
      Object.assign(payload, fechasCambiadas(form, activity ?? {}));
      // El tipo solo va si se cambió: la API recalcula clase, subtipo y lo que pide la evidencia.
      const tipoAntes = (activity as { tipoClave?: string | null } | null)?.tipoClave ?? "";
      if (form.tipoClave && form.tipoClave !== tipoAntes) payload.tipoClave = form.tipoClave;
      // El sistema solo va si se cambió; vacío lo quita.
      const sistemaNuevo = sistemaParaGuardar(form.sistema) ?? null;
      if (sistemaNuevo !== (activity?.sistema ?? null)) payload.sistema = sistemaNuevo;
      // Con la versión que se cargó, la API avisa si alguien más cambió la actividad mientras se editaba.
      const cuerpo = conVersion(payload, elegirVersion(versionDe(activity), versionForzada));
      await apiFetch(`activities/${id}`, token, { method: "PATCH", body: JSON.stringify(cuerpo) });
      setEditing(false);
      reload();
    } catch (e) {
      const choque = leerConflicto(e);
      if (choque) {
        // El formulario se queda como está: nada de lo escrito se pierde.
        setConflicto(choque);
        return;
      }
      const missing = getMissingEvidence(e);
      if (missing) {
        setMissingEvidence(missing);
        setSaveErr("No se puede terminar todavía: faltan evidencias.");
        return;
      }
      setSaveErr(formatApiError(e, "No se pudieron guardar los cambios. Intenta de nuevo."));
    } finally {
      setSaving(false);
    }
  }, [token, id, form, reload, activity]);

  /** «Ver lo nuevo», ya confirmado: se lee la actividad otra vez y se cierra el formulario, soltando lo escrito. */
  const verLoNuevo = useCallback(async () => {
    await reload();
    setConflicto(null);
    setEditing(false);
  }, [reload]);

  // La ficha (shell) ya pinta la carga y el error cuando la actividad no llegó.
  if (!activity) return null;

  const branch = [activity.branchName, activity.branchCity, activity.branchState].filter(Boolean).join(" · ");
  const { miFila, despacho, soyResponsable, mostrarIniciar } = quienMira(activity, user, core);
  const puedeSubirPuntos = puedeSubirFotoDePunto({
    userId: user?.id,
    responsableId: activity.responsable?.id,
    assignmentCharge: activity.assignmentCharge,
    asignados: (activity.assignees ?? []).map((m) => ({
      userId: m.userId ?? m.user?.id,
      rol: m.rol,
      retirado: Boolean(m.retiradoAt),
    })),
  });

  /* Galería: la evidencia del flujo (la del responsable o la primera que llegó). */
  const ev = activity.activityEvidence ?? null;
  const textos = textosDeInicioYCierre(activity.coreKind);
  const pasos = evidenceStepsForKind(activity.coreKind).filter((p) => p !== "COMPLETED");
  const devueltos = new Set([...(ev?.rejectedSteps ?? []), ...(ev?.rejectedStep ? [ev.rejectedStep] : [])]);
  const aprobada = ev?.reviewStatus === "APPROVED";
  const fotos: Foto[] = [];
  if (ev?.entryPhotoUrl) {
    fotos.push({ url: ev.entryPhotoUrl, titulo: textos.inicio.nombre, at: ev.entryPhotoUploadedAt, lat: num(ev.entryLatitude), lng: num(ev.entryLongitude) });
  }
  (ev?.evidencePhotos ?? []).forEach((url, i) => {
    fotos.push({ url, titulo: `Foto en sitio ${i + 1}`, at: ev?.evidencePhotosUploadedAt });
  });
  if (ev?.exitPhotoUrl) {
    fotos.push({ url: ev.exitPhotoUrl, titulo: textos.cierre.nombre, at: ev.exitPhotoUploadedAt, lat: num(ev.exitLatitude), lng: num(ev.exitLongitude) });
  }
  const hecho: Record<string, boolean> = {
    ENTRY_PHOTO: pasoDeFotoHecho(ev?.entryPhotoUrl, ev?.entryPhotoUploadedAt),
    EVIDENCE_PHOTOS: (ev?.evidencePhotos?.length ?? 0) > 0,
    SERVICE_SHEET_PDF: Boolean(ev?.serviceSheetPdfUrl),
    SERVICE_SHEET_DATA: Boolean(ev?.serviceSheetData),
    EXIT_PHOTO: pasoDeFotoHecho(ev?.exitPhotoUrl, ev?.exitPhotoUploadedAt),
  };
  const pasosHechos = pasos.filter((p) => hecho[p]).length;
  const faltan = pasos.length - pasosHechos;
  const bandera = (paso: string) =>
    devueltos.has(paso) ? (
      <Badge tone="danger" size="sm">
        Devuelta
      </Badge>
    ) : aprobada ? (
      <Badge tone="success" size="sm">
        Validada
      </Badge>
    ) : undefined;
  const pie = (titulo: string, at?: string | null, gps?: boolean) =>
    [titulo, hora(at), gps ? "GPS ✓" : null].filter(Boolean).join(" · ");
  const indiceDe = (url: string) => fotos.findIndex((f) => f.url === url);

  const piezasGaleria = pasos.flatMap((paso) => {
    if (paso === "ENTRY_PHOTO" || paso === "EXIT_PHOTO") {
      const entrada = paso === "ENTRY_PHOTO";
      const url = entrada ? ev?.entryPhotoUrl : ev?.exitPhotoUrl;
      const nombre = entrada ? textos.inicio.nombre : textos.cierre.nombre;
      if (!url) {
        // De escritorio empieza y termina con un botón: el paso está hecho y no hay foto que esperar.
        if (!hecho[paso]) return [<EvidenceSlot key={paso} label={nombre} required />];
        const corto = entrada ? textos.inicio.corto : textos.cierre.corto;
        return [<EvidenceSlot key={paso} label={`${pie(corto, entrada ? ev?.entryPhotoUploadedAt : ev?.exitPhotoUploadedAt)} · sin foto`} badge={null} />];
      }
      const gps = entrada ? ev?.entryLatitude != null && ev?.entryLongitude != null : ev?.exitLatitude != null && ev?.exitLongitude != null;
      return [
        <ProtectedEvidencePhoto
          key={paso}
          url={url}
          alt={nombre}
          caption={pie(nombre, entrada ? ev?.entryPhotoUploadedAt : ev?.exitPhotoUploadedAt, gps)}
          flag={bandera(paso)}
          onClick={() => setVisor(indiceDe(url))}
        />,
      ];
    }
    if (paso === "EVIDENCE_PHOTOS") {
      const lista = ev?.evidencePhotos ?? [];
      if (lista.length === 0) return [<EvidenceSlot key={paso} label="Fotos en sitio" required />];
      return lista.map((url, i) => (
        <ProtectedEvidencePhoto
          key={`${paso}-${i}`}
          url={url}
          alt={`Foto en sitio ${i + 1}`}
          caption={pie(`Foto en sitio ${i + 1}`, ev?.evidencePhotosUploadedAt)}
          flag={bandera(paso)}
          onClick={() => setVisor(indiceDe(url))}
        />
      ));
    }
    if (paso === "SERVICE_SHEET_PDF") {
      return [
        ev?.serviceSheetPdfUrl ? (
          <EvidenceSlot
            key={paso}
            icon={<IcoDocumento />}
            label="Hoja de servicio (PDF)"
            badge={bandera(paso) ?? <Badge tone="success" size="sm">Subida</Badge>}
            onClick={() => window.open(resolveAssetUrl(ev.serviceSheetPdfUrl), "_blank", "noopener")}
          />
        ) : (
          <EvidenceSlot key={paso} icon={<IcoDocumento />} label="Hoja de servicio (PDF)" required />
        ),
      ];
    }
    return [
      <EvidenceSlot
        key={paso}
        icon={<IcoFormulario />}
        label="Formulario"
        required={!hecho.SERVICE_SHEET_DATA}
        badge={hecho.SERVICE_SHEET_DATA ? bandera(paso) ?? <Badge tone="success" size="sm">Llenado</Badge> : undefined}
      />,
    ];
  });

  const menu: MenuAction[] = editing
    ? []
    : [
        ...(formatosVisibles() && puedeVerFormatos(v2, user)
          ? [
              {
                id: "formato",
                label: "Guardar como formato",
                icon: <LibraryAddCheckOutlinedIcon fontSize="inherit" />,
                onSelect: () => router.push(`/erp/actividades/formatos?desde=${activity.id}`),
              },
            ]
          : []),
        ...(puedeEliminar
          ? [
              {
                id: "eliminar",
                label: "Eliminar actividad",
                danger: true,
                icon: <DeleteOutlineIcon fontSize="inherit" />,
                onSelect: pedirEliminar,
              },
            ]
          : []),
      ];

  return (
    <>
      <ActivitySuperiorActions
        activityId={activity.id}
        token={token}
        onDone={reload}
        actionsTarget={actionsSlot}
        menuItems={menu}
        extra={
          !editing ? (
            <>
              <Corregir modulo="actividad" registro={activity.id} version={activity.estatus} tamano="md" onHecho={reload} />
              {canEdit ? (
                <Button variant="secondary" onClick={openEdit} iconStart={<EditOutlinedIcon fontSize="inherit" />}>
                  Editar
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      {error ? (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button size="sm" variant="tertiary" onClick={reload}>
              Reintentar
            </Button>
          }
        >
          No se pudo actualizar: {error}
        </Alert>
      ) : null}
      {saveErr && !editing ? (
        <Alert tone="danger" role="alert" onDismiss={() => setSaveErr(null)}>
          {saveErr}
        </Alert>
      ) : null}
      {mostrarIniciar ? (
        <Alert tone="brand" title="Te asignaron esta actividad">
          Pulsa «Iniciar actividad» en la cabecera: queda registrada tu hora real de inicio.
        </Alert>
      ) : null}
      {/* Ya la inicié: mi reloj corre (Pausar) o está detenido (En pausa · Reanudar). */}
      {token && miFila && !mostrarIniciar ? (
        <SesionPropia
          token={token}
          activityId={activity.id}
          actividad={{ ...miFila, despachador: despacho && miFila.rol === "LEAD", estatus: activity.estatus }}
          miId={user?.id}
          onDone={reload}
        />
      ) : null}
      {/cancel/i.test(activity.estatus) && (activity.cancelReason || activity.cancelledAt) ? (
        <Alert
          tone="danger"
          role="status"
          title={`Cancelada${activity.cancelledBy?.nombre ? ` por ${activity.cancelledBy.nombre}` : ""}${
            activity.cancelledAt ? ` · ${formatDateTime(activity.cancelledAt)}` : ""
          }`}
        >
          {activity.cancelReason ? `Motivo: ${activity.cancelReason}` : null}
        </Alert>
      ) : null}
      {activity.incumplimiento ? <AvisoIncumplimiento estatus={activity.estatus} inc={activity.incumplimiento} /> : null}
      {missingEvidence && missingEvidence.length > 0 ? (
        <Alert
          tone="warning"
          title="Faltan evidencias para marcar la actividad como terminada"
          onDismiss={() => setMissingEvidence(null)}
          action={
            <ButtonLink href={hrefs.evidences} size="sm" variant="primary" iconStart={<IcoCamara />}>
              Subir evidencias
            </ButtonLink>
          }
        >
          <ul className={s.lista}>
            {missingEvidence.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {/* Comercial va con cotización; administrativa tampoco liga proyecto. */}
      {["comercial", "administrativa"].includes(String(activity.coreKind ?? "").toLowerCase()) ? null : <PreguntaProyecto activityId={activity.id} />}

      <ResumenActividad
        activity={{
          ...activity,
          cotizacion: (activity as { cotizacion?: CotizacionLigada | null }).cotizacion ?? null,
        }}
        token={token}
        activityId={activity.id}
        camposEvidencia={camposEvidenciaFicha}
        enlace={(href) => enlaceSiPuede(user, href)}
      />

      <ComoSeHace
        activityId={activity.id}
        token={token}
        indicaciones={activity.indicaciones}
        camposEvidencia={camposEvidenciaFicha}
        ligados={(() => {
          const items: LigadoItem[] = [];
          const cot = (activity as { cotizacion?: CotizacionLigada | null }).cotizacion;
          if (cot?.id) {
            items.push({
              id: `cot-${cot.id}`,
              etiqueta: "Cotización",
              texto: cot.quoteNumber,
              href: enlaceSiPuede(user, `/erp/cotizaciones/${cot.id}`),
            });
          }
          if (activity.project?.id) {
            items.push({
              id: `proy-${activity.project.id}`,
              etiqueta: "Proyecto",
              texto: activity.project.title,
              href: enlaceSiPuede(user, `/erp/proyectos/${activity.project.id}`),
            });
          }
          return items;
        })()}
      />

      <RecordSection
        title="Evidencias"
        subtitle={
          pasos.length === 0
            ? "Esta actividad no pide evidencia por pasos."
            : faltan === 0
              ? `${pasosHechos} de ${pasos.length} pasos · completas`
              : `${pasosHechos} de ${pasos.length} pasos · faltan ${faltan} obligatorio${faltan === 1 ? "" : "s"} para mandar a revisión`
        }
        end={
          pasos.length ? (
            <div className={s.galeriaFin}>
              <Progress value={pasosHechos} max={pasos.length} ariaLabel="Avance de evidencias" />
              <ButtonLink href={hrefs.evidences} size="sm" variant="tertiary">
                Ver todo
              </ButtonLink>
            </div>
          ) : null
        }
      >
        {pasos.length ? (
          // Sin tarjeta sola en el último renglón: 4 → 4 columnas, 2 → 2 (capataz 19-12).
          <EvidenceGallery cols={piezasGaleria.length === 4 ? 4 : piezasGaleria.length === 2 ? 2 : 3}>{piezasGaleria}</EvidenceGallery>
        ) : null}
      </RecordSection>

      {editing ? (
        <RecordSection title="Editar actividad" subtitle={`${activity.client?.name ?? "Sin cliente"} · ${branch || activity.branchAddress || "Sin sucursal"}`}>
          <div className={s.edicion}>
            <FieldGrid>
              {catalogo?.tipos.length ? (
                <Field label="Tipo de actividad" hint="Cambiarlo cambia la evidencia y el formulario que se piden.">
                  <Select value={form.tipoClave} onChange={(e) => setForm((f) => ({ ...f, tipoClave: e.target.value }))}>
                    {!form.tipoClave ? <option value="">Sin tipo</option> : null}
                    {catalogo.areas.map((ar) => (
                      <optgroup key={ar.clave} label={ar.nombre}>
                        {catalogo.tipos
                          .filter((t) => t.area === ar.clave)
                          .map((t) => (
                            <option key={t.clave} value={t.clave}>
                              {t.nombre}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {pideSistemaAlEditar ? (
                <SistemaCampo
                  id="editar-sistema"
                  value={form.sistema}
                  onChange={(v) => setForm((f) => ({ ...f, sistema: v }))}
                  sistemas={catalogo?.sistemas}
                  intentado={Boolean(saveErr)}
                />
              ) : null}
              <Field label="Estado" required>
                <Select value={form.estatus} onChange={(e) => setForm((f) => ({ ...f, estatus: e.target.value }))}>
                  {/* Cancelar tiene su propio botón con motivo obligatorio (solo superiores). */}
                  {STATUSES.filter((st) => st !== "Cancelada" || /cancel/i.test(activity.estatus)).map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </Select>
              </Field>
              <div className={s.prioridad}>
                <PrioritySemaforo
                  compact
                  allowEmpty
                  value={form.prioridad}
                  onChange={(prioridad) => setForm((f) => ({ ...f, prioridad }))}
                />
              </div>
              <Field label="Fecha inicio">
                <Input type="datetime-local" value={form.fechaInicio} onChange={(e) => setForm((f) => ({ ...f, fechaInicio: e.target.value }))} />
              </Field>
              <Field label="Entrega esperada">
                <DateInput value={form.fechaEntregaEsperada} onChange={(e) => setForm((f) => ({ ...f, fechaEntregaEsperada: e.target.value }))} />
              </Field>
              <Field label="Fecha finalización">
                <Input type="datetime-local" value={form.fechaFinalizacion} onChange={(e) => setForm((f) => ({ ...f, fechaFinalizacion: e.target.value }))} />
              </Field>
            </FieldGrid>
            <Field label="Descripción" fullWidth>
              <Textarea
                value={form.descripcion}
                onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))}
                rows={3}
                placeholder="Descripción de la actividad…"
              />
            </Field>
            <Field label="Indicaciones / Notas internas" fullWidth>
              <Textarea
                value={form.indicaciones}
                onChange={(e) => setForm((f) => ({ ...f, indicaciones: e.target.value }))}
                rows={3}
                placeholder="Instrucciones para el ingeniero, accesos, contactos…"
              />
            </Field>
            {saveErr ? (
              <Alert tone="danger" role="alert">
                {saveErr}
              </Alert>
            ) : null}
            {conflicto ? (
              <AvisoEdicionSimultanea
                conflicto={conflicto}
                ocupado={saving}
                alVerLoNuevo={verLoNuevo}
                alGuardarDeTodosModos={(versionNueva) => saveEdit(versionNueva)}
              />
            ) : null}
            <div className={s.edicionPie}>
              <Button
                variant="tertiary"
                size="lg"
                onClick={() => {
                  setConflicto(null);
                  setEditing(false);
                }}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button variant="primary" size="lg" onClick={() => void saveEdit()} disabled={!form.estatus} loading={saving}>
                {saving ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </div>
        </RecordSection>
      ) : null}

      {token ? <CotizacionAbiertaTarjeta activityId={activity.id} token={token} /> : null}

      {/* Qué hay que hacer va a la vista: es lo primero que busca quien abre la ficha (capataz 19-12). */}
      {!editing && (activity.descripcion || activity.indicaciones) ? (
        <RecordSection title="Qué hay que hacer">
          <div className={s.textos}>
            {activity.descripcion ? (
              <div>
                <h3 className={s.textoT}>Descripción</h3>
                <p className={s.texto}>{activity.descripcion}</p>
              </div>
            ) : null}
            {activity.indicaciones ? (
              <div>
                <h3 className={s.textoT}>Indicaciones</h3>
                <p className={s.texto}>{activity.indicaciones}</p>
              </div>
            ) : null}
          </div>
        </RecordSection>
      ) : null}

      <details className={s.masDetalle}>
        <summary>Documentos y cotización</summary>
        <div className={s.masDetalleCuerpo}>

          {/* Cotización ligada en cualquier tipo; el componente se oculta solo si no hay nada que ver ni hacer. */}
          <CotizacionDeActividad
            activityId={activity.id}
            coreKind={activity.coreKind}
            cotizacion={(activity as { cotizacion?: CotizacionLigada | null }).cotizacion ?? null}
            onLigada={() => void reload()}
            enSeccion
          />

          {/* Documentos opcionales en cualquier actividad (PowerPoint, Excel, Word, PDF). */}
          <ArchivosDeActividad activityId={activity.id} />
        </div>
      </details>

      {/* El checklist va antes de la evidencia: se revisa lo que se lleva y luego se trabaja. */}
      <HerramientasChecklist activityId={activity.id} />

      {/* La unidad que se usó: salida, regreso, km, daños e incidencias (no se pinta si no hubo). */}
      <VehiculoDeActividad key={`vehiculo-${asignados}`} activityId={activity.id} />

      {/* Quien asigna recursos los aparta desde aquí, ya aprobados y con la persona y el trabajo puestos. */}
      <AsignarAActividad
        token={token}
        miId={Number(user?.id)}
        estatus={activity.estatus}
        actividad={{
          id: activity.id,
          folio: activity.anNumber,
          titulo: activity.titulo ?? "",
          fecha: activity.fechaEntregaEsperada ?? activity.fechaInicio,
          responsableId: activity.responsable?.id,
        }}
        onListo={() => setAsignados((n) => n + 1)}
      />

      {sinEquipo ? null : (
        <RecordSection title="Evidencias del equipo" subtitle="Lo que subió cada persona y su revisión.">
          <EquipoEvidencias activityId={activity.id} compact verMasHref={hrefs.evidences} onSinAcceso={marcarSinEquipo} />
        </RecordSection>
      )}

      {/* Si la calificación corresponde a lo que pasó (solo quien califica la ve). */}
      <RevisionConIA activityId={activity.id} />

      <EvidenciaPorCampos
        activityId={activity.id}
        anNumber={activity.anNumber}
        titulo={activity.titulo}
        puedeSubir={puedeSubirPuntos}
      />

      <DatosDeEquipos activityId={activity.id} puedeLlenar={puedeSubirPuntos} />

      <RecordSection title="Incidencias y recomendaciones">
        <ActivityIssuesPanel activityId={Number(id)} token={token} canManage={Boolean(canEdit)} canReport={Boolean(canEdit || miFila || soyResponsable)} />
      </RecordSection>

      {visor != null && visor >= 0 && fotos.length > 0 ? (
        <Visor fotos={fotos} index={Math.min(visor, fotos.length - 1)} onClose={() => setVisor(null)} onIndex={setVisor} />
      ) : null}
      <ConfirmDialog state={confirmDelete} onClose={() => setConfirmDelete(null)} />
    </>
  );
}

function num(v?: number | string | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
