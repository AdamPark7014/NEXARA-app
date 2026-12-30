package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Collator
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Cómo se lee la pizarra del equipo — espejo de
 * `apps/web/components/pizarra/equipo-estado.ts`.
 *
 * Sin Compose: se prueba en la JVM (`EquipoEstadoTest`).
 *
 * Los cinco estados que manda el API se leen en **cuatro aros**, uno por concepto y los mismos que en iOS: trabaja, va
 * tarde, no tiene nada abierto o ya terminó («sin_actividad» e «inactivo» son lo mismo para quien mira).
 *
 * Aquí vive también lo que pidió Adam el 07-10: separar el ámbar en atrasados,
 * sin nada asignado (y desde cuándo), sin entrada y ya salieron, y el bloque
 * «Para atender hoy» con lo último que terminó cada quien.
 */
enum class EquipoAro(val clave: String, val etiqueta: String, val color: Long, val estado: String) {
    TRABAJANDO("trabajando", "Trabajando", CoreActivityRules.VERDE, "Trabajando"),
    ATRASADO("atrasado", "Atrasados", CoreActivityRules.ROJO, "Atrasado"),
    SIN_ACTIVIDAD("sinActividad", "Sin actividad", CoreActivityRules.NARANJA, "Sin actividad"),
    LIBRE("libre", "Libres", CoreActivityRules.CIAN, "Libre"),
}

object EquipoEstado {

    /** Las horas y fechas de la pizarra son de México, esté donde esté el teléfono. */
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val ES_MX: Locale = Locale.forLanguageTag("es-MX")
    private val HORA: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", ES_MX)
    private val FECHA: DateTimeFormatter = NxFormat.patron("EEE d MMM")
    private val FECHA_CON_ANIO: DateTimeFormatter = NxFormat.patron("EEE d MMM yyyy")

    /** Renglones por grupo de «Para atender hoy» antes de «Ver N más». */
    const val VISIBLES_POR_GRUPO = 5

    /** Marca corta bajo el nombre: por qué esa persona necesita atención ahora. */
    data class Marca(val texto: String, val color: Long)

    /** Una opción de la barra de filtros: etiqueta, conteo y su color. */
    data class Filtro(val aro: EquipoAro?, val etiqueta: String, val conteo: Int, val color: Long?)

    /**
     * Los cinco estados del API en los cuatro aros. Lo desconocido y lo ausente
     * caen en SIN_ACTIVIDAD a propósito: si no se sabe qué hace alguien, es justo lo
     * que hay que ir a mirar.
     */
    fun aro(status: String?): EquipoAro = when (status?.trim()?.lowercase()) {
        "activo" -> EquipoAro.TRABAJANDO
        "atrasado" -> EquipoAro.ATRASADO
        "libre" -> EquipoAro.LIBRE
        else -> EquipoAro.SIN_ACTIVIDAD
    }

    private fun sinNadaAbierto(status: String?): Boolean =
        when (status?.trim()?.lowercase()) {
            "sin_actividad", "inactivo" -> true
            else -> false
        }

    /** Ya la mandó completa y espera a su jefe. */
    fun entregada(a: TeamBoardOpenActivityDto): Boolean = a.enCurso != true && a.enPausa != true &&
        (a.estatus.orEmpty().contains("validar", ignoreCase = true) || (a.progressPct ?: 0.0) >= 100.0)

    /** En lo que está: la primera que no ha entregado; si ya entregó todas, la primera. */
    fun vigente(user: TeamBoardUserDto): TeamBoardOpenActivityDto? =
        user.openActivities.orEmpty().let { abiertas -> abiertas.firstOrNull { !entregada(it) } ?: abiertas.firstOrNull() }

    /** Primer renglón de la tarjeta: qué está haciendo esa persona, en una línea. */
    fun queHace(user: TeamBoardUserDto): String {
        val abierta = vigente(user)?.titulo?.trim()?.takeIf { it.isNotEmpty() }
        if (abierta != null) return abierta
        val actual = user.currentActivity?.titulo?.trim()?.takeIf { it.isNotEmpty() }
        if (actual != null) return actual
        val ultima = user.lastFinished?.titulo?.trim()?.takeIf { it.isNotEmpty() }
        if (ultima != null) return "Última: $ultima"
        return "Sin actividad asignada"
    }

