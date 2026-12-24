package mx.nexara.mobile.nativeapp.ui.chat

/**
 * Lo que el asistente tiene encendido (`GET chat/asistente/estado`; Parámetros › Asistente › «Dónde contesta»).
 * Donde se use, `null` significa «todavía no se sabe o el API es anterior»: queda lo de siempre (`@asistente` en
 * #general, con respuesta privada y sin publicar).
 */
data class EstadoAsistente(
    /** El chat privado «Nexi», fijado arriba de la lista. */
    val privado: Boolean,
    /** `@asistente` en cualquier canal, con respuesta a la vista del grupo. */
    val grupos: Boolean,
    /** Hay IA para lo que las reglas no contestan. */
    val ia: Boolean = true,
    /** Preguntas abiertas (las que van a la IA) por persona y día, y las que le quedan hoy. */
    val tope: Int = 0,
    val restantes: Int = 0,
    /** Preguntas de un toque según lo que hace quien entra (al CEO no le ofrece subir evidencias). Vacía: las de siempre. */
    val paraEmpezar: List<String> = emptyList(),
    /** Saludo de la conversación vacía según su perfil. `null`: el de siempre. */
    val bienvenida: String? = null,
)

/** Qué se hace con lo que la persona manda desde el redactor de un canal. */
enum class DestinoMensaje {
    /** Un mensaje como cualquiera. */
    PUBLICAR,

    /** API anterior, en #general: va al asistente y no se publica. */
    PREGUNTAR_SIN_PUBLICAR,

    /** Grupos encendidos: se publica y después se le pregunta al asistente con `modo: "grupo"`. */
    PUBLICAR_Y_PREGUNTAR,
}

/**
 * Nexi en el chat (`POST chat/asistente`), con las mismas reglas que la web (`send` de
 * `apps/web/components/WorkspaceChat.tsx` y `lib/asistente-chat-api.ts`). Tres maneras de hablarle:
 *
 *  - Chat privado «Nexi» (`modo: "privado"`): fijado arriba de la lista; se guarda y solo lo ve esa persona.
 *  - `@asistente` en un canal (`modo: "grupo"`): el mensaje se publica como cualquiera y el asistente contesta a la
 *    vista del grupo solo lo que todos pueden ver; lo personal llega en privado, con el porqué.
 *  - API anterior (sin `modo`): `@asistente` en #general **no se publica**; va al asistente y la respuesta solo la ve
 *    quien preguntó.
 *
 * En los tres casos solo cuenta un mensaje del canal (no una respuesta de hilo) y sin adjunto.
 */
/** El PDF que hizo Nexi (informe), tal como viene al final de su respuesta: `[Informe-….pdf](/uploads/chat/…)`. */
data class ArchivoNexi(val nombre: String, val url: String)

object ChatAsistente {
    private val LIGA_ARCHIVO = Regex("""\[([^\]\n]+\.pdf)\]\((/uploads/[^)\s]+)\)""", RegexOption.IGNORE_CASE)

    /** Separa el PDF del texto para pintarlo como archivo (`separarArchivo` de la web). */
    fun separarArchivo(texto: String): Pair<String, ArchivoNexi?> {
        val m = LIGA_ARCHIVO.find(texto) ?: return texto to null
        val resto = texto.replace(m.value, "").replace(Regex("""\n{2,}"""), "\n").trim()
        return resto to ArchivoNexi(nombre = m.groupValues[1], url = m.groupValues[2])
    }


    /** `MENCION_ASISTENTE` de la web y del API (`ai/asistente-chat/texto.ts`). */
    private val MENCION = Regex("""\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)|(^|\s)@(?:asistente|nexi)\b""", RegexOption.IGNORE_CASE)

    private val PASTILLA = Regex("""\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)""", RegexOption.IGNORE_CASE)
    private val ESCRITA = Regex("""(^|\s)@(?:asistente|nexi)\b[,:]?""", RegexOption.IGNORE_CASE)

    /** Con un API anterior el asistente solo vive en este canal (ese API rechaza cualquier otro con 400). */
    const val SLUG_GENERAL = "general"

    /** Placeholder del redactor en #general (la web: «escribe @asistente para preguntarle a NEXARA»). */
    const val PLACEHOLDER_GENERAL = "Escribe o pídele algo a @Nexi…"

    /** Lo que se le enseña a quien abre el panel por primera vez. */
    const val PISTA = "Pregúntale de NEXARA · solo tú ves la respuesta"

