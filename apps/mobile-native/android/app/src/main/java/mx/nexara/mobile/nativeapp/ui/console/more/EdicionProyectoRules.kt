package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.OtroProyectoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoAlcanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoEtapaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoMiembroDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoRequerimientoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/**
 * Editar el plan de un proyecto desde el teléfono (Adam, 24-12-2026: en la app lo mismo que en la web): etapas, requerimientos,
 * alcance, equipo, documentos y la ficha. Mismas reglas que `erp/proyectos/_componentes/Seccion*.tsx`; la API decide.
 *
 * Sin Android: se prueba en la JVM (`EdicionProyectoRulesTest`). Espejo: `EdicionProyectoReglas.swift`.
 */
object EdicionProyectoRules {

    enum class Seccion(val titulo: String, val agregar: String, val nueva: String, val editar: String, val quitar: String) {
        ETAPAS("Etapas", "Agregar etapa", "Nueva etapa", "Etapa", "Quitar etapa"),
        REQUERIMIENTOS("Requerimientos", "Agregar requerimiento", "Nuevo requerimiento", "Requerimiento", "Quitar requerimiento"),
        ALCANCE("Alcance", "Agregar al alcance", "Nuevo renglón del alcance", "Alcance", "Quitar del alcance"),
        EQUIPO("Equipo", "Sumar a una persona", "Sumar al equipo", "En el equipo", "Sacar del equipo"),
    }

    /** Qué grupo del editor abre cada pestaña vacía de la ficha; `null` = esa pestaña no se captura aquí. */
    fun seccionDe(s: ProyectoDetalleRules.Seccion): Seccion? = when (s) {
        ProyectoDetalleRules.Seccion.CRONOGRAMA -> Seccion.ETAPAS
        ProyectoDetalleRules.Seccion.ALCANCE -> Seccion.ALCANCE
        ProyectoDetalleRules.Seccion.REQUERIMIENTOS -> Seccion.REQUERIMIENTOS
        ProyectoDetalleRules.Seccion.EQUIPO -> Seccion.EQUIPO
        else -> null
    }

    val ESTADOS_ETAPA = listOf("PENDIENTE" to "Pendiente", "EN_CURSO" to "En curso", "CUMPLIDO" to "Cumplida", "CANCELADO" to "Cancelada")
    val ESTADOS_REQUERIMIENTO = listOf("PENDIENTE" to "Pendiente", "EN_PROCESO" to "En proceso", "CUMPLIDO" to "Listo", "NO_APLICA" to "No aplica")
    val TIPOS_ALCANCE = listOf("ENTREGABLE" to "Qué entregamos", "EXCLUSION" to "Qué no incluye", "SUPUESTO" to "De qué partimos")

    /** «Responsable» no se elige aquí: se cambia en los datos del proyecto. */
    val PAPELES = listOf(
        "COORDINADOR" to "Coordinador", "INGENIERO" to "Ingeniero", "INSTALADOR" to "Instalador",
        "ADMINISTRATIVO" to "Administrativo", "APOYO" to "Apoyo",
    )
    const val RESPONSABLE = "RESPONSABLE"

    val TIPOS_DOCUMENTO = listOf(
        "PLANO" to "Plano", "ACTA" to "Acta", "CONTRATO" to "Contrato", "COTIZACION" to "Cotización",
        "MINUTA" to "Minuta", "REPORTE" to "Reporte", "OTRO" to "Otro",
    )
    const val MAX_ARCHIVOS = 10
    const val MAX_BYTES = 25L * 1024 * 1024

    fun opciones(s: Seccion): List<Pair<String, String>> = when (s) {
        Seccion.ETAPAS -> ESTADOS_ETAPA
        Seccion.REQUERIMIENTOS -> ESTADOS_REQUERIMIENTO
        Seccion.ALCANCE -> TIPOS_ALCANCE
        Seccion.EQUIPO -> PAPELES
    }

    fun ayudaDeAlcance(tipo: String): String = when (tipo) {
        "EXCLUSION" -> "Lo que queda fuera para que no haya malentendidos, como obra civil, licencias o energía."
        "SUPUESTO" -> "Lo que damos por hecho para poder cumplir, como acceso al sitio, horario y canalización."
        else -> "Lo que el cliente recibe al final, como equipos instalados, planos y memoria técnica."
    }

    /**
     * Un renglón del plan mientras se escribe. `id` nulo = nuevo; en el equipo es el id de la persona. `opcion` es el estado, el
     * tipo de alcance o el papel. Días en AAAA-MM-DD o vacío.
     */
    data class Forma(
        val seccion: Seccion,
        val id: Long? = null,
        val titulo: String = "",
        val detalle: String = "",
        val dia: String = "",
        val diaReal: String = "",
        val persona: Long? = null,
        val opcion: String = "",
    )

