package mx.nexara.mobile.nativeapp.ui.console.supervision

import java.text.Normalizer
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PersonaSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanVsRealDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoProgramarDto

/** Reglas y textos de Supervisión. Sin Android: se prueba solo. Gemelo de `SupervisionReglas.swift`. */
object SupervisionRules {
    /** Los topes del servidor (`plan-renglones.ts`). */
    const val MAX_RENGLONES = 200
    const val MIN_ACTIVIDAD = 3

    val PRIORIDADES = listOf("alta" to "Alta", "media" to "Media", "baja" to "Baja")

    private val ES = Locale("es", "MX")
    private val NOMBRE_Y_QUE = Regex("""^(.{2,80}?)\s*[:\-–—]\s*(.+)$""")

    // ── El día ───────────────────────────────────────────────────────────────

    /** «Mañana» para el plan es el siguiente día de lunes a viernes, como la web. */
    fun siguienteHabil(hoy: LocalDate): LocalDate {
        var d = hoy.plusDays(1)
        while (d.dayOfWeek == DayOfWeek.SATURDAY || d.dayOfWeek == DayOfWeek.SUNDAY) d = d.plusDays(1)
        return d
    }

    /** «Hoy, jueves 24» · «Mañana, viernes 25» · «Lunes 28 de diciembre». */
    fun tituloDia(dia: LocalDate, hoy: LocalDate): String {
        val corto = dia.format(DateTimeFormatter.ofPattern("EEEE d", ES))
        return when (dia) {
            hoy -> "Hoy, $corto"
            hoy.plusDays(1) -> "Mañana, $corto"
            hoy.minusDays(1) -> "Ayer, $corto"
            else -> dia.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", ES)).replaceFirstChar { it.titlecase(ES) }
        }
    }

    // ── Qué ve cada quien ────────────────────────────────────────────────────

    /** Manda su plan o recibe el de su gente. Dirección solo recibe cierres. */
    fun vePlan(p: PlanesSupervisionDto): Boolean = p.rol == "supervisor" || p.puedeEnviar == true

    fun veCierre(p: PlanesSupervisionDto): Boolean = p.puedeCerrar == true

    fun planPropio(p: PlanesSupervisionDto): PlanDiarioDto? = (if (p.rol == "supervisor") p.propios else p.planes)?.firstOrNull()

    fun renglonesDe(plan: PlanDiarioDto?): List<PlanRenglonDto> = plan?.renglones ?: plan?.renglonesJson ?: emptyList()

    /** Con una actividad ya creada el servidor no deja mandarlo otra vez ni devolverlo. */
    fun yaTieneActividades(plan: PlanDiarioDto?): Boolean =
        plan?.estado == "PROGRAMADO" || renglonesDe(plan).any { it.actividadCreadaId != null }

    fun porProgramar(plan: PlanDiarioDto): Int = if (plan.estado == "DEVUELTO") 0 else renglonesDe(plan).count { it.actividadCreadaId == null }

    fun estado(plan: PlanDiarioDto): String = when {
        plan.estado == "DEVUELTO" -> "Devuelto"
        plan.estado == "PROGRAMADO" && porProgramar(plan) > 0 -> "Programado en parte"
        plan.estado == "PROGRAMADO" -> "Programado"
        else -> "Enviado"
    }

    // ── Armar el plan ────────────────────────────────────────────────────────