    /** Un dato por renglón. Lo vacío no ocupa línea. */
    private fun renglones(partes: List<String?>): String =
        partes.mapNotNull { it?.trim()?.takeIf { linea -> linea.isNotEmpty() } }.joinToString("\n")

    /**
     * Contexto bajo lo que está haciendo: folio, encargo y atraso, cada uno en
     * su renglón («AN-1042», «Despacho», «Atrasado 1 h 20 min»). Sin nada
     * abierto, la entrada va aparte del «sin actividad hace» («Entró 10:05» y
     * «sin actividad hace 2 h 15 min»), o «Salió 18:02», o «Sin entrada hoy» (con
     * la API vieja, el rótulo del estado, como antes).
     */
    fun contexto(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): String {
        val abierta = user.openActivities.orEmpty().firstOrNull()
        val partes = buildList {
            abierta?.anNumber?.trim()?.takeIf { it.isNotEmpty() }?.let { add(it) }
            cargaTexto(abierta?.assignmentCharge)?.let { add(it) }
            if (sinNadaAbierto(user.status) && user.jornadaHoyConocida) {
                add(jornadaSinNada(user, ahora))
            } else {
                add(
                    CoreActivityRules.boardEstadoTexto(
                        status = user.status,
                        currentLateMinutes = user.currentLateMinutes,
                        idleSinceAt = user.idleSinceAt,
                        now = ahora,
                    ),
                )
            }
        }
        return renglones(partes)
    }

    /**
     * «Entró 10:05» y, en el renglón de abajo, «sin actividad hace 2 h 15 min».
     * «Salió 18:02». «Sin entrada hoy».
     */
    fun jornadaSinNada(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): String {
        val entrada = instante(user.entradaHoyAt) ?: return "Sin entrada hoy"
        instante(user.salidaHoyAt)?.let { return "Salió ${hora(it)}" }
        val min = minutosDesde(user.idleSinceAt, ahora)
        val entro = "Entró ${hora(entrada)}"
        return if (min != null && min >= 1) {
            renglones(listOf(entro, "sin actividad hace ${CoreActivityRules.formatBoardMinutes(min.toDouble())}"))
        } else {
            entro
        }
    }

    /**
     * Extra de la tarjeta cuando no tiene nada abierto: folio y hora aparte
     * («Última: AN-0091» y «ayer 18:11»). En «libre» no sale: su contexto ya
     * dice cuándo terminó.
     */
    fun ultimaDeTarjeta(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): String? {
        if (user.openActivities.orEmpty().isNotEmpty() || user.currentActivity != null) return null
        if (user.status?.trim()?.lowercase() == "libre") return null
        return ultimaActividadCorta(user, ahora)
    }

    /** `despacho` / `ejecucion` en palabras; lo demás no se nombra. */
    fun cargaTexto(assignmentCharge: String?): String? = when (assignmentCharge?.trim()?.lowercase()) {
        "despacho" -> "Despacho"
        "ejecucion" -> "Ejecución"
        else -> null
    }

    /**
     * Las marcas de la tarjeta: «Tú», quién está corrigiendo evidencia devuelta
     * y cuántas entregas suyas esperan aprobación. No se inventa ninguna: si no
     * hay nada que avisar, la tarjeta se queda limpia.
     */
    fun marcas(user: TeamBoardUserDto, meId: Long?): List<Marca> = buildList {
        if (meId != null && user.id == meId) add(Marca("Tú", CoreActivityRules.AZUL))
        val enCorreccion = user.enCorreccion ?: 0
        if (enCorreccion > 0) add(Marca("Corrigiendo", CoreActivityRules.NARANJA))
        val enEspera = user.enEsperaAprobacion ?: 0
        if (enEspera > 0) {
            add(Marca(if (enEspera == 1) "1 en espera de aprobación" else "$enEspera en espera de aprobación", CoreActivityRules.MORADO))
        }
    }

    // ── Resumen: los tres aros y el desglose del ámbar ──────────────────────

    /** Por qué alguien no tiene nada abierto: está en jornada, no ha llegado o ya se fue. */
    enum class MotivoSinActividad { SIN_NADA, SIN_ENTRADA, YA_SALIO }

