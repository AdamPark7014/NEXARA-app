"use client";

/**
 * Panel derecho del editor: lo seleccionado (cámara, muro, hueco, obstáculo, etiqueta, cota o
 * persona), la lista de cámaras y los datos del plano (escala, croquis, alturas en lote y
 * grabación).
 */
import { useMemo, useState, type ReactNode } from "react";
import { Button, ButtonLink, Field, Input, Segmented, Select, Switch } from "@/components/base";
import { ETIQUETA_TIPO_CAMARA, ETIQUETA_TIPO_EQUIPO, MODELO_GENERICO, TIPOS_DE_RACK, equipoPorId, etiquetaModelo, modeloPorId, todasLasCamarasDelCatalogo } from "@/lib/cctv/catalogo";
import {
  actualizarEquipo,
  borrar,
  cambiarAlturaEnLote,
  cambiarModelo,
  duplicarCamara,
  equiposDelGabinete,
  gruposDeAltura,
  actualizarCamara,
  montarEnGabinete,
  moverEnGabinete,
  sacarDelGabinete,
  type ResumenDiseno,
  type Seleccion,
} from "@/lib/cctv/editor";
import { ETIQUETA_CODEC, type Codec, type Grabacion } from "@/lib/cctv/infraestructura";
import {
  ANCHO_SENSOR_MM,
  ETIQUETA_NIVEL,
  NIVELES_DORI,
  RESOLUCIONES,
  inclinacionHacia,
  metros,
  resumenOptico,
  type Optica,
} from "@/lib/cctv/optica";
import {
  actualizarMarca,
  cambiarAltoHueco,
  cambiarDiametro,
  cambiarHueco,
  cambiarLargoMuro,
  cambiarMedidas,
  cambiarMuro,
  centroDe,
  diametroDelCirculo,
  escalonesDe,
  ladoEnPalabras,
  medidasDeFigura,
  medidasDeHueco,
  rumboEnPalabras,
} from "@/lib/cctv/figuras";
import { claveEquipo } from "@/lib/cctv/medidas";
import { aMetros, distancia, type Abertura, type AperturaPuerta, type CamaraPlano, type EquipoPlano, type Marca, type MaterialPiso, type MaterialPuerta, type Muro, type Nivel, type Plano, type Punto, type Tapa, type TipoMueble } from "@/lib/cctv/plano";
import { fotoDeTipo, type Conexion } from "@/lib/cctv/sistema";
import { ETIQUETA_ESTADO_PERSONA, areaPoligono, camaraEnMetros, leerPersona } from "@/lib/cctv/visibilidad";
import { ETIQUETA_ESTADO_DISENO, type EstadoDiseno } from "@/lib/cctv/api";
import { CampoMedida } from "./CampoMedida";
import { COLOR_NIVEL } from "./colores";
import { PuertaSvg } from "./DibujosPlano";
import type { Herramienta } from "./Lienzo";
import { NOMBRE_APERTURA } from "./OpcionesTrazo";
import { NOMBRE_MUEBLE, NOMBRE_PISO, fotoCamara } from "./PanelEquipos";
import styles from "./editor.module.css";

export type Pestana = "seleccion" | "camaras" | "equipos" | "plano";

/** El nivel que se está editando y lo que se puede hacer con él (artboard 5). */
export type DatosNivel = {
  nivel: Nivel;
  esPlantaBaja: boolean;
  nombreDeAbajo: string | null;
  onCambiar: (cambios: Partial<Omit<Nivel, "id">>) => void;
  onCopiarMuros: () => void;
  onQuitar: () => void;
};

type Aplicar = (plano: Plano, opciones?: { seleccion?: Seleccion | null; fusion?: string }) => void;

