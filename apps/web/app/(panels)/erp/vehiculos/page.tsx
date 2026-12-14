"use client";

import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { useCallback, useDeferredValue, useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import InlineAlert from "@/components/ui/InlineAlert";
import DataTable, { Tag, type Column } from "@/components/ui/DataTable";
import { ButtonLink, PageHead, SkeletonRows, Stat, StatRow, Tabs, type StatTone, type TabItem } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { Aviso } from "@/components/mesa-contable/piezas";
import { Barra, c, v } from "@/components/vehiculos/piezas";
import { pesos, pesos2 } from "@/lib/costos";
import { formatApiError } from "@/lib/erp-api";
import { usePantallaChica } from "@/lib/recursos-ui";
import {
  MIS_VEHICULOS_PATH,
  VEHICULOS_GPS_PATH,
  VEHICULOS_PATH,
  VEHICULOS_REVISION_PATH,
  puedeGestionarInventarioVehiculos,
  puedeRevisarVehiculos,
  puedeVerGpsDireccion,
} from "@/lib/recursos-core";
import {
  etiquetaEstatus,
  formatoFecha,
  formatoKm,
  listarFlotilla,
  nivelDeCombustible,
  type VehiculoFlota,
} from "@/lib/vehiculos-api";
import {
  getFlotillaMes,
  km,
  kmPorLitro,
  mesActual,
  mesesRecientes,
  nombreMes,
  repartoDelMes,
  textoServicio,
  type FlotillaMes,
} from "@/lib/vehiculos-ficha";
import styles from "./vehiculos-core.module.css";
import ExcelExportadorDinamico from "@/components/excel/ExcelExportadorDinamico";

/** El título de sección va a 14 px: el máximo del capataz son 5 tamaños de letra por pantalla. */
const SECCION_COMPACTA = { "--ui-section-title": "var(--ui-text-base)" } as CSSProperties;

type Filtro = "todos" | "disponibles" | "uso" | "fuera";

type SeccionVehiculos = "flotilla" | "mis" | "revision" | "mapa";
const RUTA_SECCION: Record<SeccionVehiculos, string> = {
  flotilla: VEHICULOS_PATH,
  mis: MIS_VEHICULOS_PATH,
  revision: VEHICULOS_REVISION_PATH,
  mapa: VEHICULOS_GPS_PATH,
};

/** `alAbrir`: la cifra lleva a su detalle (baja al reparto del costo o filtra la lista); `activa` marca el filtro puesto. */
type CifraFlotilla = { texto: string; cifra: string | number; tono: StatTone; alAbrir?: () => void; activa?: boolean };

const ID_REPARTO = "reparto-del-costo";

function grupoDe(v: VehiculoFlota): Exclude<Filtro, "todos"> | null {
  if (v.disponible) return "disponibles";
  const { variante } = etiquetaEstatus(v.estatus);
  if (variante === "warning" || variante === "danger" || !v.activo) return "fuera";
  if (v.conductor || variante === "accent") return "uso";
  return null;
}

function EstadoVehiculo({ v }: { v: VehiculoFlota }) {
  const est = etiquetaEstatus(v.estatus);
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <Tag variant={v.disponible ? "positive" : est.variante} dot>
        {v.disponible ? "Disponible" : est.texto}
      </Tag>
      {v.tieneRastreador && (
        <span title={`Rastreador GPS: ${v.gpsProveedor || "instalado"}`}>
          <Tag variant="neutral" size="sm">GPS</Tag>
        </span>
      )}
    </span>
  );
}

/**
 * Flotilla en Core (`/erp/vehiculos`): qué hay, quién lo trae, cuándo vuelve, cuánto cuesta cada
 * kilómetro y a dónde se fue el costo del mes. El dinero solo lo ve quien ya ve costos completos.
 */
