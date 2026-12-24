"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Avatar, Badge, Button, EmptyState, FilterChip, FilterChips, LinkButton, SearchInput, SkeletonRows, TarjetaFila } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { cargarPersonal, type PersonaRh } from "@/lib/incidencias-rh";
import { contar } from "@/lib/plural";
import s from "./incidencias.module.css";

const plano = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** La plantilla vista desde aquí: a quién le faltan papeles y quién lleva incidencias. */
export default function Personal({ token }: { token: string }) {
  const [gente, setGente] = useState<PersonaRh[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [ver, setVer] = useState<"todas" | "incompletos" | "con">("todas");
  const [buscar, setBuscar] = useState("");

  useEffect(() => {
    let vivo = true;
    setError(null);
    cargarPersonal(token)
      .then((p) => vivo && setGente(p))
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo cargar el personal.")));
    return () => {
      vivo = false;
    };
  }, [token, intento]);

  const visibles = useMemo(() => {
    const q = plano(buscar.trim());
    return (gente ?? []).filter(
      (p) =>
        (ver === "todas" || (ver === "incompletos" ? p.falta.length > 0 : p.incidencias90 > 0)) && (!q || plano(`${p.nombre} ${p.puesto ?? ""}`).includes(q)),
    );
  }, [gente, ver, buscar]);

  return (
    <>
      <div className={s.filtros}>
        <FilterChips ariaLabel="A quién ver">
          <FilterChip active={ver === "todas"} count={gente?.length} dot="neutral" onClick={() => setVer("todas")}>
            Todas
          </FilterChip>
          <FilterChip active={ver === "incompletos"} count={gente?.filter((p) => p.falta.length).length} dot="warning" onClick={() => setVer("incompletos")}>
            Expediente incompleto
          </FilterChip>
          <FilterChip active={ver === "con"} count={gente?.filter((p) => p.incidencias90).length} dot="info" onClick={() => setVer("con")}>
            Con incidencias
          </FilterChip>
        </FilterChips>
        <SearchInput placeholder="Nombre o puesto" aria-label="Buscar en el personal" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      </div>
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => setIntento((n) => n + 1)}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : !gente ? (
        <SkeletonRows rows={6} label="Cargando el personal" />
      ) : visibles.length ? (
        <ul className={s.rejilla} aria-label="Personal">
          {visibles.map((p) => (
            <TarjetaFila key={p.id} href={`/erp/hr/${p.id}`}>
              <span className={s.fila}>
                <Avatar name={p.nombre} url={p.avatarUrl} size={38} />
                <span className={s.texto}>
                  <b>{p.nombre}</b>
                  <span>
                    {[p.puesto, p.incidencias90 ? `${contar(p.incidencias90, "incidencia")} en 90 días` : null].filter(Boolean).join(" · ") ||
                      "Sin puesto registrado"}
                  </span>
                </span>
                {p.falta.length ? (
                  <Badge tone="warning" dot title={`Falta: ${p.falta.join(", ")}`}>
                    {p.falta.length === 1 ? `Falta ${p.falta[0]}` : `Faltan ${p.falta.length} datos`}
                  </Badge>
                ) : (
                  <Badge tone="success" dot>
                    Completo
                  </Badge>
                )}
              </span>
            </TarjetaFila>
          ))}
        </ul>
      ) : (
        <EmptyState
          tone="neutral"
          title={
            buscar.trim() ? "Nadie con esa búsqueda" : ver === "incompletos" ? "Todos los expedientes están completos" : "Nadie tiene incidencias en 90 días"
          }
          action={
            <Button
              onClick={() => {
                setBuscar("");
                setVer("todas");
              }}
            >
              Ver a todos
            </Button>
          }
        />
      )}
    </>
  );
}