    fun nueva(s: Seccion): Forma = Forma(s, opcion = if (s == Seccion.EQUIPO) "INGENIERO" else opciones(s).first().first)

    fun de(e: ProyectoEtapaDto) = Forma(
        Seccion.ETAPAS, e.id, titulo = e.name.orEmpty(), dia = dia(e.plannedDate), diaReal = dia(e.actualDate),
        persona = e.responsable?.id, opcion = e.status ?: "PENDIENTE",
    )

    fun de(r: ProyectoRequerimientoDto) = Forma(
        Seccion.REQUERIMIENTOS, r.id, titulo = r.titulo.orEmpty(), detalle = r.detalle.orEmpty(), dia = dia(r.dueDate),
        persona = r.responsable?.id, opcion = r.status ?: "PENDIENTE",
    )

    fun de(a: ProyectoAlcanceDto) =
        Forma(Seccion.ALCANCE, a.id, titulo = a.titulo.orEmpty(), detalle = a.detalle.orEmpty(), opcion = a.kind ?: "ENTREGABLE")

    fun de(m: ProyectoMiembroDto): Forma {
        val persona = m.userId ?: m.user?.id
        return Forma(Seccion.EQUIPO, persona, titulo = m.user?.nombre.orEmpty(), detalle = m.notas.orEmpty(), persona = persona, opcion = m.role ?: "APOYO")
    }

    private fun dia(iso: String?): String = iso?.take(10).orEmpty()

    /** Qué falta para guardar, o nulo si ya se puede. */
    fun falta(f: Forma): String? = when {
        f.seccion == Seccion.EQUIPO && f.persona == null -> "Elige a la persona."
        f.seccion == Seccion.EQUIPO && f.detalle.isBlank() -> "Di qué hará en el proyecto: con eso se le reparten sus actividades."
        f.seccion != Seccion.EQUIPO && f.titulo.trim().length < 3 -> "Escribe al menos 3 letras."
        else -> null
    }

    // ── Lo que se manda ─────────────────────────────────────────────────────

    enum class Metodo { AGREGAR, CAMBIAR, QUITAR }

    /** Una llamada a `proyectos/:id/<ruta>`. En `cuerpo`, un valor nulo borra el dato en el servidor. */
    data class Cambio(val metodo: Metodo, val ruta: String, val cuerpo: Map<String, Any?> = emptyMap())

    private fun base(s: Seccion): String = when (s) {
        Seccion.ETAPAS -> "hitos"
        Seccion.REQUERIMIENTOS -> "requerimientos"
        Seccion.ALCANCE -> "alcance"
        Seccion.EQUIPO -> "equipo"
    }

    private fun texto(s: String): String? = s.trim().ifEmpty { null }

    /** El alta. `moverDe`: los proyectos de los que la persona sale al entrar a este. */
    fun agregar(f: Forma, moverDe: List<Long> = emptyList()): Cambio {
        val cuerpo: Map<String, Any?> = when (f.seccion) {
            Seccion.ETAPAS -> mapOf("name" to f.titulo.trim(), "plannedDate" to texto(f.dia), "responsableId" to f.persona)
            Seccion.REQUERIMIENTOS ->
                mapOf("titulo" to f.titulo.trim(), "detalle" to texto(f.detalle), "dueDate" to texto(f.dia), "responsableId" to f.persona)
            Seccion.ALCANCE -> mapOf("kind" to f.opcion, "titulo" to f.titulo.trim(), "detalle" to texto(f.detalle))
            Seccion.EQUIPO -> mapOf(
                "userId" to f.persona, "role" to f.opcion, "notas" to texto(f.detalle), "moverDe" to moverDe.ifEmpty { null },
            )
        }
        return Cambio(Metodo.AGREGAR, base(f.seccion), cuerpo.filterValues { it != null })
    }

