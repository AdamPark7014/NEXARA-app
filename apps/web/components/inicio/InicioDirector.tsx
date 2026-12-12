"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/components/UserContext";
import { resolveV2RoleKey } from "@/lib/user-access";
import { ROLES, type RoleKey } from "@/lib/rbac";
import { cargarCotizaciones, cargarEquipo, cargarEsperas } from "@/lib/inicio-api";
import { equipoPorExcepcion, nombrePila, rangosComparables } from "@/lib/inicio-reglas";
import { actividadesAtrasadas, cotizacionesDeLaSemana, hoyEnCampo } from "@/lib/inicio-campo";
import { fechaMx } from "@/lib/team-board-api";
import Aprobaciones from "./Aprobaciones";
import AvisoAprobar from "./AvisoAprobar";
import { BloqueAtrasadas, BloqueCotizaciones, BloqueHoyEnCampo } from "./BloquesCampo";
import Encabezado from "./Encabezado";
import { useAprobaciones } from "./useAprobaciones";
import { useCarga } from "./useCarga";
import s from "./inicio.module.css";

/** Los mismos roles que ya abrían `/erp/executive`; el resto sigue yendo al resumen general. */
const ROLES_DE_DIRECCION = new Set<RoleKey>([ROLES.CEO, ROLES.DIR_ADMIN, ROLES.DIR_OPERACIONES]);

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
 * Inicio del dueño en cuatro bloques (maqueta aprobada por Adam, 11-12-2026): Hoy en campo, Actividades atrasadas,
 * Espera tu firma (con aprobación rutinaria y 5 s para deshacer) y Cotizaciones de la semana. Sin cifras de dinero.
 * Cada bloque carga y falla por su cuenta.
 */
export default function InicioDirector() {
  const { user, token } = useUser();
  const router = useRouter();
  const v2Role = resolveV2RoleKey(user);
  const permitido = Boolean(user) && (Boolean(user?.isSuperAdmin) || !v2Role || ROLES_DE_DIRECCION.has(v2Role));

  useEffect(() => {
    if (!user || user.isSuperAdmin) return;
    if (v2Role && !ROLES_DE_DIRECCION.has(v2Role)) router.replace("/erp/pizarra");
  }, [user, v2Role, router]);

  const ahora = useAhora();
  const hoy = fechaMx(ahora);
  // Cotizaciones de la semana (lunes a hoy): el Inicio ya no tiene conmutador de periodo.
  const rangos = useMemo(() => rangosComparables("semana", hoy), [hoy]);

  const t = token ?? "";
  const activo = Boolean(token) && permitido;
  const quien = useMemo(() => ({ roleKey: user?.roleKey ?? null, isSuperAdmin: user?.isSuperAdmin }), [user?.roleKey, user?.isSuperAdmin]);

  const esperas = useCarga(() => cargarEsperas(t, quien), [t], { activo, cadaMs: 120_000, fallo: "No pudimos cargar tus aprobaciones." });
  const cotizaciones = useCarga(() => cargarCotizaciones(t), [t], { activo, cadaMs: 300_000, fallo: "No pudimos cargar las cotizaciones." });
  const equipoCarga = useCarga(() => cargarEquipo(t), [t], { activo, cadaMs: 120_000, fallo: "No pudimos cargar al equipo." });

  // Adam, 11-12-2026: el Inicio no lleva caja, por cobrar ni por pagar; eso vive en Dinero.

  const aprobaciones = useAprobaciones(esperas, token);

  const equipo = useMemo(() => (equipoCarga.datos ? equipoPorExcepcion(equipoCarga.datos.users, ahora.getTime()) : null), [equipoCarga.datos, ahora]);
  const campo = useMemo(() => (equipoCarga.datos ? hoyEnCampo(equipoCarga.datos.users, ahora.getTime()) : null), [equipoCarga.datos, ahora]);
  const atrasadas = useMemo(() => (equipoCarga.datos ? actividadesAtrasadas(equipoCarga.datos.users, ahora.getTime()) : null), [equipoCarga.datos, ahora]);
  const semana = useMemo(() => (cotizaciones.datos ? cotizacionesDeLaSemana(cotizaciones.datos, rangos, hoy) : null), [cotizaciones.datos, rangos, hoy]);

  if (!user || !token || !permitido) return null;

  return (
    <div className={s.raiz}>
      <Encabezado
        nombre={nombrePila(user.nombre, user.email)}
        ahora={ahora}
        esperas={{ ...esperas, visibles: aprobaciones.visibles }}
        equipo={{ ...equipoCarga, datos: equipo }}
        periodo="semana"
        onPeriodo={() => undefined}
        conPeriodo={false}
      />
      <div className={s.cuadro}>
        <BloqueHoyEnCampo carga={equipoCarga} vista={campo} />
        <BloqueAtrasadas carga={equipoCarga} vista={atrasadas} />
        <Aprobaciones
          carga={esperas}
          visibles={aprobaciones.visibles}
          ahora={ahora}
          error={aprobaciones.error}
          onCerrarError={aprobaciones.cerrarError}
          onAprobar={aprobaciones.aprobar}
        />
        <BloqueCotizaciones carga={cotizaciones} vista={semana} />
      </div>
      <AvisoAprobar pendiente={aprobaciones.pendiente} onDeshacer={aprobaciones.deshacer} onVencer={aprobaciones.vencer} />
    </div>
  );
}