    /**
     * Separa a quien no tiene nada abierto («sin_actividad» / «inactivo») por su
     * jornada de hoy; `null` para los demás estados. Con la API vieja no viene
     * `entradaHoyAt` y no hay cómo separarlos: todo cuenta como «sin nada», como antes.
     */
    fun motivoSinActividad(user: TeamBoardUserDto): MotivoSinActividad? {
        if (!sinNadaAbierto(user.status)) return null
        if (!user.jornadaHoyConocida) return MotivoSinActividad.SIN_NADA
        if (user.entradaHoyAt.isNullOrBlank()) return MotivoSinActividad.SIN_ENTRADA
        if (!user.salidaHoyAt.isNullOrBlank()) return MotivoSinActividad.YA_SALIO
        return MotivoSinActividad.SIN_NADA
    }

    data class Resumen(
        /** Con trabajo abierto, iniciado o no ([porEmpezar] son los que no). */
        val trabajando: Int,
        /** Sin nada abierto, por el motivo que sea ([sinNada] + [sinEntrada] + [yaSalieron]). */
        val sinActividad: Int,
        val libres: Int,
        val total: Int,
        /** Va tarde en lo que está haciendo. */
        val atrasados: Int = 0,
        /** Checó hoy, sigue en jornada y no tiene nada abierto. */
        val sinNada: Int = 0,
        /** Hoy no ha checado entrada. */
        val sinEntrada: Int = 0,
        /** Ya checó su salida y no tiene nada abierto. */
        val yaSalieron: Int = 0,
        /** Tienen actividad asignada y nadie la ha iniciado. */
        val porEmpezar: Int = 0,
    )

    fun resumen(users: List<TeamBoardUserDto>): Resumen {
        val porAro = users.groupingBy { aro(it.status) }.eachCount()
        val motivos = users.mapNotNull { motivoSinActividad(it) }.groupingBy { it }.eachCount()
        return Resumen(
            trabajando = porAro[EquipoAro.TRABAJANDO] ?: 0,
            sinActividad = porAro[EquipoAro.SIN_ACTIVIDAD] ?: 0,
            libres = porAro[EquipoAro.LIBRE] ?: 0,
            total = users.size,
            atrasados = porAro[EquipoAro.ATRASADO] ?: 0,
            sinNada = motivos[MotivoSinActividad.SIN_NADA] ?: 0,
            sinEntrada = motivos[MotivoSinActividad.SIN_ENTRADA] ?: 0,
            yaSalieron = motivos[MotivoSinActividad.YA_SALIO] ?: 0,
            porEmpezar = users.count(ActividadesListaRules::porEmpezar),
        )
    }

    /** «nadie va tarde» · «con actividad atrasada». */
    fun pistaAtrasados(n: Int): String = if (n == 0) "nadie va tarde" else "con actividad atrasada"

    /**
     * Si todos están en jornada sin nada abierto, eso; si no, cuántos están en jornada y cuántos fuera (sin entrada o ya
     * salieron). Así la cifra cuadra con «Por atender hoy».
     */
    fun pistaSinActividad(r: Resumen): String {
        if (r.sinActividad == 0) return "nadie sin actividad"
        val fuera = r.sinActividad - r.sinNada
        return if (fuera <= 0) "con jornada abierta" else "${r.sinNada} en jornada · $fuera fuera"
    }

    /** Con concordancia: «terminó hace poco» / «terminaron hace poco». */
    fun pistaLibres(n: Int): String = when (n) {
        0 -> "nadie por ahora"
        1 -> "terminó hace poco"
        else -> "terminaron hace poco"
    }

    /**
     * Las cifras del equipo, una por aro y con el mismo nombre que su filtro (igual que iOS `ActividadesEquipo.metricas`).
     *
     * Regla 7 del contrato de diseño: con la pizarra vacía **no se pinta nada**.
     */
    fun metricas(users: List<TeamBoardUserDto>): List<NxMetric> {
        if (users.isEmpty()) return emptyList()
        val r = resumen(users)
        fun cifra(aro: EquipoAro, n: Int, pista: String, color: Long? = null) =
            NxMetric(clave = aro.clave, etiqueta = aro.etiqueta, valor = n.toString(), pista = pista, color = color, pistaLineas = 2)
        // Color solo cuando el número pide acción (regla 6).
        return listOf(
            cifra(EquipoAro.TRABAJANDO, r.trabajando - r.porEmpezar, if (r.porEmpezar > 0) "y ${r.porEmpezar} por empezar" else "de ${r.total} en el equipo"),
            cifra(EquipoAro.ATRASADO, r.atrasados, pistaAtrasados(r.atrasados), CoreActivityRules.ROJO.takeIf { r.atrasados > 0 }),
            cifra(
                EquipoAro.SIN_ACTIVIDAD,
                r.sinActividad,
                pistaSinActividad(r),
                CoreActivityRules.NARANJA.takeIf { r.sinNada + r.sinEntrada > 0 },
            ),
            cifra(EquipoAro.LIBRE, r.libres, pistaLibres(r.libres)),
        )
    }

