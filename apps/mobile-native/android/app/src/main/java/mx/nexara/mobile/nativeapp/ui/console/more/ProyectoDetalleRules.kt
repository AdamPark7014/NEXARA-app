package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.PasadoAComercialDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.data.api.ProyectoAlcanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoEtapaDto

/**
 * El detalle de un proyecto en el teléfono. Adam (04-11-2026): «en proyectos aparece pero no deja
 * apretar nada ni ver nada». Mismas etiquetas que la web (`lib/proyectos-api.ts`).
 *
 * Sin Android: se prueba en la JVM (`ProyectoDetalleRulesTest`). Espejo: `ProyectoDetalleRules.swift`.
 */
object ProyectoDetalleRules {
    /** Lo que se mueve, antes de confirmar: no se deshace desde la app. */
    fun preguntaComercial(cliente: String?): String =
        "Deja de ser proyecto y pasa a la parte comercial de ${cliente?.trim()?.ifEmpty { null } ?: "su cliente"}, con sus actividades, " +
            "cotizaciones, documentos y reuniones. El proyecto queda cancelado y no se puede regresar desde aquí."

    /** «Quedó con «IPADE»: 3 actividades y 1 cotización.» */
    fun avisoDeComercial(r: PasadoAComercialDto): String {
        val m = r.movidas
        val partes = listOf(
            Triple(m?.actividades, "actividad", "actividades"),
            Triple(m?.cotizaciones, "cotización", "cotizaciones"),
            Triple(m?.documentos, "documento", "documentos"),
            Triple(m?.reuniones, "reunión", "reuniones"),
        ).mapNotNull { (n, una, varias) -> n?.takeIf { it > 0 }?.let { "$it ${if (it == 1) una else varias}" } }
        val quien = r.clienteFinal?.nombre?.trim()?.ifEmpty { null }?.let { "«$it»" } ?: "su cliente comercial"
        if (partes.isEmpty()) return "Quedó con $quien. No tenía nada más que mover."
        val lista = if (partes.size == 1) partes[0] else partes.dropLast(1).joinToString(", ") + " y " + partes.last()
        return "Quedó con $quien: $lista."
    }

    /** Las pestañas de la ficha, en el orden de la web (`erp/proyectos/[id]/page.tsx`, 13-12-2026). */
    enum class Seccion(val etiqueta: String) {
        RESUMEN("Resumen"),
        CRONOGRAMA("Cronograma"),
        ALCANCE("Alcance"),
        REQUERIMIENTOS("Requerimientos"),
        EQUIPO("Equipo"),
        DOCUMENTOS("Documentos"),
        ACTIVIDADES("Actividades"),
    }

    /**
     * Las mismas pestañas que la web, siempre: el aviso «Al plan le falta» manda a Equipo o a Requerimientos
     * aunque estén vacías, y cada una dice qué falta en su estado vacío.
     */
    fun secciones(p: ProyectoDetalleDto): List<Seccion> =
        if (gestiona(p)) Seccion.entries else listOf(Seccion.RESUMEN, Seccion.DOCUMENTOS, Seccion.ACTIVIDADES)

    /**
     * Adam (18-12-2026): «que un proyecto solo vea lo que tiene que ver». Sin `gestiona` la ficha va sin botones de
     * estado ni edición y sin Plan, Alcance, Requerimientos, Historial ni Equipo. Sin `miPapel` (API vieja), como antes.
     */
    fun gestiona(p: ProyectoDetalleDto): Boolean = p.miPapel?.gestiona != false

    /** Sin `veDinero`: sin cotización, costos ni presupuesto. */
    fun veDinero(p: ProyectoDetalleDto): Boolean = p.miPapel?.veDinero != false

    /** Cuántos renglones tiene cada pestaña (la web los pone a la derecha del nombre); nulo = sin número. */
    fun conteo(p: ProyectoDetalleDto, s: Seccion): Int? = when (s) {
        Seccion.RESUMEN -> null
        Seccion.CRONOGRAMA -> etapasVivas(p.milestones).size
        Seccion.ALCANCE -> p.scopeItems.orEmpty().size
        Seccion.REQUERIMIENTOS -> p.requirements.orEmpty().size
        Seccion.EQUIPO -> p.members.orEmpty().size
        Seccion.DOCUMENTOS -> p.documents.orEmpty().size
        Seccion.ACTIVIDADES -> p.activities.orEmpty().size
    }

