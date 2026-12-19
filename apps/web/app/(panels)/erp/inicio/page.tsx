"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ModuloTile from "@/components/ui/ModuloTile";
import { ShellIcon } from "@/components/app-shell/ShellIcons";
import { useMenuDeCuadros } from "@/components/app-shell/menu-context";
import { useUser } from "@/components/UserContext";
import { ANCHO_CUADROS_FLUIDOS, columnasDeCuadros, cuadrosDeModulos, cuadrosDeVertiente, saludo, type CuadroDeVertiente } from "@/lib/inicio-cuadros";
import { atajosDeVertiente } from "@/lib/inicio-atajos";
import { ROLES_DE_OBRA } from "@/lib/direccion-api";
import { resolveV2RoleKey } from "@/lib/rbac/role-mapping";
import {
  cifrasDeOperativo,
  cifrasDeProyectos,
  cifrasDeServicios,
  type CifrasOperativo,
  type CifrasProyectos,
  type CifrasServicios,
} from "@/lib/inicio-cifras";
import { listarProyectos } from "@/lib/proyectos-api";
import { serviciosApi } from "@/lib/servicios-api";
import { fetchTeamBoard } from "@/lib/team-board-api";
import { resumenOperativo, type ResumenOperativo } from "@/lib/operativo-api";
import { asistenciaDeHoy, veAsistenciaDelEquipo } from "@/lib/inicio-asistencia";
import { listMyPendingApprovals } from "@/lib/workflow-api";
import { canUserAccessPath } from "@/lib/user-access";
import styles from "./inicio.module.css";

/**
 * Inicio de cuadros (fila 1.3, maqueta «Inicio» aprobada por Adam el 16-12-2026): cuatro cuadros grandes (las cuatro áreas, 18-12-2026) con sus tres
 * cifras y cuatro atajos, lo que te toca decidir arriba y, debajo, los módulos de tu puesto. Es el menú de Core (no
 * hay barra lateral). Las cifras salen de las mismas llamadas que ya usa cada módulo; cada una falla sola y, si no
 * llega, su cuadro se queda sin números en vez de enseñar un cero que no es.
 */

/** `href`: cada cifra abre su lista (capataz 19-12: «cada número debe abrir su lista ya filtrada»). */
type Cifra = { valor: number | string; etiqueta: string; tono?: "alerta" | "peligro"; href?: string };

const EQUIPO = "/erp/pizarra?vista=equipo";

type Cifras = {
  proyectos?: CifrasProyectos | null;
  servicios?: CifrasServicios | null;
  servicioGestiona?: boolean;
  operativo?: CifrasOperativo | null;
  /** Clientes finales, ventas, tareas y prospectos de Operativo: cifras de Interna y Comercial. */
  resumen?: ResumenOperativo | null;
  asistencia?: { presentes: number; total: number } | null;
  decidir?: number | null;
};

const callado = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

function useCifras(
  token: string | null | undefined,
  vertientes: readonly CuadroDeVertiente[],
  user: Parameters<typeof asistenciaDeHoy>[1] | null | undefined,
): Cifras {
  const [cifras, setCifras] = useState<Cifras>({});
  const claves = vertientes.map((v) => v.clave).join(",");
  const conAsistencia = veAsistenciaDelEquipo(user);
  useEffect(() => {
    // Tere no tiene cuadros grandes pero sí supervisa la asistencia de todos: su cifra también sale.
    if (!token || (!claves && !conAsistencia)) return;
    let vivo = true;
    const poner = (parte: Cifras) => vivo && setCifras((c) => ({ ...c, ...parte }));
    if (claves.includes("proyectos")) {
      void callado(listarProyectos(token)).then((filas) => poner({ proyectos: Array.isArray(filas) ? cifrasDeProyectos(filas) : null }));
    }
    if (claves.includes("servicios")) {
      void callado(serviciosApi.panel(token)).then((p) => poner({ servicios: cifrasDeServicios(p), servicioGestiona: p?.nivel === "gestion" }));
    }
    if (claves.includes("operativo") || claves.includes("proyectos") || claves.includes("servicios")) {
      void callado(fetchTeamBoard(token)).then((b) => poner({ operativo: cifrasDeOperativo(b) }));
    }
    // El resumen de Operativo es de quien abre Operativo: al técnico la API le responde 403 (capataz por rol, 19-12).
    if ((claves.includes("operativo") || claves.includes("comercial")) && canUserAccessPath(user as Parameters<typeof canUserAccessPath>[0], "/erp/operativo")) {
      void callado(resumenOperativo(token)).then((r) => poner({ resumen: r }));
    }
    // La misma gente que Asistencias, sin contarse a sí mismo; solo para quien ve a su equipo ahí.
    if (conAsistencia && user) void callado(asistenciaDeHoy(token, user)).then((a) => poner({ asistencia: a }));
    void callado(listMyPendingApprovals(token)).then((r) => poner({ decidir: Array.isArray(r) ? r.length : null }));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `user` cambia de identidad en cada render; basta el id.
  }, [token, claves, conAsistencia, user?.id]);
  return cifras;
}

