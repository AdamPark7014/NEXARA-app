"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/components/UserContext";
import { resolveV2RoleKey } from "@/lib/user-access";
import { ROLES, type RoleKey } from "@/lib/rbac";
import {
  cargarActividadViva,
  cargarAgenda,
  cargarCotizaciones,
  cargarEquipo,
  cargarEsperas,
  cargarKpisPeriodo,
} from "@/lib/inicio-api";
import {
  actividadReciente,
  agendaDeHoy,
  equipoPorExcepcion,
  horaCorta,
  nombrePila,
  rangosComparables,
  type PeriodoInicio,
} from "@/lib/inicio-reglas";
import { fechaMx } from "@/lib/team-board-api";
import { cargarDinero, puedeVerDinero } from "@/lib/dinero-api";
import ActividadViva from "./ActividadViva";
import Agenda from "./Agenda";
import Aprobaciones from "./Aprobaciones";
import AvisoAprobar from "./AvisoAprobar";
import Cifras from "./Cifras";
import Encabezado from "./Encabezado";
import Equipo from "./Equipo";
import { Icono } from "./iconos";
import { useAprobaciones } from "./useAprobaciones";
import { useCarga } from "./useCarga";
import s from "./inicio.module.css";

/** Los mismos roles que ya abrían `/erp/executive`; el resto sigue yendo al resumen general. */
const ROLES_DE_DIRECCION = new Set<RoleKey>([ROLES.CEO, ROLES.DIR_ADMIN, ROLES.DIR_OPERACIONES]);

const CLAVE_PERIODO = "nx-inicio-periodo";

function leerPeriodo(): PeriodoInicio {
  try {
    const v = window.localStorage.getItem(CLAVE_PERIODO);
    if (v === "hoy" || v === "semana" || v === "mes") return v;
  } catch {
    /* sin almacenamiento: se queda la semana */
  }
  return "semana";
}

/** Un reloj que avanza cada medio minuto: el saludo, el «hoy 09:14» y los «hace X min» no se quedan viejos. */
function useAhora(cadaMs = 30_000): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date()), cadaMs);
    return () => window.clearInterval(t);
  }, [cadaMs]);
  return ahora;
}

/**
 * Inicio del director (dirección visual v2, 04-12-2026): el día en una frase, tres cifras con comparación, lo que
 * espera tu firma (con aprobación rutinaria y 5 s para deshacer) y, al lado, el equipo por excepción, la actividad
 * en vivo y la agenda de hoy. Cada bloque carga y falla por su cuenta. La vista de siempre sigue en
 * `/erp/executive?vista=ejecutiva`.
 */
