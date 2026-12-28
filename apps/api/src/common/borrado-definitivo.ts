import { ForbiddenException } from '@nestjs/common';
import { esCeoChristian } from './ceo-user.js';
import {
  DIRECCION_GENERAL_EMAIL,
  PLATFORM_DEVELOPER_EMAIL,
  PLATFORM_OWNER_EMAIL,
  normalizePlatformEmail,
} from './platform-accounts.js';

/**
 * Borrado definitivo: que un registro desaparezca de la base.
 *
 * Adam (20-12-2026): «solo nivel CEO, Getzy, Christian o Adam deben poder eliminar stock… Iván solo pueda
 * marcar movimientos de salida, entrada… literal que desaparezcan de la db solo ellos niveles altos.
 * Revisa que en otras secciones sea la misma situación».
 *
 * Es por persona (correo o el id 1 de Christian que viene del JWT), no por rol ni por permiso: un rol
 * o un permiso se pueden dar de más; esta lista no. La cuenta de pruebas (Claudia) NO borra, igual que
 * con los mensajes del chat.
 *
 * Esta es la lista única. Todo `@Delete` de la API está en `SOLO_NIVEL_ALTO` (llama a
 * `assertBorradoDefinitivo`) o en `EXCEPCIONES_BORRADO` con su motivo; `borrado-definitivo.spec.ts`
 * lee los controladores y falla si aparece uno nuevo sin clasificar.
 */
export const BORRADO_DEFINITIVO_EMAILS: readonly string[] = [
  PLATFORM_OWNER_EMAIL, // Christian (CEO)
  DIRECCION_GENERAL_EMAIL, // Getzemani (Dirección General)
  PLATFORM_DEVELOPER_EMAIL, // Adam (desarrollo)
];

export type ActorBorrado = { id?: number | string | null; email?: string | null } | null | undefined;

export function puedeBorrarDefinitivo(actor: ActorBorrado): boolean {
  if (!actor) return false;
  if (BORRADO_DEFINITIVO_EMAILS.includes(normalizePlatformEmail(actor.email))) return true;
  return esCeoChristian(Number(actor.id));
}

export const BORRADO_DEFINITIVO_FORBIDDEN =
  'Solo dirección (Christian, Getzemani o Adam) puede borrar esto de forma definitiva.';

/** Lanza 403 si quien actúa no es nivel alto. `que` dice qué se intentó borrar («este artículo»). */
export function assertBorradoDefinitivo(actor: ActorBorrado, que?: string): void {
  if (puedeBorrarDefinitivo(actor)) return;
  throw new ForbiddenException(
    que
      ? `Solo dirección (Christian, Getzemani o Adam) puede borrar ${que} de forma definitiva.`
      : BORRADO_DEFINITIVO_FORBIDDEN,
  );
}

/**
 * Rutas que borran un registro de negocio y SOLO las hace el nivel alto. Clave: `archivo:ruta`
 * (la ruta tal como va en el decorador). Incluye rutas que no son `@Delete` pero borran.
 */
export const SOLO_NIVEL_ALTO: Readonly<Record<string, string>> = {
  'warehouse/stock.controller.ts:products/:productId': 'Artículo de almacén con su existencia y movimientos',
  'warehouse/stock.controller.ts:empaques/:id': 'Presentación de compra de un artículo',
  'tool-requests/tool-requests.controller.ts:inventory/:id': 'Herramienta del inventario con su historial',
  'tool-requests/tool-requests.controller.ts::id': 'Solicitud de préstamo de herramienta',
  'activities/activities.controller.ts::id': 'Actividad (se oculta con deletedAt)',
  'users/users.controller.ts::id': 'Cuenta de usuario',
  'users/roles.controller.ts::id': 'Rol',
  'vehicles/vehicles.controller.ts:inventory/:id': 'Vehículo del inventario',
  'costos/vehiculos/costos-vehiculos.controller.ts::id/servicios/:servicioId': 'Servicio de un vehículo',
  'costos/vehiculos/costos-vehiculos.controller.ts::id/cargas/:cargaId': 'Carga de combustible',
  'costos/vehiculos/costos-vehiculos.controller.ts::id/documentos/:documentoId': 'Documento de un vehículo',
  'evidences/evidences.controller.ts::id': 'Evidencia ya revisada o ajena',
  'fines/fines.controller.ts::id': 'Multa',
  'projects/projects.controller.ts::id': 'Proyecto (y su alias POST :id/delete)',
  'servicios/servicios.controller.ts:clientes/:id': 'Cliente de servicio',
  'ventas/ventas-clientes.controller.ts::id': 'Cliente',
  'ventas/ventas-leads.controller.ts::id': 'Prospecto',
  'ventas/ventas-oportunidades.controller.ts::id': 'Oportunidad de venta',
  'meetings/grabacion.controller.ts::id': 'Grabación y transcripción de una reunión',
};

