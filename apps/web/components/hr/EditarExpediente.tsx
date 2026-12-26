"use client";

import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import { Selector, SelectorFecha } from "@/components/base";
import InlineAlert from "@/components/ui/InlineAlert";
import Modal from "@/components/ui/Modal";
import { FormField, FormGrid } from "@/components/ui/FormField";
import { toast } from "@/components/Toast";
import BotonArchivoRh from "@/components/hr/BotonArchivoRh";
import { formatApiError } from "@/lib/erp-api";
import {
  CAMBIOS_RH,
  DATOS_RH,
  DOCUMENTOS_RH,
  cambiosDeDatos,
  datosIniciales,
  faltaCambio,
  valorDeCambio,
  type TipoCambioRh,
} from "@/lib/expediente-rh";
import { agregarDocumentoRh, guardarPerfilLaboral, guardarSensibles, listarPersonalRh, solicitarCambioRh } from "@/lib/hr-expediente-api";

const inp: React.CSSProperties = {
  width: "100%", minHeight: "var(--ui-control-h)", padding: "7px 12px", borderRadius: 8,
  border: "1px solid var(--border)", background: "var(--surface)",
  color: "var(--foreground)", boxSizing: "border-box",
};

type Hoja = { token: string; userId: number; onCerrar: () => void; onHecho: () => void | Promise<void> };

/** Guardar, sin cerrar ni perder lo escrito si falla. */
function useGuardar(falla: string) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardar = async (accion: () => Promise<void>) => {
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await accion();
    } catch (e) {
      setError(formatApiError(e, falla));
    } finally {
      setGuardando(false);
    }
  };
  return { guardando, error, setError, guardar };
}

function Pie({ onCerrar, onGuardar, texto, guardando, falta }: { onCerrar: () => void; onGuardar: () => void; texto: string; guardando: boolean; falta: boolean }) {
  return <>
    <Button variant="ghost" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
    <Button variant="primary" onClick={onGuardar} loading={guardando} disabled={falta}>{texto}</Button>
  </>;
}

/** Datos personales y fin de contrato: se guardan al momento. */
export function HojaDatos({ token, userId, sensibles, contratoVenceAt, onCerrar, onHecho }: Hoja & { sensibles: Record<string, unknown> | null; contratoVenceAt?: string | null }) {
  const [antes] = useState(() => datosIniciales(sensibles));
  const [datos, setDatos] = useState(antes);
  const finAntes = (contratoVenceAt ?? "").slice(0, 10);
  const [fin, setFin] = useState(finAntes);
  const { guardando, error, guardar } = useGuardar("No se pudieron guardar los datos.");
  const cambios = cambiosDeDatos(antes, datos);
  const hayDatos = Object.keys(cambios).length > 0;
  const hayCambios = hayDatos || fin !== finAntes;

  const enviar = () => guardar(async () => {
    if (hayDatos) await guardarSensibles(token, userId, cambios);
    if (fin !== finAntes) await guardarPerfilLaboral(token, userId, { contratoVenceAt: fin });
    toast.success("Datos guardados.");
    await onHecho();
  });

  return (
    <Modal open onClose={onCerrar} dirty={hayCambios && !guardando} size="lg" title="Editar datos personales"
      footer={<Pie onCerrar={onCerrar} onGuardar={() => void enviar()} texto="Guardar" guardando={guardando} falta={!hayCambios} />}>
      {error && <InlineAlert variant="danger" message={error} style={{ marginBottom: 12 }} />}
      <FormGrid>
        {DATOS_RH.map(({ clave, etiqueta, largo, tipo }) => (
          <FormField key={clave} label={etiqueta} hint={clave === "clabe" ? "18 dígitos. El banco se detecta solo." : undefined}>
            <input
              style={inp}
              type={tipo === "date" || tipo === "email" || tipo === "tel" ? tipo : "text"}
              inputMode={tipo === "numeric" ? "numeric" : undefined}
              maxLength={largo}
              value={datos[clave]}
              aria-label={etiqueta}
              onChange={(e) => setDatos((d) => ({ ...d, [clave]: e.target.value }))}
            />
          </FormField>
        ))}
        <FormField label="Fin de contrato" hint="Vacío si es por tiempo indeterminado.">
          <SelectorFecha value={fin} aria-label="Fin de contrato" onChange={(e) => setFin(e.target.value)} />
        </FormField>
      </FormGrid>
    </Modal>
  );
}

