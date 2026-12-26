package mx.nexara.mobile.nativeapp.ui.console.viaticos

/**
 * A qué se carga un viático (reestructura 14-12, Adam: «en viáticos vendría igual separado proyecto, servicio, o por
 * ejemplo operativo»). Espejo de `destino-gasto.ts` solo en lo que se pinta; la API valida igual y contesta con su
 * mensaje. Sin Android: `DestinoGastoRulesTest`. Espejo iOS: `DestinoGastoRules.swift`.
 */
enum class DestinoGasto(val clave: String, val etiqueta: String) {
    PROYECTO("PROYECTO", "Proyecto"),
    SERVICIO("SERVICIO", "Servicio"),
    OPERATIVO("OPERATIVO", "Operativo"),
}

/** Lo que el formulario manda: destino, su liga (si la lleva) y si el viaje es foráneo. */
data class DestinoElegido(
    val destino: DestinoGasto,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val foraneo: Boolean = false,
)

/** Para elegir: (id, nombre). */
data class OpcionesDestino(
    val proyectos: List<Pair<Long, String>> = emptyList(),
    val clientes: List<Pair<Long, String>> = emptyList(),
    /** A quién se le puede prestar o asignar (solo lo usan los préstamos de vehículo). */
    val personas: List<Pair<Long, String>> = emptyList(),
    /** Las que no se pudieron leer ([PROYECTOS], [CLIENTES]): vacías por una falla, no porque no haya. */
    val noCargaron: List<String> = emptyList(),
) {
    companion object {
        const val PROYECTOS = "los proyectos"
        const val CLIENTES = "los clientes de servicio"
        val NADA = OpcionesDestino(noCargaron = listOf(PROYECTOS, CLIENTES))
    }
}

object DestinoGastoRules {
    /** Los rubros por omisión, en el orden de la API; hospedaje y casetas solo fuera de la ciudad. */
    private val RUBROS: List<Triple<String, String, Boolean>> = listOf(
        Triple("ALIMENTACION", "Comidas", false),
        Triple("COMBUSTIBLE", "Gasolina", false),
        Triple("HERRAMIENTA", "Herramienta y material", false),
        Triple("TRANSPORTE", "Transporte", false),
        Triple("HOSPEDAJE", "Hospedaje", true),
        Triple("CASETA", "Casetas", true),
        Triple("OTROS", "Otros", false),
    )

    fun rubros(foraneo: Boolean): List<Pair<String, String>> =
        RUBROS.filter { foraneo || !it.third }.map { it.first to it.second }

    /** Si al quitar «Foráneo» el rubro elegido ya no aplica, vuelve al primero. */
    fun rubroVigente(actual: String, disponibles: List<Pair<String, String>>): String =
        if (disponibles.any { it.first == actual }) actual else disponibles.firstOrNull()?.first ?: actual

    /** Lo que falta para mandar, con el mismo texto de la API; null si está completo. */
    fun falta(destino: DestinoGasto?, proyectoId: Long?, clienteId: Long?): String? = when {
        destino == null -> "Di si el gasto es de un proyecto, de un servicio u operativo."
        destino == DestinoGasto.PROYECTO && proyectoId == null -> "Elige el proyecto"
        destino == DestinoGasto.SERVICIO && clienteId == null -> "Elige el cliente de servicio"
        else -> null
    }

    fun elegido(destino: DestinoGasto?, proyectoId: Long?, clienteId: Long?, foraneo: Boolean): DestinoElegido? {
        if (destino == null || falta(destino, proyectoId, clienteId) != null) return null
        return DestinoElegido(
            destino = destino,
            proyectoId = proyectoId.takeIf { destino == DestinoGasto.PROYECTO },
            servicioClienteId = clienteId.takeIf { destino == DestinoGasto.SERVICIO },
            foraneo = foraneo,
        )
    }

    fun filtrar(opciones: List<Pair<Long, String>>, consulta: String): List<Pair<Long, String>> {
        val q = consulta.trim().lowercase()
        return if (q.isEmpty()) opciones else opciones.filter { it.second.lowercase().contains(q) }
    }
}
