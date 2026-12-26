package mx.nexara.mobile.nativeapp.ui.servicioportal

import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.CajaPortalVistaDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalEventoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalSucursalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalTicketDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Reglas del portal de servicio en la app (18-12-2026, paridad con la web `app/servicio/page.tsx`,
 * `components/servicios/SalaPortal.tsx` y `CajaFuerte.tsx`). Quién ve qué lo decide la API; aquí solo las palabras
 * que ve el cliente, el orden y lo que se puede tocar.
 */
object ServicioPortalRules {
    /** Rol que guarda la sesión de este portal (no es la de `portal/login` ni la del personal). */
    const val ROL_CLIENTE = "SERVICIO_CLIENTE"
    const val ROL_SUCURSAL = "SERVICIO_SUCURSAL"

    fun esSesion(user: SessionUser?): Boolean = user?.role == ROL_CLIENTE || user?.role == ROL_SUCURSAL

    fun esSucursal(user: SessionUser?): Boolean = user?.role == ROL_SUCURSAL

    /** Lo que ve el cliente: sin palabras internas. */
    fun estado(estado: String?): String = when (estado) {
        "ABIERTO" -> "Recibido"
        "ASIGNADO" -> "Técnico asignado"
        "EN_SITIO" -> "Técnico en sitio"
        "RESUELTO" -> "Resuelto · falta tu visto bueno"
        "CERRADO" -> "Cerrado"
        "CANCELADO" -> "Cancelado"
        else -> "En revisión"
    }

    fun tono(estado: String?): NxTone = when (estado) {
        "ABIERTO" -> NxTone.Info
        "ASIGNADO", "EN_SITIO" -> NxTone.Brand
        "RESUELTO" -> NxTone.Warning
        "CERRADO" -> NxTone.Success
        else -> NxTone.Neutral
    }

    fun categoria(c: String?): String? = when (c) {
        "POS" -> "Punto de venta"
        "CCTV" -> "Cámaras"
        "RED" -> "Red y cableado"
        "COMPUTO" -> "Cómputo"
        "ACCESO" -> "Control de acceso"
        "ELECTRICO" -> "Eléctrico"
        "OTRO" -> "Otro"
        else -> null
    }

    fun prioridad(p: String?): String? = when (p) {
        "BAJA" -> "Prioridad baja"
        "NORMAL" -> "Prioridad normal"
        "ALTA" -> "Prioridad alta"
        "URGENTE" -> "Urgente"
        else -> null
    }

    private val EVENTO = mapOf(
        "LEVANTADO" to "Levantado",
        "ASIGNADO" to "Técnico asignado",
        "REASIGNADO" to "Cambio de técnico",
        "ENTRADA" to "Llegó el técnico",
        "SALIDA" to "Salió el técnico",
        "RESUELTO" to "Resuelto",
        "CERRADO_CLIENTE" to "Diste el visto bueno",
        "REABIERTO_CLIENTE" to "Lo regresaste",
        "CERRAR" to "Cerrado",
        "REABRIR" to "Reabierto",
        "CORRECCION" to "Corregido",
        "CANCELAR" to "Cancelado",
    )

    fun evento(tipo: String?): String = EVENTO[tipo] ?: "Actualización"

    /** El seguimiento sin las fotos (van aparte) y con el detalle solo donde lo escribió el cliente o es la resolución. */
    fun seguimiento(eventos: List<ServicioPortalEventoDto>?): List<ServicioPortalEventoDto> =
        eventos.orEmpty().filter { !(it.tipo ?: "").startsWith("FOTO_") }

    fun detalleVisible(e: ServicioPortalEventoDto): String? {
        val t = e.tipo ?: return null
        return if (t == "RESUELTO" || t.endsWith("_CLIENTE")) e.detalle?.ifBlank { null } else null
    }

    fun porRevisar(filas: List<ServicioPortalTicketDto>): Int = filas.count { it.estado == "RESUELTO" }