    /** Quienes tienen actividad y no la han iniciado no están en ninguna celda: sin decirlo, las cifras no suman el equipo. */
    fun pieDeCifras(users: List<TeamBoardUserDto>): String? = when (val n = users.count(ActividadesListaRules::porEmpezar)) {
        0 -> null
        1 -> "1 persona más por empezar su actividad"
        else -> "$n personas más por empezar su actividad"
    }

    /** «Todos 8 · Trabajando 3 · Atrasados 1 · Sin actividad 1 · Libres 3». */
    fun filtros(users: List<TeamBoardUserDto>): List<Filtro> {
        if (users.isEmpty()) return emptyList()
        val porAro = users.groupingBy { aro(it.status) }.eachCount()
        return buildList {
            add(Filtro(null, "Todos", users.size, null))
            EquipoAro.entries.forEach { a ->
                add(Filtro(a, a.etiqueta, porAro[a] ?: 0, a.color))
            }
        }
    }

    /** `null` = todos. */
    fun filtrar(users: List<TeamBoardUserDto>, aro: EquipoAro?): List<TeamBoardUserDto> =
        if (aro == null) users else users.filter { aro(it.status) == aro }

    // ── Tipo de trabajo y vertiente (puntos 6.2 y 6.3) ───────────────────────

    /**
     * Lo mismo que el filtro «Ver» de la web: el tipo de trabajo (De campo / Administrativas) y de qué es (Proyecto /
     * Servicio / Traslado / Tarea; Adam 16-12-2026, maqueta «ActividadesFiltro»).
     */
    enum class Ver(val clave: String, val etiqueta: String, val deQueEs: Boolean = false) {
        CAMPO("campo", "De campo"),
        ADMINISTRATIVA("administrativa", "Administrativas"),
        PROYECTO("PROYECTO", "Proyecto", true),
        SERVICIO("SERVICIO", "Servicio", true),
        TRASLADO("TRASLADO", "Traslado", true),
        /** Cliente comercial (API 0f4d2ef). */
        COMERCIAL("COMERCIAL", "Comercial", true),
        /** Sin cliente: oficina y pendientes internos (la web la llama «Interna» desde 17-12). */
        TAREA("TAREA", "Interna", true),
    }

    /** De qué es: lo que manda la API o, con una API vieja, la vertiente (Operativo = Tarea). */
    fun deQueEs(a: mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto): String? =
        a.deQueEs ?: when (a.vertiente) {
            null -> null
            "OPERATIVO" -> Ver.TAREA.clave
            else -> a.vertiente
        }

    private fun cumple(a: mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto, ver: Ver): Boolean =
        if (ver.deQueEs) deQueEs(a) == ver.clave else a.clase == ver.clave

    /** Las dos etiquetas del renglón, como la web: «De campo» o «Administrativa», y de qué es. */
    fun etiquetas(a: mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto?): List<String> {
        if (a == null) return emptyList()
        val clase = when (a.clase) {
            "campo" -> "De campo"
            "administrativa" -> "Administrativa"
            else -> null
        }
        val que = Ver.entries.firstOrNull { it.deQueEs && it.clave == deQueEs(a) }?.etiqueta
        return listOfNotNull(clase, que)
    }

    /**
     * Cuántas actividades abiertas hay de cada tipo y en cada vertiente. Vacío con una API que aún no manda `clase`
     * (no se ofrece un filtro que no filtraría nada) y sin las opciones en cero.
     */
    fun opcionesVer(users: List<TeamBoardUserDto>): List<Pair<Ver, Int>> {
        val abiertas = users.flatMap { it.openActivities.orEmpty() }
        if (abiertas.none { it.clase != null || it.vertiente != null }) return emptyList()
        return Ver.entries.map { v -> v to abiertas.count { cumple(it, v) } }.filter { it.second > 0 }
    }

