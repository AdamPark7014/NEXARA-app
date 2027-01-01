"use client";

import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import { ButtonLink } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { canUserAccessPath } from "@/lib/user-access";

/** ¿Puede descargar algún reporte? */
export function usePuedeVerReportes(): boolean {
  const { user } = useUser();
  const { hidden, listo } = useHiddenModuleIds();
  return listo && !hidden.has("exports") && canUserAccessPath(user, "/erp/exports");
}

/** Reportes no está en el menú: se entra desde los módulos, y solo le sale a quien puede descargar alguno. */
export default function EntradaAReportes() {
  if (!usePuedeVerReportes()) return null;
  return (
    <ButtonLink href="/erp/exports" iconStart={<FileDownloadOutlinedIcon aria-hidden />}>
      Reportes
    </ButtonLink>
  );
}
