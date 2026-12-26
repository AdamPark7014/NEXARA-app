"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/base";
import { cifraATiempo, cotizacionesDelPeriodo, type CifraInicio, type Delta, type RangosComparables } from "@/lib/inicio-reglas";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import type { DineroResumen } from "@/lib/dinero-api";
import { cifrasDeDinero, type CifraDeDinero } from "@/lib/dinero-reglas";
import type { KpisEquipoResponse } from "@/lib/kpis-equipo";
import { Icono, Triangulo } from "./iconos";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

function igualQue(contra: string): string {
  return contra === "ayer" ? "Igual que ayer" : contra === "mes pasado" ? "Igual que el mes pasado" : "Igual que la semana pasada";
}

function Comparacion({ delta }: { delta: Delta }) {
  if (delta.sube === null) {
    return (
      <span className={s.delta} data-t="igual">
        {igualQue(delta.contra)}
      </span>
    );
  }
  return (
    <span className={s.delta} data-t={delta.sube ? "sube" : "baja"}>
      <Triangulo sube={delta.sube} />
      <span className={s.oculto}>{delta.sube ? "Sube " : "Baja "}</span>
      {delta.texto}
      <span className={s.contra}>&nbsp;vs {delta.contra}</span>
    </span>
  );
}

function Celda({ cifra, actualizando }: { cifra: CifraInicio; actualizando: boolean }) {
  return (
    <Link href={cifra.href} className={[s.celda, actualizando ? s.actualizando : ""].filter(Boolean).join(" ")}>
      <div className={s.etiqueta}>
        {cifra.etiqueta}
        <Icono nombre="chevron" size={14} />
      </div>
      <div className={s.cifra} data-largo={cifra.valor.length >= 13 ? "grande" : undefined}>
        {cifra.valor}
      </div>
      <div className={s.pie}>{cifra.pie}</div>
      {cifra.delta ? <Comparacion delta={cifra.delta} /> : null}
    </Link>
  );
}

/** Caja, por cobrar o por pagar: lo dice `accounting/dinero`, igual que contabilidad. Sin comparación (la API no la trae). */
function CeldaDinero({ cifra, actualizando }: { cifra: CifraDeDinero; actualizando: boolean }) {
  return (
    <Link href={cifra.href} className={[s.celda, actualizando ? s.actualizando : ""].filter(Boolean).join(" ")}>
      <div className={s.etiqueta}>
        {cifra.etiqueta}
        <Icono nombre="chevron" size={14} />
      </div>
      <div className={s.cifra} data-largo={cifra.valor.length >= 13 ? "grande" : undefined}>
        {cifra.valor}
      </div>
      <div className={s.pie} data-aviso={cifra.aviso ? "true" : undefined}>
        {cifra.pie}
      </div>
    </Link>
  );
}

function CeldaEsqueleto({ etiqueta }: { etiqueta: string }) {
  return (
    <div className={s.celda} role="status" aria-busy="true" aria-label={`Cargando ${etiqueta}`}>
      <div className={s.etiqueta}>{etiqueta}</div>
      <span className={s.sk} style={{ width: "70%", height: 31, margin: "4px 0 8px" }} />
      <span className={s.sk} style={{ width: "85%", height: 13, marginBottom: 6 }} />
      <span className={s.sk} style={{ width: "60%", height: 13 }} />
    </div>
  );
}

function CeldaFalla({ etiqueta, mensaje, onReintentar }: { etiqueta: string; mensaje: string; onReintentar: () => void }) {
  return (
    <div className={`${s.celda} ${s.celdaEstado}`}>
      <div className={s.etiqueta}>{etiqueta}</div>
      <p className={s.errorTxt} role="alert">
        {mensaje}
      </p>
      <Button size="sm" onClick={onReintentar}>
        Reintentar
      </Button>
    </div>
  );
}

function CeldaSinAcceso({ etiqueta, texto }: { etiqueta: string; texto: string }) {
  return (
    <div className={`${s.celda} ${s.celdaEstado}`}>
      <div className={s.etiqueta}>{etiqueta}</div>
      <p style={{ margin: "8px 0 0" }}>{texto}</p>
    </div>
  );
}

/**
 * Tres cifras con comparación (maqueta: «Por cerrar», «Ganadas», «Actividades a tiempo»). Cada una carga y
 * falla por su cuenta; sin periodo anterior no hay flecha; las series (mini gráfica) no existen en la API.
 */
