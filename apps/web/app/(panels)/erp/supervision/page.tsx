"use client";

import { irALista } from "@/lib/ir-a-lista";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AssignmentTurnedInOutlinedIcon from "@mui/icons-material/AssignmentTurnedInOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import ViewKanbanOutlinedIcon from "@mui/icons-material/ViewKanbanOutlined";
import {
  Alert,
  ButtonLink,
  DateInput,
  EmptyState,
  LinkButton,
  MaestroDetalle,
  ModulePage,
  Segmented,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
} from "@/components/base";
import ExcelExportadorDinamico from "@/components/excel/ExcelExportadorDinamico";
import NoCumplidasPorReprogramar from "@/components/ops/NoCumplidasPorReprogramar";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { useFiltrosEnUrl } from "@/lib/regreso";
import {
  enviarPlan,
  fetchCierre,
  fetchEquipoSupervision,
  fetchPlanes,
  guardarRenglon,
  hoyLocal,
  nuevoRenglonLocal,
  type CierreResponse,
  type EquipoSupervision,
  type PersonaEquipo,
  type PlanesResponse,
} from "@/lib/supervision-api";
import { borradorDe, diaDe, enDoce, guardarBorrador, leerBorrador, paraMandar, type Borrador } from "@/lib/supervision-plan";
import { CierreDelDia, CierresRecibidos, Personas } from "./_piezas/Cierre";
import Coordinadores from "./_piezas/Coordinadores";
import Decidir from "./_piezas/Decidir";
import FormRenglon from "./_piezas/FormRenglon";
import MiPlan from "./_piezas/MiPlan";
import PegarPlan from "./_piezas/PegarPlan";
import PlanRecibido from "./_piezas/PlanRecibido";
import PorMandar from "./_piezas/PorMandar";
import TuGente, { sobraLaLista } from "./_piezas/TuGente";
import s from "./_piezas/supervision.module.css";

type Vista = "plan" | "cierre";
const VISTAS: Array<{ id: Vista; label: string }> = [
  { id: "plan", label: "Plan del día" },
  { id: "cierre", label: "Cierre del día" },
];
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Supervisión (maqueta del 24-12-2026): cada coordinador manda su plan, el supervisor general lo programa y en la noche
 * entrega el cierre a dirección. Qué se ve y qué se puede hacer lo dice el servidor.
 */
