package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.data.api.ActualizarReunionRequest
import mx.nexara.mobile.nativeapp.data.api.CrearReunionRequest
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.PedidoDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto

/**
 * Reglas de «Nueva reunión» y de quién conduce, sin Android (se prueban en la JVM: `ConvocarRulesTest`).
 * Espejo de lo que hace la web (`lib/meetings-api.ts`, `reuniones/page.tsx`, `DeQueEs.tsx`, `InvitadosExternos.tsx`):
 * la regla de verdad la valida el servidor; aquí solo se evita mandar lo que ya se sabe que va a rebotar.
 */
object ConvocarRules {

    // ── Quién conduce ─────────────────────────────────────────────────────────────────────────────

    /**
     * Roles que convocan, cierran y registran acuerdos ajenos (`MEETING_LEAD_ROLES` de la web, que espeja
     * `MEETINGS_LEAD_URL_RULES` del API). `enc_soporte` no está entre las claves canónicas de la app, por eso se
     * compara también la clave tal cual llega del servidor.
     */
    private val CONDUCEN = setOf(
        RoleKeys.SUPER_ADMIN, RoleKeys.CEO, RoleKeys.ARQUITECTO, RoleKeys.DIR_OPERACIONES, RoleKeys.DIR_ADMIN,
        RoleKeys.COORD_ADMIN, RoleKeys.COORD_OPERACIONES, RoleKeys.COORD_VENTAS, RoleKeys.LIDER_DISENO, RoleKeys.RH,
        "enc_soporte",
    )

    /**
     * ¿Se enseña «Nueva reunión», «Grabar» y lo de conducir? Es solo para esconder botones: si la lista se
     * desincroniza, el servidor sigue negando (403) y la pantalla enseña su mensaje.
     */
    fun puedeConducir(roleKey: String?, orgRoleKey: String?, roleDisplayName: String?, esSuperAdmin: Boolean = false): Boolean {
        if (esSuperAdmin) return true
        val canonica = RoleKeys.canonicalRoleKey(roleKey, orgRoleKey, roleDisplayName)
        if (canonica != null && canonica in CONDUCEN) return true
        return listOf(roleKey, orgRoleKey).any { RoleKeys.normalize(it) in CONDUCEN }
    }

    // ── Tipo de reunión ───────────────────────────────────────────────────────────────────────────

    /** Los tipos en el orden en que se ofrecen, con cuándo se hacen (`TYPE_CADENCE` de la web). */
    val TIPOS: List<Triple<String, String, String>> = listOf(
        Triple("DIARIA", "Reunión diaria", "Todos los días · 10:00"),
        Triple("PLANEACION_SEMANAL", "Planeación semanal", "Lunes"),
        Triple("REVISION_AVANCES", "Revisión de avances", "Miércoles"),
        Triple("CIERRE_SEMANAL", "Junta de cierre", "Viernes"),
        Triple("EXTRAORDINARIA", "Extraordinaria", "Cuando haga falta"),
    )

    /** Lo que toca hoy: lunes planeación, miércoles avances, viernes cierre y los demás días la diaria. */
    fun tipoSugerido(dia: DayOfWeek): String = when (dia) {
        DayOfWeek.MONDAY -> "PLANEACION_SEMANAL"
        DayOfWeek.WEDNESDAY -> "REVISION_AVANCES"
        DayOfWeek.FRIDAY -> "CIERRE_SEMANAL"
        else -> "DIARIA"
    }

    /** Hora por omisión que pone el servidor a cada tipo (reunión diaria 10:00; el resto, 10:00 también). */
    const val HORA_POR_OMISION = "10:00"

    // ── ¿De qué es? ───────────────────────────────────────────────────────────────────────────────

    enum class Destino(val clave: String, val etiqueta: String, val pideElegir: Boolean, val corta: String) {
        INTERNA("INTERNA", "Interna", false, "Interna"),
        PROYECTO("PROYECTO", "De un proyecto", true, "Proyecto"),
        SERVICIO("SERVICIO", "De un cliente de servicio", true, "Servicio"),
        COMERCIAL("COMERCIAL", "De un cliente final", true, "Comercial"),
    }

    /** «Proyecto · cliente», como lo arma la web. */
    fun etiquetaProyecto(nombre: String?, cliente: String?): String {
        val n = nombre?.trim().orEmpty().ifEmpty { "Proyecto" }
        val c = cliente?.trim().orEmpty()
        return if (c.isEmpty()) n else "$n · $c"
    }

    /** Interna no pide nada más; las demás, que se elija a cuál. */
    fun deQueEsCompleto(destino: Destino, id: Long?): Boolean = !destino.pideElegir || (id != null && id > 0)

