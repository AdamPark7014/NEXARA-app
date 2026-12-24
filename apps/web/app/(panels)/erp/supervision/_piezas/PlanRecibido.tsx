"use client";

import { useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import UndoRoundedIcon from "@mui/icons-material/UndoRounded";
import { Alert, Badge, Button, LinkButton, type Tone } from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import {
  decidirMover,
  devolverPlan,
  guardarRenglon,
  nuevoRenglonLocal,
  programarRenglon,
  programarTodo,
  quitarRenglon,
  retomarPlan,
  type EquipoSupervision,
  type EstadoPlan,
  type PlanDiario,
  type RenglonVisto,
} from "@/lib/supervision-api";
import { contar } from "@/lib/plural";
import { borradorDe, diaDe, horaDelDia, paraMandar, type Borrador } from "@/lib/supervision-plan";
import { avisosDe } from "./Avisos";
import FilaRenglon, { Rotulos } from "./FilaRenglon";
import FormRenglon from "./FormRenglon";
import useAccion from "./useAccion";
import s from "./supervision.module.css";

export const ESTADO_PLAN: Record<EstadoPlan | "FALTA", { label: string; tone: Tone }> = {
  ENVIADO: { label: "Por programar", tone: "info" },
  PROGRAMADO: { label: "Programado", tone: "success" },
  DEVUELTO: { label: "Devuelto", tone: "warning" },
  FALTA: { label: "Falta", tone: "warning" },
};

/** El plan de un coordinador, para quien lo programa: renglón por renglón o todo de una vez. */
export default function PlanRecibido({
  token,
  plan,
  fecha,
  datos,
  mio = false,
  onCambio,
}: {
  token: string;
  plan: PlanDiario;
  fecha: string;
  datos: EquipoSupervision | null;
  /** El supervisor general, con el plan de su gente directa. */
  mio?: boolean;
  onCambio: () => Promise<void> | void;
}) {
  const { ocupado, error, setError, hacer } = useAccion(onCambio);
  const [editar, setEditar] = useState<{ renglon: Borrador; nuevo: boolean } | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const autor = plan.autor?.nombre ?? "su coordinador";
  const pendientes = plan.renglones.filter((r) => !r.actividadCreadaId);
  const listos = plan.renglones.length - pendientes.length;
  const { acceso } = plan;

  const todo = () =>
    hacer(
      "todo",
      async () => {
        const { resultados } = await programarTodo(token, plan.id);
        const fallas = resultados.filter((x) => x.error);
        if (fallas.length) {
          const nombre = (id: string) => plan.renglones.find((r) => r.id === id)?.actividad || "Un renglón";
          // Se avisa después de volver a leer: `hacer` limpia el error al empezar, no al terminar.
          setError(fallas.map((x) => `«${nombre(x.renglonId)}»: ${x.error}`).join("\n"));
        }
        return { bien: resultados.length - fallas.length, mal: fallas.length };
      },
      ({ bien, mal }) => (mal ? (bien ? `${contar(bien, "renglón programado", "renglones programados")}; ${mal} por resolver` : null) : "Plan programado. Ya le llegó a cada quien."),
    );

  const devolver = () =>
    setPedir({
      titulo: "Devolver el plan",
      etiqueta: "Qué le falta",
      descripcion: `${autor} lo recibe con tu nota, lo corrige y lo vuelve a mandar.`,
      placeholder: "Falta la hora de Biblioteca y quién recoge el material",
      confirmar: "Devolver",
      minimo: 3,
      fn: async (nota) => {
        // Directo, no con `hacer`: si falla, el diálogo se queda abierto con la nota escrita.
        await devolverPlan(token, plan.id, nota);
        toast.success("Plan devuelto con tu nota");
        await onCambio();
      },
    });

  const menu = (r: RenglonVisto) => (
    <Desplegable etiqueta={`Acciones de «${r.actividad || "renglón"}»`} claseBoton={s.mas} boton={<Ico nombre="more" size={18} />}>
      {(cerrar) => (
        <>
          {r.actividadCreadaId ? (
            <OpcionDeMenu href={`/erp/actividades/${r.actividadCreadaId}`} icono={<Ico nombre="eye" size={16} />}>
              Ver la actividad
            </OpcionDeMenu>
          ) : (
            <>
              {acceso.programar && r.personaId ? (
                <OpcionDeMenu
                  icono={<Ico nombre="check" size={16} />}
                  onClick={() => {
                    cerrar();
                    void hacer(r.id, () => programarRenglon(token, plan.id, r.id), "Actividad programada");
                  }}
                >
                  Programar solo este
                </OpcionDeMenu>
              ) : null}
              <OpcionDeMenu
                icono={<Ico nombre="pencil" size={16} />}
                onClick={() => {
                  cerrar();
                  setEditar({ renglon: borradorDe(r, true), nuevo: false });
                }}
              >
                Corregir
              </OpcionDeMenu>
              <OpcionDeMenu
                peligro
                icono={<Ico nombre="x" size={16} />}
                onClick={() => {
                  cerrar();
                  void hacer(r.id, () => quitarRenglon(token, plan.id, r.id), "Renglón quitado del plan");
                }}
              >
                Quitar del plan
              </OpcionDeMenu>
            </>
          )}
        </>
      )}
    </Desplegable>
  );

  return (
    <section className={s.tarjeta} aria-label={`Plan de ${autor}`} aria-busy={Boolean(ocupado) || undefined}>
      <header className={s.cabeza}>
        <Persona nombre={autor} avatarUrl={plan.autor?.avatarUrl} tam={40} />
        <div className={s.texto}>
          <h2 className={s.titulo}>
            {mio ? `Tu gente directa, el ${diaDe(fecha)}` : `Plan de ${autor} para el ${diaDe(fecha)}`}
          </h2>
          <p className={s.pista}>
            {[
              `${mio ? "Anotado" : "Llegó"} a las ${horaDelDia(plan.createdAt)}`,
              contar(plan.renglones.length, "renglón", "renglones"),
              listos && pendientes.length ? `${listos} ya ${listos === 1 ? "programado" : "programados"}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Badge tone={ESTADO_PLAN[plan.estado].tone} dot>
          {ESTADO_PLAN[plan.estado].label}
        </Badge>
      </header>

      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => setError(null)}>Entendido</LinkButton>}>
          <span className={s.lineas}>{error}</span>
        </Alert>
      ) : null}
      {plan.estado === "DEVUELTO" ? (
        <Alert
          tone="warning"
          action={
            acceso.retomar ? (
              <LinkButton disabled={Boolean(ocupado)} onClick={() => void hacer("retomar", () => retomarPlan(token, plan.id), "El plan quedó como llegó")}>
                Retomarlo como llegó
              </LinkButton>
            ) : null
          }
        >
          Está devuelto{plan.notaSupervisor ? `: «${plan.notaSupervisor}»` : ""}. {autor} lo está corrigiendo.
        </Alert>
      ) : null}

      {plan.renglones.length ? (
        <div className={s.renglones}>
          <Rotulos />
          <ul className={s.lista}>
            {plan.renglones.map((r) => (
              <FilaRenglon
                key={r.id}
                r={borradorDe(r, true)}
                avatarUrl={r.personaAvatar}
                avisos={avisosDe(r, fecha, {
                  ocupado,
                  onDecidir: (si) =>
                    void hacer(`mover-${r.id}-${si ? "si" : "no"}`, () => decidirMover(token, plan.id, r.id, si), si ? "Listo, se puede programar" : "Avisamos que no se mueve"),
                })}
                acciones={r.actividadCreadaId || acceso.editar || acceso.programar ? menu(r) : null}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className={s.libre}>{plan.texto || "Este plan llegó sin renglones."}</p>
      )}

      {acceso.programar || acceso.devolver || acceso.editar ? (
        <footer className={s.pie}>
          {acceso.devolver ? (
            <Button iconStart={<UndoRoundedIcon aria-hidden />} disabled={Boolean(ocupado)} onClick={devolver}>
              Devolver el plan
            </Button>
          ) : null}
          {acceso.editar ? (
            <Button iconStart={<AddRoundedIcon aria-hidden />} disabled={Boolean(ocupado)} onClick={() => setEditar({ renglon: nuevoRenglonLocal(), nuevo: true })}>
              Agregar renglón
            </Button>
          ) : null}
          {acceso.programar && pendientes.length ? (
            <Button className={s.alFinal} variant="primary" iconStart={<CheckRoundedIcon aria-hidden />} loading={ocupado === "todo"} disabled={Boolean(ocupado)} onClick={() => void todo()}>
              {listos ? `Programar ${pendientes.length === 1 ? "el que falta" : `los ${pendientes.length} que faltan`}` : "Programar todo"}
            </Button>
          ) : null}
        </footer>
      ) : null}

      {editar ? (
        <FormRenglon
          key={editar.renglon.id}
          renglon={editar.renglon}
          nuevo={editar.nuevo}
          datos={datos}
          onCerrar={() => setEditar(null)}
          onGuardar={async (r) => {
            await guardarRenglon(token, plan.id, paraMandar(r));
            await onCambio();
          }}
          onQuitar={
            editar.nuevo
              ? undefined
              : async () => {
                  await quitarRenglon(token, plan.id, editar.renglon.id);
                  await onCambio();
                }
          }
        />
      ) : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </section>
  );
}
