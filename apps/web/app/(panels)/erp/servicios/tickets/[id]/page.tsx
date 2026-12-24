"use client";

/**
 * Ticket de servicio completo: lo mismo que el panel de la lista (visitas con sus fotos y el siguiente paso) más sus
 * datos, los viáticos y el historial. Los pasos que no aplican al estado no se muestran; la API los valida igual.
 */
import Corregir from "@/components/correcciones/Corregir";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import { Alert, Badge, Button, Card, CardHead, LinkButton, RecordPage, SkeletonRows, Timeline, TimelineItem, type RecordStep } from "@/components/base";
import {
  CATEGORIA_ETIQUETA,
  ESTADO_ETIQUETA,
  ESTADO_TONO,
  PRIORIDAD_ETIQUETA,
  PRIORIDAD_TONO,
  duracion,
  pesos,
  type TicketDetalle,
} from "@/lib/servicios-api";
import { cuandoCorto, plazoDeTicket } from "@/lib/servicios-tickets";
import { Acciones, puedeCancelarse, type Pide } from "../../_ficha/Acciones";
import { Contexto } from "../../_ficha/PanelTicket";
import { Visitas } from "../../_ficha/Visitas";
import { useTicket } from "../../_ficha/useTicket";
import f from "../../_ficha/ficha.module.css";
import s from "../../servicios.module.css";

const EVENTO_ETIQUETA: Record<string, string> = {
  LEVANTADO: "Levantado",
  ASIGNADO: "Asignado",
  REASIGNADO: "Reasignado",
  ENTRADA: "Llegó al sitio",
  SALIDA: "Salió del sitio",
  FOTO_ANTES: "Foto de antes",
  FOTO_DESPUES: "Foto de después",
  RESUELTO: "Resuelto",
  TIEMPO_VENCIDO: "Pasó su tiempo límite",
  CERRAR: "Cerrado por Nexara",
  CERRADO_CLIENTE: "Visto bueno del cliente",
  REABIERTO_CLIENTE: "El cliente no quedó conforme",
  CORRECCION: "Corregido",
  REABRIR: "Reabierto",
  CANCELAR: "Cancelado",
};
const EVENTO_MALO = new Set(["CANCELAR", "REABIERTO_CLIENTE", "TIEMPO_VENCIDO"]);
const ASIGNACION = new Set(["ASIGNADO", "REASIGNADO"]);
const EVENTO_BUENO = new Set(["CERRAR", "CERRADO_CLIENTE", "RESUELTO"]);

function pasos(t: TicketDetalle): RecordStep[] {
  const orden = ["ABIERTO", "ASIGNADO", "EN_SITIO", "RESUELTO", "CERRADO"];
  const i = orden.indexOf(t.estado);
  const cuando = [t.creado, t.asignadoEn, t.visitas[0]?.entrada, t.resueltoEn, t.cerradoEn];
  return ["Levantado", "Asignado", "En sitio", "Resuelto", "Visto bueno"].map((label, n) => ({
    id: orden[n]!,
    label,
    hint: n <= i && cuando[n] ? cuandoCorto(cuando[n]!) : undefined,
    state: n < i || (n === i && t.estado === "CERRADO") ? "done" : n === i ? "current" : "pending",
  }));
}

