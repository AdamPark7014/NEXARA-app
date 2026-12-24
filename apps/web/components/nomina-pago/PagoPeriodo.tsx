"use client";

/**
 * «Pagar»: de cuándo a cuándo, a quién y cuánto (Adam, 24-12-2026). Una semana, una quincena, un mes o las fechas que se elijan.
 * Solo dirección. Al pagar sale el recibo con la firma de Christian y le llega a la persona para firmarlo.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Alert, Avatar, Button, Card, EmptyState, SearchInput, Segmented, SkeletonRows, Stat, StatRow, StatusBadge } from "@/components/base";
import MesParaElegir from "@/components/ausencias/MesParaElegir";
import Cajon from "@/components/ui/Cajon";
import { formatApiError } from "@/lib/erp-api";
import { hoyMx } from "@/lib/horarios-api";
import { formatoMonedaMx } from "@/lib/nomina-pago-api";
import { ETIQUETA_RECIBO, TONO_RECIBO, periodoLargo } from "@/lib/recibos-nomina";
import { asistenciaCorta, diasEntre, equipoPeriodo, loQueFalta, mover, rangoDe, tocarRango, type EquipoPeriodo, type FilaPeriodo, type Rango, type TipoPeriodo } from "@/lib/pago-periodo-api";
import PagarPersona from "./PagarPersona";
import s from "./periodo.module.css";

const personas = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;
const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function PagoPeriodo({ token, onCambio }: { token: string; onCambio?: () => void }) {
  const [tipo, setTipo] = useState<TipoPeriodo>("semana");
  const [rango, setRango] = useState<Rango>(() => rangoDe("semana"));
  const [eligiendo, setEligiendo] = useState(false);
  const [datos, setDatos] = useState<EquipoPeriodo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<FilaPeriodo | null>(null);
  const [q, setQ] = useState("");
  const busca = useDeferredValue(sinAcentos(q.trim()));
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const id = ++pedido.current;
    setError(null);
    try {
      const r = await equipoPeriodo(token, rango);
      if (id === pedido.current) setDatos(r);
    } catch (e) {
      if (id === pedido.current) setError(formatApiError(e, "No se pudo calcular el periodo."));
    }
  }, [token, rango]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const v = datos && datos.desde === rango.desde && datos.hasta === rango.hasta ? datos : null;
  const filas = useMemo(() => (v?.filas ?? []).filter((f) => !busca || sinAcentos(`${f.nombre} ${f.puesto ?? ""}`).includes(busca)), [v, busca]);
  const porPagar = filas.filter((f) => !f.pagado && f.total > 0);
  const aMedias = filas.filter((f) => loQueFalta(rango, f.pagado));
  const pagadas = filas.filter((f) => f.pagado && !loQueFalta(rango, f.pagado));
  const sinMonto = filas.filter((f) => !f.pagado && f.total <= 0);

  const elegirTipo = (t: TipoPeriodo) => {
    if (t === "fechas") return setEligiendo(true);
    setTipo(t);
    setRango(rangoDe(t));
  };

  return (
    <div className={s.pila}>
      <div className={s.barra}>
        <Segmented
          ariaLabel="Cuánto tiempo pagar"
          value={tipo}
          onChange={elegirTipo}
          items={[
            { id: "semana", label: "Semana" },
            { id: "quincena", label: "Quincena" },
            { id: "mes", label: "Mes" },
            { id: "fechas", label: "Elegir fechas" },
          ]}
        />
        <div className={s.periodo}>
          <Button variant="ghost" size="sm" icon aria-label="Periodo anterior" onClick={() => setRango(mover(tipo, rango, -1))}>
            <ChevronLeftIcon fontSize="small" />
          </Button>
          <button type="button" className={s.fechas} onClick={() => setEligiendo(true)} aria-label={`Periodo del ${periodoLargo(rango.desde, rango.hasta)}. Cambiar fechas`}>
            {periodoLargo(rango.desde, rango.hasta)}
          </button>
          <Button variant="ghost" size="sm" icon aria-label="Periodo siguiente" onClick={() => setRango(mover(tipo, rango, 1))}>
            <ChevronRightIcon fontSize="small" />
          </Button>
        </div>
      </div>

      {error ? (
        <Alert
          tone="danger"
          role="alert"
          title="No se pudo calcular el periodo"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      {!v ? (
        error ? null : (
          <Card>
            <SkeletonRows rows={7} label="Calculando el periodo" />
          </Card>
        )
      ) : (
        <>
          <StatRow ariaLabel="Resumen del periodo">
            <Stat label="Por pagar" value={formatoMonedaMx(v.totales.porPagar)} hint={personas(v.totales.personas)} />
            <Stat label="Pagado" value={formatoMonedaMx(v.totales.pagado)} hint={personas(v.totales.pagadas)} />
          </StatRow>
          {v.filas.length > 8 ? (
            <div>
              <SearchInput placeholder="Buscar persona" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          ) : null}
          <Grupo titulo="Por pagar" filas={porPagar} onAbrir={setAbierta} />
          <Grupo titulo="Pagados en parte" filas={aMedias} onAbrir={setAbierta} />
          <Grupo titulo="Ya pagados" filas={pagadas} onAbrir={setAbierta} />
          <Grupo titulo="Sin monto" filas={sinMonto} onAbrir={setAbierta} />
          {!filas.length ? (
            <Card>
              <EmptyState tone="neutral" title={busca ? "Nadie con ese nombre" : "Nadie en este periodo"} description={busca ? "Prueba con otra parte del nombre." : "Aparece quien tiene nómina en esas fechas."} />
            </Card>
          ) : null}
        </>
      )}

      {eligiendo ? (
        <ElegirFechas
          inicial={rango}
          onCerrar={() => setEligiendo(false)}
          onElegir={(r) => {
            setTipo("fechas");
            setRango(r);
            setEligiendo(false);
          }}
        />
      ) : null}
      {abierta ? (
        <PagarPersona
          key={`${abierta.userId}:${rango.desde}:${rango.hasta}`}
          token={token}
          persona={abierta}
          rango={rango}
          onCerrar={() => setAbierta(null)}
          onOtrasFechas={(r) => {
            setTipo("fechas");
            setRango(r);
          }}
          onCambio={() => {
            void cargar();
            onCambio?.();
          }}
        />
      ) : null}
    </div>
  );
}

function Grupo({ titulo, filas, onAbrir }: { titulo: string; filas: FilaPeriodo[]; onAbrir: (f: FilaPeriodo) => void }) {
  if (!filas.length) return null;
  return (
    <section aria-label={titulo}>
      <h2 className={s.titulo}>{titulo}</h2>
      <Card>
        <ul className={s.lista}>
          {filas.map((f) => (
            <li key={f.userId}>
              <button type="button" className={s.fila} onClick={() => onAbrir(f)}>
                <Avatar name={f.nombre} avatarUrl={f.avatarUrl} size={40} />
                <span className={s.texto}>
                  <strong>{f.nombre}</strong>
                  <span className={s.meta}>{f.pagado ? f.pagado.texto : f.sinSueldo ? "Sin sueldo capturado" : asistenciaCorta(f.asistencia)}</span>
                </span>
                <span className={s.derecha}>
                  <span className={s.monto}>{formatoMonedaMx(f.pago?.total ?? f.total)}</span>
                  {f.pago?.recibo ? (
                    <StatusBadge size="sm" label={ETIQUETA_RECIBO[f.pago.recibo.estado]} tone={TONO_RECIBO[f.pago.recibo.estado]} />
                  ) : !f.pagado && f.sugeridos ? (
                    <span className={s.meta}>{f.sugeridos === 1 ? "1 descuento" : `${f.sugeridos} descuentos`}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function ElegirFechas({ inicial, onCerrar, onElegir }: { inicial: Rango; onCerrar: () => void; onElegir: (r: Rango) => void }) {
  const [r, setR] = useState<{ desde: string; hasta: string | null }>(inicial);
  const listo = { desde: r.desde, hasta: r.hasta ?? r.desde };
  const n = diasEntre(listo).length;
  return (
    <Cajon
      titulo="Elegir fechas"
      subtitulo="Toca el primer día y luego el último."
      onCerrar={onCerrar}
      pie={
        <Button variant="primary" disabled={n > 92} onClick={() => onElegir(listo)}>
          {n > 92 ? "Hasta 92 días" : `Ver ${n} ${n === 1 ? "día" : "días"}`}
        </Button>
      }
    >
      <p className={s.elegidas} aria-live="polite">
        {r.hasta ? periodoLargo(r.desde, r.hasta) : `Desde el ${periodoLargo(r.desde, r.desde)}. Falta el último día.`}
      </p>
      <MesParaElegir elegidos={diasEntre(listo)} mesInicial={(inicial.desde || hoyMx()).slice(0, 7)} onCambiar={(f) => setR((x) => tocarRango(x, f))} />
    </Cajon>
  );
}
