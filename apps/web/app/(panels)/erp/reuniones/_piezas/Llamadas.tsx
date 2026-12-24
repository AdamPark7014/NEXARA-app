"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import CallOutlinedIcon from "@mui/icons-material/CallOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  FilterChip,
  FilterChips,
  LinkButton,
  ListaDeTarjetas,
  MaestroDetalle,
  SkeletonRows,
  TarjetaFila,
  useConDetalle,
  type Tone,
} from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { useLlamadas } from "@/components/llamadas/LlamadasProvider";
import { formatApiError } from "@/lib/erp-api";
import { ETIQUETA_CARRIL, llamadasApi, type EstadoParticipante, type FilaHistorial } from "@/lib/llamadas-api";
import {
  FILTROS_LLAMADAS,
  diaDeLlamada,
  duracionDe,
  horaDeLlamada,
  insigniaDeLlamada,
  lineaDeLlamada,
  porDia,
  rotuloDia,
  tituloDeLlamada,
  viva,
  type FiltroLlamadas,
} from "@/lib/reuniones-tablero";
import { Sello } from "./Comunes";
import s from "./tablero.module.css";

const ESTADO: Record<EstadoParticipante, { texto: string; tono: Tone }> = {
  SONANDO: { texto: "Sonando", tono: "info" },
  DENTRO: { texto: "Dentro", tono: "success" },
  SALIO: { texto: "Estuvo", tono: "success" },
  RECHAZO: { texto: "No la tomó", tono: "neutral" },
  NO_CONTESTO: { texto: "No contestó", tono: "warning" },
  ESPERANDO: { texto: "En la sala", tono: "info" },
};
/** La API manda de 30 en 30. */
const TANDA = 30;

