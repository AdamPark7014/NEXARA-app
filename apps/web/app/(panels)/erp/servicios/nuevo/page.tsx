"use client";

/** Alta de cliente de servicio: nombre, prefijo del folio, encargado y contacto. Las sucursales y el acceso van en su ficha. */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Field, FieldGrid, FormPage, FormSection, Input, Select } from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { useUser } from "@/components/UserContext";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { mensajeError, serviciosApi } from "@/lib/servicios-api";
import { vaciaSinPermiso } from "@/lib/sin-permiso";

const sugerirPrefijo = (nombre: string) => {
  const p = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\b([A-Z])\.(?=[A-Z]\.)/g, "$1")
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((x) => x.length > 1 && !["DE", "DEL", "LA", "LAS", "LOS", "EL", "SA", "CV", "SC"].includes(x));
  if (!p.length) return "";
  if (p.length === 1) return p[0].slice(0, 3);
  if (p.length === 2) return (p[0][0] + p[1].slice(0, 2)).slice(0, 5);
  return p.slice(0, 4).map((x) => x[0]).join("");
};

export default function NuevoClienteServicio() {
  const router = useRouter();
  const { token, user } = useUser();
  const dePersonas = useListaDeApoyo(token || null, () => vaciaSinPermiso(serviciosApi.personas(token!)), "las personas");
  const personas = dePersonas.lista;
  const [f, setF] = useState({ nombre: "", prefijo: "", encargadoId: "", razonSocial: "", rfc: "", contactoNombre: "", contactoCorreo: "", contactoTelefono: "" });
  const [prefijoTocado, setPrefijoTocado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (user?.id && !f.encargadoId) setF((x) => ({ ...x, encargadoId: String(user.id) }));
  }, [user?.id, f.encargadoId]);

  const prefijo = prefijoTocado ? f.prefijo : sugerirPrefijo(f.nombre);
  const ejemplo = useMemo(() => (prefijo ? `${prefijo}-0001` : "—"), [prefijo]);
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    if (!f.nombre.trim()) return setError("Escribe el nombre del cliente.");
    setGuardando(true);
    setError(null);
    try {
      const r = await serviciosApi.crearCliente(token, { ...f, prefijo, encargadoId: f.encargadoId ? Number(f.encargadoId) : undefined });
      router.replace(`/erp/servicios/${r.id}`);
    } catch (err) {
      setError(mensajeError(err, "No se pudo dar de alta"));
      setGuardando(false);
    }
  }

  return (
    <FormPage
      title="Nuevo cliente de servicio"
      back={{ href: "/erp/servicios", label: "Servicios" }}
      error={error}
      onSubmit={guardar}
      cancelHref="/erp/servicios"
      submitLabel="Dar de alta"
      loading={guardando}
    >
      <FormSection title="Cliente" step={1}>
        <AvisoDeApoyo de={[dePersonas]} />
        <FieldGrid columns={2}>
          <Field label="Nombre" required>
            <Input value={f.nombre} onChange={cambiar("nombre")} placeholder="Ej. Hotel Las Palmas" autoFocus maxLength={160} />
          </Field>
          <Field label="Prefijo del folio" hint={`Sus tickets saldrán como ${ejemplo}`}>
            <Input
              value={prefijo}
              onChange={(e) => {
                setPrefijoTocado(true);
                setF((x) => ({ ...x, prefijo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) }));
              }}
              maxLength={6}
            />
          </Field>
          <Field label="Encargado en Nexara">
            <Select value={f.encargadoId} onChange={cambiar("encargadoId")}>
              <option value="">Sin encargado</option>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="RFC" optional>
            <Input value={f.rfc} onChange={cambiar("rfc")} maxLength={13} />
          </Field>
          <Field label="Razón social" optional fullWidth>
            <Input value={f.razonSocial} onChange={cambiar("razonSocial")} maxLength={220} />
          </Field>
        </FieldGrid>
      </FormSection>
      <FormSection title="Contacto del cliente" step={2}>
        <FieldGrid columns={3}>
          <Field label="Nombre" optional>
            <Input value={f.contactoNombre} onChange={cambiar("contactoNombre")} maxLength={160} />
          </Field>
          <Field label="Correo" optional>
            <Input type="email" value={f.contactoCorreo} onChange={cambiar("contactoCorreo")} maxLength={200} />
          </Field>
          <Field label="Teléfono" optional>
            <Input type="tel" value={f.contactoTelefono} onChange={cambiar("contactoTelefono")} maxLength={40} />
          </Field>
        </FieldGrid>
      </FormSection>
    </FormPage>
  );
}