/** Sueldo, puesto o jefe: lo aprueba dirección. Si lo captura dirección, se aplica al momento. */
export function HojaCambio({ token, userId, onCerrar, onHecho }: Hoja) {
  const [tipo, setTipo] = useState<TipoCambioRh>("AJUSTE_SUELDO");
  const [valor, setValor] = useState("");
  const [comentario, setComentario] = useState("");
  const [personas, setPersonas] = useState<{ id: number; nombre?: string }[] | null>(null);
  const { guardando, error, setError, guardar } = useGuardar("No se pudo enviar el cambio.");
  const falta = faltaCambio(tipo, valor);

  useEffect(() => {
    if (tipo !== "CAMBIO_JEFE" || personas) return;
    let vigente = true;
    listarPersonalRh(token)
      .then((lista) => {
        if (vigente) setPersonas(lista.filter((p) => p.isActive !== false && p.id !== userId).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es")));
      })
      .catch((e) => { if (vigente) setError(formatApiError(e, "No se pudo cargar al personal.")); });
    return () => { vigente = false; };
  }, [tipo, personas, token, userId, setError]);

  const enviar = () => guardar(async () => {
    const r = await solicitarCambioRh(token, { userId, tipo, valor: valorDeCambio(tipo, valor), comentario: comentario.trim() || undefined });
    toast.success(r?.estado === "APROBADA" ? "Cambio aplicado." : "Enviado a dirección.");
    await onHecho();
  });

  return (
    <Modal open onClose={onCerrar} dirty={Boolean(valor.trim()) && !guardando} title="Cambiar sueldo, puesto o jefe" description="Dirección lo aprueba. Mientras tanto sigue lo que ya tenía."
      footer={<Pie onCerrar={onCerrar} onGuardar={() => void enviar()} texto="Enviar" guardando={guardando} falta={Boolean(falta)} />}>
      {error && <InlineAlert variant="danger" message={error} style={{ marginBottom: 12 }} />}
      <FormGrid>
        <FormField label="Qué cambia" fullWidth>
          <Selector value={tipo} aria-label="Qué cambia" onChange={(e) => { setTipo(e.target.value as TipoCambioRh); setValor(""); }}>
            {CAMBIOS_RH.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}
          </Selector>
        </FormField>
        <FormField label={tipo === "CAMBIO_JEFE" ? "Nuevo jefe" : tipo === "CAMBIO_PUESTO" ? "Puesto nuevo" : "Sueldo semanal nuevo"} fullWidth>
          {tipo === "CAMBIO_JEFE" ? (
            <Selector value={valor} aria-label="Nuevo jefe" onChange={(e) => setValor(e.target.value)}>
              <option value="">{personas ? "Elige a la persona" : "Cargando…"}</option>
              {personas?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          ) : (
            <input style={inp} value={valor} aria-label={tipo === "CAMBIO_PUESTO" ? "Puesto nuevo" : "Sueldo semanal nuevo"}
              inputMode={tipo === "AJUSTE_SUELDO" ? "decimal" : undefined} onChange={(e) => setValor(e.target.value)} />
          )}
        </FormField>
        <FormField label="Comentario" optional fullWidth>
          <textarea style={inp} rows={2} value={comentario} aria-label="Comentario" onChange={(e) => setComentario(e.target.value)} />
        </FormField>
      </FormGrid>
    </Modal>
  );
}

/** Foto o PDF del documento, con su vencimiento si lo tiene. */
export function HojaDocumento({ token, userId, onCerrar, onHecho }: Hoja) {
  const [tipo, setTipo] = useState("INE");
  const [vence, setVence] = useState("");
  const [archivoUrl, setArchivoUrl] = useState("");
  const { guardando, error, setError, guardar } = useGuardar("No se pudo guardar el documento.");

  const enviar = () => guardar(async () => {
    await agregarDocumentoRh(token, { userId, tipo, archivoUrl, expiresAt: vence || undefined });
    toast.success("Documento guardado.");
    await onHecho();
  });

  return (
    <Modal open onClose={onCerrar} dirty={Boolean(archivoUrl) && !guardando} title="Agregar documento"
      footer={<Pie onCerrar={onCerrar} onGuardar={() => void enviar()} texto="Guardar" guardando={guardando} falta={!archivoUrl} />}>
      {error && <InlineAlert variant="danger" message={error} style={{ marginBottom: 12 }} />}
      <FormGrid>
        <FormField label="Documento" fullWidth>
          <Selector value={tipo} aria-label="Documento" onChange={(e) => setTipo(e.target.value)}>
            {Object.entries(DOCUMENTOS_RH).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
          </Selector>
        </FormField>
        <FormField label="Archivo" hint={archivoUrl ? "Archivo listo. Puedes cambiarlo." : "Foto o PDF, hasta 15 MB."}>
          <BotonArchivoRh token={token} disabled={guardando} onError={setError} onListo={(url) => { setError(null); setArchivoUrl(url); }}>
            {archivoUrl ? "Cambiar archivo" : "Elegir foto o PDF"}
          </BotonArchivoRh>
        </FormField>
        <FormField label="Vence" optional hint="Avisamos 30 días antes.">
          <SelectorFecha value={vence} aria-label="Vence" onChange={(e) => setVence(e.target.value)} />
        </FormField>
      </FormGrid>
    </Modal>
  );
}
