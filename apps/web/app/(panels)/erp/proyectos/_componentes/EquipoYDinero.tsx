"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useEffect, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import { Avatar, Button, RecordSection, StatusBadge } from "@/components/base";
import { getCostosProyecto, pesos, type CostosProyecto } from "@/lib/costos";
import { ROL_EQUIPO_LABEL, type MiembroEquipo, type Persona } from "@/lib/proyectos-api";
import type { SeccionProps } from "./tipos";
import styles from "./equipo-dinero.module.css";

type Miembro = Pick<MiembroEquipo, "id" | "userId" | "role" | "notas"> & { rolEtiqueta?: string; user: Persona };

/**
 * «Equipo y su papel» de la maqueta (tanda 2): el responsable arriba y cada quien con lo que hace
 * y su papel. Se edita en la pestaña Equipo.
 */
export function EquipoYSuPapel({
  miembros,
  responsable,
  irA,
}: {
  miembros: readonly Miembro[];
  responsable?: Persona | null;
  irA?: SeccionProps["irA"];
}) {
  const esResp = (m: Miembro) => m.role === "RESPONSABLE" || (responsable != null && m.userId === responsable.id);
  const ordenados = [...miembros].sort((a, b) => Number(esResp(b)) - Number(esResp(a)));
  const faltaResponsable = responsable != null && !miembros.some((m) => m.userId === responsable.id);
  const filas = [
    ...(faltaResponsable && responsable
      ? [{ clave: "resp", persona: responsable, hace: "Lleva el proyecto", papel: "Responsable", resp: true }]
      : []),
    ...ordenados.map((m) => ({
      clave: String(m.id),
      persona: m.user,
      // El puesto no dice qué hará en ESTE proyecto: con solo el puesto, la lista de pendientes parecía equivocada.
      hace: m.notas?.trim() || (esResp(m) ? m.user.puesto || "Lleva el proyecto" : [m.user.puesto, "falta decir qué hará"].filter(Boolean).join(" · ").replace(/^f/, "F")),
      papel: esResp(m) ? "Responsable" : m.rolEtiqueta || ROL_EQUIPO_LABEL[m.role] || "Equipo",
      resp: esResp(m),
    })),
  ];
  return (
    <RecordSection title="Equipo y su papel">
      {filas.length ? (
        <ul className={styles.equipo}>
          {filas.map((f) => (
            <li key={f.clave} className={styles.persona}>
              <PersonaTocable foto="con-nombre" id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}><Avatar name={f.persona.nombre} avatarUrl={f.persona.avatarUrl} size={40} className={styles.foto} /></PersonaTocable>
              <span className={styles.quien}>
                <strong><PersonaTocable id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}>{f.persona.nombre}</PersonaTocable></strong>
                <span>{f.hace}</span>
              </span>
              <StatusBadge size="sm" label={f.papel} tone={f.resp ? "info" : "neutral"} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.nota}>Todavía no hay nadie en el equipo.</p>
      )}
      {irA ? (
        <Button variant="secondary" size="sm" iconStart={<AddRoundedIcon />} className={styles.agregar} onClick={() => irA("equipo")}>
          Agregar persona
        </Button>
      ) : null}
    </RecordSection>
  );
}

/**
 * «Dinero del proyecto» de la maqueta: el costo de obra contra lo cotizado y el avance. La venta y
 * el margen no salen aquí (son confidenciales: viven en la pestaña Costos, con su propio permiso).
 * Solo se monta para quien ya puede ver los costos; la API revisa lo mismo.
 */
export function DineroDelProyecto({ token, proyectoId, irA }: { token: string; proyectoId: number; irA?: SeccionProps["irA"] }) {
  const [datos, setDatos] = useState<Pick<CostosProyecto, "directo" | "avance"> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vivo = true;
    getCostosProyecto(token, proyectoId)
      .then((d) => vivo && setDatos(d))
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, [token, proyectoId]);

  const real = datos?.directo?.real ?? 0;
  const cotizado = datos?.directo?.cotizado ?? null;
  const consumido = cotizado ? Math.round((real / cotizado) * 100) : null;
  const avance = datos?.avance != null ? Math.round(datos.avance) : null;
  const pasado = consumido != null && avance != null && consumido > avance + 10;

  return (
    <RecordSection
      title={
        <span className={styles.tituloDinero}>
          <span className={styles.icono} aria-hidden="true">
            <PaymentsOutlinedIcon fontSize="inherit" />
          </span>
          Dinero del proyecto
        </span>
      }
    >
      {error ? (
        <p className={styles.nota}>No se pudieron leer los costos. Ábrelos en la pestaña Costos.</p>
      ) : !datos ? (
        <p className={styles.nota}>Leyendo costos…</p>
      ) : (
        <div className={styles.dinero}>
          <div className={styles.fila}>
            <span>Costo de obra</span>
            <span>
              <strong>{pesos(real)}</strong>
              {cotizado ? <span className={styles.de}> de {pesos(cotizado)}</span> : null}
            </span>
          </div>
          {cotizado ? (
            <span className={styles.barra} data-pasado={pasado ? "" : undefined} aria-hidden="true">
              <span style={{ width: `${Math.min(100, consumido ?? 0)}%` }} />
            </span>
          ) : null}
          <p className={styles.nota}>
            {cotizado
              ? avance != null
                ? `Vas en ${consumido} % de lo cotizado con ${avance} % de avance.`
                : `Vas en ${consumido} % de lo cotizado.`
              : "Sin cotización ligada: no hay contra qué comparar."}
          </p>
          <p className={styles.confidencial}>
            <LockOutlinedIcon fontSize="inherit" aria-hidden="true" />
            <span>
              <strong>Venta y margen: en Dinero, pestaña Costos.</strong> Son confidenciales.
            </span>
          </p>
          {irA ? (
            <Button variant="ghost" size="sm" onClick={() => irA("costos")} className={styles.agregar}>
              Ver costos
            </Button>
          ) : null}
        </div>
      )}
    </RecordSection>
  );
}