    fun avisoPorRevisar(n: Int): String? = when {
        n <= 0 -> null
        n == 1 -> "Un ticket espera tu visto bueno."
        else -> "$n tickets esperan tu visto bueno."
    }

    fun sucursalCorta(s: ServicioPortalSucursalDto?): String? {
        if (s == null) return null
        return listOfNotNull(s.clave?.ifBlank { null }, s.nombre?.ifBlank { null }).joinToString(" · ").ifEmpty { null }
    }

    const val TODA_LA_CUENTA = "Toda la cuenta"

    fun sucursalLarga(s: ServicioPortalSucursalDto): String =
        (sucursalCorta(s) ?: "Sucursal") + (s.ciudad?.ifBlank { null }?.let { ", $it" } ?: "")

    // ── Levantar ticket ──────────────────────────────────────────────────────────────────────────────

    const val TITULO_MAX = 200
    const val DETALLE_MAX = 4000
    const val QUIEN_MAX = 120
    const val COMENTARIO_MAX = 600

    /** La cuenta del cliente con sucursales elige una; la sucursal no elige (es la suya). */
    fun pideSucursal(esSucursal: Boolean, sucursales: List<ServicioPortalSucursalDto>): Boolean =
        !esSucursal && sucursales.isNotEmpty()

    fun puedeLevantar(titulo: String, pideSucursal: Boolean, sucursalId: Long?): Boolean =
        titulo.isNotBlank() && (!pideSucursal || sucursalId != null)

    // ── Mensajes ─────────────────────────────────────────────────────────────────────────────────────

    /** Mismos colores que la web y que la sala del equipo (`ChatSala.colorArgb`). */
    fun colorCarril(clave: String): Long = when {
        clave == "cliente" -> 0xFF6EC6D9
        clave.startsWith("sucursal:") -> 0xFFFBC223
        else -> 0xFF8A94A6
    }

    fun nombreCarril(c: ServicioPortalCarrilDto): String =
        if (c.clave == "cliente") "Tu cuenta" else c.nombre?.ifBlank { null } ?: "Sucursal"

    fun tituloCarril(c: ServicioPortalCarrilDto?): String = when {
        c == null -> "Mensajes"
        c.clave == "cliente" -> "Tu cuenta con NEXARA"
        else -> c.nombre?.ifBlank { null } ?: "Sucursal"
    }

    fun avisoCarril(esSucursal: Boolean): String =
        "Te contesta tu equipo de NEXARA. " +
            if (esSucursal) "Solo tu sucursal y tu cuenta ven esta conversación." else "Cada sucursal ve solo la suya."

    /** Une lo nuevo sin repetir y en orden; el último id sirve para preguntar solo por lo nuevo. */
    fun juntar(previos: List<ServicioPortalMensajeDto>, nuevos: List<ServicioPortalMensajeDto>): List<ServicioPortalMensajeDto> {
        if (nuevos.isEmpty()) return previos
        val ya = previos.mapTo(HashSet()) { it.id }
        return (previos + nuevos.filter { it.id !in ya }).sortedBy { it.id }
    }

    /** Cada quinta vuelta (30 s) se pide toda la conversación: así se quita lo que el equipo borró o movió. */
    fun tocaCompleta(vuelta: Int): Boolean = vuelta % 5 == 0

    /** [completa]: [nuevos] es toda la conversación y manda sobre lo de antes; lo que llegó mientras contestaba ([hasta]) se queda. */
    fun alDia(previos: List<ServicioPortalMensajeDto>, nuevos: List<ServicioPortalMensajeDto>, hasta: Long?, completa: Boolean): List<ServicioPortalMensajeDto> =
        if (!completa || hasta == null) juntar(previos, nuevos) else juntar(previos.filter { it.id > hasta }, nuevos)

    fun esImagen(nombre: String): Boolean = Regex("\\.(jpe?g|png|webp|gif|heic)$", RegexOption.IGNORE_CASE).containsMatchIn(nombre)

