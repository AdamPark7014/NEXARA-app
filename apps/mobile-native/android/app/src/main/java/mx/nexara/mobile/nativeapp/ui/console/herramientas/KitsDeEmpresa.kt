package mx.nexara.mobile.nativeapp.ui.console.herramientas

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitEventoDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto

/**
 * Los kits de cada persona, para quien administra: qué trae, qué toca revisar, qué daño falta resolver.
 * Mismas reglas que la web (`ToolUserKitPanel`, `KitInspeccionesPanel`); gemelo: `KitsDeEmpresa.swift`.
 */
object KitsDeEmpresa {

    /** Cada cuánto se revisa. 0 = sin revisión periódica. */
    val CADENCIAS: List<Int> = listOf(0, 30, 60, 90, 180)

    /** Lo de la próxima semana ya se puede ir revisando. */
    private const val DIAS_POR_VENCER = 7L

    /** Los que acepta el servidor en una revisión. */
    const val MAX_FOTOS_REVISION = 8

    enum class Estado(val api: String, val etiqueta: String, val tono: HerramientasRules.Tono) {
        OK("OK", "En orden", HerramientasRules.Tono.EXITO),
        OBSERVADO("OBSERVADO", "Con observaciones", HerramientasRules.Tono.AVISO),
        DANADO("DANADO", "Dañado", HerramientasRules.Tono.PELIGRO),
        ;

        companion object {
            fun de(api: String?): Estado = entries.firstOrNull { it.api == api } ?: OK
        }
    }

    enum class Causa(val api: String, val etiqueta: String, val queSigue: String) {
        FALLA(
            "EQUIPMENT_FAILURE",
            "Falla del equipo",
            "Se va a reparación. Si hay otra igual en almacén, se le asigna en su lugar.",
        ),
        MAL_USO("USER_MISUSE", "Mal uso", "Se va a reparación y se le genera una multa por el monto que pongas."),
    }

    data class KitDePersona(val personaId: Long, val nombre: String, val piezas: List<KitAsignacionDto>)

    /** Lo que cada quien trae hoy, por nombre; lo que reclama atención va primero. */
    fun porPersona(kits: List<KitAsignacionDto>, consulta: String, hoy: LocalDate): List<KitDePersona> {
        val busca = llano(consulta)
        return HerramientasRules.kitActivo(kits)
            .filter { it.user?.id != null }
            .groupBy { it.user!!.id!! }
            .mapNotNull { (id, piezas) ->
                val nombre = piezas.first().user?.nombre?.trim()?.ifEmpty { null } ?: "Persona $id"
                val visibles = if (busca.isEmpty() || busca in llano(nombre)) piezas else piezas.filter { coincide(it, busca) }
                KitDePersona(id, nombre, HerramientasRules.ordenarKit(visibles, hoy)).takeIf { visibles.isNotEmpty() }
            }
            .sortedBy { llano(it.nombre) }
    }

    /** Vencidos y los de la próxima semana, del más atrasado al que falta más. */
    fun porRevisar(kits: List<KitAsignacionDto>, hoy: LocalDate): List<KitAsignacionDto> =
        HerramientasRules.kitActivo(kits)
            .mapNotNull { kit -> HerramientasRules.diasPara(kit.proximaInspeccion, hoy)?.let { kit to it } }
            .filter { it.second <= DIAS_POR_VENCER }
            .sortedBy { it.second }
            .map { it.first }

    fun cuandoToca(asignacion: KitAsignacionDto, hoy: LocalDate): Pair<String, HerramientasRules.Tono>? {
        val dias = HerramientasRules.diasPara(asignacion.proximaInspeccion, hoy) ?: return null
        return when {
            dias == 0L -> "Toca hoy" to HerramientasRules.Tono.PELIGRO
            dias < 0 -> "${contarDias(-dias)} de atraso" to HerramientasRules.Tono.PELIGRO
            dias <= DIAS_POR_VENCER -> "En ${contarDias(dias)}" to HerramientasRules.Tono.AVISO
            else -> "En ${contarDias(dias)}" to HerramientasRules.Tono.NEUTRO
        }
    }

