"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useEffect, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import Link from "next/link";
import { Avatar, LinkButton, RecordSection } from "@/components/base";
import { getCostosProyecto, pesos, type CostosProyecto } from "@/lib/costos";
import { aceptoEnPalabras, diaDelHecho } from "@/lib/hilo-negocio";
import { ROL_EQUIPO_LABEL, formatoMoneda, type MiembroEquipo, type Persona, type ProyectoDetalle } from "@/lib/proyectos-api";
import { Renglon } from "./General";
import type { SeccionProps } from "./tipos";
import g from "./general.module.css";
import styles from "./equipo-dinero.module.css";

type Miembro = Pick<MiembroEquipo, "id" | "userId" | "role" | "notas"> & { rolEtiqueta?: string; user: Persona };

/** El equipo en General: el responsable arriba y cada quien con lo que hace. Se edita en Trabajo › Equipo. */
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
      ? [{ clave: "resp", persona: responsable, hace: "Lleva el proyecto", papel: "Responsable", resp: true, falta: false }]
      : []),
    ...ordenados.map((m) => ({
      clave: String(m.id),
      persona: m.user,
      hace: m.notas?.trim() || (esResp(m) ? m.user.puesto || "Lleva el proyecto" : m.user.puesto || ""),
      // El puesto no dice qué hará en ESTE proyecto: mientras falte, el renglón lo pide.
      falta: !esResp(m) && !m.notas?.trim(),
      papel: esResp(m) ? "Responsable" : m.rolEtiqueta || ROL_EQUIPO_LABEL[m.role] || "Equipo",
      resp: esResp(m),
    })),
  ];
  return (
    <RecordSection
      title="Equipo"
      end={
        irA ? (
          <LinkButton onClick={() => irA("equipo")} aria-label="Agregar persona al equipo" className={styles.agregar}>
            <AddRoundedIcon fontSize="inherit" aria-hidden="true" /> Agregar
          </LinkButton>
        ) : null
      }
    >
      {filas.length ? (
        <ul className={styles.equipo}>
          {filas.map((f) => (
            <li key={f.clave} className={styles.persona}>
              <PersonaTocable foto="con-nombre" id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}><Avatar name={f.persona.nombre} avatarUrl={f.persona.avatarUrl} size={32} className={styles.foto} /></PersonaTocable>
              <span className={styles.quien}>
                <strong><PersonaTocable id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}>{f.persona.nombre}</PersonaTocable></strong>
                {f.hace ? <span>{f.hace}</span> : null}
              </span>
              {f.falta && irA ? (
                <LinkButton onClick={() => irA("equipo")} aria-label={`Decir qué hará ${f.persona.nombre}`}>
                  Decir qué hará
                </LinkButton>
              ) : (
                <span className={styles.papel} data-falta={f.falta || undefined}>{f.falta ? "Falta decir qué hará" : f.papel}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.nota}>Todavía no hay nadie en el equipo.</p>
      )}
    </RecordSection>
  );
}

/**
 * «Dinero» de la ficha: presupuesto, lo gastado en obra y la cotización. La venta y el margen no salen aquí (son
 * confidenciales: viven en Dinero › Costos, con su propio permiso). El gasto solo se pide para quien ya puede ver los
 * costos; la API revisa lo mismo.
 */
export function DineroDelProyecto({
  proyecto: p,
  token,
  veCostos,
  irA,
  onLigarCotizacion,
}: {
  proyecto: Pick<ProyectoDetalle, "id" | "budgetAmount" | "currency" | "montosOcultos" | "cotizacion">;
  token: string;
  veCostos: boolean;
  irA?: SeccionProps["irA"];
  /** Sin cotización: abre «Editar datos» en su campo. */
  onLigarCotizacion?: () => void;
}) {
  const [datos, setDatos] = useState<Pick<CostosProyecto, "directo" | "avance"> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!veCostos) return;
    let vivo = true;
    getCostosProyecto(token, p.id)
      .then((d) => vivo && setDatos(d))
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, [token, p.id, veCostos]);

  const real = datos?.directo?.real ?? 0;
  const cotizado = datos?.directo?.cotizado ?? null;
  const consumido = cotizado ? Math.round((real / cotizado) * 100) : null;
  const avance = datos?.avance != null ? Math.round(datos.avance) : null;
  const pasado = consumido != null && avance != null && consumido > avance + 10;
  const aceptada = p.cotizacion?.aceptadaAt
    ? [diaDelHecho(p.cotizacion.aceptadaAt, true), aceptoEnPalabras(p.cotizacion.aceptadaVia)].filter(Boolean).join(", ")
    : null;

  return (
    <RecordSection title="Dinero">
      <ul className={g.lista}>
        <Renglon
          nombre="Presupuesto"
          valor={p.montosOcultos ? "Confidencial" : p.budgetAmount == null ? "Sin capturar" : <strong>{formatoMoneda(p.budgetAmount, p.currency ?? "MXN")}</strong>}
        />
        {veCostos ? (
          <Renglon
            nombre="Gastado en obra"
            sub={
              cotizado
                ? avance != null
                  ? `${consumido} % de ${pesos(cotizado)} cotizados, con ${avance} % de avance`
                  : `${consumido} % de ${pesos(cotizado)} cotizados`
                : undefined
            }
            valor={error ? "No se pudo leer" : !datos ? "Leyendo…" : <strong>{pesos(real)}</strong>}
            aviso={pasado}
            onClick={irA ? () => irA("costos") : undefined}
          />
        ) : null}
        <li>
          <div className={g.renglon}>
            <span className={g.nombre}>
              Cotización
              {aceptada ? <small>Aceptada el {aceptada}</small> : null}
            </span>
            {p.cotizacion ? (
              <Link href={`/erp/cotizaciones/${p.cotizacion.id}`} className={styles.folio}>
                {p.cotizacion.folioEnviado || p.cotizacion.quoteNumber}
              </Link>
            ) : onLigarCotizacion ? (
              <LinkButton onClick={onLigarCotizacion} className={styles.ligar}>Ligar cotización</LinkButton>
            ) : (
              <span className={g.valor}>Sin cotización</span>
            )}
          </div>
        </li>
      </ul>
    </RecordSection>
  );
}
