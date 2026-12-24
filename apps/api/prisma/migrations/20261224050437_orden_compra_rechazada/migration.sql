-- Aviso «Orden de compra rechazada» para quien la hizo (se rechaza desde «Te toca decidir»).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PURCHASE_ORDER_REJECTED';
