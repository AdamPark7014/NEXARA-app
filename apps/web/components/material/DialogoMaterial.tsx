"use client";

import { useState } from "react";
import { Alert, Button, Field, Textarea } from "@/components/base";
import { FotoAlmacen } from "@/components/almacen/PiezasAlmacen";
import { SelectorFotos } from "@/components/herramientas/EvidenciaPrestamo";
import f from "@/components/asignar/formulario.module.css";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { MAX_FOTOS_MATERIAL, cantidadDe, conUnidad, moverMaterial, sobraDe, type RenglonMaterial, type SolicitudMaterial } from "@/lib/material-api";
import { CampoCantidad } from "./CampoCantidad";
import s from "./material.module.css";

export type AccionConDialogo = "aprobar" | "entregar" | "comprobar" | "recibir";

type Receta = {
  titulo: (x: SolicitudMaterial) => string;
  boton: string;
  listo: string;
  /** Qué foto se pide; sin ella no lleva fotos. */
  foto?: string;
  nota?: boolean;
  /** Renglones que entran y hasta cuánto; sin `tope` la cantidad no se captura. */
  entra: (r: RenglonMaterial) => boolean;
  tope?: (r: RenglonMaterial, x: SolicitudMaterial) => number;
  propone?: (r: RenglonMaterial, x: SolicitudMaterial) => number;
  detalle: (r: RenglonMaterial, x: SolicitudMaterial) => string;
  ayuda?: string;
};

const libres = (r: RenglonMaterial, x: SolicitudMaterial) => x.disponibles?.[String(r.productId)] ?? r.pedida;

const RECETAS: Record<AccionConDialogo, Receta> = {
  aprobar: {
    titulo: (x) => `Aprobar material de ${x.usuario.nombre}`,
    boton: "Aprobar y apartar",
    listo: "Aprobado y apartado. Ya le avisamos.",
    entra: () => true,
    tope: libres,
    propone: (r, x) => Math.min(r.pedida, libres(r, x)),
    detalle: (r, x) => `Pide ${conUnidad(r.pedida, r.unidad)} · hay ${conUnidad(libres(r, x), r.unidad)}`,
    ayuda: "Cambia la cantidad si vas a surtir menos. Con 0 ese artículo no se surte.",
  },
  entregar: {
    titulo: (x) => `Entregar material a ${x.usuario.nombre}`,
    boton: "Entregar",
    listo: "Entregado. Salió del inventario.",
    foto: "Foto de lo que sale",
    entra: (r) => Number(r.apartada) > 0,
    detalle: (r) => conUnidad(r.apartada ?? 0, r.unidad),
  },
  comprobar: {
    titulo: () => "Comprobar material",
    boton: "Comprobar",
    listo: "Listo, quedó comprobado.",
    foto: "Foto de dónde quedó",
    nota: true,
    entra: (r) => Number(r.apartada) > 0,
    tope: (r) => r.apartada ?? 0,
    propone: (r) => r.apartada ?? 0,
    detalle: (r) => `Te entregaron ${conUnidad(r.apartada ?? 0, r.unidad)}`,
    ayuda: "Escribe cuánto usaste. Lo que sobre lo regresas al almacén.",
  },
  recibir: {
    titulo: (x) => `Recibir lo que regresa ${x.usuario.nombre}`,
    boton: "Recibir",
    listo: "Recibido. Ya está de vuelta en el inventario.",
    entra: (r) => sobraDe(r) > 0 && r.devuelta == null,
    tope: sobraDe,
    propone: sobraDe,
    detalle: (r) => `Debe regresar ${conUnidad(sobraDe(r), r.unidad)}`,
    ayuda: "Si llegó menos, corrige la cantidad: la diferencia queda como usada.",
  },
};

/** Los cuatro pasos que llevan cantidades o fotos: aprobar, entregar, comprobar y recibir lo que sobró. */
export default function DialogoMaterial({
  accion,
  solicitud: x,
  onCerrar,
  onListo,
}: {
  accion: AccionConDialogo;
  solicitud: SolicitudMaterial;
  onCerrar: () => void;
  onListo: (mensaje: string) => void;
}) {
  const r = RECETAS[accion];
  const filas = x.items.filter(r.entra);
  const [valores, setValores] = useState<Record<number, string>>(() => Object.fromEntries(filas.map((i) => [i.id, String(r.propone?.(i, x) ?? "")])));
  const [fotos, setFotos] = useState<File[]>([]);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const problema = (i: RenglonMaterial): string | null => {
    if (!r.tope) return null;
    const n = cantidadDe(valores[i.id] ?? "", i.unidad);
    if (n == null) return i.unidad === "m" ? "revisa la cantidad" : "va por pieza completa";
    const tope = r.tope(i, x);
    return n > tope ? `son ${conUnidad(tope, i.unidad)} como máximo` : null;
  };
  const mal = filas.find((i) => problema(i));
  const nadaQueSurtir = accion === "aprobar" && !mal && filas.every((i) => cantidadDe(valores[i.id] ?? "", i.unidad) === 0);
  const falta = mal ? `${mal.nombre}: ${problema(mal)}.` : nadaQueSurtir ? "Surte al menos un artículo, o recházala." : r.foto && !fotos.length ? "Falta una foto." : null;

  const guardar = async () => {
    if (falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await moverMaterial(x.id, accion, {
        items: r.tope ? filas.map((i) => ({ id: i.id, cantidad: cantidadDe(valores[i.id], i.unidad)! })) : undefined,
        nota: r.nota ? nota : undefined,
        fotos: r.foto ? fotos : undefined,
      });
      onListo(r.listo);
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar. Lo que capturaste sigue aquí para reintentar."));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      title={r.titulo(x)}
      description={x.actividad?.titulo ?? x.para ?? undefined}
      onClose={() => {
        if (!guardando) onCerrar();
      }}
      dirty={(fotos.length > 0 || nota.trim().length > 0) && !guardando}
      footer={
        <>
          {falta ? <span className={f.falta}>{falta}</span> : null}
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta)} onClick={() => void guardar()}>
            {r.boton}
          </Button>
        </>
      }
    >
      <div className={f.campos}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {r.ayuda ? <p className={s.ayuda}>{r.ayuda}</p> : null}
        <ul className={s.renglones}>
          {filas.map((i) => (
            <li key={i.id}>
              <FotoAlmacen src={i.imagenUrl} size={36} />
              <span className={s.articulo}>
                <b>{i.nombre}</b>
                <span>{r.detalle(i, x)}</span>
              </span>
              {r.tope ? (
                <CampoCantidad nombre={i.nombre} unidad={i.unidad} valor={valores[i.id] ?? ""} mal={Boolean(problema(i))} disabled={guardando} onChange={(v) => setValores((a) => ({ ...a, [i.id]: v }))} />
              ) : null}
            </li>
          ))}
        </ul>
        {r.foto ? <SelectorFotos fotos={fotos} onCambio={setFotos} maximo={MAX_FOTOS_MATERIAL} etiqueta={r.foto} deshabilitado={guardando} /> : null}
        {r.nota ? (
          <Field label="Nota" optional>
            <Textarea rows={2} value={nota} maxLength={500} disabled={guardando} onChange={(e) => setNota(e.target.value)} placeholder="Ej. quedó canalizado el pasillo B" />
          </Field>
        ) : null}
      </div>
    </Modal>
  );
}
