"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSocketBaseUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import {
  approveToolRenewal,
  listPendingToolRenewals,
  rejectToolRenewal,
  type ToolRenewalRow,
} from "@/lib/tool-requests-api";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import Modal from "./ui/Modal";
import {
  Alert,
  Button,
  Card,
  CardHead,
  DataTable,
  Field,
  FilterChip,
  FilterChips,
  ListFooter,
  ModuleToolbar,
  SearchInput,
  SkeletonRows,
  StatusBadge,
  Textarea,
  type Column,
} from "./base";
import { tonoDeVariante } from "./almacen/PiezasAlmacen";
import { Persona } from "./cotizaciones/persona";
import { useUser } from "./UserContext";
import { textoDiaPactado } from "@/lib/dia-pactado";
import { contar } from "@/lib/plural";
import s from "./ToolRequestsTable.module.css";

const FILTROS = [
  { value: "PENDING", label: "Pendientes", dot: "warning" },
  { value: "APPROVED", label: "Aprobadas", dot: "success" },
  { value: "REJECTED", label: "Rechazadas", dot: "danger" },
  { value: "all", label: "Todas", dot: undefined },
] as const;

interface ToolRenewalsTableProps {
  highlightId?: string | null;
  onCambio?: () => void;
}

function renewalStatusVariant(status: string): "warning" | "positive" | "danger" | "default" {
  if (status === "PENDING") return "warning";
  if (status === "APPROVED") return "positive";
  if (status === "REJECTED") return "danger";
  return "default";
}

