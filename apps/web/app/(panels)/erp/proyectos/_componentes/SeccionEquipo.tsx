"use client";

import { useEffect, useState, type FormEvent } from "react";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import { Alert, Badge, Button, Checkbox, Field, Input, LinkButton, PersonCell, RecordSection, Select } from "@/components/base";
import {
  ROLES_EQUIPO,
  ROL_EQUIPO_LABEL,
  actualizarMiembro,
  agregarMiembro,
  ocupacionDePersona,
  quitarMiembro,
  type OcupacionDePersona,
  type OtroProyectoDePersona,
  type RolEquipo,
} from "@/lib/proyectos-api";
import { guardarCabecera } from "./acciones";
import { PersonaSelect } from "./personas";
import type { SeccionProps } from "./tipos";
import styles from "./secciones.module.css";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** «15 ene» de una fecha de solo día (se guarda a medianoche UTC). */
const diaCorto = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}` : null;
};
function rango(o: OtroProyectoDePersona): string | null {
  const desde = o.inicioPlaneado ? diaCorto(o.inicioPlaneado) : null;
  if (!desde) return null;
  const hasta = o.finPlaneado ? diaCorto(o.finPlaneado) : null;
  return hasta ? `del ${desde} al ${hasta}` : `desde el ${desde}`;
}

/**
 * Punto 3.10 y Adam 16-12-2026 («que detecte cuando quieras poner a alguien en otro que ya está… planeado en esa
 * misma fecha»): «Está en «X» (cliente) del 15 ene al 10 feb: se cruza con las fechas de este, con 3 actividades
 * abiertas allá. Si sale, ese proyecto se atrasa 5 días.»
 */
export function fraseDeOtroProyecto(nombre: string, o: OtroProyectoDePersona): string {
  const donde = `${nombre} está en «${o.titulo}»${o.cliente ? ` (${o.cliente})` : ""}`;
  const fechas = rango(o);
  const n = o.actividadesAbiertas;
  if (o.seCruza === false && !o.esResponsable) {
    return `${donde} en otras fechas${fechas ? ` (${fechas})` : ""}: no se cruza con este, puede estar en los dos.`;
  }
  const abiertas = n ? `, con ${n} ${n === 1 ? "actividad abierta" : "actividades abiertas"}${o.seCruza ? " allá" : ""}` : "";
  const dias = o.diasDeAtrasoSiSale ?? 0;
  const cierre = o.esResponsable
    ? " Lleva ese proyecto: se queda en los dos."
    : dias > 0
      ? ` Si sale, ese proyecto se atrasa ${dias} ${dias === 1 ? "día" : "días"}.`
      : "";
  if (o.seCruza) return `${donde}${fechas ? ` ${fechas}` : ""}: se cruza con las fechas de este${abiertas}.${cierre}`;
  return `${donde}${abiertas}.${cierre}`;
}

/** Papeles que se eligen en la lista; «Responsable» se asigna con su propio botón. */
const PAPELES = ROLES_EQUIPO.filter((r) => r !== "RESPONSABLE");

export default function SeccionEquipo({ proyecto: p, token, ocupado, personas, mutar, confirmar }: SeccionProps) {
  const [nuevo, setNuevo] = useState<{ userId: string; role: RolEquipo; notas: string }>({
    userId: "",
    role: "INGENIERO",
    notas: "",
  });
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null);
  // Lo que se está escribiendo de «qué hará» por persona, y a quién se le está cambiando uno ya dicho.
  const [borrador, setBorrador] = useState<Record<number, string>>({});
  const [cambiando, setCambiando] = useState<number | null>(null);
  // Punto 3.10: en qué otros proyectos está la persona elegida, y de cuáles sale al pasarla a este.
  const [ocupacion, setOcupacion] = useState<OcupacionDePersona | null>(null);
  const [seQueda, setSeQueda] = useState<number[]>([]);

  useEffect(() => {
    setOcupacion(null);
    setSeQueda([]);
    const userId = Number(nuevo.userId);
    if (!userId) return;
    let vigente = true;
    // Si la consulta falla no se estorba: la persona se puede sumar igual, solo sin el aviso.
    ocupacionDePersona(token, p.id, userId)
      .then((r) => {
        if (!vigente) return;
        setOcupacion(r);
        // De un proyecto en otras fechas no se le saca: puede estar en los dos.
        setSeQueda(r.proyectos.filter((o) => o.seCruza === false).map((o) => o.proyectoId));
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [nuevo.userId, p.id, token]);

  const nombreElegido = (personas.find((x) => String(x.id) === nuevo.userId)?.nombre ?? "La persona").replace(/ \(yo\)$/, "");
  const otros = ocupacion?.proyectos ?? [];
  const movibles = ocupacion?.puedesTraerla ? otros.filter((o) => o.enEquipo && !o.esResponsable) : [];

  const enEquipo = p.members.map((m) => m.userId);
  // El responsable primero; luego por papel y nombre.
  const miembros = [...p.members].sort((a, b) => {
    if (a.userId === p.responsableId) return -1;
    if (b.userId === p.responsableId) return 1;
    return (
      ROLES_EQUIPO.indexOf(a.role) - ROLES_EQUIPO.indexOf(b.role) || a.user.nombre.localeCompare(b.user.nombre, "es")
    );
  });

  async function agregar(e: FormEvent) {
    e.preventDefault();
    if (!nuevo.userId) {
      setErrorNuevo("Elige a la persona.");
      return;
    }
    // Punto 3.9: cada quien entra al proyecto con lo que va a hacer; con eso se le reparten las actividades.
    if (!nuevo.notas.trim()) {
      setErrorNuevo("Di qué hará en el proyecto: con eso se le reparten sus actividades.");
      return;
    }
    setErrorNuevo(null);
    const nombre = personas.find((x) => String(x.id) === nuevo.userId)?.nombre ?? "La persona";
    const moverDe = movibles.map((o) => o.proyectoId).filter((id) => !seQueda.includes(id));
    const ok = await mutar(
      () =>
        agregarMiembro(token, p.id, {
          userId: Number(nuevo.userId),
          role: nuevo.role,
          notas: nuevo.notas.trim(),
          ...(moverDe.length ? { moverDe } : {}),
        }),
      `${nombre.replace(/ \(yo\)$/, "")} se sumó al equipo.`,
    );
    if (ok) setNuevo({ userId: "", role: nuevo.role, notas: "" });
  }

  async function guardarQueHara(userId: number, nombre: string) {
    const texto = (borrador[userId] ?? "").trim();
    if (!texto) return;
    const ok = await mutar(() => actualizarMiembro(token, p.id, userId, { notas: texto }), `Listo: quedó dicho qué hará ${nombre}.`);
    if (ok) {
      setCambiando(null);
      setBorrador((b) => {
        const { [userId]: _, ...resto } = b;
        return resto;
      });
    }
  }

  return (
    <div className={styles.pila}>
      <RecordSection
        title={
          <>
            Equipo del proyecto<span className={styles.conteo}>{p.members.length}</span>
          </>
        }
        subtitle="Cada persona entra con su papel y lo que hará. Para quitar al responsable, primero haz responsable a otra persona. Solo puedes sumar a gente de tu equipo."
      >
        {miembros.length === 0 ? (
          <p className={styles.vacio}>Nadie en el equipo todavía.</p>
        ) : (
          <ul className={styles.lista}>
            {miembros.map((m) => {
              const esResponsable = m.userId === p.responsableId;
              return (
                <li key={m.id} className={styles.fila}>
                  <div className={styles.principal}>
                    <PersonCell personaId={m.userId} name={m.user.nombre} subtitle={m.user.puesto || undefined} size={32} />
                    {/* El correo en su propio renglón y completo (partido en la @ si no cabe), nunca con «…». */}
                    {m.user.email ? <span className={`${styles.meta} ${styles.correo}`}>{m.user.email}</span> : null}
                    {esResponsable ? (
                      m.notas ? <span className={styles.meta}>{m.notas}</span> : null
                    ) : m.notas && cambiando !== m.userId ? (
                      <span className={`${styles.queHara} ${styles.queHaraDicho}`}>
                        <span className={styles.meta}>{m.notas}</span>
                        <LinkButton
                          disabled={ocupado}
                          aria-label={`Cambiar lo que hará ${m.user.nombre}`}
                          onClick={() => {
                            setCambiando(m.userId);
                            setBorrador((b) => ({ ...b, [m.userId]: m.notas ?? "" }));
                          }}
                        >
                          Cambiar
                        </LinkButton>
                      </span>
                    ) : (
                      <>
                        {m.notas ? null : <span className={styles.faltaQueHara}>Falta decir qué hará</span>}
                        <span className={styles.queHara}>
                          <Input
                            aria-label={`Qué hará ${m.user.nombre} en el proyecto`}
                            controlSize="sm"
                            value={borrador[m.userId] ?? ""}
                            maxLength={300}
                            disabled={ocupado}
                            placeholder="Ej. Tira el cableado de planta alta"
                            onChange={(e) => setBorrador((b) => ({ ...b, [m.userId]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void guardarQueHara(m.userId, m.user.nombre);
                              if (e.key === "Escape" && m.notas) setCambiando(null);
                            }}
                          />
                          <Button
                            size="sm"
                            variant="tonal"
                            disabled={ocupado || !(borrador[m.userId] ?? "").trim()}
                            aria-label={`Guardar lo que hará ${m.user.nombre}`}
                            onClick={() => void guardarQueHara(m.userId, m.user.nombre)}
                          >
                            Guardar
                          </Button>
                          {m.notas ? (
                            <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setCambiando(null)}>
                              Cancelar
                            </Button>
                          ) : null}
                        </span>
                      </>
                    )}
                  </div>
                  <div className={styles.acciones}>
                    {esResponsable ? (
                      <Badge tone="brand">Responsable</Badge>
                    ) : (
                      <>
                        <Select
                          aria-label={`Papel de ${m.user.nombre}`}
                          controlSize="sm"
                          wrapperClassName={styles.selectCompacto}
                          value={m.role === "RESPONSABLE" ? "COORDINADOR" : m.role}
                          disabled={ocupado}
                          onChange={(e) =>
                            void mutar(
                              () => actualizarMiembro(token, p.id, m.userId, { role: e.target.value as RolEquipo }),
                              `Papel de ${m.user.nombre} actualizado.`,
                            )
                          }
                        >
                          {PAPELES.map((r) => (
                            <option key={r} value={r}>
                              {ROL_EQUIPO_LABEL[r]}
                            </option>
                          ))}
                        </Select>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={ocupado}
                          onClick={() =>
                            confirmar({
                              title: "Cambiar responsable",
                              message: `${m.user.nombre} será el responsable del proyecto${
                                p.responsable ? ` y ${p.responsable.nombre} quedará como coordinador` : ""
                              }. ¿Seguimos?`,
                              confirmLabel: "Hacer responsable",
                              danger: false,
                              fn: async () => {
                                // Sin versión (`null`): aquí no hay texto escrito que cuidar y esta pestaña no muestra el
                                // aviso de edición simultánea. Con versión, un cambio ajeno (el nombre, por ejemplo)
                                // daría un error rojo sin «Ver lo nuevo» ni «Guardar de todos modos».
                                await mutar(
                                  () => guardarCabecera(token, p, { responsableId: m.userId }, null),
                                  `${m.user.nombre} es ahora el responsable.`,
                                );
                              },
                            })
                          }
                        >
                          Hacer responsable
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-ghost"
                          disabled={ocupado}
                          onClick={() =>
                            confirmar({
                              title: "Quitar del equipo",
                              message: `¿Quitar a ${m.user.nombre} del equipo del proyecto?`,
                              confirmLabel: "Quitar",
                              fn: async () => {
                                await mutar(() => quitarMiembro(token, p.id, m.userId), `${m.user.nombre} salió del equipo.`);
                              },
                            })
                          }
                        >
                          Quitar
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </RecordSection>

      <form className={styles.alta} onSubmit={agregar} aria-labelledby="eq-nuevo" noValidate>
        <h3 id="eq-nuevo" className={styles.altaTitulo}>
          Sumar al equipo
        </h3>
        <div className={styles.campos}>
          <Field label="Persona">
            <PersonaSelect
              id="eq-persona"
              value={nuevo.userId}
              onChange={(v) => setNuevo({ ...nuevo, userId: v })}
              personas={personas}
              vacio="Elige a alguien"
              excluir={enEquipo}
            />
          </Field>
          <Field label="Papel">
            <Select id="eq-papel" value={nuevo.role} onChange={(e) => setNuevo({ ...nuevo, role: e.target.value as RolEquipo })}>
              {PAPELES.map((r) => (
                <option key={r} value={r}>
                  {ROL_EQUIPO_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Qué hará en el proyecto">
            <Input
              id="eq-notas"
              value={nuevo.notas}
              maxLength={300}
              onChange={(e) => setNuevo({ ...nuevo, notas: e.target.value })}
              placeholder="Ej. Tira el cableado de planta alta"
            />
          </Field>
          <Button type="submit" variant="tonal" disabled={ocupado} iconStart={<PersonAddAltOutlinedIcon />}>
            Sumar
          </Button>
        </div>
        {otros.length ? (
          <Alert tone="warning" dense>
            {otros.map((o) => (
              <p key={o.proyectoId}>{fraseDeOtroProyecto(nombreElegido, o)}</p>
            ))}
            {movibles.map((o) => (
              <Checkbox
                key={o.proyectoId}
                label={`Pasarla a este proyecto: sale de «${o.titulo}»`}
                checked={!seQueda.includes(o.proyectoId)}
                disabled={ocupado}
                onChange={(e) =>
                  setSeQueda((ids) => (e.target.checked ? ids.filter((id) => id !== o.proyectoId) : [...ids, o.proyectoId]))
                }
              />
            ))}
            {ocupacion?.puedesTraerla === false ? <p>Solo quien lleva este proyecto puede traerla de otro. Si la sumas, queda en los dos.</p> : null}
          </Alert>
        ) : null}
        {errorNuevo ? (
          <Alert tone="danger" role="alert" dense>
            {errorNuevo}
          </Alert>
        ) : null}
      </form>
    </div>
  );
}
