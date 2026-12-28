package mx.nexara.mobile.nativeapp.ui.chat

import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/*
 * Chat premium (Adam, 20-12-2026; maqueta `pantallas-premium/chat.html`). Reglas puras, sin Android, para probarlas en la JVM
 * (`ChatPremiumReglasTest`). Espejo iOS: `ChatPremiumRules.swift`. Aquí vive lo NUEVO de la propuesta: la franja de mensaje fijado,
 * el glifo por canal, reenviar, compartir ubicación y la búsqueda con filtros por tipo. Lo que el chat ya hacía (reacciones, citar,
 * hilos, voz, @, ligas) sigue en sus archivos de siempre.
 */

/** Qué clase de adjunto trae un mensaje. */
enum class TipoAdjunto { NINGUNO, VOZ, FOTO, PDF, ARCHIVO }

internal object ChatAdjuntos {
    private val EXTENSIONES_IMAGEN = listOf(".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".heic")

    /** El mismo criterio de la burbuja: la nota de voz se reconoce por el nombre o la extensión, la foto por su extensión. */
    fun tipo(nombre: String?, url: String?): TipoAdjunto {
        val n = nombre?.trim().orEmpty()
        val u = url?.trim().orEmpty()
        if (n.isEmpty() && u.isEmpty()) return TipoAdjunto.NINGUNO
        val pista = (n.ifEmpty { u }).lowercase().substringBefore('?')
        return when {
            NotaDeVozRules.esNotaDeVoz(n.ifEmpty { u }) -> TipoAdjunto.VOZ
            pista.endsWith(".pdf") -> TipoAdjunto.PDF
            EXTENSIONES_IMAGEN.any { pista.endsWith(it) } || pista.contains("image/") -> TipoAdjunto.FOTO
            else -> TipoAdjunto.ARCHIVO
        }
    }
}

// ── Franja de mensaje fijado ─────────────────────────────────────────────────

/**
 * «Fijado · Calendario de pagos de… · 1 de 2», la franja de arriba de la conversación. Se toca para saltar al mensaje y pasa al
 * siguiente fijado (en círculo), como en cualquier mensajero; la lista completa se abre con el botón de la derecha.
 */
internal object ChatFijados {
    /** Los fijados con el más reciente primero: es el que la franja enseña de entrada. Los que no traen fecha quedan al final, en su orden. */
    fun ordenar(pins: List<ChatMessageDto>): List<ChatMessageDto> =
        pins.sortedByDescending { milis(it.pinnedAt) ?: Long.MIN_VALUE }

    private fun milis(iso: String?): Long? =
        iso?.takeIf { it.isNotBlank() }?.let { runCatching { Instant.parse(it) }.getOrNull() }?.toEpochMilli()

    /** El índice dentro de la lista (un fijado que se quitó o llegó puede dejar el índice fuera de rango). */
    fun indiceValido(indice: Int, total: Int): Int = if (total <= 0) 0 else indice.coerceIn(0, total - 1)

    /** Al tocar la franja se salta al fijado visible y la franja pasa al siguiente; tras el último, vuelve al primero. */
    fun siguiente(indice: Int, total: Int): Int = if (total <= 1) 0 else (indiceValido(indice, total) + 1) % total

    /** «1 de 2». Con uno solo se dice igual: la franja no cambia de forma cuando llega otro fijado. */
    fun etiqueta(indice: Int, total: Int): String = "${indiceValido(indice, total) + 1} de ${maxOf(total, 1)}"

