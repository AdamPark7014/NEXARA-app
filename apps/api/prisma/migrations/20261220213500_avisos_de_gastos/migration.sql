-- Avisos de gastos (plan a 10, ola 2, 20-12-2026): a quien pidió el gasto le llega si se autorizó, se rechazó,
-- se pagó o se regresó la decisión. Solo agrega valores al enum; no toca datos.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EXPENSE_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EXPENSE_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EXPENSE_PAID';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EXPENSE_REOPENED';
