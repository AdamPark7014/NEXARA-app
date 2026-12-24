"use client";

/**
 * «Corregir»: el mismo botón y la misma hoja en cada módulo. Enseña lo que esta persona puede deshacer
 * de este registro, o pedir que le deshagan, y en qué van sus peticiones.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import UndoIcon from "@mui/icons-material/Undo";
import { Alert, Badge, Button, DateInput, Field, Select, SkeletonRows, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import {
  borradorDe,
  cancelarSolicitud,
  corregir,
  cuerpoDeCorreccion,
  faltaEnCorreccion,
  hayAlgoQueCorregir,
  opcionDirecta,
  porQueNoSeCorrigio,
  verCorrecciones,
  type BorradorCorreccion,
  type Correcciones,
  type ModuloCorreccion,
  type OpcionCorreccion,
} from "@/lib/correcciones-api";
import s from "./Corregir.module.css";

type Props = {
  modulo: ModuloCorreccion;
  registro: string | number;
  /** Para elegir de qué día es (jornada y comida); `registro` es el que sale primero. */
  dias?: ReadonlyArray<{ valor: string; etiqueta: string }>;
  /** Cambia cuando cambia el registro (su estado, por ejemplo) y vuelve a preguntar qué se puede. */
  version?: string | number | null;
  /** En listas: el botón sale siempre y solo pregunta al abrirse, para no pedir una vez por renglón. */
  alAbrir?: boolean;
  etiqueta?: string;
  /** Con varios botones iguales en pantalla, dice de cuál es. */
  ariaLabel?: string;
  tamano?: "sm" | "md" | "lg";
  onHecho?: () => void | Promise<void>;
};