    /** De qué trata el fijado, en una línea: el texto como se lee, o el adjunto («Nota de voz», «Foto», el nombre del archivo). */
    fun resumen(msg: ChatMessageDto, max: Int = 120): String {
        ChatUbicacion.detectar(msg.body)?.let { return "Ubicación" }
        val texto = CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName)
            ?.let { ChatReenvio.partir(it).resto }
            ?.let(::readableChatText)
            ?.replace(Regex("\\s+"), " ")
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
        val base = texto ?: when (ChatAdjuntos.tipo(msg.attachmentName, msg.attachmentUrl)) {
            TipoAdjunto.VOZ -> "Nota de voz"
            TipoAdjunto.FOTO -> "Foto"
            TipoAdjunto.PDF, TipoAdjunto.ARCHIVO -> msg.attachmentName?.trim()?.takeIf { it.isNotEmpty() } ?: "Archivo"
            TipoAdjunto.NINGUNO -> "Mensaje"
        }
        return if (base.length > max) "${base.take(max).trimEnd()}…" else base
    }
}

// ── Glifo por canal ──────────────────────────────────────────────────────────

/** El ícono de un canal cuando ni la foto ni el emoji que eligió la IA lo definen: por tipo, como en la maqueta. */
enum class GlifoCanal { PERSONA, HERRAMIENTA, CANDADO, ANUNCIOS, NUMERAL }

internal object ChatGlifos {
    private val OPERATIVOS = Regex("operacion|obra|campo|soporte|servicio|mantenimiento|instalacion|tecnic|almacen|taller|flotilla|vehicul|herramient")
    private val AVISOS = Regex("^(anuncios?|avisos?|comunicados?)$")

    private fun normalizar(texto: String?): String =
        Normalizer.normalize(texto.orEmpty().trim().lowercase(Locale.ROOT), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")

    fun glifo(kind: String, nombre: String, slug: String?): GlifoCanal {
        if (kind.equals("DIRECT", ignoreCase = true)) return GlifoCanal.PERSONA
        val n = normalizar(nombre).removePrefix("#").trim()
        val s = normalizar(slug)
        return when {
            AVISOS.matches(s) || AVISOS.matches(n) -> GlifoCanal.ANUNCIOS
            OPERATIVOS.containsMatchIn(n) || OPERATIVOS.containsMatchIn(s) -> GlifoCanal.HERRAMIENTA
            // Lo privado lo dice el candado junto al nombre; aquí solo decide si el nombre no dijo nada.
            kind.equals("PRIVATE", ignoreCase = true) -> GlifoCanal.CANDADO
            else -> GlifoCanal.NUMERAL
        }
    }

    fun glifo(ch: ChatChannelDto): GlifoCanal = glifo(ch.kind, ch.name, ch.slug)

    /** El color del mosaico (ARGB) cuando no hay un color de la IA. Las mismas tintas de la maqueta de Chat y de la web. */
    fun colorBase(g: GlifoCanal): Long = when (g) {
        GlifoCanal.HERRAMIENTA -> 0xFFF08A3C
        GlifoCanal.CANDADO -> 0xFF2BB3A0
        GlifoCanal.NUMERAL -> 0xFF3B7DDD
        GlifoCanal.ANUNCIOS -> 0xFF7B5CC4
        GlifoCanal.PERSONA -> 0xFF168570
    }

    /** El dibujo de color de su tipo (`NxIconoColor`), los de la maqueta de Chat. */
    fun dibujo(g: GlifoCanal): String = when (g) {
        GlifoCanal.HERRAMIENTA -> "herramientas"
        GlifoCanal.CANDADO -> "aprobaciones"
        GlifoCanal.NUMERAL -> "chat"
        GlifoCanal.ANUNCIOS -> "reuniones"
        GlifoCanal.PERSONA -> "usuarios"
    }

    /** Un paso más hondo del mismo color (abajo del degradado del mosaico). [fraccion] 0–1. */
    fun oscurecer(argb: Long, fraccion: Float = 0.16f): Long {
        val f = 1f - fraccion.coerceIn(0f, 1f)
        val r = (((argb shr 16) and 0xFF) * f).toInt()
        val g = (((argb shr 8) and 0xFF) * f).toInt()
        val b = ((argb and 0xFF) * f).toInt()
        return 0xFF000000L or (r.toLong() shl 16) or (g.toLong() shl 8) or b.toLong()
    }

    /** El color del mosaico de un canal: el que eligió la IA si hay emoji con color; si no, el del tipo. */
    fun colorDelCanal(ch: ChatChannelDto): Long {
        if (!ch.icono.isNullOrBlank()) ChatIconoCanal.colorArgb(ch.iconoColor)?.let { return it }
        return colorBase(glifo(ch))
    }
}

// ── Reenviar ─────────────────────────────────────────────────────────────────

/**
 * Reenviar un mensaje a otro chat. El API no tiene «reenviar»: se manda un mensaje NUEVO (`POST chat/channels/:id/messages`) con el texto
 * del original, una línea de origen arriba y, si traía adjunto, la misma `attachmentUrl`/`attachmentName` ya subidos (no se vuelve a subir).
 */
internal object ChatReenvio {
    const val ENCABEZADO = "↪ Reenviado de "
    private const val MAX_CUERPO = 7_900