    /** Cuántos turnos guarda el panel (la web guarda 20). */
    const val MAX_TURNOS = 20

    fun esMencion(texto: String?): Boolean = MENCION.containsMatchIn(texto.orEmpty())

    /**
     * API anterior: ¿este envío va al asistente en vez de publicarse? `parentId` es el hilo o la respuesta a la que
     * iría el mensaje (con él, se publica normal: la web solo intercepta el redactor del canal).
     */
    fun debePreguntar(texto: String?, slugCanal: String?, parentId: Long?, conAdjunto: Boolean): Boolean =
        destino(texto, slugCanal, parentId, conAdjunto, estado = null) == DestinoMensaje.PREGUNTAR_SIN_PUBLICAR

    /** La pregunta como se ve en el panel: sin la mención al asistente (`preguntaVisible` de la web). */
    fun preguntaVisible(markup: String?): String = markup.orEmpty()
        .replace(PASTILLA, " ")
        .replace(ESCRITA, " ")
        .replace(Regex("""\s+"""), " ")
        .trim()

    /** Texto con el que se manda una sugerencia tocada (la web antepone la pastilla del asistente). */
    fun textoDeSugerencia(sugerencia: String): String = "@Nexi ${sugerencia.trim()}"

    /** Pie de cada respuesta: de dónde salió. */
    fun etiquetaFuente(fuente: String?): String = fuenteEnPalabras(fuente, null)

    // ── Chat privado y grupos (16-12-2026) ──────────────────────────────────

    const val NOMBRE = "Nexi"

    /**
     * Pie de una respuesta que el asistente publicó en un grupo (`pedidoPor` del mensaje): quién la pidió y que la ve
     * todo el grupo. `null` en cualquier otro mensaje. Mismas palabras que la web.
     */
    fun pieDePedido(pedidoPorId: Long?, pedidoPorNombre: String?, yoId: Long): String? {
        if (pedidoPorId == null) return null
        val quien = when {
            pedidoPorId == yoId -> "Lo pediste tú"
            else -> "Lo pidió ${pedidoPorNombre?.trim()?.takeIf { it.isNotEmpty() } ?: "alguien del grupo"}"
        }
        return "$quien · lo ve todo el grupo"
    }

    /** La línea de su fila en la lista de conversaciones. */
    const val PREGUNTALE = "Pregúntale lo que sea"
    const val SOLO_TU_LA_VES = "Solo tú ves esta conversación"
    const val MODO_PRIVADO = "privado"
    const val MODO_GRUPO = "grupo"

    /** Renglón bajo el redactor del canal mientras el asistente contesta una mención. */
    const val CONTESTANDO = "Nexi está contestando…"

    const val BIENVENIDA_TITULO = "Hola, soy Nexi"
    const val BIENVENIDA_TEXTO =
        "Pregúntame cómo se hace algo en la plataforma, qué tienes pendiente o pídeme que asigne una actividad. " +
            "Si algo te falló, cuéntamelo: lo reviso contra los registros."

    /** Por dónde empezar: todas las contesta el código con la base, sin gastar una pregunta abierta. */
    val PARA_EMPEZAR: List<String> =
        listOf("¿Qué tengo pendiente hoy?", "¿Quién está en jornada?", "¿Cómo subo evidencias?", "¿Cómo pido viáticos?")

    /**
     * El estado tal como llega. Un API anterior no trae `grupos`: entonces no se sabe nada (`null`) y queda lo de
     * siempre, igual que hace la web.
     */
    fun estadoDe(
        privado: Boolean?,
        grupos: Boolean?,
        ia: Boolean,
        tope: Int,
        restantes: Int,
        paraEmpezar: List<String>? = null,
        bienvenida: String? = null,
    ): EstadoAsistente? =
        if (grupos == null) {
            null
        } else {
            EstadoAsistente(
                privado = privado == true,
                grupos = grupos,
                ia = ia,
                tope = tope.coerceAtLeast(0),
                restantes = restantes.coerceAtLeast(0),
                // Gson puede dejar un elemento nulo en la lista: se descarta, igual que uno en blanco.
                paraEmpezar = paraEmpezar.orEmpty().mapNotNull { (it as String?)?.trim()?.takeIf(String::isNotEmpty) }.take(4),
                bienvenida = bienvenida?.trim()?.takeIf(String::isNotEmpty),
            )
        }

