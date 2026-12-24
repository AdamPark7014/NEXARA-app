"use client";

import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import { ButtonLink } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { canUserAccessPath } from "@/lib/user-access";

/** Reportes no está en el menú: se entra desde los módulos, y solo le sale a quien puede descargar alguno. */
export default function EntradaAReportes() {
  const { user } = useUser();
  const { hidden, listo } = useHiddenModuleIds();
  if (!listo || hidden.has("exports") || !canUserAccessPath(user, "/erp/exports")) return null;
  return (
    <ButtonLink href="/erp/exports" iconStart={<FileDownloadOutlinedIcon aria-hidden />}>
      Reportes
    </ButtonLink>
  );
}