    /** Lo que dice una pestaña vacía. */
    fun vacio(s: Seccion): String = when (s) {
        Seccion.RESUMEN -> ""
        Seccion.CRONOGRAMA -> "Este proyecto todavía no tiene etapas."
        Seccion.ALCANCE -> "Todavía no hay partidas en el alcance."
        Seccion.REQUERIMIENTOS -> "Faltan los requerimientos del sitio: accesos, permisos y horarios."
        Seccion.EQUIPO -> "Solo está quien lo lleva. Falta el equipo de trabajo."
        Seccion.DOCUMENTOS -> "Sin documentos todavía."
        Seccion.ACTIVIDADES -> "Todavía no hay actividades ligadas al proyecto."
    }

    // ---------------------------------------------------------------------------------------------
    // Documentos del proyecto: se abren en la app (antes decían «Se abre desde la computadora»)
    // ---------------------------------------------------------------------------------------------

    /** Tipo en palabras para el renglón: «PDF», «Excel», «Plano»… por la extensión; si no, por la clase del documento. */
    fun tipoDeDocumento(d: ProyectoDocumentoDto): String {
        val ext = (d.fileUrl ?: d.nombre).orEmpty().substringBefore('?').substringAfterLast('.', "").lowercase()
        return when (ext) {
            "pdf" -> "PDF"
            "xlsx", "xlsm", "xls", "csv" -> "Excel"
            "docx", "doc" -> "Word"
            "pptx", "ppt" -> "PowerPoint"
            "png", "jpg", "jpeg", "webp", "gif", "heic", "heif" -> "Imagen"
            "txt" -> "Texto"
            "zip" -> "ZIP"
            else -> when (d.kind?.trim()?.uppercase()) {
                "PLANO" -> "Plano"
                "ACTA" -> "Acta"
                "CONTRATO" -> "Contrato"
                "COTIZACION" -> "Cotización"
                "MINUTA" -> "Minuta"
                "REPORTE" -> "Reporte"
                else -> "Archivo"
            }
        }
    }

    /** «PDF · subido el 12 mar»; sin fecha, solo el tipo. Sin archivo en el servidor se dice, no se finge que abre. */
    fun detalleDeDocumento(d: ProyectoDocumentoDto, hoy: java.time.LocalDate = mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.hoyMexico()): String {
        if (!puedeAbrirDocumento(d)) return "Sin archivo cargado"
        val fecha = ProyectosRules.fechaCorta(d.createdAt, hoy)?.let { "subido el $it" }
        return listOfNotNull(tipoDeDocumento(d), fecha).joinToString(" · ")
    }

    /** Solo se abre lo que trae dirección del archivo. */
    fun puedeAbrirDocumento(d: ProyectoDocumentoDto): Boolean = !d.fileUrl.isNullOrBlank()

    /**
     * Nombre del archivo al bajarlo a la caché: el nombre del documento con la extensión de su archivo si no la trae
     * («Plano planta baja» + `.pdf`), para que el visor y «Compartir» sepan qué es.
     */
    fun nombreDeArchivo(d: ProyectoDocumentoDto): String {
        val nombre = d.nombre?.trim().orEmpty().ifEmpty { "Documento ${d.id ?: ""}".trim() }
        val ext = d.fileUrl.orEmpty().substringBefore('?').substringAfterLast('/').substringAfterLast('.', "").lowercase()
            .takeIf { it.length in 2..5 && it.all(Char::isLetterOrDigit) }
            .orEmpty()
        val yaLaTrae = ext.isNotEmpty() && nombre.lowercase().endsWith(".$ext")
        return if (ext.isEmpty() || yaLaTrae) nombre else "$nombre.$ext"
    }

    // ---------------------------------------------------------------------------------------------
    // Cronología de la cabecera (`apps/web/lib/proyecto-cronologia.ts`)
    // ---------------------------------------------------------------------------------------------

    enum class EstadoPaso { HECHO, ACTUAL, PENDIENTE }

    data class PasoCronologia(val id: Long?, val etiqueta: String, val pista: String, val estado: EstadoPaso)

    const val MIN_ETAPAS = 2
    const val MAX_ETAPAS = 6

    /** Con menos de dos etapas no hay cronología que enseñar; con más de seis no cabe. */
    fun tieneCronologia(etapas: List<ProyectoEtapaDto>?): Boolean = etapasVivas(etapas).size in MIN_ETAPAS..MAX_ETAPAS

