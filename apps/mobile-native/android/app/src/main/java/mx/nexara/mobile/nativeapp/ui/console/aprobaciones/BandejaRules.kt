package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import mx.nexara.mobile.nativeapp.data.api.LoteItemDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.parametros.ParametrosEmpresa
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules

/**
 * La bandeja de Aprobaciones junta lo que espera tu firma, venga de donde venga.
 *
 * Adam (04-11-2026): «en aprobaciones no le aparece nada sin embargo si hay por revisar cosas». Solo
 * leía `workflow/my-pending`, que nunca ha tenido filas; las evidencias viven en `me/revisiones`.
 *
 * Sin Android: se prueba en la JVM (`BandejaRulesTest`). Espejo: `BandejaRules.swift`.
 */
object BandejaRules {
    /** Lo que se aprueba de una sola vez: 50 de fábrica; el de la empresa (`evidencias.lote_max` de `me/navigation`) sale de [topeLote]. */
    const val TOPE_LOTE = ParametrosEmpresa.LOTE_MAX_FABRICA

    fun topeLote(): Int = ParametrosEmpresa.loteMax
    const val NOTA_LOTE = "Revisado en lote: todo correcto."
    const val MIN_NOTA = 5
    const val FILAS_A_LA_VISTA = 5

    data class Evidencias(
        val teTocan: List<RevisionPendienteDto> = emptyList(),
        val deOtros: List<RevisionPendienteDto> = emptyList(),
    ) {
        val total: Int get() = teTocan.size + deOtros.size
    }

    fun separar(revisiones: List<RevisionPendienteDto>): Evidencias {
        val (deOtros, teTocan) = revisiones.partition { it.paraTi == false }
        return Evidencias(teTocan = teTocan, deOtros = deOtros)
    }

    /** Un grupo por quien decide: primero lo tuyo; lo de otro jefe aparte, para que no parezca pendiente tuyo. */
    fun grupos(e: Evidencias): List<Evidencias> = listOf(Evidencias(teTocan = e.teTocan), Evidencias(deOtros = e.deOtros)).filter { it.total > 0 }

    /** Sin nada que te toque no se llama «por revisar»: se dice que son de otro jefe. */
    fun titulo(e: Evidencias): String = if (e.teTocan.isEmpty() && e.deOtros.isNotEmpty()) "Evidencias que revisa otro jefe" else "Evidencias por revisar"

    /** «28 por aprobar · 27 las aprueba otro jefe» o «3 las aprueba otro jefe». */
    fun resumen(e: Evidencias): String = listOfNotNull(
        e.teTocan.size.takeIf { it > 0 }?.let { "$it por aprobar" },
        e.deOtros.size.takeIf { it > 0 }?.let { if (it == 1) "1 la aprueba otro jefe" else "$it las aprueba otro jefe" },
    ).joinToString(" · ")

    /**
     * Revisión previa (20-12-2026): con la API nueva, el lote son solo las que «se ven bien» (lo que nadie miró nunca entra);
     * con una API anterior, que no la manda, todas las que te tocan, como antes. Sin persona no hay a quién aprobarle.
     */
    fun loteDe(e: Evidencias): List<LoteItemDto> {
        val base = if (conPrevia(e)) e.teTocan.filter { estadoPrevio(it) == BIEN } else e.teTocan
        return base.mapNotNull { r -> r.persona?.id?.let { LoteItemDto(r.activityId, it) } }.take(topeLote())
    }

    const val BIEN = "bien"
    const val REVISALO = "revisalo"

    /** La API ya manda la revisión previa (en alguna fila). */
    fun conPrevia(e: Evidencias): Boolean = (e.teTocan + e.deOtros).any { it.prerevision != null }

    /** Sin revisión previa cuenta como «Revísalo». */
    fun estadoPrevio(r: RevisionPendienteDto): String = if (r.prerevision?.estado == BIEN) BIEN else REVISALO

