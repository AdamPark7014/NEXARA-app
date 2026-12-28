"use client";

import { irALista } from "@/lib/ir-a-lista";
import Link from "next/link";
import { useState } from "react";
import AttachMoneyRoundedIcon from "@mui/icons-material/AttachMoneyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ChecklistRoundedIcon from "@mui/icons-material/ChecklistRounded";
import HandymanOutlinedIcon from "@mui/icons-material/HandymanOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import SwapVertRoundedIcon from "@mui/icons-material/SwapVertRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import { Badge, Button, LinkButton, SkeletonRows, Stat, StatRow } from "@/components/base";
import { PedirCompraDialog } from "@/components/almacen/PedidosCompraPanel";
import { DialogoDevolucion } from "@/components/herramientas/EvidenciaPrestamo";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import IconoColor from "@/components/ui/IconoColor";
import { Money } from "@/components/ui/DataTable";
import {
  DIAS_SIN_CONTAR,
  ETIQUETA_MOVIMIENTO,
  ETIQUETA_PEDIDO,
  conUnidad,
  diaCercano,
  formularioDeFaltantes,
  numero,
  textoDeVuelta,
  tonoDeExistencia,
  type FilaBajoMinimo,
  type HerramientaPrestada,
  type ResumenAlmacen,
} from "@/lib/almacen-resumen-api";
import s from "./almacen.module.css";

const HERRAMIENTAS = "/erp/almacen/herramientas";
const HORA = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });

export type DestinoDelResumen = "inventario" | "movimientos" | "valuacion" | "conteos";