    /**
     * Un paso por etapa. Cumplida = hecha. La que está en curso es la actual; si ninguna lo está, la primera que
     * falta. En un proyecto terminado o cancelado no hay actual. `hoy` en AAAA-MM-DD.
     */
    fun cronologia(etapas: List<ProyectoEtapaDto>?, hoy: String, cerrado: Boolean = false): List<PasoCronologia> {
        val vivas = etapasVivas(etapas)
        val actual = if (cerrado) null else etapaActual(etapas)
        return vivas.map { e ->
            val cumplida = e.status == "CUMPLIDO"
            val plan = e.plannedDate?.take(10).orEmpty()
            val pista = when {
                cumplida -> ProyectosRules.fechaCorta(e.actualDate ?: e.plannedDate)?.let { "Cumplida el $it" } ?: "Cumplida"
                plan.isEmpty() -> "Sin fecha"
                plan < hoy -> "Venció el ${ProyectosRules.fechaCorta(e.plannedDate)}"
                else -> ProyectosRules.fechaCorta(e.plannedDate) ?: "Sin fecha"
            }
            PasoCronologia(
                id = e.id,
                etiqueta = e.name?.trim().orEmpty().ifEmpty { "Etapa" },
                pista = pista,
                estado = when {
                    cumplida -> EstadoPaso.HECHO
                    actual != null && e.id == actual.id -> EstadoPaso.ACTUAL
                    else -> EstadoPaso.PENDIENTE
                },
            )
        }
    }

    fun cerrado(status: String?): Boolean = status == "COMPLETED" || status == "CANCELLED"

    // ---------------------------------------------------------------------------------------------
    // Botones de estado (`apps/web/lib/proyecto-plan.ts`, copia de la API `proyecto-estado.ts`)
    // ---------------------------------------------------------------------------------------------

    data class AccionDeEstado(
        val hacia: String,
        val etiqueta: String,
        val pideMotivo: Boolean = false,
        val pideFechaDeEntrega: Boolean = false,
        val peligro: Boolean = false,
    )

    private val TRANSICIONES = mapOf(
        "PLANNED" to listOf("ACTIVE", "ON_HOLD", "CANCELLED"),
        "ACTIVE" to listOf("ON_HOLD", "COMPLETED", "CANCELLED"),
        "ON_HOLD" to listOf("ACTIVE", "PLANNED", "COMPLETED", "CANCELLED"),
        "COMPLETED" to listOf("ACTIVE"),
        "CANCELLED" to listOf("PLANNED", "ACTIVE"),
    )

    private fun etiquetaDeAccion(desde: String, hacia: String): String = when (hacia) {
        "ACTIVE" -> when (desde) {
            "PLANNED" -> "Arrancar proyecto"
            "ON_HOLD" -> "Reanudar"
            "COMPLETED" -> "Reabrir"
            else -> "Reactivar en curso"
        }
        "PLANNED" -> if (desde == "CANCELLED") "Reactivar como planeado" else "Regresar a planeado"
        "ON_HOLD" -> "Poner en pausa"
        "COMPLETED" -> "Dar por terminado"
        "CANCELLED" -> "Cancelar proyecto"
        else -> etiquetaEstado(hacia)
    }

    /** Los botones que tiene sentido ofrecer desde el estado actual, como en la web. */
    fun accionesDeEstado(desde: String?): List<AccionDeEstado> =
        TRANSICIONES[desde].orEmpty().map { hacia ->
            AccionDeEstado(
                hacia = hacia,
                etiqueta = etiquetaDeAccion(desde.orEmpty(), hacia),
                pideMotivo = hacia == "CANCELLED",
                pideFechaDeEntrega = hacia == "COMPLETED",
                peligro = hacia == "CANCELLED",
            )
        }

    /**
     * La acción principal (botón lleno) es la que hace avanzar: arrancar, reanudar, terminar o reabrir. Cancelar
     * nunca es la principal. Nula si solo hay acciones secundarias.
     */
    /**
     * El botón grande de la cabecera: solo arrancar o reanudar (capataz 13-12). Pausar, terminar y cancelar van en el
     * menú «⋯»: arriba de todo, antes de cualquier dato, se tocaban sin querer. Con un paso por asignar ([hayPaso]),
     * «Arrancar proyecto» también va ahí: el botón de la ficha es el del paso.
     */
    fun accionPrincipal(acciones: List<AccionDeEstado>, desde: String?, hayPaso: Boolean): AccionDeEstado? =
        acciones.firstOrNull { it.hacia == "ACTIVE" }?.takeUnless { hayPaso && desde == "PLANNED" }

