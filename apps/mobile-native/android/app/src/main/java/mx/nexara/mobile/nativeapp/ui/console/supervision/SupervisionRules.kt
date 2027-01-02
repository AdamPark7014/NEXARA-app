package mx.nexara.mobile.nativeapp.ui.console.supervision

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.CoordinadorDto
import mx.nexara.mobile.nativeapp.data.api.EquipoSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PersonaSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanVsRealDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoProgramarDto

/** De qué es un renglón: las horas caen en un proyecto, en un cliente de Servicios o en ninguno. */
enum class QueEs(val texto: String) { PROYECTO("Proyecto"), SERVICIO("Servicio"), INTERNO("Interna") }

enum class Tono { BIEN, INFO, AVISO, MAL, NEUTRO }

data class Marca(val texto: String, val tono: Tono)

/** Alguien del equipo y lo que tiene ese día; [libre] = nada todavía. */
data class GenteDelDia(val persona: PersonaSupervisionDto, val tiene: List<String>, val libre: Boolean)

/** Reglas y textos de Supervisión, iguales a `supervision-plan.ts` de la web. Sin Android: se prueba solo. Gemelo de `SupervisionReglas.swift`. */
object SupervisionRules {
    /** Los topes del servidor (`plan-renglones.ts`). */
    const val MAX_RENGLONES = 200
    const val MAX_TEXTO = 6000
    const val MIN_ACTIVIDAD = 3

    val PRIORIDADES = listOf("alta" to "Alta", "media" to "Media", "baja" to "Baja")

    private val ES = Locale("es", "MX")
    private val MEXICO = ZoneId.of("America/Mexico_City")
    private val HORA = Regex("""(\d{1,2}):(\d{2})""")

    // ── El día y la hora ─────────────────────────────────────────────────────

    /** El siguiente día de lunes a viernes. Los festivos los sabe el servidor: esto solo sirve si no contesta. */
    fun siguienteHabil(hoy: LocalDate): LocalDate {
        var d = hoy.plusDays(1)
        while (d.dayOfWeek == DayOfWeek.SATURDAY || d.dayOfWeek == DayOfWeek.SUNDAY) d = d.plusDays(1)
        return d
    }

    /** «Hoy, jueves 24» · «Mañana, viernes 25» · «Lunes 28 de diciembre». */
    fun tituloDia(dia: LocalDate, hoy: LocalDate): String = when (dia) {
        hoy -> "Hoy, ${diaDe(dia)}"
        hoy.plusDays(1) -> "Mañana, ${diaDe(dia)}"
        hoy.minusDays(1) -> "Ayer, ${diaDe(dia)}"
        else -> dia.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", ES)).replaceFirstChar { it.titlecase(ES) }
    }

    /** «jueves 24» */
    fun diaDe(dia: LocalDate): String = dia.format(DateTimeFormatter.ofPattern("EEEE d", ES))

    /** Primera hora que trae un texto; null si no trae. */
    fun horaDe(texto: String?): LocalTime? {
        val m = HORA.find(texto.orEmpty()) ?: return null
        val h = m.groupValues[1].toInt()
        val min = m.groupValues[2].toInt()
        return if (h > 23 || min > 59) null else LocalTime.of(h, min)
    }

    private fun corta(h: LocalTime) = "${h.hour}:${h.minute.toString().padStart(2, '0')}"

    /** «8:30 a 15:00», «8:30» o lo que hayan escrito. */
    fun horario(r: PlanRenglonDto): String? {
        val escrito = r.horarioEstimado?.trim().orEmpty()
        val desde = horaDe(escrito)
        val hasta = horaDe(r.horarioFin)
        return when {
            desde != null && hasta != null -> "${corta(desde)} a ${corta(hasta)}"
            desde != null && HORA.matches(escrito) -> corta(desde)
            else -> escrito.ifEmpty { null }
        }
    }

