-- Perfiles con excepciones (25-12-2026): las partes del perfil que esta persona no ve aunque su puesto las traiga.
-- Solo agrega; vacío = ve todo lo de su puesto, como hoy.
ALTER TABLE "User" ADD COLUMN "partesOcultas" TEXT[] DEFAULT ARRAY[]::TEXT[];