    /** Quien trae abierta al menos una actividad de ese tipo o vertiente; `null` = todos. */
    fun filtrarVer(users: List<TeamBoardUserDto>, ver: Ver?): List<TeamBoardUserDto> =
        if (ver == null) users else users.filter { u -> u.openActivities.orEmpty().any { cumple(it, ver) } }

    /** Dónde vive lo que está haciendo («Proyecto IPADE»): la primera abierta, que es la que dice [queHace]. */
    fun lugar(user: TeamBoardUserDto): String? =
        user.openActivities.orEmpty().firstOrNull()?.lugar?.trim()?.takeIf { it.isNotEmpty() }

    // ── Horas y fechas en hora de México ────────────────────────────────────

    private fun instante(iso: String?): Instant? = CoreActivityRules.parseInstant(iso, MX)

    /** «13:39»: hora de México, 24 h. */
    private fun hora(instante: Instant): String = HORA.format(instante.atZone(MX))

    /** Minutos enteros de `iso` a `ahora` (nunca negativos); `null` sin fecha válida. */
    private fun minutosDesde(iso: String?, ahora: Instant): Long? {
        val d = instante(iso) ?: return null
        return ((ahora.toEpochMilli() - d.toEpochMilli()) / 60_000).coerceAtLeast(0)
    }

    /** Días de calendario (en México) entre dos instantes: hoy 0, ayer 1… */
    private fun diasEntre(desde: Instant, hasta: Instant): Long =
        ChronoUnit.DAYS.between(desde.atZone(MX).toLocalDate(), hasta.atZone(MX).toLocalDate())

    /**
     * Cuándo pasó algo, como se dice: «hoy 13:39», «ayer 18:11» o «lun 5 oct
     * 18:11» (con el año solo si no es el de hoy). Hora de México, 24 h.
     */
    fun cuandoMx(iso: String?, ahora: Instant = NxReloj.ahora()): String {
        val d = instante(iso) ?: return ""
        val h = hora(d)
        return when (diasEntre(d, ahora)) {
            0L -> "hoy $h"
            1L -> "ayer $h"
            else -> {
                val otroAnio = d.atZone(MX).year != ahora.atZone(MX).year
                "${(if (otroAnio) FECHA_CON_ANIO else FECHA).format(d.atZone(MX))} $h"
            }
        }
    }

    /**
     * Para cuándo se entrega: «hoy 17:00», «mañana 09:00», «vie 2 ene 12:00». El formulario manda la fecha máxima igual a la de inicio
     * cuando nadie puso hora de entrega (la API la lee como fin de ese día): entonces va solo el día, no la hora en que empezó. Igual a las
     * 23:59 y en las de varios días. Vacío sin fecha.
     */
    fun entrega(fechaInicio: String?, fechaMaxima: String?, conPeriodo: Boolean, ahora: Instant = NxReloj.ahora()): String {
        val fin = instante(fechaMaxima) ?: return ""
        val inicio = instante(fechaInicio)
        val conHora = !conPeriodo && (inicio == null || fin.isAfter(inicio)) && hora(fin) != "23:59"
        val dia = when (diasEntre(fin, ahora)) {
            0L -> "hoy"
            1L -> "ayer"
            -1L -> "mañana"
            else -> cuandoMx(fechaMaxima, ahora).substringBeforeLast(' ')
        }
        return if (conHora) "$dia ${hora(fin)}" else dia
    }

    /** «hace 2 h 15 min»; con menos de un minuto, «hace un momento». */
    private fun hace(minutos: Long): String =
        if (minutos < 1) "hace un momento" else "hace ${CoreActivityRules.formatBoardMinutes(minutos.toDouble())}"

    /** Días de calendario desde `iso`: «hoy», «hace 1 día», «hace 3 días». */
    private fun haceDias(iso: String?, ahora: Instant): String? {
        val d = instante(iso) ?: return null
        val dias = diasEntre(d, ahora)
        return when {
            dias <= 0 -> "hoy"
            dias == 1L -> "hace 1 día"
            else -> "hace $dias días"
        }
    }