    data class Reenviado(val origen: String, val resto: String)

    /** ¿Hay algo que reenviar? Un mensaje que aún no llega al servidor (id 0) o sin texto ni adjunto, no. */
    fun puedeReenviar(msg: ChatMessageDto): Boolean =
        msg.id > 0L && (CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName) != null || !msg.attachmentUrl.isNullOrBlank())

    private fun autorDe(msg: ChatMessageDto): String = when {
        msg.asistente -> ChatAsistente.NOMBRE
        !msg.portalAutor.isNullOrBlank() -> msg.portalAutor.trim()
        else -> msg.author?.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Usuario"
    }

    /** `[@Ana](user:3)` (la mención que el servidor convierte en aviso); las demás ligas no entran. */
    private val MENCION = Regex("""\[@?([^\]\n]+)\]\(user:\d+\)""")

    /**
     * Las menciones `[@Ana](user:3)` pasan a «@Ana»: reenviar no vuelve a avisarle a nadie (el servidor avisa por cada `](user:N)` que ve en el
     * cuerpo; `chat.service.ts` `notifyUserMentions`). Las ligas a actividades, cotizaciones y demás se quedan como están.
     */
    fun sinMenciones(texto: String): String = texto.replace(MENCION) { "@" + it.groupValues[1] }

    /** El texto sin la línea «↪ Reenviado de…» (copiar, crear actividad, responder): lo que de verdad dice el mensaje. */
    fun sinEncabezado(cuerpo: String): String = partir(cuerpo).resto

    /**
     * El cuerpo del mensaje reenviado: «↪ Reenviado de <autor> · <canal>» y, debajo, el texto tal cual (con sus ligas, que siguen
     * funcionando). Las menciones pierden su marca ([sinMenciones]). Un mensaje que ya era un reenvío conserva su origen primero: no se
     * apilan encabezados.
     */
    fun cuerpo(msg: ChatMessageDto, nombreCanal: String?): String {
        val texto = CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName)?.trim()
        if (texto != null && texto.startsWith(ENCABEZADO)) {
            val cabeza = texto.substringBefore('\n').trim()
            val resto = sinMenciones(texto.substringAfter('\n', "").trim())
            return (if (resto.isEmpty()) cabeza else "$cabeza\n$resto").take(MAX_CUERPO)
        }
        val canal = nombreCanal?.trim()?.takeIf { it.isNotEmpty() }
        val encabezado = buildString {
            append(ENCABEZADO).append(autorDe(msg))
            if (canal != null) append(" · ").append(canal)
        }
        val cuerpoSinAvisos = texto?.let(::sinMenciones)
        return (if (cuerpoSinAvisos.isNullOrEmpty()) encabezado else "$encabezado\n$cuerpoSinAvisos").take(MAX_CUERPO)
    }

    /** Si el cuerpo es un reenvío: de dónde viene («Reenviado de Diego · operaciones») y el texto que sigue. */
    fun partir(cuerpo: String): Reenviado {
        if (!cuerpo.startsWith(ENCABEZADO)) return Reenviado("", cuerpo)
        val primera = cuerpo.substringBefore('\n')
        return Reenviado(primera.removePrefix("↪ ").trim(), cuerpo.substringAfter('\n', "").trim())
    }

    fun esReenviado(cuerpo: String?): Boolean = cuerpo?.startsWith(ENCABEZADO) == true

    /**
     * A dónde se puede reenviar: las conversaciones donde se escribe, con la actual fuera, la más reciente primero. Quedan fuera las que
     * se miran y no se escriben (supervisión), las salas de cliente (su carril y su guardia deciden qué sale al cliente) y la mesa de prospectos.
     */
    fun destinos(canales: List<ChatChannelDto>, consulta: String, excluirId: Long?): List<ChatChannelDto> =
        canales
            .filter { it.id != excluirId }
            .filter { !it.supervised && !it.kind.equals("DOCUMENT", ignoreCase = true) }
            .filter { !ChatSala.esSala(it.slug) && !ChatMesa.esMesa(it.slug) }
            .filter { ChatListFiltering.matchesQuery(it, consulta) }
            .sortedByDescending { it.lastMessageAt.orEmpty() }

    const val CONFIRMACION = "Reenviado"
}

