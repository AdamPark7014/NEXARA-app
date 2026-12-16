package mx.nexara.mobile.nativeapp.ui.console.more

import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.ActividadDelDisenoDto
import mx.nexara.mobile.nativeapp.data.api.FechaEsperadaDto
import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaDelRepartoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDelPlanDto

/**
 * Lo que la reestructura del 14-12 agregó a la ficha del proyecto y el teléfono solo lee: el flujo del prospecto al
 * cierre (3.1), los pendientes del equipo que manda la API (3.9), la fecha esperada (3.11), lo que le toca a cada
 * quien por día (3.5) y la actividad de la que sale cada diseño (3.16). Las cuentas las hace la API; aquí solo se
 * dicen, con los textos de la web (`SeccionPlaneacion.tsx`, `SeccionExpediente.tsx`) y de iOS
 * (`ProyectoFichaRules.swift`). Sin Android: `ProyectoPlanRulesTest`.
 */
object ProyectoPlanRules {

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «4,5» · «4»: sin ceros de más, con coma como en México. */
    fun numero(n: Double): String {
        val redondo = Math.round(n * 10) / 10.0
        return if (redondo == Math.rint(redondo)) redondo.toLong().toString()
        else String.format(Locale.US, "%.1f", redondo).replace('.', ',')
    }

    private fun diaEnPalabras(clave: String): String? {
        if (clave.length < 10) return null
        val mes = clave.substring(5, 7).toIntOrNull() ?: return null
        val dia = clave.substring(8, 10).toIntOrNull() ?: return null
        return "$dia ${MESES.getOrNull(mes - 1) ?: return null} ${clave.substring(0, 4)}"
    }

    /** La fecha esperada en una frase (3.11), igual que `textoFechaEsperada` de la web. */
    fun textoFechaEsperada(f: FechaEsperadaDto?): String? {
        if (f == null) return null
        val fecha = f.fecha
        if (f.estado == "SIN_PENDIENTE" || fecha.isNullOrBlank()) return "Las horas del plan ya están trabajadas."
        val dias = kotlin.math.abs(f.diferenciaDias ?: 0)
        val cuantos = "$dias ${if (dias == 1) "día" else "días"}"
        val contraElPlan = when (f.estado) {
            "SE_ALARGA" -> ", $cuantos después del fin planeado."
            "SE_ACORTA" -> ", $cuantos antes del fin planeado."
            "EN_FECHA" -> ", la misma del fin planeado."
            else -> ". Falta el fin planeado para saber si se alarga o se acorta."
        }
        val hoy = f.personas
        val plan = f.personasDelPlan
        val gente = when {
            hoy == null || plan == null -> ""
            hoy < plan -> " Hoy hay $hoy de las $plan personas del plan."
            hoy > plan -> " Hoy hay $hoy personas de campo; el plan decía $plan."
            else -> ""
        }
        return "Fecha esperada: ${diaEnPalabras(fecha) ?: fecha}$contraElPlan$gente"
    }

    /** Las personas con algo repartido (3.5); quien entra va primero. */
    fun repartoVisible(r: RepartoDelPlanDto?, yo: Long?): List<PersonaDelRepartoDto> {
        val conAlgo = r?.personas.orEmpty().filter { p ->
            p.userId != null && ((p.horas ?: 0.0) > 0 || p.partidas.orEmpty().any { (it.cantidad ?: 0.0) > 0 })
        }
        if (yo == null) return conAlgo
        return conAlgo.filter { it.userId == yo } + conAlgo.filter { it.userId != yo }
    }

    /** «12 h en total · 3 h por día» · «12 h en total». */
    fun horasDe(p: PersonaDelRepartoDto): String {
        val total = "${numero(p.horas ?: 0.0)} h en total"
        val dia = p.horasPorDia ?: return total
        return "$total · ${numero(dia)} h por día"
    }

    /** «Cámaras: 8 (2 por día) · Cableado: 40 (10 por día)». Solo lo que sí le tocó. */
    fun partidasDe(p: PersonaDelRepartoDto): String = p.partidas.orEmpty().mapNotNull { x ->
        val c = x.cantidad?.takeIf { it > 0 } ?: return@mapNotNull null
        val dia = x.porDia?.let { " (${numero(it)} por día)" }.orEmpty()
        "${x.concepto?.trim().orEmpty().ifEmpty { "Partida" }}: ${numero(c)}$dia"
    }.joinToString(" · ")

