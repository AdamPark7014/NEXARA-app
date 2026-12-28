"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Field, FieldGrid, Input, LinkButton, Select } from "@/components/base";
import ElegirActividad, { type ActividadElegida } from "@/components/asignar/ElegirActividad";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import Modal from "@/components/ui/Modal";
import ReceiptCapture from "@/components/finance/ReceiptCapture";
import { listarMisActividadesParaHerramienta } from "@/lib/almacen-api";
import { formatApiError } from "@/lib/erp-api";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import { patchViatico, postViatico, type ViaticoRespuesta } from "@/lib/viatics-api";
import { revisarCuadreReparto, type ParteForm } from "@/lib/viatics-display";
import { RepartoEditor } from "./_parts";
import CargoViatico, { cargoParaApi, cargoVacio, CasillaForaneo, esSoloForaneo, faltaDelCargo, useCatalogosDeCargo, type CargoForm } from "./CargoViatico";
import type { Viatico } from "./tipos";
import { folioViatico, pedirLista } from "./tipos";
import s from "./viatics.module.css";

type Errores = { concepto?: string; monto?: string; cargo?: string; actividad?: string; reparto?: string };
type Actividad = { id: number; anNumber?: string; titulo?: string };
type Vehiculo = { id: number; nombre?: string; placas?: string | null };

/**
 * Pedir un viático, o corregirlo mientras nadie lo firma. Primero lo que siempre hace falta (para qué, cuánto y a qué se
 * carga); lo demás está en «Más datos». El ticket no se pide aquí: se pide dinero para gastar y se comprueba después.
 */
