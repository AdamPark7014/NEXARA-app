"use client";

import { useParams } from "next/navigation";
import { EmptyState } from "@/components/base";
import EditorDocumento from "../_editor/EditorDocumento";

export default function DocumentoPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  if (!Number.isInteger(id) || id <= 0) return <EmptyState title="Documento no encontrado" description="Revisa el enlace." size="page" />;
  return <EditorDocumento key={id} id={id} />;
}
