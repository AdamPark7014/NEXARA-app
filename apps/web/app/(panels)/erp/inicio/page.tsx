"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ModuloTile from "@/components/ui/ModuloTile";
import { ShellIcon } from "@/components/app-shell/ShellIcons";
import { useMenuDeCuadros } from "@/components/app-shell/menu-context";
import { useUser } from "@/components/UserContext";
import { MODULOS_CON_BUSCADOR, agruparCuadros, cuadrosDeModulos, cuadrosDeVertiente, saludo, type CuadroDeVertiente, FRASE_DE_MODULO } from "@/lib/inicio-cuadros";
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
  evidenciasQueTeTocan,
} from "@/lib/inicio-cifras";
import { fetchRevisiones } from "@/lib/revisiones-api";
import { listarProyectos } from "@/lib/proyectos-api";
import { serviciosApi } from "@/lib/servicios-api";
import { fetchTeamBoard } from "@/lib/team-board-api";
import { resumenOperativo, type ResumenOperativo } from "@/lib/operativo-api";
import { asistenciaDeHoy, veAsistenciaDelEquipo } from "@/lib/inicio-asistencia";
import { listMyPendingApprovals } from "@/lib/workflow-api";
import { canUserAccessPath } from "@/lib/user-access";
import { puedeVerUbicacionDeOtros } from "@/lib/recursos-core";
import { miLugarApi, type MiLugar } from "@/lib/inicio-lugar";
import type { Periodo } from "@/lib/desempeno-ranking";
import IconoColor, { tieneIconoColor } from "@/components/ui/IconoColor";
import AhoraTuActividad from "./AhoraTuActividad";
import TeTocaDecidir from "./TeTocaDecidir";
import TuLugar from "./TuLugar";
import EquipoEnInicio from "./EquipoEnInicio";
import { esExterna, isCeoEquivalentEmail } from "@/lib/platform-accounts";
import styles from "./inicio.module.css";

/** Dirección no documenta actividades (maqueta «Quién ve qué», 12-12): su Inicio no lleva «Ahora». */
const DIRECCION_SIN_ACTIVIDADES: readonly string[] = ["ceo", "super_admin"];

/**
 * Inicio de cuadros (fila 1.3, maqueta «Inicio» aprobada por Adam el 16-12-2026): cuatro cuadros grandes (las cuatro áreas, 18-12-2026) con sus tres
 * cifras y cuatro atajos, lo que te toca decidir arriba y, debajo, los módulos de tu puesto. Es el menú de Core (no
 * hay barra lateral). Las cifras salen de las mismas llamadas que ya usa cada módulo; cada una falla sola y, si no
 * llega, su cuadro se queda sin números en vez de enseñar un cero que no es.
 */

/** `href`: cada cifra abre su lista (capataz 19-12: «cada número debe abrir su lista ya filtrada»). */
type Cifra = { valor: number | string; etiqueta: string; tono?: "alerta" | "peligro"; href?: string; uno?: string };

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
  porRevisar?: number | null;
};

const callado = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

function useCifras(
  token: string | null | undefined,
  vertientes: readonly CuadroDeVertiente[],
  user: Parameters<typeof asistenciaDeHoy>[1] | null | undefined,
  menuListo = true,
): { cifras: Cifras; cargadas: boolean } {
  const [cifras, setCifras] = useState<Cifras>({});
  const claves = vertientes.map((v) => v.clave).join(",");
  const conAsistencia = veAsistenciaDelEquipo(user);
  // Todo lo de abajo espera a que lleguen las cifras: si cada una brinca la página al llegar, el capataz marca salto de
  // diseño (CLS 0.2–0.3). Con tope de 2.5 s por si una de las APIs no contesta.
  const [vencido, setVencido] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setVencido(true), 2500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    // Tere no tiene cuadros grandes pero sí supervisa la asistencia de todos: su cifra también sale.
    // Con el menú a medias salen áreas que este puesto no tiene (y su API contesta 403): se espera a que quede listo.
    if (!menuListo || !token || (!claves && !conAsistencia)) return;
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
      void callado(fetchRevisiones(token)).then((r) => poner({ porRevisar: evidenciasQueTeTocan(r) }));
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
  }, [token, claves, conAsistencia, user?.id, menuListo]);
  const esperadas: Array<keyof Cifras> = [];
  if (token && menuListo && (claves || conAsistencia)) {
    esperadas.push("decidir");
    if (claves.includes("proyectos")) esperadas.push("proyectos");
    if (claves.includes("servicios")) esperadas.push("servicios");
    if (claves.includes("operativo") || claves.includes("proyectos") || claves.includes("servicios")) esperadas.push("operativo", "porRevisar");
    if (conAsistencia && user) esperadas.push("asistencia");
  }
  return { cifras, cargadas: vencido || esperadas.every((k) => k in cifras) };
}