// ── Compartir ubicación ──────────────────────────────────────────────────────

/** Un punto del mapa. */
data class PuntoMapa(val lat: Double, val lng: Double)

/**
 * «📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200». Sin API nueva: el mensaje es texto con una liga a Maps y la burbuja la
 * reconoce y pinta una tarjeta con «Abrir en Maps».
 */
internal object ChatUbicacion {
    const val ROTULO = "📍 Mi ubicación: "

    private val ENLACE = Regex(
        """https?://(?:www\.)?(?:maps\.google\.com/(?:maps)?/?\?q=|google\.com/maps/?\?q=)(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)""",
    )

    fun valida(lat: Double, lng: Double): Boolean =
        lat.isFinite() && lng.isFinite() && kotlin.math.abs(lat) <= 90.0 && kotlin.math.abs(lng) <= 180.0 && !(lat == 0.0 && lng == 0.0)

    fun enlace(lat: Double, lng: Double): String = String.format(Locale.US, "https://maps.google.com/?q=%.6f,%.6f", lat, lng)

    /** El cuerpo del mensaje; `null` si las coordenadas no sirven (un (0,0) vacío, un valor fuera del planeta). */
    fun cuerpo(lat: Double, lng: Double): String? = if (valida(lat, lng)) "$ROTULO${enlace(lat, lng)}" else null

    /** El punto de un mensaje con liga de Maps, o `null`. */
    fun detectar(cuerpo: String?): PuntoMapa? {
        val m = ENLACE.find(cuerpo.orEmpty()) ?: return null
        val lat = m.groupValues[1].toDoubleOrNull() ?: return null
        val lng = m.groupValues[2].toDoubleOrNull() ?: return null
        return if (valida(lat, lng)) PuntoMapa(lat, lng) else null
    }

    /** La liga completa que trae el cuerpo (la que abre el botón). */
    fun enlaceDe(cuerpo: String?): String? = ENLACE.find(cuerpo.orEmpty())?.value

    /** Lo que escribió la persona además de la liga, sin el rótulo; `null` si no hay nada más. */
    fun notaAdicional(cuerpo: String?): String? {
        val c = cuerpo.orEmpty()
        val enlace = enlaceDe(c) ?: return null
        return c.replace(enlace, "").replace(ROTULO.trim(), "").trim().takeIf { it.isNotEmpty() }
    }

    /** «19.04360, -98.19820». */
    fun coordenadas(p: PuntoMapa): String = String.format(Locale.US, "%.5f, %.5f", p.lat, p.lng)

    const val SIN_PERMISO = "Activa el permiso de ubicación de NEXARA en los ajustes del teléfono para compartirla."
    const val SIN_SENAL = "No pudimos leer tu ubicación. Sal a un lugar abierto o enciende el GPS y vuelve a intentar."
    const val COMPARTIDA = "Ubicación compartida"