/** Lo primero que se ve en Almacén (maqueta del 24-12-2026): qué frena una obra, qué se movió hoy, qué anda prestado y qué conteo toca. */
export default function Resumen({
  token,
  datos,
  puedePedir,
  onIr,
  onConteo,
  onCambio,
}: {
  token: string;
  datos: ResumenAlmacen | null;
  /** Pedir a Compras: lo decide el servidor para quien mira. */
  puedePedir: boolean;
  onIr: (destino: DestinoDelResumen) => void;
  /** Abre la captura del conteo; sin id, la pestaña para programar uno. */
  onConteo: (id: number | null) => void;
  onCambio: () => void;
}) {
  const [pedir, setPedir] = useState<FilaBajoMinimo[] | null>(null);
  const [recibir, setRecibir] = useState<HerramientaPrestada | null>(null);

  const herramientas = datos?.herramientas ?? null;
  // Solo a quien le toca contestarlas; a los demás el enlace no los llevaría a nada.
  const porContestar = datos?.puede.recibirHerramientas ? (herramientas?.porAprobar ?? 0) : 0;
  const sinPedir = datos?.bajoMinimo.filter((f) => !f.pedido) ?? [];

  return (
    <div className={s.resumen}>
      <StatRow cols={4} ariaLabel="Cómo está el almacén">
        <Stat
          label={datos?.articulos === 1 ? "artículo" : "artículos"}
          value={numero(datos?.articulos ?? 0)}
          loading={!datos}
          icon={<Inventory2OutlinedIcon />}
          onClick={() => onIr("inventario")}
          ariaLabel="Ver el inventario"
        />
        <Stat
          label="bajo el mínimo"
          value={datos?.bajoMinimo.length ?? 0}
          onClick={datos?.bajoMinimo.length ? () => irALista("alm-minimo") : undefined}
          loading={!datos}
          icon={<WarningAmberRoundedIcon />}
          iconTone={datos?.bajoMinimo.length ? "danger" : "success"}
        />
        {datos && !herramientas ? (
          <Stat
            label="movimientos hoy"
            value={datos.movimientosDeHoy.total}
            icon={<SwapVertRoundedIcon />}
            iconTone="info"
            onClick={() => onIr("movimientos")}
            ariaLabel="Ver los movimientos"
          />
        ) : (
          <Stat
            label={herramientas?.tarde ? `herramientas prestadas · ${herramientas.tarde} tarde` : "herramientas prestadas"}
            value={herramientas?.prestadas ?? 0}
            loading={!datos}
            icon={<HandymanOutlinedIcon />}
            iconTone={herramientas?.tarde ? "warning" : "info"}
            href={`${HERRAMIENTAS}?tab=requests`}
            ariaLabel="Ver las herramientas prestadas"
          />
        )}
        {datos && !datos.valor ? (
          <Stat
            label={datos.conteo.abiertos === 1 ? "conteo abierto" : "conteos abiertos"}
            value={datos.conteo.abiertos}
            icon={<ChecklistRoundedIcon />}
            iconTone="neutral"
            onClick={() => onIr("conteos")}
            ariaLabel="Ver los conteos"
          />
        ) : (
          <Stat
            label="valor del inventario"
            value={<Money value={datos?.valor?.total ?? 0} compact />}
            hint={datos?.valor?.sinCosto ? `${datos.valor.sinCosto} sin costo capturado` : undefined}
            loading={!datos}
            icon={<AttachMoneyRoundedIcon />}
            iconTone="neutral"
            onClick={() => onIr("valuacion")}
            ariaLabel="Ver la valuación"
          />
        )}
      </StatRow>

      <div className={s.columnas}>
        <div className={s.columna}>
          <section className={s.tarjeta} aria-labelledby="alm-minimo">
            <header className={s.cabeza}>
              <div>
                <h2 id="alm-minimo">Bajo el mínimo</h2>
                <p>Lo que puede frenar una obra</p>
              </div>
              {puedePedir && sinPedir.length > 1 ? (
                <Button variant="primary" onClick={() => setPedir(sinPedir)}>
                  Pedir los {sinPedir.length} a Compras
                </Button>
              ) : null}
            </header>
            {!datos ? (
              <SkeletonRows rows={4} />
            ) : datos.bajoMinimo.length === 0 ? (
              <p className={s.vacio}>
                <CheckRoundedIcon aria-hidden /> Todo está por arriba de su mínimo.
              </p>
            ) : (
              <ul className={`${s.filas} ${s.minimos}`}>
                {datos.bajoMinimo.map((f) => (
                  <li key={f.stockLevelId} className={s.minimo}>
                    <IconoColor clave="erp-almacen" size={34} />
                    <span className={s.texto}>
                      <strong>{f.producto}</strong>
                      <span>{f.lugar}</span>
                    </span>
                    <span className={s.nivel} data-tono={tonoDeExistencia(f)}>
                      <span>
                        <b>{f.agotado ? "Agotado" : conUnidad(f.existencia, f.unidad)}</b>
                        <span>mínimo {numero(f.minimo)}</span>
                      </span>
                      <span
                        className={s.barra}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={f.minimo}
                        aria-valuenow={f.existencia}
                        aria-label={`Hay ${numero(f.existencia)} de ${conUnidad(f.minimo, f.unidad)}`}
                      >
                        <span style={{ width: `${f.minimo > 0 ? Math.min(100, (f.existencia / f.minimo) * 100) : 0}%` }} />
                      </span>
                    </span>
                    <span className={s.hacer}>
                      {f.pedido ? (
                        <Badge tone="info" size="sm" dot title={f.pedido.folio}>
                          {ETIQUETA_PEDIDO[f.pedido.estado]}
                        </Badge>
                      ) : puedePedir ? (
                        <Button variant="secondary" onClick={() => setPedir([f])} aria-label={`Pedir ${f.producto}`}>
                          Pedir
                        </Button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={s.tarjeta} aria-labelledby="alm-movimientos">
            <header className={s.cabeza}>
              <h2 id="alm-movimientos">Movimientos de hoy</h2>
              <LinkButton onClick={() => onIr("movimientos")}>Ver todos</LinkButton>
            </header>
            {!datos ? (
              <SkeletonRows rows={3} />
            ) : datos.movimientosDeHoy.filas.length === 0 ? (
              <p className={s.vacio}>Hoy no ha entrado ni salido nada.</p>
            ) : (
              <ul className={s.filas}>
                {datos.movimientosDeHoy.filas.map((m) => (
                  <li key={m.id} className={s.movimiento}>
                    <Badge tone={ETIQUETA_MOVIMIENTO[m.clase].tono} size="sm" dot>
                      {ETIQUETA_MOVIMIENTO[m.clase].texto}
                    </Badge>
                    <span className={s.texto}>
                      <strong>
                        {conUnidad(m.cantidad, m.unidad)} · {m.producto}
                      </strong>
                      {m.destino ? <span>{m.destino}</span> : null}
                    </span>
                    {m.persona ? (
                      <span title={m.persona.nombre}>
                        <Persona nombre={m.persona.nombre} avatarUrl={m.persona.avatarUrl} tam={28} />
                        <span className="ui-sr-only">{m.persona.nombre}</span>
                      </span>
                    ) : (
                      <span />
                    )}
                    <time dateTime={m.hora}>{HORA.format(new Date(m.hora))}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className={s.columna}>
          {!datos || herramientas ? (
            <section className={s.tarjeta} aria-labelledby="alm-herramientas">
              <header className={s.cabeza}>
                <h2 id="alm-herramientas">Herramientas prestadas</h2>
                {herramientas ? (
                  <Link href={`${HERRAMIENTAS}?tab=requests`} className={s.enlace}>
                    {herramientas.prestadas} de {herramientas.total}
                  </Link>
                ) : null}
              </header>
              {!datos || !herramientas ? (
                <SkeletonRows rows={3} />
              ) : herramientas.filas.length === 0 ? (
                <p className={s.vacio}>
                  <CheckRoundedIcon aria-hidden /> Todas están en el almacén.
                </p>
              ) : (
                <ul className={s.prestadas}>
                  {herramientas.filas.map((h) => {
                    const vuelta = textoDeVuelta(h, datos.hoy);
                    return (
                      <li key={h.id} className={s.prestada}>
                        <IconoColor clave="erp-herramientas" size={34} />
                        <span className={s.texto}>
                          <strong title={`${h.herramienta} ${h.modelo}`}>{h.herramienta}</strong>
                          <span className={s.quien}>
                            <Persona nombre={h.persona.nombre} avatarUrl={h.persona.avatarUrl} tam={24} />
                            <span>
                              {h.persona.nombre.split(" ").slice(0, 2).join(" ")} · desde {diaCercano(h.desde, datos.hoy)}
                            </span>
                          </span>
                        </span>
                        <Badge tone={vuelta.tono} size="sm" dot>
                          {vuelta.texto}
                        </Badge>
                        {datos.puede.recibirHerramientas ? (
                          <Button variant="secondary" onClick={() => setRecibir(h)} aria-label={`Recibir ${h.herramienta}`}>
                            Recibir
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              {herramientas && (porContestar > 0 || herramientas.prestadas > herramientas.filas.length) ? (
                <p className={s.pie}>
                  {porContestar > 0 ? (
                    <Link href={`${HERRAMIENTAS}?tab=approvals`} className={s.enlace}>
                      {porContestar === 1 ? "1 solicitud espera respuesta" : `${porContestar} solicitudes esperan respuesta`}
                    </Link>
                  ) : (
                    <Link href={`${HERRAMIENTAS}?tab=requests`} className={s.enlace}>
                      Ver las {herramientas.prestadas}
                    </Link>
                  )}
                </p>
              ) : null}
            </section>
          ) : null}

          {datos ? <Conteo datos={datos} onConteo={onConteo} /> : null}

          {datos && !datos.valor ? (
            <p className={s.candado}>
              <LockOutlinedIcon aria-hidden />
              El valor del inventario solo lo ve quien tiene «Ver precios». Los demás ven piezas, no pesos.
            </p>
          ) : null}
        </div>
      </div>

      {pedir ? (
        <PedirCompraDialog
          token={token}
          inicial={formularioDeFaltantes(pedir)}
          onClose={() => setPedir(null)}
          onListo={async () => {
            setPedir(null);
            onCambio();
          }}
        />
      ) : null}
      <DialogoDevolucion
        token={token}
        prestamo={
          recibir
            ? {
                id: recibir.id,
                toolName: recibir.herramienta,
                detalle: [recibir.modelo, recibir.serie].filter(Boolean).join(" · "),
                persona: recibir.persona.nombre,
                fotosEntrega: recibir.fotosEntrega,
                entregadaEl: recibir.entregadaEl,
              }
            : null
        }
        onCerrar={() => setRecibir(null)}
        onListo={(mensaje) => {
          toast.success(mensaje);
          onCambio();
        }}
      />
    </div>
  );
}

function Conteo({ datos, onConteo }: { datos: ResumenAlmacen; onConteo: (id: number | null) => void }) {
  const { toca, diasDesdeElUltimo } = datos.conteo;
  const ultimo =
    diasDesdeElUltimo == null
      ? "nunca se ha contado"
      : diasDesdeElUltimo === 0
        ? "el último fue hoy"
        : diasDesdeElUltimo === 1
          ? "el último fue ayer"
          : `el último fue hace ${diasDesdeElUltimo} días`;
  // Contado hace poco y nada programado: no hay nada que decir.
  if (!toca && diasDesdeElUltimo != null && diasDesdeElUltimo < DIAS_SIN_CONTAR) return null;
  if (!toca && !datos.articulos) return null;
  // Quien no puede programarlo no puede hacer nada con el aviso.
  if (!toca && !datos.puede.mover) return null;
  return (
    <section className={`${s.tarjeta} ${s.conteo}`} aria-label="Conteo del almacén">
      <span className={s.sello} aria-hidden="true">
        <ChecklistRoundedIcon />
      </span>
      <span className={s.texto}>
        <strong>{toca ? `Conteo ${toca.empezado ? "a medias" : "pendiente"} · ${toca.almacen}` : "Hace falta un conteo"}</strong>
        <span>
          {toca
            ? `${toca.articulos === 1 ? "1 artículo" : `${toca.articulos} artículos`}${toca.empezado ? "" : `, para ${diaCercano(toca.para, datos.hoy)}`} · ${ultimo}`
            : ultimo.charAt(0).toUpperCase() + ultimo.slice(1)}
        </span>
      </span>
      {datos.puede.mover ? (
        <Button variant="secondary" onClick={() => onConteo(toca?.id ?? null)}>
          {toca ? (toca.empezado ? "Seguir conteo" : "Empezar conteo") : "Programar conteo"}
        </Button>
      ) : null}
    </section>
  );
}