/** Las llamadas propias (Dirección, todas): quién llamó, si se contestó, cuánto duró y su minuta. */
export default function Llamadas({
  token,
  yo,
  hoy,
  version,
  onVerMinuta,
}: {
  token: string;
  yo: number;
  hoy: string;
  version: number;
  onVerMinuta: (meetingId: number) => void;
}) {
  const conDetalle = useConDetalle();
  const llamadas = useLlamadas();
  const modulo = llamadas?.modulo ?? null;
  const [filas, setFilas] = useState<FilaHistorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [filtro, setFiltro] = useState<FiltroLlamadas>("todas");
  const [elegida, setElegida] = useState<number | null>(null);
  const cuantas = useRef(0);

  const cargar = useCallback(async () => {
    try {
      const nuevas = await llamadasApi.historial(token);
      // Refrescar no tira las antiguas que ya se pidieron.
      setFilas((prev) => {
        const minimo = nuevas.at(-1)?.id ?? 0;
        const viejas = (prev ?? []).filter((f) => f.id < minimo);
        cuantas.current = nuevas.length + viejas.length;
        return [...nuevas, ...viejas];
      });
      if (cuantas.current <= TANDA) setHayMas(nuevas.length === TANDA);
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las llamadas."));
    }
  }, [token]);
  useEffect(() => void cargar(), [cargar, version]);

  const pedirMas = async () => {
    const ultima = filas?.at(-1)?.id;
    if (!ultima) return;
    setCargandoMas(true);
    try {
      const mas = await llamadasApi.historial(token, ultima);
      setFilas((prev) => [...(prev ?? []), ...mas]);
      setHayMas(mas.length === TANDA);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar más llamadas."));
    } finally {
      setCargandoMas(false);
    }
  };

  const activo = FILTROS_LLAMADAS.find((f) => f.id === filtro)!;
  const visibles = (filas ?? []).filter(activo.pasa);
  const explicita = visibles.find((f) => f.id === elegida) ?? null;
  const abierta = conDetalle ? (explicita ?? visibles[0] ?? null) : explicita;
  const panel = abierta ? <PanelLlamada key={abierta.id} f={abierta} yo={yo} hoy={hoy} onVerMinuta={onVerMinuta} /> : null;

  if (!conDetalle && panel) {
    return (
      <div className={s.columna}>
        <span>
          <Button iconStart={<ArrowBackRoundedIcon aria-hidden />} onClick={() => setElegida(null)}>
            Llamadas
          </Button>
        </span>
        <div className={s.suelto}>{panel}</div>
      </div>
    );
  }

  return (
    <div className={s.columna}>
      {modulo && !modulo.activo ? (
        <Alert
          tone="info"
          action={
            modulo.puedeConfigurar ? (
              <ButtonLink size="sm" href="/erp/settings/llamadas">
                Encenderlas
              </ButtonLink>
            ) : undefined
          }
        >
          Las llamadas están apagadas.{modulo.puedeConfigurar ? "" : " Dirección las enciende en Parámetros."}
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : null}
      {!filas ? (
        error ? null : (
          <SkeletonRows rows={6} label="Cargando las llamadas" />
        )
      ) : !filas.length ? (
        <EmptyState
          titleAs="h2"
          icon={<CallOutlinedIcon aria-hidden />}
          title="Aún no hay llamadas"
          description="Se llama desde el chat o desde el perfil de una persona. Cada llamada deja aquí su minuta."
        />
      ) : (
        <MaestroDetalle etiqueta="La llamada elegida" className={s.maestro} detalle={panel}>
          <div className={s.columna}>
            <FilterChips ariaLabel="Filtrar llamadas">
              {FILTROS_LLAMADAS.map((f) => {
                const n = filas.filter(f.pasa).length;
                if (!n && f.id !== "todas" && f.id !== filtro) return null;
                return (
                  <FilterChip
                    key={f.id}
                    active={f.id === filtro}
                    count={n}
                    dot={f.id === "sin-contestar" ? "warning" : undefined}
                    onClick={() => setFiltro(f.id)}
                  >
                    {f.label}
                  </FilterChip>
                );
              })}
            </FilterChips>
            {porDia(
              visibles.map((f) => ({ f, fecha: diaDeLlamada(f.inicio) })),
              hoy,
            ).map((g) => (
              <section key={g.clave} className={s.grupo}>
                <h2 className={s.rotulo}>{g.titulo}</h2>
                <ListaDeTarjetas etiqueta={`Llamadas · ${g.titulo}`}>
                  {g.filas.map(({ f }) => {
                    const insignia = insigniaDeLlamada(f, hoy);
                    return (
                      <TarjetaFila
                        key={f.id}
                        href={f.meetingId ? `/erp/reuniones?id=${f.meetingId}` : "/erp/reuniones?tab=llamadas"}
                        activa={abierta?.id === f.id}
                        onElegir={() => setElegida(f.id)}
                      >
                        <span className={s.fila}>
                          <span className={s.hora}>{horaDeLlamada(f.inicio)}</span>
                          <Sello medio={f.origen === "REUNION" ? "VIDEO" : "LLAMADA"} />
                          <span className={s.texto}>
                            <span className={s.nombre}>{tituloDeLlamada(f, yo)}</span>
                            <span className={s.meta}>{lineaDeLlamada(f)}</span>
                          </span>
                          <span className={s.fin}>
                            <Badge tone={insignia.tono} dot>
                              {insignia.texto}
                            </Badge>
                          </span>
                        </span>
                      </TarjetaFila>
                    );
                  })}
                </ListaDeTarjetas>
              </section>
            ))}
            {hayMas ? (
              <Button loading={cargandoMas} onClick={() => void pedirMas()}>
                Ver más antiguas
              </Button>
            ) : null}
          </div>
        </MaestroDetalle>
      )}
    </div>
  );
}

function PanelLlamada({ f, yo, hoy, onVerMinuta }: { f: FilaHistorial; yo: number; hoy: string; onVerMinuta: (meetingId: number) => void }) {
  const llamadas = useLlamadas();
  const insignia = insigniaDeLlamada(f, hoy);
  // A un cliente no se le regresa la llamada desde aquí: eso va por su sala.
  const colegas = f.personas.filter((p) => p.userId && p.userId !== yo && p.rol !== "CLIENTE").map((p) => p.userId!);
  const puedeLlamar = Boolean(llamadas?.modulo?.activo) && f.origen === "INTERNA" && f.yo !== false && colegas.length > 0 && !viva(f);
  return (
    <div className={s.panel}>
      <div className={s.renglon}>
        <span className={s.que}>
          <Sello medio={f.origen === "REUNION" ? "VIDEO" : "LLAMADA"} />
          <p className={s.rotulo}>
            {f.origen === "CLIENTE"
              ? `Cliente${f.carril ? ` · ${ETIQUETA_CARRIL[f.carril]}` : ""}`
              : f.origen === "REUNION"
                ? "Videollamada de una reunión"
                : "Entre el equipo"}
          </p>
        </span>
        <Badge tone={insignia.tono} dot>
          {insignia.texto}
        </Badge>
      </div>
      <div className={s.texto}>
        <h2 className={s.titulo}>{tituloDeLlamada(f, yo)}</h2>
        <p className={s.meta}>
          {[`${rotuloDia(diaDeLlamada(f.inicio), hoy)} ${horaDeLlamada(f.inicio)}`, f.video ? "con video" : "solo voz", duracionDe(f.duracionSeg)]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {f.motivo ? <p className={s.parrafo}>{f.motivo}</p> : null}
      <section className={s.seccion}>
        <h3 className={s.subtitulo}>Quiénes</h3>
        <ul className={s.acuerdos}>
          {f.personas.map((p, i) => (
            <li key={p.userId ?? `x${i}`} className={s.acuerdo}>
              <span className={s.quien}>
                <Persona nombre={p.nombre} avatarUrl={p.foto} tam={28} />
                <span className={s.que2}>{p.nombre}</span>
              </span>
              <Badge size="sm" tone={ESTADO[p.estado].tono}>
                {ESTADO[p.estado].texto}
              </Badge>
            </li>
          ))}
        </ul>
      </section>
      {!f.contestadaAt && !viva(f) ? <p className={s.pista}>Nadie contestó, así que no tiene minuta.</p> : null}
      {puedeLlamar || (f.meetingId && f.contestadaAt) ? (
        <div className={s.sigue}>
          {puedeLlamar ? (
            <Button
              iconStart={f.video ? <VideocamOutlinedIcon aria-hidden /> : <CallOutlinedIcon aria-hidden />}
              disabled={llamadas!.enLlamada}
              variant={f.contestadaAt ? "secondary" : "primary"}
              onClick={() => void llamadas!.llamar(colegas, f.video)}
            >
              Volver a llamar
            </Button>
          ) : null}
          {f.meetingId && f.contestadaAt ? (
            <Button variant="primary" data-principal="" onClick={() => onVerMinuta(f.meetingId!)}>
              {f.minuta === "POR_APROBAR" ? "Revisar la minuta" : "Ver la reunión"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