const num = (v: string): number | null => {
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Campo numérico con unidad que aplica al cambiar (los pasos de una misma tecleada se agrupan). */
function Numero({
  etiqueta,
  valor,
  unidad,
  paso = 0.1,
  min,
  max,
  onCambio,
  pista,
}: {
  etiqueta: string;
  valor: number;
  unidad: string;
  paso?: number;
  min?: number;
  max?: number;
  onCambio: (n: number) => void;
  pista?: ReactNode;
}) {
  return (
    <Field label={etiqueta} hint={pista}>
      <Input
        type="number"
        inputMode="decimal"
        step={paso}
        min={min}
        max={max}
        value={Number.isFinite(valor) ? valor : ""}
        onChange={(e) => {
          const n = num(e.target.value);
          if (n == null) return;
          onCambio(min != null || max != null ? Math.min(Math.max(n, min ?? -Infinity), max ?? Infinity) : n);
        }}
        end={<span className={styles.unidad}>{unidad}</span>}
        controlSize="sm"
      />
    </Field>
  );
}

export default function Inspector({
  plano,
  seleccion,
  pestana,
  onPestana,
  tapas,
  onAplicar,
  onSeleccionar,
  conexiones,
  meta,
  onMeta,
  resumen,
  creadoPor,
  onRecalibrar,
  onCambiarCroquis,
  onDigitalizar,
  onHerramienta,
  onVerLoQueVe,
  fichaDe,
  numeroNuevo,
  nivel,
}: {
  plano: Plano;
  seleccion: Seleccion | null;
  pestana: Pestana;
  onPestana: (p: Pestana) => void;
  tapas: readonly Tapa[];
  onAplicar: Aplicar;
  onSeleccionar: (s: Seleccion | null) => void;
  conexiones?: readonly Conexion[];
  meta: { nombre: string; estado: EstadoDiseno; grabacion: Grabacion };
  onMeta: (m: Partial<{ nombre: string; estado: EstadoDiseno; grabacion: Grabacion }>) => void;
  resumen: ResumenDiseno | null;
  creadoPor?: string | null;
  onRecalibrar: () => void;
  onCambiarCroquis: () => void;
  /** «Digitalizar con IA» sobre el croquis actual (solo si hay croquis). */
  onDigitalizar?: () => void;
  /** Activa una herramienta del lienzo (la guía de pasos la usa). */
  onHerramienta?: (h: Herramienta) => void;
  /** Lleva la maqueta al punto de vista de la cámara. Sin WebGL no viene. */
  onVerLoQueVe?: (camaraId: string) => void;
  /** Ruta de la ficha de una cámara. */
  fichaDe: (camaraId: string) => string;
  /** Número de la siguiente cámara (sigue entre niveles). */
  numeroNuevo: number;
  nivel: DatosNivel;
}) {
  return (
    <aside className={styles.inspector} aria-label="Panel del plano">
      <div className={styles.pestanas} role="tablist" aria-label="Panel">
        {(
          [
            ["seleccion", seleccion ? etiquetaSeleccion(plano, seleccion) : "Selección"],
            ["camaras", `Cámaras · ${plano.camaras.length}`],
            ...(plano.equipos?.length ? ([["equipos", `Equipos · ${plano.equipos.length}`]] as const) : []),
            ["plano", "Plano"],
          ] as const
        ).map(([id, texto]) => (
          <button key={id} type="button" role="tab" aria-selected={pestana === id} className={styles.pestana} onClick={() => onPestana(id)}>
            {texto}
          </button>
        ))}
      </div>
      <div className={styles.inspectorCuerpo}>
        {pestana === "seleccion" ? (
          seleccion ? (
            <PanelSeleccion plano={plano} seleccion={seleccion} tapas={tapas} conexiones={conexiones} onAplicar={onAplicar} onSeleccionar={onSeleccionar} onVerLoQueVe={onVerLoQueVe} fichaDe={fichaDe} numeroNuevo={numeroNuevo} />
          ) : (
            <Guia plano={plano} resumen={resumen} onHerramienta={onHerramienta} onCambiarCroquis={onCambiarCroquis} onRecalibrar={onRecalibrar} />
          )
        ) : pestana === "camaras" ? (
          <ListaCamaras plano={plano} onSeleccionar={(s) => (onSeleccionar(s), onPestana("seleccion"))} />
        ) : pestana === "equipos" ? (
          <ListaEquipos plano={plano} onSeleccionar={(s) => (onSeleccionar(s), onPestana("seleccion"))} />
        ) : (
          <PanelPlano plano={plano} onAplicar={onAplicar} meta={meta} onMeta={onMeta} resumen={resumen} onRecalibrar={onRecalibrar} onCambiarCroquis={onCambiarCroquis} onDigitalizar={onDigitalizar} nivel={nivel} creadoPor={creadoPor} />
        )}
      </div>
    </aside>
  );
}

const NOMBRE_HUECO: Readonly<Record<Abertura["tipo"], string>> = { puerta: "Puerta", ventana: "Ventana", acceso: "Acceso" };

function etiquetaSeleccion(plano: Plano, s: Seleccion): string {
  if (s.tipo === "camara") {
    const c = plano.camaras.find((x) => x.id === s.id);
    return c ? `Cámara ${c.numero}` : "Cámara";
  }
  if (s.tipo === "equipo") {
    const e = plano.equipos?.find((x) => x.id === s.id);
    return e ? claveEquipo(e) : "Equipo";
  }
  if (s.tipo === "abertura") {
    const h = plano.aberturas.find((x) => x.id === s.id);
    return h ? NOMBRE_HUECO[h.tipo] : "Hueco";
  }
  if (s.tipo === "marca") return plano.marcas?.find((x) => x.id === s.id)?.tipo === "vacio" ? "Vacío" : "Escalera";
  const nombres: Record<Seleccion["tipo"], string> = {
    muro: "Muro",
    abertura: "Hueco",
    obstaculo: "Obstáculo",
    etiqueta: "Etiqueta",
    cota: "Cota",
    camara: "Cámara",
    persona: "Persona",
    area: "Área",
    marca: "Escalera",
    mueble: "Ambientación",
    equipo: "Equipo",
  };
  return nombres[s.tipo];
}

function PanelSeleccion({
  plano,
  seleccion,
  tapas,
  conexiones,
  onAplicar,
  onSeleccionar,
  onVerLoQueVe,
  fichaDe,
  numeroNuevo,
}: {
  plano: Plano;
  seleccion: Seleccion;
  tapas: readonly Tapa[];
  conexiones?: readonly Conexion[];
  onAplicar: Aplicar;
  onSeleccionar: (s: Seleccion | null) => void;
  onVerLoQueVe?: (camaraId: string) => void;
  fichaDe: (camaraId: string) => string;
  numeroNuevo: number;
}) {
  const quitar = (texto: string) => (
    <Button variant="danger-ghost" size="sm" onClick={() => onAplicar(borrar(plano, seleccion), { seleccion: null })}>
      {texto}
    </Button>
  );
  switch (seleccion.tipo) {
    case "camara": {
      const c = plano.camaras.find((x) => x.id === seleccion.id);
      return c ? <PanelCamara plano={plano} camara={c} tapas={tapas} onAplicar={onAplicar} quitar={quitar("Quitar cámara")} fichaHref={fichaDe(c.id)} numeroNuevo={numeroNuevo} onVerLoQueVe={onVerLoQueVe} /> : null;
    }
    case "muro": {
      const m = plano.muros.find((x) => x.id === seleccion.id);
      if (!m) return null;
      const huecos = plano.aberturas.filter((a) => a.muroId === m.id);
      const fusion = `muro-${m.id}`;
      const cambiar = (cambios: Partial<Pick<Muro, "alturaM" | "grosorM" | "tipo">>) => onAplicar(cambiarMuro(plano, m.id, cambios), { fusion });
      return (
        <div className={styles.panel}>
          {m.circuloId ? (
            <>
              <div className={styles.panelTitulo}>
                <b>Muro circular</b>
              </div>
              <CampoMedida
                key={m.circuloId}
                etiqueta="Diámetro"
                valor={diametroDelCirculo(plano, m.circuloId)}
                plano={plano}
                calcular={(base, n) => cambiarDiametro(base, m.circuloId!, n)}
                onAplicar={onAplicar}
                fusion={`diametro-${m.circuloId}`}
                pista="Se mide al centro del muro."
              />
            </>
          ) : (
            <LargoDeMuro key={m.id} plano={plano} muro={m} onAplicar={onAplicar} />
          )}
          <div className={styles.dosColumnas}>
            <Numero etiqueta="Altura" valor={m.alturaM} unidad="m" min={0.2} max={30} onCambio={(alturaM) => cambiar({ alturaM })} />
            <Numero etiqueta="Grosor" valor={Math.round(m.grosorM * 100)} unidad="cm" paso={1} min={5} max={100} onCambio={(cm) => cambiar({ grosorM: cm / 100 })} />
          </div>
          <Segmented
            ariaLabel="Tipo de muro"
            value={m.tipo}
            onChange={(tipo) => cambiar({ tipo })}
            items={[
              { id: "muro", label: "Muro" },
              { id: "vidrio", label: "Vidrio", title: "No tapa la vista" },
              { id: "reja", label: "Reja", title: "No tapa la vista" },
            ]}
          />
          <div>
            <p className={styles.seccion}>Huecos en este muro</p>
            {huecos.length ? (
              huecos.map((h) => (
                <button key={h.id} type="button" className={styles.fila} onClick={() => onSeleccionar({ tipo: "abertura", id: h.id })}>
                  <span>{NOMBRE_HUECO[h.tipo]}</span>
                  <span className={styles.tenue}>
                    {metros((h.hasta - h.desde) * distancia(m.a, m.b) * plano.escala.metrosPorPx)} × {metros(h.alturaM)}
                  </span>
                </button>
              ))
            ) : (
              <p className={styles.ayuda}>Con Puerta, Ventana o Acceso de la barra, haz clic sobre el muro.</p>
            )}
          </div>
          <div className={styles.acciones}>{quitar(m.circuloId ? "Borrar círculo" : "Borrar muro")}</div>
        </div>
      );
    }
    case "abertura": {
      const a = plano.aberturas.find((x) => x.id === seleccion.id);
      const m = a ? plano.muros.find((x) => x.id === a.muroId) : undefined;
      return a && m ? <PanelAbertura key={a.id} plano={plano} abertura={a} muro={m} onAplicar={onAplicar} quitar={quitar(`Quitar ${NOMBRE_HUECO[a.tipo].toLowerCase()}`)} /> : null;
    }
    case "obstaculo": {
      const o = plano.obstaculos.find((x) => x.id === seleccion.id);
      if (!o) return null;
      const cambiar = (cambios: Partial<typeof o>) =>
        onAplicar({ ...plano, obstaculos: plano.obstaculos.map((x) => (x.id === o.id ? { ...x, ...cambios } : x)) }, { fusion: `ob-${o.id}` });
      return (
        <div className={styles.panel}>
          <Field label="Qué es" hint="En la maqueta, «Anaquel» se ve con su estructura y cajas.">
            <Input value={o.nombre ?? ""} onChange={(e) => cambiar({ nombre: e.target.value })} placeholder="Anaquel, columna, rack…" controlSize="sm" />
          </Field>
          <MedidasFigura key={o.id} plano={plano} puntos={o.puntos} forma={o.forma} id={o.id} poner={(base, puntos) => ({ ...base, obstaculos: base.obstaculos.map((x) => (x.id === o.id ? { ...x, puntos } : x)) })} onAplicar={onAplicar} />
          <Numero etiqueta="Altura" valor={o.alturaM} unidad="m" min={0.2} max={30} onCambio={(alturaM) => cambiar({ alturaM })} pista="Tapa la vista hasta esa altura." />
          <div className={styles.acciones}>{quitar("Quitar obstáculo")}</div>
        </div>
      );
    }
    case "etiqueta": {
      const e = plano.etiquetas.find((x) => x.id === seleccion.id);
      if (!e) return null;
      return (
        <div className={styles.panel}>
          <Field label="Texto">
            <Input
              value={e.texto}
              onChange={(ev) => onAplicar({ ...plano, etiquetas: plano.etiquetas.map((x) => (x.id === e.id ? { ...x, texto: ev.target.value } : x)) }, { fusion: `et-${e.id}` })}
              controlSize="sm"
            />
          </Field>
          <div className={styles.acciones}>{quitar("Quitar etiqueta")}</div>
        </div>
      );
    }
    case "cota": {
      const c = plano.cotas.find((x) => x.id === seleccion.id);
      if (!c) return null;
      return (
        <div className={styles.panel}>
          <div className={styles.panelTitulo}>
            <b>Cota</b>
            <span className={styles.tenue}>{metros(distancia(c.a, c.b) * plano.escala.metrosPorPx)} con la escala actual</span>
          </div>
          <Field label="Texto">
            <Input value={c.texto ?? ""} onChange={(ev) => onAplicar({ ...plano, cotas: plano.cotas.map((x) => (x.id === c.id ? { ...x, texto: ev.target.value } : x)) }, { fusion: `co-${c.id}` })} controlSize="sm" />
          </Field>
          <div className={styles.acciones}>{quitar("Quitar cota")}</div>
        </div>
      );
    }
    case "persona": {
      const h = plano.personas.find((x) => x.id === seleccion.id);
      if (!h) return null;
      return <PanelPersona plano={plano} pos={h.pos} tapas={tapas} quitar={quitar("Quitar persona")} onSeleccionar={onSeleccionar} />;
    }
    case "area": {
      const a = (plano.areas ?? []).find((x) => x.id === seleccion.id);
      if (!a) return null;
      const cambiar = (cambios: Partial<typeof a>) => onAplicar({ ...plano, areas: (plano.areas ?? []).map((x) => (x.id === a.id ? { ...x, ...cambios } : x)) }, { fusion: `ar-${a.id}` });
      return (
        <div className={styles.panel}>
          <div className={styles.panelTitulo}>
            <b>Área</b>
            <span className={styles.tenue}>{areaPoligono(a.puntos.map((p) => aMetros(p, plano.escala))).toFixed(0)} m²</span>
          </div>
          <Field label="Nombre" hint="Sale en la maqueta y, con sus m², en el plano técnico.">
            <Input value={a.nombre ?? ""} onChange={(e) => cambiar({ nombre: e.target.value })} placeholder="Bodega, oficinas, recepción…" controlSize="sm" />
          </Field>
          <MedidasFigura key={a.id} plano={plano} puntos={a.puntos} forma={a.forma} id={a.id} poner={(base, puntos) => ({ ...base, areas: (base.areas ?? []).map((x) => (x.id === a.id ? { ...x, puntos } : x)) })} onAplicar={onAplicar} />
          <Field label="Piso">
            <Select value={a.piso} onChange={(e) => cambiar({ piso: e.target.value as MaterialPiso })} controlSize="sm">
              {(Object.keys(NOMBRE_PISO) as MaterialPiso[]).map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_PISO[t]}
                </option>
              ))}
            </Select>
          </Field>
          <div className={styles.acciones}>{quitar("Quitar área")}</div>
        </div>
      );
    }
    case "marca": {
      const m = (plano.marcas ?? []).find((x) => x.id === seleccion.id);
      return m ? <PanelMarca key={m.id} plano={plano} marca={m} onAplicar={onAplicar} quitar={quitar(m.tipo === "escalera" ? "Quitar escalera" : "Quitar vacío")} /> : null;
    }
    case "mueble": {
      const m = (plano.muebles ?? []).find((x) => x.id === seleccion.id);
      if (!m) return null;
      const cambiar = (cambios: Partial<typeof m>) => onAplicar({ ...plano, muebles: (plano.muebles ?? []).map((x) => (x.id === m.id ? { ...x, ...cambios } : x)) }, { fusion: `mu-${m.id}` });
      return (
        <div className={styles.panel}>
          <Field label="Pieza" hint="Es ambientación: no tapa la vista en el cálculo. Si debe tapar, dibuja un obstáculo.">
            <Select value={m.tipo} onChange={(e) => cambiar({ tipo: e.target.value as TipoMueble })} controlSize="sm">
              {(Object.keys(NOMBRE_MUEBLE) as TipoMueble[]).map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_MUEBLE[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Numero etiqueta="Rumbo" valor={m.rumboDeg} unidad="°" paso={15} min={0} max={360} onCambio={(rumboDeg) => cambiar({ rumboDeg: rumboDeg % 360 })} />
          <div className={styles.acciones}>{quitar("Quitar pieza")}</div>
        </div>
      );
    }
    case "equipo": {
      const e = (plano.equipos ?? []).find((x) => x.id === seleccion.id);
      return e ? <PanelEquipo plano={plano} equipo={e} conexion={conexiones?.find((c) => c.id === e.id) ?? null} onAplicar={onAplicar} onSeleccionar={onSeleccionar} quitar={quitar("Quitar equipo")} /> : null;
    }
  }
}