    fun falla(tienePermiso: Boolean): String = if (tienePermiso) SIN_SENAL else SIN_PERMISO
}

// ── Vista previa del último mensaje en la lista ──────────────────────────────

/**
 * La segunda línea de cada fila de la lista de chats. Llega por dos caminos y no se ve igual en ninguno:
 *  - del servidor (`chat.service.ts` `preview`): QUITA los emojis (también «↪» y «📍») y junta los saltos de línea en espacios, así que una
 *    ubicación llega «Mi ubicación: https://maps.google.com/?q=19.0436,-98.1982» y un reenvío «Reenviado de Ana · #ops Hola equipo»;
 *  - del tiempo real (`msg.body` crudo): «📍 Mi ubicación: https://…» y «↪ Reenviado de Ana · #ops⏎Hola equipo».
 * Aquí se dicen las dos como en la maqueta: «Ubicación compartida» (sin la liga larga) y «↪ Hola equipo» (o «↪ Reenviado de Ana · #ops Hola equipo»
 * cuando solo hay el texto junto del servidor: donde acaba el canal y empieza el mensaje ya no se puede saber, así que se deja entero).
 */
internal object ChatVistaPrevia {
    private const val FLECHA = "↪ "
    /** Cómo empieza un reenvío después de que el servidor le quitó el «↪». */
    private const val REENVIO_SIN_FLECHA = "Reenviado de "
    /** El rótulo de la ubicación, ya sin su «📍». */
    private const val ROTULO_SIN_EMOJI = "Mi ubicación:"
    private val ROTULO_UBICACION = Regex("""(?:📍\s*)?Mi ubicación:\s*""")

    fun preparar(crudo: String?): String {
        val texto = crudo?.trim().orEmpty()
        if (texto.isEmpty()) return ""
        val r = ChatReenvio.partir(texto)
        val reenvioDelServidor = r.origen.isEmpty() && texto.startsWith(REENVIO_SIN_FLECHA)
        val visible = when {
            // Tiempo real: la línea de origen sale y queda una flecha.
            r.origen.isNotEmpty() && r.resto.isNotBlank() -> FLECHA + r.resto
            // Servidor: una ubicación reenviada se dice «↪ Ubicación…» (el rótulo marca dónde empieza); lo demás, entero.
            reenvioDelServidor -> {
                val i = texto.indexOf(ROTULO_SIN_EMOJI)
                if (i >= 0 && ChatUbicacion.detectar(texto) != null) FLECHA + texto.substring(i) else FLECHA + texto
            }
            else -> texto
        }
        return if (ChatUbicacion.detectar(visible) != null) ubicacionLegible(visible) else visible
    }

    /** «Mi ubicación: <liga>» (con o sin 📍) pasa a «Ubicación compartida»; lo que lo rodea se queda. */
    private fun ubicacionLegible(texto: String): String {
        val enlace = ChatUbicacion.enlaceDe(texto) ?: return texto
        return texto
            .replace(ROTULO_UBICACION, "")
            .replace(enlace, ChatUbicacion.COMPARTIDA)
            .replace(Regex("\\s+"), " ")
            .trim()
    }
}

// ── Búsqueda con filtros ─────────────────────────────────────────────────────

enum class FiltroBusqueda(val etiqueta: String) {
    TODO("Todo"),
    MENSAJES("Mensajes"),
    ARCHIVOS("Archivos"),
    FOTOS("Fotos"),
    VOZ("Voz"),
    MENCIONES("@"),
}

/**
 * Filtros de la búsqueda dentro del chat. `GET chat/search` recibe solo `q` y `channelId` (no hay filtro por tipo): el servidor trae hasta 30
 * mensajes que contienen el texto y el tipo se filtra aquí, sobre lo devuelto. Es decir, «Fotos» muestra las fotos de esos 30 que traen el
 * texto en su cuerpo, no todas las fotos del canal.
 */