    fun pedirDeQueEs(destino: Destino, id: Long?): PedidoDeQueEsDto =
        PedidoDeQueEsDto(destino = destino.clave, id = if (destino.pideElegir) id else null)

    // ── Fecha y hora ──────────────────────────────────────────────────────────────────────────────

    private val HORA = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")

    fun horaValida(hora: String?): Boolean = hora.isNullOrBlank() || HORA.matches(hora.trim())

    fun fechaValida(fecha: String?): Boolean = !fecha.isNullOrBlank() && runCatching { LocalDate.parse(fecha.trim()) }.isSuccess

    /** ¿Es un día que ya pasó? Se avisa pero se deja convocar: la junta de ayer que se anota hoy. */
    fun esDeDiaPasado(fecha: String?, hoy: LocalDate): Boolean =
        runCatching { LocalDate.parse(fecha?.trim()) }.getOrNull()?.isBefore(hoy) == true

    /** Hoy a una hora que ya pasó: se avisa igual que con el día. */
    fun esDeHoraPasada(fecha: String?, hora: String?, ahora: LocalDateTime): Boolean {
        val dia = runCatching { LocalDate.parse(fecha?.trim()) }.getOrNull() ?: return false
        val h = runCatching { LocalTime.parse(hora?.trim()) }.getOrNull() ?: return false
        return dia == ahora.toLocalDate() && h.isBefore(ahora.toLocalTime().withSecond(0).withNano(0))
    }

    /**
     * Con qué día y hora abre: a las 10:00 si aún no llega; si no, la siguiente hora en punto con al menos 15 minutos de
     * margen; después de las 6 pm, el siguiente día hábil a las 10:00.
     */
    fun cuandoPorOmision(ahora: LocalDateTime): Pair<LocalDate, String> {
        val hoy = ahora.toLocalDate()
        val conMargen = ahora.plusMinutes(15)
        if (conMargen.toLocalDate() == hoy && !conMargen.isAfter(hoy.atTime(10, 0))) return hoy to HORA_POR_OMISION
        val enPunto = conMargen.withMinute(0).withSecond(0).withNano(0).plusHours(if (conMargen.minute > 0) 1 else 0)
        if (enPunto.toLocalDate() == hoy && enPunto.hour <= 18) return hoy to horaDe(enPunto.hour, 0)
        var dia = hoy.plusDays(1)
        while (dia.dayOfWeek == DayOfWeek.SATURDAY || dia.dayOfWeek == DayOfWeek.SUNDAY) dia = dia.plusDays(1)
        return dia to HORA_POR_OMISION
    }

    // ── Invitados de fuera ────────────────────────────────────────────────────────────────────────

    const val MAX_INVITADOS = 30
    private val CORREO = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

    data class InvitadoEditable(val nombre: String = "", val empresa: String = "", val puesto: String = "", val correo: String = "") {
        val vacio: Boolean get() = nombre.isBlank() && empresa.isBlank() && puesto.isBlank() && correo.isBlank()
    }

    /** El mensaje de lo que está mal en un invitado, o `null` si está bien. Misma regla que el API (`normalizarInvitados`). */
    fun errorDeInvitado(i: InvitadoEditable): String? = when {
        i.nombre.isBlank() -> "Escribe el nombre de quien viene."
        i.nombre.trim().length > 120 -> "El nombre es muy largo."
        i.correo.isNotBlank() && !CORREO.matches(i.correo.trim()) -> "El correo de ${i.nombre.trim()} no es válido."
        else -> null
    }

    /** Lo que sí se manda: sin renglones vacíos, sin repetidos (mismo nombre y empresa) y con los textos limpios. */
    fun invitadosParaEnviar(lista: List<InvitadoEditable>): List<InvitadoExternoRequest> {
        val vistos = HashSet<String>()
        return lista.filterNot { it.vacio }.mapNotNull { i ->
            val nombre = limpio(i.nombre, 120) ?: return@mapNotNull null
            val empresa = limpio(i.empresa, 120)
            val llave = "$nombre|${empresa.orEmpty()}".lowercase()
            if (!vistos.add(llave)) return@mapNotNull null
            InvitadoExternoRequest(nombre = nombre, empresa = empresa, puesto = limpio(i.puesto, 80), correo = limpio(i.correo, 160)?.lowercase())
        }
    }

    private fun limpio(texto: String, max: Int): String? = texto.replace(Regex("\\s+"), " ").trim().take(max).ifEmpty { null }

    // ── El formulario completo ────────────────────────────────────────────────────────────────────

