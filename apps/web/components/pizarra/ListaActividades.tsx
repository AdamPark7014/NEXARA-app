"use client";

import { useMemo, useState } from "react";
import { Badge, Button, ButtonLink, EmptyState, SearchInput, Select, Skeleton, Toolbar, type Tone } from "@/components/base";
import { NOMBRE_DE_QUE_ES, VER_ACTIVIDADES, contarPorVer, deQueEsDe, filtrarRenglones, type RenglonActividad, type TonoRenglon, type VerActividades } from "@/lib/actividades-lista";
import s from "./ListaActividades.module.css";

const TONO: Record<TonoRenglon, Tone> = { bad: "danger", warn: "warning", ok: "success", info: "info", neutral: "neutral" };

/**
 * Una sola lista de actividades (maqueta aprobada por Adam, 11-12-2026): buscador y filtro de persona a la vista,
 * cada renglón dice quién asignó a quién y cómo va, y lleva un solo botón.
 */
export default function ListaActividades({
  renglones,
  cargando,
  error,
  onReintentar,
  vacio,
  boton = "Abrir",
  etiqueta,
  verInicial = "todas",
}: {
  renglones: RenglonActividad[] | null;
  cargando: boolean;
  error: string | null;
  onReintentar: () => void;
  vacio: string;
  boton?: string;
  etiqueta: string;
  /** Con qué filtro abre (desde el Inicio: «Traslados 4» abre solo traslados). */
  verInicial?: VerActividades;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [persona, setPersona] = useState<number | null>(null);
  // Campo y administrativas separadas, y cada actividad en su vertiente (6.2, 6.3). Solo si la API ya lo dice.
  const [ver, setVer] = useState<VerActividades>(verInicial);
  const conteo = useMemo(() => contarPorVer(renglones ?? []), [renglones]);
  const sabeDondeVive = useMemo(() => (renglones ?? []).some((r) => r.clase || r.vertiente), [renglones]);
  const verActivo: VerActividades = sabeDondeVive ? ver : "todas";

  const personas = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of renglones ?? []) for (const p of r.personas) m.set(p.id, p.nombre);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [renglones]);
  const visibles = useMemo(
    () => (renglones ? filtrarRenglones(renglones, busqueda, persona, verActivo) : null),
    [renglones, busqueda, persona, verActivo],
  );
  const hayFiltro = Boolean(busqueda) || persona != null || verActivo !== "todas";
  const verTodas = () => {
    setBusqueda("");
    setPersona(null);
    setVer("todas");
  };

  return (
    <div className={s.lista}>
      <Toolbar
        end={
          <>
            {sabeDondeVive ? (
              <Select aria-label="Qué actividades ver" value={verActivo} onChange={(e) => setVer(e.target.value as VerActividades)}>
                <option value="todas">Todas ({conteo.todas})</option>
                {VER_ACTIVIDADES.map((g) => (
                  <optgroup key={g.grupo} label={g.grupo}>
                    {g.opciones.map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.nombre} ({conteo[o.valor]})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            ) : null}
            <Select
              aria-label="Filtrar por persona"
              value={persona == null ? "" : String(persona)}
              onChange={(e) => setPersona(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Todas las personas</option>
              {personas.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </Select>
          </>
        }
      >
        <SearchInput placeholder="Buscar actividad o persona" aria-label="Buscar actividad o persona" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </Toolbar>

      {visibles == null ? (
        cargando ? (
          <div aria-busy="true" aria-label="Cargando actividades">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className={s.renglon}>
                <div className={s.texto}>
                  <Skeleton width="60%" height={14} />
                  <Skeleton width="40%" height={12} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className={s.error} role="alert">
            <span>{error ?? "No pudimos cargar las actividades."}</span>
            <Button size="sm" onClick={onReintentar}>
              Reintentar
            </Button>
          </div>
        )
      ) : visibles.length === 0 ? (
        <EmptyState
          title={hayFiltro ? "Nada coincide con la búsqueda" : vacio}
          action={
            hayFiltro ? (
              <Button size="sm" onClick={verTodas}>
                Ver todas
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className={s.renglones} aria-label={etiqueta}>
          {visibles.map((r) => (
            <li key={r.id} className={s.renglon}>
              <div className={s.texto}>
                <span className={s.titulo} title={r.titulo}>
                  {r.titulo}
                </span>
                <span className={s.linea}>{r.linea}</span>
                {r.clase || deQueEsDe(r) ? (
                  <span className={s.etiquetas}>
                    {r.clase ? <Badge tone="neutral">{r.clase === "campo" ? "De campo" : "Administrativa"}</Badge> : null}
                    {deQueEsDe(r) ? <Badge tone="neutral">{NOMBRE_DE_QUE_ES[deQueEsDe(r)!]}</Badge> : null}
                  </span>
                ) : null}
              </div>
              <Badge tone={TONO[r.tono]}>{r.estado}</Badge>
              <ButtonLink href={r.href} size="sm" variant="secondary" aria-label={`${boton} ${r.titulo}`}>
                {boton}
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