    private fun plano(t: String): String =
        Normalizer.normalize(t.trim().lowercase(ES), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").replace(Regex("\\s+"), " ")

    /** «Ana», «Ana López» o el nombre completo; si dos personas coinciden no se adivina. */
    fun personaDe(nombre: String, equipo: List<PersonaSupervisionDto>): PersonaSupervisionDto? {
        val buscado = plano(nombre)
        if (buscado.isEmpty()) return null
        val conId = equipo.filter { it.id != null }
        conId.singleOrNull { plano(it.nombre.orEmpty()) == buscado }?.let { return it }
        val palabras = buscado.split(" ")
        return conId.filter { p -> plano(p.nombre.orEmpty()).split(" ").containsAll(palabras) }.singleOrNull()
    }

    /**
     * Una línea, un renglón: «Ana: instalar 4 cámaras». Solo se separa si el nombre es de alguien del equipo; si no, la línea
     * entera es la actividad («Revisar aire-acondicionado» no es de una persona llamada «Revisar aire»).
     */
    fun separar(texto: String, equipo: List<PersonaSupervisionDto>, nuevoId: () -> String): List<PlanRenglonDto> =
        texto.lines().map { it.trim() }.filter { it.isNotEmpty() }.map { linea ->
            val m = NOMBRE_Y_QUE.find(linea)
            val persona = m?.let { personaDe(it.groupValues[1], equipo) }
            PlanRenglonDto(
                id = nuevoId(),
                personaId = persona?.id,
                personaNombre = persona?.nombre,
                actividad = (if (persona != null) m.groupValues[2] else linea).take(500),
                prioridad = "media",
            )
        }

    fun faltaEnRenglon(r: PlanRenglonDto): String? = when {
        r.personaId == null -> "Elige quién lo hace"
        r.actividad.orEmpty().trim().length < MIN_ACTIVIDAD -> "Escribe qué va a hacer"
        else -> null
    }

    /** Lo que impide mandar el plan; null = se puede. Sin persona el supervisor no podría programarlo. */
    fun faltaParaEnviar(renglones: List<PlanRenglonDto>): String? {
        val incompletos = renglones.count { faltaEnRenglon(it) != null }
        return when {
            renglones.isEmpty() -> "Agrega al menos una actividad"
            renglones.size > MAX_RENGLONES -> "El plan admite hasta $MAX_RENGLONES actividades"
            incompletos == 1 -> "A una actividad le falta quién o qué. Tócala para completarla."
            incompletos > 1 -> "A $incompletos actividades les falta quién o qué. Tócalas para completarlas."
            else -> null
        }
    }

    /** «Ana López · 09:00 · IPADE · Prioridad alta» */
    fun detalle(r: PlanRenglonDto): String = listOfNotNull(
        r.personaNombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Falta elegir quién",
        r.horarioEstimado?.trim()?.takeIf { it.isNotEmpty() },
        ligaDe(r),
        "Prioridad alta".takeIf { r.prioridad == "alta" },
    ).joinToString(" · ")

    /** El proyecto manda sobre el cliente: ya dice de quién es. */
    fun ligaDe(r: PlanRenglonDto): String? =
        r.proyectoNombre?.trim()?.takeIf { it.isNotEmpty() } ?: r.clienteNombre?.trim()?.takeIf { it.isNotEmpty() }

    // ── Programar ────────────────────────────────────────────────────────────

    fun actividades(n: Int): String = if (n == 1) "1 actividad" else "$n actividades"

    /** Lo que se le dice a quien tocó «Programar todo». Un fallo no esconde lo que sí salió. */
    fun resultado(resultados: List<ResultadoProgramarDto>, renglones: List<PlanRenglonDto>): Pair<String, Boolean> {
        val fallas = resultados.filter { !it.error.isNullOrBlank() }
        val hechas = resultados.count { it.actividadId != null }
        if (fallas.isEmpty()) return (if (hechas == 1) "Actividad programada. Ya le avisamos." else "${actividades(hechas)} programadas. Ya les avisamos.") to true
        val primera = fallas.first()
        val cual = renglones.firstOrNull { it.id == primera.renglonId }?.actividad?.trim().orEmpty().take(60)
        val porQue = listOf(cual, primera.error.orEmpty()).filter { it.isNotEmpty() }.joinToString(": ")
        val mas = if (fallas.size > 1) " Y ${fallas.size - 1} más." else ""
        val si = if (hechas > 0) "${if (hechas == 1) "Quedó" else "Quedaron"} ${actividades(hechas)}. " else ""
        return "${si}No se pudo ${if (fallas.size == 1) "una" else fallas.size.toString()}. $porQue.$mas".replace("..", ".") to false
    }

    // ── Cierre ───────────────────────────────────────────────────────────────

    /** (clave del servidor, etiqueta) en el orden de la web. */
    val CIFRAS = listOf(
        "programadas" to "Programadas", "terminadas" to "Cumplidas", "en_revision" to "En revisión", "no_cumplidas" to "No cumplidas",
        "sin_empezar" to "Sin empezar", "en_curso" to "En curso", "checadas" to "Checaron", "retardos" to "Retardos", "faltas" to "Faltas",
    )

    /** «3 programadas · 2 cumplidas · 1 sin empezar»; sin ceros. */
    fun resumenDe(p: PersonaCierreDto): String {
        val partes = listOf(
            (p.programadas ?: 0) to "programadas", (p.terminadas ?: 0) to "cumplidas", (p.enRevision ?: 0) to "en revisión",
            (p.noCumplidas ?: 0) to "no cumplidas", (p.sinEmpezar ?: 0) to "sin empezar", (p.enCurso ?: 0) to "en curso",
        ).filter { it.first > 0 }.map { (n, t) -> "$n ${if (n == 1) t.replace("adas", "ada").replace("idas", "ida") else t}" }
        return if (partes.isEmpty()) "Sin actividades" else partes.joinToString(" · ")
    }

    /** «Faltó», «12 min tarde», «No checó»; null = llegó a tiempo. */
    fun asistencia(p: PersonaCierreDto): String? = when {
        p.falta == true -> "Faltó"
        p.retardo == true -> "${p.minutosTarde ?: 0} min tarde"
        p.checo != true -> "No checó"
        else -> null
    }

    /** «2 de 5 cumplidas · 1 sin programar» */
    fun planVsReal(p: PlanVsRealDto?): String? {
        val total = p?.planificados ?: 0
        if (p == null || total == 0) return null
        val sin = p.sinProgramar ?: 0
        return "Del plan se cumplieron ${p.cumplidos ?: 0} de $total" + if (sin > 0) " · $sin sin programar" else ""
    }
}
