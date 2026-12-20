package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer

/**
 * «Sistema» de una actividad (Adam, 20-12-2026: «muchos sub apartados necesitan el campo otro y debes de poder
 * especificar por escrito otro tipo»): sobre qué sistema se trabaja (cámaras, control de acceso…) o, si no está en
 * la lista, «Otro: <texto>». Sin Android, para probarlo en la JVM (`SistemaActividadRulesTest`).
 *
 * Espejo de `apps/web/lib/sistemas-actividad.ts` y de `apps/api/src/activities/sistemas-actividad.ts`: la lista oficial
 * la manda `GET activities/tipos` (`sistemas`, `sistemaOtro`); [RESPALDO] es la de una API que todavía no la manda. La
 * API normaliza y valida al guardar (3 a 60 caracteres); aquí solo se arma el valor y se evita mandar lo que ella rechaza.
 */
object SistemaActividadRules {
    val RESPALDO: List<String> = listOf(
        "Cámaras (CCTV)",
        "Control de acceso",
        "Red y cableado",
        "Alarma e intrusión",
        "Detección de incendio",
        "Videoportero e interfon",
        "Audio y voceo",
        "Energía y UPS",
    )

    const val OTRO_PREFIJO = "Otro: "
    const val OTRO_ETIQUETA = "Otro…"
    const val OTRO_MIN = 3
    const val OTRO_MAX = 60

    /** Lo que vale la opción «Otro…» de la lista mientras se escribe cuál (nunca viaja a la API). */
    const val OPCION_OTRO = "__otro__"

    /** Sin acentos, en minúsculas y con los espacios juntos: «Otro…» y «otro» se comparan igual. */
    private fun plano(t: String): String =
        Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase().trim().replace(Regex("\\s+"), " ")

    /** La lista que se enseña: la de la API o, sin ella, la de respaldo. */
    fun lista(delCatalogo: List<String>?): List<String> = delCatalogo?.filter { it.isNotBlank() }?.takeIf { it.isNotEmpty() } ?: RESPALDO

    /** ¿Este tipo pregunta el sistema? Una API vieja no lo manda: no se pregunta. */
    fun pide(tipo: TipoActividadDto?): Boolean = tipo?.pideSistema == true

    /** ¿El valor es «Otro», «Otro…» u «Otro: algo»? */
    fun esOtro(valor: String?): Boolean {
        val n = plano(valor.orEmpty())
        return n.trimEnd('…', '.').trim() == "otro" || n.startsWith("otro:")
    }

    /**
     * Lo que se ve en el campo mientras se escribe: el texto sin el «Otro:», con los espacios del final. Recortarlos
     * aquí se comería el espacio recién tecleado («Cercas» + espacio) y no se podrían escribir dos palabras.
     */
    fun nombreOtroCrudo(valor: String?): String {
        val m = Regex("^\\s*otro\\s*:\\s*(.*)$", RegexOption.IGNORE_CASE).matchEntire(valor.orEmpty())
        return m?.groupValues?.getOrNull(1).orEmpty()
    }

    /** El texto escrito sin el «Otro:», limpio; vacío si solo dice Otro. */
    fun nombreOtro(valor: String?): String = nombreOtroCrudo(valor).replace(Regex("\\s+"), " ").trim()

    /** El valor que queda al escribir el nombre de un sistema «Otro»: `Otro: <texto>`. */
    fun deOtro(texto: String): String = "$OTRO_PREFIJO${texto.take(OTRO_MAX)}"

    /** Lo que muestra la lista: el sistema de la lista, la opción «Otro…» o vacío. */
    fun opcion(valor: String?, lista: List<String>): String = when {
        valor.isNullOrBlank() -> ""
        valor in lista -> valor
        else -> OPCION_OTRO
    }

    /** El texto del campo de la lista: «Sin sistema», el sistema o «Otro…». */
    fun etiquetaDeOpcion(opcion: String): String = if (opcion == OPCION_OTRO) OTRO_ETIQUETA else opcion

    /**
     * Mensaje en palabras sencillas si el «Otro» no se puede guardar; `null` si todo bien (o si no hay sistema).
     * Un sistema de la lista siempre vale.
     */
    fun validar(valor: String?): String? {
        if (valor.isNullOrBlank() || !esOtro(valor)) return null
        val nombre = nombreOtro(valor)
        if (nombre.length < OTRO_MIN) return "Escribe qué sistema es (al menos $OTRO_MIN caracteres)"
        if (nombre.length > OTRO_MAX) return "Máximo $OTRO_MAX caracteres"
        return null
    }

    /** El valor que va a la API, limpio; `null` = ninguno (no se manda). */
    fun paraGuardar(valor: String?): String? {
        val t = valor?.trim().orEmpty()
        if (t.isEmpty()) return null
        return if (esOtro(t)) deOtro(nombreOtro(t)) else t
    }

    /** Para una ficha o una lista: «Cercas eléctricas» en vez de «Otro: Cercas eléctricas». */
    fun visible(valor: String?): String {
        val t = valor?.trim().orEmpty()
        if (t.isEmpty()) return ""
        return if (esOtro(t)) nombreOtro(t).ifEmpty { "Otro" } else t
    }
}