export default function VehiculosPage() {
  const router = useRouter();
  const { user } = useUser();
  const token = user?.token ?? "";
  const verGps = puedeVerGpsDireccion(user);
  const puedeAlta = puedeGestionarInventarioVehiculos(user);
  const pantallaChica = usePantallaChica();
  // Sin lectura de la flotilla (ventas, diseño, RH) se abre «Mis vehículos»: aquí solo había un 403 (07-12).
  const { hidden: ocultos, listo: navLista } = useHiddenModuleIds();
  const sinFlotilla = ocultos.has("erp-vehiculos:flotilla");
  useEffect(() => {
    if (sinFlotilla) router.replace(MIS_VEHICULOS_PATH);
  }, [sinFlotilla, router]);

  const [vehiculos, setVehiculos] = useState<VehiculoFlota[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const busquedaDiferida = useDeferredValue(busqueda);

  const [mes, setMes] = useState(() => mesActual());
  const [datosMes, setDatosMes] = useState<FlotillaMes | null>(null);
  // Mientras llegan las cifras del mes su lugar queda apartado: al aparecer no empujan la lista.
  const [mesResuelto, setMesResuelto] = useState(false);
  const meses = useMemo(() => mesesRecientes(6), []);

  const cargar = useCallback(async () => {
    if (!token || !navLista || sinFlotilla) return;
    setCargando(true);
    setError(null);
    try {
      setVehiculos(await listarFlotilla(token));
      setCargadoUnaVez(true);
    } catch (e) {
      // Un refresco fallido no borra la lista que ya se veía.
      setError(formatApiError(e, "No se pudo cargar la flotilla"));
    } finally {
      setCargando(false);
    }
  }, [token, navLista, sinFlotilla]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Va aparte: si falla, la flotilla de siempre se sigue viendo.
  useEffect(() => {
    if (!token || !navLista || sinFlotilla) return;
    let vivo = true;
    getFlotillaMes(token, mes)
      .then((d) => vivo && setDatosMes(d?.resumen ? d : null))
      .catch(() => vivo && setDatosMes(null))
      .finally(() => vivo && setMesResuelto(true));
    return () => {
      vivo = false;
    };
  }, [token, mes, navLista, sinFlotilla]);

  const veCostos = Boolean(datosMes?.acceso?.veCostos);
  const delMes = useMemo(() => new Map((datosMes?.vehiculos ?? []).map((x) => [x.id, x])), [datosMes]);
  const reparto = datosMes && veCostos ? repartoDelMes(datosMes.reparto) : null;

  const kpis = useMemo(() => {
    const cuenta = { disponibles: 0, uso: 0, fuera: 0 };
    for (const v of vehiculos) {
      const g = grupoDe(v);
      if (g) cuenta[g] += 1;
    }
    return { total: vehiculos.length, ...cuenta };
  }, [vehiculos]);

  // Las cifras del encabezado: el costo del mes para quien ve dinero; para el resto, cuántos vehículos hay y en qué estado.
  const bajarAlReparto = reparto
    ? () => document.getElementById(ID_REPARTO)?.scrollIntoView({ behavior: "smooth", block: "start" })
    : undefined;
  const filtrar = (f: Filtro) => () => setFiltro((actual) => (actual === f ? "todos" : f));
  const cifras: CifraFlotilla[] =
    veCostos && datosMes
      ? [
          { cifra: pesos(datosMes.resumen.costoMes), texto: "Costo de la flotilla en el mes", tono: "default", alAbrir: bajarAlReparto },
          { cifra: km(datosMes.resumen.km), texto: "Recorridos, de las fotos del tablero", tono: "default", alAbrir: bajarAlReparto },
          { cifra: pesos2(datosMes.resumen.porKm), texto: "Por kilómetro, en promedio", tono: "default", alAbrir: bajarAlReparto },
          { cifra: pesos(datosMes.resumen.aIndirectos), texto: "Se va a indirectos", tono: "warning", alAbrir: bajarAlReparto },
        ]
      : [
          { cifra: kpis.total, texto: "Vehículos", tono: "default", alAbrir: filtrar("todos"), activa: filtro === "todos" },
          { cifra: kpis.disponibles, texto: "Disponibles", tono: "success", alAbrir: filtrar("disponibles"), activa: filtro === "disponibles" },
          { cifra: kpis.uso, texto: "En uso", tono: "default", alAbrir: filtrar("uso"), activa: filtro === "uso" },
          ...(kpis.fuera > 0
            ? [{ cifra: kpis.fuera, texto: "Fuera de servicio", tono: "warning" as const, alAbrir: filtrar("fuera"), activa: filtro === "fuera" }]
            : []),
          ...(datosMes?.resumen
            ? [{ cifra: km(datosMes.resumen.km), texto: "Recorridos en el mes", tono: "default" as const }]
            : mesResuelto || sinFlotilla
              ? []
              : [{ cifra: "—", texto: "Recorridos en el mes", tono: "default" as const }]),
        ];

  const seccionesVisibles: TabItem<SeccionVehiculos>[] = [
    { id: "flotilla", label: "Flotilla" },
    { id: "mis", label: "Mis vehículos" },
    ...(puedeRevisarVehiculos(user) ? [{ id: "revision" as const, label: "Revisión" }] : []),
    ...(verGps ? [{ id: "mapa" as const, label: "Mapa" }] : []),
  ];

  const visibles = useMemo(() => {
    const q = busquedaDiferida.trim().toLowerCase();
    return vehiculos.filter((v) => {
      if (filtro !== "todos" && grupoDe(v) !== filtro) return false;
      if (!q) return true;
      return [v.nombre, v.placas, v.conductor?.nombre]
        .filter(Boolean)
        .some((t) => String(t).toLowerCase().includes(q));
    });
  }, [vehiculos, filtro, busquedaDiferida]);

  const abrirFicha = useCallback((v: VehiculoFlota) => router.push(`${VEHICULOS_PATH}/${v.id}`), [router]);

  const columnas = useMemo<Column<VehiculoFlota>[]>(
    () => [
      {
        key: "vehiculo",
        label: "Vehículo",
        render: (v) => (
          <div className={styles.filaVehiculo}>
            <span className={styles.nombre}>{v.nombre}</span>
            <span className={styles.placas}>{v.placas || "sin placas"}</span>
          </div>
        ),
      },
      { key: "estado", label: "Estado", render: (v) => <EstadoVehiculo v={v} /> },
      {
        key: "conductor",
        label: "Lo trae",
        render: (v) =>
          v.conductor ? (
            <div className={styles.filaVehiculo}>
              <span>{v.conductor.nombre}</span>
              {v.proximaDevolucion ? (
                <span className={styles.mini}>devuelve {formatoFecha(v.proximaDevolucion)}</span>
              ) : v.desde ? (
                <span className={styles.mini}>desde {formatoFecha(v.desde)}</span>
              ) : null}
            </div>
          ) : (
            <span className={styles.tenue}>—</span>
          ),
      },
      {
        key: "odometro",
        label: "Odómetro",
        numeric: true,
        render: (v) => (
          <div className={styles.filaVehiculo} style={{ alignItems: "flex-end" }}>
            <span>{formatoKm(v.odometroUltimo)}</span>
            {v.combustibleUltimoPct !== null && (
              <span className={styles.mini}>Tanque {nivelDeCombustible(v.combustibleUltimoPct)}</span>
            )}
          </div>
        ),
      },
      {
        key: "kmMes",
        label: "Km del mes",
        numeric: true,
        render: (v) => {
          const fila = delMes.get(v.id);
          return fila?.kmDelMes ? fila.kmDelMes.toLocaleString("es-MX") : <span className={styles.tenue}>—</span>;
        },
      },
      ...(veCostos
        ? [
            {
              key: "porKm",
              label: "Costo por km",
              numeric: true,
              render: (v: VehiculoFlota) => {
                const porKm = delMes.get(v.id)?.porKm;
                return porKm != null ? <strong>{pesos2(porKm)}</strong> : <span className={styles.tenue}>—</span>;
              },
            } satisfies Column<VehiculoFlota>,
          ]
        : []),
      {
        key: "rendimiento",
        label: "Rendimiento real",
        numeric: true,
        render: (v) => {
          const fila = delMes.get(v.id);
          if (!fila?.rendimientoReal && !fila?.rendimientoOficial) return <span className={styles.tenue}>—</span>;
          return (
            <div className={styles.filaVehiculo} style={{ alignItems: "flex-end" }}>
              <span>{kmPorLitro(fila.rendimientoReal)}</span>
              {fila.rendimientoOficial ? <span className={styles.mini}>oficial {fila.rendimientoOficial}</span> : null}
            </div>
          );
        },
      },
      {
        key: "servicio",
        label: "Próximo servicio",
        render: (v) => {
          const proximo = delMes.get(v.id)?.proximoServicio;
          if (!proximo) return <span className={styles.tenue}>—</span>;
          return (
            <span
              style={
                proximo.estado === "VENCIDO"
                  ? { color: "var(--ui-danger-text, #8f2626)", fontWeight: 600 }
                  : proximo.estado === "PRONTO"
                    ? { color: "var(--ui-warning-text)", fontWeight: 500 }
                    : undefined
              }
            >
              {textoServicio(proximo)}
            </span>
          );
        },
      },
    ],
    [delMes, veCostos],
  );

  const chips: { key: Filtro; label: string; cuenta: number }[] = [
    { key: "todos", label: "Todos", cuenta: kpis.total },
    { key: "disponibles", label: "Libres", cuenta: kpis.disponibles },
    { key: "uso", label: "Ocupados", cuenta: kpis.uso },
    ...(kpis.fuera > 0 ? [{ key: "fuera" as const, label: "Taller o baja", cuenta: kpis.fuera }] : []),
  ];

  const primeraCarga = cargando && !cargadoUnaVez;
  const hayFiltro = filtro !== "todos" || busqueda.trim() !== "";

  return (
    <div className={`${styles.wrap} ${styles.flotilla}`}>
      <PageHead
        eyebrow={datosMes ? nombreMes(datosMes.mes) : "Core · Vehículos"}
        title="Vehículos"
        description="Cuánto cuesta cada kilómetro, a qué trabajo se fue y cuándo le toca servicio a cada vehículo."
        secondaryActions={
          <>
            <Button variant="ghost" onClick={() => void cargar()} disabled={cargando}>
              {cargando && cargadoUnaVez ? "Actualizando…" : "Actualizar"}
            </Button>
            {verGps && (
              <Button variant="secondary" onClick={() => router.push(VEHICULOS_GPS_PATH)}>
                GPS
              </Button>
            )}
          </>
        }
        primaryAction={
          puedeAlta ? (
            <ButtonLink href={`${VEHICULOS_PATH}/nuevo`} variant="primary">
              Agregar vehículo
            </ButtonLink>
          ) : undefined
        }
        tabs={
          <Tabs
            ariaLabel="Vehículos"
            value="flotilla"
            onChange={(id) => router.push(RUTA_SECCION[id])}
            todasVisibles
            items={seccionesVisibles}
          />
        }
      />

      <StatRow ariaLabel="Resumen de la flotilla" cols={cifras.length}>
        {cifras.map((k) => (
          <Stat
            key={k.texto}
            as={k.alAbrir ? undefined : "article"}
            label={k.texto}
            value={k.cifra}
            tone={k.tono}
            onClick={k.alAbrir}
            pressed={k.activa}
            loading={cargando && !cargadoUnaVez && !datosMes}
          />
        ))}
      </StatRow>

      {error && cargadoUnaVez && (
        <div style={{ marginBottom: 24 }}>
          <InlineAlert
            message={error}
            variant="warning"
            action={
              <Button size="sm" variant="ghost" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          />
        </div>
      )}

      <Section
        title={primeraCarga ? "Cargando flotilla…" : `${visibles.length} de ${vehiculos.length} vehículos`}
        flush
        style={SECCION_COMPACTA}
        // Excel junto a la lista que exporta: arriba del título empujaba la página al cargar (salto de 0.24).
        actions={vehiculos.length ? (
          <ExcelExportadorDinamico
              preferenciaKey="nx-excel-cols-vehiculos"
              titulo="Flotilla"
              filename="vehiculos"
              rows={vehiculos.map((v) => ({
                fecha: String(v.desde ?? "").slice(0, 10),
                placas: v.placas ?? "",
                nombre: v.nombre ?? "",
                estado: v.estatus ?? "",
                responsable: v.conductor?.nombre ?? "",
              }))}
              getFecha={(r) => r.fecha || null}
              getPersonaArea={(r) => `${r.responsable} ${r.nombre}`}
              estadoKey="estado"
              columns={[
                { key: "placas", label: "Placas" },
                { key: "nombre", label: "Vehículo" },
                { key: "estado", label: "Estado" },
                { key: "responsable", label: "Conductor" },
                { key: "fecha", label: "Desde" },
              ]}
            />
        ) : undefined}
      >
        {vehiculos.length > 0 && (
          <div className={styles.filtros}>
            <input
              type="search"
              className={styles.busqueda}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, placas o conductor…"
              aria-label="Buscar vehículo"
            />
            <div className={styles.chips} role="group" aria-label="Filtrar por estado">
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`${styles.chip} ${filtro === c.key ? styles.chipActivo : ""}`}
                  aria-pressed={filtro === c.key}
                  onClick={() => setFiltro(c.key)}
                >
                  {c.label}
                  <span className={styles.chipCuenta}>{c.cuenta}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {primeraCarga ? (
          <div className={styles.cuerpoLista}>
            <SkeletonRows rows={5} label="Cargando flotilla" />
          </div>
        ) : error && vehiculos.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState
              title="No se pudo cargar la flotilla"
              description={error}
              variant="compact"
              action={
                <Button size="sm" variant="secondary" onClick={() => void cargar()}>
                  Reintentar
                </Button>
              }
            />
          </div>
        ) : visibles.length === 0 && hayFiltro ? (
          <div style={{ padding: 20 }}>
            <EmptyState
              title="Ningún vehículo coincide"
              description="Prueba con otro nombre o quita el filtro de estado."
              variant="compact"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setBusqueda("");
                    setFiltro("todos");
                  }}
                >
                  Quitar filtros
                </Button>
              }
            />
          </div>
        ) : pantallaChica && visibles.length > 0 ? (
          <div className={styles.cuerpoLista}>
            <ul className={styles.tarjetas} aria-label="Vehículos">
              {visibles.map((v) => (
                <li key={v.id}>
                  <button type="button" className={styles.tarjeta} onClick={() => abrirFicha(v)}>
                    <span className={styles.viajeTop} style={{ width: "100%" }}>
                      <span className={styles.filaVehiculo}>
                        <span className={styles.nombre}>{v.nombre}</span>
                        <span className={styles.placas}>{v.placas || "sin placas"}</span>
                      </span>
                      <EstadoVehiculo v={v} />
                    </span>
                    <span className={styles.tarjetaPie}>
                      <span>{v.conductor ? `Lo trae ${v.conductor.nombre}` : "Sin conductor"}</span>
                      <span>{formatoKm(v.odometroUltimo)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <DataTable
            columns={columnas}
            rows={visibles}
            rowKey={(v) => v.id}
            density="compact"
            ariaLabel="Flotilla"
            onRowClick={abrirFicha}
            emptyTitle="Sin vehículos"
            emptyDescription={
              puedeAlta ? "Agrega la primera unidad con su manual desde «Agregar vehículo», arriba." : "La flotilla está vacía."
            }
          />
        )}
      </Section>

      {datosMes && (reparto || datosMes.avisos.length) ? (
        <div className={v.columnas}>
          {reparto ? (
            <section id={ID_REPARTO} className={c.card} style={{ flex: "999 1 560px", minWidth: 0, scrollMarginTop: 72 }}>
              <div className={v.cabecera}>
                <h2 className={v.titulo}>A dónde se fue el costo este mes</h2>
                <select className={v.selectorMes} value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes">
                  {meses.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.texto}
                    </option>
                  ))}
                </select>
              </div>
              <p className={v.nota}>Lo que va a un proyecto es costo directo. La oficina y el tiempo parado se van a indirectos.</p>
              <Barra
                etiqueta={`Reparto del costo de la flotilla: ${reparto.renglones.map((r) => `${r.nombre} ${r.pct} por ciento`).join(", ")}`}
                partes={reparto.renglones.map((r) => ({ tono: r.tono, pct: r.pct }))}
              />
              {reparto.renglones.map((r) => (
                <div className={v.renglon} key={r.id}>
                  <span className={v.punto} data-tono={r.tono} aria-hidden="true" />
                  <div className={v.renglonTexto}>
                    <b>{r.nombre}</b>
                    <span>{r.nota}</span>
                  </div>
                  <span className={v.renglonDato}>{r.km == null ? "—" : km(r.km)}</span>
                  <span className={v.renglonImporte}>{pesos(r.importe)}</span>
                </div>
              ))}
            </section>
          ) : null}
          {datosMes.avisos.length ? (
            <section className={c.card} style={{ flex: "1 1 320px", minWidth: 0 }}>
              <h2 className={v.titulo} style={{ marginBottom: 10 }}>
                Requiere atención
              </h2>
              <div className={c.notas} style={{ marginTop: 0 }}>
                {datosMes.avisos.map((a) => (
                  <Link key={`${a.vehicleId}-${a.titulo}`} href={`${VEHICULOS_PATH}/${a.vehicleId}`} style={{ textDecoration: "none", color: "inherit" }}>
                    <Aviso tono={a.tono} titulo={`${a.titulo}.`}>
                      {a.texto}
                    </Aviso>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