    data class Formulario(
        val tipo: String,
        val titulo: String = "",
        val fecha: String = "",
        val hora: String = HORA_POR_OMISION,
        val agenda: String = "",
        val destino: Destino = Destino.INTERNA,
        val destinoId: Long? = null,
        val asistentes: Set<Long> = emptySet(),
        val invitados: List<InvitadoEditable> = emptyList(),
        /** Es videollamada: a su hora les suena a todos en su app. */
        val video: Boolean = false,
        /** «Avisarles en su teléfono». */
        val avisar: Boolean = true,
    )

    /** Lo primero que está mal, con palabras sencillas; `null` si se puede guardar. */
    fun primerError(f: Formulario, editando: Boolean = false): String? {
        if (f.tipo !in TIPOS.map { it.first }) return "Elige el tipo de reunión."
        if (editando && f.titulo.isBlank()) return "Ponle un título."
        if (f.titulo.trim().length > 200) return "El título es muy largo."
        if (!fechaValida(f.fecha)) return "Elige el día de la reunión."
        if (!horaValida(f.hora)) return "La hora no es válida. Usa el formato 24 horas, por ejemplo 16:30."
        if (f.video && f.hora.isBlank()) return FALTA_HORA_DE_VIDEO
        if (!deQueEsCompleto(f.destino, f.destinoId)) return "Elige de cuál ${if (f.destino == Destino.PROYECTO) "proyecto" else "cliente"} es, o déjala interna."
        if (f.invitados.size > MAX_INVITADOS) return "Máximo $MAX_INVITADOS invitados de fuera."
        f.invitados.filterNot { it.vacio }.firstNotNullOfOrNull(::errorDeInvitado)?.let { return it }
        return null
    }

    /** El cuerpo de `POST reuniones`. El título en blanco lo pone el servidor según el tipo. */
    fun cuerpo(f: Formulario): CrearReunionRequest = CrearReunionRequest(
        tipo = f.tipo,
        titulo = f.titulo.trim().ifEmpty { null },
        fecha = f.fecha.trim(),
        horaInicio = f.hora.trim().ifEmpty { null },
        agenda = f.agenda.trim().ifEmpty { null },
        asistentes = f.asistentes.toList().ifEmpty { null },
        deQueEs = pedirDeQueEs(f.destino, f.destinoId),
        avisar = f.avisar,
    )

    const val FALTA_HORA_DE_VIDEO = "Una videollamada necesita hora: a esa hora les suena."

    /** «Grabar»: la que está pasando ahora mismo, con quienes están. [ahora] en hora de México. */
    fun paraGrabar(presentes: Set<Long>, ahora: LocalDateTime): CrearReunionRequest = CrearReunionRequest(
        tipo = tipoSugerido(ahora.dayOfWeek),
        fecha = ahora.toLocalDate().toString(),
        horaInicio = horaDe(ahora.hour, ahora.minute),
        asistentes = presentes.toList(),
    )

    // ── Editar una que ya existe ──────────────────────────────────────────────────────────────────

    fun desde(r: ReunionDetalleDto): Formulario = Formulario(
        tipo = r.tipo ?: TIPOS.first().first,
        titulo = r.titulo.orEmpty(),
        fecha = r.fecha.orEmpty().take(10),
        hora = r.horaInicio.orEmpty(),
        agenda = r.agenda.orEmpty(),
        destino = Destino.entries.find { it.clave == r.deQueEs?.destino } ?: Destino.INTERNA,
        destinoId = r.deQueEs?.id,
        asistentes = r.asistentes.orEmpty().mapNotNull { it.userId }.toSet(),
        video = r.videollamada == true,
    )

    /** El cuerpo de `PATCH reuniones/{id}`. Lo que se dejó vacío va vacío (borra), no se omite. */
    fun cambios(f: Formulario, porVenir: Boolean): ActualizarReunionRequest = ActualizarReunionRequest(
        titulo = f.titulo.trim(),
        fecha = f.fecha.trim(),
        horaInicio = f.hora.trim(),
        agenda = f.agenda.trim(),
        deQueEs = pedirDeQueEs(f.destino, f.destinoId),
        avisar = porVenir && f.avisar,
    )

    /**
     * Si cambió quiénes van, la lista completa para el servidor (`null` si es la misma). Quien ya estaba conserva su palomita;
     * a quien se suma a una que ya pasó se le cuenta que estuvo.
     */
    fun nuevaLista(r: ReunionDetalleDto, elegidos: Set<Long>, porVenir: Boolean): Map<Long, Boolean>? {
        val antes = r.asistentes.orEmpty().mapNotNull { a -> a.userId?.let { it to (a.asistio == true) } }.toMap()
        if (antes.keys == elegidos) return null
        return elegidos.associateWith { antes[it] ?: !porVenir }
    }

    /** Para decidir el color de la hora en el selector: 24 h. */
    fun horaDe(h: Int, m: Int): String = LocalTime.of(h.coerceIn(0, 23), m.coerceIn(0, 59)).toString()
}