    /** Solo lo que cambió; nulo si no cambió nada (se cierra sin molestar al servidor). */
    fun cambiar(antes: Forma, f: Forma): Cambio? {
        val c = linkedMapOf<String, Any?>()
        val campoTitulo = if (f.seccion == Seccion.ETAPAS) "name" else "titulo"
        if (f.seccion != Seccion.EQUIPO && f.titulo.trim() != antes.titulo.trim()) c[campoTitulo] = f.titulo.trim()
        if (f.seccion != Seccion.ETAPAS && f.detalle.trim() != antes.detalle.trim()) {
            c[if (f.seccion == Seccion.EQUIPO) "notas" else "detalle"] = texto(f.detalle)
        }
        if (f.seccion == Seccion.ETAPAS || f.seccion == Seccion.REQUERIMIENTOS) {
            if (f.dia != antes.dia) c[if (f.seccion == Seccion.ETAPAS) "plannedDate" else "dueDate"] = texto(f.dia)
            if (f.persona != antes.persona) c["responsableId"] = f.persona
        }
        if (f.seccion == Seccion.ETAPAS && f.diaReal != antes.diaReal) c["actualDate"] = texto(f.diaReal)
        if (f.opcion != antes.opcion) {
            c[
                when (f.seccion) {
                    Seccion.ALCANCE -> "kind"
                    Seccion.EQUIPO -> "role"
                    else -> "status"
                },
            ] = f.opcion
        }
        // Quitar la fecha real sin tocar el estado dejaría la etapa «cumplida» sin fecha.
        if (c.containsKey("actualDate") && c["actualDate"] == null && "status" !in c && antes.opcion == "CUMPLIDO") c["status"] = "PENDIENTE"
        return if (c.isEmpty()) null else Cambio(Metodo.CAMBIAR, "${base(f.seccion)}/${f.id}", c)
    }

    /** Dar por cumplida una etapa sin decir cuándo es hoy: así el cronograma compara plan contra realidad. */
    fun conEstado(f: Forma, estado: String, hoy: String): Forma =
        if (f.seccion == Seccion.ETAPAS && estado == "CUMPLIDO" && f.diaReal.isEmpty()) f.copy(opcion = estado, diaReal = hoy) else f.copy(opcion = estado)

    fun quitar(f: Forma): Cambio = Cambio(Metodo.QUITAR, "${base(f.seccion)}/${f.id}")

    fun quitarDocumento(id: Long): Cambio = Cambio(Metodo.QUITAR, "documentos/$id")

    val traerAlcance = Cambio(Metodo.AGREGAR, "alcance/importar-cotizacion")

    fun ligar(actividades: Collection<Long>): Cambio =
        Cambio(Metodo.AGREGAR, "ligar-actividades", mapOf("activityIds" to actividades.distinct().sorted()))

    /** Por qué no se puede programar una etapa; null = sí se puede. */
    fun noSePuedeProgramar(estado: String?, etapas: Int): String? = when {
        estado == "COMPLETED" || estado == "CANCELLED" -> "Reabre el proyecto antes de programar."
        etapas == 0 -> "Primero agrega las etapas."
        else -> null
    }

    /** Por qué no se puede ligar actividades aquí; null = sí se puede. Lo mismo que pide la API. */
    fun noSePuedeLigar(estado: String?, inicio: String?, fin: String?): String? = when {
        estado == "COMPLETED" || estado == "CANCELLED" -> "Reabre el proyecto antes de ligar actividades."
        inicio.isNullOrBlank() || fin.isNullOrBlank() -> "Completa las fechas del proyecto para buscar actividades."
        else -> null
    }

    /** Al responsable no se le saca ni se le cambia el papel: antes se nombra a otro. */
    fun esResponsable(p: ProyectoDetalleDto, f: Forma): Boolean =
        f.seccion == Seccion.EQUIPO && f.id != null && f.id == p.responsable?.id

    // ── Ficha ───────────────────────────────────────────────────────────────

    data class Ficha(
        val titulo: String,
        val objetivo: String,
        val alcance: String,
        val descripcion: String,
        val inicio: String,
        val fin: String,
        val responsable: Long?,
    )

    fun ficha(p: ProyectoDetalleDto) = Ficha(
        titulo = p.title.orEmpty(), objetivo = p.objective.orEmpty(), alcance = p.scopeSummary.orEmpty(),
        descripcion = p.description.orEmpty(), inicio = dia(p.startDate), fin = dia(p.endDate), responsable = p.responsable?.id,
    )

    fun faltaEnFicha(f: Ficha): String? = when {
        f.titulo.trim().length < 3 -> "El nombre necesita al menos 3 letras."
        f.inicio.isNotEmpty() && f.fin.isNotEmpty() && f.fin < f.inicio -> "El fin no puede ser antes del inicio."
        else -> null
    }