    /** El atraso o el riesgo con el mismo texto que la lista («Retrasado 6 días», «En riesgo»). Solo si está vivo. */
    fun chipDeSalud(status: String?, resumen: mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto?): Pair<String, NxTone>? {
        val estado = status.orEmpty().uppercase()
        if (estado == "COMPLETED" || estado == "CANCELLED" || resumen == null) return null
        val salud = ProyectosRules.salud(resumen.salud)
        val base = resumen.etiqueta?.trim()?.ifEmpty { null } ?: salud.etiqueta
        return when (salud) {
            ProyectosRules.Salud.RETRASADO -> {
                val dias = resumen.diasDeRetraso ?: 0
                (if (dias > 0) "$base $dias ${if (dias == 1) "día" else "días"}" else base) to NxTone.Danger
            }
            ProyectosRules.Salud.EN_RIESGO -> base to NxTone.Warning
            else -> null
        }
    }

    // ---------------------------------------------------------------------------------------------
    // Siguiente paso y lo que falta (`apps/web/lib/hilo-negocio.ts`)
    // ---------------------------------------------------------------------------------------------

    enum class AccionDePaso { ACTIVIDAD, FACTURAR }

    data class SiguientePaso(val titulo: String, val texto: String, val accion: AccionDePaso?)

    /** Lo que le toca al proyecto ahora, si algo le toca. Sin aviso cuando ya va caminando. */
    fun siguientePaso(p: ProyectoDetalleDto): SiguientePaso? {
        val actividades = p.activities.orEmpty().size
        return when {
            p.status == "CANCELLED" -> null
            p.status == "COMPLETED" ->
                if (p.cotizacion?.id == null || p.factura?.estado == "FACTURADA") null
                else SiguientePaso(
                    "Siguiente paso: facturar",
                    "El trabajo ya se entregó y su cotización sigue en Por facturar.",
                    AccionDePaso.FACTURAR,
                )
            actividades == 0 -> {
                val partidas = if (p.cotizacion?.id != null) p.scopeItems.orEmpty().size else 0
                SiguientePaso(
                    "Siguiente paso: programar el trabajo",
                    when (partidas) {
                        0 -> "Falta decidir quién hace qué y cuándo."
                        1 -> "La partida ya está en el alcance. Falta decidir quién hace qué y cuándo."
                        else -> "Las $partidas partidas ya están en el alcance. Falta decidir quién hace qué y cuándo."
                    },
                    AccionDePaso.ACTIVIDAD,
                )
            }
            p.status == "PLANNED" -> SiguientePaso(
                "Siguiente paso: arrancar",
                if (actividades == 1) "Ya hay 1 actividad programada. Márcalo cuando empiece el trabajo."
                else "Ya hay $actividades actividades programadas. Márcalo cuando empiece el trabajo.",
                null,
            )
            else -> null
        }
    }

    data class Faltante(val etiqueta: String, val seccion: Seccion)

    /** Lo que todavía no se ha capturado. Quien lo lleva cuenta como una persona: «equipo» es que haya otra. */
    fun faltantes(p: ProyectoDetalleDto): List<Faltante> {
        if (cerrado(p.status)) return emptyList()
        return buildList {
            if (p.endDate.isNullOrBlank()) add(Faltante("Fecha de entrega", Seccion.RESUMEN))
            if (p.members.orEmpty().size <= 1) add(Faltante("Equipo de trabajo", Seccion.EQUIPO))
            if (p.requirements.isNullOrEmpty()) add(Faltante("Requerimientos del sitio", Seccion.REQUERIMIENTOS))
        }
    }

    fun etiquetaEstado(status: String?): String = when (status) {
        "PLANNED" -> "Planeado"
        "ACTIVE" -> "En curso"
        "ON_HOLD" -> "En pausa"
        "COMPLETED" -> "Terminado"
        "CANCELLED" -> "Cancelado"
        else -> "Sin estado"
    }

    /** Etapa viva con su fecha prevista ya pasada (`hoy` en ISO, día de México): se dice «Atrasada», no «En curso». */
    fun etapaVencida(status: String?, plannedDate: String?, hoy: String): Boolean {
        if (status == "CUMPLIDO" || status == "CANCELADO") return false
        val plan = plannedDate.orEmpty().take(10)
        return plan.isNotEmpty() && plan < hoy
    }

