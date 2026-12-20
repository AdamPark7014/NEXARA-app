-- «Sistema» de la actividad (Adam, 20-12-2026): sobre qué sistema se trabaja. Solo agrega; nada se borra ni se reescribe.
ALTER TABLE "Activity" ADD COLUMN IF NOT EXISTS "sistema" VARCHAR(80);