    /** El cuerpo de `PATCH proyectos/:id`, con la versión que se cargó; nulo si no cambió nada. */
    fun cambiarFicha(antes: Ficha, f: Ficha, version: String?): Map<String, Any?>? {
        val c = linkedMapOf<String, Any?>()
        if (f.titulo.trim() != antes.titulo.trim()) c["title"] = f.titulo.trim()
        if (f.objetivo.trim() != antes.objetivo.trim()) c["objective"] = texto(f.objetivo)
        if (f.alcance.trim() != antes.alcance.trim()) c["scopeSummary"] = texto(f.alcance)
        if (f.descripcion.trim() != antes.descripcion.trim()) c["description"] = texto(f.descripcion)
        if (f.inicio != antes.inicio) c["startDate"] = texto(f.inicio)
        if (f.fin != antes.fin) c["endDate"] = texto(f.fin)
        if (f.responsable != antes.responsable && f.responsable != null) c["responsableId"] = f.responsable
        if (c.isEmpty()) return null
        version?.let { c["versionEsperada"] = it }
        return c
    }

    /** Al nombrar a otro responsable la API no le quita el papel al anterior: queda como coordinador (igual que en la web). */
    fun anteriorACoordinador(anterior: Long?, despues: ProyectoDetalleDto): Cambio? {
        if (anterior == null || despues.responsable?.id == anterior) return null
        val sigue = despues.members.orEmpty().any { (it.userId ?: it.user?.id) == anterior && it.role == RESPONSABLE }
        return if (sigue) Cambio(Metodo.CAMBIAR, "equipo/$anterior", mapOf("role" to "COORDINADOR")) else null
    }

    const val OTRO_LO_CAMBIO =
        "Alguien más cambió este proyecto mientras escribías. Lo tuyo sigue aquí: si guardas otra vez, queda lo tuyo."

    // ── Equipo: en qué otros proyectos está ─────────────────────────────────

    /** «Ana está en «IPADE» del 15 ene al 10 feb: se cruza con las fechas de este. Si sale, ese proyecto se atrasa 5 días.» */
    fun fraseDeOtroProyecto(nombre: String, o: OtroProyectoDto): String {
        val donde = "$nombre está en «${o.titulo.orEmpty()}»" + (o.cliente?.trim()?.ifEmpty { null }?.let { " ($it)" } ?: "")
        val fechas = rango(o)
        val lleva = o.esResponsable == true
        if (o.seCruza == false && !lleva) {
            return "$donde en otras fechas${fechas?.let { " ($it)" } ?: ""}: no se cruza con este, puede estar en los dos."
        }
        val n = o.actividadesAbiertas ?: 0
        val cruza = o.seCruza == true
        val abiertas = if (n > 0) ", con $n ${if (n == 1) "actividad abierta" else "actividades abiertas"}${if (cruza) " allá" else ""}" else ""
        val dias = o.diasDeAtrasoSiSale ?: 0
        val cierre = when {
            lleva -> " Lleva ese proyecto: se queda en los dos."
            dias > 0 -> " Si sale, ese proyecto se atrasa $dias ${if (dias == 1) "día" else "días"}."
            else -> ""
        }
        return if (cruza) "$donde${fechas?.let { " $it" } ?: ""}: se cruza con las fechas de este$abiertas.$cierre" else "$donde$abiertas.$cierre"
    }

    private fun rango(o: OtroProyectoDto): String? {
        val desde = diaCorto(o.inicioPlaneado) ?: return null
        return diaCorto(o.finPlaneado)?.let { "del $desde al $it" } ?: "desde el $desde"
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun diaCorto(iso: String?): String? =
        runCatching { LocalDate.parse(dia(iso)) }.getOrNull()?.let { "${it.dayOfMonth} ${MESES[it.monthValue - 1]}" }

    /** Los proyectos de los que se le puede sacar. Al que lleva no; y si quien pregunta no puede traerla, ninguno. */
    fun movibles(puedesTraerla: Boolean?, otros: List<OtroProyectoDto>): List<OtroProyectoDto> =
        if (puedesTraerla == true) otros.filter { it.proyectoId != null && it.enEquipo == true && it.esResponsable != true } else emptyList()

    /** De dónde sale por omisión: solo de los que no están en otras fechas (en esos puede estar en los dos). */
    fun saleDe(movibles: List<OtroProyectoDto>): List<Long> = movibles.filter { it.seCruza != false }.mapNotNull { it.proyectoId }

    // ── Documentos ──────────────────────────────────────────────────────────

    /** Aquí sí caben planos y fotos; solo se revisa el peso. */
    fun rechazoDeDocumento(nombre: String, bytes: Long?): String? =
        if (bytes != null && bytes > MAX_BYTES) "«$nombre» pesa más de 25 MB, el máximo por archivo." else null

    fun hoy(): String = NxFormat.hoyMexico().toString()
}
