package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.HerramientaPedidaDto
import mx.nexara.mobile.nativeapp.data.api.HerramientaRequisitoDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto

/** Definir lo que hay que llevar a una actividad. Límites y atajos de `apps/web/lib/herramientas-checklist.ts`; gemelo en iOS. */
object HerramientasEditorRules {
    const val MAX_RENGLONES = 40
    const val MAX_LARGO = 300

    val ATAJOS = listOf(
        "Escalera", "Taladro con brocas", "Ponchadora RJ45", "Probador de red", "Multímetro", "Juego de desarmadores",
        "Pinzas de electricista", "Arnés de seguridad", "Extensión eléctrica", "Laptop de configuración",
    )

    /** [id] nulo = todavía no está guardado. [toolId] = una pieza concreta del almacén, con su [serie]. */
    data class Renglon(
        val id: Long? = null,
        val descripcion: String,
        val cantidad: Double = 1.0,
        val productId: Long? = null,
        val toolId: Long? = null,
        val serie: String? = null,
    )

    fun desde(requisitos: List<HerramientaRequisitoDto>): List<Renglon> = requisitos.map {
        Renglon(it.id, it.descripcion.orEmpty(), it.cantidad ?: 1.0, it.productId, it.toolId, it.herramienta?.serie)
    }

    /** Sin acentos, mayúsculas ni espacios de más: así decide el servidor qué está repetido, y lo repetido lo tira callado. */
    fun clave(descripcion: String): String =
        Normalizer.normalize(descripcion, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()
            .replace(Regex("\\s+"), " ").trim()

    /** Por qué no se puede agregar; nulo si se puede. */
    fun impedimento(lista: List<Renglon>, descripcion: String): String? = when {
        clave(descripcion).isEmpty() -> "Escribe qué herramienta."
        lista.any { clave(it.descripcion) == clave(descripcion) } -> "Esa herramienta ya está en la lista."
        lista.size >= MAX_RENGLONES -> "La lista llega hasta $MAX_RENGLONES herramientas."
        else -> null
    }

    fun agregar(lista: List<Renglon>, renglon: Renglon): List<Renglon> =
        if (impedimento(lista, renglon.descripcion) == null) lista + renglon else lista

    fun escrita(texto: String): Renglon = Renglon(descripcion = texto.trim().take(MAX_LARGO))

    fun dePieza(pieza: KitPiezaDto): Renglon {
        val nombre = listOfNotNull(pieza.toolName, pieza.model).map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" ")
        return conSerie(Renglon(descripcion = nombre, toolId = pieza.id, serie = pieza.serialNumber))
    }

    fun atajos(lista: List<Renglon>): List<String> = ATAJOS.filter { impedimento(lista, it) == null }

    /** De uno en uno y nunca menos de 1; «30.5 metros» baja a 29.5. */
    fun masOMenos(cantidad: Double, paso: Int): Double = (cantidad + paso).coerceIn(minOf(cantidad, 1.0), 9999.0)

    /**
     * Lo que se manda, en orden: si el servidor rechaza uno (400) se prueba el siguiente.
     *
     * Al leer la lista el servidor no dice si la pieza guardada salió del almacén o de un kit, y al guardar exige que la de
     * almacén siga libre. La que ya se prestó para esta misma actividad se rechazaría, y no se podría corregir ningún otro
     * renglón. Por eso, al final, la pieza ya guardada se manda por su nombre y su serie. Lo recién elegido va siempre como de
     * almacén: si ya no está libre, el servidor tiene que decirlo.
     */
    fun intentos(lista: List<Renglon>): List<List<HerramientaPedidaDto>> {
        fun armar(guardadas: (Renglon) -> HerramientaPedidaDto) = lista.map { r ->
            when {
                r.toolId == null -> pedida(r, null)
                r.id == null -> pedida(r, "INVENTORY")
                else -> guardadas(r)
            }
        }
        if (lista.none { it.toolId != null && it.id != null }) return listOf(armar { pedida(it, null) })
        return listOf(
            armar { pedida(it, "INVENTORY") },
            armar { pedida(it, "KIT") },
            armar { pedida(conSerie(it).copy(toolId = null), null) },
        )
    }

    fun aviso(guardadas: Int, porNombre: Boolean): String = when {
        guardadas == 0 -> "Sin lista: la actividad puede iniciar sin revisar herramientas."
        porNombre -> "Lista guardada. Lo que ya salió del almacén quedó anotado por su nombre y serie."
        guardadas == 1 -> "Guardado: 1 herramienta por llevar."
        else -> "Guardado: $guardadas herramientas por llevar."
    }

    private fun conSerie(r: Renglon): Renglon {
        val serie = r.serie?.trim().orEmpty()
        if (serie.isEmpty() || r.descripcion.contains(serie, ignoreCase = true)) return r
        return r.copy(descripcion = "${r.descripcion.trim()} · Serie $serie".take(MAX_LARGO))
    }

    private fun pedida(r: Renglon, fuente: String?) =
        HerramientaPedidaDto(r.id, r.descripcion.trim(), r.cantidad, r.productId, r.toolId, fuente)
}