export default function Corregir({
  modulo,
  registro: inicial,
  dias,
  version,
  alAbrir: soloAlAbrir = false,
  etiqueta = "Corregir",
  ariaLabel,
  tamano = "sm",
  onHecho,
}: Props) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [dia, setDia] = useState<string | null>(null);
  const registro = dia ?? inicial;
  const alAbrir = soloAlAbrir || Boolean(dias);
  const [datos, setDatos] = useState<Correcciones | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elegida, setElegida] = useState<OpcionCorreccion | null>(null);
  const [borrador, setBorrador] = useState<BorradorCorreccion>({ motivo: "", campos: {} });
  const [falta, setFalta] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const cerrojo = useRef(false);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const turno = ++pedido.current;
    setError(null);
    try {
      const r = await verCorrecciones(token, modulo, registro);
      if (turno === pedido.current) setDatos(r);
    } catch (e) {
      if (turno !== pedido.current) return;
      setDatos(null);
      setError(porQueNoSeCorrigio(e));
    }
  }, [token, modulo, registro]);

  useEffect(() => {
    if (!alAbrir) void cargar();
    return () => {
      pedido.current += 1;
    };
  }, [cargar, alAbrir, version]);

  // Con la hoja abierta, cambiar de día vuelve a preguntar.
  useEffect(() => {
    if (!dia) return;
    setDatos(null);
    void cargar();
  }, [dia, cargar]);

  // Sin nada que corregir (o si no es suyo) no se ocupa lugar en la pantalla.
  if (!alAbrir && !abierto && !hayAlgoQueCorregir(datos)) return null;

  const elegir = (o: OpcionCorreccion) => {
    setElegida(o);
    setBorrador(borradorDe(o));
    setFalta({});
    setError(null);
  };
  const abrir = () => {
    setAbierto(true);
    const directa = alAbrir ? null : opcionDirecta(datos);
    if (directa) {
      elegir(directa);
      return;
    }
    setElegida(null);
    // Con otro día puesto, volver al primero ya pregunta por sí solo.
    if (dia) setDia(null);
    else void cargar();
  };
  const cerrar = () => {
    if (ocupado) return;
    setAbierto(false);
    setElegida(null);
  };

  const enUnaSolaVez = async (accion: () => Promise<void>) => {
    if (cerrojo.current) return;
    cerrojo.current = true;
    setOcupado(true);
    setError(null);
    try {
      await accion();
    } catch (e) {
      setError(porQueNoSeCorrigio(e));
    } finally {
      cerrojo.current = false;
      setOcupado(false);
    }
  };

  const enviar = () => {
    if (!elegida || !datos) return;
    const pendiente = faltaEnCorreccion(elegida, borrador, datos.motivoMinimo);
    setFalta(pendiente);
    if (Object.keys(pendiente).length > 0) return;
    void enUnaSolaVez(async () => {
      const r = await corregir(token, modulo, registro, cuerpoDeCorreccion(elegida, borrador));
      toast.success(r.mensaje);
      setAbierto(false);
      setElegida(null);
      void cargar();
      await onHecho?.();
    });
  };

  const retirar = (id: number) =>
    void enUnaSolaVez(async () => {
      await cancelarSolicitud(token, id);
      toast.success("Retiraste tu petición.");
      await cargar();
    });

  const solicitudes = (datos?.solicitudes ?? []).filter((x) => x.estado === "pendiente" || x.estado === "rechazada");
  const escrito = Boolean(elegida && borrador.motivo.trim());

  return (
    <>
      <Button size={tamano} variant="secondary" onClick={abrir} aria-label={ariaLabel} iconStart={<UndoIcon fontSize="inherit" />}>
        {etiqueta}
      </Button>
      {abierto ? (
        <Modal
          open
          size="sm"
          title={elegida ? elegida.titulo : (datos?.titulo ?? "Corregir")}
          description={elegida ? elegida.detalle : undefined}
          dirty={escrito && !ocupado}
          onClose={cerrar}
          footer={
            elegida ? (
              <>
                <Button variant="ghost" disabled={ocupado} onClick={() => setElegida(null)}>
                  Atrás
                </Button>
                <Button variant={elegida.destructiva ? "danger" : "primary"} loading={ocupado} onClick={enviar}>
                  {elegida.boton}
                </Button>
              </>
            ) : (
              <Button variant="ghost" onClick={cerrar}>
                Cerrar
              </Button>
            )
          }
        >
          <div className={s.pila}>
            {error ? (
              <Alert
                tone="danger"
                role="alert"
                action={
                  elegida ? undefined : (
                    <Button size="sm" variant="tertiary" onClick={() => void cargar()}>
                      Reintentar
                    </Button>
                  )
                }
              >
                {error}
              </Alert>
            ) : null}

            {elegida ? (
              <>
                {elegida.modo === "pedir" ? (
                  <Alert tone="info">Se lo pedimos a {elegida.aQuien ?? "tu jefe"}. Te avisamos en cuanto responda.</Alert>
                ) : null}
                {elegida.campos.map((c) => (
                  <Field key={c.clave} label={c.etiqueta} required={c.obligatorio} error={falta[c.clave]}>
                    <DateInput
                      type={c.tipo === "hora" ? "time" : "date"}
                      controlSize="lg"
                      value={borrador.campos[c.clave] ?? ""}
                      onChange={(e) => {
                        const valor = e.target.value;
                        setBorrador((b) => ({ ...b, campos: { ...b.campos, [c.clave]: valor } }));
                      }}
                    />
                  </Field>
                ))}
                {elegida.pideMotivo ? (
                  <Field label="Qué pasó" required error={falta.motivo}>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      value={borrador.motivo}
                      invalid={Boolean(falta.motivo)}
                      placeholder="Por ejemplo: la cerré sin querer."
                      onChange={(e) => {
                        const motivo = e.target.value;
                        setBorrador((b) => ({ ...b, motivo }));
                      }}
                    />
                  </Field>
                ) : null}
              </>
            ) : (
              <>
                {dias ? (
                  <Field label="Día">
                    <Select
                      value={String(registro)}
                      disabled={ocupado}
                      onChange={(e) => setDia(e.target.value)}
                    >
                      {dias.map((d) => (
                        <option key={d.valor} value={d.valor}>
                          {d.etiqueta}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                {!datos ? (
              error ? null : <SkeletonRows rows={2} label="Buscando qué se puede corregir" />
            ) : (
              <>
                {solicitudes.map((x) => (
                  <div key={x.id} className={s.solicitud}>
                    <span className={s.textos}>
                      <span className={s.titulo}>{x.titulo}</span>
                      <span className={s.detalle}>{x.respuesta ?? x.motivo}</span>
                    </span>
                    <Badge tone={x.estado === "pendiente" ? "warning" : "danger"}>
                      {x.estado === "pendiente" ? "Esperando respuesta" : "No se aprobó"}
                    </Badge>
                    {x.estado === "pendiente" ? (
                      <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => retirar(x.id)}>
                        Retirar
                      </Button>
                    ) : null}
                  </div>
                ))}
                {datos.opciones.length > 0 ? (
                  <ul className={s.lista}>
                    {datos.opciones.map((o) => (
                      <li key={o.clave}>
                        <button type="button" className={s.opcion} onClick={() => elegir(o)}>
                          <span className={s.textos}>
                            <span className={s.titulo}>{o.titulo}</span>
                            <span className={s.detalle}>{o.modo === "pedir" ? `Se lo pides a ${o.aQuien ?? "tu jefe"}` : o.detalle}</span>
                          </span>
                          <ChevronRightIcon className={s.flecha} fontSize="small" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : solicitudes.length === 0 ? (
                  <p className={s.vacio}>Aquí no hay nada que corregir por ahora.</p>
                ) : null}
              </>
                )}
              </>
            )}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