    /** Debajo del título: de dónde sale y si falta repartir algo. */
    fun pieDelReparto(r: RepartoDelPlanDto): String {
        val partes = mutableListOf<String>()
        r.dias?.takeIf { it > 0 }?.let { d ->
            partes += if (d == 1) "Para acabar en 1 día de trabajo" else "Para acabar en $d días de trabajo"
        }
        partes += if (r.origen == "AJUSTADO") "Ajustado por quien lleva el proyecto" else "Repartido parejo"
        if (r.completo == false) partes += "Falta repartir parte del plan"
        return partes.joinToString(". ") + "."
    }

    /**
     * El flujo del prospecto al cierre (3.1) como pasos de la cronología. «No aplica» no se pinta (el proyecto no pasó
     * por ahí); «saltado» se pinta pendiente con la frase de la API. Con menos de dos pasos no hay flujo que enseñar.
     */
    fun pasosDelFlujo(f: FlujoProyectoDto?): List<ProyectoDetalleRules.PasoCronologia> {
        val pasos = f?.pasos.orEmpty()
            .filter { it.estado != "no_aplica" && !it.titulo.isNullOrBlank() }
            .map { p ->
                ProyectoDetalleRules.PasoCronologia(
                    id = null,
                    etiqueta = p.titulo!!.trim(),
                    pista = p.detalle?.trim().orEmpty(),
                    estado = when (p.estado) {
                        "hecho" -> ProyectoDetalleRules.EstadoPaso.HECHO
                        "actual" -> ProyectoDetalleRules.EstadoPaso.ACTUAL
                        else -> ProyectoDetalleRules.EstadoPaso.PENDIENTE
                    },
                )
            }
        return if (pasos.size >= 2) pasos else emptyList()
    }

    /** «Actividad: Armar planos (En Proceso) · 3,5 h de 2 h planeadas» (3.16), como `fraseActividadDelDiseno`. */
    fun fraseActividadDelDiseno(a: ActividadDelDisenoDto?): String? {
        if (a == null) return null
        val plan = a.horasPlan ?: 0.0
        val real = a.horasReales ?: 0.0
        val tiempo = when {
            real > 0 && plan > 0 -> "${numero(real)} h de ${numero(plan)} h planeadas"
            real > 0 -> "${numero(real)} h"
            plan > 0 -> "${numero(plan)} h ${if (plan == 1.0) "planeada" else "planeadas"}"
            else -> null
        }
        val titulo = a.titulo?.trim().orEmpty().ifEmpty { "Actividad" }
        val estatus = a.estatus?.trim()?.ifEmpty { null }?.let { " ($it)" }.orEmpty()
        return listOfNotNull("Actividad: $titulo$estatus", tiempo).joinToString(" · ")
    }

    /**
     * Lo que falta (3.9): si la API manda `completitud.faltantes`, manda ella (ahí viene «Equipo con su papel»);
     * si no, la regla local de siempre. Sin repetir etiquetas.
     */
    fun faltantes(p: ProyectoDetalleDto): List<ProyectoDetalleRules.Faltante> {
        val deApi = p.resumen?.completitud?.faltantes ?: return ProyectoDetalleRules.faltantes(p)
        if (ProyectoDetalleRules.cerrado(p.status)) return emptyList()
        return deApi.mapNotNull { f -> f.etiqueta?.trim()?.ifEmpty { null }?.let { it to f.clave } }
            .distinctBy { it.first }
            .map { (etiqueta, clave) -> ProyectoDetalleRules.Faltante(etiqueta, seccionDe(clave)) }
    }

    /** A qué parte de la ficha lleva tocar un pendiente de la API. */
    fun seccionDe(clave: String?): ProyectoDetalleRules.Seccion = when (clave) {
        "equipo_con_papel", "equipo" -> ProyectoDetalleRules.Seccion.EQUIPO
        "requerimientos" -> ProyectoDetalleRules.Seccion.REQUERIMIENTOS
        "alcance" -> ProyectoDetalleRules.Seccion.ALCANCE
        "cronograma" -> ProyectoDetalleRules.Seccion.CRONOGRAMA
        "actividad", "trabajo_cerrado" -> ProyectoDetalleRules.Seccion.ACTIVIDADES
        "acta" -> ProyectoDetalleRules.Seccion.DOCUMENTOS
        else -> ProyectoDetalleRules.Seccion.RESUMEN
    }
}
