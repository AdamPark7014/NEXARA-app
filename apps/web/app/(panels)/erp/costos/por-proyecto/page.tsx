"use client";

/**
 * Costos · Por proyecto. Solo CEO y contadora: cuánto va costando cada proyecto, qué cotizaciones ya
 * traen horas sin tener proyecto y cuánta mano de obra sigue sin ligar. Contrato: `/api/costos/proyectos`.
 */

import { useCallback, useEffect, useState } from "react";
import BusinessCenterOutlinedIcon from "@mui/icons-material/BusinessCenterOutlined";
import EngineeringOutlinedIcon from "@mui/icons-material/EngineeringOutlined";
import PercentRoundedIcon from "@mui/icons-material/PercentRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import { useUser } from "@/components/UserContext";
import { Alert, ButtonLink, EmptyState, LinkButton, SkeletonRows, Stat, StatRow } from "@/components/base";
import { CostosSinRespuesta, PaginaCostos, c, useAccesoCostos } from "@/components/costos/piezas";
import { formatApiError } from "@/lib/erp-api";
import { puedeEntrarAModulo } from "@/lib/user-access";
import {
  getListaProyectos,
  horas,
  pct,
  pesos,
  rutaProyectoDesdeCotizacion,
  type ListaProyectos,
} from "@/lib/costos";

export default function CostosPorProyecto() {
  const { token, user } = useUser();
  const verProyectos = puedeEntrarAModulo(user, "erp-proyectos");
  const acceso = useAccesoCostos(token);
  const [datos, setDatos] = useState<ListaProyectos | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      setDatos(await getListaProyectos(token));
    } catch (e) {
      setError(formatApiError(e, "No se pudieron leer los costos."));
    }
  }, [token]);
  useEffect(() => {
    if (acceso?.veTodo) void cargar();
  }, [acceso?.veTodo, cargar]);

  if (acceso?.sinRespuesta) return <CostosSinRespuesta acceso={acceso} titulo="Costos por proyecto" />;

  if (acceso && !acceso.veTodo) {
    return (
      <PaginaCostos acceso={acceso} titulo="Costos por proyecto">
        <EmptyState
          tone="neutral"
          title="Esta vista es de dirección y contabilidad"
          description="Los costos de tus proyectos están en la pestaña Costos de cada uno."
        />
      </PaginaCostos>
    );
  }

  const mo = datos?.manoDeObra;
  const pctSinLigar = mo && mo.importe > 0 ? Math.round((mo.importeSinLigar / mo.importe) * 1000) / 10 : null;

  const cargando = !mo && !error;
  const mucho = Boolean(pctSinLigar && pctSinLigar > 20);
  return (
    <PaginaCostos
      acceso={acceso}
      titulo="Costos por proyecto"
      subtitulo="Se calculan de noche con lo que la operación registra. No cambian nómina, facturas ni pólizas."
      acciones={verProyectos ? <ButtonLink href="/erp/proyectos">Ver proyectos y margen real</ButtonLink> : null}
      cifras={
        <StatRow cols={4} ariaLabel="Mano de obra">
          <Stat label={`mano de obra real · ${horas(mo?.horas)}`} value={pesos(mo?.importe)} loading={cargando} icon={<EngineeringOutlinedIcon />} iconTone="info" />
          <Stat
            label={`sin ligar a nada · ${horas(mo?.horasSinLigar)}`}
            value={pesos(mo?.importeSinLigar)}
            loading={cargando}
            icon={<WarningAmberRoundedIcon />}
            iconTone={mucho ? "danger" : "success"}
            href="/erp/costos?periodo=todo"
          />
          <Stat label={`trabajo interno · ${horas(mo?.horasInternas)}`} value={pesos(mo?.importeInterno)} loading={cargando} icon={<BusinessCenterOutlinedIcon />} iconTone="violet" />
          <Stat label="de la mano de obra sigue sin ligar" value={pct(pctSinLigar)} loading={cargando} icon={<PercentRoundedIcon />} iconTone={mucho ? "danger" : "success"} />
        </StatRow>
      }
      aviso={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {cargando ? <SkeletonRows rows={4} label="Cargando costos" /> : null}
      {datos?.cotizacionesSinProyecto.length ? (
        <section className={`${c.card} ${c.scroll}`} aria-label="Cotizaciones con horas y sin proyecto">
          <h2 className={c.cardTitle}>Cotizaciones con horas y sin proyecto</h2>
          <table className={c.tabla}>
            <thead>
              <tr>
                <th>Cotización</th>
                <th className={c.der}>Costo hasta hoy</th>
                <th aria-label="Acción" />
              </tr>
            </thead>
            <tbody>
              {datos.cotizacionesSinProyecto.map((q) => (
                <tr key={q.id}>
                  <td>
                    {q.nombre}
                    <small>{q.folio}</small>
                  </td>
                  <td className={c.der}>{pesos(q.costo)}</td>
                  <td className={c.der}>
                    <ButtonLink href={rutaProyectoDesdeCotizacion(q.id, q.clienteId)} variant="secondary" size="sm">
                      Se ganó: crear proyecto
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={c.hint}>Lo gastado en la cotización pasa solo al proyecto que nazca de ella. Si no se gana, es costo de venta.</p>
        </section>
      ) : datos ? (
        <EmptyState
          tone="success"
          title="Ninguna cotización con horas se quedó sin proyecto"
          description="Lo que cuesta cada proyecto está en su pestaña Costos y en el listado de Proyectos."
        />
      ) : null}
    </PaginaCostos>
  );
}
