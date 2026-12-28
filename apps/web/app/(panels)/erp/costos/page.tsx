"use client";

/**
 * Costos · Horas sin proyecto (maqueta aprobada del 24-12-2026).
 *
 * El bloqueo del costo por proyecto: casi ninguna hora del reloj dice de qué proyecto es. Aquí se liga lo que quedó
 * suelto, lo más antiguo primero, con una sugerencia de las reglas o de la IA, y se corrige lo ya ligado. Ligar no toca
 * la actividad. El dinero solo llega a quien ve costos. Contrato: `/api/costos/por-ligar`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import { useUser } from "@/components/UserContext";
import {
  Alert,
  Button,
  EmptyState,
  FilterChip,
  FilterChips,
  LinkButton,
  MaestroDetalle,
  Segmented,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
} from "@/components/base";
import ElegirDestino, { type Destino } from "@/components/costos/ElegirDestino";
import FilaHoras from "@/components/costos/FilaHoras";
import { CostosSinRespuesta, PaginaCostos, useAccesoCostos } from "@/components/costos/piezas";
import s from "@/components/costos/horas.module.css";
import { toast } from "@/components/Toast";
import Cajon from "@/components/ui/Cajon";
import {
  deshacerLiga,
  getBandeja,
  getLigadas,
  horas,
  ligarActividad,
  nombreDeMes,
  pct,
  pesos,
  sugerirConIa,
  type Bandeja,
  type FilaLigada,
  type FilaPorLigar,
  type Ligadas,
  type Periodo,
} from "@/lib/costos";
import { formatApiError } from "@/lib/erp-api";
import { contar } from "@/lib/plural";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { canUserAccessPath } from "@/lib/user-access";

const PERIODOS: ReadonlyArray<{ id: Periodo; label: string }> = [
  { id: "este-mes", label: "Este mes" },
  { id: "mes-anterior", label: "Mes anterior" },
  { id: "todo", label: "Todo" },
];
type Ver = "por-ligar" | "ligadas";

export default function HorasSinProyecto() {
  const { token, user } = useUser();
  const acceso = useAccesoCostos(token);
  const conDetalle = useConDetalle();
  const [periodo, setPeriodo] = useState<Periodo>("este-mes");
  const [ver, setVer] = useState<Ver>("por-ligar");
  const [datos, setDatos] = useState<Bandeja | null>(null);
  const [ligadas, setLigadas] = useState<Ligadas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [elegida, setElegida] = useState<number | null>(null);
  const [cajon, setCajon] = useState(false);
  const [ocupada, setOcupada] = useState<number | null>(null);
  const [sugiriendo, setSugiriendo] = useState(false);
  const peticion = useRef(0);
  const enCurso = useRef(false);

  useFiltrosEnUrl({ periodo: periodo === "este-mes" ? null : periodo, ver: ver === "por-ligar" ? null : ver }, (l) => {
    if (PERIODOS.some((p) => p.id === l.periodo)) setPeriodo(l.periodo as Periodo);
    if (l.ver === "ligadas") setVer("ligadas");
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    try {
      const [bandeja, hechas] = await Promise.all([getBandeja(token, periodo), ver === "ligadas" ? getLigadas(token, periodo) : null]);
      if (n !== peticion.current) return;
      setDatos(bandeja);
      if (hechas) setLigadas(hechas);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron leer las horas."));
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, periodo, ver]);
  const alDia = useRef(cargar);
  alDia.current = cargar;

  useEffect(() => {
    if (acceso?.puedeLigar) void cargar();
  }, [acceso?.puedeLigar, cargar]);

  const verLigadas = ver === "ligadas";
  const filas: ReadonlyArray<FilaPorLigar | FilaLigada> | null = verLigadas ? (ligadas?.filas ?? null) : (datos?.filas ?? null);
  const abierta = filas?.find((f) => f.activityId === elegida) ?? (conDetalle ? (filas?.[0] ?? null) : null);

  const cambiarPeriodo = (p: Periodo) => {
    if (p === periodo) return;
    setPeriodo(p);
    // Lo del periodo anterior no se enseña bajo el nombre del nuevo.
    setDatos(null);
    setLigadas(null);
    setElegida(null);
  };
  const cambiarVer = (v: Ver) => {
    setVer(v);
    setElegida(null);
  };
  const elegir = (f: FilaPorLigar | FilaLigada) => {
    setElegida(f.activityId);
    if (!conDetalle) setCajon(true);
  };

  async function deshacer(f: FilaPorLigar | FilaLigada) {
    if (!token || enCurso.current) return;
    enCurso.current = true;
    setOcupada(f.activityId);
    try {
      await deshacerLiga(token, f.activityId);
      toast.success(`«${f.titulo}» regresó a las que faltan.`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo deshacer."));
    } finally {
      enCurso.current = false;
      setOcupada(null);
      void alDia.current();
    }
  }

  async function ligar(f: FilaPorLigar | FilaLigada, d: Destino) {
    if (!token || enCurso.current) return;
    enCurso.current = true;
    setOcupada(f.activityId);
    try {
      await ligarActividad(token, f.activityId, d.tipo, d.id, "liga" in f);
      // Se sigue con la de abajo: ligar es ir recorriendo la lista.
      const i = filas?.findIndex((x) => x.activityId === f.activityId) ?? -1;
      if (!("liga" in f)) setElegida(filas?.[i + 1]?.activityId ?? filas?.[i - 1]?.activityId ?? null);
      setCajon(false);
      toast.success({
        message: d.tipo === "INTERNA" ? `«${f.titulo}» quedó como trabajo interno.` : `«${f.titulo}» quedó en ${d.nombre}.`,
        // Una que ya estaba ligada no regresa a la lista de pendientes por un «Deshacer»: vuelve a donde estaba.
        onUndo: () => ("liga" in f ? void ligar({ ...f, liga: { ...f.liga, tipo: d.tipo, id: d.id } }, { tipo: f.liga.tipo, id: f.liga.id, nombre: f.liga.nombre }) : void deshacer(f)),
      });
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo ligar."));
    } finally {
      enCurso.current = false;
      setOcupada(null);
      void alDia.current();
    }
  }

  async function sugerir() {
    if (!token || sugiriendo) return;
    setSugiriendo(true);
    try {
      const r = await sugerirConIa(token, periodo);
      if (r.fallo && !r.consultadas) toast.error("La IA no contestó. Las actividades siguen igual; inténtalo en un momento.");
      else if (!r.consultadas) toast.info("La IA ya revisó todas las de este periodo. Las que quedan se eligen a mano.");
      else
        toast.success(
          `La IA revisó ${contar(r.consultadas, "actividad", "actividades")} y sugirió ${r.sugeridas}. Tú decides en cada una.${
            r.quedan > 0 ? ` Quedan ${r.quedan} por revisar.` : ""
          }`,
        );
      await alDia.current();
    } catch (e) {
      toast.error(formatApiError(e, "La IA no contestó. Las actividades siguen igual."));
    } finally {
      setSugiriendo(false);
    }
  }

  if (acceso?.sinRespuesta) return <CostosSinRespuesta acceso={acceso} titulo="Horas sin proyecto" />;
  if (acceso && !acceso.puedeLigar) {
    return (
      <PaginaCostos acceso={acceso} titulo="Costos">
        <EmptyState
          tone="neutral"
          title="Esta sección es de dirección, contabilidad y coordinación"
          description="Si llevas un proyecto, sus costos están en la pestaña Costos de ese proyecto."
        />
      </PaginaCostos>
    );
  }

  const r = datos?.resumen;
  const mes = nombreDeMes(datos?.mes ?? null);
  const enMes = mes ? ` en ${mes}` : "";
  const cargandoCifras = !r && !error;
  const veDinero = r ? r.costoPorLigar != null : Boolean(acceso?.veTodo);
  // Un «$0» diría que esas horas no costaron nada: lo que pasa es que nadie de ahí tiene sueldo capturado.
  const sinSueldos = Boolean(r && !r.costoPorLigar && r.horasSinTarifa);
  const quedanSinSugerencia = Boolean(datos?.filas.some((f) => !f.sugerencia));
  const total = verLigadas ? (ligadas?.total ?? 0) : (r?.actividades ?? 0);
  const panel = (f: FilaPorLigar | FilaLigada, suelto: boolean) => (
    <ElegirDestino
      key={`${ver}:${f.activityId}:${"liga" in f ? `${f.liga.tipo}${f.liga.id}` : (f.sugerencia?.id ?? "")}`}
      f={f}
      candidatos={datos?.candidatos ?? []}
      guardando={ocupada === f.activityId}
      suelto={suelto}
      puedeCrearProyecto={canUserAccessPath(user, "/erp/proyectos/nuevo")}
      onLigar={(d) => void ligar(f, d)}
    />
  );

  return (
    <>
      <PaginaCostos
        acceso={acceso}
        area={`Dinero · costos${mes ? ` de ${mes}` : ""}`}
        titulo="Horas sin proyecto"
        subtitulo="Cada hora del reloj se le carga a un proyecto, a una cotización o a la oficina."
        acciones={
          <>
            <Segmented ariaLabel="Periodo" items={[...PERIODOS]} value={periodo} onChange={cambiarPeriodo} />
            {datos?.iaDisponible && !verLigadas ? (
              <Button
                iconStart={<AutoAwesomeOutlinedIcon aria-hidden />}
                loading={sugiriendo}
                disabled={!quedanSinSugerencia}
                title={quedanSinSugerencia ? undefined : "Todas las que faltan ya tienen sugerencia"}
                onClick={() => void sugerir()}
              >
                Sugerir con IA
              </Button>
            ) : null}
          </>
        }
        cifras={
          <StatRow cols={4} ariaLabel="Resumen">
            <Stat label={mes ? `trabajadas en ${mes}` : "trabajadas en total"} value={horas(r?.horasTotal)} loading={cargandoCifras} icon={<AccessTimeRoundedIcon />} iconTone="info" />
            <Stat label="ya tienen a dónde ir" onClick={ver === "ligadas" ? undefined : () => cambiarVer("ligadas")} value={pct(r?.pctLigado)} loading={cargandoCifras} icon={<CheckRoundedIcon />} iconTone="success" />
            <Stat
              label="sin proyecto"
              value={horas(r?.horasPorLigar)}
              loading={cargandoCifras}
              icon={<WarningAmberRoundedIcon />}
              iconTone="warning"
              onClick={() => cambiarVer("por-ligar")}
            />
            {veDinero ? (
              <Stat
                label="costo por ligar" onClick={ver === "por-ligar" ? undefined : () => cambiarVer("por-ligar")}
                value={sinSueldos ? "—" : pesos(r?.costoPorLigar)}
                hint={sinSueldos ? "falta capturar los sueldos" : r?.horasSinTarifa ? `sin contar ${horas(r.horasSinTarifa)} de gente sin sueldo capturado` : undefined}
                loading={cargandoCifras}
                icon={<PaymentsOutlinedIcon />}
                iconTone="violet"
              />
            ) : (
              <Stat label="con sugerencia lista" onClick={ver === "por-ligar" ? undefined : () => cambiarVer("por-ligar")} value={r?.conSugerencia ?? "—"} loading={cargandoCifras} icon={<AutoAwesomeOutlinedIcon />} iconTone="violet" />
            )}
          </StatRow>
        }
        aviso={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
      >
        <div className={s.cabeza}>
          <div className={s.titulos}>
            <h2 className={s.titulo}>{verLigadas ? "Actividades ya ligadas" : "Actividades por ligar"}</h2>
            <span>{verLigadas ? "Lo último que se ligó, primero" : "La más antigua primero"}</span>
          </div>
          {r && (r.ligadasAMano > 0 || verLigadas) ? (
            <FilterChips ariaLabel="Qué ver">
              <FilterChip active={!verLigadas} count={r.actividades} dot="warning" onClick={() => cambiarVer("por-ligar")}>
                Por ligar
              </FilterChip>
              <FilterChip active={verLigadas} count={r.ligadasAMano} dot="success" onClick={() => cambiarVer("ligadas")}>
                Ya ligadas
              </FilterChip>
            </FilterChips>
          ) : null}
        </div>
        {!filas ? (
          error ? null : (
            <SkeletonRows rows={5} label="Cargando actividades" />
          )
        ) : filas.length ? (
          <MaestroDetalle etiqueta="A dónde va la actividad elegida" detalle={conDetalle && abierta ? panel(abierta, false) : null}>
            <ul className={s.lista} aria-label={verLigadas ? "Actividades ya ligadas" : "Actividades por ligar"} aria-busy={cargando || undefined}>
              {filas.map((f) => (
                <FilaHoras
                  key={f.activityId}
                  f={f}
                  activa={conDetalle && f.activityId === abierta?.activityId}
                  ocupada={ocupada === f.activityId}
                  onElegir={() => elegir(f)}
                  onAceptar={"sugerencia" in f && f.sugerencia ? () => void ligar(f, f.sugerencia!) : undefined}
                  onDeshacer={"liga" in f ? () => void deshacer(f) : undefined}
                />
              ))}
            </ul>
            {total > filas.length ? (
              <p className={s.nota}>
                {verLigadas
                  ? `Se ven las ${filas.length} más recientes de ${total}.`
                  : `Se ven las ${filas.length} más antiguas de ${total}. Al ligarlas aparecen las demás.`}
              </p>
            ) : null}
            <p className={s.nota}>Si llevas un proyecto, sus costos están en la pestaña Costos de ese proyecto.</p>
          </MaestroDetalle>
        ) : verLigadas ? (
          <EmptyState tone="neutral" title={`Nada ligado a mano${enMes}`} action={<Button onClick={() => cambiarVer("por-ligar")}>Ver las que faltan</Button>} />
        ) : (
          <EmptyState
            tone={r?.horasTotal ? "success" : "neutral"}
            title={r?.horasTotal ? `Nada por ligar${enMes}` : `Sin horas registradas${enMes}`}
            description={r?.horasTotal ? "Todas las horas ya tienen a dónde ir." : "Aquí llegan las horas del reloj de cada actividad."}
            action={periodo === "todo" ? undefined : <Button onClick={() => cambiarPeriodo("todo")}>Ver todos los meses</Button>}
          />
        )}
      </PaginaCostos>
      {!conDetalle && cajon && abierta ? (
        <Cajon titulo={verLigadas ? "¿A dónde la cambias?" : "¿A dónde va esta actividad?"} onCerrar={() => setCajon(false)}>
          {panel(abierta, true)}
        </Cajon>
      ) : null}
    </>
  );
}