export default function TicketServicio() {
  const { id: idTexto } = useParams<{ id: string }>();
  const control = useTicket(Number(idTexto));
  const [pide, setPide] = useState<Pide | null>(null);
  const t = control.ticket;

  const migas = [{ label: "Servicios", href: "/erp/servicios?vista=abiertos" }];
  if (!t) {
    return (
      <RecordPage title={control.error ? "Ticket" : "Cargando…"} breadcrumbs={migas}>
        {control.error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void control.cargar()}>Reintentar</LinkButton>}>
            {control.error}
          </Alert>
        ) : (
          <SkeletonRows rows={6} label="Abriendo el ticket" />
        )}
      </RecordPage>
    );
  }

  const gestiona = Boolean(t.puedeGestionar);
  const plazo = plazoDeTicket(t);
  const vivo = ["ABIERTO", "ASIGNADO", "EN_SITIO"].includes(t.estado);

  return (
    <RecordPage
      breadcrumbs={[...migas, { label: t.cliente.nombre, href: gestiona ? `/erp/servicios/${t.cliente.id}` : undefined }, { label: t.folio }]}
      icon={<ConfirmationNumberOutlinedIcon aria-hidden />}
      code={t.folio}
      status={t.estado}
      statusLabel={ESTADO_ETIQUETA[t.estado]}
      statusTone={ESTADO_TONO[t.estado]}
      badges={
        <>
          <Badge tone={PRIORIDAD_TONO[t.prioridad]}>{PRIORIDAD_ETIQUETA[t.prioridad]}</Badge>
          {vivo && t.estado !== "ABIERTO" ? (
            <Badge tone={plazo.tono} dot>
              {plazo.texto}
            </Badge>
          ) : null}
        </>
      }
      title={t.titulo}
      meta={[
        { label: t.sucursal ? `${t.sucursal.clave ? `${t.sucursal.clave} · ` : ""}${t.sucursal.nombre}` : t.cliente.nombre },
        { label: CATEGORIA_ETIQUETA[t.categoria] },
        { label: `Reportó ${t.levantadoPor ?? "alguien"}, ${cuandoCorto(t.creado)}` },
      ]}
      steps={t.estado === "CANCELADO" ? undefined : pasos(t)}
      facts={[
        { label: "Atiende", value: t.atiende?.nombre ?? "Sin asignar" },
        { label: "Tiempo en sitio", value: duracion(t.minutosEnSitio), hint: t.visitas.length ? `${t.visitas.length} visita${t.visitas.length === 1 ? "" : "s"}` : undefined },
        ...(vivo && t.limite ? [{ label: "Límite", value: cuandoCorto(t.limite), hint: "Según su prioridad" }] : []),
        ...(t.sucursal?.direccion ? [{ label: "Dirección", value: [t.sucursal.direccion, t.sucursal.ciudad].filter(Boolean).join(", ") }] : []),
        ...(t.calificacion ? [{ label: "Calificación", value: `${t.calificacion} de 5` }] : []),
      ]}
      factsTitle="Datos"
      aside={
        t.viaticos.length ? (
          <Card>
            <CardHead title="Viáticos del ticket" />
            <ul className={s.lista}>
              {t.viaticos.map((v) => (
                <li key={v.id} className={s.listaFila}>
                  <span>{v.persona}</span>
                  <span className={s.fila}>
                    <strong>{pesos(v.monto)}</strong>
                    <Badge tone={v.estatus === "Pendiente" ? "warning" : "success"}>{v.estatus}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null
      }
    >
      {control.error ? (
        <Alert tone="danger" role="alert" onDismiss={() => control.setError(null)}>
          {control.error}
        </Alert>
      ) : null}

      <Contexto ticket={t} />
      <Visitas ticket={t} control={control} />
      <div className={f.forma}>
        <Acciones key={`${t.estado}-${t.atiende?.id ?? 0}`} ticket={t} control={control} pide={pide} setPide={setPide} />
        <div>
          <Corregir modulo="ticket" registro={t.id} version={`${t.estado}-${t.eventos.length}`} onHecho={() => control.cargar()} />
        </div>
        {puedeCancelarse(t) && !pide ? (
          <div>
            <Button variant="danger-ghost" size="sm" onClick={() => setPide("cancelar")}>
              Cancelar ticket
            </Button>
          </div>
        ) : null}
      </div>

      <Card>
        <CardHead title="Historial" />
        <Timeline className={f.historial}>
          {t.eventos.map((e, i) => (
            <TimelineItem
              key={i}
              state={EVENTO_MALO.has(e.tipo) ? "danger" : EVENTO_BUENO.has(e.tipo) ? "done" : "default"}
              title={ASIGNACION.has(e.tipo) && e.detalle ? `${EVENTO_ETIQUETA[e.tipo]} a ${e.detalle}` : (EVENTO_ETIQUETA[e.tipo] ?? e.tipo)}
              meta={[e.autor, cuandoCorto(e.fecha)].filter(Boolean).join(" · ")}
              note={ASIGNACION.has(e.tipo) ? undefined : (e.detalle ?? undefined)}
            />
          ))}
        </Timeline>
      </Card>

      {gestiona ? (
        <p className={s.tenue} style={{ margin: 0 }}>
          <Link href={`/erp/servicios/${t.cliente.id}`}>Ver todos los tickets de {t.cliente.nombre}</Link>
        </p>
      ) : null}
    </RecordPage>
  );
}