internal object ChatBusqueda {
    private val MENCION = Regex("""\]\(user:\d+\)""")

    private fun tipoAdjunto(h: ChatSearchHitDto) = ChatAdjuntos.tipo(h.attachmentName, h.attachmentUrl)

    fun coincide(h: ChatSearchHitDto, filtro: FiltroBusqueda): Boolean = when (filtro) {
        FiltroBusqueda.TODO -> true
        FiltroBusqueda.MENSAJES -> tipoAdjunto(h) == TipoAdjunto.NINGUNO
        FiltroBusqueda.ARCHIVOS -> tipoAdjunto(h).let { it == TipoAdjunto.PDF || it == TipoAdjunto.ARCHIVO }
        FiltroBusqueda.FOTOS -> tipoAdjunto(h) == TipoAdjunto.FOTO
        FiltroBusqueda.VOZ -> tipoAdjunto(h) == TipoAdjunto.VOZ
        FiltroBusqueda.MENCIONES -> MENCION.containsMatchIn(h.body)
    }

    /** Los resultados que pasan el [filtro] y, si hay, el autor elegido en «De: …». */
    fun aplicar(hits: List<ChatSearchHitDto>, filtro: FiltroBusqueda, deAutorId: Long?): List<ChatSearchHitDto> =
        hits.filter { coincide(it, filtro) && (deAutorId == null || it.authorId == deAutorId) }

    fun conteo(hits: List<ChatSearchHitDto>, filtro: FiltroBusqueda): Int = hits.count { coincide(it, filtro) }

    /** Quién escribió los resultados, quien más aparece primero (para «De: …»). */
    fun autores(hits: List<ChatSearchHitDto>): List<ChatAuthorDto> =
        hits.groupBy { it.authorId }
            .entries
            .sortedByDescending { it.value.size }
            .mapNotNull { (id, lista) ->
                val a = lista.firstNotNullOfOrNull { it.author }
                if (a != null && a.nombre.isNotBlank()) a.copy(id = id) else null
            }

    /** El texto del resultado como se lee: el cuerpo sin el «Archivo: …» técnico, o el nombre del adjunto. */
    fun textoDe(h: ChatSearchHitDto): String {
        val visible = CuerpoAdjunto.textoVisible(h.body, h.attachmentName)
            ?.let { ChatReenvio.partir(it).resto.ifBlank { it } }
            ?.let(::readableChatText)
            ?.replace(Regex("\\s+"), " ")
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
        if (visible != null) return visible
        return when (tipoAdjunto(h)) {
            TipoAdjunto.VOZ -> "Nota de voz"
            TipoAdjunto.FOTO -> h.attachmentName?.takeIf { it.isNotBlank() } ?: "Foto"
            else -> h.attachmentName?.takeIf { it.isNotBlank() } ?: "(adjunto)"
        }
    }

    /** `foldear` quita acentos y mayúsculas sin cambiar el largo del texto: así los rangos del resultado valen para el texto original. */
    private fun foldear(texto: String): String = buildString(texto.length) {
        for (c in texto) {
            val base = Normalizer.normalize(c.toString(), Normalizer.Form.NFD).firstOrNull() ?: c
            append(base.lowercaseChar())
        }
    }

    /** Dónde aparece la [consulta] dentro del [texto] (sin distinguir mayúsculas ni acentos), para pintarla resaltada. */
    fun rangos(texto: String, consulta: String): List<IntRange> {
        val q = foldear(consulta.trim())
        if (q.isEmpty()) return emptyList()
        val t = foldear(texto)
        val rangos = mutableListOf<IntRange>()
        var desde = 0
        while (desde <= t.length - q.length) {
            val i = t.indexOf(q, desde)
            if (i < 0) break
            rangos.add(i until i + q.length)
            desde = i + q.length
        }
        return rangos
    }

