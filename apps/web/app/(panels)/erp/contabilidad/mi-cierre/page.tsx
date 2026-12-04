"use client";

import { useEffect, useState } from "react";
import { MesaPagina } from "@/components/mesa-contable/MesaPagina";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { useUser } from "@/components/UserContext";
import CrossPanelLink from "@/components/CrossPanelLink";
import Button from "@/components/ui/Button";
import { Tag } from "@/components/ui/DataTable";
import InlineAlert from "@/components/ui/InlineAlert";
import { SkeletonRows } from "@/components/base";
import s from "./mi-cierre.module.css";

type Item = { id: string; etiqueta: string; hecho: number; total: number; href: string };
type Tablero = { avancePct: number; items: Item[]; mes: number; anio: number };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Mes y año de hoy en México (no del reloj del navegador si está en otra zona). */
function mesDeHoy(): { mes: number; anio: number } {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit" }).format(new Date());
  const [anio, mes] = partes.split("-").map(Number);
  return { mes, anio };
}

/**
 * «Mi cierre» del mes (FIN-13): lo que falta para cerrar, con datos reales del mes elegido. La API
 * decide qué cuenta como hecho (`accounting/buzon-sat/mi-cierre?mes=&anio=`).
 */
export default function MiCierrePage() {
  const { token } = useUser();
  const [periodo, setPeriodo] = useState(mesDeHoy);
  const [data, setData] = useState<Tablero | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    setCargando(true);
    setError(null);
    erpFetch<Tablero>(`accounting/buzon-sat/mi-cierre?mes=${periodo.mes}&anio=${periodo.anio}`, token)
      .then((d) => vivo && setData(d))
      .catch((e) => vivo && setError(formatApiError(e)))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [token, periodo]);

  const mover = (delta: number) =>
    setPeriodo((p) => {
      const total = p.anio * 12 + (p.mes - 1) + delta;
      return { anio: Math.floor(total / 12), mes: (total % 12) + 1 };
    });
  const hoy = mesDeHoy();
  const esMesActual = periodo.mes === hoy.mes && periodo.anio === hoy.anio;

  return (
    <MesaPagina titulo="Mi cierre" descripcion="Lo que falta para cerrar el mes: bancos, CFDI recibidos, REP, DIOT y proveedores en la lista 69-B.">
      <div className={s.periodo}>
        <Button variant="ghost" onClick={() => mover(-1)} aria-label="Mes anterior">
          ‹
        </Button>
        <strong className={s.mes}>
          {MESES[periodo.mes - 1]} {periodo.anio}
        </strong>
        <Button variant="ghost" onClick={() => mover(1)} disabled={esMesActual} aria-label="Mes siguiente">
          ›
        </Button>
      </div>
      {error && <InlineAlert variant="danger" message={error} />}
      {cargando && !data ? (
        <SkeletonRows rows={5} />
      ) : data ? (
        <div className={s.tablero}>
          <p className={s.avance}>{data.avancePct} %</p>
          <div className={s.barra} role="progressbar" aria-valuenow={data.avancePct} aria-valuemin={0} aria-valuemax={100} aria-label="Avance del cierre">
            <div className={s.relleno} style={{ width: `${data.avancePct}%` }} />
          </div>
          <ul className={s.lista}>
            {data.items.map((i) => {
              const listo = i.total === 0 || i.hecho >= i.total;
              return (
                <li key={i.id} className={s.fila}>
                  <CrossPanelLink href={i.href}>{i.etiqueta}</CrossPanelLink>
                  <span className={s.cifra}>
                    {i.total === 0 ? "Sin movimientos" : `${i.hecho} de ${i.total}`}
                    <Tag variant={listo ? "positive" : "warning"}>{listo ? "Listo" : "Pendiente"}</Tag>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </MesaPagina>
  );
}