export default function FormularioViatico({
  token,
  usuarioId,
  viatico,
  conCamara,
  onCerrar,
  onListo,
}: {
  token: string;
  usuarioId: number;
  /** El que se corrige; sin él, es una solicitud nueva. */
  viatico: Viatico | null;
  conCamara?: boolean;
  onCerrar: () => void;
  onListo: (guardado: ViaticoRespuesta) => void;
}) {
  const catalogos = useCatalogosDeCargo();
  const [concepto, setConcepto] = useState(viatico?.concepto ?? "");
  const [monto, setMonto] = useState(viatico?.montoSolicitado ? String(viatico.montoSolicitado) : "");
  const [categoria, setCategoria] = useState(viatico?.categoria || "ALIMENTACION");
  const [cargo, setCargo] = useState<CargoForm>(() => {
    const destino = viatico?.destino;
    if (destino !== "PROYECTO" && destino !== "SERVICIO" && destino !== "OPERATIVO") return cargoVacio();
    return {
      destino,
      proyectoId: viatico?.proyectoId ? String(viatico.proyectoId) : "",
      servicioClienteId: viatico?.servicioClienteId ? String(viatico.servicioClienteId) : "",
      foraneo: Boolean(viatico?.foraneo),
    };
  });
  const [elegidas, setElegidas] = useState<ActividadElegida[]>(() => (viatico?.actividad?.id ? [{ id: viatico.actividad.id, titulo: viatico.actividad.titulo ?? "", folio: viatico.actividad.anNumber ?? "" }] : []));
  const actividadId = elegidas[0]?.id ?? null;
  // La que trae corriendo viene puesta: casi siempre el gasto es de ese trabajo, y se puede cambiar. Sin poder leerla, la elige.
  const esNueva = !viatico;
  useEffect(() => {
    if (!esNueva) return;
    let vivo = true;
    listarMisActividadesParaHerramienta(token)
      .then((mias) => {
        const corriendo = mias.filter((a) => a.enCurso);
        if (vivo && corriendo.length === 1) setElegidas((ya) => (ya.length ? ya : [{ id: corriendo[0].id, titulo: corriendo[0].titulo, folio: corriendo[0].anNumber }]));
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [esNueva, token]);
  const [vehicleId, setVehicleId] = useState(viatico?.vehicleId ? String(viatico.vehicleId) : "");
  const [partes, setPartes] = useState<ParteForm[]>(() =>
    (viatico?.repartos ?? []).map((p) => ({ actividadId: String(p.actividadId), monto: Number(p.monto).toFixed(2), nota: p.nota ?? "" })),
  );
  const [archivo, setArchivo] = useState<File | null>(null);
  const [liga, setLiga] = useState(viatico?.comprobante ?? "");
  const deActividades = useListaDeApoyo(token, () => vaciaSinPermiso(pedirLista<Actividad>("activities", token)), "las actividades");
  const deVehiculos = useListaDeApoyo(token, () => vaciaSinPermiso(pedirLista<Vehiculo>("vehicles/inventory", token)), "los vehículos");
  const actividades = deActividades.lista;
  const vehiculos = deVehiculos.lista;
  const [errores, setErrores] = useState<Errores>({});
  const [falla, setFalla] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  /** Un viático de antes, ligado solo a un proyecto comercial, ya tiene a qué cargarse. */
  const conActividad = Boolean(actividadId) || partes.length > 0 || Boolean(viatico?.projectId);

  const guardar = async () => {
    if (guardando) return;
    const total = Number(monto);
    const nuevos: Errores = {};
    if (!concepto.trim()) nuevos.concepto = "Di para qué es el dinero.";
    if (!(total > 0)) nuevos.monto = "Captura el monto; tiene que ser mayor que cero.";
    // Lo que ya existía sin actividad se corrige sin exigirla (Adam, 28-12-2026: solo lo nuevo).
    if (!viatico && !actividadId) nuevos.actividad = "Elige la actividad a la que se carga. Si no está, solicítala.";
    const falta = viatico ? faltaDelCargo(cargo, conActividad) : null;
    if (falta) nuevos.cargo = `${falta[0].toUpperCase()}${falta.slice(1)}.`;
    const reparto = revisarCuadreReparto(partes, total);
    if (reparto) nuevos.reparto = reparto;
    setErrores(nuevos);
    setFalla(null);
    if (Object.keys(nuevos).length > 0) return;

    setGuardando(true);
    try {
      const campos = {
        motivo: concepto.trim(),
        montoSolicitado: total,
        categoria,
        comprobanteUrl: liga.trim() || undefined,
        actividadId,
        vehicleId: vehicleId ? Number(vehicleId) : null,
        // Con otra actividad ya no vale el proyecto que traía.
        ...(actividadId && actividadId !== viatico?.actividad?.id ? { foraneo: cargo.foraneo || esSoloForaneo(categoria, catalogos.rubros) } : cargoParaApi(cargo, categoria, catalogos.rubros)),
      };
      const partesApi = partes.map((p) => ({ actividadId: Number(p.actividadId), monto: Number(p.monto), nota: p.nota.trim() || null }));
      onListo(
        viatico
          ? // La lista vacía deshace un reparto anterior.
            await patchViatico(token, viatico.id, { ...campos, partes: partesApi }, archivo)
          : await postViatico(token, { ...campos, usuarioId, partes: partesApi.length ? partesApi : undefined }, archivo),
      );
    } catch (e) {
      setFalla(formatApiError(e, viatico ? "No se pudo guardar el viático" : "No se pudo enviar la solicitud"));
    } finally {
      setGuardando(false);
    }
  };

  const conMas = Boolean(viatico && (viatico.vehicleId || viatico.repartos?.length || viatico.comprobante));

  return (
    <Modal
      open
      onClose={onCerrar}
      title={viatico ? `Editar viático ${folioViatico(viatico.id)}` : "Solicitar viático"}
      maxWidth={560}
      dirty={!viatico && Boolean(concepto || monto || archivo)}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void guardar()} disabled={guardando} loading={guardando}>
            {guardando ? "Enviando…" : viatico ? "Guardar cambios" : "Enviar solicitud"}
          </Button>
        </>
      }
    >
      <FieldGrid>
        <Field label="Para qué" fullWidth error={errores.concepto}>
          <Input value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej. Comidas de la semana en obra" disabled={guardando} />
        </Field>
        <Field label="Rubro">
          <Select value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={guardando}>
            {catalogos.rubros.map((r) => (
              <option key={r.clave} value={r.clave}>
                {r.etiqueta}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Monto" hint="Pesos, con IVA." error={errores.monto}>
          <Input type="number" inputMode="decimal" min={0} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0.00" disabled={guardando} className={s.monto} />
        </Field>
        <ElegirActividad token={token} terminadas elegidas={elegidas} onChange={setElegidas} error={errores.actividad} disabled={guardando} />
        {/* De la actividad sale a qué se carga; solo uno de antes, sin ella, lo sigue diciendo aparte. */}
        {viatico && !actividadId ? <CargoViatico valor={cargo} onChange={setCargo} catalogos={catalogos} categoria={categoria} error={errores.cargo} disabled={guardando} /> : <CasillaForaneo valor={cargo.foraneo} onChange={(foraneo) => setCargo({ ...cargo, foraneo })} catalogos={catalogos} categoria={categoria} disabled={guardando} />}
        <details className={s.mas} open={conMas || Boolean(errores.reparto) || undefined}>
          <summary>Más datos: vehículo, reparto o un ticket que ya tengas</summary>
          <AvisoDeApoyo de={[deActividades, deVehiculos]} />
          <FieldGrid>
            <Field label="Vehículo" optional>
              <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} disabled={guardando}>
                <option value="">Sin vehículo</option>
                {vehiculos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre || `Vehículo ${v.id}`}
                    {v.placas ? ` · ${v.placas}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Repartir entre actividades" fullWidth optional hint="Si un mismo viaje cubrió varias. Las partes suman el monto de arriba." error={errores.reparto}>
              <RepartoEditor partes={partes} onChange={setPartes} total={Number(monto) || 0} disabled={guardando} actividades={actividades} />
            </Field>
            <div className={s.completo}>
              <ReceiptCapture file={archivo} onFile={setArchivo} label="Ticket" showCamera={conCamara} disabled={guardando} hint="Solo si ya gastaste. Si no, lo subes cuando te depositen." />
            </div>
            <Field label="Liga del comprobante" fullWidth optional>
              <Input value={liga} onChange={(e) => setLiga(e.target.value)} placeholder="https://…" disabled={guardando} />
            </Field>
          </FieldGrid>
        </details>
        {viatico?.contabilidadRef ? <div className={s.folioContable}>Folio contable: {viatico.contabilidadRef}</div> : null}
        {falla ? (
          <div className={s.completo}>
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void guardar()} disabled={guardando}>Reintentar</LinkButton>}>
              {falla}
            </Alert>
          </div>
        ) : null}
      </FieldGrid>
    </Modal>
  );
}
