"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardHead,
  Field,
  FilterChip,
  FilterChips,
  Input,
  Select,
  SkeletonRows,
  type Tone,
} from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import {
  NOTA_GUARDIA_MAX,
  diaCorto,
  fetchGuardias,
  finesDeSemana,
  programarGuardia,
  quitarGuardia,
  sumarDias,
  type EstadoGuardia,
  type Guardia,
  type GuardiasRango,
} from "@/lib/guardias-api";
import s from "./guardias.module.css";

const ERROR_CARGA = "No se pudieron cargar las guardias.";
const ERROR_PROGRAMAR = "No se pudo programar la guardia.";
const ERROR_QUITAR = "No se pudo quitar la guardia.";
const VACIO = "No tienes guardias programadas.";
/** Se enseña el fin de semana pasado para ver quién cumplió. */
const DIAS_ATRAS = 7;
const DIAS_ADELANTE = 35;

/** Una sola frase. Si el API manda un párrafo, se queda el respaldo. */
function unaFrase(texto: string, respaldo: string): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio) return respaldo;
  const partes = limpio.split(/(?<=[.!?])\s+/).filter(Boolean);
  return partes.length > 1 ? respaldo : limpio;
}

function horaCorta(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Etiqueta y tono de cómo va cada guardia (el API decide el estado). */
function estadoVisible(g: Guardia): { texto: string; tono: Tone } | null {
  const estado: EstadoGuardia | undefined = g.estado;
  if (estado === "LLEGO") return { texto: g.entradaAt ? `Llegó ${horaCorta(g.entradaAt)}` : "Llegó", tono: "success" };
  if (estado === "NO_LLEGO") return { texto: "No llegó", tono: "danger" };
  if (estado === "ESPERANDO") return { texto: "Sin entrada", tono: "warning" };
  return null;
}

/**
 * Guardias de sábado y domingo: quién debía trabajar y si llegó. Desde el 19-12-2026 cualquiera
 * checa en fin de semana; quien tiene guardia recibe el aviso «Tienes guardia hoy» y, si no
 * llega, su jefe se entera. Quién puede programar lo decide el API (`puedeProgramar`).
 */
export default function GuardiasPanel({ token }: { token: string }) {
  const [datos, setDatos] = useState<GuardiasRango | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [persona, setPersona] = useState("");
  const [fecha, setFecha] = useState("");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const personaRef = useRef<HTMLSelectElement>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
      setDatos(await fetchGuardias(token, { desde: sumarDias(hoy, -DIAS_ATRAS), hasta: sumarDias(hoy, DIAS_ADELANTE) }));
    } catch (e) {
      // Si ya había calendario, se queda a la vista; solo se avisa.
      setError(unaFrase(formatApiError(e, ERROR_CARGA), ERROR_CARGA));
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const fines = useMemo(() => (datos ? finesDeSemana(datos.desde, datos.hasta) : []), [datos]);
  /** Días que todavía se pueden programar: de hoy en adelante. */
  const diasLibres = useMemo(
    () =>
      fines
        .flatMap((f) => [f.sabado, f.domingo])
        .filter((d): d is string => Boolean(d) && (!datos || (d as string) >= datos.hoy)),
    [fines, datos],
  );
  const porDia = useMemo(() => {
    const m = new Map<string, Guardia[]>();
    for (const g of datos?.items ?? []) m.set(g.fecha, [...(m.get(g.fecha) ?? []), g]);
    return m;
  }, [datos]);

  // El primer día libre queda elegido: con solo escoger a la persona ya se puede guardar.
  useEffect(() => {
    if (!fecha && diasLibres.length) setFecha(diasLibres[0]);
  }, [diasLibres, fecha]);

  const programar = async () => {
    if (!persona || !fecha) return;
    setGuardando(true);
    setErrorForm(null);
    setHecho(null);
    try {
      const g = await programarGuardia(token, { userId: Number(persona), fecha, nota: nota.trim() || undefined });
      setHecho(`Guardia de ${g.persona?.nombre ?? "esa persona"} el ${diaCorto(fecha)} programada; ya le llegó el aviso.`);
      setPersona("");
      setNota("");
      await cargar();
    } catch (e) {
      setErrorForm(unaFrase(formatApiError(e, ERROR_PROGRAMAR), ERROR_PROGRAMAR));
    } finally {
      setGuardando(false);
    }
  };

  /** Desde el calendario: deja el día elegido y lleva el foco a «Persona». */
  const programarEn = (d: string) => {
    setFecha(d);
    setErrorForm(null);
    setHecho(null);
    personaRef.current?.focus();
    personaRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };

  const pedirQuitar = (g: Guardia) => {
    setConfirmar({
      title: "Quitar guardia",
      message: `${g.persona?.nombre ?? "Esta persona"} ya no tendrá guardia el ${diaCorto(g.fecha)} ni recibirá el aviso.`,
      confirmLabel: "Quitar",
      danger: true,
      fn: async () => {
        try {
          await quitarGuardia(token, g.id);
          await cargar();
        } catch (e) {
          setError(unaFrase(formatApiError(e, ERROR_QUITAR), ERROR_QUITAR));
        }
      },
    });
  };

  const encabezado = (
    <header className={s.cabeza}>
      <h2 className={s.titulo}>Guardias</h2>
      <p className={s.bajada}>
        Sábado y domingo checa cualquiera. Quien tiene guardia recibe el aviso de que le toca, y si no llega, su jefe
        se entera.
      </p>
    </header>
  );

  if (cargando && !datos) {
    return (
      <div className={s.panel}>
        {encabezado}
        <SkeletonRows rows={4} label="Cargando guardias" />
      </div>
    );
  }

  if (error && !datos) {
    return (
      <div className={s.panel}>
        {encabezado}
        <p className={s.frase} role="alert">
          {error}
        </p>
        <div className={s.reintento}>
          <Button size="sm" onClick={() => void cargar()}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }
  if (!datos) return null;

  const sinNada = !datos.puedeProgramar && datos.items.length === 0;
  const falta = !persona ? "Elige a la persona" : !fecha ? "Elige el día" : null;

  return (
    <div className={s.panel}>
      {encabezado}

      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}

      {datos.puedeProgramar ? (
        <Card aria-label="Programar guardia">
          <CardHead title="Programar guardia" />
          <div className={s.form}>
            <div className={s.campos}>
              <Field label="Persona" required>
                <Select ref={personaRef} value={persona} onChange={(e) => setPersona(e.target.value)}>
                  <option value="">Elige a quién</option>
                  {datos.personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                      {p.puesto ? ` · ${p.puesto}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className={s.diasElegir}>
              <span className={s.etiqueta} id="guardia-dia">
                Día
              </span>
              {diasLibres.length ? (
                <FilterChips ariaLabel="Día de la guardia">
                  {diasLibres.map((d) => (
                    <FilterChip key={d} active={fecha === d} onClick={() => setFecha(d)}>
                      {d === datos.hoy ? `Hoy · ${diaCorto(d)}` : diaCorto(d)}
                    </FilterChip>
                  ))}
                </FilterChips>
              ) : (
                <span className={s.nadie}>No hay sábados ni domingos por delante en este rango.</span>
              )}
            </div>
            <div className={s.campos}>
              <Field label="Nota" optional>
                <Input
                  value={nota}
                  maxLength={NOTA_GUARDIA_MAX}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Cubre emergencias de CCTV"
                />
              </Field>
            </div>
            {errorForm ? (
              <Alert tone="danger" role="alert">
                {errorForm}
              </Alert>
            ) : null}
            {hecho ? (
              <Alert tone="success" role="status">
                {hecho}
              </Alert>
            ) : null}
            <div className={s.pie}>
              {falta ? <span className={s.falta}>{falta}</span> : null}
              <Button
                variant="primary"
                iconStart={<EventAvailableOutlinedIcon fontSize="inherit" aria-hidden="true" />}
                disabled={Boolean(falta) || guardando}
                loading={guardando}
                onClick={() => void programar()}
              >
                Programar guardia
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {sinNada ? (
        <p className={s.frase} role="status">
          {VACIO}
        </p>
      ) : (
        <div className={s.fines}>
          {fines.map((f) => {
            const primero = (f.sabado ?? f.domingo) as string;
            const diasDelFin = [f.sabado, f.domingo].filter((d): d is string => Boolean(d));
            const pasado = diasDelFin.every((d) => d < datos.hoy);
            const total = diasDelFin.reduce((n, d) => n + (porDia.get(d)?.length ?? 0), 0);
            const faltaron = diasDelFin.reduce(
              (n, d) => n + (porDia.get(d) ?? []).filter((g) => g.estado === "NO_LLEGO").length,
              0,
            );
            // Un fin de semana pasado sin guardias no dice nada.
            if (pasado && total === 0) return null;
            return (
              <section
                key={primero}
                className={s.fin}
                data-pasado={pasado ? "true" : undefined}
                aria-label={`Fin de semana del ${diaCorto(primero)}`}
              >
                <header className={s.finHead}>
                  <h3 className={s.finTitulo}>
                    {pasado ? "Pasado · " : ""}Fin de semana del {diaCorto(primero)}
                  </h3>
                  {faltaron > 0 ? (
                    <Badge size="sm" tone="danger">
                      {faltaron === 1 ? "1 no llegó" : `${faltaron} no llegaron`}
                    </Badge>
                  ) : total > 0 ? (
                    <Badge size="sm" tone="brand">
                      {total === 1 ? "1 de guardia" : `${total} de guardia`}
                    </Badge>
                  ) : null}
                </header>
                <div className={s.dias}>
                  {diasDelFin.map((d) => {
                    const lista = porDia.get(d) ?? [];
                    // En un fin de semana pasado, el día sin guardias sobra.
                    if (pasado && lista.length === 0) return null;
                    const esHoy = d === datos.hoy;
                    const editable = datos.puedeProgramar && d >= datos.hoy;
                    return (
                      <div key={d} className={s.dia} data-hoy={esHoy ? "true" : undefined}>
                        <div className={s.diaHead}>
                          <strong className={s.diaNombre}>{diaCorto(d)}</strong>
                          {esHoy ? (
                            <Badge size="sm" tone="success" dot>
                              Hoy
                            </Badge>
                          ) : null}
                          {editable ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className={s.diaMas}
                              aria-label={`Programar guardia el ${diaCorto(d)}`}
                              onClick={() => programarEn(d)}
                            >
                              Agregar
                            </Button>
                          ) : null}
                        </div>
                        {lista.length === 0 ? (
                          <span className={s.nadie}>Nadie de guardia</span>
                        ) : (
                          <ul className={s.personas}>
                            {lista.map((g) => {
                              const nombre = g.persona?.nombre ?? `Persona #${g.userId}`;
                              const estado = estadoVisible(g);
                              return (
                                <li key={g.id} className={s.persona}>
                                  <PersonaTocable foto="sola" id={g.userId} nombre={nombre} avatarUrl={g.persona?.avatarUrl}><Avatar name={nombre} avatarUrl={g.persona?.avatarUrl} size={36} /></PersonaTocable>
                                  <span className={s.personaTexto}>
                                    <span className={s.personaNombre} title={nombre}>
                                      {nombre}
                                    </span>
                                    {estado || g.nota || g.persona?.puesto ? (
                                      <span className={s.personaMeta}>
                                        {estado ? (
                                          <Badge size="sm" tone={estado.tono} className={s.estado}>
                                            {estado.texto}
                                          </Badge>
                                        ) : null}
                                        {g.nota || g.persona?.puesto ? (
                                          <span className={s.personaNota}>{g.nota || g.persona?.puesto}</span>
                                        ) : null}
                                      </span>
                                    ) : null}
                                  </span>
                                  {g.puedeQuitar ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      icon
                                      className={s.quitar}
                                      aria-label={`Quitar guardia de ${nombre} el ${diaCorto(g.fecha)}`}
                                      title="Quitar guardia"
                                      onClick={() => pedirQuitar(g)}
                                    >
                                      <CloseOutlinedIcon fontSize="small" aria-hidden="true" />
                                    </Button>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}