export default function InicioDirector() {
  const { user, token } = useUser();
  const router = useRouter();
  const v2Role = resolveV2RoleKey(user);
  const permitido = Boolean(user) && (Boolean(user?.isSuperAdmin) || !v2Role || ROLES_DE_DIRECCION.has(v2Role));

  useEffect(() => {
    if (!user || user.isSuperAdmin) return;
    if (v2Role && !ROLES_DE_DIRECCION.has(v2Role)) router.replace("/erp/dashboard");
  }, [user, v2Role, router]);

  const ahora = useAhora();
  const hoy = fechaMx(ahora);
  const [periodo, setPeriodoEstado] = useState<PeriodoInicio>("semana");
  useEffect(() => setPeriodoEstado(leerPeriodo()), []);
  const setPeriodo = (p: PeriodoInicio) => {
    setPeriodoEstado(p);
    try {
      window.localStorage.setItem(CLAVE_PERIODO, p);
    } catch {
      /* no pasa nada: la próxima vez vuelve a la semana */
    }
  };
  const rangos = useMemo(() => rangosComparables(periodo, hoy), [periodo, hoy]);

  const t = token ?? "";
  const activo = Boolean(token) && permitido;
  const quien = useMemo(() => ({ roleKey: user?.roleKey ?? null, isSuperAdmin: user?.isSuperAdmin }), [user?.roleKey, user?.isSuperAdmin]);

  const esperas = useCarga(() => cargarEsperas(t, quien), [t], { activo, cadaMs: 120_000, fallo: "No pudimos cargar tus aprobaciones." });
  const cotizaciones = useCarga(() => cargarCotizaciones(t), [t], { activo, cadaMs: 300_000, fallo: "No pudimos cargar las cotizaciones." });
  const kpiActual = useCarga(() => cargarKpisPeriodo(t, rangos.actual), [t, rangos.actual.desde, rangos.actual.hasta], { activo, fallo: "No pudimos cargar los indicadores." });
  const kpiAnterior = useCarga(() => cargarKpisPeriodo(t, rangos.anterior), [t, rangos.anterior.desde, rangos.anterior.hasta], { activo });
  const equipoCarga = useCarga(() => cargarEquipo(t), [t], { activo, cadaMs: 120_000, fallo: "No pudimos cargar al equipo." });
  const actividad = useCarga(() => cargarActividadViva(t), [t], { activo, cadaMs: 60_000, fallo: "No pudimos cargar la actividad." });
  const agenda = useCarga(() => cargarAgenda(t, hoy), [t, hoy], { activo, cadaMs: 300_000, fallo: "No pudimos cargar tu agenda." });

  // Caja, por cobrar y por pagar: una sola fuente (`accounting/dinero`); sin permiso de contabilidad ni se pide.
  const verDinero = puedeVerDinero(user);
  const dinero = useCarga(() => cargarDinero(t), [t], { activo: activo && verDinero, cadaMs: 300_000, fallo: "No pudimos cargar el dinero." });

  const aprobaciones = useAprobaciones(esperas, token);

  const equipo = useMemo(() => (equipoCarga.datos ? equipoPorExcepcion(equipoCarga.datos.users, ahora.getTime()) : null), [equipoCarga.datos, ahora]);
  const eventos = useMemo(() => (actividad.datos ? actividadReciente(actividad.datos, ahora) : null), [actividad.datos, ahora]);
  const items = useMemo(() => (agenda.datos ? agendaDeHoy(agenda.datos, hoy) : null), [agenda.datos, hoy]);

  if (!user || !token || !permitido) return null;

  return (
    <div className={s.raiz}>
      <div className={s.inicio}>
        <div className={s.izq}>
          <Encabezado
            nombre={nombrePila(user.nombre, user.email)}
            ahora={ahora}
            esperas={{ ...esperas, visibles: aprobaciones.visibles }}
            equipo={{ ...equipoCarga, datos: equipo }}
            periodo={periodo}
            onPeriodo={setPeriodo}
            conPeriodo={!(cotizaciones.sinPermiso && kpiActual.sinPermiso)}
          />
          <Cifras cotizaciones={cotizaciones} kpiActual={kpiActual} kpiAnterior={kpiAnterior} rangos={rangos} hoy={hoy} dinero={verDinero ? dinero : null} />
          <Aprobaciones
            carga={esperas}
            visibles={aprobaciones.visibles}
            ahora={ahora}
            error={aprobaciones.error}
            onCerrarError={aprobaciones.cerrarError}
            onAprobar={aprobaciones.aprobar}
          />
          <div className={s.vista}>
            <Link href="/erp/executive?vista=ejecutiva" className={s.enlace}>
              Vista ejecutiva completa
              <Icono nombre="chevron" size={14} />
            </Link>
          </div>
        </div>

        <aside className={`${s.superficie} ${s.lado}`} aria-label="Equipo, actividad y agenda">
          <Equipo carga={equipoCarga} vista={equipo} token={t} />
          <ActividadViva carga={actividad} eventos={eventos} hora={horaCorta(ahora)} />
          <Agenda carga={agenda} items={items} />
        </aside>
      </div>
      <AvisoAprobar pendiente={aprobaciones.pendiente} onDeshacer={aprobaciones.deshacer} onVencer={aprobaciones.vencer} />
    </div>
  );
}
