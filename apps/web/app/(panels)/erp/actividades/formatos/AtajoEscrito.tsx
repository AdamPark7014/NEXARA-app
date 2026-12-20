"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import { Alert, Badge, Button, Input } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { estadoAsistente, interpretar, type RespuestaAsistente } from "@/lib/asistente-ia-api";
import {
  aplicarPropuesta,
  faltaParaInterpretar,
  lineaEntendida,
  MAX_LARGO_ATAJO,
  revisarPropuesta,
  textoParaPersona,
  type ActividadAplicada,
  type PersonaAtajo,
} from "@/lib/atajo-ia";
import { formatApiError } from "@/lib/erp-api";
import { hoyMx } from "@/lib/formatos-actividad";
import { resolveV2RoleKey } from "@/lib/user-access";
import s from "./formatos.module.css";

/**
 * «Escribe el atajo»: se escribe lo que se quiere asignar, la IA lo interpreta para la persona elegida, se ve
 * «Entendí: …» y «Aplicar» crea lo que no necesita revisión. No sustituye a «Asignar con IA»: lo que sí necesita
 * revisión se manda allá.
 */
export default function AtajoEscrito({
  persona,
  onCreadas,
}: {
  /** La persona elegida en «Quién» (null mientras nadie la elige). */
  persona: PersonaAtajo | null;
  onCreadas?: () => void;
}) {
  const { token, user } = useUser();
  const v2 = useMemo(() => resolveV2RoleKey(user), [user]);
  /** undefined = preguntando; false = quien no puede usar la IA no ve el campo (como el panel de «Asignar con IA»). */
  const [disponible, setDisponible] = useState<boolean | undefined>(undefined);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<RespuestaAsistente | null>(null);
  /** Para quién se interpretó: si luego se cambia de persona, lo entendido ya no vale. */
  const [paraId, setParaId] = useState<number | null>(null);
  const [hechas, setHechas] = useState<Record<number, ActividadAplicada>>({});
  const [errores, setErrores] = useState<Record<number, string>>({});
  const [aplicando, setAplicando] = useState(false);
  const aplicandoRef = useRef(false);
  const hechasRef = useRef<Record<number, ActividadAplicada>>({});

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    estadoAsistente(token)
      .then((r) => vivo && setDisponible(Boolean(r.disponible)))
      .catch(() => vivo && setDisponible(false));
    return () => {
      vivo = false;
    };
  }, [token]);

  const propuestas = useMemo(() => respuesta?.propuestas ?? [], [respuesta]);
  const vigente = Boolean(respuesta) && persona != null && paraId === persona.id;
  const hoy = hoyMx();

  const revisiones = useMemo(
    () =>
      vigente && persona
        ? propuestas.map((p) =>
            revisarPropuesta(p, {
              persona,
              creadorEmail: user?.email ?? null,
              isSuperAdmin: Boolean(user?.isSuperAdmin),
              v2Role: v2,
              opciones: respuesta?.opciones,
            }),
          )
        : [],
    [vigente, persona, propuestas, user?.email, user?.isSuperAdmin, v2, respuesta?.opciones],
  );

  const pendientesAplicar = revisiones.map((r, i) => ({ r, i })).filter(({ r, i }) => r.lista && !hechas[i]);
  const hechasLista = Object.entries(hechas);

  if (!token || disponible === false) return null;
  if (disponible === undefined) {
    return <div className={s.atajoReserva} role="status" aria-label="Preparando el atajo escrito" />;
  }

  const limpiar = () => {
    setRespuesta(null);
    setParaId(null);
    setHechas({});
    setErrores({});
    setError(null);
    hechasRef.current = {};
  };

  const cambiarTexto = (valor: string) => {
    setTexto(valor.slice(0, MAX_LARGO_ATAJO));
    if (respuesta) limpiar();
  };

  const entender = async (e?: FormEvent) => {
    e?.preventDefault();
    if (pensando) return;
    const falta = faltaParaInterpretar(persona, texto);
    if (falta || !persona) {
      setError(falta);
      return;
    }
    const frase = textoParaPersona(persona.nombre, texto);
    if (!frase) return;
    limpiar();
    setPensando(true);
    try {
      const r = await interpretar(token, frase);
      setRespuesta(r);
      setParaId(persona.id);
    } catch (err) {
      setError(formatApiError(err, "La IA no respondió. Vuelve a intentar."));
    } finally {
      setPensando(false);
    }
  };

  const aplicar = async () => {
    if (aplicandoRef.current || !persona) return;
    aplicandoRef.current = true;
    setAplicando(true);
    let creo = false;
    try {
      // Una por una: si una falla, las demás siguen y la tarjeta dice cuál.
      for (const { r, i } of pendientesAplicar) {
        if (hechasRef.current[i]) continue;
        try {
          const creada = await aplicarPropuesta(token, propuestas[i], r, persona);
          hechasRef.current = { ...hechasRef.current, [i]: creada };
          setHechas(hechasRef.current);
          setErrores((prev) => {
            const { [i]: _quitado, ...resto } = prev;
            return resto;
          });
          creo = true;
        } catch (err) {
          setErrores((prev) => ({ ...prev, [i]: formatApiError(err, "No se pudo crear.") }));
        }
      }
    } finally {
      aplicandoRef.current = false;
      setAplicando(false);
    }
    if (creo) onCreadas?.();
  };

  const huboErrores = Object.keys(errores).length > 0;
  const faltantesDeRevisar = revisiones.filter((r, i) => !r.lista && !hechas[i]).length;

  return (
    <section className={s.atajo} aria-labelledby="atajo-escrito-titulo">
      <div className={s.atajoCabeza}>
        <h2 id="atajo-escrito-titulo" className={s.titulo}>
          <AutoAwesomeOutlinedIcon fontSize="inherit" aria-hidden /> Escribe el atajo
        </h2>
        <p className={s.pista}>
          Dilo con tus palabras y vemos si lo entendemos bien antes de crear nada. Se asigna a quien elijas en «Quién».
        </p>
      </div>

      <form className={s.atajoFila} onSubmit={(e) => void entender(e)}>
        <Input
          id="atajo-texto"
          aria-label="Escribe el atajo"
          value={texto}
          maxLength={MAX_LARGO_ATAJO}
          placeholder="instalación de 6 cámaras en Toks Angelópolis el lunes"
          onChange={(e) => cambiarTexto(e.target.value)}
        />
        <Button type="submit" variant="secondary" loading={pensando} disabled={pensando || aplicando}>
          Interpretar
        </Button>
      </form>

      {error ? (
        <Alert tone="warning" role="alert" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      ) : null}

      {pensando ? (
        <p className={s.pista} role="status">
          Entendiendo…
        </p>
      ) : null}

      {respuesta && !pensando && !vigente ? (
        <p className={s.pista} role="status">
          Cambiaste de persona: vuelve a interpretar para ella.
        </p>
      ) : null}

      {vigente && !pensando && !propuestas.length ? (
        <Alert tone="info" role="status">
          {respuesta?.aclaracion?.trim() || "No entendí qué actividad es. Prueba con más detalle: qué, dónde y cuándo."}
        </Alert>
      ) : null}

      {vigente && !pensando && propuestas.length ? (
        <div className={s.entendi}>
          <p className={s.titulo}>Entendí:</p>
          <ul className={s.entendidas}>
            {propuestas.map((p, i) => {
              const r = revisiones[i];
              if (!r) return null;
              const { titulo, detalle } = lineaEntendida(p, r, hoy);
              const creada = hechas[i];
              return (
                <li key={`${i}-${p.titulo}`} className={s.entendida} data-estado={creada ? "creada" : r.lista ? "lista" : "revisar"}>
                  <div className={s.entendidaTexto}>
                    <b>{titulo}</b>
                    {detalle ? <small>{detalle}</small> : null}
                    {creada ? (
                      <small>
                        <Link href={`/erp/actividades/${creada.id}`}>
                          {creada.folio ? <Badge>{creada.folio}</Badge> : null} Abrir la actividad
                        </Link>
                        {creada.avisos.length ? ` · ${creada.avisos.join(" ")}` : ""}
                      </small>
                    ) : null}
                    {!creada && !r.lista ? (
                      <small className={s.faltaRevisar}>
                        Falta revisar: {r.motivos.join(" ")}{" "}
                        <Link href="/erp/pizarra">Abrir en Asignar con IA</Link>
                      </small>
                    ) : null}
                    {errores[i] ? (
                      <small className={s.faltaRevisar} role="alert">
                        No se pudo crear: {errores[i]}
                      </small>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          {pendientesAplicar.length ? (
            <div className={s.atajoAcciones}>
              <Button variant="primary" loading={aplicando} disabled={aplicando} onClick={() => void aplicar()}>
                {huboErrores
                  ? "Reintentar"
                  : pendientesAplicar.length === 1
                    ? "Aplicar"
                    : `Aplicar ${pendientesAplicar.length} actividades`}
              </Button>
              {faltantesDeRevisar ? (
                <span className={s.pista}>
                  {faltantesDeRevisar === 1 ? "Otra necesita revisión y no se crea aquí." : `${faltantesDeRevisar} necesitan revisión y no se crean aquí.`}
                </span>
              ) : null}
            </div>
          ) : null}

          {hechasLista.length && !pendientesAplicar.length && !huboErrores ? (
            <p className={s.listo} role="status">
              Listo: {hechasLista.length === 1 ? "1 actividad" : `${hechasLista.length} actividades`} para {persona?.nombre}.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