    /** «17:0» o «9:05» → «17:00», «09:05»: en 24 h, como toda la app. */
    fun enHoras(hhmm: String?): String = horaDe(hhmm)?.let { h ->
        "${h.hour.toString().padStart(2, '0')}:${h.minute.toString().padStart(2, '0')}"
    }.orEmpty()

    /** Qué hacer con el plan de [dia]: se manda el día hábil anterior antes de [horaPlan]; pasada esa hora ya no se dice «antes de». */
    fun entregaDelPlan(dia: LocalDate?, horaPlan: String?, ahora: java.time.LocalDateTime, seEspera: Boolean = true): String {
        if (!seEspera) return "Agrega lo que se va a hacer ese día, si te sirve. No es obligatorio."
        val hora = horaDe(horaPlan)
        val tarde = yaVencio(dia, horaPlan, ahora)
        return when {
            tarde && hora != null -> "Era para antes de las ${enHoras(horaPlan)}. Agrega lo que se va a hacer y mándalo ya."
            // Del lunes se avisa el viernes: se dice qué día vence, no solo la hora.
            hora != null && dia == siguienteHabil(ahora.toLocalDate()) ->
                "Agrega lo que se va a hacer ese día y mándalo hoy antes de las ${enHoras(horaPlan)}."
            hora != null -> "Agrega lo que se va a hacer ese día y mándalo un día hábil antes, a más tardar a las ${enHoras(horaPlan)}."
            else -> "Agrega lo que se va a hacer ese día y mándalo."
        }
    }

    /** El plan de [dia] se manda el día hábil anterior antes de [horaPlan]: ¿ya pasó esa hora? */
    fun yaVencio(dia: LocalDate?, horaPlan: String?, ahora: java.time.LocalDateTime): Boolean {
        val hora = horaDe(horaPlan)
        val hoy = ahora.toLocalDate()
        return dia != null && (!dia.isAfter(hoy) || (hora != null && dia == siguienteHabil(hoy) && !ahora.toLocalTime().isBefore(hora)))
    }

    /** La hora de México de un momento: «16:52» */
    fun horaDelDia(iso: String?): String =
        runCatching { enHoras(Instant.parse(iso).atZone(MEXICO).toLocalTime().toString()) }.getOrDefault("")

    // ── Qué ve cada quien ────────────────────────────────────────────────────

    fun vePlan(p: PlanesSupervisionDto): Boolean = p.rol == "supervisor" || p.puedeEnviar == true || !p.porDecidir.isNullOrEmpty()

    /** Quien tiene gente a cargo ve cómo cerró, aunque el cierre lo entregue otro. */
    fun veCierre(p: PlanesSupervisionDto): Boolean = p.rol == "supervisor"

    /** Arma su plan y se lo manda a quien programa. El supervisor general lo anota y lo programa él mismo. */
    fun mandaElSuyo(p: PlanesSupervisionDto): Boolean = p.puedeEnviar == true && p.puedeCerrar != true

    fun planPropio(p: PlanesSupervisionDto): PlanDiarioDto? = p.propios?.firstOrNull()

    /** Quien solo manda el suyo también lo recibe en `planes`: aquí van los que se programan. */
    fun recibidos(p: PlanesSupervisionDto): List<PlanDiarioDto> = if (p.rol == "supervisor") p.planes.orEmpty() else emptyList()

    fun faltanPorMandar(p: PlanesSupervisionDto, yo: Long): List<CoordinadorDto> =
        p.coordinadores.orEmpty().filter { it.estado == "FALTA" && it.id != yo }

    /** El que se ve abierto: el que se tocó, si no el primero sin programar. */
    fun abierto(recibidos: List<PlanDiarioDto>, elegido: Long?): PlanDiarioDto? =
        recibidos.firstOrNull { it.id == elegido } ?: recibidos.firstOrNull { it.estado == "ENVIADO" } ?: recibidos.firstOrNull()

