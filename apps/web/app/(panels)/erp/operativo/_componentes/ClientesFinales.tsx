"use client";

/**
 * Comercial › Clientes finales (maqueta del 24-12-2026): a la izquierda la lista y, al lado, el elegido con sus ventas,
 * cotizaciones y documentos. En el teléfono, tocar uno abre su pantalla.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import {
  Alert,
  Button,
  EmptyState,
  FilterChip,
  FilterChips,
  LinkButton,
  ListaDeTarjetas,
  MaestroDetalle,
  ModulePage,
  SearchInput,
  SkeletonRows,
  TarjetaFila,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { iniciales, listarClientesFinales, loUltimo, type ClienteFinalFila } from "@/lib/operativo-api";
import { useFiltrosEnUrl } from "@/lib/regreso";
import FormCliente from "./FormCliente";
import PanelCliente from "./PanelCliente";
import s from "./clientes.module.css";

const cuantas = (n: number, una: string, varias: string) => (
  <span>
    <b>{n}</b> {n === 1 ? una : varias}
  </span>
);

export default function ClientesFinales({
  franja,
  cuentas,
  onCambio,
}: {
  franja: ReactNode;
  cuentas?: { vigentes?: number; archivados?: number };
  /** Para las cifras de las pestañas. */
  onCambio: () => void;
}) {
  const { token } = useUser();
  const router = useRouter();
  const conDetalle = useConDetalle();
  const [archivados, setArchivados] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [filas, setFilas] = useState<ClienteFinalFila[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const peticion = useRef(0);
  /** El que pidió la dirección (`?cliente=12`): si está archivado hay que ir por él a la otra lista. */
  const pedido = useRef<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar.trim()), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  useFiltrosEnUrl({ cuales: archivados ? "archivados" : null, q: buscarYa, cliente: elegido ? String(elegido) : null }, (leidos) => {
    if (leidos.cuales === "archivados") setArchivados(true);
    if (leidos.q) {
      setBuscar(leidos.q);
      setBuscarYa(leidos.q);
    }
    if (Number(leidos.cliente)) {
      pedido.current = Number(leidos.cliente);
      setElegido(Number(leidos.cliente));
    }
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    try {
      const recibidas = await listarClientesFinales(token, { buscar: buscarYa, archivados });
      if (n !== peticion.current) return;
      const busca = pedido.current;
      pedido.current = null;
      if (busca && !archivados && !buscarYa && !recibidas.some((c) => c.id === busca)) {
        const guardados = await listarClientesFinales(token, { archivados: true }).catch(() => []);
        if (n !== peticion.current) return;
        if (guardados.some((c) => c.id === busca)) {
          setArchivados(true);
          return;
        }
      }
      setFilas(recibidas);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar los clientes."));
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, buscarYa, archivados]);
  useEffect(() => void cargar(), [cargar]);

  const refrescar = () => {
    onCambio();
    return cargar();
  };
  const cambiar = (v: boolean) => {
    setArchivados(v);
    setElegido(null);
  };
  /** El recién creado se abre: al lado si cabe, en su pantalla si no. */
  const abrir = (id: number) => {
    setNuevo(false);
    setArchivados(false);
    setBuscar("");
    setBuscarYa("");
    if (!conDetalle) {
      router.push(`/erp/operativo/clientes/${id}`);
      return;
    }
    setElegido(id);
    setVuelta((v) => v + 1);
    void refrescar();
  };

  const { abierta, retener } = useFilaAbierta({ activo: conDetalle, todas: filas ?? [], visibles: filas ?? [], elegida: elegido, filtro: `${archivados}|${buscarYa}` });
  const alta = (
    <Button variant="primary" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setNuevo(true)}>
      Nuevo cliente final
    </Button>
  );

  return (
    <>
      <ModulePage
        franja={franja}
        area="Comercial · Clientes finales"
        title="Clientes finales"
        description="Ventas sueltas, aunque sea una computadora. No son clientes de proyecto ni de servicio."
        // Sin clientes, el botón es el del centro: dos iguales compiten.
        primaryAction={filas?.length === 0 && !abierta && !buscarYa && !archivados ? null : alta}
        card={false}
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
      >
        <div className={s.filtros}>
          <FilterChips ariaLabel="Vigentes o archivados">
            <FilterChip active={!archivados} count={cuentas?.vigentes} dot="success" onClick={() => cambiar(false)}>
              Vigentes
            </FilterChip>
            <FilterChip active={archivados} count={cuentas?.archivados} dot="neutral" onClick={() => cambiar(true)}>
              Archivados
            </FilterChip>
          </FilterChips>
          <SearchInput placeholder="Cliente, contacto, teléfono o RFC" aria-label="Buscar clientes finales" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </div>

        {!filas ? (
          error ? null : (
            <SkeletonRows rows={6} label="Cargando clientes finales" />
          )
        ) : filas.length || abierta ? (
          <MaestroDetalle
            etiqueta="El cliente elegido"
            detalle={
              abierta && token ? (
                <PanelCliente
                  key={abierta.id}
                  token={token}
                  id={abierta.id}
                  version={`${abierta.updatedAt}|${abierta.ventas}|${abierta.cotizaciones}|${vuelta}`}
                  onCambio={() => {
                    retener(abierta);
                    void refrescar();
                  }}
                />
              ) : null
            }
          >
            <div className={s.columna} aria-busy={cargando || undefined}>
              <ListaDeTarjetas etiqueta="Clientes finales">
                {filas.map((c) => (
                  <TarjetaFila
                    key={c.id}
                    href={`/erp/operativo/clientes/${c.id}`}
                    activa={abierta?.id === c.id}
                    onElegir={conDetalle ? () => setElegido(c.id) : undefined}
                  >
                    <span className={s.fila}>
                      <span className={s.siglas} aria-hidden>
                        {iniciales(c.nombre)}
                      </span>
                      <span className={s.texto}>
                        <b>{c.nombre}</b>
                        <span>{[c.contacto ?? c.telefono, loUltimo(c.ultimo)].filter(Boolean).join(" · ") || "Sin contacto ni ventas todavía"}</span>
                      </span>
                      <span className={s.cifras}>
                        {cuantas(c.ventas, "venta", "ventas")}
                        {cuantas(c.cotizaciones, "cotización", "cotizaciones")}
                      </span>
                    </span>
                  </TarjetaFila>
                ))}
              </ListaDeTarjetas>
              {archivados || buscarYa ? null : (
                <p className={s.nota}>
                  <Ico nombre="file" size={17} />
                  <span>Una cotización que no es de un proyecto ni de un servicio llega aquí con «Mandar a… › Cliente final».</span>
                </p>
              )}
            </div>
          </MaestroDetalle>
        ) : buscarYa ? (
          <EmptyState
            tone="neutral"
            title="Nadie con esa búsqueda"
            description={archivados ? "Tampoco está entre los archivados con ese dato." : "Prueba con otro dato o busca entre los archivados."}
            action={
              archivados ? (
                <Button onClick={() => setBuscar("")}>Quitar la búsqueda</Button>
              ) : (
                <Button onClick={() => cambiar(true)}>Buscar en archivados</Button>
              )
            }
          />
        ) : archivados ? (
          <EmptyState
            tone="neutral"
            title="Sin clientes archivados"
            description="Los que archives quedan aquí con sus ventas y se pueden reactivar."
            action={<Button onClick={() => cambiar(false)}>Ver los vigentes</Button>}
          />
        ) : (
          <EmptyState tone="neutral" title="Sin clientes finales" description="Quien te compra algo suelto, sin proyecto ni póliza de servicio." action={alta} />
        )}
      </ModulePage>
      {nuevo ? <FormCliente onCerrar={() => setNuevo(false)} onListo={(c) => abrir(c.id)} /> : null}
    </>
  );
}
