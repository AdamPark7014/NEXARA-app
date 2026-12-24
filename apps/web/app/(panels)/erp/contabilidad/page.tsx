"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import AutorenewRoundedIcon from "@mui/icons-material/AutorenewRounded";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardHead,
  DateInput,
  EmptyState,
  Field,
  FieldGrid,
  LinkButton,
  ModulePage,
  SkeletonRows,
  Stat,
  StatRow,
  buttonClass,
} from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { filtrarGruposContabilidad, useResumenMesa } from "@/components/erp/ContabilidadSidebar";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import {
  PRESETS,
  cargarHoy,
  dineroDeTarjeta,
  errorDelRango,
  importeEn,
  nombreDelRango,
  otrasMonedas,
  rangoDe,
  type AtajoHoy,
  type HoyContable,
  type Rango,
  type TipoPendiente,
} from "@/lib/contabilidad-hoy";
import { hoyMx } from "@/lib/incidencias-rh";
import { MENOS, dineroCorto } from "@/lib/mesa-contable";
import { formatApiError } from "@/lib/erp-api";
import { contar, palabra } from "@/lib/plural";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { DESTINOS, PuestaEnMarcha, type PasoArranque } from "./_arranque";
import s from "./hoy.module.css";

const DE_PENDIENTE: Record<TipoPendiente, { icono: ReactNode; color: string }> = {
  COBRO: { icono: <FileDownloadOutlinedIcon />, color: "mal" },
  PAGO: { icono: <FileUploadOutlinedIcon />, color: "mal" },
  NOMINA: { icono: <BadgeOutlinedIcon />, color: "violeta" },
  TIMBRE: { icono: <ReceiptLongOutlinedIcon />, color: "aviso" },
  FACTURAR: { icono: <ReceiptLongOutlinedIcon />, color: "violeta" },
  BANCO: { icono: <AutorenewRoundedIcon />, color: "info" },
  CIERRE: { icono: <LockOutlinedIcon />, color: "neutro" },
};
const DE_ATAJO: Record<AtajoHoy["clave"], { icono: ReactNode; color: string; seccion: string }> = {
  cobrar: { icono: <FileDownloadOutlinedIcon />, color: "ok", seccion: "cxc" },
  pagar: { icono: <FileUploadOutlinedIcon />, color: "aviso", seccion: "cxp" },
  banco: { icono: <AutorenewRoundedIcon />, color: "info", seccion: "conciliacion" },
  facturas: { icono: <ReceiptLongOutlinedIcon />, color: "violeta", seccion: "facturas" },
  polizas: { icono: <DescriptionOutlinedIcon />, color: "azul", seccion: "polizas" },
  cierre: { icono: <LockOutlinedIcon />, color: "neutro", seccion: "cierres" },
};

const iguales = (a: Rango | null, b: Rango | null) => a?.from === b?.from && a?.to === b?.to;