export default function SupervisionPage() {
  const { token, user } = useUser();
  const yo = Number(user?.id ?? 0);
  const conDetalle = useConDetalle();
  const hoy = hoyLocal();
  const [vista, setVista] = useState<Vista>("plan");
  /** Vacía: el siguiente día de trabajo, que lo sabe el servidor (fines de semana y festivos). */
  const [fechaPlan, setFechaPlan] = useState("");
  const [fechaCierre, setFechaCierre] = useState(hoy);
  const [planes, setPlanes] = useState<PlanesResponse | null>(null);
  const [equipo, setEquipo] = useState<EquipoSupervision | null>(null);
  const [cierre, setCierre] = useState<CierreResponse | null>(null);
  const [errorPlan, setErrorPlan] = useState<string | null>(null);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [elegido, setElegido] = useState<number | null>(null);
  /** Lo escrito para dirección, por día: cambiar de pestaña o de fecha no lo pierde ni lo mezcla. */
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  /** Mi plan a medias; se guarda en este equipo por día. */
  const [mias, setMias] = useState<Borrador[]>([]);
  /** El plan que alguien me dictó, a nombre de su coordinador. */
  const [ajenas, setAjenas] = useState<Borrador[]>([]);
  const [autorId, setAutorId] = useState<number | null>(null);
  const [planear, setPlanear] = useState<PersonaEquipo | null>(null);
  const [escribir, setEscribir] = useState(false);
  const pedidoPlan = useRef(0);
  const pedidoCierre = useRef(0);

  useFiltrosEnUrl(
    { vista: vista === "plan" ? null : vista, fecha: vista === "plan" ? fechaPlan : fechaCierre === hoy ? null : fechaCierre },
    (leidos) => {
      const esCierre = leidos.vista === "cierre";
      if (esCierre) setVista("cierre");
      if (leidos.fecha && ES_FECHA.test(leidos.fecha)) (esCierre ? setFechaCierre : setFechaPlan)(leidos.fecha);
    },
  );

  const cargarPlanes = useCallback(async () => {
    if (!token) return;
    const n = ++pedidoPlan.current;
    try {
      const r = await fetchPlanes(token, fechaPlan || undefined);
      const e = await fetchEquipoSupervision(token, r.fecha);
      if (n !== pedidoPlan.current) return;
      setPlanes(r);
      setEquipo(e);
      setErrorPlan(null);
    } catch (e) {
      if (n === pedidoPlan.current) setErrorPlan(formatApiError(e, "No se pudieron cargar los planes."));
    }
  }, [token, fechaPlan]);
  useEffect(() => void cargarPlanes(), [cargarPlanes]);

  const veCierre = planes?.rol === "supervisor";
  const alLado = Boolean(planes?.puedeCerrar && conDetalle);
  /** Al lado del plan siempre va el de hoy; en su pestaña, el del día que se elija. */
  const fechaDelCierre = vista === "cierre" ? fechaCierre : hoy;
  const cargarCierre = useCallback(async () => {
    if (!token || !veCierre || (vista === "plan" && !alLado)) return;
    const n = ++pedidoCierre.current;
    try {
      const r = await fetchCierre(token, fechaDelCierre);
      if (n !== pedidoCierre.current) return;
      setCierre(r);
      setErrorCierre(null);
    } catch (e) {
      if (n === pedidoCierre.current) setErrorCierre(formatApiError(e, "No se pudo cargar el cierre."));
    }
  }, [token, veCierre, vista, alLado, fechaDelCierre]);
  useEffect(() => void cargarCierre(), [cargarCierre]);

  // Programar o corregir el plan cambia lo que se está viendo del día: se vuelven a leer los dos.
  const recargar = useCallback(async () => {
    await Promise.all([cargarPlanes(), cargarCierre()]);
  }, [cargarPlanes, cargarCierre]);

  const fecha = planes?.fecha ?? "";
  const delDia = planes && (!fechaPlan || planes.fecha === fechaPlan) ? planes : null;
  const cierreDelDia = cierre?.fecha === fechaDelCierre ? cierre : null;

  // El plan a medias de cada día se lee al abrirlo y se guarda con cada cambio.
  const diaDelBorrador = useRef("");
  useEffect(() => {
    if (!yo || !fecha || diaDelBorrador.current === fecha) return;
    diaDelBorrador.current = fecha;
    setMias(leerBorrador(yo, fecha));
    setAjenas([]);
    setAutorId(null);
    setElegido(null);
  }, [yo, fecha]);
  const cambiarMias = useCallback(
    (filas: Borrador[]) => {
      setMias(filas);
      if (yo && fecha) guardarBorrador(yo, fecha, filas);
    },
    [yo, fecha],
  );

  // Quien solo manda el suyo lo recibe en `planes` y en `propios`: aquí van los que se programan.
  const recibidos = useMemo(() => (delDia?.rol === "supervisor" ? delDia.planes : []), [delDia]);
  const propio = delDia?.propios[0] ?? null;
  const abierto = recibidos.find((p) => p.id === elegido) ?? recibidos.find((p) => p.estado === "ENVIADO") ?? recibidos[0] ?? null;
  const recibePlanes = Boolean(delDia?.rol === "supervisor" && (delDia.puedeCerrar || delDia.coordinadores.length || recibidos.length));
  const coordinadores = delDia?.coordinadores.filter((c) => c.id !== yo) ?? [];
  const faltan = coordinadores.filter((c) => c.estado === "FALTA").length;
  const llegaron = recibidos.filter((p) => p.autorId !== yo).length;
  /** El supervisor general también planea a su gente directa: lo programa él mismo. */
  const autores = [...(delDia?.puedeCerrar && delDia.puedeEnviar ? [{ id: yo, nombre: "Mi gente directa" }] : []), ...coordinadores];
  const autorElegido = autores.find((c) => c.id === autorId) ?? null;
  const suPlan = recibidos.find((p) => p.autorId === autorId && p.acceso.editar) ?? null;

  const mandarAjenas = async (filas: Borrador[]) => {
    if (!token || !autorId) return;
    if (suPlan) {
      const quedan = [...filas];
      try {
        while (quedan.length) {
          await guardarRenglon(token, suPlan.id, paraMandar(quedan[0]!));
          quedan.shift();
        }
        toast.success("Ya están en el plan");
      } finally {
        setAjenas(quedan);
        setElegido(suPlan.id);
        await recargar();
      }
      return;
    }
    const plan = await enviarPlan(token, { fecha, renglones: filas.map(paraMandar), ...(autorId === yo ? {} : { autorId }) });
    setAjenas([]);
    setAutorId(null);
    setElegido(plan.id);
    toast.success("Plan anotado. Ya lo puedes programar.");
    await recargar();
  };

  const filasExcelPlan = useMemo(
    () =>
      [...recibidos, ...(propio ? [propio] : [])].flatMap((p) =>
        p.renglones.map((r) => ({
          fecha,
          coordinador: p.autor?.nombre ?? "",
          estado: r.actividadCreadaId ? "Programado" : p.estado === "DEVUELTO" ? "Devuelto" : "Por programar",
          persona: r.personaNombre,
          actividad: r.actividad,
          deque: r.proyectoNombre || r.clienteNombre || "Interna",
          horario: [r.horarioEstimado, r.horarioFin].filter(Boolean).join(" a "),
          prioridad: r.prioridad,
          como: r.como,
          porque: r.porque,
        })),
      ),
    [recibidos, propio, fecha],
  );
  const filasExcelCierre = useMemo(() => {
    if (!cierreDelDia) return [];
    const grupos =
      cierreDelDia.rol === "supervisor"
        ? [{ nombre: user?.nombre ?? "Supervisor", personas: cierreDelDia.personas }]
        : [
            ...cierreDelDia.cierres.map((c) => ({ nombre: c.supervisor?.nombre ?? "Supervisor", personas: c.resumenJson?.personas ?? [] })),
            ...cierreDelDia.pendientes.map((p) => ({ nombre: p.supervisor.nombre, personas: p.personas })),
          ];
    return grupos.flatMap((g) =>
      g.personas.map((p) => ({
        fecha: cierreDelDia.fecha,
        supervisor: g.nombre,
        persona: p.nombre,
        programadas: p.programadas,
        cumplidas: p.terminadas,
        revision: p.en_revision,
        incumplidas: p.no_cumplidas,
        fuera: p.fuera_de_plan ?? 0,
        asistencia: p.checo,
        retardo: p.retardo,
        falta: p.falta && !p.justificado,
      })),
    );
  }, [cierreDelDia, user?.nombre]);

  if (!token) return null;

  const esPlan = vista === "plan";
  const errorAqui = esPlan ? errorPlan : (errorCierre ?? (planes ? null : errorPlan));
  const cambiarVista = (v: Vista) => {
    setVista(v);
    window.scrollTo?.({ top: 0 });
  };

  const verCierreCompleto = esPlan
    ? () => {
        setFechaCierre(hoy);
        cambiarVista("cierre");
      }
    : undefined;

  const cierrePanel = cierreDelDia ? (
    cierreDelDia.rol === "direccion" ? (
      <CierresRecibidos datos={cierreDelDia} esHoy={cierreDelDia.fecha === hoy} onVerTodas={verCierreCompleto} />
    ) : (
      <CierreDelDia
        token={token}
        cierre={cierreDelDia}
        esHoy={cierreDelDia.fecha === hoy}
        horaPlan={planes?.horaPlan ?? ""}
        conPersonas={esPlan || !conDetalle}
        comentario={comentarios[cierreDelDia.fecha] ?? ""}
        onComentario={(t) =>
          setComentarios((prev) => ({ ...prev, [cierreDelDia.fecha]: typeof t === "function" ? t(prev[cierreDelDia.fecha] ?? "") : t }))
        }
        onVerTodas={verCierreCompleto}
        onCambio={recargar}
      />
    )
  ) : errorCierre ? (
    <div className={s.panel}>
      <p className={s.pista}>{errorCierre}</p>
      <LinkButton onClick={() => void cargarCierre()}>Reintentar</LinkButton>
    </div>
  ) : (
    <div className={s.panel}>
      <SkeletonRows rows={5} label="Cargando el cierre" />
    </div>
  );

  const filasDeMiPlan = [...(propio && propio.estado !== "DEVUELTO" ? propio.renglones.map((r) => borradorDe(r, true)) : []), ...mias];
  const panelPlan = delDia?.puedeCerrar ? (
    cierrePanel
  ) : delDia?.puedeEnviar && equipo && !sobraLaLista(equipo, filasDeMiPlan, yo) ? (
    <TuGente datos={equipo} filas={filasDeMiPlan} fecha={fecha} yo={yo} onPlanear={setPlanear} />
  ) : null;

  return (
    <ModulePage
      card={false}
      area={`${planes?.rol === "autor" ? "Mi plan" : "Supervisión"} · ${diaDe(esPlan ? fecha || hoy : fechaCierre, true)}`}
      title={esPlan ? "Plan del día" : "Cierre del día"}
      description={
        esPlan
          ? recibePlanes
            ? "Cada coordinador manda su plan; se programa aquí y en la noche se compara con lo hecho."
            : "Di quién hace qué ese día. Quien programa lo recibe y cada quien ve su actividad."
          : "Lo planeado contra lo hecho, persona por persona."
      }
      secondaryActions={
        <>
          {veCierre ? <Segmented items={VISTAS} value={vista} onChange={cambiarVista} ariaLabel="Plan o cierre" /> : null}
          <ButtonLink href="/erp/pizarra" iconStart={<ViewKanbanOutlinedIcon aria-hidden />}>
            Ir a la pizarra
          </ButtonLink>
          {esPlan && filasExcelPlan.length ? (
            <ExcelExportadorDinamico
              preferenciaKey="nx-excel-cols-supervision"
              titulo="Supervisión: planes"
              filename={`supervision-planes-${fecha}`}
              rows={filasExcelPlan}
              getFecha={(r) => r.fecha}
              generadoPor={user?.nombre}
              columns={[
                { key: "fecha", label: "Fecha" },
                { key: "coordinador", label: "Coordinador" },
                { key: "persona", label: "Persona" },
                { key: "actividad", label: "Actividad" },
                { key: "deque", label: "De qué es" },
                { key: "horario", label: "Horario" },
                { key: "prioridad", label: "Prioridad" },
                { key: "estado", label: "Estado" },
                { key: "como", label: "Cómo" },
                { key: "porque", label: "Para qué" },
              ]}
            />
          ) : null}
          {!esPlan && filasExcelCierre.length ? (
            <ExcelExportadorDinamico
              preferenciaKey="nx-excel-cols-supervision-cierres"
              titulo="Supervisión: cierre diario"
              filename={`supervision-cierre-${fechaCierre}`}
              rows={filasExcelCierre}
              getFecha={(r) => r.fecha}
              getPersonaArea={(r) => `${r.persona} ${r.supervisor}`}
              generadoPor={user?.nombre}
              columns={[
                { key: "fecha", label: "Fecha" },
                { key: "supervisor", label: "Supervisor" },
                { key: "persona", label: "Persona" },
                { key: "programadas", label: "Programadas", tipo: "entero", total: "suma" },
                { key: "cumplidas", label: "Cumplidas", tipo: "entero", total: "suma" },
                { key: "revision", label: "En revisión", tipo: "entero", total: "suma" },
                { key: "incumplidas", label: "No cumplidas", tipo: "entero", total: "suma" },
                { key: "fuera", label: "Fuera de plan", tipo: "entero", total: "suma" },
                { key: "asistencia", label: "Registró asistencia", tipo: "booleano" },
                { key: "retardo", label: "Retardo", tipo: "booleano" },
                { key: "falta", label: "Falta", tipo: "booleano" },
              ]}
            />
          ) : null}
        </>
      }
      stats={
        esPlan && (recibePlanes || !delDia) && !(errorPlan && !delDia) ? (
          <StatRow cols={4} ariaLabel="Los planes de ese día">
            <Stat label={coordinadores.length === 1 ? "coordinador" : "coordinadores"} value={coordinadores.length} loading={!delDia} icon={<GroupsOutlinedIcon />} iconTone="info" onClick={esPlan && recibePlanes && coordinadores.length ? () => irALista("coordinadores") : undefined} />
            <Stat label={llegaron === 1 ? "plan recibido" : "planes recibidos"} value={llegaron} loading={!delDia} icon={<AssignmentTurnedInOutlinedIcon />} iconTone="success" onClick={esPlan && recibePlanes && coordinadores.length ? () => irALista("coordinadores") : undefined} />
            <Stat label={faltan === 1 ? "falta por mandar" : "faltan por mandar"} value={faltan} loading={!delDia} icon={<ScheduleOutlinedIcon />} iconTone="warning" onClick={esPlan && recibePlanes && coordinadores.length ? () => irALista("coordinadores") : undefined} />
            {delDia && !delDia.puedeCerrar ? (
              <Stat label="hora para mandarlo" value={enDoce(delDia.horaPlan)} icon={<SendOutlinedIcon />} iconTone="violet" />
            ) : (
              <Stat label="cierre a dirección" value={enDoce(delDia?.horaCierre)} loading={!delDia} icon={<SendOutlinedIcon />} iconTone="violet" onClick={() => cambiarVista("cierre")} ariaLabel="Ver el cierre del día" />
            )}
          </StatRow>
        ) : null
      }
      before={
        errorAqui ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void recargar()}>Reintentar</LinkButton>}>
            {errorAqui}
          </Alert>
        ) : null
      }
    >
      <div className={s.fecha}>
        <label>
          <span>{esPlan ? "Plan para el" : "Cierre del"}</span>
          <DateInput
            value={esPlan ? fechaPlan || fecha : fechaCierre}
            max={esPlan ? undefined : hoy}
            onChange={(e) => {
              if (!ES_FECHA.test(e.target.value)) return;
              if (esPlan) setFechaPlan(e.target.value);
              else setFechaCierre(e.target.value);
            }}
          />
        </label>
        {esPlan && fechaPlan ? <LinkButton onClick={() => setFechaPlan("")}>Volver al siguiente día de trabajo</LinkButton> : null}
        {!esPlan && fechaCierre !== hoy ? <LinkButton onClick={() => setFechaCierre(hoy)}>Volver a hoy</LinkButton> : null}
      </div>

      {esPlan ? (
        !delDia ? (
          errorPlan ? null : (
            <SkeletonRows rows={6} label="Cargando los planes" />
          )
        ) : (
          <MaestroDetalle etiqueta={delDia.puedeCerrar ? "Cierre de hoy" : equipo?.equipo.every((p) => p.id === yo) ? "Tu plan" : "Tu gente"} className={s.maestro} detalle={conDetalle ? panelPlan : null}>
            <div className={s.columna}>
              <Decidir token={token} fecha={fecha} pendientes={delDia.porDecidir.filter((x) => x.planId !== abierto?.id)} onCambio={recargar} />
              {delDia.puedeEnviar && !delDia.puedeCerrar ? (
                <MiPlan token={token} plan={propio} fecha={fecha} horaPlan={delDia.horaPlan} seEspera={delDia.seEspera !== false} datos={equipo} filas={mias} onFilas={cambiarMias} onCambio={recargar} />
              ) : null}
              {!conDetalle && !delDia.puedeCerrar ? panelPlan : null}
              {abierto ? <PlanRecibido mio={abierto.autorId === yo} key={abierto.id} token={token} plan={abierto} fecha={fecha} datos={equipo} onCambio={() => (setElegido(abierto.id), recargar())} /> : null}
              {recibePlanes && !abierto && (delDia.puedeCerrar || !delDia.puedeEnviar) ? (
                <EmptyState
                  title={`Todavía no llega ningún plan para el ${diaDe(fecha)}`}
                  description={`A las ${enDoce(delDia.horaPlan)} se avisa a quien no lo ha mandado. También les puedes recordar aquí.`}
                  tone="neutral"
                />
              ) : null}
              {recibePlanes ? (
                <>
                  <div id="coordinadores">
                  <Coordinadores
                    token={token}
                    fecha={fecha}
                    titulo={abierto ? "Los demás coordinadores" : "Coordinadores"}
                    lista={delDia.coordinadores.filter((c) => !abierto || c.planId !== abierto.id).map((c) => (c.id === yo ? { ...c, nombre: "Tu gente directa", puesto: null } : c))}
                    onAbrir={(id) => {
                      setElegido(id);
                      window.scrollTo?.({ top: 0, behavior: "smooth" });
                    }}
                    onCambio={recargar}
                  />
                  </div>
                  {delDia.puedeCerrar ? (
                    <>
                      {ajenas.length ? (
                        <PorMandar
                          titulo={autorId === yo ? "Para tu gente directa, por revisar" : autorElegido ? `Lo de ${autorElegido.nombre}, por revisar` : "Por revisar"}
                          pista={autorId === yo ? "Revisa cada renglón antes de programarlo." : "Revisa cada renglón. Queda a nombre de su coordinador, y se le avisa."}
                          filas={ajenas}
                          onFilas={setAjenas}
                          datos={equipo}
                          boton={suPlan ? "Agregar al plan" : "Anotar el plan"}
                          onMandar={mandarAjenas}
                        />
                      ) : null}
                      <PegarPlan
                        token={token}
                        autores={autores}
                        autorId={autorId}
                        onAutor={setAutorId}
                        onRenglones={(nuevas) => setAjenas((prev) => [...prev, ...nuevas])}
                        onEscribir={() => setEscribir(true)}
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {!recibePlanes && !delDia.puedeEnviar && !delDia.porDecidir.length ? (
                <EmptyState title="Nada para ti en este plan" description="Aquí planea quien tiene gente a cargo. Lo tuyo sale en Actividades." tone="neutral" />
              ) : null}
            </div>
          </MaestroDetalle>
        )
      ) : (
        <MaestroDetalle etiqueta="El cierre" className={s.maestro} detalle={conDetalle && cierreDelDia?.rol === "supervisor" ? cierrePanel : null}>
          <div className={s.columna}>
            {!conDetalle || cierreDelDia?.rol !== "supervisor" ? (
              cierrePanel
            ) : (
              <section className={s.tarjeta} aria-label="Persona por persona">
                <h2 className={s.titulo}>Persona por persona</h2>
                <Personas personas={cierreDelDia.personas} abiertas />
              </section>
            )}
            {/* Lo que no se cumplió se reabre en lote antes de cerrar (plan a 10, ola 2). */}
            <NoCumplidasPorReprogramar token={token} />
          </div>
        </MaestroDetalle>
      )}

      {planear ? (
        <FormRenglon
          key={planear.id}
          renglon={nuevoRenglonLocal({ personaId: planear.id, personaNombre: planear.nombre })}
          nuevo
          datos={equipo}
          onCerrar={() => setPlanear(null)}
          onGuardar={(r) => cambiarMias([...mias, r])}
        />
      ) : null}
      {escribir ? (
        <FormRenglon renglon={nuevoRenglonLocal()} nuevo datos={equipo} onCerrar={() => setEscribir(false)} onGuardar={(r) => setAjenas((prev) => [...prev, r])} />
      ) : null}
    </ModulePage>
  );
}
