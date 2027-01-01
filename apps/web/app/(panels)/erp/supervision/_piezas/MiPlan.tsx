"use client";

import { useEffect, useState } from "react";
import { Alert, Badge } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { toast } from "@/components/Toast";
import { contar } from "@/lib/plural";
import { enviarPlan, guardarRenglon, quitarRenglon, type EquipoSupervision, type PlanDiario, type RenglonVisto } from "@/lib/supervision-api";
import { borradorDe, diaDe, enDoce, horaDelDia, paraMandar, type Borrador } from "@/lib/supervision-plan";
import { avisosDe } from "./Avisos";
import FilaRenglon, { Rotulos } from "./FilaRenglon";
import FormRenglon from "./FormRenglon";
import PegarPlan from "./PegarPlan";
import { ESTADO_PLAN } from "./PlanRecibido";
import PorMandar from "./PorMandar";
import s from "./supervision.module.css";

/** El plan de quien lo hace: lo que ya mandó (se corrige renglón por renglón) y lo que está armando. */
export default function MiPlan({
  token,
  plan,
  fecha,
  horaPlan,
  seEspera,
  datos,
  filas,
  onFilas,
  onCambio,
}: {
  token: string;
  plan: PlanDiario | null;
  fecha: string;
  horaPlan: string;
  seEspera: boolean;
  datos: EquipoSupervision | null;
  filas: Borrador[];
  onFilas: (filas: Borrador[]) => void;
  onCambio: () => Promise<void> | void;
}) {
  const [editar, setEditar] = useState<RenglonVisto | null>(null);
  const devuelto = plan?.estado === "DEVUELTO";
  const enviado = plan && !devuelto ? plan : null;

  // Lo devuelto vuelve a la mesa tal como se mandó, para corregirlo y no para escribirlo otra vez.
  const devueltoId = devuelto ? `${plan.id}|${plan.updatedAt}` : null;
  useEffect(() => {
    if (!devueltoId || !plan || filas.length) return;
    onFilas(plan.renglones.map((r) => borradorDe(r, true)));
    // Solo al llegar la devolución: si después los quita, no regresan solos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devueltoId]);

  const mandar = async (listas: Borrador[]) => {
    if (enviado) {
      // De uno en uno: si alguno falla, los que ya entraron salen de la lista y no se duplican al reintentar.
      const faltan = [...listas];
      try {
        while (faltan.length) {
          await guardarRenglon(token, enviado.id, paraMandar(faltan[0]!));
          faltan.shift();
        }
        toast.success("Ya están en tu plan");
      } finally {
        onFilas(faltan);
        await onCambio();
      }
      return;
    }
    await enviarPlan(token, { fecha, renglones: listas.map(paraMandar) });
    onFilas([]);
    toast.success("Plan mandado");
    await onCambio();
  };

  return (
    <div className={s.columna}>
      {devuelto ? (
        <Alert tone="warning" title="Te devolvieron el plan">
          {plan.notaSupervisor ? `«${plan.notaSupervisor}» ` : ""}Corrígelo aquí abajo y vuelve a mandarlo.
        </Alert>
      ) : null}
      {enviado ? (
        <section className={s.tarjeta} aria-label="Tu plan">
          <header className={s.cabeza}>
            <div className={s.texto}>
              <h2 className={s.titulo}>Tu plan para el {diaDe(fecha)}</h2>
              <p className={s.pista}>
                {[
                  `Mandado a las ${horaDelDia(enviado.createdAt)}`,
                  contar(enviado.renglones.length, "renglón", "renglones"),
                  enviado.supervisor?.nombre && enviado.estado !== "PROGRAMADO" ? `lo programa ${enviado.supervisor.nombre}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <Badge tone={ESTADO_PLAN[enviado.estado].tone} dot>
              {ESTADO_PLAN[enviado.estado].label}
            </Badge>
          </header>
          {enviado.renglones.length ? (
            <div className={s.renglones}>
              <Rotulos />
              <ul className={s.lista}>
                {enviado.renglones.map((r) => (
                  <FilaRenglon
                    key={r.id}
                    r={borradorDe(r, true)}
                    avatarUrl={r.personaAvatar}
                    avisos={avisosDe(r, fecha)}
                    acciones={
                      r.actividadCreadaId ? (
                        <a className={s.verActividad} href={`/erp/actividades/${r.actividadCreadaId}`}>
                          Ver
                        </a>
                      ) : enviado.acceso.editar ? (
                        <button type="button" className={s.mas} aria-label={`Corregir «${r.actividad}»`} onClick={() => setEditar(r)}>
                          <Ico nombre="pencil" size={17} />
                        </button>
                      ) : null
                    }
                  />
                ))}
              </ul>
            </div>
          ) : (
            <p className={s.libre}>{enviado.texto}</p>
          )}
        </section>
      ) : null}

      <PorMandar
        titulo={enviado ? "Agregar a tu plan" : `Tu plan para el ${diaDe(fecha)}`}
        pista={
          enviado
            ? "Si salió algo más, agrégalo: le llega a quien programa tu plan."
            : filas.length
              ? "Se guarda en este equipo mientras lo armas."
              : seEspera
                ? `Mándalo antes de las ${enDoce(horaPlan)}, con un renglón por persona y tarea.`
                : "Agrega lo que se va a hacer ese día, si te sirve. No es obligatorio."
        }
        filas={filas}
        onFilas={onFilas}
        datos={datos}
        boton={enviado ? `Agregar ${contar(filas.length, "renglón", "renglones")}` : devuelto ? "Volver a mandarlo" : "Mandar el plan"}
        onMandar={mandar}
      />
      <PegarPlan token={token} onRenglones={(nuevas) => onFilas([...filas, ...nuevas])} />

      {editar && enviado ? (
        <FormRenglon
          key={editar.id}
          renglon={borradorDe(editar, true)}
          datos={datos}
          onCerrar={() => setEditar(null)}
          onGuardar={async (r) => {
            await guardarRenglon(token, enviado.id, paraMandar(r));
            await onCambio();
          }}
          onQuitar={async () => {
            await quitarRenglon(token, enviado.id, editar.id);
            await onCambio();
          }}
        />
      ) : null}
    </div>
  );
}
