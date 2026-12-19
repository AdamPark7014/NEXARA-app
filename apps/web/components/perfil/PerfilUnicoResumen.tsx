"use client";

/**
 * Perfil único de instaladores y soporte (punto 6.6 de la reestructura).
 *
 * Adam, 13-12-2026: «todos los que son instaladores y de soporte pues ven todos de un perfil único… Como si fuera una
 * escuela y ellos son estudiantes». Lo suyo en seis cifras; cada una abre el módulo donde se resuelve.
 * Qué dice cada cifra lo decide `lib/perfil-unico`; quién alcanza a quién, la API.
 */
import { useCallback, useEffect, useState } from "react";

import { Alert, Button, Stat, StatRow } from "@/components/base";
import e from "./PerfilUnicoResumen.module.css";
import { obtenerMiPerfilUnico, obtenerPerfilUnicoDe, tarjetasDelPerfil, type PerfilUnico } from "@/lib/perfil-unico";
import { canUserAccessPath, type UserAccessInput } from "@/lib/user-access";

type Props = {
  token: string;
  /** El de otra persona (su jefe lo abre). Sin esto, el mío. */
  userId?: number;
  /** Solo se enseña a instaladores y soporte (lo dice la API en `campo`). */
  soloCampo?: boolean;
  /**
   * Quien mira. Con esto, una cifra solo es enlace si esa persona puede abrir el módulo: un técnico no tiene Viáticos
   * en la web (los lleva en la app), y el enlace lo regresaba al Inicio. La cifra se queda a la vista.
   */
  usuario?: UserAccessInput | null;
  /** Para que la página le dé su separación. */
  className?: string;
  /**
   * Quien llama ya sabe que la persona es de campo: mientras carga se pinta la tira en espera, para que la página
   * no brinque al llegar (CLS 0.42 en Mi perfil del técnico, capataz por rol 19-12).
   */
  reservar?: boolean;
};

const ESPERA = ["Actividades", "Viáticos", "Vehículo", "Herramienta", "Kit", "Rendimiento"];

/** «viáticos», «viáticos y kit», «viáticos, kit y rendimiento». */
function enLista(nombres: string[]): string {
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

export default function PerfilUnicoResumen({ token, userId, soloCampo = false, usuario, className, reservar = false }: Props) {
  const [perfil, setPerfil] = useState<PerfilUnico | null>(null);
  const [fallo, setFallo] = useState(false);
  const [cargando, setCargando] = useState(false);
  const deOtro = userId != null;

  const cargar = useCallback(async () => {
    if (!token || (deOtro && !Number.isFinite(userId))) return;
    setCargando(true);
    try {
      setPerfil(deOtro ? await obtenerPerfilUnicoDe(token, userId as number) : await obtenerMiPerfilUnico(token));
      setFallo(false);
    } catch {
      setFallo(true);
    } finally {
      setCargando(false);
    }
  }, [token, deOtro, userId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const reintentar = (
    <Button size="sm" variant="secondary" onClick={() => void cargar()} disabled={cargando}>
      Reintentar
    </Button>
  );

  if (!perfil) {
    if (reservar && !fallo) {
      return (
        <section aria-label="Lo tuyo hoy" aria-busy="true" className={[e.perfil, className].filter(Boolean).join(" ")}>
          <header className={e.cabeza}>
            <h2 className={e.titulo}>Lo tuyo hoy</h2>
            <p className={e.sub}>Tus actividades, viáticos, vehículo, herramienta, kit y rendimiento, en un solo lugar.</p>
          </header>
          <StatRow variant="strip" className={e.tira}>
            {ESPERA.map((t) => (
              <Stat key={t} label={t} value="" hint=" " loading />
            ))}
          </StatRow>
        </section>
      );
    }
    // El de otra persona puede no ser de mi gente (la API lo niega): ahí no se estorba con un error.
    if (!fallo || deOtro) return null;
    return (
      <Alert tone="warning" role="alert" action={reintentar} className={className}>
        No se pudo leer tu resumen de hoy.
      </Alert>
    );
  }
  if (soloCampo && !perfil.campo) return null;

  const titulo = deOtro ? `Lo que trae ${perfil.persona.nombre}` : "Lo tuyo hoy";
  const tarjetas = tarjetasDelPerfil(perfil, { deOtro });
  const sinLeer = tarjetas.filter((t) => t.sinLeer).map((t) => t.titulo.toLowerCase());
  const destino = (href: string) => (usuario === undefined || canUserAccessPath(usuario, href) ? href : undefined);

  return (
    <section aria-label={titulo} className={[e.perfil, className].filter(Boolean).join(" ")}>
      <header className={e.cabeza}>
        <h2 className={e.titulo}>{titulo}</h2>
        <p className={e.sub}>
          {deOtro
            ? "Sus actividades, viáticos, vehículo, herramienta, kit y rendimiento."
            : "Tus actividades, viáticos, vehículo, herramienta, kit y rendimiento, en un solo lugar."}
        </p>
      </header>
      <StatRow variant="strip" className={e.tira}>
        {tarjetas.map((t) => (
          <Stat key={t.clave} label={t.titulo} value={t.valor} hint={t.detalle} tone={t.tono} href={destino(t.href)} footer={t.aviso ?? undefined} />
        ))}
      </StatRow>
      {sinLeer.length ? (
        <Alert tone="warning" role="status" dense action={reintentar}>
          No se pudo leer: {enLista(sinLeer)}.
        </Alert>
      ) : null}
    </section>
  );
}
