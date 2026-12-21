-- Sección «Cotizaciones» en los documentos del proyecto (Adam, 21-12-2026): el archivo de una cotización
-- adjunto a una actividad del proyecto. Lleva precios: se protege como el contrato.
ALTER TYPE "ProjectDocumentKind" ADD VALUE IF NOT EXISTS 'COTIZACION';