    private fun recortar(texto: String?, max: Int): String {
        val t = texto?.trim().orEmpty()
        return if (t.length > max) "${t.take(max - 1).trimEnd()}…" else t
    }

    // ── Última actividad terminada ──────────────────────────────────────────

    /** Sin límite cuenta a tiempo (lo mismo que los KPI de entregas). */
    private fun comoEntrego(lateMinutes: Double?): String =
        if (lateMinutes != null && lateMinutes > 0) {
            "con ${CoreActivityRules.formatBoardMinutes(lateMinutes)} de atraso"
        } else {
            "a tiempo"
        }

    /** «Última: AN-0091» y «ayer 18:11», cada uno en su renglón. `null` sin nada terminado. */
    fun ultimaActividadCorta(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): String? {
        val f = user.lastFinished ?: return null
        val que = f.anNumber?.trim()?.takeIf { it.isNotEmpty() } ?: recortar(f.titulo, 24)
        return renglones(listOf("Última: $que", cuandoMx(f.finishedAt, ahora)))
    }

    /**
     * «Última: AN-0085» y «ayer 17:15, a tiempo» (o «…, con 40 min de atraso»).
     * Sin nada terminado: «Sin actividades terminadas».
     */
    fun ultimaActividad(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): String {
        val corta = ultimaActividadCorta(user, ahora) ?: return "Sin actividades terminadas"
        return "$corta, ${comoEntrego(user.lastFinished?.lateMinutes)}"
    }

    // ── «Para atender hoy»: atrasados, sin nada asignado y sin entrada ──────

    /** El motivo del atraso, en palabras. */
    val MOTIVO_ATRASO: Map<String, String> = mapOf(
        "inicio" to "no la ha iniciado",
        "tope" to "pasó su hora límite",
        "plan" to "pasó su tiempo planeado",
    )

    data class Atrasado(
        val persona: TeamBoardUserDto,
        val folio: String?,
        val titulo: String?,
        val minutosAtraso: Double?,
        /** «no la ha iniciado», «pasó su hora límite»… `null` si la API no dice por qué. */
        val motivo: String?,
        /** «Atrasada · 2 h 15 min · no la ha iniciado». */
        val detalle: String,
    ) {
        /** Folio y título, cada uno en su renglón; «Actividad sin datos» si faltan los dos. */
        val actividad: String
            get() = renglones(listOf(folio, titulo)).ifEmpty { "Actividad sin datos" }
    }

    data class SinNada(
        val persona: TeamBoardUserDto,
        /** Minutos sin nada abierto; `null` si la API no dice desde cuándo (API vieja). */
        val minutosSinNada: Long?,
        /** Lo dejaron sin nada desde que llegó (`idleSinceAt == entradaHoyAt`). */
        val desdeQueEntro: Boolean,
        /** «Entró 10:05»; `null` sin entrada conocida. */
        val entrada: String?,
        /** «sin nada desde hace 25 min» o «sin nada desde que entró (hace 2 h 15 min)». */
        val sinNadaDesde: String?,
        /** Ver [ultimaActividad]. */
        val ultima: String,
    ) {
        /** Entrada y tiempo sin actividad, cada uno en su renglón; vacío con la API vieja. */
        val jornada: String get() = renglones(listOf(entrada, sinNadaDesde))
    }

    data class SinEntrada(
        val persona: TeamBoardUserDto,
        /** «Última: AN-0080» y «lun 5 oct 18:38», o «Sin actividades terminadas». */
        val ultima: String,
        /** Desde su última actividad terminada: «hace 3 días». `null` si nunca terminó nada. */
        val haceCuanto: String?,
    )

    data class Atencion(
        /** Más atraso primero. */
        val atrasados: List<Atrasado>,
        /** Más tiempo sin nada primero. */
        val sinNada: List<SinNada>,
        /** Lo último que terminaron, de lo más viejo a lo más reciente; sin nada terminado al final. */
        val sinEntrada: List<SinEntrada>,
    ) {
        val vacia: Boolean get() = atrasados.isEmpty() && sinNada.isEmpty() && sinEntrada.isEmpty()
    }

    /** Mayor primero; sin dato, al final. */
    private fun <T : Comparable<T>> mayorPrimero(a: T?, b: T?): Int = when {
        a == null && b == null -> 0
        a == null -> 1
        b == null -> -1
        else -> b.compareTo(a)
    }

