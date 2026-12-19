"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Avatar, Badge, ButtonLink, LinkButton, ModulePage, ModuleToolbar, SearchInput, Segmented, Tabs } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { NOMBRE_DESTINO, NOMBRE_TIPO, ligaDe, listarDocumentos, type DestinoDocumento, type DocumentoFila, type EstadoDocumento } from "@/lib/documentos-api";
import s from "./documentos.module.css";

/** «Míos»: lo que hizo esta persona, también lo que Nexi le dejó ahí (Adam, 19-12-2026). */
type Filtro = "todos" | "MIOS" | DestinoDocumento;

const fecha = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" }).format(new Date(iso)).replace(/\./g, "");

export default function DocumentosPage() {
  const { token } = useUser();
  const [destino, setDestino] = useState<Filtro>("todos");
  const [estado, setEstado] = useState<EstadoDocumento | "todos">("todos");
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [filas, setFilas] = useState<DocumentoFila[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      setFilas(
        await listarDocumentos(token, {
          destino: destino === "todos" || destino === "MIOS" ? null : destino,
          mios: destino === "MIOS",
          estado: estado === "todos" ? null : estado,
          buscar: buscarYa,
        }),
      );
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar los documentos"));
    } finally {
      setCargando(false);
    }
  }, [token, destino, estado, buscarYa]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const nuevo = (
    <ButtonLink variant="primary" href="/erp/documentos/nuevo">
      Nuevo documento
    </ButtonLink>
  );
  const hayFiltro = destino !== "todos" || estado !== "todos" || Boolean(buscarYa.trim());

  return (
    <ModulePage
      title="Documentos"
      description="Cartas, oficios e informes con la portada de las cotizaciones"
      primaryAction={nuevo}
      tabs={
        <Tabs<Filtro>
          ariaLabel="A qué va ligado"
          value={destino}
          onChange={setDestino}
          todasVisibles
          items={[
            { id: "todos", label: "Todos" },
            { id: "MIOS", label: "Míos" },
            { id: "PROYECTO", label: "Proyectos" },
            { id: "SERVICIO", label: "Servicios" },
            { id: "OPERATIVO", label: "Clientes finales" },
            { id: "INTERNO", label: "Internos" },
          ]}
        />
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
      toolbar={
        <ModuleToolbar
          search={<SearchInput placeholder="Buscar folio, asunto o destinatario" aria-label="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}
          end={
            <Segmented<EstadoDocumento | "todos">
              ariaLabel="Estado"
              value={estado}
              onChange={setEstado}
              items={[
                { id: "todos", label: "Todos" },
                { id: "BORRADOR", label: "Borradores" },
                { id: "EMITIDO", label: "Emitidos" },
              ]}
            />
          }
        />
      }
      loading={cargando && !filas}
      empty={!cargando && !error && (filas?.length ?? 0) === 0}
      emptyState={
        hayFiltro
          ? { title: "Nada con estos filtros", description: "Prueba con otro filtro o búsqueda.", tone: "neutral" }
          : { title: "Sin documentos", description: "Una carta, un oficio o un informe sale con la misma portada que las cotizaciones.", action: nuevo, tone: "neutral" }
      }
      listLabel="Documentos"
    >
      <ul className={s.lista} aria-busy={cargando || undefined}>
        {(filas ?? []).map((d) => (
          <li key={d.id}>
            <Link href={`/erp/documentos/${d.id}`} className={s.fila}>
              <span className={s.tipo} aria-hidden="true">
                {NOMBRE_TIPO[d.tipo]?.slice(0, 1) ?? "D"}
              </span>
              <span className={s.principal}>
                <span className={s.titulo}>{d.titulo}</span>
                <span className={s.secundario}>
                  {d.folio} · {NOMBRE_TIPO[d.tipo] ?? d.tipo}
                  {d.destinatario ? ` · Para ${d.destinatario}` : ""}
                </span>
              </span>
              <span className={s.liga}>
                <span className={s.ligaDestino}>{NOMBRE_DESTINO[d.destino]}</span>
                <span className={s.ligaNombre}>{ligaDe(d)}</span>
              </span>
              <span className={s.lado}>
                <Badge size="sm" tone={d.estado === "EMITIDO" ? "success" : "neutral"}>
                  {d.estado === "EMITIDO" ? "Emitido" : "Borrador"}
                </Badge>
                <span className={s.secundario}>{fecha(d.emitidoAt ?? d.updatedAt)}</span>
              </span>
              {d.autor ? <Avatar name={d.autor.nombre} avatarUrl={d.autor.avatarUrl} size={28} title={d.autor.nombre} /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </ModulePage>
  );
}