    /** Las preguntas de un toque de quien entra; con un API anterior, las de siempre. Misma regla que la web. */
    fun preguntasParaEmpezar(estado: EstadoAsistente?): List<String> =
        estado?.paraEmpezar?.takeIf { it.isNotEmpty() } ?: PARA_EMPEZAR

    /** El saludo de quien entra; con un API anterior, el de siempre. */
    fun textoDeBienvenida(estado: EstadoAsistente?): String =
        estado?.bienvenida?.trim()?.takeIf(String::isNotEmpty) ?: BIENVENIDA_TEXTO

    /** ¿Este envío le habla al asistente? Solo un mensaje del canal, con texto y sin adjunto. */
    fun mencionaAlAsistente(texto: String?, parentId: Long?, conAdjunto: Boolean): Boolean =
        parentId == null && !conAdjunto && !texto.isNullOrBlank() && esMencion(texto)

    /** Qué pasa con lo que se manda desde el redactor de un canal, según lo que el asistente tenga encendido. */
    fun destino(
        texto: String?,
        slugCanal: String?,
        parentId: Long?,
        conAdjunto: Boolean,
        estado: EstadoAsistente?,
    ): DestinoMensaje = when {
        !mencionaAlAsistente(texto, parentId, conAdjunto) -> DestinoMensaje.PUBLICAR
        estado == null ->
            if (esGeneral(slugCanal)) DestinoMensaje.PREGUNTAR_SIN_PUBLICAR else DestinoMensaje.PUBLICAR
        estado.grupos -> DestinoMensaje.PUBLICAR_Y_PREGUNTAR
        else -> DestinoMensaje.PUBLICAR
    }

    /** ¿En este canal se le puede arrobar? En todos con los grupos encendidos; con un API anterior, en #general. */
    fun sePuedeArrobar(slugCanal: String?, estado: EstadoAsistente?): Boolean =
        estado?.grupos ?: esGeneral(slugCanal)

    private fun esGeneral(slugCanal: String?): Boolean = slugCanal?.trim()?.lowercase() == SLUG_GENERAL

    /** Placeholder del redactor de un canal: donde se le puede arrobar, lo dice. */
    fun placeholderDelCanal(slugCanal: String?, estado: EstadoAsistente?): String =
        if (sePuedeArrobar(slugCanal, estado)) PLACEHOLDER_GENERAL else "Escribe un mensaje…"

    /**
     * ¿Se pinta la fila «Nexi» arriba de la lista de conversaciones? Solo con el chat privado encendido,
     * sin un filtro elegido (esos son de conversaciones con gente) y, si se está buscando, cuando la búsqueda lo nombra.
     */
    fun filaFijada(estado: EstadoAsistente?, busqueda: String, sinFiltro: Boolean): Boolean {
        if (estado?.privado != true || !sinFiltro) return false
        val q = busqueda.trim().lowercase()
        return q.isEmpty() || NOMBRE.lowercase().contains(q) || "asistente ia".contains(q)
    }

    /** De dónde salió una respuesta (`fuenteEnPalabras` de la web). */
    fun fuenteEnPalabras(fuente: String?, base: String?): String = when {
        fuente != "ia" -> "Respondido con datos de NEXARA"
        base == "empresa" -> "Respondido con IA, con los textos de la empresa"
        base == "plataforma" -> "Respondido con IA, con la guía de la plataforma"
        base == "datos" -> "Respondido con IA, con tus datos de NEXARA"
        base == "oficio" -> "Respondido con IA, con conocimiento general del oficio"
        else -> "Respondido con IA"
    }

    /** Aviso sobre el redactor del chat privado: sin IA, sin preguntas abiertas o con pocas. `null` = nada que decir. */
    fun notaDeCupo(estado: EstadoAsistente?): String? = when {
        estado == null -> null
        !estado.ia ->
            "Por ahora contesto solo con lo que está en la plataforma: tus pendientes, la asistencia, los folios y cómo se hace cada cosa."
        estado.restantes <= 0 ->
            "Hoy ya usaste tus ${estado.tope} preguntas abiertas. Lo que está en la plataforma (pendientes, asistencia, folios, cómo se hace algo) te lo sigo contestando."
        estado.restantes == 1 -> "Te queda 1 pregunta abierta hoy. Lo que está en la plataforma no cuenta."
        estado.restantes <= 3 -> "Te quedan ${estado.restantes} preguntas abiertas hoy. Lo que está en la plataforma no cuenta."
        else -> null
    }
}
