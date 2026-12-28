package mx.nexara.mobile.nativeapp.ui.console.asignar

import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaAsignarDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAsignarDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TrayectoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** La actividad desde la que se abrió el formulario: ya no se elige. */
data class ActividadFija(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val fecha: String? = null,
    val responsableId: Long? = null,
)

/** Lo que se le puede apartar a una actividad; [icono] es la clave del dibujo de su módulo. */
enum class Recurso(val texto: String, val icono: String) {
    VEHICULO("Vehículo", "vehiculos"),
    VIATICO("Viático", "viaticos"),
    HERRAMIENTA("Herramienta", "herramientas"),
    MATERIAL("Material", "almacen"),
}

/**
 * Lo que comparten los formularios de asignar: cómo se nombra una actividad, cómo se busca a una persona y qué día propone la actividad.
 * Web: `components/asignar/ParaQuien.tsx`; espejo iOS: `AsignarReglas.swift`.
 */
object AsignarRules {
    private val ZONA: ZoneId = ZoneId.of("America/Mexico_City")
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun String?.conTexto(): String? = this?.trim()?.takeIf { it.isNotEmpty() }

    private fun dia(iso: String?): LocalDate? {
        val t = iso.conTexto() ?: return null
        val instante = runCatching { Instant.parse(t) }.getOrNull() ?: runCatching { OffsetDateTime.parse(t).toInstant() }.getOrNull()
        return instante?.atZone(ZONA)?.toLocalDate()
    }

    fun nombreDe(p: PersonaParaAsignarDto): String = p.nombre.conTexto() ?: "Persona ${p.id}"

    fun tituloDe(a: ActividadAsignableDto): String = a.titulo.conTexto() ?: a.folio.conTexto() ?: "Actividad ${a.id}"

    /** «IPADE · vie 18 dic · AN-0042»: lo que distingue dos actividades con el mismo título. */
    fun detalleDe(a: ActividadAsignableDto): String? = listOfNotNull(
        a.de.conTexto(),
        a.responsable.conTexto(),
        dia(a.fecha)?.let { "${DIAS[it.dayOfWeek.value - 1]} ${it.dayOfMonth} ${MESES[it.monthValue - 1]}" },
        "Terminada".takeIf { a.terminada == true },
        a.folio.conTexto().takeIf { a.titulo.conTexto() != null },
    ).joinToString(" · ").conTexto()

    fun comoAsignable(f: ActividadFija) = ActividadAsignableDto(id = f.id, folio = f.folio, titulo = f.titulo, fecha = f.fecha)

    private fun llano(x: String?): String =
        Normalizer.normalize(x.orEmpty(), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()

    /** Por nombre o por puesto, sin importar acentos. */
    fun buscarPersonas(personas: List<PersonaParaAsignarDto>, consulta: String): List<PersonaParaAsignarDto> {
        val q = llano(consulta)
        return if (q.isEmpty()) personas else personas.filter { q in llano("${it.nombre.orEmpty()} ${it.puesto.orEmpty()}") }
    }

    fun buscarActividades(actividades: List<ActividadAsignableDto>, consulta: String): List<ActividadAsignableDto> {
        val q = llano(consulta)
        return if (q.isEmpty()) actividades else actividades.filter { q in llano("${tituloDe(it)} ${detalleDe(it).orEmpty()}") }
    }

    /** Lo que la API le deja asignar a quien mira. A un trabajo ya cerrado o cancelado no se le aparta nada. */
    fun recursos(puede: PuedeAsignarDto?, estatus: String?): List<Recurso> {
        if (puede == null || TrayectoRules.cancelada(estatus) || TrayectoRules.entregada(estatus, fotoSalida = false)) return emptyList()
        return listOfNotNull(
            Recurso.VEHICULO.takeIf { puede.vehiculo == true },
            Recurso.VIATICO.takeIf { puede.viatico == true },
            Recurso.HERRAMIENTA.takeIf { puede.herramienta == true },
            Recurso.MATERIAL.takeIf { puede.material == true },
        )
    }

    /** La API solo contesta a quien asigna viáticos, herramienta o material; a los demás no se les pregunta. */
    fun leeLoAsignado(puede: PuedeAsignarDto?): Boolean =
        puede?.viatico == true || puede?.herramienta == true || puede?.material == true

    fun recursoDe(tipo: String?): Recurso = when (tipo) {
        "herramienta" -> Recurso.HERRAMIENTA
        "material" -> Recurso.MATERIAL
        else -> Recurso.VIATICO
    }

    fun tonoDe(tono: String?): NxTone = when (tono) {
        "success" -> NxTone.Success
        "warning" -> NxTone.Warning
        "danger" -> NxTone.Danger
        "info" -> NxTone.Info
        else -> NxTone.Neutral
    }

    /** Al elegir una actividad que toca otro día, el uso cae ese día de 9 a 18. Una de hoy o vencida no mueve nada. */
    fun fechasDeActividad(fecha: String?, ahora: Instant): Pair<LocalDateTime, LocalDateTime>? {
        val d = dia(fecha) ?: return null
        if (d <= ahora.atZone(ZONA).toLocalDate()) return null
        return d.atTime(9, 0) to d.atTime(18, 0)
    }
}