function cifrasDe(clave: CuadroDeVertiente["clave"], c: Cifras): Cifra[] | null {
  if (clave === "proyectos" && c.proyectos) {
    return [
      { valor: c.proyectos.enObra, etiqueta: "en obra" },
      { valor: c.proyectos.porCerrar, etiqueta: "por cerrar" },
      { valor: c.proyectos.enRiesgo, etiqueta: "en riesgo", tono: c.proyectos.enRiesgo ? "peligro" : undefined },
    ];
  }
  if (clave === "servicios" && c.servicios) {
    return [
      { valor: c.servicios.clientes, etiqueta: "clientes" },
      { valor: c.servicios.ticketsAbiertos, etiqueta: "tickets abiertos" },
      { valor: c.servicios.anteriores, etiqueta: "anteriores" },
    ];
  }
  if (clave === "operativo" && c.operativo) {
    return [
      { valor: c.resumen?.tareasAbiertas ?? c.operativo.porTipo.TAREA, etiqueta: "tareas", href: `${EQUIPO}&de=TAREA` },
      { valor: c.operativo.trasladosInternos, etiqueta: "traslados", href: `${EQUIPO}&de=TRASLADO` },
      { valor: c.operativo.vanTarde, etiqueta: "van tarde", tono: c.operativo.vanTarde ? "peligro" : undefined, href: `${EQUIPO}&ver=tarde` },
    ];
  }
  if (clave === "comercial" && c.resumen) {
    return [
      { valor: c.resumen.clientesFinales, etiqueta: "clientes finales" },
      { valor: c.resumen.comercialAbiertas, etiqueta: "ventas abiertas" },
      { valor: c.resumen.prospectos ?? 0, etiqueta: "prospectos" },
    ];
  }
  return null;
}

function cifraDeAtajo(clave: CuadroDeVertiente["clave"], cifra: string | undefined, c: Cifras): number | null {
  if (!cifra) return null;
  // «Actividades» de Proyectos y Servicios cuentan lo abierto del equipo de ese tipo.
  if ((cifra === "PROYECTO" || cifra === "SERVICIO") && c.operativo) return c.operativo.porTipo[cifra] ?? null;
  if (clave === "proyectos" && c.proyectos) return (c.proyectos as Record<string, number>)[cifra] ?? null;
  if (clave === "servicios" && c.servicios) return (c.servicios as Record<string, number>)[cifra] ?? null;
  if (clave === "operativo" && cifra === "TRASLADO" && c.operativo) return c.operativo.trasladosInternos;
  if (clave === "operativo" || clave === "comercial") {
    const deTipo = c.operativo ? (c.operativo.porTipo as Record<string, number>)[cifra] : undefined;

    const deResumen = c.resumen ? (c.resumen as Record<string, number | undefined>)[cifra] : undefined;
    return deTipo ?? deResumen ?? null;
  }
  return null;
}

/**
 * La frase no dice «todo va en orden» si abajo hay cifras en rojo (capataz 19-12: decía «Todo va en orden» con
 * 3 proyectos en riesgo y 14 actividades tarde).
 */
