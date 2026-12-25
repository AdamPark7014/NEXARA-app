"use client";

import { useCallback, useMemo, useState } from "react";
import ElegirPiezas, { type Pieza } from "@/components/asignar/ElegirPiezas";
import type { ActividadFija } from "@/components/asignar/ParaQuien";
import { CampoAQuien, CamposTrabajo, useTrabajo, type ModoRecurso } from "@/components/asignar/Trabajo";
import f from "@/components/asignar/formulario.module.css";
import { Alert, Button, DateInput, Field, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { diaEnMexico, diaPactado, diaParaApi } from "@/lib/dia-pactado";
import { formatApiError } from "@/lib/erp-api";
import { asignarMaterial, buscarMaterial, cantidadDe, conUnidad, pedirMaterial } from "@/lib/material-api";
import { CampoCantidad } from "./CampoCantidad";

type PiezaMaterial = Pieza & { unidad: string; disponible: number; cantidad: string };

const MAX_RENGLONES = 30;

/**
 * Pedir material al almacén, o asignarlo ya apartado (Adam, 25-12-2026): el mismo formulario; asignar agrega «A quién».
 * Pedir más de lo que hay se puede, porque quien aprueba decide cuánto surte; asignar no, porque se aparta en el momento.
 */
export default function FormularioMaterial({
  modo,
  token,
  actividad,
  onCerrar,
  onListo,
}: {
  modo: ModoRecurso;
  token: string;
  actividad?: ActividadFija | null;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const asigna = modo === "asignar";
  const t = useTrabajo({ modo, token, actividad });
  const hoy = useMemo(() => diaEnMexico(), []);
  const diaUtil = (dia: string | null | undefined) => {
    const d = diaPactado(dia);
    return d && d >= hoy ? d : hoy;
  };
  const [piezas, setPiezas] = useState<PiezaMaterial[]>([]);
  const [dia, setDia] = useState(() => diaUtil(actividad?.fecha));
  const [tocoDia, setTocoDia] = useState(false);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const buscar = useCallback(
    async (q: string): Promise<PiezaMaterial[]> =>
      (await buscarMaterial(q)).map((x) => ({
        id: x.productId,
        nombre: x.nombre,
        detalle: x.disponible > 0 ? `${conUnidad(x.disponible, x.unidad)} libres` : "Sin existencia libre",
        foto: x.imagenUrl,
        bloqueo: asigna && x.disponible <= 0 ? "Agotado" : null,
        unidad: x.unidad,
        disponible: x.disponible,
        cantidad: "",
      })),
    [asigna],
  );

  const problema = (p: PiezaMaterial): string | null => {
    if (!p.cantidad.trim()) return null;
    const n = cantidadDe(p.cantidad, p.unidad);
    if (n == null) return p.unidad === "m" ? "Escribe metros, ej. 12.5" : "Va por pieza completa";
    if (n <= 0) return "Tiene que ser más de cero";
    return asigna && n > p.disponible ? `Solo hay ${conUnidad(p.disponible, p.unidad)}` : null;
  };
  const mal = piezas.find((p) => problema(p));
  const vacia = piezas.find((p) => !p.cantidad.trim());
  const falta = t.faltaQuien ?? (!piezas.length ? "Elige el material." : mal ? `${mal.nombre}: ${problema(mal)!.toLowerCase()}.` : vacia ? `Escribe cuánto de ${vacia.nombre}.` : t.falta);
  const corta = asigna ? undefined : piezas.find((p) => (cantidadDe(p.cantidad, p.unidad) ?? 0) > p.disponible);

  const enviar = async () => {
    if (falta || guardando) return;
    setGuardando(true);
    setError(null);
    const cuerpo = {
      items: piezas.map((p) => ({ productId: p.id, cantidad: cantidadDe(p.cantidad, p.unidad)! })),
      ...t.destino,
      actividadId: t.actividadId ? Number(t.actividadId) : undefined,
      paraCuando: dia ? diaParaApi(dia) : undefined,
      nota: nota.trim() || undefined,
    };
    try {
      if (asigna) {
        await asignarMaterial({ ...cuerpo, usuarioId: Number(t.q.usuarioId) });
        toast.success(`Material apartado para ${t.q.persona?.nombre ?? "esa persona"}. Ya le avisamos.`);
      } else {
        await pedirMaterial(cuerpo);
        toast.success("Solicitud enviada. Te avisamos cuando contesten.");
      }
      onListo();
    } catch (e) {
      setError(formatApiError(e, asigna ? "No se pudo asignar el material" : "No se pudo enviar la solicitud"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title={asigna ? "Asignar material" : "Pedir material"}
      dirty={Boolean(piezas.length || nota || t.tocado) && !guardando}
      footer={
        <>
          {falta ? <span className={f.falta}>{falta}</span> : null}
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta)} onClick={() => void enviar()}>
            {asigna ? "Asignar" : "Enviar solicitud"}
          </Button>
        </>
      }
    >
      <div className={f.campos}>
        {error || t.q.error ? (
          <Alert tone="danger" role="alert">
            {error ?? t.q.error}
          </Alert>
        ) : null}
        <CampoAQuien t={t} disabled={guardando} />
        <ElegirPiezas
          etiqueta="Material"
          placeholder="Nombre o código"
          tipo="producto"
          elegidas={piezas}
          maximo={MAX_RENGLONES}
          buscar={buscar}
          onCambio={setPiezas}
          disabled={guardando}
          alAbrir
          extra={(p) => (
            <CampoCantidad
              nombre={p.nombre}
              unidad={p.unidad}
              valor={p.cantidad}
              mal={Boolean(problema(p))}
              disabled={guardando}
              onChange={(cantidad) => setPiezas((l) => l.map((x) => (x.id === p.id ? { ...x, cantidad } : x)))}
            />
          )}
        />
        {corta ? (
          <Alert tone="info" dense>
            {`De ${corta.nombre} hay ${conUnidad(corta.disponible, corta.unidad)}. Puedes pedirlo; quien aprueba decide cuánto se surte.`}
          </Alert>
        ) : null}
        <CamposTrabajo
          t={t}
          disabled={guardando}
          onActividad={(d) => {
            if (!tocoDia) setDia(diaUtil(d));
          }}
        />
        <Field label="Para cuándo">
          <DateInput
            value={dia}
            min={hoy}
            disabled={guardando}
            onChange={(e) => {
              setTocoDia(true);
              setDia(e.target.value);
            }}
          />
        </Field>
        <Field label="Nota" optional>
          <Textarea rows={2} value={nota} maxLength={500} disabled={guardando} onChange={(e) => setNota(e.target.value)} placeholder="Ej. entregar en dos cajas" />
        </Field>
      </div>
    </Modal>
  );
}