    /** «Atrasada» si ya venció; si no, la etiqueta de siempre. */
    fun etiquetaEtapa(status: String?, plannedDate: String?, hoy: String): String =
        if (etapaVencida(status, plannedDate, hoy)) "Atrasada" else etiquetaEtapa(status)

    fun etiquetaEtapa(status: String?): String = when (status) {
        "PENDIENTE" -> "Pendiente"
        "EN_CURSO" -> "En curso"
        "CUMPLIDO" -> "Cumplida"
        "CANCELADO" -> "Cancelada"
        else -> "Sin estado"
    }

    fun etiquetaRequerimiento(status: String?): String = when (status) {
        "PENDIENTE" -> "Pendiente"
        "EN_PROCESO" -> "En proceso"
        "CUMPLIDO" -> "Listo"
        "NO_APLICA" -> "No aplica"
        else -> "Sin estado"
    }

    fun etiquetaRol(rolEtiqueta: String?, role: String?): String =
        rolEtiqueta?.trim()?.takeIf { it.isNotEmpty() } ?: when (role) {
            "RESPONSABLE" -> "Responsable"
            "COORDINADOR" -> "Coordinador"
            "INGENIERO" -> "Ingeniero"
            "INSTALADOR" -> "Instalador"
            "ADMINISTRATIVO" -> "Administrativo"
            "APOYO" -> "Apoyo"
            else -> "Equipo"
        }

    private val ORDEN_ALCANCE = listOf("ENTREGABLE", "EXCLUSION", "SUPUESTO")

    fun tituloAlcance(kind: String?): String = when (kind) {
        "ENTREGABLE" -> "Qué entregamos"
        "EXCLUSION" -> "Qué no incluye"
        "SUPUESTO" -> "De qué partimos"
        else -> "Alcance"
    }

    fun alcancePorTipo(items: List<ProyectoAlcanceDto>?): List<Pair<String, List<ProyectoAlcanceDto>>> =
        items.orEmpty()
            .groupBy { it.kind.orEmpty() }
            .toList()
            .sortedBy { (k, _) -> ORDEN_ALCANCE.indexOf(k).let { i -> if (i < 0) ORDEN_ALCANCE.size else i } }
            .map { (k, v) -> tituloAlcance(k) to v.sortedBy { it.orden ?: 0 } }

    fun etapasEnOrden(etapas: List<ProyectoEtapaDto>?): List<ProyectoEtapaDto> =
        etapas.orEmpty().sortedBy { it.orden ?: Int.MAX_VALUE }

    /** Las etapas vivas: sin las canceladas, en su orden (igual que `lib/proyecto-cronologia.ts` de la web). */
    fun etapasVivas(etapas: List<ProyectoEtapaDto>?): List<ProyectoEtapaDto> =
        etapasEnOrden(etapas).filter { it.status != "CANCELADO" }

    /** En qué etapa va el proyecto: la que está en curso o, si ninguna, la primera que falta. Nula si ya cumplió todas. */
    fun etapaActual(etapas: List<ProyectoEtapaDto>?): ProyectoEtapaDto? {
        val vivas = etapasVivas(etapas)
        return vivas.firstOrNull { it.status == "EN_CURSO" } ?: vivas.firstOrNull { it.status != "CUMPLIDO" }
    }

    /** «3 de 5 cumplidas», o nulo si el proyecto no tiene etapas. */
    fun conteoDeEtapas(etapas: List<ProyectoEtapaDto>?): String? {
        val vivas = etapasVivas(etapas)
        if (vivas.isEmpty()) return null
        return "${vivas.count { it.status == "CUMPLIDO" }} de ${vivas.size} cumplidas"
    }

    /** El nombre de la etapa actual para el resumen; con todas cumplidas lo dice. */
    fun nombreDeEtapaActual(etapas: List<ProyectoEtapaDto>?): String? {
        if (etapasVivas(etapas).isEmpty()) return null
        return etapaActual(etapas)?.name?.trim()?.takeIf { it.isNotEmpty() } ?: "Todas cumplidas"
    }

    /** La misma lista que en la web, sin el estado actual. */
    fun estadosPosibles(actual: String?): List<String> =
        listOf("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED").filter { it != actual }

    fun pideMotivo(estado: String): Boolean = estado == "CANCELLED"

    fun motivoValido(estado: String, motivo: String): Boolean = !pideMotivo(estado) || motivo.trim().length >= 3
}
