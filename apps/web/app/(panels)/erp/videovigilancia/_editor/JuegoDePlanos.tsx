"use client";

/**
 * Juego de planos del diseño (14-12-2026). Reemplaza las vistas sueltas «Plano técnico» y «Diagrama»:
 * todas las láminas en orden (una planta por nivel, unifilar y cédula), con índice, el mismo marco y
 * cajetín, impresión del juego completo en doble carta y «Mandar al proyecto», que deja un PDF en los
 * planos del proyecto elegido. Sale solo de lo que está en el diseño.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import DriveFileMoveOutlinedIcon from "@mui/icons-material/DriveFileMoveOutlined";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import { enlaceSiPuede } from "@/lib/user-access";
import { Alert, Button, Field, Input, Select } from "@/components/base";
import {
  actividadesParaPlano,
  enviarPlanosAProyecto,
  proyectosParaPlanos,
  vinculoProyecto,
  type ActividadParaPlano,
  type ProyectoParaPlanos,
  type VinculoProyecto,
} from "@/lib/cctv/api";
import type { ResumenDiseno } from "@/lib/cctv/editor";
import type { Grabacion } from "@/lib/cctv/infraestructura";
import { laminasDelJuego } from "@/lib/cctv/juegoPlanos";
import type { Plano } from "@/lib/cctv/plano";
import { elementoAPng } from "@/lib/cctv/planoImagen";
import type { DatosCajetin } from "./Cajetin";
import { useCalculoDiseno } from "./calculo";
import LaminaCedula from "./LaminaCedula";
import LaminaUnifilar from "./LaminaUnifilar";
import PlanoTecnico, { HOJA_ALTO_PX, HOJA_ANCHO_PX, HojaAjustada } from "./PlanoTecnico";
import l from "./laminas.module.css";

/** Imprime todas las láminas, una por página, en doble carta horizontal y a su tamaño. */
const IMPRIMIR_JUEGO = `
@media print {
  @page { size: 17in 11in; margin: 0; }
  body * { visibility: hidden !important; }
  .cctv-juego, .cctv-juego * { visibility: visible !important; }
  .cctv-juego { position: absolute; left: 0; top: 0; width: 17in; overflow: visible !important; padding: 0 !important; }
  .cctv-juego > div { margin: 0 !important; }
  .cctv-plano-marco { width: 17in !important; height: 11in !important; overflow: hidden !important; break-after: page; page-break-after: always; }
  .cctv-plano-escala { transform: none !important; }
  .cctv-hoja-plano { box-shadow: none !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

const fechaHora = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function JuegoDePlanos({
  token,
  disenoId,
  raiz,
  grabacion,
  resumen,
  datos,
  estado,
  guardar,
}: {
  token: string;
  disenoId: number;
  raiz: Plano;
  grabacion: Grabacion;
  resumen: ResumenDiseno | null;
  datos: DatosCajetin;
  estado: string;
  /** Guarda lo pendiente antes de mandar, para que el PDF y el diseño digan lo mismo. */
  guardar: () => Promise<unknown>;
}) {
  const calculo = useCalculoDiseno(raiz, grabacion);
  const laminas = useMemo(() => laminasDelJuego(raiz), [raiz]);
  const lienzo = useRef<HTMLDivElement>(null);
  const { user } = useUser();
  const [actual, setActual] = useState(laminas[0]?.clave ?? "");
  const [vinculo, setVinculo] = useState<VinculoProyecto>(null);
  const [mandando, setMandando] = useState(false);

  useEffect(() => {
    let vigente = true;
    vinculoProyecto(token, disenoId)
      .then((v) => vigente && setVinculo(v))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [token, disenoId]);

  // La lámina que se ve en el lienzo se marca en el índice.
  useEffect(() => {
    const raizLienzo = lienzo.current;
    if (!raizLienzo || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entradas) => {
        const visible = entradas.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const clave = (visible?.target as HTMLElement | undefined)?.dataset.lamina;
        if (clave) setActual(clave);
      },
      { root: raizLienzo, threshold: [0.35, 0.6] },
    );
    raizLienzo.querySelectorAll<HTMLElement>("[data-lamina]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [laminas]);

  const ir = (clave: string) => {
    setActual(clave);
    lienzo.current?.querySelector<HTMLElement>(`[data-lamina="${clave}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const de = laminas.length;
  const niveles = new Map(calculo.niveles.map((n) => [n.nivel.id, n]));

  return (
    <div className={l.marco}>
      <div className={l.barra}>
        <p>
          <b>Juego de planos</b> · {de} {de === 1 ? "lámina" : "láminas"} · revisión R{datos.version} ·{" "}
          {vinculo ? (
            <>
              en{" "}
              {enlaceSiPuede(user, `/erp/proyectos/${vinculo.proyecto.id}`) ? (
                <Link href={`/erp/proyectos/${vinculo.proyecto.id}`}>
                  <b>{vinculo.proyecto.nombre}</b>
                </Link>
              ) : (
                <b>{vinculo.proyecto.nombre}</b>
              )}{" "}
              desde {fechaHora.format(new Date(vinculo.documento.enviadoAt))}
            </>
          ) : (
            "aún no está en ningún proyecto"
          )}
        </p>
        <Button iconStart={<PrintOutlinedIcon fontSize="small" />} onClick={() => window.print()} title="Todas las láminas, en doble carta y a escala">
          Imprimir
        </Button>
        <Button variant="primary" iconStart={<DriveFileMoveOutlinedIcon fontSize="small" />} onClick={() => setMandando(true)}>
          {vinculo ? "Actualizar en el proyecto" : "Mandar al proyecto"}
        </Button>
      </div>
      <style>{IMPRIMIR_JUEGO}</style>
      <div className={l.visor}>
        <nav className={l.indice} aria-label="Láminas del juego">
          <h2>Láminas</h2>
          {laminas.map((x) => (
            <button key={x.clave} type="button" className={l.ficha} aria-current={x.clave === actual} onClick={() => ir(x.clave)}>
              <b>{x.clave}</b>
              <span>{x.titulo}</span>
            </button>
          ))}
        </nav>
        <div ref={lienzo} className={`${l.lienzo} cctv-juego`}>
          {laminas.map((x, i) => {
            const hoja = i + 1;
            const n = x.nivelId ? niveles.get(x.nivelId) : null;
            return (
              <div key={x.clave} data-lamina={x.clave}>
                <HojaAjustada>
                  {x.tipo === "planta" && n ? (
                    <PlanoTecnico
                      raiz={raiz}
                      plano={n.plano}
                      nivel={n.nivel}
                      numeroHoja={hoja}
                      totalHojas={de}
                      clave={x.clave}
                      estado={estado}
                      coberturas={n.coberturas}
                      resumen={resumen ?? calculo.resumen}
                      grabacion={grabacion}
                      datos={datos}
                      sinRevision
                    />
                  ) : x.tipo === "unifilar" ? (
                    <LaminaUnifilar raiz={raiz} resumen={resumen ?? calculo.resumen} grabacion={grabacion} datos={datos} clave={x.clave} hoja={hoja} de={de} estado={estado} />
                  ) : x.tipo === "cedula" ? (
                    <LaminaCedula raiz={raiz} grabacion={grabacion} datos={datos} clave={x.clave} titulo={x.titulo} hoja={hoja} de={de} desde={x.desde} hasta={x.hasta} estado={estado} />
                  ) : null}
                </HojaAjustada>
              </div>
            );
          })}
        </div>
      </div>
      {mandando ? (
        <MandarAProyecto
          token={token}
          disenoId={disenoId}
          version={datos.version}
          laminas={de}
          actual={vinculo?.proyecto.id ?? null}
          hojas={() => [...(lienzo.current?.querySelectorAll<HTMLElement>("article.cctv-hoja-plano") ?? [])]}
          guardar={guardar}
          onCerrar={() => setMandando(false)}
          onHecho={(v) => {
            setVinculo(v);
            setMandando(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function MandarAProyecto({
  token,
  disenoId,
  version,
  laminas,
  actual,
  hojas,
  guardar,
  onCerrar,
  onHecho,
}: {
  token: string;
  disenoId: number;
  version: number;
  laminas: number;
  actual: number | null;
  hojas: () => HTMLElement[];
  guardar: () => Promise<unknown>;
  onCerrar: () => void;
  onHecho: (v: VinculoProyecto) => void;
}) {
  const [proyectos, setProyectos] = useState<ProyectoParaPlanos[] | null>(null);
  const [buscar, setBuscar] = useState("");
  const [elegido, setElegido] = useState<number | null>(actual);
  // Armar el plano cuenta como actividad (3.16, 8.6): quien lo manda dice de cuál de las suyas sale. Es opcional.
  const [actividades, setActividades] = useState<ActividadParaPlano[] | null>(null);
  const [actividadId, setActividadId] = useState<number | null>(null);
  const [paso, setPaso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    proyectosParaPlanos(token)
      .then((p) => vigente && setProyectos(p))
      .catch((e) => vigente && setError(e instanceof Error ? e.message : "No se pudieron cargar los proyectos."));
    return () => {
      vigente = false;
    };
  }, [token]);

  useEffect(() => {
    setActividades(null);
    setActividadId(null);
    if (!elegido) return;
    let vigente = true;
    actividadesParaPlano(token, elegido)
      .then((a) => vigente && setActividades(a))
      // Sin la lista no se liga actividad, pero los planos se mandan igual.
      .catch(() => vigente && setActividades(null));
    return () => {
      vigente = false;
    };
  }, [token, elegido]);

  const q = buscar.trim().toLowerCase();
  const visibles = (proyectos ?? []).filter((p) => !q || `${p.nombre} ${p.cliente ?? ""}`.toLowerCase().includes(q));

  const mandar = async () => {
    if (!elegido) return;
    setError(null);
    try {
      setPaso("Guardando el diseño…");
      await guardar();
      const lista = hojas();
      const pngs: Blob[] = [];
      for (let i = 0; i < lista.length; i++) {
        setPaso(`Preparando la lámina ${i + 1} de ${lista.length}…`);
        pngs.push(await elementoAPng(lista[i], HOJA_ANCHO_PX, HOJA_ALTO_PX, 1.5));
      }
      setPaso("Mandando al proyecto…");
      onHecho(await enviarPlanosAProyecto(token, disenoId, elegido, version, pngs, actividadId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron mandar los planos.");
      setPaso(null);
    }
  };

  return (
    <Modal
      open
      onClose={paso ? () => {} : onCerrar}
      title="Mandar al proyecto"
      description={`Las ${laminas} láminas quedan como un PDF en los planos del proyecto. Si ya estaban, se reemplazan por esta revisión (R${version}).`}
      size="lg"
      footer={
        <>
          <Button onClick={onCerrar} disabled={Boolean(paso)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void mandar()} disabled={!elegido} loading={Boolean(paso)}>
            {paso ?? "Mandar planos"}
          </Button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Input placeholder="Buscar proyecto o cliente" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar proyecto o cliente" />
      <div role="radiogroup" aria-label="Proyecto" className={l.proyectos}>
        {proyectos === null && !error ? <p className={l.tenue}>Cargando proyectos…</p> : null}
        {proyectos && !visibles.length ? <p className={l.tenue}>{proyectos.length ? "Ningún proyecto coincide." : "Aún no hay proyectos. Créalo en Proyectos y vuelve."}</p> : null}
        {visibles.map((p) => (
          <label key={p.id} className={l.proyecto} data-elegido={p.id === elegido}>
            <input type="radio" name="proyecto" checked={p.id === elegido} onChange={() => setElegido(p.id)} />
            <span>
              <b>{p.nombre}</b>
              <small>{p.cliente ?? "Sin cliente"}</small>
            </span>
            {p.id === actual ? <em>Aquí están ahora</em> : null}
          </label>
        ))}
      </div>
      {elegido && actividades?.length ? (
        <Field label="Actividad de la que sale este plano" hint="Opcional. La actividad queda ligada a este plano y al proyecto, con su tiempo.">
          <Select
            aria-label="Actividad de la que sale este plano"
            value={actividadId ?? ""}
            disabled={Boolean(paso)}
            onChange={(e) => setActividadId(Number(e.target.value) || null)}
          >
            <option value="">Ninguna: solo mandar los planos</option>
            {actividades.map((a) => (
              <option key={a.id} value={a.id}>
                {[a.folio, a.titulo].filter(Boolean).join(" · ")}
                {a.delProyecto ? "" : " (aún sin proyecto)"}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {elegido && actividades && !actividades.length ? (
        <p className={l.tenue}>No tienes actividades abiertas de este proyecto. Los planos se mandan igual; si armarlos fue una actividad, ábrela y vuelve a mandarlos para ligarla.</p>
      ) : null}
    </Modal>
  );
}
