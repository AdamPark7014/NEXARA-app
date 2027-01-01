"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Field, FilterChip, Select } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { mandarCotizacion, NOMBRE_DESTINO_COTIZACION, rutaDelDestino, type DestinoCotizacion } from "@/lib/cotizacion-destino-api";
import { opcionesDocumento, opcionesServicio, type OpcionesDocumento, type OpcionesServicio } from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import Dialogo from "../_editor/Dialogo";

const DESTINOS: DestinoCotizacion[] = ["PROYECTO", "SERVICIO", "OPERATIVO"];

/** «Su propio cliente»: todavía no está entre los clientes finales y se da de alta al mandarla. */
const SU_CLIENTE = 0;

const llano = (x: string) => x.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim().replace(/\s+/g, " ");

/**
 * «Mandar a…»: Cotizaciones es solo para borradores. Al mandarla, la cotización sale de la lista y queda
 * dentro de su proyecto, de su cliente de servicio o de su cliente final.
 */
export default function MandarA({ id, folio, inicial, cliente, paraEnviar = false, onCerrar, onMandada }: { id: number; folio: string; /** Su sección: de ahí sale el destino ya elegido. */ inicial?: string | null; /** Cómo se llama su cliente: si está en la lista, va elegido. */ cliente?: Array<string | null | undefined>; /** Es el paso antes de enviarla por correo. */ paraEnviar?: boolean; onCerrar: () => void; onMandada: (ruta: string) => void }) {
  const { token } = useUser();
  const [destino, setDestino] = useState<DestinoCotizacion>(DESTINOS.find((d) => d === inicial) ?? "PROYECTO");
  /** undefined: todavía no toca la lista. */
  const [tocada, setTocada] = useState<number | null | undefined>(undefined);
  const [opciones, setOpciones] = useState<OpcionesDocumento | null>(null);
  const [servicios, setServicios] = useState<OpcionesServicio | null | undefined>(undefined);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    opcionesDocumento(token)
      .then(setOpciones)
      .catch((e) => setError(formatApiError(e, "No se pudieron cargar los proyectos")));
    void opcionesServicio(token).then(setServicios);
  }, [token]);

  const dados: Array<{ id: number; texto: string }> =
    destino === "PROYECTO"
      ? (opciones?.proyectos ?? []).map((p) => ({ id: p.id, texto: `${p.titulo}${p.cliente ? ` · ${p.cliente}` : ""}${p.terminado ? " (terminado)" : ""}` }))
      : destino === "OPERATIVO"
        ? (opciones?.clientesFinales ?? []).map((c) => ({ id: c.id, texto: c.nombre }))
        : (servicios?.clientes ?? []).map((c) => ({ id: c.id, texto: c.nombre }));

  // El cliente de la cotización ya está puesto: no se vuelve a preguntar. Los proyectos sí: puede tener varios.
  const nombres = (cliente ?? []).map((n) => llano(n ?? "")).filter(Boolean);
  const iguales = destino === "PROYECTO" ? [] : dados.filter((o) => nombres.includes(llano(o.texto)));
  const propio = (cliente ?? []).map((n) => n?.trim()).find(Boolean);
  // Ya se le lleva un proyecto o servicio: no es nuevo, pero va elegido igual: «Cliente final» ya lo dijo su sección o la persona.
  const conocido = [...(opciones?.proyectos ?? []).map((p) => p.cliente), ...(servicios?.clientes ?? []).map((c) => c.nombre)].some((n) => nombres.includes(llano(n ?? "")));
  const suyo = destino === "OPERATIVO" && opciones && servicios !== undefined && propio && !iguales.length ? { id: SU_CLIENTE, texto: conocido ? propio : `${propio} (nuevo)` } : null;
  const lista = suyo ? [suyo, ...dados] : dados;
  const eleccion = tocada !== undefined ? tocada : iguales.length === 1 ? iguales[0]!.id : (suyo?.id ?? null);

  const rotulo = destino === "PROYECTO" ? "Proyecto" : destino === "OPERATIVO" ? "Cliente final" : "Cliente de servicio";

  const mandar = async () => {
    if (!token || eleccion === null) return;
    setOcupado(true);
    setError(null);
    const d = {
      destino,
      proyectoId: destino === "PROYECTO" ? eleccion : null,
      servicioClienteId: destino === "SERVICIO" ? eleccion : null,
      clienteFinalId: destino === "OPERATIVO" && eleccion !== SU_CLIENTE ? eleccion : null,
      ...(eleccion === SU_CLIENTE ? { suCliente: true } : {}),
    };
    try {
      const r = await mandarCotizacion(token, id, d);
      const nombre = eleccion === SU_CLIENTE ? propio : lista.find((o) => o.id === eleccion)?.texto ?? NOMBRE_DESTINO_COTIZACION[destino];
      toast.success(`${folio} quedó en ${nombre}.`);
      onMandada(rutaDelDestino({ ...d, clienteFinalId: d.clienteFinalId ?? r.clienteFinalId }));
    } catch (e) {
      setError(formatApiError(e, "No se pudo mandar la cotización"));
      setOcupado(false);
    }
  };

  return (
    <Dialogo
      titulo={paraEnviar ? "Antes de enviarla, ¿para qué es?" : "Mandar la cotización"}
      onCerrar={onCerrar}
      ocupado={ocupado}
      pie={
        <>
          <Button onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button variant="primary" loading={ocupado} disabled={eleccion === null || ocupado} onClick={() => void mandar()}>
            {paraEnviar ? "Seguir" : "Mandar"}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, color: "var(--ui-fg-2)" }}>
        Queda dentro de su destino y se sigue viendo en Cotizaciones. Si te equivocas, se regresa desde ahí.
      </p>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <div role="group" aria-label="A dónde va" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {DESTINOS.map((d) => (
          <FilterChip
            key={d}
            active={destino === d}
            disabled={d === "SERVICIO" && servicios === null}
            title={d === "SERVICIO" && servicios === null ? "Servicios todavía no está disponible" : undefined}
            onClick={() => {
              setDestino(d);
              setTocada(undefined);
            }}
          >
            {NOMBRE_DESTINO_COTIZACION[d]}
          </FilterChip>
        ))}
      </div>
      <Field label={rotulo} required hint={destino === "OPERATIVO" && opciones && !lista.length ? "Da de alta al cliente en Operativo." : undefined}>
        <Select value={eleccion ?? ""} onChange={(e) => setTocada(e.target.value === "" ? null : Number(e.target.value))}>
          <option value="">{opciones ? `Elige ${rotulo.toLowerCase()}` : "Cargando…"}</option>
          {lista.map((o) => (
            <option key={o.id} value={o.id}>
              {o.texto}
            </option>
          ))}
        </Select>
      </Field>
    </Dialogo>
  );
}