const ToolRenewalsTable: React.FC<ToolRenewalsTableProps> = ({ highlightId = null, onCambio }) => {
  const { user } = useUser();
  const token = user?.token ?? "";

  const [items, setItems] = useState<ToolRenewalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState("PENDING");
  const [searchQ, setSearchQ] = useState("");
  const [modal, setModal] = useState<{ id: number; type: "approve" | "reject" } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setItems(await listPendingToolRenewals(token));
    } catch (err) {
      setError(formatApiError(err, "Error al cargar renovaciones"));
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
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };
    socket.on("entity:updated", (payload: { model?: string }) => {
      if (payload?.model === "ToolRenewal" || payload?.model === "ToolRequest") schedule();
    });
    return () => {
      if (timer) clearTimeout(timer);
      socket.disconnect();
    };
  }, [token, load]);

  const visibleItems = useMemo(() => {
    let rows = items;
    if (filterStatus !== "all") rows = rows.filter((r) => r.status === filterStatus);
    if (searchQ.trim()) {
      const q = searchQ.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.toolName.toLowerCase().includes(q) ||
          r.userName.toLowerCase().includes(q) ||
          (r.renewalReason ?? "").toLowerCase().includes(q),
      );
    }
    if (highlightId) {
      const id = Number(highlightId);
      if (!Number.isNaN(id)) rows = [...rows].sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0));
    }
    return rows;
  }, [items, filterStatus, searchQ, highlightId]);

  const runModalAction = async () => {
    if (!token || !modal) return;
    setActionLoading(true);
    setError(null);
    try {
      if (modal.type === "approve") {
        await approveToolRenewal(token, modal.id);
      } else {
        await rejectToolRenewal(token, modal.id, rejectReason);
      }
      setModal(null);
      setRejectReason("");
      await load();
      onCambio?.();
    } catch (err) {
      setError(formatApiError(err, "Error en la acción"));
    } finally {
      setActionLoading(false);
    }
  };

  /** Lo que queda tras la búsqueda: sobre esto cuentan los chips. */
  const buscadas = useMemo(() => {
    if (!searchQ.trim()) return items;
    const q = searchQ.toLowerCase();
    return items.filter(
      (r) =>
        r.toolName.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        (r.renewalReason ?? "").toLowerCase().includes(q),
    );
  }, [items, searchQ]);

  const columns: Column<ToolRenewalRow>[] = [
    {
      key: "tool",
      label: "Herramienta y quién la tiene",
      render: (r) => (
        <span className={s.conFoto}>
          <PersonaTocable id={r.userId} nombre={r.userName} avatarUrl={r.userAvatarUrl} foto="sola"><Persona nombre={r.userName} avatarUrl={r.userAvatarUrl} tam={36} /></PersonaTocable>
          <span className={s.doble}>
            <span className={s.fuerte}>{r.toolName}</span>
            <span className={s.tenue}>{[r.userName, r.renewalReason].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      ),
    },
    {
      key: "new",
      label: "Pide hasta",
      render: (r) => (
        <span className={s.doble}>
          <span className={s.fecha}>{textoDiaPactado(r.newReturnDate)}</span>
          <span className={`${s.tenue} ${s.sinCorte}`}>Antes: {textoDiaPactado(r.previousReturnDate)}</span>
        </span>
      ),
      width: 150,
    },
    {
      key: "status",
      label: "Estado",
      render: (r) => (
        <span className={s.doble}>
          <span className={s.insignias}>
            <StatusBadge
              label={r.status === "PENDING" ? "Pendiente" : r.status === "APPROVED" ? "Aprobada" : "Rechazada"}
              tone={tonoDeVariante(renewalStatusVariant(r.status))}
              size="sm"
              dot
            />
            {r.status === "PENDING" && r.daysOverdue >= 1 ? <StatusBadge label={`${contar(r.daysOverdue, "día")} tarde`} tone="danger" size="sm" /> : null}
          </span>
          {r.status !== "PENDING" && r.approverName ? <span className={s.tenue}>Por {r.approverName}</span> : null}
        </span>
      ),
      width: 170,
    },
  ];

  const acciones = (r: ToolRenewalRow) =>
    r.status !== "PENDING" ? null : r.userEmail.toLowerCase() === String(user?.email ?? "").toLowerCase() ? (
      // Nadie se aprueba lo suyo: la API lo niega y el botón solo daría error.
      <span className={s.tenue}>La aprueba dirección</span>
    ) : (
      <>
        <Button size="sm" variant="ghost" onClick={() => setModal({ id: r.id, type: "reject" })}>
          Rechazar
        </Button>
        <Button size="sm" variant="tonal" onClick={() => setModal({ id: r.id, type: "approve" })}>
          Aprobar
        </Button>
      </>
    );

  const cerrarModal = () => {
    if (!actionLoading) setModal(null);
  };

  return (
    <div className={s.pila}>
      <Card aria-label="Renovaciones de herramientas">
        <CardHead title="Renovaciones" subtitle="Quien necesita la herramienta más días pide otra fecha de devolución." />
        {error && (
          <div className={s.avisos}>
            <Alert tone="danger" role="alert" action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}>
              {error}
            </Alert>
          </div>
        )}

        <ModuleToolbar
          search={
            <SearchInput
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Herramienta o persona"
              aria-label="Buscar renovaciones"
            />
          }
          chips={
            <FilterChips ariaLabel="Estado de la renovación">
              {FILTROS.map((f) => (
                <FilterChip
                  key={f.value}
                  active={filterStatus === f.value}
                  count={loading ? undefined : f.value === "all" ? buscadas.length : buscadas.filter((r) => r.status === f.value).length}
                  dot={f.dot}
                  onClick={() => setFilterStatus(f.value)}
                >
                  {f.label}
                </FilterChip>
              ))}
            </FilterChips>
          }
        />

        {loading && items.length === 0 ? (
          <div className={s.carga}>
            <SkeletonRows rows={4} label="Obteniendo renovaciones pendientes" />
          </div>
        ) : (
          <DataTable<ToolRenewalRow>
            columns={columns}
            rows={visibleItems}
            rowKey={(r) => r.id}
            flush
            ariaLabel="Renovaciones de herramientas"
            rowActions={acciones}
            rowActionsLabel="Acciones"
            emptyTitle="Sin renovaciones"
            emptyDescription={filterStatus === "PENDING" && !searchQ ? "Nadie espera respuesta." : "Ninguna con esos filtros."}
            emptyAction={
              searchQ || filterStatus !== "PENDING" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearchQ("");
                    setFilterStatus("PENDING");
                  }}
                >
                  Quitar filtros
                </Button>
              ) : undefined
            }
          />
        )}
        {!loading && visibleItems.length > 0 ? <ListFooter total={visibleItems.length} unit={visibleItems.length === 1 ? "renovación" : "renovaciones"} /> : null}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={cerrarModal}
        title={modal?.type === "reject" ? "Rechazar renovación" : "Aprobar renovación"}
        maxWidth={440}
        footer={
          <>
            <Button variant="secondary" disabled={actionLoading} onClick={cerrarModal}>
              Cancelar
            </Button>
            <Button
              variant={modal?.type === "reject" ? "danger" : "primary"}
              loading={actionLoading}
              onClick={() => void runModalAction()}
            >
              Confirmar
            </Button>
          </>
        }
      >
        {modal?.type === "reject" ? (
          <Field label="Motivo del rechazo" optional>
            <Textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Motivo del rechazo (opcional)"
            />
          </Field>
        ) : (
          <p className={s.tenue}>La herramienta queda prestada hasta la nueva fecha de devolución.</p>
        )}
      </Modal>
    </div>
  );
};

export default ToolRenewalsTable;