    /**
     * La actividad por la que va tarde: la que está haciendo (`currentActivity`,
     * con su atraso en `currentLateMinutes`); si solo vienen las abiertas, la más
     * atrasada de ellas.
     */
    private fun atrasadoDe(user: TeamBoardUserDto): Atrasado {
        val abiertas = user.openActivities.orEmpty()
        var folio: String? = null
        var titulo: String? = null
        var minutos = user.currentLateMinutes
        val actual = user.currentActivity
        if (actual != null) {
            folio = actual.anNumber?.trim()?.takeIf { it.isNotEmpty() }
            titulo = actual.titulo?.trim()?.takeIf { it.isNotEmpty() }
            if (minutos == null) minutos = abiertas.firstOrNull { it.id == actual.id }?.minutosAtraso
        } else {
            val tarde = abiertas
                .filter { it.atrasada == true }
                .sortedWith(Comparator { a, b -> mayorPrimero(a.minutosAtraso, b.minutosAtraso) })
                .firstOrNull() ?: abiertas.firstOrNull()
            if (tarde != null) {
                folio = tarde.anNumber?.trim()?.takeIf { it.isNotEmpty() }
                titulo = tarde.titulo?.trim()?.takeIf { it.isNotEmpty() }
                if (minutos == null) minutos = tarde.minutosAtraso
            }
        }
        val motivo = user.currentLateReason?.trim()?.lowercase()?.let { MOTIVO_ATRASO[it] }
        val detalle = listOfNotNull(
            if (minutos != null && minutos > 0) "Atrasada · ${CoreActivityRules.formatBoardMinutes(minutos)}" else "Atrasada",
            motivo,
        ).joinToString(" · ")
        return Atrasado(user, folio, titulo, minutos, motivo, detalle)
    }

    private fun sinNadaDe(user: TeamBoardUserDto, ahora: Instant): SinNada {
        val entrada = instante(user.entradaHoyAt)
        val idle = instante(user.idleSinceAt)
        val minutos = minutosDesde(user.idleSinceAt, ahora)
        val desdeQueEntro = idle != null && entrada != null && idle == entrada
        val desde = minutos?.let {
            if (desdeQueEntro) "sin nada desde que entró (${hace(it)})" else "sin nada desde ${hace(it)}"
        }
        return SinNada(
            persona = user,
            minutosSinNada = minutos,
            desdeQueEntro = desdeQueEntro,
            entrada = entrada?.let { "Entró ${hora(it)}" },
            sinNadaDesde = desde,
            ultima = ultimaActividad(user, ahora),
        )
    }

    /**
     * Lo que el encargado tiene que ir a ver, en tres listas: quién va tarde y con
     * qué, a quién dejaron sin nada (y desde cuándo, y qué fue lo último que hizo) y
     * quién no ha checado. Quien ya salió y los libres no piden nada.
     */
    fun atencionEquipo(users: List<TeamBoardUserDto>, ahora: Instant = NxReloj.ahora()): Atencion {
        val collator = Collator.getInstance(ES_MX)
        val nombre = { a: TeamBoardUserDto, b: TeamBoardUserDto ->
            collator.compare(a.nombre?.trim().orEmpty(), b.nombre?.trim().orEmpty())
        }
        val atrasados = mutableListOf<Atrasado>()
        val sinNada = mutableListOf<SinNada>()
        val sinEntrada = mutableListOf<SinEntrada>()
        for (u in users) {
            if (u.status?.trim()?.lowercase() == "atrasado") {
                atrasados += atrasadoDe(u)
                continue
            }
            when (motivoSinActividad(u)) {
                MotivoSinActividad.SIN_NADA -> sinNada += sinNadaDe(u, ahora)
                MotivoSinActividad.SIN_ENTRADA -> sinEntrada += SinEntrada(
                    persona = u,
                    ultima = ultimaActividadCorta(u, ahora) ?: "Sin actividades terminadas",
                    haceCuanto = haceDias(u.lastFinished?.finishedAt, ahora),
                )
                MotivoSinActividad.YA_SALIO, null -> Unit
            }
        }
        val terminoHace = { s: SinEntrada ->
            instante(s.persona.lastFinished?.finishedAt)?.let { ahora.toEpochMilli() - it.toEpochMilli() }
        }
        return Atencion(
            atrasados = atrasados.sortedWith(
                Comparator { a, b -> mayorPrimero(a.minutosAtraso, b.minutosAtraso).takeIf { it != 0 } ?: nombre(a.persona, b.persona) },
            ),
            sinNada = sinNada.sortedWith(
                Comparator { a, b -> mayorPrimero(a.minutosSinNada, b.minutosSinNada).takeIf { it != 0 } ?: nombre(a.persona, b.persona) },
            ),
            sinEntrada = sinEntrada.sortedWith(
                Comparator { a, b -> mayorPrimero(terminoHace(a), terminoHace(b)).takeIf { it != 0 } ?: nombre(a.persona, b.persona) },
            ),
        )
    }

