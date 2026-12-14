"use client";

/** Clientes de servicio archivados: ya no se atienden, pero su historial se conserva. */
import Link from "next/link";
import { useEffect, useState } from "react";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import { Alert, Card, ModulePage } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { cuando, mensajeError, serviciosApi } from "@/lib/servicios-api";
import s from "../servicios.module.css";

type Fila = { id: number; nombre: string; prefijo: string; archivadoEn: string; tickets: number };

export default function ServiciosArchivados() {
  const { token } = useUser();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    serviciosApi
      .archivados(token)
      .then(setFilas)
      .catch((e) => setError(mensajeError(e, "No se pudieron cargar los archivados")));
  }, [token]);

  return (
    <ModulePage
      title="Clientes archivados"
      description="Ya no se atienden. Sus tickets y viáticos se conservan."
      icon={<Inventory2OutlinedIcon aria-hidden />}
      breadcrumbs={[{ label: "Servicios", href: "/erp/servicios" }, { label: "Archivados" }]}
      before={error ? <Alert tone="danger">{error}</Alert> : null}
      loading={filas === null && !error}
      empty={filas !== null && !filas.length}
      emptyState={{ icon: <Inventory2OutlinedIcon aria-hidden />, title: "No hay clientes archivados" }}
    >
      {filas?.length ? (
        <Card pad={false}>
          <ul className={s.lista}>
            {filas.map((f) => (
              <li key={f.id} className={s.listaFila}>
                <Link href={`/erp/servicios/${f.id}`} className={s.titulo}>
                  <span className={s.folio}>{f.prefijo}</span> {f.nombre}
                </Link>
                <span className={s.tenue}>
                  {f.tickets} tickets · archivado {cuando(f.archivadoEn)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </ModulePage>
  );
}