/** Portada de Contabilidad (maqueta del 24-12-2026): lo urgente arriba y cobrar, pagar o cuadrar a un toque. */
export default function ContabilidadHoyPage() {
  const { user, isContextReady } = useUser();
  const token = user?.token ?? "";
  const pathname = usePathname() ?? "";
  const resumen = useResumenMesa(true, pathname);
  /** `null` = el mes en curso, que es lo de siempre y no ensucia la dirección. */
  const [rango, setRango] = useState<Rango | null>(null);
  const [borrador, setBorrador] = useState<Rango | null>(null);
  const [avisoRango, setAvisoRango] = useState<ReturnType<typeof errorDelRango>>(null);
  const [data, setData] = useState<HoyContable | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const peticion = useRef(0);

  useFiltrosEnUrl({ desde: rango?.from, hasta: rango?.to }, (leidos) => {
    const r = { from: leidos.desde ?? "", to: leidos.hasta ?? "" };
    if (!errorDelRango(r)) setRango(r);
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    try {
      const r = await cargarHoy(token, rango);
      if (n !== peticion.current) return;
      setData(r);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudo cargar Contabilidad."));
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, rango]);
  useEffect(() => {
    if (isContextReady) void cargar();
  }, [isContextReady, cargar]);

  const hoy = data?.hoy ?? hoyMx();
  const periodo = data?.periodo ?? rango ?? rangoDe("mes", hoy);
  const { nombre: dicho, enCurso } = nombreDelRango(periodo, hoy);

  const elegir = (r: Rango | null) => setRango(r && !iguales(r, rangoDe("mes", hoy)) ? r : null);
  const aplicar = () => {
    if (!borrador) return;
    const mal = errorDelRango(borrador);
    setAvisoRango(mal);
    if (mal) return;
    elegir(borrador);
    setBorrador(null);
  };

  const c = data?.cifras;
  const espera = !data && !error;
  /** Cuatro cifras: la nómina solo a quien la ve; en su lugar, lo que falta por facturar. */
  const cifras = [
    ...(!c || c.banco
      ? [
          <Stat
            key="banco"
            label="en el banco hoy"
            value={c?.banco ? dineroDeTarjeta(c.banco.total) : "—"}
            hint={c?.banco ? otrasMonedas(c.banco) : null}
            loading={espera}
            icon={<AccountBalanceOutlinedIcon />}
            iconTone="violet"
            href="/erp/banking"
          />,
        ]
      : []),
    <Stat
      key="deben"
      label="me deben"
      value={c ? dineroDeTarjeta(c.meDeben.total) : "—"}
      hint={c ? otrasMonedas(c.meDeben) : null}
      loading={espera}
      icon={<FileDownloadOutlinedIcon />}
      iconTone="success"
      href="/erp/contabilidad/cuentas-por-cobrar"
    />,
    <Stat
      key="debo"
      label="debo pagar"
      value={c ? dineroDeTarjeta(c.deboPagar.total) : "—"}
      hint={c ? otrasMonedas(c.deboPagar) : null}
      loading={espera}
      icon={<FileUploadOutlinedIcon />}
      iconTone="warning"
      href="/erp/contabilidad/cuentas-por-pagar"
    />,
    ...(c?.nomina
      ? [
          <Stat
            key="nomina"
            label={palabra(c.nomina.borradores, "nómina en borrador", "nóminas en borrador")}
            value={c.nomina.borradores}
            icon={<BadgeOutlinedIcon />}
            iconTone="violet"
            href="/erp/contabilidad/pre-nomina"
          />,
        ]
      : [
          <Stat
            key="facturar"
            label="por facturar"
            value={c?.porFacturar ?? "—"}
            loading={espera}
            icon={<ReceiptLongOutlinedIcon />}
            iconTone="violet"
            href="/erp/contabilidad/por-facturar"
          />,
        ]),
    ...(c && !c.banco
      ? [
          <Stat
            key="borradores"
            label={palabra(c.borradores, "factura sin terminar", "facturas sin terminar")}
            value={c.borradores}
            icon={<DescriptionOutlinedIcon />}
            iconTone="neutral"
            href="/erp/contabilidad/facturas"
          />,
        ]
      : []),
  ];

  const pasos: PasoArranque[] = useMemo(() => {
    const estado = (listo?: boolean) => (listo === undefined ? ("desconocido" as const) : listo ? ("listo" as const) : ("pendiente" as const));
    const a = data?.arranque;
    return [
      {
        id: "cuentas",
        titulo: "Listar las cuentas del negocio",
        porque: "Banco, clientes, proveedores, gastos: sin esa lista no se puede anotar nada.",
        destino: DESTINOS.catalogoCuentas,
        estado: estado(a?.cuentas),
      },
      {
        id: "periodo",
        titulo: "Abrir el mes en curso",
        porque: "Dice en qué fechas se puede cobrar, pagar y anotar.",
        destino: DESTINOS.periodoFiscal,
        estado: estado(a?.periodo),
      },
      {
        id: "banco",
        titulo: "Dar de alta la cuenta del banco",
        porque: "Para ver cuánto hay y cuadrarlo con el estado de cuenta.",
        destino: DESTINOS.cuentaBancaria,
        estado: estado(a?.banco),
      },
    ];
  }, [data]);
  const sinNada =
    !!data &&
    !data.pendientes.length &&
    !data.cifras.banco?.total &&
    !data.cifras.meDeben.facturas &&
    !data.cifras.deboPagar.facturas &&
    !data.mes.entro &&
    !data.mes.salio;
  const empezando = sinNada && pasos.some((p) => p.estado === "pendiente");

  const enAtajos = new Set(data?.atajos.map((a) => DE_ATAJO[a.clave].seccion));
  const demas = filtrarGruposContabilidad(user)
    .flatMap((g) => g.items)
    .filter((i) => i.id !== "home" && i.id !== "reportes" && !enAtajos.has(i.id) && (i.id !== "prenomina" || data?.acceso.nomina));

  return (
    <>
      <ModulePage
        card={false}
        area={`Contabilidad · ${dicho}`}
        title="¿Qué hay que hacer hoy?"
        description={
          data && !data.acceso.facturar ? "Lo que no puede esperar, arriba. Puedes consultarlo todo." : "Lo que no puede esperar arriba; cobrar, pagar o cuadrar el banco a un toque."
        }
        secondaryActions={
          <>
            <Desplegable
              etiqueta="Cambiar el periodo"
              claseBoton={buttonClass("secondary")}
              boton={
                <>
                  <CalendarTodayOutlinedIcon aria-hidden /> Cambiar el periodo
                </>
              }
            >
              {(cerrar) => (
                <>
                  {PRESETS.map((p) => {
                    const r = rangoDe(p.id, hoy);
                    const puesto = iguales(r, periodo);
                    return (
                      <OpcionDeMenu
                        key={p.id}
                        icono={puesto ? <Ico nombre="check" size={16} /> : <span className={s.hueco} aria-hidden />}
                        onClick={() => {
                          cerrar();
                          elegir(r);
                        }}
                      >
                        {p.nombre}
                        {puesto ? <span className="ui-sr-only">, elegido</span> : null}
                      </OpcionDeMenu>
                    );
                  })}
                  <OpcionDeMenu
                    icono={<Ico nombre="clock" size={16} />}
                    onClick={() => {
                      cerrar();
                      setAvisoRango(null);
                      setBorrador(periodo);
                    }}
                  >
                    Otras fechas
                  </OpcionDeMenu>
                </>
              )}
            </Desplegable>
            <ButtonLink href="/erp/contabilidad/reportes" iconStart={<BarChartRoundedIcon aria-hidden />}>
              Ver informes
            </ButtonLink>
          </>
        }
        stats={
          empezando ? undefined : (
            <StatRow cols={4} ariaLabel="El dinero de hoy">
              {cifras}
            </StatRow>
          )
        }
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
      >
        <div className={s.columnas} aria-busy={cargando || undefined}>
          <div className={s.columna}>
            {empezando ? (
              <Card aria-label="Para empezar">
                <CardHead title="Para empezar" subtitle="Todavía no hay dinero registrado. Deja listo lo básico, en este orden." />
                <PuestaEnMarcha pasos={pasos} />
              </Card>
            ) : (
              <section aria-labelledby="urgente">
                <h2 id="urgente" className={s.titulo}>
                  Lo que no puede esperar
                  {data?.pendientes.length ? <span>{contar(data.pendientes.length, "cosa")}</span> : null}
                </h2>
                {!data ? (
                  error ? (
                    <EmptyState size="compact" tone="neutral" title="No se pudo revisar" description="Vuelve a intentarlo con el aviso de arriba." />
                  ) : (
                    <SkeletonRows rows={4} label="Revisando lo que no puede esperar" />
                  )
                ) : data.pendientes.length ? (
                  <ul className={s.pendientes}>
                    {data.pendientes.map((p) => (
                      <li key={p.clave} className={s.pendiente}>
                        <span className={s.ico} data-color={(DE_PENDIENTE[p.tipo] ?? DE_PENDIENTE.CIERRE).color} aria-hidden="true">
                          {(DE_PENDIENTE[p.tipo] ?? DE_PENDIENTE.CIERRE).icono}
                        </span>
                        <span className={s.texto}>
                          <strong>{p.titulo}</strong>
                          <span>{p.detalle}</span>
                        </span>
                        {p.importe === null ? null : <span className={s.importe}>{importeEn(p.importe, p.moneda)}</span>}
                        <ButtonLink
                          size="sm"
                          href={p.href}
                          variant={p.accion === "Cobrar" || p.accion === "Pagar" ? "primary" : "secondary"}
                          aria-label={`${p.accion}: ${p.titulo}`}
                          className={s.accion}
                        >
                          {p.accion}
                        </ButtonLink>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    size="compact"
                    tone="success"
                    icon={<CheckCircleOutlineRoundedIcon />}
                    title="Nada urgente"
                    description="Nadie te debe de más, no hay pagos vencidos y el banco está cuadrado."
                  />
                )}
              </section>
            )}

            {data?.atajos.length ? (
              <section aria-labelledby="atajos">
                <h2 id="atajos" className={s.titulo}>
                  Atajos del día
                </h2>
                <ul className={s.atajos}>
                  {data.atajos.map((a) => (
                    <li key={a.clave}>
                      <Link href={a.href} className={s.atajo}>
                        <span className={s.ico} data-color={DE_ATAJO[a.clave].color} aria-hidden="true">
                          {DE_ATAJO[a.clave].icono}
                        </span>
                        <span className={s.texto}>
                          <strong>{a.titulo}</strong>
                          <span>{a.detalle}</span>
                        </span>
                        <ChevronRightRoundedIcon className={s.flecha} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <div className={s.columna}>
            {empezando ? null : <EnCorto data={data} dicho={dicho} enCurso={enCurso} fallo={!!error} />}
            {data && demas.length ? (
              <section className={s.demas} aria-labelledby="demas">
                <h2 id="demas" className={s.titulo}>
                  Todo lo demás
                </h2>
                <ul>
                  {demas.map((i) => {
                    const n = i.contador ? resumen?.[i.contador] : 0;
                    return (
                      <li key={i.id}>
                        <Link href={i.href}>
                          {i.label}
                          {n ? (
                            <span className={s.cuenta}>
                              {n}
                              <span className="ui-sr-only"> {palabra(n, "pendiente")}</span>
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </ModulePage>

      <Modal
        open={!!borrador}
        onClose={() => setBorrador(null)}
        title="Otras fechas"
        maxWidth={460}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBorrador(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={aplicar}>
              Ver esas fechas
            </Button>
          </>
        }
      >
        {borrador ? (
          <FieldGrid>
            <Field label="Desde" error={avisoRango?.campo === "from" ? avisoRango.mensaje : null}>
              <DateInput value={borrador.from} onChange={(e) => setBorrador({ ...borrador, from: e.target.value })} />
            </Field>
            <Field label="Hasta" error={avisoRango?.campo === "to" ? avisoRango.mensaje : null}>
              <DateInput value={borrador.to} onChange={(e) => setBorrador({ ...borrador, to: e.target.value })} />
            </Field>
          </FieldGrid>
        ) : null}
      </Modal>
    </>
  );
}

/** Lo que de verdad entró y salió en el periodo elegido. */
function EnCorto({ data, dicho, enCurso, fallo }: { data: HoyContable | null; dicho: string; enCurso: boolean; fallo: boolean }) {
  const m = data?.mes;
  const tope = m ? Math.max(m.entro, m.salio, 1) : 1;
  const filas = m
    ? [
        { id: "entro", nombre: "Entró", importe: m.entro, color: "ok" },
        { id: "salio", nombre: "Salió", importe: m.salio, color: "aviso" },
        m.quedo < 0 ? { id: "quedo", nombre: "Faltó", importe: m.quedo, color: "mal" } : { id: "quedo", nombre: "Quedó", importe: m.quedo, color: "violeta" },
      ]
    : [];
  return (
    <section className={s.corto} aria-labelledby="corto">
      <h2 id="corto" className={s.titulo}>
        {/^(Del|El) |^\d{4}$/.test(dicho) ? "Del periodo, en corto" : "Del mes, en corto"}
      </h2>
      {!m ? (
        fallo ? (
          <p className={s.nota}>No se pudo revisar.</p>
        ) : (
          <SkeletonRows rows={3} label="Sumando lo que entró y salió" />
        )
      ) : (
        <>
          <dl>
            {filas.map((f) => (
              <div key={f.id}>
                <dt>{f.nombre}</dt>
                <dd>{f.importe < 0 ? dineroCorto(f.importe).replace(MENOS, "") : dineroCorto(f.importe)}</dd>
                <span className={s.barra} aria-hidden="true">
                  <span data-color={f.color} style={{ width: `${Math.min(100, (Math.abs(f.importe) / tope) * 100)}%` }} />
                </span>
              </div>
            ))}
          </dl>
          {m.desglose.length > 1 ? (
            <p className={s.nota}>Salió en {m.desglose.map((d) => `${d.etiqueta.toLowerCase()} ${dineroCorto(d.importe)}`).join(", ")}.</p>
          ) : null}
          <p className={s.nota}>
            {dicho}
            {enCurso ? " hasta hoy" : ""}.{m.sinNomina ? " No incluye los pagos al personal." : ""} Lo de cada proyecto está en la pestaña Costos del proyecto.
          </p>
        </>
      )}
    </section>
  );
}
