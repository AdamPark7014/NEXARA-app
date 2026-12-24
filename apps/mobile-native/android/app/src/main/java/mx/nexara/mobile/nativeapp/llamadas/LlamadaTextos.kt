package mx.nexara.mobile.nativeapp.llamadas

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto

/**
 * Textos de la llamada: los mismos que la web (`components/llamadas`). Puro (sin Android) para probarlo en JVM.
 */
object LlamadaTextos {
    fun carril(c: String?): String? = when (c?.uppercase()) {
        "SOPORTE" -> "Soporte"
        "COMERCIAL" -> "Clientes y cotizaciones"
        "DIRECCION" -> "Dirección"
        else -> null
    }

    /** «Cliente · Soporte», «Videollamada», «Reunión»… arriba del nombre. */
    fun tipo(origen: String?, carril: String?, video: Boolean): String = when (origen?.uppercase()) {
        "CLIENTE" -> carril(carril)?.let { "Cliente · $it" } ?: "Cliente"
        "REUNION" -> "Videollamada de reunión"
        else -> if (video) "Videollamada" else "Llamada"
    }

    /** El nombre grande de la pantalla: el cliente, la reunión o la gente con quien hablas. */
    fun titulo(l: LlamadaDto, yoId: Long): String {
        if (l.origen.equals("CLIENTE", true)) return l.cliente ?: "Cliente"
        if (l.origen.equals("REUNION", true)) return l.motivo ?: "Reunión"
        val otros = l.participantes.orEmpty()
            .filter { it.userId != yoId && (it.estado == "DENTRO" || it.estado == "SONANDO") }
            .mapNotNull { it.nombre?.substringBefore(' ')?.takeIf(String::isNotBlank) }
        return otros.joinToString(", ").ifBlank { "Llamada" }
    }

