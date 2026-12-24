package mx.nexara.mobile.nativeapp.ui.console.more

import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.ObraLigadaDto
import mx.nexara.mobile.nativeapp.data.api.ObraPorSitioDto
import mx.nexara.mobile.nativeapp.data.api.ObraPorTipoDto
import mx.nexara.mobile.nativeapp.data.api.TiemposDeObraDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo

/** Tiempos de obra, sin Android. Gemela de `ObraReglas.swift`; en la web, `erp/proyectos/obra`. Las cuentas son de la API. */
object ObraRules {
    private val PUESTOS = setOf("ceo", "dir_operaciones", "coord_operaciones", "arquitecto")

    /** Los mismos puestos que la web (`ROLES_DE_OBRA`). La API es la autoridad. */
    fun laVe(esDireccion: Boolean, rol: String?): Boolean = esDireccion || rol in PUESTOS

    private fun tiempo(min: Double?): String = NxFormatoCampo.duracion((min ?: 0.0).roundToInt())

    /** «12 actividades terminadas · 86 h · 5 ligadas a un proyecto» */
    fun resumen(d: TiemposDeObraDto): String {
        val n = d.actividades ?: 0
        val ligadas = d.ligadas ?: 0
        return listOf(
            if (n == 1) "1 actividad terminada" else "$n actividades terminadas",
            "${((d.minutos ?: 0) / 60.0).roundToInt()} h",
            if (ligadas == 1) "1 ligada a un proyecto" else "$ligadas ligadas a un proyecto",
        ).joinToString(" · ")
    }

    /** «8 veces · calculado 2 h 30 min»; sin cálculo lo dice, no enseña un cero. */
    fun detalleDeTipo(t: ObraPorTipoDto): String {
        val veces = if (t.veces == 1) "1 vez" else "${t.veces ?: 0} veces"
        return if (t.calculadoMin == null) "$veces · sin tiempo calculado" else "$veces · calculado ${tiempo(t.calculadoMin)}"
    }

    fun real(t: ObraPorTipoDto): String = tiempo(t.realMin)

    /** Tomó más de lo calculado: se marca. Sin cálculo no hay contra qué medir. */
    fun sePaso(t: ObraPorTipoDto): Boolean = t.calculadoMin != null && (t.realMin ?: 0.0) > t.calculadoMin

    fun detalleDeSitio(s: ObraPorSitioDto): String {
        val n = s.actividades ?: 0
        return "${if (n == 1) "1 actividad" else "$n actividades"} · ${tiempo(s.minutos)}"
    }

    fun porLigar(s: ObraPorSitioDto): List<Long> = s.sinProyecto.orEmpty()

    /** Lo que quedó: si otro ligó alguna mientras tanto, se dice. */
    fun quedo(r: ObraLigadaDto): String {
        val n = r.ligadas ?: 0
        val ligadas = if (n == 1) "1 actividad ligada al proyecto." else "$n actividades ligadas al proyecto."
        return if ((r.omitidas ?: 0) > 0) "$ligadas ${r.omitidas} ya no se podían ligar." else ligadas
    }
}
