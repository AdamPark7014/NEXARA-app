"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Switch, Textarea } from "@/components/base";
import Presencia from "@/components/asistente/Presencia";
import DictadoBoton from "@/components/DictadoBoton";
import { proponerPerfil, type ParteDelPerfil, type PerfilActual, type PerfilPropuesto } from "@/lib/delegated-users-api";
import { unirDictado } from "@/lib/use-dictado";
import s from "./PerfilConIA.module.css";

const MAX_TEXTO = 1500;
const EJEMPLOS = ["Necesito un arquitecto, pero que no vea el diseño de cámaras", "Un instalador que solo vea vehículos y viáticos"];

/**
 * «Necesito un arquitecto, pero sin diseño de cámaras»: se dice o se escribe y el formulario de abajo queda lleno.
 * Con el perfil ya puesto, otra frase lo corrige. No crea la cuenta: eso es «Crear usuario».
 */
export default function PerfilConIA({
  token,
  actual,
  onPerfil,
  onOcupado,
}: {
  token: string;
  /** El formulario como está, o `null` si todavía no hay tipo de usuario. */
  actual: PerfilActual | null;
  onPerfil: (perfil: PerfilPropuesto) => void;
  /** Mientras piensa, quien lo usa no deja crear la cuenta: el formulario está por cambiar. */
  onOcupado?: (ocupado: boolean) => void;
}) {
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<PerfilPropuesto | null>(null);
  // Si cierran la ventana antes de que conteste, la respuesta ya no llena el siguiente formulario.
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const listo = texto.trim().length >= 3;

  async function armar() {
    if (!listo || pensando) return;
    setPensando(true);
    onOcupado?.(true);
    setError(null);
    try {
      const perfil = await proponerPerfil(token, texto.trim(), actual ?? undefined);
      if (!vivo.current) return;
      setHecho(perfil);
      if (perfil.roleKey) {
        setTexto("");
        onPerfil(perfil);
      }
    } catch (e) {
      if (vivo.current) setError(e instanceof Error ? e.message : "No se pudo armar el perfil.");
    } finally {
      if (vivo.current) {
        setPensando(false);
        onOcupado?.(false);
      }
    }
  }

  const armado = Boolean(hecho?.roleKey);
  return (
    <section className={s.caja} aria-labelledby="perfil-ia-titulo">
      <div className={s.cabeza}>
        <Presencia talla={36} estado={pensando ? "pensando" : texto ? "atento" : "reposo"} />
        <div>
          <h3 id="perfil-ia-titulo" className={s.titulo}>
            {armado ? "¿Le cambiamos algo?" : "Dime qué perfil necesitas"}
          </h3>
          <p className={s.pista}>{armado ? "Dilo y lo corrijo en el formulario." : "Yo lleno el formulario; tú pones el nombre y el correo."}</p>
        </div>
      </div>
      <Textarea
        rows={2}
        value={texto}
        maxLength={MAX_TEXTO}
        aria-label="Qué perfil necesitas"
        placeholder={armado ? "Ej.: que tampoco vea costos" : `Ej.: ${EJEMPLOS[0]}`}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void armar();
          }
        }}
      />
      {!armado && !texto ? (
        <div className={s.ejemplos}>
          {EJEMPLOS.map((ejemplo) => (
            <button key={ejemplo} type="button" className={s.ejemplo} onClick={() => setTexto(ejemplo)}>
              {ejemplo}
            </button>
          ))}
        </div>
      ) : null}
      <div className={s.fila}>
        <DictadoBoton disabled={pensando} onTexto={(frase) => setTexto((antes) => unirDictado(antes, frase).slice(0, MAX_TEXTO))} />
        <Button type="button" variant="primary" className={s.empuja} disabled={!listo} loading={pensando} onClick={() => void armar()}>
          {pensando ? "Llenando…" : armado ? "Aplicar cambio" : "Llenar formulario"}
        </Button>
      </div>
      <div aria-live="polite" className={s.respuesta}>
        {hecho && !pensando ? (
          <Alert tone={armado ? "success" : "warning"}>
            {hecho.resumen}
            {hecho.origen === "regla" && armado ? " La IA no contestó: revisa que esté como lo pediste." : ""}
          </Alert>
        ) : null}
        {!pensando ? hecho?.avisos.map((aviso) => <Alert key={aviso} tone="warning">{aviso}</Alert>) : null}
      </div>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </section>
  );
}

/** Lo que trae el puesto, con un interruptor por parte. Lo apagado sale del menú de la web y de las apps. */
export function QueVe({
  partes,
  delRol,
  ocultas,
  onCambio,
}: {
  partes: ParteDelPerfil[];
  /** Ids de las partes de ese puesto. */
  delRol: string[];
  ocultas: string[];
  onCambio: (ocultas: string[]) => void;
}) {
  const suyas = partes.filter((p) => delRol.includes(p.id));
  const quitadas = suyas.filter((p) => ocultas.includes(p.id));
  if (!suyas.length) return null;
  const alternar = (id: string, ve: boolean) => onCambio(ve ? ocultas.filter((x) => x !== id) : [...ocultas, id]);
  return (
    <details className={s.queVe}>
      <summary>
        <span className={s.queVeTitulo}>Qué puede ver</span>
        <span className={s.pista}>
          {quitadas.length ? `${suyas.length - quitadas.length} de ${suyas.length}` : "Todo lo de su puesto"}
        </span>
        {quitadas.length ? (
          <span className={s.quitadas}>No verá: {quitadas.map((p) => p.etiqueta).join(", ")}</span>
        ) : null}
      </summary>
      <div className={s.partes}>
        {suyas.map((p) => (
          <Switch key={p.id} label={p.etiqueta} description={p.ayuda} checked={!ocultas.includes(p.id)} onChange={(e) => alternar(p.id, e.target.checked)} />
        ))}
      </div>
      <p className={s.pista}>Inicio, Actividades, Asistencias y Chat son de todo el personal y no se quitan.</p>
    </details>
  );
}