    /** Un renglón por dato → una sola línea con « · » (para filas compactas). */
    fun enUnaLinea(texto: String): String =
        texto.lines().map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ")

    /** «Entró 08:46 · lleva 40 min sin actividad»; `null` con la API vieja, que no dice desde cuándo. */
    fun lineaSinNada(x: SinNada): String? {
        val lleva = x.minutosSinNada?.let {
            if (it < 1) "acaba de quedar sin actividad" else "lleva ${CoreActivityRules.formatBoardMinutes(it.toDouble())} sin actividad"
        }
        return listOfNotNull(x.entrada, lleva).joinToString(" · ").ifEmpty { null }
    }

    /** Un renglón de «Para atender hoy», ya dicho en palabras. */
    data class RenglonAtencion(
        val persona: TeamBoardUserDto,
        val principal: String,
        /** ARGB del renglón principal; `null` = tinta normal. */
        val colorPrincipal: Long? = null,
        val secundaria: String? = null,
        val colorSecundaria: Long? = null,
        /** Dato corto a la derecha del nombre («hace 3 días»). */
        val meta: String? = null,
    )

    /** Un grupo de «Para atender hoy»: título, el color de su punto y sus renglones. */
    data class GrupoAtencion(
        val clave: String,
        val titulo: String,
        /** ARGB del punto; `null` = el gris del flujo normal. */
        val color: Long?,
        val renglones: List<RenglonAtencion>,
    )

    /**
     * «Para atender hoy» listo para pintar: atrasados (lo suyo y el atraso en
     * rojo), sin nada asignado (su jornada en ámbar y lo último que terminó) y sin
     * entrada hoy (lo último que terminó y hace cuánto). Un grupo vacío no sale;
     * sin ninguno, la lista viene vacía y la sección no se pinta.
     */
    fun gruposAtencion(users: List<TeamBoardUserDto>, ahora: Instant = NxReloj.ahora()): List<GrupoAtencion> {
        val a = atencionEquipo(users, ahora)
        return listOf(
            GrupoAtencion(
                clave = "atrasados",
                titulo = "Atrasados",
                color = CoreActivityRules.ROJO,
                renglones = a.atrasados.map {
                    RenglonAtencion(
                        persona = it.persona,
                        principal = enUnaLinea(it.actividad),
                        secundaria = it.detalle,
                        colorSecundaria = CoreActivityRules.ROJO,
                    )
                },
            ),
            GrupoAtencion(
                clave = "sin-nada",
                titulo = "Sin actividad",
                color = CoreActivityRules.NARANJA,
                renglones = a.sinNada.map {
                    val jornada = lineaSinNada(it)
                    if (jornada != null) {
                        RenglonAtencion(
                            persona = it.persona,
                            principal = jornada,
                            colorPrincipal = CoreActivityRules.NARANJA,
                            secundaria = enUnaLinea(it.ultima),
                        )
                    } else {
                        // API vieja: no se sabe desde cuándo; queda lo último que terminó.
                        RenglonAtencion(persona = it.persona, principal = enUnaLinea(it.ultima))
                    }
                },
            ),
            GrupoAtencion(
                clave = "sin-entrada",
                titulo = "Sin entrada hoy",
                color = null,
                renglones = a.sinEntrada.map {
                    RenglonAtencion(
                        persona = it.persona,
                        principal = enUnaLinea(it.ultima),
                        // «hoy» ya lo dice el renglón («hoy 21:01»): no se repite a la derecha.
                        meta = it.haceCuanto.takeIf { h -> h != "hoy" },
                    )
                },
            ),
        ).filter { it.renglones.isNotEmpty() }
    }
}