    /** Lo más urgente de la pieza, en un chip. */
    fun chip(asignacion: KitAsignacionDto, hoy: LocalDate): Pair<String, HerramientasRules.Tono> {
        val reportes = reportesPendientes(asignacion).size
        val dias = HerramientasRules.diasPara(asignacion.proximaInspeccion, hoy)
        return when {
            reportes > 0 -> (if (reportes == 1) "Daño reportado" else "$reportes daños reportados") to HerramientasRules.Tono.AVISO
            asignacion.inventoryItem?.status == "IN_REPAIR" -> "En reparación" to HerramientasRules.Tono.AVISO
            dias != null && dias <= 0 -> "Por revisar" to HerramientasRules.Tono.PELIGRO
            else -> "Sin pendientes" to HerramientasRules.Tono.EXITO
        }
    }

    fun reportesPendientes(asignacion: KitAsignacionDto): List<KitEventoDto> =
        asignacion.events.orEmpty().filter { it.resolution == "PENDING" && it.id != null }

    fun etiquetaCadencia(dias: Int?): String = if (dias == null || dias <= 0) "Sin revisión" else "$dias días"

    fun avisoCadencia(dias: Int): String = if (dias > 0) "Se revisa cada $dias días." else "Ya no tiene revisión periódica."

    /** Con un daño sin resolver no se regresa: el servidor tampoco deja. */
    fun puedeRegresar(asignacion: KitAsignacionDto): Boolean =
        asignacion.isActive != false && reportesPendientes(asignacion).isEmpty()

    fun faltaParaAsignar(piezaId: Long?, personaId: Long?): String? = when {
        piezaId == null -> "Elige la herramienta."
        personaId == null -> "Elige a la persona."
        else -> null
    }

    fun faltaParaRevision(estado: Estado, notas: String): String? =
        if (estado != Estado.OK && notas.isBlank()) "Escribe qué observaste." else null

    /** El monto en pesos, o `null` si no es un número mayor a cero. Acepta «1,250.50». */
    fun monto(texto: String): Double? =
        texto.replace(",", "").replace("$", "").trim().toDoubleOrNull()?.takeIf { it > 0 && it.isFinite() }

    fun faltaParaResolver(causa: Causa?, montoTexto: String): String? = when {
        causa == null -> "Elige qué pasó."
        causa == Causa.MAL_USO && monto(montoTexto) == null -> "Escribe el monto de la multa."
        else -> null
    }

    /** Los estados que se pueden poner a mano. Vacío: la trae alguien en préstamo y cambia sola al recibirla. */
    fun estadosEditables(pieza: KitPiezaDto): List<Pair<String, String>> {
        val enKit = pieza.poseedor?.tipo == "KIT"
        val fuera = pieza.poseedor?.tipo == "PRESTAMO" || pieza.poseedor?.tipo == "APARTADA"
        return when {
            fuera -> emptyList()
            enKit && pieza.status == "IN_REPAIR" -> listOf("IN_REPAIR" to "En reparación", "AVAILABLE" to "Ya reparada")
            enKit -> listOf("ASSIGNED" to "En su kit", "IN_REPAIR" to "En reparación")
            else -> listOf("AVAILABLE" to "Disponible", "IN_REPAIR" to "En reparación", "RETIRED" to "Dada de baja")
        }
    }

    fun ayudaDeEstado(pieza: KitPiezaDto): String {
        val nombre = pieza.poseedor?.persona?.nombre?.trim()?.ifEmpty { null } ?: "alguien"
        return when (pieza.poseedor?.tipo) {
            "PRESTAMO" -> "La trae $nombre: al recibirla cambia sola."
            "APARTADA" -> "Está apartada para $nombre: al entregarla cambia sola."
            "KIT" -> "Es del kit de $nombre. Ya reparada, vuelve a su kit."
            else -> "Dada de baja, sale del inventario activo."
        }
    }

    fun faltaParaEditar(nombre: String, modelo: String, serie: String): String? = when {
        nombre.isBlank() -> "Escribe el nombre."
        modelo.isBlank() -> "Escribe el modelo."
        serie.isBlank() -> "Escribe el número de serie."
        else -> null
    }

    private fun contarDias(n: Long): String = if (n == 1L) "1 día" else "$n días"

    private fun coincide(asignacion: KitAsignacionDto, busca: String): Boolean {
        val pieza = asignacion.inventoryItem
        return listOf(pieza?.toolName, pieza?.model, pieza?.serialNumber, pieza?.codigoInterno).any { busca in llano(it.orEmpty()) }
    }

    private fun llano(texto: String): String =
        java.text.Normalizer.normalize(texto.trim().lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
}
