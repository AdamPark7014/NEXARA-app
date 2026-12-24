"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, DateInput, Field, Select, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { solicitarBaja, type MotivoBaja } from "@/lib/delegated-users-api";
import { formatApiError } from "@/lib/erp-api";
import { cargarPersonal, hoyMx, type PersonaRh } from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

export const MOTIVO_BAJA: Record<MotivoBaja, string> = {
  RENUNCIA: "Renuncia",
  ABANDONO: "Abandono",
  DESPIDO: "Despido",
  FIN_CONTRATO: "Fin de contrato",
  OTRO: "Otro motivo",
};

/** Recursos Humanos pide la baja; la que registra Dirección ya queda autorizada. */
export default function FormBaja({ token, autoriza, onCerrar, onListo }: { token: string; autoriza: boolean; onCerrar: () => void; onListo: () => void }) {
  const { user } = useUser();
  const [personas, setPersonas] = useState<PersonaRh[] | null>(null);
  const [userId, setUserId] = useState("");
  const [motivo, setMotivo] = useState<MotivoBaja>("RENUNCIA");
  const [fecha, setFecha] = useState(hoyMx());
  const [comentario, setComentario] = useState("");
  const [yaAutorizada, setYaAutorizada] = useState(false);
  const [justificacion, setJustificacion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    cargarPersonal(token)
      .then((p) => vivo && setPersonas(p.filter((x) => x.id !== Number(user?.id))))
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo cargar la lista de personas.")));
    return () => {
      vivo = false;
    };
  }, [token, user?.id]);

  const nombre = personas?.find((p) => String(p.id) === userId)?.nombre ?? "";
  const inmediata = autoriza || yaAutorizada;
  const falta = !userId ? "Falta la persona" : yaAutorizada && justificacion.trim().length < 10 ? "Falta cómo la autorizó" : null;
  const guardar = async () => {
    if (guardando || falta) return;
    setGuardando(true);
    setError(null);
    try {
      await solicitarBaja(token, {
        userId: Number(userId),
        motivo,
        fechaBaja: fecha,
        comentario: comentario.trim() || undefined,
        yaAutorizadoPorDireccion: yaAutorizada,
        justificacion: yaAutorizada ? justificacion.trim() : undefined,
      });
      toast.success(inmediata ? `La baja de ${nombre} quedó aplicada.` : `La baja de ${nombre} ya está con Dirección.`);
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo registrar la baja."));
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo="Registrar baja"
      subtitulo={inmediata ? "Su cuenta se cierra al guardar" : "Su cuenta sigue activa hasta que Dirección la autorice"}
      onCerrar={onCerrar}
      pie={
        <>
          <span className={s.pista}>{falta}</span>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta)} onClick={() => void guardar()}>
            {inmediata ? "Dar de baja" : "Mandar a Dirección"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field label="Persona" required>
        <Select value={userId} disabled={!personas} onChange={(e) => setUserId(e.target.value)}>
          <option value="">{personas ? "Elige…" : "Cargando…"}</option>
          {(personas ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </Select>
      </Field>
      <div className={s.dosCampos}>
        <Field label="Motivo" required>
          <Select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoBaja)}>
            {Object.entries(MOTIVO_BAJA).map(([clave, nombre]) => (
              <option key={clave} value={clave}>
                {nombre}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Último día" required>
          <DateInput value={fecha} onChange={(e) => setFecha(e.target.value || hoyMx())} />
        </Field>
      </div>
      <Field label="Comentario" optional>
        <Textarea rows={3} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </Field>
      {autoriza ? null : (
        <Checkbox
          checked={yaAutorizada}
          onChange={(e) => setYaAutorizada(e.target.checked)}
          label="Dirección ya la autorizó: se aplica ahora y queda por confirmar"
        />
      )}
      {yaAutorizada ? (
        <Field label="Cómo la autorizó" required hint="Quién y cuándo te lo dijo. Mínimo 10 letras.">
          <Textarea rows={2} maxLength={500} value={justificacion} onChange={(e) => setJustificacion(e.target.value)} />
        </Field>
      ) : null}
    </Cajon>
  );
}