    /** De quién puede ser un plan que se anota aquí. */
    fun autores(p: PlanesSupervisionDto, yo: Long): List<Pair<Long, String>> =
        (if (p.puedeEnviar == true) listOf(yo to "Mi gente directa") else emptyList()) +
            p.coordinadores.orEmpty().filter { it.id != null && it.id != yo }.map { it.id!! to it.nombre.orEmpty() }

    fun porProgramar(plan: PlanDiarioDto): List<PlanRenglonDto> = plan.renglones.orEmpty().filter { it.actividadCreadaId == null }

    fun estado(plan: PlanDiarioDto): Marca = when (plan.estado) {
        "DEVUELTO" -> Marca("Devuelto", Tono.AVISO)
        "PROGRAMADO" -> Marca("Programado", Tono.BIEN)
        else -> Marca("Por programar", Tono.INFO)
    }

    /** «3 actividades · llegó a las 4:52 p.m.» */
    fun detalleDelPlan(plan: PlanDiarioDto, mio: Boolean): String {
        val total = plan.renglones.orEmpty().size
        val listos = total - porProgramar(plan).size
        val cuando = horaDelDia(plan.createdAt)
        return listOfNotNull(
            actividades(total),
            when {
                plan.estado == "DEVUELTO" -> "lo está corrigiendo"
                listos in 1 until total -> if (listos == 1) "1 ya programada" else "$listos ya programadas"
                cuando.isNotEmpty() -> "${if (mio) "anotado" else "llegó"} a las $cuando"
                else -> null
            },
        ).joinToString(" · ")
    }

    /** [venceA]: la hora en que se entregaba, si ya pasó; quien espera el plan ve lo mismo que quien lo debe. */
    fun detalleDeQuienFalta(c: CoordinadorDto, venceA: String? = null): String {
        val aviso = horaDelDia(c.recordadoAt)
        val falta = if (venceA.isNullOrBlank()) "Aún no manda su plan" else "Debía mandarlo antes de las ${enHoras(venceA)}"
        return if (aviso.isEmpty()) falta else "$falta. Se le avisó a las $aviso"
    }

    // ── Un renglón ───────────────────────────────────────────────────────────

    /**
     * Copia para corregir. Lo ya guardado sin proyecto ni cliente es interno; lo que propone la IA se pregunta.
     */
    fun borradorDe(r: PlanRenglonDto, revisado: Boolean): PlanRenglonDto = r.copy(
        horarioEstimado = horaDe(r.horarioEstimado)?.toString() ?: r.horarioEstimado,
        interna = revisado && r.proyectoId == null && r.clienteId == null && r.proyectoNombre.isNullOrBlank() && r.clienteNombre.isNullOrBlank(),
        actividadCreadaId = null, personaAvatar = null, seCancelo = null, ausente = null, choque = null,
    )

    /** Lo que se manda: sin las marcas de esta pantalla. */
    fun paraMandar(r: PlanRenglonDto): PlanRenglonDto =
        r.copy(actividad = r.actividad?.trim(), interna = null, personaAvatar = null, seCancelo = null, ausente = null, choque = null)

    fun deQueEs(r: PlanRenglonDto): QueEs? = when {
        r.proyectoId != null -> QueEs.PROYECTO
        r.clienteId != null -> QueEs.SERVICIO
        r.interna == true -> QueEs.INTERNO
        else -> null
    }

    /** Lo que le falta para poder mandarlo, junto; null si está completo. */
    fun faltaEnRenglon(r: PlanRenglonDto): String? {
        val faltas = listOfNotNull(
            "la persona".takeIf { r.personaId == null },
            "qué va a hacer".takeIf { r.actividad.orEmpty().trim().length < MIN_ACTIVIDAD },
            "de qué es".takeIf { deQueEs(r) == null },
        )
        return if (faltas.isEmpty()) null else "Falta ${enLista(faltas)}"
    }