    /** «02:14» o «1:00:05» desde que contestaron. */
    fun cronometro(segundos: Long): String {
        val s = segundos.coerceAtLeast(0)
        val h = s / 3600
        val m = (s % 3600) / 60
        val ss = s % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, ss) else "%02d:%02d".format(m, ss)
    }

    fun iniciales(nombre: String?): String {
        val p = nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() && it.first().isLetter() }
        return ((p.getOrNull(0)?.take(1) ?: "") + (p.getOrNull(1)?.take(1) ?: "")).uppercase().ifBlank { "·" }
    }

    /** «2026-12-16T08:20:11.123Z» a milisegundos (sin java.time: la app corre desde Android 7). */
    fun isoAMs(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        val limpio = iso.trim().replace(Regex("\\.(\\d{3})\\d*"), ".$1")
        for (patron in listOf("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'")) {
            val f = java.text.SimpleDateFormat(patron, java.util.Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC"); isLenient = false }
            runCatching { return f.parse(limpio)?.time }
        }
        return null
    }

    /** Debajo del nombre en una llamada de cliente: el ticket y de qué se trata, como en la cabecera de la web. */
    fun asunto(l: LlamadaDto): String? =
        listOfNotNull(l.ticketFolio, l.motivo.takeIf { l.origen.equals("CLIENTE", true) })
            .filter { it.isNotBlank() }.joinToString(" · ").ifBlank { null }

    /** Quién es en la llamada: su puesto, su empresa o «Cliente». */
    fun detalleParticipante(p: ParticipanteDto): String? =
        p.puesto?.takeIf { it.isNotBlank() } ?: p.empresa?.takeIf { it.isNotBlank() } ?: "Cliente".takeIf { p.rol == "CLIENTE" }

    fun privacidad(minuta: Boolean): String =
        if (minuta) "Esta llamada se graba para su minuta. La ven quienes estuvieron, sus jefes y dirección." else "Esta llamada no se graba."

    /** El error de red o del servidor, dicho para la persona (Retrofit solo trae «HTTP 403»). */
    fun error(mensaje: String?): String {
        val m = mensaje.orEmpty()
        return when {
            m.contains("403") || m.contains("activadas", true) -> "Las llamadas no están encendidas o no tienes permiso."
            m.contains("503") || m.contains("video", true) -> "El servidor de video aún no está listo."
            m.contains("404") -> "Esa llamada ya terminó."
            m.contains("409") -> "La llamada cambió; intenta de nuevo."
            m.contains("resolve host", true) || m.contains("timeout", true) || m.contains("failed to connect", true) -> "Sin señal. Intenta de nuevo."
            else -> "No se pudo. Intenta de nuevo."
        }
    }

    /**
     * A quién le suena si llamas desde esta conversación (igual que la web): en un mensaje directo, la otra
     * persona; en un grupo de hasta 12, todos menos tú. Una conversación supervisada (solo lectura) no llama, ni una
     * con un cliente (Adam, 18-12-2026: llamada grupal solo entre trabajadores; al cliente se le invita aparte).
     */
    fun destinatarios(kind: String?, peerId: Long?, miembros: List<Long>?, yoId: Long, supervisada: Boolean, conCliente: Boolean = false): List<Long> {
        if (supervisada || conCliente) return emptyList()
        if (kind.equals("DIRECT", true)) return listOfNotNull(peerId?.takeIf { it > 0 && it != yoId })
        val otros = miembros.orEmpty().filter { it > 0 && it != yoId }.distinct()
        return if (otros.size in 1..11) otros else emptyList()
    }

    /**
     * Hay un cliente en la conversación. Lo dice el servidor (`conCliente`); con un API anterior que no lo manda, se
     * reconoce por el canal: la sala de un cliente (`servicio-12`) o la mesa de prospectos.
     */
    fun conversacionConCliente(marcado: Boolean?, slug: String?): Boolean =
        marcado ?: (slug == "mesa-clientes" || Regex("^servicio-\\d+$").matches(slug.orEmpty()))

    /** Por dónde le llega la invitación al cliente (igual que la web). */
    fun comoLlegaInvitacion(c: ClienteInvitableDto): String = when {
        c.conPortal == true -> "Le llega a su portal y a su correo"
        c.conCorreo == true -> "Le llega a su correo"
        else -> "Sin portal ni correo: comparte el enlace"
    }

    /** Lo que se le dice a quien invitó (igual que la web). */
    fun avisoDeInvitacion(r: ClienteInvitadoDto): String {
        val quien = r.cliente ?: "El cliente"
        return when {
            r.enSala == true && r.porCorreo == true -> "Listo. $quien ya tiene el enlace en su portal y en su correo."
            r.enSala == true -> "Listo. $quien ya tiene el enlace en su portal."
            r.porCorreo == true -> "Listo. $quien ya tiene el enlace en su correo."
            else -> "No se pudo avisar a $quien. Compártele este enlace: ${r.link.orEmpty()}"
        }
    }

    /** Clientes que coinciden con lo que se busca (sin acentos). */
    fun filtrarClientes(clientes: List<ClienteInvitableDto>, buscar: String): List<ClienteInvitableDto> {
        val filtro = sinAcentos(buscar.trim())
        if (filtro.isEmpty()) return clientes
        return clientes.filter { sinAcentos("${it.nombre.orEmpty()} ${it.contacto.orEmpty()} cliente").contains(filtro) }
    }

    /** ID de la notificación de una llamada: fijo por llamada para reemplazarla y quitarla. */
    fun idNotificacion(llamadaId: Long): Int = (0x4C000000 + (llamadaId % 0xFFFFFF)).toInt()

    data class GrupoColegas(val nombre: String, val gente: List<ColegaDto>)

    private val ordenArea = mapOf("SOPORTE" to 0, "COMERCIAL" to 1, "DIRECCION" to 2)

    private fun sinAcentos(t: String): String =
        Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()

    /**
     * La gente para agregar o pasar, igual que `ElegirPersona` de la web: fuera quien ya está, busca por nombre,
     * puesto o área (sin acentos) y agrupa Soporte → Clientes y cotizaciones → Dirección → Todo el equipo.
     */
    fun gruposColegas(equipo: List<ColegaDto>, excluir: Set<Long>, buscar: String): List<GrupoColegas> {
        val filtro = sinAcentos(buscar.trim())
        val lista = equipo
            .filter { it.id != null && it.id !in excluir }
            .filter { filtro.isEmpty() || sinAcentos("${it.nombre.orEmpty()} ${it.puesto.orEmpty()} ${it.areaNombre.orEmpty()}").contains(filtro) }
            .sortedBy { ordenArea[it.area?.uppercase()] ?: 9 }
        val grupos = LinkedHashMap<String, MutableList<ColegaDto>>()
        for (c in lista) grupos.getOrPut(c.areaNombre?.takeIf { it.isNotBlank() } ?: "Todo el equipo") { mutableListOf() }.add(c)
        return grupos.map { (n, g) -> GrupoColegas(n, g) }
    }

    /** «Ventas · libre» o «en otra llamada»: debajo del nombre. */
    fun detalleColega(c: ColegaDto): String =
        listOfNotNull(c.puesto?.takeIf { it.isNotBlank() }, if (c.enLlamada == true) "en otra llamada" else "libre").joinToString(" · ")

    /** El nombre de pila para «Llamar a Teresa ahora». */
    fun pila(nombre: String?): String = nombre.orEmpty().trim().substringBefore(' ')

    // «Dispositivos cercanos» (BLUETOOTH_CONNECT, Android 12+): Android lo pide con un texto que asusta («buscar,
    // conectarse y determinar la posición de dispositivos cercanos»). Antes se explica en palabras de la oficina.
    const val CERCANOS_TITULO = "¿Oír la llamada en tus audífonos?"
    const val CERCANOS_TEXTO = "Tienes audífonos Bluetooth conectados. Para pasar la llamada a ellos, Android pide el " +
        "permiso «Dispositivos cercanos». NEXARA solo lo usa para eso: no busca otros aparatos ni sabe dónde estás."
    const val CERCANOS_SI = "Continuar"
    const val CERCANOS_NO = "Usar la bocina"
    const val CERCANOS_NEGADO = "Sin «Dispositivos cercanos» la llamada va por la bocina o el auricular. " +
        "Puedes activarlo en Ajustes › Apps › NEXARA › Permisos."

    /**
     * Si toca explicar y pedir «Dispositivos cercanos» antes de entrar a la llamada: solo en Android 12+, con
     * audífonos Bluetooth conectados, sin el permiso y si la persona no dijo antes «Usar la bocina».
     */
    fun pedirCercanos(sdk: Int, hayAudifonos: Boolean, concedido: Boolean, yaDijoQueNo: Boolean): Boolean =
        sdk >= 31 && hayAudifonos && !concedido && !yaDijoQueNo
}