    private val DIAS = listOf("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «Hoy 09:17», «Ayer 17:40», «Mar 15 dic» y, de otro año, «15 dic 2025». Hora de México. */
    fun fecha(iso: String, ahora: Instant = NxReloj.ahora(), zona: ZoneId = NxFormat.ZONA_MEXICO): String {
        val instante = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
        val z = instante.atZone(zona)
        val dia: LocalDate = z.toLocalDate()
        val hoy = ahora.atZone(zona).toLocalDate()
        val hora = "%02d:%02d".format(z.hour, z.minute)
        return when {
            dia == hoy -> "Hoy $hora"
            dia == hoy.minusDays(1) -> "Ayer $hora"
            dia.year == hoy.year -> "${DIAS[dia.dayOfWeek.value - 1]} ${dia.dayOfMonth} ${MESES[dia.monthValue - 1]}"
            else -> "${dia.dayOfMonth} ${MESES[dia.monthValue - 1]} ${dia.year}"
        }
    }

    /** «3 resultados en # operaciones», «1 resultado», «Sin resultados». */
    fun resumenDeResultados(n: Int, enCanal: String?): String {
        if (n <= 0) return "Sin resultados"
        val base = if (n == 1) "1 resultado" else "$n resultados"
        return if (enCanal.isNullOrBlank()) base else "$base en $enCanal"
    }
}

// ── Menú del mensaje ─────────────────────────────────────────────────────────

enum class AccionMensaje(val etiqueta: String) {
    RESPONDER("Responder"),
    REENVIAR("Reenviar"),
    COPIAR(ChatMensajeRules.COPIAR),
    FIJAR("Fijar en el chat"),
    DESFIJAR("Quitar de fijados"),
    VER_HILO("Ver hilo"),
    CREAR_ACTIVIDAD("Crear actividad"),
    PASAR_CARRIL("Pasar a otro carril"),
    INFO("Info del mensaje"),
    GUARDAR_STICKER("Guardar en mis stickers"),
    EDITAR("Editar"),
    ELIMINAR(ChatMensajeRules.ELIMINAR),
}

internal object ChatMenuMensaje {
    val REACCIONES_RAPIDAS = listOf("👍", "❤️", "😂", "🔥", "🙌", "✅")
    val REACCIONES_MAS = listOf("😮", "😢", "🙏", "🎉", "👀", "💯", "😅", "👏")

    /** Las acciones que se ofrecen, en el orden de la maqueta: lo de cada día arriba y lo destructivo al final. */
    fun acciones(
        msg: ChatMessageDto,
        esPropio: Boolean,
        puedeCopiar: Boolean,
        puedeCrearActividad: Boolean,
        puedeEliminar: Boolean,
        puedePasarCarril: Boolean = false,
    ): List<AccionMensaje> = buildList {
        val enHilo = msg.parentId == null
        add(AccionMensaje.RESPONDER)
        if (ChatReenvio.puedeReenviar(msg)) add(AccionMensaje.REENVIAR)
        if (puedeCopiar) add(AccionMensaje.COPIAR)
        if (ChatMedios.esSticker(msg.attachmentUrl)) add(AccionMensaje.GUARDAR_STICKER)
        if (enHilo) add(if (msg.pinnedAt != null) AccionMensaje.DESFIJAR else AccionMensaje.FIJAR)
        if (enHilo && msg.replyCount > 0) add(AccionMensaje.VER_HILO)
        // La actividad se crea con lo que dice el mensaje: la línea «↪ Reenviado de…» no cuenta (un reenvío de solo un archivo no ofrece crearla).
        if (puedeCrearActividad && ChatReenvio.sinEncabezado(msg.body).isNotBlank()) add(AccionMensaje.CREAR_ACTIVIDAD)
        if (puedePasarCarril) add(AccionMensaje.PASAR_CARRIL)
        add(AccionMensaje.INFO)
        if (esPropio) add(AccionMensaje.EDITAR)
        if (puedeEliminar) add(AccionMensaje.ELIMINAR)
    }
}
