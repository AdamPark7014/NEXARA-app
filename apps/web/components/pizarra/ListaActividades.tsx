"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Avatar, Badge, Button, EmptyState, SearchInput, Select, Skeleton, Toolbar, type Tone } from "@/components/base";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { NOMBRE_DE_QUE_ES, VER_ACTIVIDADES, contarPorVer, deQueEsDe, filtrarRenglones, opcionesDeQuien, type RenglonActividad, type TonoRenglon, type VerActividades } from "@/lib/actividades-lista";
import LigarActividad from "./LigarActividad";
import s from "./ListaActividades.module.css";

/** «ANFORA · Planta», «Hotel Centro» o nada: de quién es, en palabras. */
function deQuienTexto(r: RenglonActividad): string | null {
  const partes = [r.cliente, r.proyecto && r.proyecto !== r.cliente ? r.proyecto : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

const TONO: Record<TonoRenglon, Tone> = { bad: "danger", warn: "warning", ok: "success", info: "info", neutral: "neutral" };

/**
 * Una sola lista de actividades (maqueta aprobada por Adam, 11-12-2026): buscador y filtro de persona a la vista,
 * cada renglón dice quién asignó a quién y cómo va, y se abre tocándolo.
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
  onLigado,
  ver: verFuera,
  onVer,
  persona: personaFuera,
  onPersona,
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
  /** Con esto cada renglón se puede ligar a un proyecto o cliente (Adam, 17-12-2026); al guardar, se recarga. */
  onLigado?: () => void;
  /**
   * Filtros manejados desde fuera (la cabecera de «Hoy»: tocar un tipo o la foto de una persona filtra la lista).
   * Sin ellos, la lista los lleva sola.
   */
  ver?: VerActividades;
  onVer?: (v: VerActividades) => void;
  persona?: number | null;
  onPersona?: (id: number | null) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [personaPropia, setPersonaPropia] = useState<number | null>(null);
  const persona = personaFuera !== undefined ? personaFuera : personaPropia;
  const setPersona = (id: number | null) => (onPersona ? onPersona(id) : setPersonaPropia(id));
  // Campo y administrativas separadas, y cada actividad en su vertiente (6.2, 6.3). Solo si la API ya lo dice.
  const [verPropio, setVerPropio] = useState<VerActividades>(verInicial);
  const ver = verFuera ?? verPropio;
  const setVer = (v: VerActividades) => (onVer ? onVer(v) : setVerPropio(v));
  // De qué cliente o proyecto (Adam, 17-12-2026): «que salgan proyectos o clientes o ninguno».
  const [deQuien, setDeQuien] = useState("");
  const [ligando, setLigando] = useState<RenglonActividad | null>(null);
  const conteo = useMemo(() => contarPorVer(renglones ?? []), [renglones]);
  const sabeDondeVive = useMemo(() => (renglones ?? []).some((r) => r.clase || r.vertiente), [renglones]);
  const verActivo: VerActividades = sabeDondeVive ? ver : "todas";
  const opcionesQuien = useMemo(() => opcionesDeQuien(renglones ?? []), [renglones]);
  // Con una API que aún no manda de quién es, no hay a quién filtrar: el filtro no sale.
  const sabeDeQuien = sabeDondeVive && (opcionesQuien.clientes.length > 0 || opcionesQuien.proyectos.length > 0);
  const deQuienActivo = sabeDeQuien ? deQuien : "";

  const personas = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of renglones ?? []) for (const p of r.personas) m.set(p.id, p.nombre);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [renglones]);
  const visibles = useMemo(
    () => (renglones ? filtrarRenglones(renglones, busqueda, persona, verActivo, deQuienActivo) : null),
    [renglones, busqueda, persona, verActivo, deQuienActivo],
  );
  const hayFiltro = Boolean(busqueda) || persona != null || verActivo !== "todas" || Boolean(deQuienActivo);
  const verTodas = () => {
    setBusqueda("");
    setPersona(null);
    setVer("todas");
    setDeQuien("");
  };

  return (
    <div className={s.lista} data-lista-actividades>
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
            {sabeDeQuien ? (
              <Select aria-label="De qué cliente o proyecto" value={deQuienActivo} onChange={(e) => setDeQuien(e.target.value)}>
                <option value="">Todos los clientes y proyectos</option>
                {opcionesQuien.internas ? <option value="sin">Internas, sin cliente ({opcionesQuien.internas})</option> : null}
                {opcionesQuien.clientes.length ? (
                  <optgroup label="Clientes">
                    {opcionesQuien.clientes.map((c) => (
                      <option key={c.valor} value={c.valor}>
                        {c.nombre} ({c.n})
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {opcionesQuien.proyectos.length ? (
                  <optgroup label="Proyectos">
                    {opcionesQuien.proyectos.map((p) => (
                      <option key={p.valor} value={p.valor}>
                        {p.cliente ? `${p.nombre} · ${p.cliente}` : p.nombre} ({p.n})
                      </option>
                    ))}
                  </optgroup>
                ) : null}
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
          <div role="status" aria-busy="true" aria-label="Cargando actividades">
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
              {r.personas[0] ? (
                <span className={s.foto} title={r.personas.map((p) => p.nombre).join(", ")}>
                  <PersonaTocable foto="sola" id={r.personas[0].id} nombre={r.personas[0].nombre} avatarUrl={r.personas[0].avatarUrl}><Avatar name={r.personas[0].nombre} avatarUrl={r.personas[0].avatarUrl} size={40} /></PersonaTocable>
                  {r.personas.length > 1 ? <span className={s.fotoMas}>+{r.personas.length - 1}</span> : null}
                </span>
              ) : (
                <span className={s.foto} aria-hidden="true" />
              )}
              <div className={s.texto}>
                {/* El renglón entero abre la actividad: sin un botón «Abrir» al lado (Adam, 25-12-2026). */}
                <span className={s.titulo} title={r.titulo} data-titulo>
                  <Link href={r.href} className={s.enlace} aria-label={`${boton} ${r.titulo}`}>
                    {r.titulo}
                  </Link>
                </span>
                <span className={s.linea}>{r.linea}</span>
                {r.clase || deQueEsDe(r) ? (
                  <span className={s.etiquetas}>
                    <span className={s.quienTexto}>
                      {[r.clase ? (r.clase === "campo" ? "De campo" : "Administrativa") : null, deQueEsDe(r) ? NOMBRE_DE_QUE_ES[deQueEsDe(r)!] : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {deQuienTexto(r) ? (
                      onLigado ? (
                        <button
                          type="button"
                          className={s.quien}
                          title="Cambiar de qué es"
                          aria-label={`Cambiar de qué es ${r.titulo}: ${deQuienTexto(r)}`}
                          onClick={() => setLigando(r)}
                        >
                          {deQuienTexto(r)}
                        </button>
                      ) : (
                        <span className={s.quienTexto}>{deQuienTexto(r)}</span>
                      )
                    ) : onLigado ? (
                      <button
                        type="button"
                        className={s.ligar}
                        aria-label={`Ligar a cliente o proyecto: ${r.titulo}`}
                        onClick={() => setLigando(r)}
                      >
                        Ligar a cliente o proyecto
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
              <Badge tone={TONO[r.tono]}>{r.estado}</Badge>
              <ChevronRightIcon className={s.flecha} fontSize="small" aria-hidden="true" />
            </li>
          ))}
        </ul>
      )}
      {ligando && onLigado ? (
        <LigarActividad
          actividadId={ligando.id}
          titulo={ligando.titulo}
          onCerrar={() => setLigando(null)}
          onListo={() => {
            setLigando(null);
            onLigado();
          }}
        />
      ) : null}
    </div>
  );
}