    /** Lo que conviene revisar con calma va primero; dentro de cada grupo, el orden que ya traían. */
    fun ordenPrevio(lista: List<RevisionPendienteDto>): List<RevisionPendienteDto> =
        lista.filter { estadoPrevio(it) == REVISALO } + lista.filter { estadoPrevio(it) == BIEN }

    /** «2 revísalo primero · 9 se ven bien»; null con una API anterior. */
    fun resumenPrevio(e: Evidencias): String? {
        if (!conPrevia(e)) return null
        val bien = e.teTocan.count { estadoPrevio(it) == BIEN }
        val revisalo = e.teTocan.size - bien
        return listOfNotNull(
            revisalo.takeIf { it > 0 }?.let { "$it revísalo primero" },
            bien.takeIf { it > 0 }?.let { if (it == 1) "1 se ve bien" else "$it se ven bien" },
        ).joinToString(" · ").ifEmpty { null }
    }

    /** La línea de cada fila: «Revísalo · Falta la foto de salida.» o «Se ve bien, falta el visto bueno». Null sin revisión previa. */
    fun lineaPrevia(r: RevisionPendienteDto): String? {
        val p = r.prerevision ?: return null
        if (r.paraTi == false) return CoreActivityRules.shortName(r.jefe).ifBlank { null }?.let { "La aprueba $it" } ?: "La aprueba su jefe"
        val primero = p.motivos.orEmpty().firstOrNull()?.takeIf { it.isNotBlank() }
        return if (estadoPrevio(r) == BIEN) "Se ve bien, falta el visto bueno" else listOfNotNull("Revísalo", primero).joinToString(" · ")
    }

    fun textoBotonLote(cuantas: Int, soloBien: Boolean = false): String = when {
        soloBien && cuantas == 1 -> "Aprobar la que se ve bien"
        soloBien -> "Aprobar las $cuantas que se ven bien"
        cuantas == 1 -> "Aprobar 1 evidencia"
        else -> "Aprobar $cuantas evidencias"
    }

    const val NOTA_IA_SUGIERE = "La IA sugiere; tú decides y calificas."

    fun notaValida(nota: String): Boolean = nota.trim().length >= MIN_NOTA

    fun calificacionValida(estrellas: Int): Boolean = estrellas in 1..5

    fun mensajeLote(aprobadas: Int, fallidas: Int): String = when {
        aprobadas == 0 && fallidas == 0 -> "No había nada que aprobar."
        fallidas == 0 -> if (aprobadas == 1) "Se aprobó 1 evidencia." else "Se aprobaron $aprobadas evidencias."
        aprobadas == 0 -> if (fallidas == 1) "No se pudo aprobar 1 evidencia." else "No se pudieron aprobar $fallidas evidencias."
        else -> "Se aprobaron $aprobadas; $fallidas no se pudieron, revísalas una por una."
    }

    /** Con algo de esto ya no es «no hay nada esperándote». [decisiones] es lo de «Lo que me toca decidir» (`me/decisiones`). */
    fun hayAlgo(filas: Int, evidencias: Evidencias, viaticos: Int, gastos: Int, decisiones: Int = 0): Boolean =
        filas > 0 || evidencias.total > 0 || viaticos > 0 || gastos > 0 || decisiones > 0

    /** Solo hay cosas de otro jefe: se dice primero que nada espera tu firma. */
    fun nadaTuyo(filas: Int, evidencias: Evidencias, viaticos: Int, gastos: Int, decisiones: Int, noCumplidas: Int): Boolean =
        evidencias.deOtros.isNotEmpty() && noCumplidas == 0 &&
            !hayAlgo(filas, Evidencias(teTocan = evidencias.teTocan), viaticos, gastos, decisiones)

    fun textoCuenta(cuantos: Int, singular: String, plural: String): String =
        if (cuantos == 1) "1 $singular" else "$cuantos $plural"
}