function fraseDelDia(decidir: number | null | undefined, alertas: { enRiesgo?: number; vanTarde?: number } = {}): string {
  if (decidir == null) return "";
  const partes: string[] = [];
  if (alertas.vanTarde) partes.push(alertas.vanTarde === 1 ? "1 actividad va tarde" : `${alertas.vanTarde} actividades van tarde`);
  if (alertas.enRiesgo) partes.push(alertas.enRiesgo === 1 ? "1 proyecto en riesgo" : `${alertas.enRiesgo} proyectos en riesgo`);
  const ojo = partes.length ? `Ojo: ${partes.join(" y ")}.` : "";
  const decide =
    decidir === 0 ? "Nada te espera por decidir." : decidir === 1 ? "Una decisión te espera." : `${decidir} decisiones te esperan.`;
  if (ojo) return `${decide} ${ojo}`;
  return decidir === 0 ? "Nada te espera por decidir. Todo va en orden." : `${decide} Lo demás va en orden.`;
}

/** Lo que llegó sin cuadro propio: dónde quedó cada cosa nueva. */
const LO_NUEVO = [
  { titulo: "Asistente, chat y mesa de clientes", donde: "En la burbuja de la esquina", glifo: "chat" },
  { titulo: "Llamadas, reuniones y minutas", donde: "En Reuniones y en cada chat", glifo: "calendar" },
  { titulo: "Portal, sala y caja fuerte", donde: "Dentro de cada cliente", glifo: "shield" },
  { titulo: "Traslados con mapa", donde: "En tu actividad y en Vehículos", glifo: "truck" },
] as const;

