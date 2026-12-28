"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, CardHead, DataTable, ListFooter, ModuleToolbar, PersonCell, Select, SkeletonRows, StatusBadge, type Column } from "./base";
import { Money } from "./ui/DataTable";
import DetalleCajon from "./ui/DetalleCajon";
import { getSocketBaseUrl } from "@/lib/api-base";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { isPaid } from "@/lib/operational-status";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import { useUser } from "./UserContext";
import s from "./ToolRequestsTable.module.css";

interface Fine {
  id: number;
  usuarioId: number;
  tipo: string;
  razon: string;
  descripcion?: string | null;
  monto: number | string;
  estatusPago: string;
  fechaCreacion: string;
  usuario?: { id: number; nombre: string; avatarUrl?: string | null } | null;
}

const TIPOS: Record<string, string> = { actividad: "Actividades", vehiculo: "Vehículos", asistencia: "Asistencia", herramienta: "Herramientas" };
const DIA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });

/** Multas abiertas, de un tipo o de todos. La API solo se las da a quien gestiona personal. */
export default function FinesTable({ tipo: tipoInicial = "" }: { tipo?: string }) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [multas, setMultas] = useState<Fine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tipo, setTipo] = useState(tipoInicial);
  const [persona, setPersona] = useState("");
  const [estatus, setEstatus] = useState("");
  const [vista, setVista] = useState<Fine | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setMultas(await erpFetch<Fine[]>(tipo ? `fines/type/${tipo}` : "fines", token));
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las multas"));
    }
  }, [token, tipo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!token) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"] });
    socket.on("entity:updated", (cambio: { model?: string }) => {
      if (cambio?.model === "Fine") void cargar();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, cargar]);

  const personas = useMemo(() => {
    const mapa = new Map((multas ?? []).map((m) => [m.usuarioId, m.usuario?.nombre ?? `Persona ${m.usuarioId}`]));
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [multas]);

  const filas = (multas ?? []).filter((m) => (!persona || String(m.usuarioId) === persona) && (!estatus || isPaid(m.estatusPago) === (estatus === "pagada")));

  const columnas: Column<Fine>[] = [
    {
      key: "persona",
      label: "Persona",
      width: 220,
      render: (m) => <PersonCell personaId={m.usuario?.id} name={m.usuario?.nombre ?? "—"} avatarUrl={m.usuario?.avatarUrl} subtitle={tipo ? undefined : (TIPOS[m.tipo] ?? m.tipo)} size={28} />,
    },
    {
      key: "razon",
      label: "Por qué",
      render: (m) => (
        <span className={s.doble}>
          <span className={s.fuerte}>{m.razon}</span>
          {m.descripcion ? <span className={s.tenue}>{m.descripcion}</span> : null}
        </span>
      ),
    },
    { key: "monto", label: "Monto", width: 110, align: "right", render: (m) => <Money value={Number(m.monto)} /> },
    { key: "fecha", label: "Fecha", width: 120, render: (m) => <span className={s.fecha}>{DIA.format(new Date(m.fechaCreacion)).replace(".", "")}</span> },
    {
      key: "estatus",
      label: "Estado",
      width: 120,
      render: (m) => <StatusBadge label={isPaid(m.estatusPago) ? "Pagada" : "Pendiente"} tone={isPaid(m.estatusPago) ? "success" : "warning"} size="sm" dot />,
    },
  ];

  return (
    <Card aria-label="Multas">
      <CardHead title="Multas" subtitle="Lo que se cobró por daño o pérdida, y lo que falta por pagar." />
      {error ? (
        <div className={s.avisos}>
          <Alert
            tone="danger"
            role="alert"
            action={
              <Button size="sm" variant="secondary" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          >
            {error}
          </Alert>
        </div>
      ) : null}
      <ModuleToolbar
        chips={
          <div className={s.filtros}>
            <Select controlSize="sm" aria-label="De qué son las multas" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">De todo tipo</option>
              {Object.entries(TIPOS).map(([clave, nombre]) => (
                <option key={clave} value={clave}>
                  {nombre}
                </option>
              ))}
            </Select>
            <Select controlSize="sm" aria-label="De quién son las multas" value={persona} onChange={(e) => setPersona(e.target.value)}>
              <option value="">De todos</option>
              {personas.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </Select>
            <Select controlSize="sm" aria-label="Estado de las multas" value={estatus} onChange={(e) => setEstatus(e.target.value)}>
              <option value="">Pagadas y pendientes</option>
              <option value="pendiente">Pendientes</option>
              <option value="pagada">Pagadas</option>
            </Select>
          </div>
        }
      />
      {multas === null ? (
        error ? null : (
          <div className={s.carga}>
            <SkeletonRows rows={2} label="Cargando multas" />
          </div>
        )
      ) : (
        <DataTable<Fine>
          columns={columnas}
          rows={filas}
          rowKey={(m) => m.id}
          flush
          ariaLabel="Multas"
          onRowClick={setVista}
          emptyTitle="Sin multas"
          emptyDescription={multas.length > 0 ? "Ninguna con esos filtros." : "Nadie tiene multas de este tipo."}
        />
      )}
      {filas.length > 0 ? <ListFooter total={filas.length} unit={filas.length === 1 ? "multa" : "multas"} /> : null}
      {vista ? (
        <DetalleCajon
          titulo={vista.razon}
          subtitulo={`Multa de ${(TIPOS[vista.tipo] ?? vista.tipo).toLowerCase()}`}
          onCerrar={() => setVista(null)}
          datos={[
            ["Persona", <PersonCell key="p" personaId={vista.usuario?.id} name={vista.usuario?.nombre ?? "—"} avatarUrl={vista.usuario?.avatarUrl} />],
            ["Monto", <Money key="m" value={Number(vista.monto)} />],
            ["Estado", <StatusBadge key="e" label={isPaid(vista.estatusPago) ? "Pagada" : "Pendiente"} tone={isPaid(vista.estatusPago) ? "success" : "warning"} size="sm" dot />],
            ["Fecha", DIA.format(new Date(vista.fechaCreacion)).replace(".", "")],
            ["Qué pasó", vista.descripcion],
          ]}
        />
      ) : null}
    </Card>
  );
}
