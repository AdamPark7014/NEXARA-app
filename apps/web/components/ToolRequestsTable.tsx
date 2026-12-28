"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Corregir from "@/components/correcciones/Corregir";
import { useCallback, useEffect, useMemo, useState } from "react";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";
import { getSocketBaseUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import { exportToExcel } from "@/lib/export-excel";
import {
  CONDICION_DEVOLUCION,
  approveToolRequest,
  listToolRequests,
  rejectToolRequest,
  toolRequestStatusLabel,
  toolRequestStatusVariant,
  type CondicionDevolucion,
  type ToolRequestRow,
} from "@/lib/tool-requests-api";
import FinesTable from "./FinesTable";
import {
  Alert,
  Button,
  Card,
  CardHead,
  DataTable,
  FilterChip,
  FilterChips,
  LinkButton,
  ListFooter,
  ModuleToolbar,
  SearchInput,
  SkeletonRows,
  StatusBadge,
  type Column,
} from "./base";
import { tonoDeVariante } from "./almacen/PiezasAlmacen";
import { Persona } from "./cotizaciones/persona";
import { useUser } from "./UserContext";
import { contar } from "@/lib/plural";
import ToolLoanTimeline from "./ToolLoanTimeline";
import { DialogoDevolucion, DialogoEntrega, VisorEvidencia, faltaEvidencia } from "./herramientas/EvidenciaPrestamo";
import { toast } from "./Toast";
import { diaPactadoVencido, textoDiaPactado } from "@/lib/dia-pactado";
import s from "./ToolRequestsTable.module.css";

const STATUS_OPTIONS = [
  { value: "PENDING", label: "Pendiente" },
  { value: "APPROVED", label: "Aprobada" },
  { value: "IN_USE", label: "En uso" },
  { value: "RETURNED", label: "Devuelta" },
  { value: "DAMAGED", label: "Dañada" },
  { value: "REJECTED", label: "Rechazada" },
];

function fmtDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

type ToolRequestsTableProps = {
  highlightId?: string | null;
  /** Aprobar, entregar y recibir. Sin él, la lista se consulta sin botones. */
  puedeDecidir: boolean;
  onCambio?: () => void;
};

const ToolRequestsTable: React.FC<ToolRequestsTableProps> = ({ highlightId = null, puedeDecidir, onCambio }) => {
  const { user } = useUser();
  const token = user?.token ?? "";
  // Las multas las abre quien gestiona personal: al encargado de herramientas la API se las niega.
  const veMultas = puedeDecidir && hasPermission(user, PERMISSIONS.ACTIVITIES_MANAGE);

  const [items, setItems] = useState<ToolRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [searchQ, setSearchQ] = useState("");
  // Se abre en lo que anda fuera; un aviso trae su solicitud, que puede estar en cualquier estado.
  const [filterStatus, setFilterStatus] = useState(highlightId ? "" : "IN_USE");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await listToolRequests(token);
      setItems(rows);
    } catch (err) {
      setError(formatApiError(err, "Error al cargar solicitudes"));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!token) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"] });
    socket.on("entity:updated", (payload: { model?: string }) => {
      if (payload?.model === "ToolRequest") void load();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, load]);

  const runAction = async (id: number, action: () => Promise<unknown>) => {
    if (!puedeDecidir) return;
    setBusyId(id);
    setActionError(null);
    try {
      await action();
      await load();
      onCambio?.();
    } catch (err) {
      setActionError(formatApiError(err, "No se pudo completar la acción"));
    } finally {
      setBusyId(null);
    }
  };

  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);

  const rechazar = (r: ToolRequestRow) =>
    setPedir({
      titulo: `Rechazar ${r.toolName}`,
      etiqueta: "Motivo del rechazo",
      confirmar: "Rechazar",
      minimo: 1,
      peligro: true,
      fn: (adminNotes) => void runAction(r.id, () => rejectToolRequest(token, r.id, adminNotes)),
    });

  // Entregar y recibir piden evidencia (fotos de antes y después): cada uno abre su diálogo.
  const [entregando, setEntregando] = useState<ToolRequestRow | null>(null);
  const [recibiendo, setRecibiendo] = useState<ToolRequestRow | null>(null);
  const [viendo, setViendo] = useState<ToolRequestRow | null>(null);
  const entregar = (r: ToolRequestRow) => setEntregando(r);
  const recibir = (r: ToolRequestRow) => setRecibiendo(r);
  const alTerminar = (mensaje: string) => {
    toast.success(mensaje);
    void load();
    onCambio?.();
  };

  /** Lo que queda tras la búsqueda: sobre esto cuentan los chips de estado. */
  const buscadas = useMemo(() => {
    if (!searchQ.trim()) return items;
    const q = searchQ.toLowerCase();
    return items.filter(
      (r) =>
        r.toolName.toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.serialNumber.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q),
    );
  }, [items, searchQ]);

  const visibleItems = useMemo(() => {
    let rows = buscadas;
    if (filterStatus) rows = rows.filter((r) => r.status === filterStatus);
    if (highlightId) {
      const id = Number(highlightId);
      if (!Number.isNaN(id)) rows = [...rows].sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0));
    }
    return rows;
  }, [buscadas, filterStatus, highlightId]);

  const ahora = new Date();
  const alternarEstado = (valor: string) => setFilterStatus((f) => (f === valor ? "" : valor));

  const columns: Column<ToolRequestRow>[] = [
    {
      key: "tool",
      label: "Herramienta y quién la pidió",
      render: (r) => (
        <span className={s.conFoto}>
          <PersonaTocable id={r.requestedById} nombre={r.requestedByName} avatarUrl={r.requestedByAvatarUrl} foto="sola"><Persona nombre={r.requestedByName} avatarUrl={r.requestedByAvatarUrl} tam={36} /></PersonaTocable>
          <span className={s.doble}>
            <span className={s.fuerte}>
              {r.toolName} {r.model}
            </span>
            <span className={s.tenue}>
              {r.requestedByName} · serie {r.serialNumber}
            </span>
            {/* Para qué se pidió (proyecto, servicio u operativo): quien aprueba lo ve antes de decidir. */}
            <span className={s.tenue}>{[r.propositoLabel, r.reason].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      ),
    },
    {
      key: "status",
      label: "Estado y avance",
      render: (r) => {
        const vencida = r.status === "IN_USE" && diaPactadoVencido(r.expectedReturnDate, ahora);
        const falta = faltaEvidencia(r);
        const fotos = r.deliveryPhotos.length + r.returnPhotos.length;
        return (
          <div className={s.estado}>
            <span className={s.insignias}>
              <StatusBadge
                label={vencida ? "No ha vuelto" : toolRequestStatusLabel(r.status)}
                tone={vencida ? "danger" : tonoDeVariante(toolRequestStatusVariant(r.status))}
                size="sm"
                dot
              />
              {falta.entrega ? <StatusBadge label="Salió sin foto" tone="warning" size="sm" /> : null}
              {falta.devolucion ? <StatusBadge label="Volvió sin foto" tone="warning" size="sm" /> : null}
              {falta.hay ? <LinkButton onClick={() => setViendo(r)}>Ver {contar(fotos, "foto")}</LinkButton> : null}
            </span>
            <ToolLoanTimeline
              status={r.status}
              requestDate={r.requestDate}
              approvalDate={r.approvalDate}
              pickedUpAt={r.pickedUpAt}
              deliveryDate={r.deliveryDate}
              returnDate={r.returnDate}
              compact
            />
            {r.approvedByName ? <span className={s.tenue}>Aprobó {r.approvedByName}</span> : null}
          </div>
        );
      },
      width: 240,
    },
    {
      key: "expectedReturnDate",
      label: "Se devuelve",
      // Cuándo vuelve es lo que se busca; cuándo se pidió va debajo, y quién aprobó, junto al estado.
      render: (r) => (
        <span className={s.doble}>
          <span className={s.fecha}>{textoDiaPactado(r.expectedReturnDate)}</span>
          <span className={`${s.tenue} ${s.sinCorte}`}>Pedida el {fmtDate(r.requestDate)}</span>
        </span>
      ),
      width: 140,
    },
  ];

  const esMia = (r: ToolRequestRow) => Boolean(user?.email) && r.requestedByEmail.toLowerCase() === String(user?.email).toLowerCase();

  const acciones = (r: ToolRequestRow) => {
    const busy = busyId === r.id;
    return (
      <>
        {/* Nadie se aprueba lo suyo: la API lo niega y el botón solo daría error. */}
        {r.status === "PENDING" && esMia(r) ? <span className={s.tenue}>La aprueba dirección</span> : null}
        {r.status === "PENDING" && !esMia(r) && (
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => rechazar(r)}>
              Rechazar
            </Button>
            <Button size="sm" variant="tonal" loading={busy} onClick={() => runAction(r.id, () => approveToolRequest(token, r.id))}>
              Aprobar
            </Button>
          </>
        )}
        {r.status === "APPROVED" && (
          <Button size="sm" variant="tonal" loading={busy} onClick={() => entregar(r)}>
            Entregar
          </Button>
        )}
        {r.status === "IN_USE" && (
          <Button size="sm" variant="tonal" loading={busy} onClick={() => recibir(r)}>
            Recibir
          </Button>
        )}
        {r.status === "IN_USE" || r.status === "RETURNED" || r.status === "REJECTED" ? (
          <Corregir modulo="herramienta" registro={r.id} alAbrir ariaLabel={`Corregir ${r.toolName}`} onHecho={load} />
        ) : null}
      </>
    );
  };

  return (
    <div className={s.pila}>
      <Card aria-label="Préstamos de herramientas">
        <CardHead title="Préstamos" subtitle="Quién pidió qué, para qué, en qué va y cuándo vuelve." />
        {(error || actionError) && (
          <div className={s.avisos}>
            {error && (
              <Alert tone="danger" role="alert" action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}>
                {error}
              </Alert>
            )}
            {actionError && (
              <Alert tone="danger" role="alert" onDismiss={() => setActionError(null)}>
                {actionError}
              </Alert>
            )}
          </div>
        )}

        <ModuleToolbar
          search={
            <SearchInput
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Herramienta, persona o serie"
              aria-label="Buscar solicitudes"
            />
          }
          chips={
            <FilterChips ariaLabel="Estado de la solicitud">
              <FilterChip active={filterStatus === ""} count={loading ? undefined : buscadas.length} onClick={() => setFilterStatus("")}>
                Todas
              </FilterChip>
              {STATUS_OPTIONS.map((o) => {
                const n = buscadas.filter((r) => r.status === o.value).length;
                // Un estado sin solicitudes no se ofrece, salvo el que está puesto.
                if (n === 0 && filterStatus !== o.value) return null;
                return (
                  <FilterChip
                    key={o.value}
                    active={filterStatus === o.value}
                    count={n}
                    dot={tonoDeVariante(toolRequestStatusVariant(o.value))}
                    onClick={() => alternarEstado(o.value)}
                  >
                    {o.label}
                  </FilterChip>
                );
              })}
            </FilterChips>
          }
          end={
            <Button
              size="sm"
              variant="ghost"
              iconStart={<FileDownloadOutlined fontSize="small" />}
              onClick={() =>
                exportToExcel(
                  visibleItems,
                  [
                    { key: "id", label: "ID" },
                    { key: "requestedByName", label: "Usuario" },
                    { key: "toolName", label: "Herramienta" },
                    { key: "status", label: "Estado", format: (v) => toolRequestStatusLabel(String(v)) },
                    { key: "requestDate", label: "Solicitado", format: (v) => fmtDate(String(v)) },
                    {
                      key: "expectedReturnDate",
                      label: "Devolución",
                      format: (v) => textoDiaPactado(v ? String(v) : null),
                    },
                    { key: "deliveredByName", label: "Entregó", format: (v) => String(v ?? "") },
                    { key: "receivedByName", label: "Recibió", format: (v) => String(v ?? "") },
                    {
                      key: "returnCondition",
                      label: "Cómo volvió",
                      format: (v) => (v ? (CONDICION_DEVOLUCION[v as CondicionDevolucion]?.etiqueta ?? String(v)) : ""),
                    },
                    { key: "deliveryPhotos", label: "Fotos de antes", format: (v) => String((v as string[] | null)?.length ?? 0) },
                    { key: "returnPhotos", label: "Fotos de después", format: (v) => String((v as string[] | null)?.length ?? 0) },
                  ],
                  "solicitudes-herramientas",
                  "Solicitudes de herramientas",
                )
              }
            >
              Excel
            </Button>
          }
        />

        {loading && items.length === 0 ? (
          <div className={s.carga}>
            <SkeletonRows rows={5} label="Obteniendo solicitudes de herramientas" />
          </div>
        ) : (
          <DataTable<ToolRequestRow>
            columns={columns}
            rows={visibleItems}
            rowKey={(r) => r.id}
            flush
            ariaLabel="Préstamos de herramientas"
            rowActions={puedeDecidir ? acciones : undefined}
            rowActionsLabel="Acciones"
            emptyTitle="Sin préstamos"
            emptyDescription={filterStatus === "IN_USE" && !searchQ ? "Ninguna herramienta anda fuera." : "Ninguno con esos filtros."}
            emptyAction={
              searchQ || filterStatus ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearchQ("");
                    setFilterStatus("");
                  }}
                >
                  Ver todos
                </Button>
              ) : undefined
            }
          />
        )}
        {!loading && visibleItems.length > 0 ? <ListFooter total={visibleItems.length} unit={visibleItems.length === 1 ? "préstamo" : "préstamos"} /> : null}
      </Card>

      {veMultas ? <FinesTable tipo="herramienta" /> : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
      <DialogoEntrega
        token={token}
        prestamo={
          entregando
            ? {
                id: entregando.id,
                toolName: entregando.toolName,
                detalle: `${entregando.model} · Serie ${entregando.serialNumber}`,
                persona: entregando.requestedByName === "N/A" ? null : entregando.requestedByName,
                // Solo se pide teclearlo si la solicitud tiene código (las anteriores a los códigos no).
                pideCodigo: Boolean(entregando.pickupCode),
              }
            : null
        }
        onCerrar={() => setEntregando(null)}
        onListo={alTerminar}
      />
      <DialogoDevolucion
        token={token}
        prestamo={
          recibiendo
            ? {
                id: recibiendo.id,
                toolName: recibiendo.toolName,
                detalle: `${recibiendo.model} · Serie ${recibiendo.serialNumber}`,
                persona: recibiendo.requestedByName === "N/A" ? null : recibiendo.requestedByName,
                fotosEntrega: recibiendo.deliveryPhotos,
                entregadaEl: recibiendo.deliveryDate,
              }
            : null
        }
        onCerrar={() => setRecibiendo(null)}
        onListo={alTerminar}
      />
      <VisorEvidencia prestamo={viendo} onCerrar={() => setViendo(null)} />
    </div>
  );
};

export default ToolRequestsTable;