/** Lo que aplica a cada tipo: lo demás no se pregunta. */
function PanelEquipo({
  plano,
  equipo: e,
  conexion,
  onAplicar,
  onSeleccionar,
  quitar,
}: {
  plano: Plano;
  equipo: EquipoPlano;
  conexion: Conexion | null;
  onAplicar: Aplicar;
  onSeleccionar: (s: Seleccion | null) => void;
  quitar: ReactNode;
}) {
  const fusion = `eq-${e.id}`;
  const cambiar = (cambios: Partial<EquipoPlano>) => onAplicar(actualizarEquipo(plano, e.id, cambios), { fusion });
  const dato = (k: keyof EquipoPlano["datos"], valor: number) => cambiar({ datos: { ...e.datos, [k]: valor } });
  const gabinetes = (plano.equipos ?? []).filter((g) => g.tipo === "gabinete");
  const gabinete = gabinetes.find((g) => g.id === e.gabineteId) ?? null;
  const dentro = e.tipo === "gabinete" ? equiposDelGabinete(plano, e.id) : [];
  const puertas = plano.aberturas.filter((a) => a.tipo === "puerta" || a.tipo === "acceso");
  const [aviso, setAviso] = useState<string | null>(null);
  const deRack = TIPOS_DE_RACK.has(e.tipo);
  const deMuro = e.tipo === "terminal" || e.tipo === "sirena" || e.tipo === "sismica" || e.tipo === "panel" || e.tipo === "generico";
  return (
    <div className={styles.panel}>
      <div className={styles.fotoEquipo}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={equipoPorId(e.productoId)?.foto ?? fotoDeTipo(e.tipo)} alt="" />
      </div>
      <div className={styles.panelTitulo}>
        <b>
          {claveEquipo(e)} · {ETIQUETA_TIPO_EQUIPO[e.tipo]}
        </b>
        <span className={styles.tenue}>{e.modelo}</span>
      </div>
      <Field label="Nombre">
        <Input value={e.nombre} onChange={(ev) => cambiar({ nombre: ev.target.value })} controlSize="sm" />
      </Field>

      {e.tipo === "nvr" ? (
        <div className={styles.dosColumnas}>
          <Numero etiqueta="Canales" valor={e.datos.canales ?? 0} unidad="" paso={1} min={1} max={512} onCambio={(v) => dato("canales", v)} />
          <Numero etiqueta="Bahías" valor={e.datos.bahias ?? 0} unidad="" paso={1} min={0} max={64} onCambio={(v) => dato("bahias", v)} />
          <Numero etiqueta="Entrada" valor={e.datos.mbpsEntrada ?? 0} unidad="Mbps" paso={10} min={0} max={10000} onCambio={(v) => dato("mbpsEntrada", v)} />
        </div>
      ) : null}
      {e.tipo === "switch" ? (
        <div className={styles.dosColumnas}>
          <Numero etiqueta="Puertos" valor={e.datos.puertos ?? 0} unidad="" paso={1} min={1} max={96} onCambio={(v) => dato("puertos", v)} />
          <Numero etiqueta="PoE total" valor={e.datos.poeTotalW ?? 0} unidad="W" paso={10} min={0} max={10000} onCambio={(v) => dato("poeTotalW", v)} />
        </div>
      ) : null}
      {e.tipo === "terminal" ? <Numero etiqueta="Consumo PoE" valor={e.datos.poeW ?? 0} unidad="W" paso={1} min={0} max={100} onCambio={(v) => dato("poeW", v)} /> : null}
      {e.tipo === "gabinete" ? <Numero etiqueta="Unidades" valor={e.datos.unidades ?? 24} unidad="U" paso={1} min={4} max={52} onCambio={(v) => dato("unidades", v)} /> : null}
      {deRack || e.tipo === "generico" ? <Numero etiqueta="Ocupa en el rack" valor={e.datos.unidades ?? 1} unidad="U" paso={1} min={1} max={12} onCambio={(v) => dato("unidades", v)} /> : null}
      {e.tipo === "barrera" ? (
        <div className={styles.dosColumnas}>
          <Numero etiqueta="Pluma" valor={e.datos.plumaM ?? 4} unidad="m" paso={0.5} min={1} max={12} onCambio={(v) => dato("plumaM", v)} />
          <Numero etiqueta="Rumbo" valor={e.rumboDeg} unidad="°" paso={15} min={0} max={360} onCambio={(v) => cambiar({ rumboDeg: v % 360 })} />
        </div>
      ) : null}
      {e.tipo === "sirena" || e.tipo === "sismica" ? (
        <Numero etiqueta="Hasta dónde se escucha" valor={e.datos.alcanceM ?? 0} unidad="m" paso={1} min={1} max={200} onCambio={(v) => dato("alcanceM", v)} pista="Es un estimado: ajústalo con la ficha o con lo que midas en sitio." />
      ) : null}
      {deMuro ? (
        <div className={styles.dosColumnas}>
          <Numero etiqueta="Altura" valor={e.alturaM} unidad="m" paso={0.05} min={0.3} max={15} onCambio={(alturaM) => cambiar({ alturaM })} />
          <Numero etiqueta="Rumbo" valor={e.rumboDeg} unidad="°" paso={15} min={0} max={360} onCambio={(v) => cambiar({ rumboDeg: v % 360 })} />
        </div>
      ) : null}
      {e.tipo === "gabinete" ? <Numero etiqueta="Rumbo" valor={e.rumboDeg} unidad="°" paso={15} min={0} max={360} onCambio={(v) => cambiar({ rumboDeg: v % 360 })} /> : null}

      {e.tipo === "terminal" ? (
        <Field label="Puerta que controla">
          <Select value={e.puertaId ?? ""} onChange={(ev) => cambiar({ puertaId: ev.target.value || null })} controlSize="sm">
            <option value="">Sin puerta</option>
            {puertas.map((a, i) => (
              <option key={a.id} value={a.id}>
                {a.tipo === "acceso" ? "Acceso" : "Puerta"} {i + 1}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      {deRack ? (
        gabinete ? (
          <div>
            <p className={styles.seccion}>En {claveEquipo(gabinete)}</p>
            <div className={styles.dosColumnas}>
              <Numero
                etiqueta="Unidad"
                valor={e.unidad ?? 1}
                unidad=""
                paso={1}
                min={1}
                max={gabinete.datos.unidades ?? 52}
                onCambio={(u) => {
                  const nuevo = moverEnGabinete(plano, e.id, u);
                  setAviso(nuevo === plano ? "Esa unidad ya está ocupada." : null);
                  if (nuevo !== plano) onAplicar(nuevo, { fusion });
                }}
              />
              <Button size="sm" onClick={() => onAplicar(sacarDelGabinete(plano, e.id), { fusion })}>
                Sacar del gabinete
              </Button>
            </div>
            <button type="button" className={styles.enlace} onClick={() => onSeleccionar({ tipo: "equipo", id: gabinete.id })}>
              Ver el gabinete
            </button>
          </div>
        ) : gabinetes.length ? (
          <Button
            size="sm"
            onClick={() => {
              const r = montarEnGabinete(plano, e.id, gabinetes[0].id);
              setAviso(r.error ?? null);
              onAplicar(r.plano, { fusion });
            }}
          >
            Montar en {claveEquipo(gabinetes[0])}
          </Button>
        ) : (
          <p className={styles.ayuda}>Cuando pongas un gabinete, este equipo entra solo.</p>
        )
      ) : null}

      {e.tipo === "gabinete" ? (
        <div>
          <p className={styles.seccion}>
            Adentro · {dentro.reduce((s, x) => s + Math.max(1, x.datos.unidades ?? 1), 0)} de {e.datos.unidades ?? 24} U
          </p>
          {dentro.length ? (
            dentro.map((x) => (
              <button key={x.id} type="button" className={styles.fila} onClick={() => onSeleccionar({ tipo: "equipo", id: x.id })}>
                <span>
                  <span className={styles.numeroChico}>{x.unidad}</span> {x.nombre}
                </span>
                <span className={styles.tenue}>{claveEquipo(x)}</span>
              </button>
            ))
          ) : (
            <p className={styles.ayuda}>Toca un grabador, un switch o un servidor en el panel de la izquierda y entra aquí.</p>
          )}
        </div>
      ) : null}

      {conexion ? (
        <p className={conexion.estado === "ok" ? styles.ayuda : styles.conProblemas}>
          Cable al gabinete: {Math.round(conexion.largoM)} m{conexion.estado === "excede" ? ", pasa del límite de 100 m del UTP" : conexion.estado === "aviso" ? ", al límite del UTP" : ""}.
        </p>
      ) : null}
      {aviso ? <p className={styles.conProblemas}>{aviso}</p> : null}
      <div className={styles.acciones}>{quitar}</div>
    </div>
  );
}

function ListaEquipos({ plano, onSeleccionar }: { plano: Plano; onSeleccionar: (s: Seleccion) => void }) {
  return (
    <div className={styles.panel}>
      {[...(plano.equipos ?? [])]
        .sort((a, b) => claveEquipo(a).localeCompare(claveEquipo(b)))
        .map((e) => (
          <button key={e.id} type="button" className={styles.fila} onClick={() => onSeleccionar({ tipo: "equipo", id: e.id })}>
            <span>
              {claveEquipo(e)} {e.nombre}
              <span className={styles.tenue} style={{ display: "block" }}>
                {ETIQUETA_TIPO_EQUIPO[e.tipo]}
              </span>
            </span>
            {e.unidad != null ? <span className={styles.tenue}>Unidad {e.unidad}</span> : null}
          </button>
        ))}
    </div>
  );
}

function PanelCamara({
  plano,
  camara: c,
  tapas,
  onAplicar,
  quitar,
  fichaHref,
  numeroNuevo,
  onVerLoQueVe,
}: {
  plano: Plano;
  camara: CamaraPlano;
  tapas: readonly Tapa[];
  onAplicar: Aplicar;
  quitar: ReactNode;
  fichaHref: string;
  numeroNuevo: number;
  onVerLoQueVe?: (camaraId: string) => void;
}) {
  const fusion = `cam-${c.id}`;
  const cambiar = (cambios: Partial<CamaraPlano>) => onAplicar(actualizarCamara(plano, c.id, cambios), { fusion });
  const optica = c.lentes[0]?.optica;
  const cambiarOptica = (cambios: Partial<Optica>) =>
    cambiar({ lentes: c.lentes.map((l, i) => (i === 0 ? { ...l, optica: { ...l.optica, ...cambios } } : l)) });
  const modelo = modeloPorId(c.productoId);
  const ficha = optica ? resumenOptico({ optica, distanciaM: c.distanciaM, alturaCamM: c.alturaM, inclinacionDeg: c.inclinacionDeg }) : null;
  const resolucion = optica ? RESOLUCIONES.find((r) => r.pxHoriz === optica.pxHoriz && r.pxVert === optica.pxVert)?.clave ?? "" : "";

  return (
    <div className={styles.panel}>
      <div className={styles.fotoEquipo}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={modeloPorId(c.productoId)?.foto ?? fotoCamara(c.esPtz ? "ptz" : (modelo?.tipo ?? "domo"))} alt={`Modelo 3D de la cámara ${modelo ? ETIQUETA_TIPO_CAMARA[modelo.tipo].toLowerCase() : ""}`} />
      </div>
      <div className={styles.panelTitulo}>
        <span className={styles.numero}>{c.numero}</span>
        <Input value={c.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} aria-label="Nombre de la cámara" controlSize="sm" />
      </div>
      <Field label="Modelo" hint={modelo && !modelo.verificado ? "Ficha sin verificar contra la hoja técnica." : undefined}>
        <Select
          value={c.productoId ?? ""}
          onChange={(e) => {
            const m = modeloPorId(e.target.value);
            if (m) onAplicar(cambiarModelo(plano, c.id, m));
          }}
          controlSize="sm"
        >
          {!modelo ? <option value={c.productoId ?? ""}>{c.modelo}</option> : null}
          {todasLasCamarasDelCatalogo().map((m) => (
            <option key={m.id} value={m.id}>
              {etiquetaModelo(m)}
            </option>
          ))}
          <option value={MODELO_GENERICO.id}>{MODELO_GENERICO.modelo} (óptica a mano)</option>
        </Select>
      </Field>

      <div className={styles.dosColumnas}>
        <Numero etiqueta="Altura de montaje" valor={c.alturaM} unidad="m" min={0.5} max={40} onCambio={(alturaM) => cambiar({ alturaM })} />
        <Numero
          etiqueta="Inclinación"
          valor={c.inclinacionDeg}
          unidad="°"
          paso={1}
          min={-10}
          max={90}
          onCambio={(inclinacionDeg) => cambiar({ inclinacionDeg })}
          pista={
            <button type="button" className={styles.enlace} onClick={() => cambiar({ inclinacionDeg: Math.round(inclinacionHacia(c.alturaM, c.distanciaM * 0.6)) })}>
              Proponer
            </button>
          }
        />
        <Numero etiqueta="Rumbo" valor={c.rumboDeg} unidad="°" paso={1} min={0} max={360} onCambio={(rumboDeg) => cambiar({ rumboDeg: rumboDeg % 360 })} />
        <Numero etiqueta="Largo del cono" valor={c.distanciaM} unidad="m" min={1} max={300} onCambio={(distanciaM) => cambiar({ distanciaM })} />
      </div>
      <Segmented
        ariaLabel="Montaje"
        value={c.montaje ?? "muro"}
        onChange={(montaje) => cambiar({ montaje })}
        items={[
          { id: "muro", label: "Muro" },
          { id: "poste", label: "Poste" },
          { id: "techo", label: "Techo" },
        ]}
      />

      {ficha ? (
        <div>
          <p className={styles.seccion}>Alcance en el piso</p>
          {NIVELES_DORI.filter((n) => n !== "deteccion" || ficha.alcances.deteccion > ficha.alcances.observacion + 0.05).map((n) => (
            <div key={n} className={styles.alcance}>
              <span>
                <span className={styles.punto} style={{ background: COLOR_NIVEL[n] }} />
                {ETIQUETA_NIVEL[n]}
              </span>
              <b title={`Por la visual: ${metros(ficha.alcancesVisual[n])}`}>hasta {metros(ficha.alcances[n])}</b>
              <span className={styles.barraAlcance}>
                <i style={{ width: `${Math.min(100, (ficha.alcances[n] / c.distanciaM) * 100)}%`, background: COLOR_NIVEL[n] }} />
              </span>
            </div>
          ))}
          <dl className={styles.datos}>
            <dt>Zona ciega al pie</dt>
            <dd>{ficha.zonaCiegaM != null ? metros(ficha.zonaCiegaM) : "—"}</dd>
            <dt>Al final del cono</dt>
            <dd>
              {Math.round(ficha.ppmFinal)} PPM · {ETIQUETA_NIVEL[ficha.nivelFinal]}
            </dd>
            <dt>Ángulo horizontal</dt>
            <dd>
              {Math.round(ficha.hfovDeg)}° · {optica?.focalMm} mm{optica?.sensorFormato ? ` · ${optica.sensorFormato}"` : ""}
            </dd>
          </dl>
        </div>
      ) : (
        <p className={styles.avisoPanel}>Falta el sensor o el ángulo de esta lente: captúralo abajo para calcular la cobertura.</p>
      )}

      {optica ? (
        <details className={styles.detalles} open={c.productoId === MODELO_GENERICO.id}>
          <summary>Óptica de la lente</summary>
          <div className={styles.dosColumnas}>
            <Numero etiqueta="Focal" valor={optica.focalMm} unidad="mm" min={0.5} max={500} onCambio={(focalMm) => cambiarOptica({ focalMm })} />
            <Field label="Sensor">
              <Select value={optica.sensorFormato ?? ""} onChange={(e) => cambiarOptica({ sensorFormato: e.target.value || null, sensorAnchoMm: e.target.value ? ANCHO_SENSOR_MM[e.target.value] : optica.sensorAnchoMm })} controlSize="sm">
                <option value="">{optica.sensorAnchoMm ? `${optica.sensorAnchoMm} mm` : "Sin dato"}</option>
                {Object.keys(ANCHO_SENSOR_MM).map((f) => (
                  <option key={f} value={f}>
                    {f}"
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Resolución">
              <Select
                value={resolucion}
                onChange={(e) => {
                  const r = RESOLUCIONES.find((x) => x.clave === e.target.value);
                  if (r) cambiarOptica({ pxHoriz: r.pxHoriz, pxVert: r.pxVert });
                }}
                controlSize="sm"
              >
                {!resolucion ? <option value="">{`${optica.pxHoriz} × ${optica.pxVert}`}</option> : null}
                {RESOLUCIONES.map((r) => (
                  <option key={r.clave} value={r.clave}>
                    {r.etiqueta}
                  </option>
                ))}
              </Select>
            </Field>
            <Numero
              etiqueta="Ángulo declarado"
              valor={optica.hfovDeclaradoDeg ?? NaN}
              unidad="°"
              paso={1}
              min={0}
              max={360}
              onCambio={(n) => cambiarOptica({ hfovDeclaradoDeg: n > 0 ? n : null })}
              pista="Solo si la ficha lo da (ojo de pez, 180°)."
            />
          </div>
        </details>
      ) : null}

      <LecturaCamara plano={plano} camara={c} tapas={tapas} />

      <div className={styles.acciones}>
        {onVerLoQueVe ? (
          <Button size="sm" onClick={() => onVerLoQueVe(c.id)}>
            Ver lo que ve
          </Button>
        ) : null}
        <ButtonLink href={fichaHref} size="sm" variant="primary">
          Abrir ficha
        </ButtonLink>
        <Button
          size="sm"
          onClick={() => {
            const r = duplicarCamara(plano, c.id, numeroNuevo);
            if (r.camara) onAplicar(r.plano, { seleccion: { tipo: "camara", id: r.camara.id } });
          }}
        >
          Duplicar
        </Button>
        {quitar}
      </div>
    </div>
  );
}

/** Cómo ve esta cámara a cada humanoide en su ángulo. */
function LecturaCamara({ plano, camara, tapas }: { plano: Plano; camara: CamaraPlano; tapas: readonly Tapa[] }) {
  const filas = useMemo(() => {
    const cam = camaraEnMetros(camara, plano.escala);
    if (!cam) return [];
    const k = plano.escala.metrosPorPx;
    return plano.personas
      .map((h) => ({ id: h.id, l: leerPersona(cam, tapas, { x: h.pos.x * k, y: h.pos.y * k }) }))
      .filter((x) => x.l.estado !== "fuera")
      .sort((a, b) => a.l.distanciaPisoM - b.l.distanciaPisoM)
      .slice(0, 5);
  }, [plano, camara, tapas]);
  if (!filas.length) return null;
  return (
    <div>
      <p className={styles.seccion}>Personas en su ángulo</p>
      {filas.map(({ id, l }) => (
        <div key={id} className={styles.alcance}>
          <span>a {metros(l.distanciaPisoM)}</span>
          <b>
            {l.estado === "oculta" ? ETIQUETA_ESTADO_PERSONA.oculta : `${Math.round(l.ppm)} PPM · ${ETIQUETA_NIVEL[l.nivel]}`}
          </b>
        </div>
      ))}
    </div>
  );
}

/** El largo exacto del muro y cuál de sus extremos se queda donde está. */
function LargoDeMuro({ plano, muro: m, onAplicar }: { plano: Plano; muro: Muro; onAplicar: Aplicar }) {
  const [fijo, setFijo] = useState<"a" | "b">("a");
  const haciaA = { x: m.a.x - m.b.x, y: m.a.y - m.b.y };
  const nombre = (d: Punto) => `Lado ${ladoEnPalabras(d)}`;
  return (
    <>
      <CampoMedida
        etiqueta="Largo del muro"
        valor={distancia(m.a, m.b) * plano.escala.metrosPorPx}
        plano={plano}
        calcular={(base, n) => cambiarLargoMuro(base, m.id, n, fijo)}
        onAplicar={onAplicar}
        fusion={`largo-${m.id}`}
        pista="Lo que está unido a él se acomoda solo."
      />
      <Field label="Se queda en su lugar">
        <Select value={fijo} onChange={(e) => setFijo(e.target.value as "a" | "b")} controlSize="sm">
          <option value="a">{nombre(haciaA)}</option>
          <option value="b">{nombre({ x: -haciaA.x, y: -haciaA.y })}</option>
        </Select>
      </Field>
    </>
  );
}

/** Ancho, fondo y giro de un rectángulo, o el diámetro de un círculo. Un polígono libre no los tiene. */
function MedidasFigura({
  plano,
  puntos,
  forma,
  id,
  nombreFondo = "Fondo",
  poner,
  onAplicar,
}: {
  plano: Plano;
  puntos: readonly Punto[];
  forma?: "circulo" | null;
  id: string;
  nombreFondo?: string;
  /** Devuelve el plano con esos puntos en la figura. */
  poner: (base: Plano, puntos: Punto[]) => Plano;
  onAplicar: Aplicar;
}) {
  const k = plano.escala.metrosPorPx;
  const m = medidasDeFigura(puntos, forma, k);
  if (!m) return null;
  // Se parte de los puntos de ahora: mientras se escribe, solo cambia esta medida.
  const campo = (etiqueta: string, valor: number, cambio: (n: number) => Parameters<typeof cambiarMedidas>[3], extra: { unidad?: string; decimales?: number; permiteCero?: boolean } = {}) => (
    <CampoMedida
      key={etiqueta}
      etiqueta={etiqueta}
      valor={valor}
      plano={plano}
      calcular={(base, n) => ({ plano: poner(base, cambiarMedidas(puntos, forma, k, cambio(n))) })}
      onAplicar={onAplicar}
      fusion={`${etiqueta}-${id}`}
      {...extra}
    />
  );
  if (m.tipo === "circulo") return campo("Diámetro", m.diametroM, (diametroM) => ({ diametroM }));
  return (
    <div className={styles.dosColumnas}>
      {campo("Ancho", m.anchoM, (anchoM) => ({ anchoM }))}
      {campo(nombreFondo, m.fondoM, (fondoM) => ({ fondoM }))}
      {campo("Giro", m.giroDeg, (giroDeg) => ({ giroDeg }), { unidad: "°", decimales: 0, permiteCero: true })}
    </div>
  );
}

function PanelMarca({ plano, marca: m, onAplicar, quitar }: { plano: Plano; marca: Marca; onAplicar: Aplicar; quitar: ReactNode }) {
  const cambiar = (cambios: Partial<Marca>) => onAplicar(actualizarMarca(plano, m.id, cambios), { fusion: `ma-${m.id}` });
  const c = centroDe(m.puntos);
  const escalones = escalonesDe(m, plano.escala.metrosPorPx)?.franjas.length;
  return (
    <div className={styles.panel}>
      <Segmented
        ariaLabel="Qué se señala"
        value={m.tipo}
        onChange={(tipo) => cambiar({ tipo, ...(tipo === "escalera" && m.haciaLado == null ? { haciaLado: 0, sentido: "sube" } : {}) })}
        items={[
          { id: "escalera", label: "Escalera" },
          { id: "vacio", label: "Vacío", title: "Doble altura, cubo o tragaluz" },
        ]}
      />
      <Field label="Texto en el plano" hint="Señala el lugar. No tapa la vista de las cámaras.">
        <Input value={m.nombre ?? ""} onChange={(e) => cambiar({ nombre: e.target.value || null })} placeholder={m.tipo === "vacio" ? "Vacío" : m.sentido === "baja" ? "Baja" : "Sube"} maxLength={40} controlSize="sm" />
      </Field>
      <MedidasFigura plano={plano} puntos={m.puntos} forma={m.forma} id={m.id} poner={(base, puntos) => actualizarMarca(base, m.id, { puntos })} onAplicar={onAplicar} />
      {m.tipo === "escalera" ? (
        <>
          <Segmented
            ariaLabel="Sube o baja"
            value={m.sentido ?? "sube"}
            onChange={(sentido) => cambiar({ sentido })}
            items={[
              { id: "sube", label: "Sube" },
              { id: "baja", label: "Baja" },
            ]}
          />
          <div className={styles.dosColumnas}>
            <Field label={m.sentido === "baja" ? "Baja hacia" : "Sube hacia"}>
              <Select value={String(m.haciaLado ?? 0)} onChange={(e) => cambiar({ haciaLado: Number(e.target.value) as 0 | 1 | 2 | 3 })} controlSize="sm">
                {([0, 1, 2, 3] as const).map((i) => {
                  const p = m.puntos[i] ?? c;
                  const q = m.puntos[(i + 1) % m.puntos.length] ?? c;
                  return (
                    <option key={i} value={i}>
                      {rumboEnPalabras({ x: (p.x + q.x) / 2 - c.x, y: (p.y + q.y) / 2 - c.y })}
                    </option>
                  );
                })}
              </Select>
            </Field>
            <Numero etiqueta="Escalones" valor={escalones ?? 0} unidad="" paso={1} min={2} max={60} onCambio={(n) => cambiar({ escalones: Math.round(n) })} />
          </div>
        </>
      ) : null}
      <div className={styles.acciones}>{quitar}</div>
    </div>
  );
}

/** Las maneras de abrir que tiene esta puerta, dibujadas con la inclinación de su muro. */
function sentidosDePuerta(a: Abertura): Array<Pick<Abertura, "bisagra" | "sentido">> {
  const apertura = a.apertura ?? "abatible";
  const lados = [1, -1] as const;
  const bisagras = ["inicio", "fin"] as const;
  if (apertura === "enrollable") return [];
  if (apertura === "vaiven") return a.hojas === 2 ? [] : bisagras.map((bisagra) => ({ bisagra, sentido: a.sentido }));
  if (a.hojas === 2) return lados.map((sentido) => ({ bisagra: a.bisagra, sentido }));
  return lados.flatMap((sentido) => bisagras.map((bisagra) => ({ bisagra, sentido })));
}

function PanelAbertura({ plano, abertura: a, muro, onAplicar, quitar }: { plano: Plano; abertura: Abertura; muro: Muro; onAplicar: Aplicar; quitar: ReactNode }) {
  const cambiar = (cambios: Partial<Abertura>) =>
    onAplicar({ ...plano, aberturas: plano.aberturas.map((x) => (x.id === a.id ? { ...x, ...cambios } : x)) }, { fusion: `ab-${a.id}` });
  const m = medidasDeHueco(plano, a.id);
  if (!m) return null;
  const largo = distancia(muro.a, muro.b) || 1;
  const v = { x: (muro.b.x - muro.a.x) / largo, y: (muro.b.y - muro.a.y) / largo };
  const haciaInicio = ladoEnPalabras({ x: -v.x, y: -v.y });
  const haciaFin = ladoEnPalabras(v);
  const puerta = a.tipo === "puerta";
  const apertura = a.apertura ?? "abatible";
  const medida = (etiqueta: string, valor: number, cambio: (n: number) => Parameters<typeof cambiarHueco>[2], permiteCero = false) => (
    <CampoMedida key={etiqueta} etiqueta={etiqueta} valor={valor} plano={plano} permiteCero={permiteCero} calcular={(base, n) => cambiarHueco(base, a.id, cambio(n))} onAplicar={onAplicar} fusion={`${etiqueta}-${a.id}`} />
  );
  const alto = (etiqueta: string, valor: number, cambio: (n: number) => Parameters<typeof cambiarAltoHueco>[2], permiteCero = false) => (
    <CampoMedida key={etiqueta} etiqueta={etiqueta} valor={valor} plano={plano} permiteCero={permiteCero} calcular={(base, n) => cambiarAltoHueco(base, a.id, cambio(n))} onAplicar={onAplicar} fusion={`${etiqueta}-${a.id}`} />
  );
  const sentidos = puerta ? sentidosDePuerta(a) : [];
  return (
    <div className={styles.panel}>
      <Segmented
        ariaLabel="Tipo de hueco"
        value={a.tipo}
        onChange={(tipo) => cambiar({ tipo, transparente: tipo === "ventana" ? a.transparente : false })}
        items={[
          { id: "puerta", label: "Puerta" },
          { id: "ventana", label: "Ventana" },
          { id: "acceso", label: "Acceso" },
        ]}
      />
      <div className={styles.dosColumnas}>
        {medida(puerta ? "Ancho de la puerta" : "Ancho", m.anchoM, (anchoM) => ({ anchoM }))}
        {alto(puerta ? "Alto de la puerta" : "Altura", a.alturaM - (a.fijoArribaM ?? 0), (altoM) => ({ altoM }))}
        {a.tipo === "ventana" ? (
          <Numero etiqueta="Antepecho" valor={a.baseM} unidad="m" min={0} max={muro.alturaM - 0.1} onCambio={(baseM) => cambiar({ baseM, alturaM: Math.min(a.alturaM, muro.alturaM - baseM) })} />
        ) : null}
      </div>
      {puerta ? (
        <>
          <div className={styles.dosColumnas}>
            <Field label="Tipo de puerta">
              <Select value={apertura} onChange={(e) => cambiar({ apertura: e.target.value as AperturaPuerta })} controlSize="sm">
                {(Object.keys(NOMBRE_APERTURA) as AperturaPuerta[]).map((t) => (
                  <option key={t} value={t}>
                    {NOMBRE_APERTURA[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Material">
              <Select value={a.material ?? "madera"} onChange={(e) => cambiar({ material: e.target.value as MaterialPuerta })} controlSize="sm">
                <option value="madera">Madera</option>
                <option value="metal">Metal</option>
                <option value="vidrio">Vidrio (se ve a través)</option>
              </Select>
            </Field>
          </div>
          {apertura !== "enrollable" ? (
            <Segmented
              ariaLabel="Hojas"
              value={String(a.hojas) as "1" | "2"}
              onChange={(n) => cambiar({ hojas: n === "2" ? 2 : 1 })}
              items={[
                { id: "1", label: "Una hoja" },
                { id: "2", label: "Dos hojas" },
              ]}
            />
          ) : null}
          {sentidos.length ? (
            <div>
              <p className={styles.seccion}>{apertura === "corrediza" ? "Hacia dónde corre" : "Hacia dónde abre"}</p>
              <div className={styles.sentidosPuerta} role="group" aria-label={apertura === "corrediza" ? "Hacia dónde corre" : "Hacia dónde abre"}>
                {sentidos.map((s) => {
                  const lado = rumboEnPalabras({ x: -v.y * s.sentido, y: v.x * s.sentido });
                  const bisagra = s.bisagra === "inicio" ? haciaInicio : haciaFin;
                  const texto =
                    apertura === "corrediza"
                      ? `${a.hojas === 2 ? "Por fuera, hacia" : `Al lado ${bisagra}, hacia`} ${lado}`
                      : apertura === "vaiven"
                        ? `Bisagra del lado ${bisagra}`
                        : `Hacia ${lado}${a.hojas === 2 ? "" : `, bisagra del lado ${bisagra}`}`;
                  const elegida = (apertura === "vaiven" || a.sentido === s.sentido) && (a.hojas === 2 || a.bisagra === s.bisagra);
                  return (
                    <button key={`${s.bisagra}${s.sentido}`} type="button" aria-pressed={elegida} onClick={() => cambiar(s)}>
                      <svg viewBox="0 0 48 48" aria-hidden="true">
                        <line x1={24 - v.x * 24} y1={24 - v.y * 24} x2={24 - v.x * 10} y2={24 - v.y * 10} stroke="currentColor" strokeWidth={4} />
                        <line x1={24 + v.x * 10} y1={24 + v.y * 10} x2={24 + v.x * 24} y2={24 + v.y * 24} stroke="currentColor" strokeWidth={4} />
                        <PuertaSvg abertura={{ ...a, ...s, abierta: true, fijoInicio: null, fijoFin: null, material: null }} a={{ x: 24 - v.x * 10, y: 24 - v.y * 10 }} b={{ x: 24 + v.x * 10, y: 24 + v.y * 10 }} grosorMuro={4} u={1} color="currentColor" anchoHoja={2} />
                      </svg>
                      {texto}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div>
            <p className={styles.seccion}>Cancelería fija</p>
            <div className={styles.dosColumnas}>
              {medida(`Lado ${haciaInicio}`, m.fijoInicioM, (fijoInicioM) => ({ fijoInicioM }), true)}
              {medida(`Lado ${haciaFin}`, m.fijoFinM, (fijoFinM) => ({ fijoFinM }), true)}
              {alto("Sobre la puerta", a.fijoArribaM ?? 0, (fijoArribaM) => ({ fijoArribaM }), true)}
            </div>
            <p className={styles.ayuda}>Vidrio fijo junto a la puerta: se ve a través. En 0 no lleva.</p>
          </div>
          <Switch checked={a.abierta} onChange={(e) => cambiar({ abierta: e.target.checked })} label={apertura === "enrollable" ? "Abierta (la cortina no tapa el paso)" : "Abierta (la hoja no tapa el paso)"} />
        </>
      ) : a.tipo === "ventana" ? (
        <Switch checked={a.transparente} onChange={(e) => cambiar({ transparente: e.target.checked })} label="Transparente (se ve a través)" />
      ) : null}
      {muro.circuloId ? null : (
        <div>
          <p className={styles.seccion}>Lugar en el muro</p>
          <div className={styles.dosColumnas}>
            {medida(`Al extremo ${haciaInicio}`, m.alInicioM, (alInicioM) => ({ alInicioM }), true)}
            {medida(`Al extremo ${haciaFin}`, m.alFinM, (alFinM) => ({ alFinM }), true)}
          </div>
        </div>
      )}
      <div className={styles.acciones}>{quitar}</div>
    </div>
  );
}

function PanelPersona({
  plano,
  pos,
  tapas,
  quitar,
  onSeleccionar,
}: {
  plano: Plano;
  pos: { x: number; y: number };
  tapas: readonly Tapa[];
  quitar: ReactNode;
  onSeleccionar: (s: Seleccion | null) => void;
}) {
  const k = plano.escala.metrosPorPx;
  const filas = plano.camaras
    .map((c) => {
      const cam = camaraEnMetros(c, plano.escala);
      return cam ? { c, l: leerPersona(cam, tapas, { x: pos.x * k, y: pos.y * k }) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x != null && x.l.estado !== "fuera")
    .sort((a, b) => b.l.ppm - a.l.ppm);
  return (
    <div className={styles.panel}>
      <p className={styles.seccion}>Cómo la ven las cámaras</p>
      {filas.length ? (
        filas.map(({ c, l }) => (
          <button key={c.id} type="button" className={styles.fila} onClick={() => onSeleccionar({ tipo: "camara", id: c.id })}>
            <span>
              <span className={styles.numeroChico}>{c.numero}</span> {c.nombre}
            </span>
            <span className={styles.tenue}>
              {l.estado === "oculta" ? "Oculta por un muro" : `${Math.round(l.ppm)} PPM · ${ETIQUETA_NIVEL[l.nivel]}${l.estado === "parcial" ? " (parcial)" : ""}`}
            </span>
          </button>
        ))
      ) : (
        <p className={styles.ayuda}>Ninguna cámara la tiene en su cuadro. Arrástrala a otra zona.</p>
      )}
      <div className={styles.acciones}>{quitar}</div>
    </div>
  );
}

/**
 * Sin nada elegido: los pasos para armar el diseño, cada uno con su estado y el botón que lo empieza.
 * Con todo listo, la cobertura del interior y la grabación.
 */
function Guia({
  plano,
  resumen,
  onHerramienta,
  onCambiarCroquis,
  onRecalibrar,
}: {
  plano: Plano;
  resumen: ResumenDiseno | null;
  onHerramienta?: (h: Herramienta) => void;
  onCambiarCroquis: () => void;
  onRecalibrar: () => void;
}) {
  const pasos: Array<{ hecho: boolean; opcional?: boolean; titulo: string; detalle: string; boton: string; accion: () => void }> = [
    {
      // Con los muros ya trazados, el croquis ya no hace falta.
      hecho: Boolean(plano.croquis) || plano.muros.length > 0,
      opcional: true,
      titulo: "Croquis del sitio",
      detalle: "PDF, imagen o captura del plano para trazar encima.",
      boton: plano.croquis ? "Cambiar" : "Subir",
      accion: onCambiarCroquis,
    },
    {
      hecho: Boolean(plano.escala.calibracion),
      titulo: "Escala",
      detalle: "Marca los dos extremos de una medida conocida.",
      boton: plano.escala.calibracion ? "Recalibrar" : "Calibrar",
      accion: onRecalibrar,
    },
    {
      hecho: plano.muros.length > 0,
      titulo: "Muros, puertas y accesos",
      detalle: "Tapan la vista de las cámaras; sin ellos la cobertura no se recorta.",
      boton: "Trazar",
      accion: () => onHerramienta?.("muro"),
    },
    {
      hecho: plano.camaras.length > 0,
      titulo: "Cámaras",
      detalle: "Clic en el plano y luego arrastra la manija del cono para apuntarla.",
      boton: "Poner",
      accion: () => onHerramienta?.("camara"),
    },
    {
      hecho: plano.personas.length > 0,
      opcional: true,
      titulo: "Persona de prueba",
      detalle: "Dice cuántos PPM le llegan y si alguna cámara la reconoce.",
      boton: "Poner",
      accion: () => onHerramienta?.("persona"),
    },
  ];
  // Lo opcional se ofrece, pero no cuenta como pendiente.
  const faltan = pasos.filter((p) => !p.hecho && !p.opcional).length;
  const cob = resumen?.cobertura;
  const lista = (
    <ol className={styles.guia}>
      {pasos.map((p, i) => (
        <li key={p.titulo} className={p.hecho ? styles.guiaHecho : undefined}>
          <span className={styles.guiaNumero} aria-hidden="true">
            {p.hecho ? "✓" : i + 1}
          </span>
          <span className={styles.guiaTexto}>
            <b>
              {p.titulo}
              {p.opcional && !p.hecho ? <em className={styles.guiaOpcional}> · opcional</em> : null}
            </b>
            <span>{p.detalle}</span>
          </span>
          <Button size="sm" variant={p.hecho || p.opcional ? "ghost" : "secondary"} onClick={p.accion} aria-label={`${p.boton}: ${p.titulo}`}>
            {p.boton}
          </Button>
        </li>
      ))}
    </ol>
  );
  return (
    <div className={styles.panel}>
      {faltan ? (
        <div>
          <p className={styles.seccion}>{`Para armar el diseño · faltan ${faltan}`}</p>
          {lista}
        </div>
      ) : (
        <div className={styles.guiaLista}>
          <b>Diseño listo</b>
          <span>Sigue con «Cotizar» o «Propuesta PDF», arriba. Clic en una cámara o un muro para editarlo.</span>
        </div>
      )}
      {cob ? (
        <div>
          <p className={styles.seccion}>Cobertura del interior</p>
          {(
            [
              ["Cubierto por alguna cámara", cob.cubierto, "var(--ui-brand)"],
              ["Identificación", cob.identificacion, COLOR_NIVEL.identificacion],
              ["Reconocimiento", cob.reconocimiento, COLOR_NIVEL.reconocimiento],
              ["Observación", cob.observacion, COLOR_NIVEL.observacion],
            ] as const
          ).map(([etiqueta, pct, color]) => (
            <div key={etiqueta} className={styles.alcance}>
              <span>{etiqueta}</span>
              <b>{Math.round(pct)} %</b>
              <span className={styles.barra2} style={{ gridColumn: "1 / -1" }}>
                <i style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
              </span>
            </div>
          ))}
          {resumen ? (
            <p className={styles.ayuda} style={{ marginTop: 8 }}>
              {resumen.camaras} {resumen.camaras === 1 ? "cámara" : "cámaras"} · {Math.round(resumen.mbps)} Mbps · {resumen.tb.toFixed(1)} TB de grabación
            </p>
          ) : null}
        </div>
      ) : null}
      {faltan ? null : (
        <details className={styles.guiaPasos}>
          <summary>Ver los pasos del diseño</summary>
          {lista}
        </details>
      )}
      {faltan ? <p className={styles.ayuda}>Clic en una cámara, un muro o un hueco para editarlo. Supr borra y Ctrl+Z deshace.</p> : null}
    </div>
  );
}

function ListaCamaras({ plano, onSeleccionar }: { plano: Plano; onSeleccionar: (s: Seleccion) => void }) {
  if (!plano.camaras.length) return <p className={styles.ayuda}>Aún no hay cámaras. Usa «+ Cámara» y haz clic en el plano.</p>;
  return (
    <div className={styles.panel}>
      {[...plano.camaras]
        .sort((a, b) => a.numero - b.numero)
        .map((c) => {
          const o = c.lentes[0]?.optica;
          const f = o ? resumenOptico({ optica: o, distanciaM: c.distanciaM, alturaCamM: c.alturaM, inclinacionDeg: c.inclinacionDeg }) : null;
          return (
            <button key={c.id} type="button" className={styles.fila} onClick={() => onSeleccionar({ tipo: "camara", id: c.id })}>
              <span>
                <span className={styles.numeroChico}>{c.numero}</span> {c.nombre}
                <span className={styles.tenue} style={{ display: "block" }}>
                  {c.modelo}
                </span>
              </span>
              <span className={styles.tenue}>{f ? `${metros(c.distanciaM)} · ${ETIQUETA_NIVEL[f.nivelFinal]}` : "Sin óptica"}</span>
            </button>
          );
        })}
    </div>
  );
}

function PanelPlano({
  plano,
  onAplicar,
  meta,
  onMeta,
  resumen,
  onRecalibrar,
  onCambiarCroquis,
  onDigitalizar,
  nivel,
  creadoPor,
}: {
  plano: Plano;
  nivel: DatosNivel;
  onAplicar: Aplicar;
  meta: { nombre: string; estado: EstadoDiseno; grabacion: Grabacion };
  onMeta: (m: Partial<{ nombre: string; estado: EstadoDiseno; grabacion: Grabacion }>) => void;
  resumen: ResumenDiseno | null;
  onRecalibrar: () => void;
  onCambiarCroquis: () => void;
  onDigitalizar?: () => void;
  creadoPor?: string | null;
}) {
  const grupos = gruposDeAltura(plano);
  const cal = plano.escala.calibracion;
  return (
    <div className={styles.panel}>
      <Field label="Nombre del diseño">
        <Input value={meta.nombre} onChange={(e) => onMeta({ nombre: e.target.value })} maxLength={160} controlSize="sm" />
      </Field>
      <Field label="Estado">
        <Select value={meta.estado} onChange={(e) => onMeta({ estado: e.target.value as EstadoDiseno })} controlSize="sm">
          {(Object.keys(ETIQUETA_ESTADO_DISENO) as EstadoDiseno[]).map((k) => (
            <option key={k} value={k}>
              {ETIQUETA_ESTADO_DISENO[k]}
            </option>
          ))}
        </Select>
      </Field>

      <div className={styles.panel}>
        <p className={styles.seccion} style={{ margin: 0 }}>
          Nivel
        </p>
        <Field label="Nombre">
          <Input value={nivel.nivel.nombre} onChange={(e) => nivel.onCambiar({ nombre: e.target.value })} maxLength={60} controlSize="sm" />
        </Field>
        <div className={styles.dosColumnas}>
          <Numero etiqueta="Elevación del piso" valor={nivel.nivel.elevacionM} unidad="m" paso={0.05} min={-20} max={300} onCambio={(elevacionM) => nivel.onCambiar({ elevacionM })} />
          <Numero etiqueta="Altura libre" valor={nivel.nivel.alturaLibreM ?? 2.8} unidad="m" paso={0.05} min={1} max={40} onCambio={(alturaLibreM) => nivel.onCambiar({ alturaLibreM })} />
        </div>
        {!nivel.esPlantaBaja ? (
          <div className={styles.acciones}>
            {nivel.nombreDeAbajo ? (
              <Button size="sm" onClick={nivel.onCopiarMuros}>
                Copiar muros de {nivel.nombreDeAbajo}
              </Button>
            ) : null}
            <Button size="sm" variant="danger-ghost" onClick={nivel.onQuitar}>
              Quitar nivel
            </Button>
          </div>
        ) : null}
        {!nivel.esPlantaBaja ? <p className={styles.ayuda}>La escala se hereda de la planta baja si los croquis vienen del mismo juego de planos; se puede recalibrar.</p> : null}
      </div>

      {plano.camaras.length ? (
        <div>
          <p className={styles.seccion}>Cámaras en este nivel</p>
          {[...plano.camaras]
            .sort((a, b) => a.numero - b.numero)
            .map((c) => {
              const o = c.lentes[0]?.optica;
              const f = o ? resumenOptico({ optica: o, distanciaM: c.distanciaM, alturaCamM: c.alturaM, inclinacionDeg: c.inclinacionDeg }) : null;
              return (
                <div key={c.id} className={styles.camaraNivel}>
                  <span className={styles.numeroNivel}>{c.numero}</span>
                  <span>{c.nombre}</span>
                  <span className={styles.tenue}>{f ? ETIQUETA_NIVEL[f.nivelFinal] : "Sin óptica"}</span>
                </div>
              );
            })}
        </div>
      ) : null}
      {!nivel.esPlantaBaja ? (
        <p className={styles.notaInfo}>La numeración de cámaras sigue entre niveles. La propuesta lleva una hoja de distribución por nivel y la lista de equipo junta todo.</p>
      ) : null}

      <div>
        <p className={styles.seccion}>Escala</p>
        <p className={styles.ayuda}>
          {cal ? (
            <>
              Calibrada con una cota de <b>{cal.metros.toFixed(2)} m</b>: 1 px = {(plano.escala.metrosPorPx * 100).toFixed(1)} cm.
            </>
          ) : (
            <>Sin calibrar: las distancias son aproximadas. Marca una cota conocida para fijarla.</>
          )}
        </p>
        <Button size="sm" onClick={onRecalibrar}>
          {cal ? "Recalibrar con otra cota" : "Calibrar con una cota"}
        </Button>
      </div>

      <div>
        <p className={styles.seccion}>Croquis</p>
        {plano.croquis ? (
          <label className={styles.rango}>
            Opacidad
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={plano.croquis.opacidad}
              onChange={(e) => plano.croquis && onAplicar({ ...plano, croquis: { ...plano.croquis, opacidad: Number(e.target.value) } }, { fusion: "opacidad" })}
            />
          </label>
        ) : null}
        {plano.croquis ? (
          <Switch
            checked={Boolean(plano.croquis.invertido)}
            onChange={(e) => plano.croquis && onAplicar({ ...plano, croquis: { ...plano.croquis, invertido: e.target.checked } })}
            label="En negativo"
            description="Para croquis de fondo negro (AutoCAD): trazos oscuros sobre blanco."
          />
        ) : null}
        <Button size="sm" onClick={onCambiarCroquis}>
          {plano.croquis ? "Cambiar croquis" : "Subir croquis"}
        </Button>
        {onDigitalizar ? (
          <Button size="sm" variant="tonal" onClick={onDigitalizar}>
            Digitalizar con IA
          </Button>
        ) : null}
      </div>

      {grupos.length ? (
        <div>
          <p className={styles.seccion}>Altura de muros en lote</p>
          {grupos.map((g) => (
            <div key={g.alturaM} className={styles.alcance}>
              <span>
                {g.muros} {g.muros === 1 ? "muro" : "muros"} de {metros(g.alturaM)}
              </span>
              <Input
                type="number"
                step={0.1}
                min={0.2}
                defaultValue={g.alturaM}
                aria-label={`Nueva altura para los muros de ${g.alturaM} m`}
                onBlur={(e) => {
                  const n = num(e.target.value);
                  if (n != null && n > 0 && Math.abs(n - g.alturaM) > 0.005) onAplicar(cambiarAlturaEnLote(plano, g.alturaM, n));
                }}
                controlSize="sm"
                end={<span className={styles.unidad}>m</span>}
              />
            </div>
          ))}
        </div>
      ) : null}

      <div>
        <p className={styles.seccion}>Grabación</p>
        <div className={styles.dosColumnas}>
          <Numero
            etiqueta="Días guardados"
            valor={meta.grabacion.retencionDias}
            unidad="días"
            paso={1}
            min={1}
            max={365}
            onCambio={(retencionDias) => onMeta({ grabacion: { ...meta.grabacion, retencionDias } })}
          />
          <Field label="Codec">
            <Select value={meta.grabacion.codec} onChange={(e) => onMeta({ grabacion: { ...meta.grabacion, codec: e.target.value as Codec } })} controlSize="sm">
              {(Object.keys(ETIQUETA_CODEC) as Codec[]).map((k) => (
                <option key={k} value={k}>
                  {ETIQUETA_CODEC[k]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {resumen ? (
          <p className={styles.ayuda}>
            {resumen.camaras} cámaras · {Math.round(resumen.mbps)} Mbps · {resumen.tb.toFixed(1)} TB para {meta.grabacion.retencionDias} días.
          </p>
        ) : null}
      </div>
      {creadoPor ? <p className={styles.ayuda}>Creado por {creadoPor}.</p> : null}
    </div>
  );
}
