"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/base";
import { SkeletonRows } from "@/components/base/estados";
import InlineAlert from "@/components/ui/InlineAlert";
import {
  alturasDeSemanas,
  detalleDeFirma,
  etiquetaDeSemana,
  fraseDeFirma,
  semanasConDecisiones,
} from "@/lib/delegaciones-reglas";
import { formatApiError } from "@/lib/erp-api";
import { cargarMiFirma, type MiFirma } from "@/lib/workflow-api";
import s from "./cuando-no-este.module.css";

type Estado = { fase: "cargando" } | { fase: "listo"; datos: MiFirma } | { fase: "error"; mensaje: string };

/**
 * «Tu firma»: lo que decidiste cada semana en el flujo de aprobaciones (API v2, `workflow/mi-firma`): cuántas aprobaste y
 * rechazaste, por cuánto, a cuántas personas destrabaste y cuánto esperaban. Hoy cuenta solo el flujo de aprobaciones:
 * lo aprobado por las rutas directas (gastos, viáticos, vehículos…) todavía no entra, y la pantalla lo dice.
 */
export default function TuFirma({ token }: { token: string }) {
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });

  const cargar = useCallback(async () => {
    setEstado({ fase: "cargando" });
    try {
      setEstado({ fase: "listo", datos: await cargarMiFirma(token) });
    } catch (e) {
      setEstado({ fase: "error", mensaje: formatApiError(e, "No pudimos cargar tu firma.") });
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const datos = estado.fase === "listo" ? estado.datos : null;
  // De la más reciente a la más vieja, solo las semanas con algo que decir; la actual aunque esté en ceros.
  const semanas = useMemo(() => (datos ? [...datos.semanas].reverse() : []), [datos]);
  const alturas = useMemo(() => alturasDeSemanas(semanas), [semanas]);
  const hayDecisiones = datos ? semanasConDecisiones(datos).length > 0 : false;
  const actual = semanas[0] ?? null;

  return (
    <section className={s.seccion} aria-labelledby="firma-titulo">
      <div className={s.cabeza}>
        <div>
          <h2 id="firma-titulo" className={s.titulo}>
            Tu firma
          </h2>
          <p className={s.apoyo}>Lo que decidiste cada semana, de lunes a domingo, en las últimas ocho semanas.</p>
        </div>
      </div>

      {estado.fase === "cargando" ? (
        <div role="status" aria-busy="true" aria-label="Cargando tu firma">
          <SkeletonRows rows={3} label="Cargando tu firma" />
        </div>
      ) : estado.fase === "error" ? (
        <div className={s.aviso}>
          <InlineAlert
            variant="danger"
            message={estado.mensaje}
            action={
              <Button size="sm" variant="secondary" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          />
        </div>
      ) : !hayDecisiones ? (
        <p className={s.vacio}>Todavía no has aprobado ni rechazado nada en estas semanas. Cuando decidas una firma del flujo, aparece aquí.</p>
      ) : (
        <>
          {actual ? (
            <div className={s.firmaResumen}>
              <p className={s.firmaGrande}>{fraseDeFirma(actual)}</p>
              <p className={s.apoyo} style={{ margin: 0 }}>
                Semana del {etiquetaDeSemana(actual)}
              </p>
              <ul className={s.firmaLineas}>
                {detalleDeFirma(actual).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }} aria-label="Decisiones por semana">
            {semanas.map((sem, i) => (
              <li key={sem.semana} className={s.semana}>
                <span className={s.semanaEtiqueta}>{etiquetaDeSemana(sem)}</span>
                <span className={s.barra} aria-hidden="true">
                  <i style={{ width: `${Math.round((alturas[i] ?? 0) * 100)}%` }} />
                </span>
                <span className={s.semanaCifra}>
                  {sem.aprobadas + sem.rechazadas === 0
                    ? "—"
                    : `${sem.aprobadas} ${sem.aprobadas === 1 ? "aprobada" : "aprobadas"}${sem.rechazadas ? ` · ${sem.rechazadas} ${sem.rechazadas === 1 ? "rechazada" : "rechazadas"}` : ""}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className={s.pie}>
        Decisiones del flujo de aprobaciones. Lo que apruebas en Gastos, Viáticos o Vehículos todavía no se cuenta aquí.
        {datos?.truncado ? " Había más de 5,000 decisiones: se dejaron fuera las más antiguas." : ""}
      </p>
    </section>
  );
}