export default function InicioDeCuadros() {
  const { token, user } = useUser();
  // «En obra» solo a quien la abre (los mismos puestos que ven «Tiempos de obra» en Proyectos).
  const veObra = ROLES_DE_OBRA.includes(resolveV2RoleKey(user) ?? "");
  const { modulos, nombre, listo } = useMenuDeCuadros();
  const vertientes = useMemo(() => cuadrosDeVertiente(modulos), [modulos]);
  const cuadros = useMemo(() => cuadrosDeModulos(modulos, vertientes), [modulos, vertientes]);
  const cifras = useCifras(token, vertientes, user);
  // La hora es del navegador: se lee ya montado para que el servidor y el cliente pinten lo mismo.
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => setAhora(new Date()), []);

  // Columnas según el ancho real, para que el último cuadro no quede solo en su renglón. Se mide antes de pintar
  // (y la cuadrícula espera oculta ese instante) para que nada brinque al cargar.
  const rejilla = useRef<HTMLUListElement | null>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = rejilla.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setAncho(Math.round(el.clientWidth)));
    ro.observe(el);
    setAncho(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const columnas = ancho >= ANCHO_CUADROS_FLUIDOS ? columnasDeCuadros(cuadros.length, ancho) : null;

  const fecha = ahora
    ? new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(ahora)
    : "";

  const urlDe = (id: string) => modulos.find((m) => m.id === id)?.url;
  const chips: Array<{ clave: string; valor: string; etiqueta: string; glifo: "task" | "clock" | "eye"; tono: string; url?: string }> = [];
  if (cifras.decidir) chips.push({ clave: "decidir", valor: String(cifras.decidir), etiqueta: "te toca decidir", glifo: "task", tono: "decidir", url: "/erp/approvals" });
  if (cifras.asistencia) {
    chips.push({
      clave: "asistencia",
      valor: `${cifras.asistencia.presentes} / ${cifras.asistencia.total}`,
      etiqueta: "asistencia",
      glifo: "clock",
      tono: "asistencia",
      url: urlDe("asistencias"),
    });
  }
  if (cifras.operativo?.porRevisar) {
    chips.push({ clave: "revisar", valor: String(cifras.operativo.porRevisar), etiqueta: "evidencias por revisar", glifo: "eye", tono: "revisar", url: "/erp/pizarra?vista=revision" });
  }

  return (
    <div className={styles.pagina}>
      <header className={styles.cabeza}>
        <div className={styles.cabezaTexto}>
          <p className={styles.fecha}>{fecha || " "}</p>
          <h1 className={styles.saludo}>
            {ahora ? saludo(ahora.getHours()) : "Hola"}
            {nombre ? `, ${nombre}.` : "."}
          </h1>
          <p className={styles.frase}>
            {fraseDelDia(cifras.decidir, {
              enRiesgo: vertientes.some((v) => v.clave === "proyectos") ? cifras.proyectos?.enRiesgo : undefined,
              vanTarde: vertientes.some((v) => v.clave === "operativo") ? cifras.operativo?.vanTarde : undefined,
            })}
          </p>
        </div>
        {chips.length ? (
          <ul className={styles.chips} aria-label="Lo que te espera hoy">
            {chips.map((c) => {
              const dentro = (
                <>
                  <span className={styles.chipIcono} data-tono={c.tono}>
                    <ShellIcon name={c.glifo} size={16} />
                  </span>
                  <span className={styles.chipTexto}>
                    <strong>{c.valor}</strong>
                    <span>{c.etiqueta}</span>
                  </span>
                </>
              );
              return (
                <li key={c.clave}>
                  {c.url ? (
                    <Link href={c.url} className={styles.chip}>
                      {dentro}
                    </Link>
                  ) : (
                    <span className={styles.chip}>{dentro}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </header>

      {vertientes.length > 0 ? (
        <ul className={styles.vertientes} aria-label="Vertientes" data-n={vertientes.length} data-listo={listo ? "true" : undefined}>
          {vertientes.map((v) => {
            const numeros = cifrasDe(v.clave, cifras);
            const atajos = atajosDeVertiente(v.clave, modulos, { gestiona: cifras.servicioGestiona, veObra });
            const tituloId = `vertiente-${v.clave}`;
            return (
              <li key={v.clave}>
                <section className={styles.vertiente} data-m={v.tinta} aria-labelledby={tituloId}>
                  <Link href={v.url} className={styles.vertienteCabeza}>
                    <span className={styles.vertienteIcono}>
                      <ModuloTile tinta={v.tinta} glifo={v.glifo} size={44} />
                    </span>
                    <span className={styles.vertienteTexto}>
                      <span id={tituloId} className={styles.vertienteNombre}>{v.nombre}</span>
                      <span className={styles.vertienteFrase}>{v.frase}</span>
                    </span>
                    <span className={styles.flecha} aria-hidden="true">
                      <ShellIcon name="right" size={18} />
                    </span>
                  </Link>
                  {numeros ? (
                    <dl className={styles.cifras}>
                      {numeros.map((n) => (
                        <div key={n.etiqueta} className={styles.cifra} data-tono={n.tono}>
                          <dt>{n.etiqueta}</dt>
                          <dd>
                            <Link href={n.href ?? v.url} className={styles.cifraEnlace} aria-label={`${n.valor} ${n.etiqueta}`}>
                              {n.valor}
                            </Link>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    // Mientras llegan las cifras se reserva su alto para que la página no brinque (CLS).
                    <div className={styles.cifras} aria-hidden="true">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={styles.cifraEspera} />
                      ))}
                    </div>
                  )}
                  {atajos.length ? (
                    <ul className={styles.atajos}>
                      {atajos.map((a) => {
                        const n = cifraDeAtajo(v.clave, a.cifra, cifras);
                        return (
                          <li key={a.clave}>
                            <Link href={a.url} className={styles.atajo}>
                              <span>{a.label}</span>
                              {n != null ? <span className={styles.atajoCuenta}>{n}</span> : null}
                              <ShellIcon name="right" size={14} />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </section>
              </li>
            );
          })}
        </ul>
      ) : null}

      {vertientes.length > 0 ? (
        <div className={styles.seccion}>
          <h2>Módulos</h2>
          <span>Solo aparecen los que usa tu puesto</span>
        </div>
      ) : null}

      <ul
        ref={rejilla}
        className={styles.cuadros}
        aria-label="Módulos"
        data-listo={ancho > 0 && listo ? "true" : undefined}
        style={columnas ? { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` } : undefined}
      >
        {cuadros.map((m) => (
          <li key={m.id}>
            <Link href={m.url} className={styles.cuadro}>
              <span className={styles.cuadroIcono}>
                <ModuloTile moduleId={m.id} size={44} />
              </span>
              {m.cuenta ? <span className={styles.cuenta}>{m.cuenta}</span> : null}
              <span className={styles.cuadroNombre}>{m.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {vertientes.length > 0 ? (
        <aside className={styles.nuevo} aria-label="Dónde quedó lo nuevo">
          <p className={styles.nuevoTitulo}>Dónde quedó lo nuevo</p>
          <ul>
            {LO_NUEVO.map((n) => (
              <li key={n.titulo}>
                <span className={styles.nuevoIcono}>
                  <ShellIcon name={n.glifo} size={16} />
                </span>
                <span>
                  <strong>{n.titulo}</strong>
                  <span>{n.donde}</span>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}