/**
 * «Tu lugar» (20-12-2026): su propia llamada, no la de `useCifras`, porque quien más la necesita (el técnico) no lleva
 * cuadros grandes. `undefined` = cargando; `null` = no aplica o no llegó (la tarjeta no sale). Al cambiar de periodo se
 * queda lo anterior hasta que llegue lo nuevo, y si no llega, lo anterior sigue a la vista. Con tope de 2.5 s, como
 * las cifras, para que la página no espere de más.
 */
function useMiLugar(token: string | null | undefined, menuListo: boolean) {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [lugar, setLugar] = useState<MiLugar | null | undefined>(undefined);
  const [vencido, setVencido] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setVencido(true), 2500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!token || !menuListo) return;
    let vivo = true;
    void miLugarApi(token, periodo).then(
      (l) => vivo && setLugar(l),
      () => vivo && setLugar((previo) => previo ?? null),
    );
    return () => {
      vivo = false;
    };
  }, [token, menuListo, periodo]);
  return { lugar, setPeriodo, listo: !token || lugar !== undefined || vencido };
}

function cifrasDe(clave: CuadroDeVertiente["clave"], c: Cifras): Cifra[] | null {
  if (clave === "proyectos" && c.proyectos) {
    return [
      { valor: c.proyectos.enObra, etiqueta: "en obra" },
      { valor: c.proyectos.porCerrar, etiqueta: "por cerrar" },
      // Sin fechas no se sabe si va en riesgo: «0 en riesgo» sonaba a que todo iba bien.
      !c.proyectos.enRiesgo && c.proyectos.sinFecha
        ? { valor: c.proyectos.sinFecha, etiqueta: "sin fecha" }
        : { valor: c.proyectos.enRiesgo, etiqueta: "en riesgo", tono: c.proyectos.enRiesgo ? "peligro" : undefined },
    ];
  }
  if (clave === "servicios" && c.servicios) {
    return [
      { valor: c.servicios.clientes, etiqueta: "clientes", uno: "cliente" },
      { valor: c.servicios.ticketsAbiertos, etiqueta: "tickets abiertos", uno: "ticket abierto" },
      { valor: c.servicios.anteriores, etiqueta: "anteriores", uno: "anterior" },
    ];
  }
  // Sin el conteo del módulo no hay número: el de la pizarra es otro y no cuadra con la lista.
  if (clave === "operativo" && c.operativo && c.resumen) {
    return [
      { valor: c.resumen.tareasAbiertas ?? c.operativo.porTipo.TAREA, etiqueta: "tareas", uno: "tarea", href: `${EQUIPO}&de=TAREA` },
      { valor: c.operativo.trasladosInternos, etiqueta: "traslados", uno: "traslado", href: `${EQUIPO}&de=TRASLADO` },
      { valor: c.operativo.vanTardeInternas, etiqueta: "van tarde", uno: "va tarde", tono: c.operativo.vanTardeInternas ? "peligro" : undefined, href: "/erp/operativo" },
    ];
  }
  if (clave === "comercial" && c.resumen) {
    return [
      { valor: c.resumen.clientesFinales, etiqueta: "clientes finales", uno: "cliente final" },
      { valor: c.resumen.comercialAbiertas, etiqueta: "ventas abiertas", uno: "venta abierta" },
      { valor: c.resumen.prospectos ?? 0, etiqueta: "prospectos", uno: "prospecto" },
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
 * Una línea por área para el teléfono: solo lo que no es cero («2 en obra · 1 en riesgo»). Con todo en cero no se
 * enseñan tres ceros: se dice que no hay nada abierto (capataz 19-12: «bloques llenos de ceros»).
 */
function resumenDeCifras(numeros: readonly Cifra[] | null): string | null {
  if (!numeros) return null;
  const con = numeros.filter((n) => Number(n.valor) > 0);
  if (!con.length) return "Nada abierto por ahora";
  return con.map((n) => `${n.valor} ${Number(n.valor) === 1 && n.uno ? n.uno : n.etiqueta}`).join(" · ");
}

const sinPendientes = (numeros: readonly Cifra[] | null) => numeros != null && numeros.every((n) => !(Number(n.valor) > 0));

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

export default function InicioDeCuadros() {
  const { token, user } = useUser();
  // «En obra» solo a quien la abre (los mismos puestos que ven «Tiempos de obra» en Proyectos).
  const veObra = ROLES_DE_OBRA.includes(resolveV2RoleKey(user) ?? "");
  const { modulos, nombre, listo } = useMenuDeCuadros();
  const vertientes = useMemo(() => cuadrosDeVertiente(modulos), [modulos]);
  const cuadros = useMemo(() => cuadrosDeModulos(modulos, vertientes), [modulos, vertientes]);
  const { cifras, cargadas } = useCifras(token, vertientes, user, listo);
  // Lo que «Te toca decidir» encontró: todo lo que se aprueba, firmas incluidas. Manda sobre la cuenta de firmas sola.
  const [decisiones, setDecisiones] = useState<number | null>(null);
  const { lugar, setPeriodo, listo: lugarListo } = useMiLugar(token, listo);
  const cargando = !(listo && cargadas && lugarListo);
  // La hora es del navegador: se lee ya montado para que el servidor y el cliente pinten lo mismo.
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => setAhora(new Date()), []);

  // Columnas según el ancho real, para que el último cuadro no quede solo en su renglón. Se mide antes de pintar
  // (y la cuadrícula espera oculta ese instante) para que nada brinque al cargar.
  const rejilla = useRef<HTMLDivElement | null>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = rejilla.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setAncho(Math.round(el.clientWidth)));
    ro.observe(el);
    setAncho(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  // Con muchos módulos, buscador y familias (como «Módulos» en la app): nadie lee 17 cuadros para hallar uno.
  const [busca, setBusca] = useState("");
  const conBuscador = cuadros.length >= MODULOS_CON_BUSCADOR;
  const grupos = useMemo(() => agruparCuadros(cuadros, conBuscador ? busca : ""), [cuadros, conBuscador, busca]);

  const fecha = ahora
    ? new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(ahora)
    : "";

  const urlDe = (id: string) => modulos.find((m) => m.id === id)?.url;
  const chips: Array<{ clave: string; valor: string; etiqueta: string; glifo: "task" | "clock" | "eye" | "alert" | "folder"; tono: string; url?: string }> = [];
  const porDecidir = decisiones ?? cifras.decidir;
  // Con la tarjeta en esta misma página, el número baja a ella; sin tarjeta (API vieja o caída), a Aprobaciones.
  if (porDecidir) chips.push({ clave: "decidir", valor: String(porDecidir), etiqueta: "te toca decidir", glifo: "task", tono: "decidir", url: decisiones ? "#te-toca-decidir" : "/erp/approvals" });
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
  if (cifras.porRevisar) {
    chips.push({ clave: "revisar", valor: String(cifras.porRevisar), etiqueta: cifras.porRevisar === 1 ? "evidencia por revisar" : "evidencias por revisar", glifo: "eye", tono: "revisar", url: "/erp/pizarra?vista=revision" });
  }
  // Lo que va mal sube a «Hoy», donde se toca (antes solo estaba escrito en la frase).
  const vanTarde = vertientes.some((v) => v.clave === "operativo") ? (cifras.operativo?.vanTarde ?? 0) : 0;
  if (vanTarde) {
    chips.push({ clave: "tarde", valor: String(vanTarde), etiqueta: vanTarde === 1 ? "actividad va tarde" : "actividades van tarde", glifo: "alert", tono: "tarde", url: `${EQUIPO}&ver=tarde` });
  }
  const enRiesgo = vertientes.some((v) => v.clave === "proyectos") ? (cifras.proyectos?.enRiesgo ?? 0) : 0;
  if (enRiesgo) {
    chips.push({ clave: "riesgo", valor: String(enRiesgo), etiqueta: enRiesgo === 1 ? "proyecto en riesgo" : "proyectos en riesgo", glifo: "folder", tono: "tarde", url: urlDe("erp-proyectos") });
  }

  // Sin nada que atender, un vacío útil: no una pantalla en blanco, sino el siguiente paso del día (a quien no carga
  // cifras, como ventas, se le enseña igual). Espera a que llegue lo que decide, para no brincar.
  const sinCifras = vertientes.length === 0 && !veAsistenciaDelEquipo(user);
  const [hayAhora, setHayAhora] = useState(false);
  const sinNada = !hayAhora && chips.length === 0 && listo && (porDecidir === 0 || sinCifras);
  const pasos = sinNada
    ? [
        { clave: "actividades", url: urlDe("pizarra") ?? urlDe("mis-actividades"), titulo: "Mis actividades", detalle: "Lo que te toca hoy, en orden", tinta: "actividades" as const, glifo: "board" as const },
        { clave: "asistencia", url: urlDe("asistencias"), titulo: "Tu asistencia", detalle: "Entrada, comida y salida de hoy", tinta: "asistencia" as const, glifo: "clock" as const },
        { clave: "cotizaciones", url: urlDe("erp-cotizaciones"), titulo: "Cotizaciones", detalle: "Las que tienes abiertas y su estado", tinta: "cotizaciones" as const, glifo: "quote" as const },
        { clave: "chat", url: urlDe("chat"), titulo: "Chat", detalle: "Mensajes de tu equipo y tus clientes", tinta: "chat" as const, glifo: "chat" as const },
      ]
        .filter((p) => p.url)
        .slice(0, 2)
    : [];

  // Las filas de «hoy» salen todas juntas cuando llegan las cifras: una a una empujaban el esqueleto de abajo (CLS 0.17).
  const hayChips = chips.length > 0 && !cargando;

  const buscador = (
    <input
      type="search"
      className={styles.busqueda}
      value={busca}
      onChange={(e) => setBusca(e.target.value)}
      placeholder="Buscar módulo"
      aria-label="Buscar módulo"
      autoComplete="off"
      enterKeyHint="search"
    />
  );

  return (
    <div className={styles.pagina} data-cargando={cargando ? "" : undefined}>
      <header className={styles.cabeza} data-chips={hayChips ? "" : undefined}>
        <div className={styles.cabezaTexto}>
          <p className={styles.fecha}>{fecha || " "}</p>
          <h1 className={styles.saludo}>
            {ahora ? saludo(ahora.getHours()) : "Hola"}
            {nombre ? `, ${nombre}.` : "."}
          </h1>
          <p className={styles.frase}>
            {fraseDelDia(porDecidir, {
              enRiesgo: vertientes.some((v) => v.clave === "proyectos") ? cifras.proyectos?.enRiesgo : undefined,
              vanTarde: vertientes.some((v) => v.clave === "operativo") ? cifras.operativo?.vanTarde : undefined,
            })}
          </p>
        </div>
        {hayChips ? (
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
                  {c.url ? (
                    <span className={styles.chipFlecha} aria-hidden="true">
                      <ShellIcon name="right" size={18} />
                    </span>
                  ) : null}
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

      {/* Un solo hueco del alto aproximado de lo que viene, en lugar de que cada bloque brinque al llegar. */}
      {cargando ? <div className={`ui-skeleton ${styles.esqueleto}`} aria-hidden="true" /> : null}

      {/* Maqueta de vertientes (otra cuenta, 12-12; Adam 21-12: «la distribución de arriba no me encanta»): saludo y enseguida
          las vertientes; lo que te toca decidir y tu actividad van después. */}
      {vertientes.length > 0 ? (
        <ul className={styles.vertientes} aria-label="Vertientes" data-n={vertientes.length} data-listo={listo ? "true" : undefined}>
          {vertientes.map((v) => {
            const numeros = cifrasDe(v.clave, cifras);
            const resumen = resumenDeCifras(numeros);
            const atajos = atajosDeVertiente(v.clave, modulos, { gestiona: cifras.servicioGestiona, veObra });
            const tituloId = `vertiente-${v.clave}`;
            return (
              <li key={v.clave}>
                <section className={styles.vertiente} data-m={v.tinta} aria-labelledby={tituloId}>
                  <Link href={v.url} className={styles.vertienteCabeza}>
                    <span className={styles.vertienteIcono}>
                      {tieneIconoColor(v.clave) ? (
                        <span className={styles.iconoVertiente}>
                          <IconoColor clave={v.clave} size={40} />
                        </span>
                      ) : (
                        <ModuloTile tinta={v.tinta} glifo={v.glifo} size={44} />
                      )}
                    </span>
                    <span className={styles.vertienteTexto}>
                      <span id={tituloId} className={styles.vertienteNombre}>{v.nombre}</span>
                      <span className={styles.vertienteFrase} data-resumen={resumen ? "" : undefined}>{v.frase}</span>
                      {resumen ? (
                        <span className={styles.vertienteResumen} data-vacio={sinPendientes(numeros) ? "" : undefined}>{resumen}</span>
                      ) : null}
                    </span>
                    <span className={styles.flecha} aria-hidden="true">
                      <ShellIcon name="right" size={18} />
                    </span>
                  </Link>
                  {numeros && sinPendientes(numeros) ? (
                    <p className={styles.nadaAbierto}>Nada abierto por ahora</p>
                  ) : numeros ? (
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
                              {n != null && n > 0 ? <span className={styles.atajoCuenta}>{n}</span> : null}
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

      {/* Maqueta «Dirección · Te toca decidir»: se decide aquí mismo, sin pasar por Aprobaciones. */}
      {!cargando ? <TeTocaDecidir token={token} onCantidad={setDecisiones} puedeAbrir={(href) => canUserAccessPath(user, href)} /> : null}

      {/* Maqueta «En el teléfono»: la actividad de ahora con su botón grande de evidencia, a un toque. */}
      {!cargando && !DIRECCION_SIN_ACTIVIDADES.includes(resolveV2RoleKey(user) ?? "") ? <AhoraTuActividad token={token} onHay={setHayAhora} /> : null}

      {lugar ? <TuLugar lugar={lugar} onPeriodo={setPeriodo} /> : null}

      {/* Maqueta 21-12: el equipo en el mapa (dirección y Tere todos, supervisión su equipo) y, para dirección, cómo va cada puesto. */}
      {!cargando && token ? (
        <EquipoEnInicio
          token={token}
          miId={user?.id ?? null}
          alcance={isCeoEquivalentEmail(user?.email) || esExterna(user) ? "todos" : "tu equipo"}
          conMapa={puedeVerUbicacionDeOtros(user)}
          conRanking={DIRECCION_SIN_ACTIVIDADES.includes(resolveV2RoleKey(user) ?? "")}
          verTodosHref={isCeoEquivalentEmail(user?.email) ? "/erp/asistencias?tab=trayectoria" : "/erp/asistencias?tab=equipo"}
        />
      ) : null}

      {pasos.length ? (
        <section className={styles.siguiente} aria-label="Tu siguiente paso">
          <h2 className={styles.siguienteTitulo}>Tu siguiente paso</h2>
          <ul className={styles.siguienteLista}>
            {pasos.map((p) => (
              <li key={p.clave}>
                <Link href={p.url!} className={styles.paso}>
                  <ModuloTile tinta={p.tinta} glifo={p.glifo} size={40} />
                  <span className={styles.pasoTexto}>
                    <strong>{p.titulo}</strong>
                    <span>{p.detalle}</span>
                  </span>
                  <span className={styles.chipFlecha} data-siempre aria-hidden="true">
                    <ShellIcon name="right" size={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {vertientes.length > 0 || conBuscador ? (
        <div className={styles.seccion}>
          <h2>Módulos</h2>
          {conBuscador ? buscador : null}
        </div>
      ) : null}

      <div
        ref={rejilla}
        className={styles.modulos}
        data-familias={grupos.length > 1 ? grupos.length : undefined}
        data-listo={ancho > 0 && listo ? "true" : undefined}
      >
        {grupos.length === 0 && busca ? <p className={styles.sinModulos}>Ningún módulo se llama así.</p> : null}
        {grupos.map((g) => (
          <section key={g.titulo} className={styles.familia} aria-label={grupos.length > 1 ? g.titulo : "Módulos"}>
            {grupos.length > 1 ? <h3 className={styles.familiaTitulo}>{g.titulo}</h3> : null}
            <ul className={styles.cuadros} aria-label={g.titulo}>
              {g.cuadros.map((m) => (
                <li key={m.id}>
                  <Link href={m.url} className={styles.cuadro}>
                    <span className={styles.cuadroIcono}>
                      {tieneIconoColor(m.id) ? (
                        <span className={styles.iconoColor}>
                          <IconoColor clave={m.id} size={34} />
                        </span>
                      ) : (
                        <ModuloTile moduleId={m.id} size={44} />
                      )}
                    </span>
                    {m.cuenta ? <span className={styles.cuenta}>{m.cuenta}</span> : null}
                    <span className={styles.cuadroNombre}>{m.label}</span>
                    {FRASE_DE_MODULO[m.id] ? <span className={styles.cuadroFrase}>{FRASE_DE_MODULO[m.id]}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

    </div>
  );
}
