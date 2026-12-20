package mx.nexara.mobile.nativeapp.ui.console.activities

/**
 * Modelo único de actividades (Adam, 18-12-2026; API d74323fef `GET activities/tipos`): Área → Tipo. El catálogo
 * vive en la API (`apps/api/src/activities/tipos-actividad.ts`); aquí solo cómo se filtra y qué fija cada tipo.
 */
data class AreaActividadDto(
    val clave: String = "",
    val nombre: String = "",
    val ayuda: String = "",
)

data class TipoActividadDto(
    val clave: String = "",
    val area: String = "",
    val nombre: String = "",
    val ayuda: String = "",
    val coreKind: String = "",
    val ticketType: String = "OTRO",
    val ticketTypeCustom: String? = null,
    val titulo: String? = null,
    val pide: List<String> = emptyList(),
    val cierre: String = "",
    /** Dónde se hace (auditoría 19-12): `escritorio` (sin foto de entrada ni salida) o `campo`. */
    val lugar: String = "campo",
    /** ¿Pregunta «Sistema» (Cámaras, Control de acceso…)? (20-12-2026). Opcional al asignar; API vieja: no viene. */
    val pideSistema: Boolean = false,
)

/** Cómo se escribe «Otro» en «Sistema» (`sistemaOtro` de `GET activities/tipos`): prefijo, etiqueta y largo del texto. */
data class SistemaOtroDto(
    val prefijo: String = SistemaActividadRules.OTRO_PREFIJO,
    val etiqueta: String = SistemaActividadRules.OTRO_ETIQUETA,
    val min: Int = SistemaActividadRules.OTRO_MIN,
    val max: Int = SistemaActividadRules.OTRO_MAX,
)

data class CatalogoTiposDto(
    val areas: List<AreaActividadDto> = emptyList(),
    val tipos: List<TipoActividadDto> = emptyList(),
    /** Los sistemas de la lista (20-12-2026); vacío en una API vieja: se usa [SistemaActividadRules.RESPALDO]. */
    val sistemas: List<String> = emptyList(),
    val sistemaOtro: SistemaOtroDto? = null,
)

object TiposActividadRules {
    data class Permitidos(val areas: List<AreaActividadDto>, val tipos: List<TipoActividadDto>)

    /** Solo los tipos cuyo `coreKind` se le puede asignar a esa persona; áreas sin tipos no salen (igual que la web). */
    fun permitidos(catalogo: CatalogoTiposDto?, kinds: List<String>): Permitidos {
        if (catalogo == null) return Permitidos(emptyList(), emptyList())
        val tipos = catalogo.tipos.filter { it.coreKind in kinds }
        val areas = catalogo.areas.filter { a -> tipos.any { it.area == a.clave } }
        return Permitidos(areas, tipos)
    }

    fun pideProyecto(tipo: TipoActividadDto?): Boolean = tipo?.pide?.contains("proyecto") == true

    /** El tipo fija ticketType y su nombre, pide proyecto si hace falta y exige día y hora si trae `horario`. */
    fun metaDelTipo(meta: CoreActivityKinds.KindMeta, tipo: TipoActividadDto?): CoreActivityKinds.KindMeta {
        if (tipo == null) return meta
        return meta.copy(
            ticketType = tipo.ticketType,
            ticketTypeCustom = tipo.ticketTypeCustom,
            projectMode = if (pideProyecto(tipo)) CoreActivityKinds.WITH_PROJECT else meta.projectMode,
            requiresSchedule = meta.requiresSchedule || "horario" in tipo.pide,
        )
    }

    /** Formulario recién montado para el tipo: su título de arranque y su clave. */
    fun formInicial(base: CoreActivityKinds.FormState, tipo: TipoActividadDto?): CoreActivityKinds.FormState =
        if (tipo == null) base else base.copy(titulo = tipo.titulo ?: base.titulo, tipoClave = tipo.clave)

    fun cierreTexto(tipo: TipoActividadDto): String = "Se da por terminada con: ${tipo.cierre.lowercase()}."

    /** Lo que el formulario va a pedir después, para que quien asigna sepa qué sigue. null = nada especial. */
    fun pideTexto(tipo: TipoActividadDto): String? = tipo.pide.mapNotNull { PIDE[it] }.distinct()
        .takeIf { it.isNotEmpty() }?.joinToString(" · ", prefix = "Te va a pedir: ")

    private val PIDE = mapOf(
        "proyecto" to "proyecto",
        "clienteServicio" to "cliente de servicio",
        "clienteFinal" to "cliente final",
        "horario" to "día y hora",
        "equipos" to "equipos",
    )
}
