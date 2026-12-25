"use client";

/**
 * Alta de usuarios en el organigrama.
 *
 * Solo aparece si el API dice `puede`: la persona tiene subordinados y dirección le concedió
 * algún tipo. Christian ve el formulario completo (cualquier rol de abajo, departamento y jefe).
 * David, Antonio y Luis ven el básico: nombre, correo, contraseña, teléfono y foto. El rol y el
 * jefe quedan fijos (el jefe es quien da de alta).
 *
 * En el completo se pide el perfil por voz o texto («un arquitecto, pero sin diseño de cámaras») y el formulario
 * queda lleno; «Qué puede ver» quita partes a la persona sin cambiarle el puesto.
 *
 * La foto se recorta al centro, se guarda en `avatarUrl` y es la que ven la web y las apps.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import InlineAlert from "@/components/ui/InlineAlert";
import { useUser } from "@/components/UserContext";
import PerfilConIA, { QueVe } from "@/components/team/PerfilConIA";
import FotoPerfilCampo from "@/components/team/FotoPerfilCampo";
import { resolveUserAvatarUrl } from "@/lib/user-avatar";
import s from "./AltaUsuarioPanel.module.css";
import {
  cambiarActivoPersona,
  cargarContextoAlta,
  contrasenaAceptable,
  crearUsuarioDelegado,
  editarPersonaEquipo,
  generarContrasena,
  listarBajas,
  solicitarBaja,
  type ContextoAlta,
  type MotivoBaja,
  type PerfilPropuesto,
  type PersonaEquipo,
  type UsuarioCreado,
} from "@/lib/delegated-users-api";
import { diaEnMexico } from "@/lib/dia-pactado";

const campo = { display: "grid", gap: 4, fontSize: 13, color: "var(--text-secondary)" } as const;
const entrada = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--surface)",
  color: "var(--text-primary)",
  fontSize: 16,
  minHeight: 44,
} as const;

const correoValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
const telefonoValido = (valor: string) => valor.replace(/\D/g, "").length >= 10 && valor.trim().length <= 30;

export default function AltaUsuarioPanel() {
  const { token, user } = useUser();
  const esRh = String(user?.roleKey || "").toLowerCase() === "rh";
  const router = useRouter();
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ctx, setCtx] = useState<ContextoAlta | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState("");
  const [telefono, setTelefono] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [managerId, setManagerId] = useState("");
  const [employeeNumber, setEmployeeNumber] = useState("");
  const [puesto, setPuesto] = useState("");
  const [ocultas, setOcultas] = useState<string[]>([]);
  const [armando, setArmando] = useState(false);
  const campoNombre = useRef<HTMLInputElement>(null);
  const campoCorreo = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [verPassword, setVerPassword] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<{ usuario: UsuarioCreado; password: string; tipo: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [editando, setEditando] = useState<PersonaEquipo | null>(null);
  const [fotoEquipo, setFotoEquipo] = useState<File | null>(null);
  const [previewEquipo, setPreviewEquipo] = useState<string | null>(null);
  const [nombreEquipo, setNombreEquipo] = useState("");
  const [telefonoEquipo, setTelefonoEquipo] = useState("");
  const [roleKeyEquipo, setRoleKeyEquipo] = useState("");
  const [departmentIdEquipo, setDepartmentIdEquipo] = useState("");
  const [managerIdEquipo, setManagerIdEquipo] = useState("");
  const [employeeNumberEquipo, setEmployeeNumberEquipo] = useState("");
  const [ocultasEquipo, setOcultasEquipo] = useState<string[]>([]);
  const [errorEquipo, setErrorEquipo] = useState<string | null>(null);
  const [guardandoFoto, setGuardandoFoto] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [confirmActivo, setConfirmActivo] = useState<ConfirmState | null>(null);
  const [bajaDe, setBajaDe] = useState<PersonaEquipo | null>(null);
  const [motivoBaja, setMotivoBaja] = useState<MotivoBaja>("RENUNCIA");
  const [fechaBaja, setFechaBaja] = useState("");
  const [comentarioBaja, setComentarioBaja] = useState("");
  const [yaAutorizado, setYaAutorizado] = useState(false);
  const [justificacionBaja, setJustificacionBaja] = useState("");
  const [pendientesBaja, setPendientesBaja] = useState<Set<number>>(new Set());
  const [avisoBaja, setAvisoBaja] = useState<string | null>(null);
  const [guardandoBaja, setGuardandoBaja] = useState(false);
  const [avisoActivo, setAvisoActivo] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelado = false;
    setCargando(true);
    setErrorCarga(null);
    void cargarContextoAlta(token).then(async (c) => {
      if (cancelado) return;
      setCtx(c);
      if (esRh || c.formulario === "completo") {
        const rows = await listarBajas(token, "PENDIENTE");
        if (!cancelado) setPendientesBaja(new Set(rows.map((r) => r.userId)));
      }
    }).catch((err) => {
      if (!cancelado) setErrorCarga(err instanceof Error ? err.message : "No se pudo cargar el equipo.");
    }).finally(() => { if (!cancelado) setCargando(false); });
    return () => {
      cancelado = true;
    };
  }, [token, recarga, esRh]);

  if (token && errorCarga) return <div role="alert"><InlineAlert variant="danger" message={errorCarga} /><Button onClick={() => setRecarga((n) => n + 1)}>Reintentar</Button></div>;
  if (token && cargando && !ctx) return <p role="status">Cargando equipo…</p>;
  if (!token || !ctx || !ctx.puede || ctx.tipos.length === 0) return null;

  const completo = ctx.formulario === "completo";
  const rolFijo = ctx.rolAutomatico ? ctx.tipos[0] : null;

  const abrir = () => {
    setNombre("");
    setEmail("");
    setRoleKey(rolFijo?.roleKey ?? (ctx.tipos.length === 1 ? ctx.tipos[0].roleKey : ""));
    setTelefono("");
    setDepartmentId("");
    setManagerId("");
    setEmployeeNumber("");
    setPuesto("");
    setOcultas([]);
    setArmando(false);
    setPassword(generarContrasena());
    setVerPassword(false);
    setFoto(null);
    setPreview(null);
    setError(null);
    setCreado(null);
    setCopiado(false);
    setAbierto(true);
  };

  const rolElegido = rolFijo?.roleKey || roleKey;
  const partesDe = (rol: string) => ctx.tipos.find((t) => t.roleKey === rol)?.partes ?? [];
  /** Lo quitado que el puesto nuevo no trae se olvida. */
  const soloDe = (rol: string, lista: string[]) => lista.filter((id) => partesDe(rol).includes(id));

  /** Lo que se pidió por voz o texto llena el formulario. Lo ya escrito a mano (nombre, correo, teléfono) no se borra. */
  const ponerPerfil = (p: PerfilPropuesto) => {
    if (!p.roleKey) return;
    setRoleKey(p.roleKey);
    setPuesto(p.puesto ?? "");
    setOcultas(soloDe(p.roleKey, p.ocultas));
    setDepartmentId(p.departmentId != null ? String(p.departmentId) : "");
    setManagerId(p.managerId != null ? String(p.managerId) : "");
    if (p.nombre) setNombre(p.nombre);
    if (p.email) setEmail(p.email);
    if (p.telefono) setTelefono(p.telefono);
    // Lo que falta: el cursor queda ahí.
    if (!(p.nombre || nombre.trim())) campoNombre.current?.focus();
    else if (!(p.email || email.trim())) campoCorreo.current?.focus();
  };

  const telefonoOk = ctx.telefonoObligatorio ? telefonoValido(telefono) : telefono.trim() === "" || telefonoValido(telefono);
  const valido =
    nombre.trim().length >= 3 &&
    correoValido(email) &&
    rolElegido !== "" &&
    contrasenaAceptable(password) &&
    telefonoOk;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valido || enviando || armando) return;
    setEnviando(true);
    setError(null);
    try {
      const usuario = await crearUsuarioDelegado(token, {
        nombre: nombre.trim(),
        email: email.trim(),
        password,
        roleKey: rolElegido,
        telefono: telefono.trim() || undefined,
        departmentId: completo && departmentId ? Number(departmentId) : undefined,
        managerId: completo && managerId ? Number(managerId) : undefined,
        employeeNumber: completo && employeeNumber.trim() ? employeeNumber.trim() : undefined,
        puesto: completo && puesto.trim() ? puesto.trim() : undefined,
        ocultas: completo ? soloDe(rolElegido, ocultas) : undefined,
        foto,
      });
      setCreado({ usuario, password, tipo: ctx.tipos.find((t) => t.roleKey === rolElegido)?.etiqueta ?? rolElegido });
      setRecarga((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo dar de alta al usuario.");
    } finally {
      setEnviando(false);
    }
  };

  const copiar = async () => {
    if (!creado) return;
    const texto = `Usuario: ${creado.usuario.email}\nContraseña: ${creado.password}`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  const ocultasCambiaron =
    editando != null && [...ocultasEquipo].sort().join() !== [...(editando.ocultas ?? [])].sort().join();
  const nombreEquipoOk = nombreEquipo.trim().length >= 3;
  const telefonoEquipoOk = telefonoEquipo.trim() === "" || telefonoValido(telefonoEquipo);

  const guardarEdicion = async () => {
    if (!editando || guardandoFoto || !nombreEquipoOk || !telefonoEquipoOk) return;
    setGuardandoFoto(true);
    setErrorEquipo(null);
    try {
      await editarPersonaEquipo(token, editando.id, {
        foto: fotoEquipo,
        nombre: nombreEquipo.trim(),
        telefono: telefonoEquipo.trim() || undefined,
        roleKey: completo && roleKeyEquipo ? roleKeyEquipo : undefined,
        departmentId: completo && departmentIdEquipo ? Number(departmentIdEquipo) : undefined,
        managerId: completo && managerIdEquipo ? Number(managerIdEquipo) : undefined,
        employeeNumber: completo && employeeNumberEquipo.trim() ? employeeNumberEquipo.trim() : undefined,
        ocultas: completo && ocultasCambiaron ? ocultasEquipo : undefined,
      });
      setEditando(null);
      setFotoEquipo(null);
      setPreviewEquipo(null);
      setRecarga((n) => n + 1);
    } catch (err) {
      setErrorEquipo(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setGuardandoFoto(false);
    }
  };

  // Solo dirección ve el formulario completo, y solo ella activa o desactiva perfiles.
  const puedeActivar = completo;
  const puedeSolicitarBaja = esRh;
  const alternarActivo = (p: (typeof ctx.equipo)[number]) => {
    const activo = p.activo !== false;
    setAvisoActivo(null);
    setConfirmActivo({
      title: activo ? "Desactivar perfil" : "Activar perfil",
      message: activo
        ? `${p.nombre} ya no podrá entrar al sistema ni se le podrá asignar nada. Todo su historial se conserva y puedes reactivarlo cuando quieras.`
        : `${p.nombre} volverá a poder entrar con sus mismos accesos y a recibir asignaciones.`,
      confirmLabel: activo ? "Desactivar" : "Activar",
      danger: activo,
      fn: async () => {
        try {
          await cambiarActivoPersona(token, p.id, !activo);
          setRecarga((n) => n + 1);
        } catch (err) {
          setAvisoActivo(err instanceof Error ? err.message : "No se pudo cambiar el estado del perfil.");
        }
      },
    });
  };

  const etiquetaTipos = ctx.tipos.map((t) => t.etiqueta).join(", ");
  const activos = ctx.equipo.filter((p) => p.activo !== false);
  const desactivados = ctx.equipo.filter((p) => p.activo === false);

  const tarjeta = (p: (typeof ctx.equipo)[number]) => {
    const src = resolveUserAvatarUrl(p.avatarUrl);
    const activo = p.activo !== false;
    return (
      <div key={p.id} className={s.tarjeta}>
        <span className={activo ? s.foto : `${s.foto} ${s.apagada}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt="" /> : null}
        </span>
        <span className={s.nombre} title={p.nombre}>
          {p.nombre}
        </span>
        {!activo ? <span className={s.estado}>Desactivado</span> : null}
        {activo && pendientesBaja.has(p.id) ? <span className={s.estado}>Baja pendiente de aprobación</span> : null}
        <div className={s.acciones}>
          {activo ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditando(p);
                setFotoEquipo(null);
                setPreviewEquipo(src || null);
                setNombreEquipo(p.nombre);
                setTelefonoEquipo(p.telefono ?? "");
                setRoleKeyEquipo(p.roleKey ?? "");
                setDepartmentIdEquipo(p.departmentId != null ? String(p.departmentId) : "");
                setManagerIdEquipo(p.managerId != null ? String(p.managerId) : "");
                setEmployeeNumberEquipo(p.employeeNumber ?? "");
                setOcultasEquipo(p.ocultas ?? []);
                setErrorEquipo(null);
              }}
            >
              Editar
            </Button>
          ) : null}
          {puedeActivar ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => alternarActivo(p)}>
              {activo ? "Desactivar" : "Activar"}
            </Button>
          ) : null}
          {puedeSolicitarBaja && activo && !pendientesBaja.has(p.id) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setBajaDe(p);
                setMotivoBaja("RENUNCIA");
                setFechaBaja(diaEnMexico());
                setComentarioBaja("");
                setYaAutorizado(false);
                setJustificacionBaja("");
                setAvisoBaja(null);
              }}
            >
              Solicitar baja
            </Button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className={s.barra}>
        <details className={s.ayuda}>
          <summary>¿Qué puedo hacer aquí?</summary>
          <p>
            Puedes dar de alta personal de tipo: <strong>{etiquetaTipos}</strong>. La foto es la fija, la misma que se ve en actividades y en el celular.
            {puedeActivar ? " Desactivar a alguien corta su acceso sin borrar su historial; lo puedes reactivar." : ""}
          </p>
        </details>
        <div className={s.botones}>
          <Button variant="secondary" onClick={() => router.push("/erp/my-profile")}>
            Mi perfil
          </Button>
          <Button variant="primary" onClick={abrir}>
            Dar de alta a alguien
          </Button>
        </div>
      </div>

      {activos.length > 0 ? <div className={s.rejilla}>{activos.map(tarjeta)}</div> : null}
      {desactivados.length > 0 ? (
        <details className={s.desactivados}>
          <summary>Desactivados ({desactivados.length})</summary>
          <div className={s.rejilla}>{desactivados.map(tarjeta)}</div>
        </details>
      ) : null}

      {avisoActivo ? <InlineAlert variant="danger" message={avisoActivo} /> : null}
      <ConfirmDialog state={confirmActivo} onClose={() => setConfirmActivo(null)} />
      {bajaDe ? (
        <Modal open={true} title="Solicitar baja" onClose={() => !guardandoBaja && setBajaDe(null)}>
          <p style={{ marginTop: 0 }}>Vas a solicitar la baja de <strong>{bajaDe.nombre}</strong>. La cuenta sigue activa hasta que dirección la apruebe, salvo que marques que Christian ya autorizó.</p>
          <div style={{ display: "grid", gap: 12 }}>
            <label style={campo}>
              Motivo
              <select style={entrada} value={motivoBaja} onChange={(e) => setMotivoBaja(e.target.value as MotivoBaja)}>
                <option value="RENUNCIA">Renuncia</option>
                <option value="ABANDONO">Abandono</option>
                <option value="DESPIDO">Despido</option>
                <option value="FIN_CONTRATO">Fin de contrato</option>
                <option value="OTRO">Otro</option>
              </select>
            </label>
            <label style={campo}>
              Fecha de baja
              <input style={entrada} type="date" value={fechaBaja} onChange={(e) => setFechaBaja(e.target.value)} />
            </label>
            <label style={campo}>
              Comentario
              <textarea style={{ ...entrada, minHeight: 72 }} value={comentarioBaja} onChange={(e) => setComentarioBaja(e.target.value)} />
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13 }}>
              <input type="checkbox" checked={yaAutorizado} onChange={(e) => setYaAutorizado(e.target.checked)} />
              <span>Christian ya la autorizó (se aplica de inmediato y queda pendiente de que él la confirme o la revierta)</span>
            </label>
            {yaAutorizado ? (
              <label style={campo}>
                Justificación
                <textarea style={{ ...entrada, minHeight: 72 }} value={justificacionBaja} onChange={(e) => setJustificacionBaja(e.target.value)} required />
              </label>
            ) : null}
            {avisoBaja ? <InlineAlert variant="danger" message={avisoBaja} /> : null}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button type="button" variant="ghost" disabled={guardandoBaja} onClick={() => setBajaDe(null)}>Cancelar</Button>
              <Button
                type="button"
                variant="primary"
                disabled={guardandoBaja || !fechaBaja || (yaAutorizado && justificacionBaja.trim().length < 10)}
                onClick={async () => {
                  if (!token || !bajaDe) return;
                  setGuardandoBaja(true);
                  setAvisoBaja(null);
                  try {
                    await solicitarBaja(token, {
                      userId: bajaDe.id,
                      motivo: motivoBaja,
                      fechaBaja,
                      comentario: comentarioBaja || undefined,
                      yaAutorizadoPorDireccion: yaAutorizado || undefined,
                      justificacion: yaAutorizado ? justificacionBaja : undefined,
                    });
                    setBajaDe(null);
                    setRecarga((n) => n + 1);
                  } catch (err) {
                    setAvisoBaja(err instanceof Error ? err.message : "No se pudo solicitar la baja.");
                  } finally {
                    setGuardandoBaja(false);
                  }
                }}
              >
                {yaAutorizado ? "Aplicar baja" : "Enviar solicitud"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      <Modal open={abierto} onClose={() => setAbierto(false)} title={creado ? "Usuario creado" : "Dar de alta a alguien"}>
        {creado ? (
          <div style={{ display: "grid", gap: 12 }}>
            <InlineAlert
              variant="success"
              message={
                completo && managerId
                  ? `${creado.usuario.nombre} ya puede entrar como ${creado.tipo}.`
                  : `${creado.usuario.nombre} ya puede entrar como ${creado.tipo}. Queda debajo de ti en el organigrama.`
              }
            />
            <div style={{ display: "grid", gap: 6, padding: 12, borderRadius: 12, background: "var(--surface-2)", fontSize: 14 }}>
              <div>
                <span style={{ color: "var(--text-secondary)" }}>Usuario: </span>
                <strong>{creado.usuario.email}</strong>
              </div>
              <div>
                <span style={{ color: "var(--text-secondary)" }}>Contraseña: </span>
                <strong style={{ fontFamily: "var(--font-mono, monospace)" }}>{creado.password}</strong>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-tertiary)", lineHeight: 1.5 }}>
              Entrégasela a la persona en privado. <strong>Esta es la única vez que se muestra aquí</strong>: el sistema
              no la guarda de forma que se pueda volver a ver.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button variant="secondary" onClick={() => void copiar()}>
                {copiado ? "Copiado ✓" : "Copiar usuario y contraseña"}
              </Button>
              <Button variant="primary" onClick={() => setAbierto(false)}>
                Listo
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={enviar} style={{ display: "grid", gap: 12 }}>
            {completo && ctx.partes.length > 0 ? (
              <PerfilConIA
                token={token}
                actual={
                  rolElegido
                    ? {
                        roleKey: rolElegido,
                        puesto: puesto.trim(),
                        departmentId: departmentId ? Number(departmentId) : null,
                        managerId: managerId ? Number(managerId) : null,
                        ocultas: soloDe(rolElegido, ocultas),
                      }
                    : null
                }
                onPerfil={ponerPerfil}
                onOcupado={setArmando}
              />
            ) : null}
            <FotoPerfilCampo
              previewUrl={preview}
              onChange={(file, url) => {
                setFoto(file);
                setPreview(url);
              }}
            />
            <label style={campo}>
              Nombre completo
              <input ref={campoNombre} style={entrada} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" required />
            </label>
            <label style={campo}>
              Correo
              <input ref={campoCorreo} style={entrada} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
            </label>
            <label style={campo}>
              Teléfono
              <input
                style={entrada}
                inputMode="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                autoComplete="off"
                required={ctx.telefonoObligatorio}
              />
            </label>
            {rolFijo ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                Rol y jefe quedan fijos: <strong style={{ color: "var(--text-primary)" }}>{rolFijo.etiqueta}</strong>, y te reporta a ti.
              </p>
            ) : (
              <label style={campo}>
                Tipo de usuario
                <select
                  style={entrada}
                  value={roleKey}
                  onChange={(e) => {
                    setRoleKey(e.target.value);
                    setOcultas(soloDe(e.target.value, ocultas));
                  }}
                  required
                >
                  <option value="" disabled>
                    Elige el tipo…
                  </option>
                  {ctx.tipos.map((t) => (
                    <option key={t.roleKey} value={t.roleKey}>
                      {t.etiqueta}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {completo ? (
              <>
                <label style={campo}>
                  Puesto
                  <input
                    style={entrada}
                    value={puesto}
                    maxLength={120}
                    placeholder="Opcional: cómo se le dice, por ejemplo «Arquitecto»"
                    onChange={(e) => setPuesto(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                <QueVe partes={ctx.partes} delRol={partesDe(rolElegido)} ocultas={ocultas} onCambio={setOcultas} />
                <label style={campo}>
                  Departamento
                  <select style={entrada} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                    <option value="">El del área del rol</option>
                    {ctx.departamentos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={campo}>
                  Jefe directo
                  <select style={entrada} value={managerId} onChange={(e) => setManagerId(e.target.value)}>
                    <option value="">Tú</option>
                    {ctx.jefes.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={campo}>
                  Número de empleado
                  <input style={entrada} value={employeeNumber} onChange={(e) => setEmployeeNumber(e.target.value)} autoComplete="off" />
                </label>
              </>
            ) : null}
            <label style={campo}>
              Contraseña
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  style={{ ...entrada, flex: 1, fontFamily: verPassword ? "var(--font-mono, monospace)" : undefined }}
                  type={verPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <Button type="button" variant="ghost" onClick={() => setVerPassword((v) => !v)}>
                  {verPassword ? "Ocultar" : "Ver"}
                </Button>
                <Button type="button" variant="secondary" onClick={() => { setPassword(generarContrasena()); setVerPassword(true); }}>
                  Generar
                </Button>
              </div>
              <span style={{ fontSize: 12, color: password && !contrasenaAceptable(password) ? "var(--danger)" : "var(--text-tertiary)" }}>
                Al menos 8 caracteres, con letras y números.
              </span>
            </label>
            {error && <InlineAlert variant="danger" message={error} />}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" loading={enviando} disabled={!valido || enviando || armando}>
                Crear usuario
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={editando != null} onClose={() => setEditando(null)} title={editando ? `Editar a ${editando.nombre}` : "Editar"}>
        <div style={{ display: "grid", gap: 12 }}>
          <FotoPerfilCampo
            previewUrl={previewEquipo}
            onChange={(file, url) => {
              setFotoEquipo(file);
              setPreviewEquipo(url);
            }}
          />
          <label style={campo}>
            Nombre completo
            <input style={entrada} value={nombreEquipo} onChange={(e) => setNombreEquipo(e.target.value)} autoComplete="off" required />
          </label>
          <label style={campo}>
            Teléfono
            <input style={entrada} inputMode="tel" value={telefonoEquipo} onChange={(e) => setTelefonoEquipo(e.target.value)} autoComplete="off" />
          </label>
          {completo ? (
            <>
              <label style={campo}>
                Tipo de usuario
                <select
                  style={entrada}
                  value={roleKeyEquipo}
                  onChange={(e) => {
                    setRoleKeyEquipo(e.target.value);
                    setOcultasEquipo(soloDe(e.target.value, ocultasEquipo));
                  }}
                >
                  <option value="">Sin cambio</option>
                  {ctx.tipos.map((t) => (
                    <option key={t.roleKey} value={t.roleKey}>
                      {t.etiqueta}
                    </option>
                  ))}
                </select>
              </label>
              <QueVe partes={ctx.partes} delRol={partesDe(roleKeyEquipo)} ocultas={ocultasEquipo} onCambio={setOcultasEquipo} />
              <label style={campo}>
                Departamento
                <select style={entrada} value={departmentIdEquipo} onChange={(e) => setDepartmentIdEquipo(e.target.value)}>
                  <option value="">Sin cambio</option>
                  {ctx.departamentos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label style={campo}>
                Jefe directo
                <select style={entrada} value={managerIdEquipo} onChange={(e) => setManagerIdEquipo(e.target.value)}>
                  <option value="">Sin cambio</option>
                  {ctx.jefes.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label style={campo}>
                Número de empleado
                <input style={entrada} value={employeeNumberEquipo} onChange={(e) => setEmployeeNumberEquipo(e.target.value)} autoComplete="off" />
              </label>
            </>
          ) : null}
          {errorEquipo ? <InlineAlert variant="danger" message={errorEquipo} /> : null}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <Button type="button" variant="ghost" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={guardandoFoto}
              disabled={guardandoFoto || !nombreEquipoOk || !telefonoEquipoOk}
              onClick={() => void guardarEdicion()}
            >
              Guardar
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
