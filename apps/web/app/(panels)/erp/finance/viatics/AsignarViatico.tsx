"use client";

import { useEffect, useMemo, useState } from "react";
import { avisoDeshacer } from "@/components/AvisoDeshacer";
import type { ActividadFija } from "@/components/asignar/ParaQuien";
import { Alert, Button, DateInput, Field, FieldGrid, Input, LinkButton, Select, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { deshacerAlta } from "@/lib/deshacer-api";
import { errorSeguidoDe, formatApiError } from "@/lib/erp-api";
import { assignViaticoLote } from "@/lib/viatics-api";
import { centavosViatico as centavos, pesosViatico as dinero } from "@/lib/viatics-display";
import { SelectorMultiple } from "./_parts";
import CargoViatico, { cargoParaApi, cargoVacio, faltaDelCargo, useCatalogosDeCargo, type CargoForm } from "./CargoViatico";
import { pedirLista } from "./tipos";
import s from "./viatics.module.css";

type Persona = { id: number; nombre: string; email?: string; puesto?: string };
type Actividad = { id: number; anNumber?: string; titulo?: string };
type Vehiculo = { id: number; nombre?: string; placas?: string | null };

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const fechaCampo = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Lunes a domingo de la semana en curso, en hora local: a las 18:00 de un domingo en México el UTC ya es lunes. */
function semanaEnCurso(hoy: Date = new Date()): { desde: string; hasta: string } {
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  return { desde: fechaCampo(lunes), hasta: fechaCampo(domingo) };
}

/**
 * Asignar un viático a una persona o a toda la cuadrilla en una sola captura. El monto es por persona y el resumen lo
 * multiplica antes de confirmar: el error caro es capturar el total creyendo que es por cabeza. Con `actividad` se abre
 * desde ese trabajo: ya trae a su responsable y no se pregunta a qué se carga.
 */
export default function AsignarViatico({
  token,
  actividad,
  onCerrar,
  onListo,
}: {
  token: string;
  actividad?: ActividadFija | null;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const catalogos = useCatalogosDeCargo();
  const [usuarioIds, setUsuarioIds] = useState<number[]>(() => (actividad?.responsableId ? [actividad.responsableId] : []));
  const [actividadIds, setActividadIds] = useState<number[]>(() => (actividad ? [actividad.id] : []));
  const [cargo, setCargo] = useState<CargoForm>(cargoVacio);
  const [categoria, setCategoria] = useState("ALIMENTACION");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [actividades, setActividades] = useState<Actividad[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [avisoCatalogo, setAvisoCatalogo] = useState<string | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    // Si falla un catálogo se puede seguir con lo que sí cargó.
    void Promise.allSettled([
      pedirLista<Persona>("users/assignable", token),
      // Desde una actividad ya se sabe cuál es: no hace falta la lista.
      actividad ? Promise.resolve<Actividad[]>([]) : pedirLista<Actividad>("activities", token),
      pedirLista<Vehiculo>("vehicles/inventory", token),
    ]).then(([gente, actos, autos]) => {
      if (!vivo) return;
      const fallos: string[] = [];
      if (gente.status === "fulfilled") setPersonas(gente.value.map((u) => ({ ...u, nombre: u.nombre || `Persona #${u.id}` })));
      else fallos.push(formatApiError(gente.reason, "no se pudo cargar la lista de personas"));
      if (actos.status === "fulfilled") setActividades(actos.value);
      else fallos.push(formatApiError(actos.reason, "no se pudo cargar la lista de actividades"));
      if (autos.status === "fulfilled") setVehiculos(autos.value);
      setAvisoCatalogo(fallos.length ? fallos.join(" · ") : null);
      setCargando(false);
    });
    return () => {
      vivo = false;
    };
  }, [token, actividad]);

  const cuenta = useMemo(() => {
    const porPersona = centavos(monto);
    const faltan: string[] = [];
    if (usuarioIds.length === 0) faltan.push("elige al menos un beneficiario");
    if (porPersona <= 0) faltan.push("captura el monto por persona");
    const falta = faltaDelCargo(cargo, actividadIds.length > 0);
    if (falta) faltan.push(falta);
    return {
      porPersona,
      total: porPersona * usuarioIds.length,
      cobertura: actividadIds.length > 1 ? `, repartido entre ${actividadIds.length} actividades` : actividadIds.length === 1 ? ", sobre 1 actividad" : "",
      faltan,
      listo: faltan.length === 0,
    };
  }, [usuarioIds, actividadIds, cargo, monto]);

  const guardar = async () => {
    if (guardando) return;
    if (!cuenta.listo) {
      setFalla(`Antes de asignar: ${cuenta.faltan.join("; ")}.`);
      return;
    }
    setGuardando(true);
    setFalla(null);
    try {
      const res = await assignViaticoLote(token, {
        usuarioIds,
        actividadIds: actividadIds.length > 0 ? actividadIds : undefined,
        vehicleId: vehicleId ? Number(vehicleId) : null,
        categoria,
        montoPorPersona: Number(monto),
        motivo: motivo.trim() || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
        ...cargoParaApi(cargo, categoria, catalogos.rubros),
      });
      // Las cifras del aviso son las que guardó el servidor.
      const creados = res?.creados ?? usuarioIds.length;
      const resumen = `${plural(creados, "viático asignado", "viáticos asignados")} · ${dinero(res ? centavos(res.montoTotal) : cuenta.total)} en total`;
      const viaticos = (res?.viaticos ?? []) as Array<{ id?: unknown; estatus?: string } | null>;
      const ids = viaticos.map((v) => Number(v?.id)).filter((id) => Number.isInteger(id) && id > 0);
      // Lo que asigna dirección ya sale autorizado; lo de la gestora espera sus firmas.
      const autorizado = viaticos.length > 0 && viaticos.every((v) => v?.estatus === "Aprobado");
      if (ids.length > 0) {
        avisoDeshacer({ mensaje: resumen, detalle: autorizado ? "Ya va autorizado, falta depositarlo" : "Les avisamos en unos segundos", deshacer: () => deshacerAlta(token, "viatico", ids), alDeshacer: onListo });
      } else {
        toast.success(resumen);
      }
      onListo();
      onCerrar();
    } catch (e) {
      setFalla(formatApiError(e, "No se pudieron asignar los viáticos"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title="Asignar viático"
      maxWidth={640}
      dirty={(!actividad && usuarioIds.length > 0) || Boolean(monto || motivo)}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void guardar()} disabled={guardando || !cuenta.listo} loading={guardando}>
            {guardando ? "Asignando…" : cuenta.listo ? `Confirmar ${dinero(cuenta.total)}` : "Confirmar asignación"}
          </Button>
        </>
      }
    >
      <FieldGrid>
        {avisoCatalogo ? (
          <div className={s.completo}>
            <Alert tone="warning" role="alert" onDismiss={() => setAvisoCatalogo(null)}>
              {errorSeguidoDe(avisoCatalogo, "Puedes seguir con lo que sí cargó.")}
            </Alert>
          </div>
        ) : null}
        <Field label="A quién" fullWidth hint={cargando ? "Cargando el equipo…" : "Cada persona recibe su propio viático por el monto de abajo."}>
          <SelectorMultiple
            opciones={personas}
            elegidos={usuarioIds}
            onChange={setUsuarioIds}
            textoDe={(p) => p.nombre}
            detalleDe={(p) => p.puesto || p.email || null}
            placeholder={actividad ? "Agregar a alguien más…" : "Buscar por nombre, puesto o correo…"}
            plegada={Boolean(actividad)}
            etiqueta="beneficiarios"
            vacio="No hay personas a las que puedas asignarles un viático."
            disabled={guardando}
          />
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
        <Field label="Monto por persona" hint="Lo que recibe cada quien, no el total.">
          <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0.00" disabled={guardando} className={s.monto} />
        </Field>
        {actividad ? (
          <Field label="Actividad" fullWidth>
            <Select value={String(actividad.id)} disabled onChange={() => undefined}>
              <option value={actividad.id}>{[actividad.titulo, actividad.folio].filter(Boolean).join(" · ")}</option>
            </Select>
          </Field>
        ) : (
          <CargoViatico valor={cargo} onChange={setCargo} catalogos={catalogos} categoria={categoria} disabled={guardando} />
        )}
        <Field label="Para qué" fullWidth optional>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} disabled={guardando} placeholder="Ej. Gasolina y casetas de la ruta Puebla–Tehuacán" />
        </Field>
        <details className={s.mas}>
          <summary>{actividad ? "Más datos: periodo y vehículo" : "Más datos: actividades, periodo y vehículo"}</summary>
          <FieldGrid>
            {actividad ? null : (
              <Field label="Actividades que cubre" fullWidth optional hint="Con varias, el costo de cada persona se reparte en partes iguales.">
                <SelectorMultiple
                  opciones={actividades}
                  elegidos={actividadIds}
                  onChange={setActividadIds}
                  textoDe={(a) => a.anNumber || `Act-${a.id}`}
                  detalleDe={(a) => a.titulo || null}
                  placeholder="Buscar por folio o título…"
                  etiqueta="actividades"
                  vacio="No hay actividades a la vista para ligar el viático."
                  disabled={guardando}
                />
              </Field>
            )}
            <Field label="Periodo que cubre" fullWidth optional>
              <div className={s.periodoFechas}>
                <DateInput aria-label="Desde" value={desde} onChange={(e) => setDesde(e.target.value)} disabled={guardando} className={s.fechaCampo} />
                <DateInput aria-label="Hasta" value={hasta} onChange={(e) => setHasta(e.target.value)} disabled={guardando} className={s.fechaCampo} />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={guardando}
                  onClick={() => {
                    const semana = semanaEnCurso();
                    setDesde(semana.desde);
                    setHasta(semana.hasta);
                  }}
                >
                  Esta semana
                </Button>
              </div>
            </Field>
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
          </FieldGrid>
        </details>
        <div className={`${s.completo} ${s.resumen}`}>
          <span className={s.etiqueta}>Lo que se va a crear</span>
          <p className={s.frase} role="status" aria-live="polite">
            {plural(usuarioIds.length, "persona", "personas")} × {dinero(cuenta.porPersona)} = <strong>{dinero(cuenta.total)}</strong>
            {cuenta.cobertura}
          </p>
          {cuenta.listo ? null : (
            <div className={s.nota}>
              <Alert dense icon={null} tone="warning">
                {`Para poder asignar: ${cuenta.faltan.join("; ")}.`}
              </Alert>
            </div>
          )}
        </div>
        {falla ? (
          <div className={s.completo}>
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void guardar()} disabled={guardando || !cuenta.listo}>Reintentar</LinkButton>}>
              {falla}
            </Alert>
          </div>
        ) : null}
      </FieldGrid>
    </Modal>
  );
}