    /** La hora de fin va después de la de inicio; null = está bien. */
    fun horaMal(r: PlanRenglonDto): String? {
        val hasta = horaDe(r.horarioFin) ?: return null
        val desde = horaDe(r.horarioEstimado) ?: return "Pon también la hora de inicio."
        return if (hasta > desde) null else "La hora de fin va después de la de inicio."
    }

    fun faltaParaEnviar(renglones: List<PlanRenglonDto>): String? {
        val incompletos = renglones.count { faltaEnRenglon(it) != null }
        return when {
            renglones.isEmpty() -> "Agrega al menos una actividad"
            renglones.size > MAX_RENGLONES -> "El plan admite hasta $MAX_RENGLONES actividades"
            incompletos == 1 -> "A una actividad le falta algo. Tócala para completarla."
            incompletos > 1 -> "A $incompletos actividades les falta algo. Tócalas para completarlas."
            else -> null
        }
    }

    /** «Ana López · 9:00 a 14:00 · IPADE · Prioridad alta» */
    fun detalle(r: PlanRenglonDto): String = listOfNotNull(
        r.personaNombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin persona",
        horario(r),
        ligaDe(r),
        "Prioridad alta".takeIf { r.prioridad == "alta" },
    ).joinToString(" · ")

    /** El proyecto manda sobre el cliente: ya dice de quién es. */
    fun ligaDe(r: PlanRenglonDto): String? =
        r.proyectoNombre?.trim()?.takeIf { it.isNotEmpty() } ?: r.clienteNombre?.trim()?.takeIf { it.isNotEmpty() }

    /** Lo que conviene ver de un renglón sin abrirlo. */
    fun marca(r: PlanRenglonDto): Marca? {
        val c = r.choque
        return when {
            r.actividadCreadaId != null -> Marca("Programada", Tono.BIEN)
            r.personaId == null -> Marca("Sin persona", Tono.AVISO)
            c?.negado == true -> Marca("No se mueve", Tono.MAL)
            c != null && c.resuelto != true -> Marca("Por decidir", Tono.AVISO)
            r.ausente == true -> Marca("Ausente", Tono.AVISO)
            r.seCancelo == true -> Marca("Se canceló", Tono.AVISO)
            else -> null
        }
    }

    /** Lo que hay que saber antes de programarlo, con las palabras de la web. */
    fun avisos(r: PlanRenglonDto, dia: LocalDate): List<String> = buildList {
        if (r.actividadCreadaId == null && r.personaId == null) add("Falta elegir a la persona.")
        if (r.actividadCreadaId == null && r.seCancelo == true) add("Su actividad se canceló. Se puede volver a programar.")
        if (r.ausente == true) add("${r.personaNombre?.takeIf { it.isNotBlank() } ?: "Esa persona"} tiene permiso, vacaciones o falta justificada ese día.")
        val c = r.choque ?: return@buildList
        val deciden = c.deciden.orEmpty().mapNotNull { it.nombre }
        add(
            when {
                c.negado == true -> "${c.decidio.orEmpty()} dijo que se queda en «${c.proyecto.orEmpty()}». Elige a otra persona."
                c.resuelto == true -> "Ese día también está en «${c.proyecto.orEmpty()}». " +
                    (c.decidio?.let { "$it dijo que sí se mueve." } ?: "Al programarlo se le avisa a su responsable.")
                else -> "Ya está planeado el ${diaDe(dia)} en «${c.proyecto.orEmpty()}». Solo lo ${if (deciden.size > 1) "pueden" else "puede"} mover ${enLista(deciden)}."
            },
        )
    }

    fun puedeDecirSi(r: PlanRenglonDto): Boolean = r.choque.let { it?.puedoDecidir == true && it.resuelto != true }

    fun puedeDecirNo(r: PlanRenglonDto): Boolean = r.choque.let { it?.puedoDecidir == true && it.negado != true && !(it.resuelto == true && it.decidio == null) }