/**
 * `@Delete` que no son borrado definitivo de un registro de negocio, con el porqué. Si dudas, no
 * lo pongas aquí: pásalo a `SOLO_NIVEL_ALTO`.
 */
export const EXCEPCIONES_BORRADO: Readonly<Record<string, string>> = {
  // Lo propio de cada quien (no es dato de la empresa)
  'devices/devices.controller.ts:voip-token': 'Token del teléfono propio',
  'devices/devices.controller.ts:web-push': 'Suscripción de avisos propia',
  'devices/devices.controller.ts:push-token': 'Token de avisos propio',
  'notifications/notifications.controller.ts::id': 'Aviso propio',
  'user-preferences/user-preferences.controller.ts::key': 'Preferencia propia',
  'me/que-sigue.controller.ts:pendientes/:id': 'Pendiente personal',
  'me/mi-perfil.controller.ts:dispositivos/:id': 'Cerrar una sesión propia (la fila de la sesión se queda, con revokedAt)',
  'chat/chat.controller.ts:channels/:id/leave': 'Salir de un canal (no borra el canal)',
  'chat/chat.controller.ts:messages/:id': 'Regla propia del chat: el mensaje propio en su ventana; ajenos solo Christian',
  'chat/chat.controller.ts:stickers/:id': 'Sticker propio de la colección; los ya mandados se siguen viendo',
  'ai/asistente-chat/asistente-chat.controller.ts:conversacion': 'Conversación propia con el asistente',
  'ai/asistente-chat/asistente-chat.controller.ts:conocimiento/:id': 'Texto de ayuda del asistente que capturó quien lo borra',
  'ventas/ventas-reportes.controller.ts:notificaciones/:id': 'Aviso de ventas propio',
  'evidences/evidences.controller.ts:self/:id': 'Evidencia propia aún Pendiente (nadie la ha revisado)',
  'client-portal/client-portal.controller.ts:branches/:id': 'Sucursal que el cliente dio de alta en su portal',
  // Quitar una relación: la persona o el registro siguen en la base
  'chat/chat.controller.ts:channels/:id/members/:userId':
    'Quitar a alguien de un grupo: el servidor solo deja a quien creó el grupo o a dirección (motivoParaNoQuitar); sus mensajes se quedan y se le puede volver a agregar',
  'activities/activity-team.controller.ts::userId': 'Quitar a alguien del equipo de una actividad',
  'projects/operational-projects.controller.ts::projectId/engineers/:engineerId': 'Quitar ingeniero de un proyecto',
  'projects/proyectos-profesional.controller.ts::id/equipo/:userId': 'Quitar a alguien del equipo del proyecto',
  'ai/mesa-clientes/mesa-clientes.controller.ts::leadId/personas/:userId': 'Quitar a alguien de un prospecto',
  'accounting/mesa-contable/mesa-contable.controller.ts:vinculos/:id': 'Deshacer el vínculo pago–gasto',
  'costos/costos.controller.ts:por-ligar/:activityId': 'Deshacer la liga de costos de una actividad',
  'ventas/ventas-clientes.controller.ts::id/sectors/:sector': 'Quitar un sector al cliente',
  'warehouse/stock.controller.ts:lots/:id': 'Lote mal capturado: el servidor solo lo borra si no tiene movimientos',
  'integra/integra.controller.ts:people/:id/link': 'Desvincular persona del control de acceso',
  'hr/expediente/expediente.controller.ts:documentos/:id':
    'Quitar un documento del expediente: el archivo se conserva y su dirección queda en la línea de tiempo; RH o dirección (o la propia persona mientras nadie lo revisa)',
  // Borrado lógico (el registro se queda con deletedAt o se desactiva)
  'accounting/invoices.controller.ts::id': 'Lógico: factura en borrador o cancelada, la contadora',
  'expenses/expenses.controller.ts::id': 'Lógico: gasto no pagado',
  'employee-payments/employee-payments.controller.ts::id': 'Lógico: anula el pago con póliza, solo dirección',
  'documentos/documentos.controller.ts::id': 'Lógico: borrador propio sin emitir',
  'activities/attachments/activity-attachments.controller.ts::adjuntoId': 'Lógico: archivo adjunto',
  'costos/costos.controller.ts:fichas/:id': 'Lógico: desactiva la ficha de tarifa',
  'projects/operational-projects.controller.ts::id': 'Lógico y ya solo dirección (canDeleteOrDeactivateClient)',
  // Decisiones o agenda que alguien con ese papel deshace
  'attendance/attendance.controller.ts:justificaciones/:id': 'Desjustificar una falta: Adam se lo dio a RH (18-12)',
  'employee-payments/control-nomina.controller.ts:descuentos/:id': 'Quitar un descuento de la nómina aún abierta',
  'guardias/guardias.controller.ts::id': 'Quitar una guardia programada (agenda)',
  'festivos/festivos.controller.ts::fecha': 'Quitar un día festivo del calendario',
  'projects/proyectos-profesional.controller.ts::id/hitos/:hitoId': 'Plan del proyecto: hito',
  'projects/proyectos-profesional.controller.ts::id/alcance/:itemId': 'Plan del proyecto: renglón de alcance',
  'projects/proyectos-profesional.controller.ts::id/requerimientos/:reqId': 'Plan del proyecto: requerimiento',
  'projects/proyectos-profesional.controller.ts::id/documentos/:docId': 'Plan del proyecto: documento adjunto',
  'ventas/ventas-order-templates.controller.ts::id': 'Plantilla de pedido (configuración)',
  'procurement/wholesale.controller.ts::supplierId/escalones/:id': 'Escalón de precio del mayorista (configuración)',
  'clients/clients.controller.ts::id': 'Ruta retirada: siempre contesta 400 y no borra nada',
  // Configuración técnica y contenido del sitio
  'company/company-api-keys.controller.ts::id': 'Revocar una llave de API (seguridad)',
  'webhooks/webhooks.controller.ts::id': 'Configuración técnica',
  'settings/settings.controller.ts::key': 'Ajuste de configuración',
  'case-studies/case-studies.controller.ts::id': 'Contenido del sitio público',
  'news/news.controller.ts::id': 'Contenido del sitio público',
  'contact-messages/contact-messages.controller.ts::id': 'Mensaje del formulario del sitio',
  // INTEGRA: espejo de los terminales de acceso del cliente; se borra en el aparato y aquí a la vez
  'integra/integra-edge.controller.ts:sites/:siteId/edge': 'INTEGRA: equipo de borde',
  'integra/integra.controller.ts:sites/:id': 'INTEGRA: sitio',
  'integra/integra.controller.ts:people/:id': 'INTEGRA: baja en los terminales',
  'integra/integra.controller.ts:people/:id/face': 'INTEGRA: rostro en los terminales',
  'integra/integra.controller.ts:people/:id/fingerprint': 'INTEGRA: huella en los terminales',
  'integra/integra.controller.ts:vehicles/:id': 'INTEGRA: placa en los terminales',
  'integra/integra.controller.ts:spaces-bookings/:id': 'INTEGRA: cancelar uso de espacio',
  'integra/integra.controller.ts:map-pins/:id': 'INTEGRA: marcador del mapa',
  'integra/integra.controller.ts:visitors/recurring/:id': 'INTEGRA: cancelar visita recurrente',
};