export default function Cifras({
  cotizaciones,
  kpiActual,
  kpiAnterior,
  rangos,
  hoy,
  dinero = null,
}: {
  cotizaciones: Carga<CotizacionRow[]>;
  kpiActual: Carga<KpisEquipoResponse>;
  kpiAnterior: Carga<KpisEquipoResponse>;
  rangos: RangosComparables;
  hoy: string;
  /** Caja, por cobrar y por pagar (`accounting/dinero`). `null` = esta persona no ve contabilidad: no se pinta nada. */
  dinero?: Carga<DineroResumen> | null;
}) {
  const dePesos = useMemo(
    () => (cotizaciones.datos ? cotizacionesDelPeriodo(cotizaciones.datos, rangos, hoy) : null),
    [cotizaciones.datos, rangos, hoy],
  );
  const aTiempo = useMemo(
    () => (kpiActual.datos ? cifraATiempo(kpiActual.datos, kpiAnterior.datos, rangos.contra) : null),
    [kpiActual.datos, kpiAnterior.datos, rangos.contra],
  );

  const cifrasDinero = useMemo(() => (dinero?.datos ? cifrasDeDinero(dinero.datos) : null), [dinero?.datos]);
  // Sin permiso (lo dice el cliente o la API) no hay bloque: ni una cifra «sin acceso».
  const verDinero = dinero !== null && !dinero.sinPermiso;

  return (
    <>
    <section className={`${s.superficie} ${s.tira}`} aria-label="Cifras del periodo">
      {cotizaciones.sinPermiso ? (
        <>
          <CeldaSinAcceso etiqueta="Cotizaciones enviadas" texto="Tu rol no ve las cotizaciones." />
          <CeldaSinAcceso etiqueta="Firmadas" texto="Tu rol no ve las cotizaciones." />
        </>
      ) : cotizaciones.cargando ? (
        <>
          <CeldaEsqueleto etiqueta="Cotizaciones enviadas" />
          <CeldaEsqueleto etiqueta="Firmadas" />
        </>
      ) : dePesos ? (
        <>
          <Celda cifra={dePesos.enviadas} actualizando={cotizaciones.actualizando} />
          <Celda cifra={dePesos.firmadas} actualizando={cotizaciones.actualizando} />
        </>
      ) : (
        <>
          <CeldaFalla etiqueta="Cotizaciones enviadas" mensaje={cotizaciones.error ?? "No pudimos cargar las cotizaciones."} onReintentar={() => void cotizaciones.recargar()} />
          <CeldaFalla etiqueta="Firmadas" mensaje="Dependen de las cotizaciones." onReintentar={() => void cotizaciones.recargar()} />
        </>
      )}

      {kpiActual.sinPermiso ? (
        <CeldaSinAcceso etiqueta="Actividades a tiempo" texto="Tu rol no ve los indicadores del equipo." />
      ) : kpiActual.cargando ? (
        <CeldaEsqueleto etiqueta="Actividades a tiempo" />
      ) : aTiempo ? (
        <Celda cifra={aTiempo} actualizando={kpiActual.actualizando || kpiAnterior.actualizando} />
      ) : (
        <CeldaFalla etiqueta="Actividades a tiempo" mensaje={kpiActual.error ?? "No pudimos cargar los indicadores."} onReintentar={() => void kpiActual.recargar()} />
      )}
    </section>
    {verDinero && dinero ? (
      <section className={`${s.superficie} ${s.tira}`} aria-label="Dinero">
        {cifrasDinero ? (
          cifrasDinero.map((c) => <CeldaDinero key={c.clave} cifra={c} actualizando={dinero.actualizando} />)
        ) : dinero.cargando ? (
          <>
            <CeldaEsqueleto etiqueta="Caja" />
            <CeldaEsqueleto etiqueta="Por cobrar" />
            <CeldaEsqueleto etiqueta="Por pagar" />
          </>
        ) : (
          <div style={{ gridColumn: "1 / -1" }}>
            <CeldaFalla etiqueta="Dinero" mensaje={dinero.error ?? "No pudimos cargar el dinero."} onReintentar={() => void dinero.recargar()} />
          </div>
        )}
      </section>
    ) : null}
    </>
  );
}
