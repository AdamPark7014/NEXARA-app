-- A quien le asignan un ticket de servicio se le avisa (hasta hoy solo quedaba en el historial del ticket).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SERVICIO_ASIGNADO';
