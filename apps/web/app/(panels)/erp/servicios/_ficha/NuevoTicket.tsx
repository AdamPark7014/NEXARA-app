"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Alert, Button, Field, Input, Select, Selector, SkeletonRows, Textarea } from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import Cajon from "@/components/ui/Cajon";
import { useUser } from "@/components/UserContext";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import {
  CATEGORIAS,
  CATEGORIA_ETIQUETA,
  PRIORIDADES,
  PRIORIDAD_ETIQUETA,
  mensajeError,
  serviciosApi,
  type ClienteFicha,
  type ClienteFila,
} from "@/lib/servicios-api";
import { direccionDeSucursal } from "@/lib/servicios-tickets";
import s from "./ficha.module.css";

const VACIO = { sucursalId: "", titulo: "", descripcion: "", categoria: "", prioridad: "", atiendeId: "" };

/**
 * Levantar un ticket por el cliente (llamó o escribió). Con un solo cliente ya va elegido; el tipo y la prioridad los
 * decide el sistema si nadie los elige. Mismo orden y mismas palabras que en las apps.
 */
export default function NuevoTicket({
  clientes,
  clienteId: fijo,
  sucursalId,
  onCerrar,
  onCreado,
}: {
  clientes: ReadonlyArray<Pick<ClienteFila, "id" | "nombre">>;
  /** Desde la ficha de un cliente: ya se sabe de quién es. */
  clienteId?: number;
  /** Desde una sucursal: ya va elegida. */
  sucursalId?: number;
  onCerrar: () => void;
  onCreado: (t: { id: number; folio: string }) => void;
}) {
  const { token } = useUser();
  const forma = useId();
  const [clienteId, setClienteId] = useState(fijo ? String(fijo) : clientes.length === 1 ? String(clientes[0]!.id) : "");
  const [cliente, setCliente] = useState<ClienteFicha | null>(null);
  const dePersonas = useListaDeApoyo(
    token || null,
    async () => (await vaciaSinPermiso(serviciosApi.personas(token!))).filter((x) => x.atiende !== false),
    "las personas",
  );
  const personas = dePersonas.lista;
  const [f, setF] = useState(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setCliente(null);
    setF((x) => ({ ...x, sucursalId: sucursalId ? String(sucursalId) : "" }));
    if (!token || !clienteId) return;
    let vivo = true;
    serviciosApi
      .cliente(token, Number(clienteId))
      .then((c) => vivo && setCliente(c))
      .catch((e) => vivo && setError(mensajeError(e, "No se pudieron cargar sus sucursales")));
    return () => {
      vivo = false;
    };
  }, [token, clienteId, sucursalId]);

  const activas = cliente?.sucursales.filter((x) => x.activa) ?? [];
  const poner = (campo: keyof typeof VACIO) => ({ value: f[campo], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [campo]: e.target.value })) });

  const falta = !clienteId ? "Elige el cliente." : !f.titulo.trim() ? "Escribe qué pasa." : null;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      onCreado(
        await serviciosApi.crearTicket(token, {
          clienteId: Number(clienteId),
          sucursalId: f.sucursalId ? Number(f.sucursalId) : undefined,
          titulo: f.titulo,
          descripcion: f.descripcion,
          categoria: f.categoria || undefined,
          prioridad: f.prioridad || undefined,
          atiendeId: f.atiendeId ? Number(f.atiendeId) : undefined,
        }),
      );
    } catch (err) {
      setError(mensajeError(err, "No se pudo levantar el ticket"));
      setOcupado(false);
    }
  };

  return (
    <Cajon
      titulo="Nuevo ticket"
      subtitulo={cliente ? `${cliente.nombre} · saldrá con el folio ${cliente.prefijo}-${String(cliente.ultimoFolio + 1).padStart(4, "0")}` : "Para cuando el cliente llama o escribe"}
      onCerrar={onCerrar}
      pie={
        <>
          {falta && !ocupado ? <span className={s.falta}>{falta}</span> : null}
          <Button variant="ghost" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button type="submit" form={forma} variant="primary" loading={ocupado} disabled={Boolean(falta)}>
            Levantar ticket
          </Button>
        </>
      }
    >
      <form id={forma} className={s.campos} onSubmit={(e) => void guardar(e)}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {!fijo ? (
          <Field label="Cliente" required>
            <Select value={clienteId} onChange={(e) => setClienteId(e.target.value)} required>
              <option value="">Elige el cliente</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {clienteId && !cliente && !error ? <SkeletonRows rows={1} label="Cargando sus sucursales" /> : null}
        {activas.length ? (
          <Field label="Sucursal" optional>
            <Selector {...poner("sucursalId")}>
              <option value="">{activas.length > 10 ? "Busca por número o nombre" : "Elige la sucursal"}</option>
              {activas.map((x) => (
                <option key={x.id} value={x.id} title={direccionDeSucursal(x)}>
                  {x.clave ? `${x.clave} · ` : ""}
                  {x.nombre}
                </option>
              ))}
            </Selector>
          </Field>
        ) : null}
        <Field label="Qué pasa" required>
          <Input {...poner("titulo")} placeholder="Ej.: No enciende la terminal 2" maxLength={200} required />
        </Field>
        <Field label="Detalles" optional>
          <Textarea rows={3} {...poner("descripcion")} maxLength={4000} />
        </Field>
        <Field label="Tipo">
          <Select {...poner("categoria")}>
            <option value="">Que lo decida el sistema</option>
            {CATEGORIAS.map((k) => (
              <option key={k} value={k}>
                {CATEGORIA_ETIQUETA[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Prioridad">
          <Select {...poner("prioridad")}>
            <option value="">Que la decida el sistema</option>
            {PRIORIDADES.map((k) => (
              <option key={k} value={k}>
                {PRIORIDAD_ETIQUETA[k]}
              </option>
            ))}
          </Select>
        </Field>
        <AvisoDeApoyo de={[dePersonas]} style={{ marginBottom: 0 }} />
        <Field label="Quién lo atiende">
          <Select {...poner("atiendeId")}>
            <option value="">Sin asignar</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Cajon>
  );
}