    /** «Ese día ya tiene: Revisar NVR.» */
    fun yaTiene(personaId: Long?, equipo: EquipoSupervisionDto?): String? =
        equipo?.yaTienen.orEmpty().filter { personaId != null && it.personaId == personaId }.mapNotNull { it.titulo }
            .takeIf { it.isNotEmpty() }?.let { "Ese día ya tiene: ${it.joinToString(", ")}." }

    /** A quién le falta algo ese día: primero quien no tiene nada. */
    fun gente(equipo: EquipoSupervisionDto, renglones: List<PlanRenglonDto>): List<GenteDelDia> {
        val deEstePlan = renglones.mapNotNull { it.actividadCreadaId }.toSet()
        return equipo.equipo.orEmpty().filter { it.id != null }.map { p ->
            val enPlan = renglones.filter { it.personaId == p.id }.map { listOfNotNull(horario(it), it.actividad).joinToString(" · ") }
            val ya = equipo.yaTienen.orEmpty().filter { it.personaId == p.id && it.id !in deEstePlan }
                .map { "Ya tiene: " + listOf(horaDelDia(it.inicio), it.titulo.orEmpty()).filter { t -> t.isNotEmpty() }.joinToString(" · ") }
            GenteDelDia(p, enPlan + ya, libre = enPlan.isEmpty() && ya.isEmpty())
        }.sortedBy { !it.libre }
    }

    /** Encargado de un área sin nadie a su cargo: la lista es solo él, y no se cuenta como gente. */
    fun soloYo(gente: List<GenteDelDia>, yo: Long?): Boolean = gente.all { it.persona.id == yo }

    /** La lista sobra si es solo él y no tiene nada: «Tu plan», arriba, ya lo dice. */
    fun sobraLaLista(gente: List<GenteDelDia>, yo: Long?): Boolean = soloYo(gente, yo) && gente.all { it.libre }

    /** Lo que se pierde al vaciar el borrador: solo lo que no se ha mandado. */
    fun avisoDeVaciar(n: Int): String =
        if (n == 1) "Se quita la actividad que no has mandado." else "Se quitan las $n actividades que no has mandado."

    fun tituloDeGente(gente: List<GenteDelDia>, yo: Long?): String = if (soloYo(gente, yo)) "Lo que ya tienes ese día" else "Tu gente"

    fun pieDeGente(gente: List<GenteDelDia>, yo: Long?): String =
        if (soloYo(gente, yo)) "" else resumenDeGente(gente)

    fun resumenDeGente(gente: List<GenteDelDia>): String {
        val libres = gente.count { it.libre }
        return if (libres == 0) "Todos tienen algo para ese día" else "$libres de ${gente.size} sin nada para ese día"
    }

    // ── Programar ────────────────────────────────────────────────────────────

    fun actividades(n: Int): String = if (n == 1) "1 actividad" else "$n actividades"

    /** Lo que se le dice a quien tocó «Programar todo». Un fallo no esconde lo que sí salió, y cada uno dice por qué. */
    fun resultado(resultados: List<ResultadoProgramarDto>, renglones: List<PlanRenglonDto>): Pair<String, Boolean> {
        val fallas = resultados.filter { !it.error.isNullOrBlank() }
        val hechas = resultados.count { it.actividadId != null }
        if (fallas.isEmpty()) return (if (hechas == 1) "Actividad programada. Ya le avisamos." else "${actividades(hechas)} programadas. Ya les avisamos.") to true
        val si = if (hechas > 0) "${if (hechas == 1) "Quedó" else "Quedaron"} ${actividades(hechas)}. " else ""
        val porQue = fallas.joinToString("\n") { f ->
            "«${renglones.firstOrNull { it.id == f.renglonId }?.actividad?.trim().orEmpty().take(60)}»: ${f.error}"
        }
        return "${si}No se pudo ${if (fallas.size == 1) "una" else fallas.size.toString()}.\n$porQue" to false
    }