    fun delCarril(mensajes: List<ServicioPortalMensajeDto>, carrilId: Long?): List<ServicioPortalMensajeDto> =
        if (carrilId == null) emptyList() else mensajes.filter { it.carrilId == carrilId }

    /** Vista previa de cada carril en la lista: el último mensaje, o qué es el carril si está vacío. */
    fun vistaPrevia(c: ServicioPortalCarrilDto, mensajes: List<ServicioPortalMensajeDto>): String {
        val u = mensajes.lastOrNull { it.carrilId == c.id }
        return when {
            u != null -> (if (u.deNexara == true) "NEXARA: " else "") + (u.cuerpo ?: "")
            c.clave == "cliente" -> "Lo general de tu cuenta"
            else -> "Sin mensajes"
        }
    }

    const val TEXTO_MAX = 4000

    /** Debajo del nombre del proyecto, en su conversación. */
    const val AVISO_PROYECTO = "Te contesta tu equipo de NEXARA."

    /** Cada cuánto se pregunta por lo nuevo mientras la pantalla está a la vista (la web: 6 s, sin socket). */
    const val SONDEO_MS = 6_000L

    // ── Caja fuerte ──────────────────────────────────────────────────────────────────────────────────

    const val VISIBLE_MS = 30_000L

    data class GrupoCaja(val titulo: String, val secretos: List<CajaSecretoDto>)

    /** Lo de la cuenta primero y luego cada sucursal (la sucursal solo ve la suya: lo decide la API). */
    fun gruposCaja(vista: CajaPortalVistaDto?): List<GrupoCaja> {
        if (vista == null) return emptyList()
        val generales = GrupoCaja("Generales de ${vista.cliente?.nombre?.ifBlank { null } ?: "tu cuenta"}", vista.cliente?.secretos.orEmpty())
        val sucursales = vista.sucursales.orEmpty().filter { it.activa != false }.map { s ->
            GrupoCaja(listOfNotNull(s.clave?.ifBlank { null }, s.nombre?.ifBlank { null }).joinToString(" · ").ifEmpty { "Sucursal" }, s.secretos.orEmpty())
        }
        return (listOf(generales) + sucursales).filter { it.secretos.isNotEmpty() }
    }

    /** La cuenta del cliente abre con la contraseña de su caja; la sucursal, con la de su entrada al portal. */
    fun etiquetaContrasena(esSucursal: Boolean): String =
        if (esSucursal) "Tu contraseña de entrada" else "Contraseña de tu caja fuerte"

    /** Las mismas condiciones que la API (`contrasenaBovedaValida`): lo que falta para guardar, o `null`. */
    fun faltaParaConfigurar(entrada: String, nueva: String, repetir: String, correo: String): String? = when {
        entrada.isEmpty() -> "Escribe tu contraseña de entrada."
        nueva.length < 10 -> "La contraseña de la caja lleva al menos 10 caracteres."
        nueva.none { it in 'a'..'z' || it in 'A'..'Z' } || nueva.none { it in '0'..'9' } -> "Usa letras y números."
        nueva == entrada -> "Usa una distinta a la de entrar al portal."
        nueva != repetir -> "Las dos contraseñas nuevas no son iguales."
        !Regex("""[^\s@]+@[^\s@]+\.[^\s@]{2,}""").matches(correo.trim()) -> "Escribe el correo donde quieres recuperarla."
        else -> null
    }

    /** Sin contraseña de caja puesta, la cuenta del cliente la pone aquí mismo («Ponle contraseña a tu caja»). */
    fun faltaConfigurar(vista: CajaPortalVistaDto?, esSucursal: Boolean): Boolean =
        !esSucursal && vista?.configurada == false

    fun restante(hasta: Long, ahora: Long): String {
        val s = ((hasta - ahora).coerceAtLeast(0) / 1000).toInt()
        return "%d:%02d".format(s / 60, s % 60)
    }

    fun abierta(hasta: Long?, ahora: Long): Boolean = hasta != null && ahora < hasta
}