    // ── Cierre ───────────────────────────────────────────────────────────────

    /** Planeado, hecho y fuera de plan. «Hecho» cuenta lo entregado aunque falte revisarlo: la revisión es de su encargado. */
    fun cifras(totales: Map<String, Int>): List<Pair<String, Int>> {
        fun n(k: String) = totales[k] ?: 0
        return listOf(
            "Planeado" to maxOf(0, n("programadas") - n("fuera_de_plan")),
            "Hecho" to n("terminadas") + n("en_revision"),
            "Fuera de plan" to n("fuera_de_plan"),
        )
    }

    private fun contar(n: Int, uno: String, varios: String) = if (n == 0) null else "$n ${if (n == 1) uno else varios}"

    /** «2 por revisar · 5 checaron · 1 retardo · 1 actividad del plan sin programar» */
    fun lineaDelDia(totales: Map<String, Int>, plan: PlanVsRealDto?): String = listOfNotNull(
        contar(totales["en_revision"] ?: 0, "por revisar", "por revisar"),
        contar(totales["checadas"] ?: 0, "checó", "checaron"),
        contar(totales["retardos"] ?: 0, "retardo", "retardos"),
        contar(totales["faltas"] ?: 0, "falta", "faltas"),
        contar(plan?.sinProgramar ?: 0, "actividad del plan sin programar", "actividades del plan sin programar"),
    ).joinToString(" · ")

    fun hechas(p: PersonaCierreDto): Int = (p.terminadas ?: 0) + (p.enRevision ?: 0)

    /** Asistencia y lo que no salió, en una línea. */
    fun nota(p: PersonaCierreDto): String = listOfNotNull(
        when {
            p.justificado == true -> "Permiso o falta justificada"
            p.falta == true -> "Faltó"
            p.retardo == true -> (p.minutosTarde ?: 0).let { if (it > 0) "Llegó $it min tarde" else "Llegó tarde" }
            else -> null
        },
        contar(p.noCumplidas ?: 0, "no cumplida", "no cumplidas"),
        contar(p.enCurso ?: 0, "en curso", "en curso"),
        contar(p.sinEmpezar ?: 0, "sin empezar", "sin empezar"),
    ).joinToString(" · ")

    /** Arriba quien no salió como debía, al final quien ya terminó; aparte, quien no tenía nada. */
    fun enOrden(personas: List<PersonaCierreDto>): Pair<List<PersonaCierreDto>, List<PersonaCierreDto>> {
        fun falto(p: PersonaCierreDto) = p.falta == true && p.justificado != true
        val (con, sin) = personas.partition { (it.programadas ?: 0) > 0 }
        val peso = { p: PersonaCierreDto ->
            when {
                (p.noCumplidas ?: 0) > 0 -> 0
                falto(p) -> 1
                hechas(p) < (p.programadas ?: 0) -> 2
                else -> 3
            }
        }
        val nombre = { p: PersonaCierreDto -> p.nombre.orEmpty() }
        return con.sortedWith(compareBy(peso, nombre)) to sin.sortedWith(compareBy({ !falto(it) }, nombre))
    }

    fun bucket(clave: String?): Marca? = when (clave) {
        "terminada" -> Marca("Terminada", Tono.BIEN)
        "en_revision" -> Marca("En revisión", Tono.INFO)
        "no_cumplida" -> Marca("No cumplida", Tono.MAL)
        "en_curso" -> Marca("En curso", Tono.AVISO)
        "sin_empezar" -> Marca("Sin empezar", Tono.NEUTRO)
        else -> null
    }

    /** «Ana, Beto y Caro» */
    fun enLista(partes: List<String>): String =
        if (partes.size < 2) partes.firstOrNull().orEmpty() else "${partes.dropLast(1).joinToString(", ")} y ${partes.last()}"
}
