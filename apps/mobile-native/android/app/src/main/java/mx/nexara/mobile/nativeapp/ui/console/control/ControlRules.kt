package mx.nexara.mobile.nativeapp.ui.console.control

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.ResumenEscalacionDto
import mx.nexara.mobile.nativeapp.data.api.ResumenReglasDto
import mx.nexara.mobile.nativeapp.data.api.RevisionVigilanteDto
import mx.nexara.mobile.nativeapp.data.api.SeccionDto

/**
 * El Centro de control en palabras: las mismas frases que la web (`apps/web/lib/control-api.ts`), para que el
 * teléfono y la computadora digan lo mismo. Nada de negocio se recalcula aquí: solo se ordena y se nombra lo que
 * ya calcularon el vigilante, las reglas y la escalación. Horas y días, siempre en hora de México.
 */
object ControlRules {

    val ZONA: ZoneId = ZoneId.of("America/Mexico_City")
    const val BLOQUE_ILEGIBLE = "No se pudo leer este bloque. Los demás siguen al día."

    /** Un bloque: o trae sus datos, o la frase de por qué no. */
    sealed interface Bloque<out T> {
        data class Listo<T>(val datos: T) : Bloque<T>
        data class Caido(val error: String) : Bloque<Nothing>
    }

    fun <T> bloque(s: SeccionDto<T>?): Bloque<T> {
        val datos = s?.datos
        return if (s?.ok == true && datos != null) Bloque.Listo(datos) else Bloque.Caido(s?.error?.takeIf { it.isNotBlank() } ?: BLOQUE_ILEGIBLE)
    }

    // ───────────────────────── Fechas ─────────────────────────

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    fun instante(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }

    fun diaCorto(i: Instant?, ahora: Instant, zona: ZoneId = ZONA): String {
        if (i == null) return "Sin fecha"
        val d = i.atZone(zona).toLocalDate()
        val base = "${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
        return if (d.year == ahora.atZone(zona).year) base else "$base ${d.year}"
    }

    fun horaCorta(i: Instant?, zona: ZoneId = ZONA): String {
        if (i == null) return ""
        val t = i.atZone(zona)
        val h = t.hour % 12
        return "${if (h == 0) 12 else h}:${"%02d".format(t.minute)} ${if (t.hour < 12) "a. m." else "p. m."}"
    }

    fun diasDesde(i: Instant?, ahora: Instant, zona: ZoneId = ZONA): Long? =
        i?.let { maxOf(0, ChronoUnit.DAYS.between(it.atZone(zona).toLocalDate(), ahora.atZone(zona).toLocalDate())) }

    fun haceDias(n: Long?): String = when (n) {
        null -> ""
        0L -> "hoy"
        1L -> "desde ayer"
        else -> "hace $n días"
    }

    // ───────────────────────── Lo que está mal en los datos ─────────────────────────

    private val AREAS = mapOf(
        "actividades" to "Actividades", "asistencia" to "Asistencia", "ventas" to "Ventas", "personal" to "Personal",
        "almacen" to "Almacén", "dinero" to "Dinero", "vehiculos" to "Vehículos",
    )

    data class Hallazgo(
        val id: String,
        val regla: String,
        val area: String,
        val importante: Boolean,
        val titulo: String,
        val registros: String,
        val desde: String,
        val hace: String,
    )

    data class Hallazgos(val filas: List<Hallazgo>, val reglas: Int, val importantes: Int, val sinDato: Int)

    fun hallazgos(r: RevisionVigilanteDto, ahora: Instant, zona: ZoneId = ZONA): Hallazgos {
        val todas = r.reglas.orEmpty()
        val filas = todas.filter { it.estado == "rota" }.map { g ->
            val rotos = g.rotos ?: 0
            val n = if ((g.abiertos ?: 0) > rotos) g.abiertos!! else rotos
            val desde = instante(g.desde)
            val id = g.id.orEmpty()
            Hallazgo(
                id = id,
                regla = "Regla ${id.removePrefix("R").removePrefix("r")}",
                area = AREAS[g.area] ?: g.area.orEmpty(),
                importante = g.importante == true,
                titulo = g.debe.orEmpty(),
                registros = if (g.hayMas == true) "$n+" else n.toString(),
                desde = if (desde != null) diaCorto(desde, ahora, zona) else "Sin fecha",
                hace = if (desde != null) "rota ${haceDias(diasDesde(desde, ahora, zona))}" else "todavía no se guarda desde cuándo",
            )
        }.sortedWith(compareByDescending<Hallazgo> { it.importante }.thenBy { it.id.filter(Char::isDigit).toIntOrNull() ?: Int.MAX_VALUE }.thenBy { it.id })
        return Hallazgos(filas, todas.size, filas.count { it.importante }, r.sinDato ?: 0)
    }

    // ───────────────────────── Reglas aprendiendo ─────────────────────────

    private val TITULOS_REGLA = mapOf(
        "idempotencia_checada" to "Segundo toque de entrada o salida",
        "idempotencia_evidencia" to "Foto o formulario enviado dos veces",
        "idempotencia_comida" to "Salida o regreso de comida repetido",
        "recordatorio_cierre" to "Aviso antes del cierre de jornada",
        "edicion_simultanea" to "Dos personas editan lo mismo",
        "folios_contador_actividad" to "Folio de actividad sin choques",
    )

    data class Regla(val clave: String, val titulo: String, val modo: String, val cuenta: String, val avance: String, val lista: Boolean)
    data class Reglas(val botonRojo: Boolean, val filas: List<Regla>, val aprendiendo: Int, val listas: Int)

    private fun miles(n: Int): String = String.format(Locale.US, "%,d", n)

    fun reglas(r: ResumenReglasDto, ahora: Instant, zona: ZoneId = ZONA): Reglas {
        val hoy = ahora.atZone(zona).toLocalDate()
        val filas = r.reglas.orEmpty().map { g ->
            val modo = g.modo ?: "apagada"
            val evaluadas = g.total?.evaluadas ?: 0
            val veces = if (modo == "activa") g.total?.aplicadas ?: 0 else g.total?.choques ?: 0
            val dias = g.dias ?: 0
            val desde = g.desde?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
            val transcurridos = desde?.let { maxOf(0, ChronoUnit.DAYS.between(it, hoy)) }
            Regla(
                clave = g.clave.orEmpty(),
                titulo = TITULOS_REGLA[g.clave] ?: g.descripcion.orEmpty(),
                modo = modo,
                cuenta = when {
                    modo == "activa" -> if (veces == 1) "actuó 1 vez" else "actuó ${miles(veces)} veces"
                    evaluadas == 0 -> "todavía no hay nada contado"
                    veces == 0 -> "no habría hecho falta en ${miles(evaluadas)} ${if (evaluadas == 1) "caso" else "casos"}"
                    veces == 1 -> "habría actuado 1 vez"
                    else -> "habría actuado ${miles(veces)} veces"
                },
                avance = when {
                    modo == "activa" -> "Activa"
                    modo == "apagada" -> "Apagada"
                    transcurridos == null -> "sin fecha de inicio"
                    transcurridos >= dias -> "$dias días cumplidos"
                    else -> "$transcurridos de $dias días"
                },
                lista = g.listoParaDecidir == true,
            )
        }
        return Reglas(r.todasApagadas == true, filas, filas.count { it.modo == "aprendizaje" }, filas.count { it.lista })
    }

    // ───────────────────────── Lo que espera decisión ─────────────────────────

    private val NOMBRES = mapOf(
        "evidencia" to ("Una evidencia espera revisión" to "evidencias esperan revisión"),
        "viatico" to ("Un viático espera respuesta" to "viáticos esperan respuesta"),
        "flujo" to ("Una firma de flujo espera" to "firmas de flujo esperan"),
        "rh" to ("Un cambio de personal espera" to "cambios de personal esperan"),
        "herramienta" to ("Una solicitud de herramienta espera" to "solicitudes de herramienta esperan"),
        "baja" to ("Una baja espera aprobación" to "bajas esperan aprobación"),
        "gasto" to ("Un gasto espera aprobación" to "gastos esperan aprobación"),
        "horas_extra" to ("Una solicitud de horas extra espera" to "solicitudes de horas extra esperan"),
        "multa" to ("Una multa espera autorización" to "multas esperan autorización"),
        "pago" to ("Un pago sigue en borrador" to "pagos siguen en borrador"),
    )

    fun horasTexto(h: Double): String {
        val r = (h * 10).roundToInt() / 10.0
        return "${if (r % 1.0 == 0.0) r.toInt().toString() else r.toString()} h de jornada"
    }

    data class Grupo(val fuente: String, val titulo: String, val horas: List<Double>, val masVieja: Double, val nota: String, val soloSeCuenta: Boolean)
    data class Atoradas(val grupos: List<Grupo>, val total: Int, val masVieja: Double, val avisa: Boolean, val horasAviso: Double, val horasSuperior: Double)

    fun atoradas(e: ResumenEscalacionDto): Atoradas {
        val avisa = e.fuentes.orEmpty().associate { (it.fuente ?: "") to (it.avisa != false) }
        val grupos = e.atoradas.orEmpty().groupBy { it.fuente.orEmpty() }.map { (fuente, cosas) ->
            val horas = cosas.map { ((it.horasHabiles ?: 0.0) * 10).roundToInt() / 10.0 }.sorted()
            val vieja = cosas.maxOf { it.horasHabiles ?: 0.0 }
            val (una, varias) = NOMBRES[fuente] ?: ("Una cosa espera" to "cosas esperan")
            val sinQuien = cosas.any { c -> c.alertas.orEmpty().any { it == "sin_aprobador" || it == "sin_superior" } }
            Grupo(
                fuente = fuente,
                titulo = if (cosas.size == 1) una else "${cosas.size} $varias",
                horas = horas,
                masVieja = vieja,
                nota = "${if (cosas.size == 1) "Lleva" else "La más vieja lleva"} ${horasTexto(vieja)}${if (sinQuien) " · nadie tiene asignado decidirla" else ""}",
                soloSeCuenta = avisa[fuente] == false,
            )
        }.sortedByDescending { it.masVieja }
        return Atoradas(
            grupos = grupos,
            total = e.atoradas.orEmpty().size,
            masVieja = grupos.firstOrNull()?.masVieja ?: 0.0,
            avisa = e.modo == "activo",
            horasAviso = e.config?.horasAviso ?: 8.0,
            horasSuperior = e.config?.horasSuperior ?: 24.0,
        )
    }

    // ───────────────────────── Salud ─────────────────────────

    private val SALUD = listOf(
        "integra-push" to "Integra: eventos", "integra-sync" to "Integra: lectura", "ia" to "IA", "disco" to "Disco del servidor",
        "tareas" to "Tareas programadas", "respaldo" to "Respaldo", "cola" to "Cola de trabajos", "ct" to "Catálogo de CT",
    )

    data class Salud(val id: String, val titulo: String, val estado: String, val palabra: String, val detalle: String)

    fun salud(s: Map<String, mx.nexara.mobile.nativeapp.data.api.CheckSaludDto>): List<Salud> {
        val peso = mapOf("rojo" to 0, "aviso" to 1, "ok" to 2)
        return SALUD.mapNotNull { (id, titulo) ->
            val c = s[id] ?: return@mapNotNull null
            val estado = if (c.estado == "rojo" || c.estado == "aviso") c.estado!! else "ok"
            val d = c.detalle.orEmpty()
            Salud(id, titulo, estado, when (estado) { "rojo" -> "Mal"; "aviso" -> "Revisar"; else -> "Bien" },
                if (d.isEmpty()) "" else d.replaceFirstChar { it.uppercase() } + ".")
        }.sortedBy { peso[it.estado] }
    }

    // ───────────────────────── Las tres preguntas ─────────────────────────

    data class Respuesta(val cifra: String, val unidad: String, val detalle: String, val alerta: Boolean)
    data class Tres(val encontro: Respuesta?, val hizo: Respuesta?, val espera: Respuesta?)

    fun tres(r: ResumenControlDto, ahora: Instant, zona: ZoneId = ZONA): Tres {
        val h = (bloque(r.hallazgos) as? Bloque.Listo)?.let { hallazgos(it.datos, ahora, zona) }
        val g = (bloque(r.reglas) as? Bloque.Listo)?.let { reglas(it.datos, ahora, zona) }
        val a = (bloque(r.escalacion) as? Bloque.Listo)?.let { atoradas(it.datos) }
        val p = (bloque(r.pendientes) as? Bloque.Listo)?.datos?.size
        val activas = g?.filas?.count { it.modo == "activa" } ?: 0
        val totalEspera = (a?.total ?: 0) + (p ?: 0)
        return Tres(
            encontro = h?.let {
                Respuesta(
                    it.filas.size.toString(), if (it.filas.size == 1) "regla rota" else "reglas rotas",
                    if (it.filas.isEmpty()) "Las ${it.reglas} reglas se cumplen" else "${it.importantes} ${if (it.importantes == 1) "importante" else "importantes"} · de ${it.reglas} reglas",
                    it.importantes > 0,
                )
            },
            hizo = g?.let {
                Respuesta(
                    activas.toString(), if (activas == 1) "regla activa" else "reglas activas",
                    when {
                        it.botonRojo -> "Las reglas nuevas están apagadas"
                        it.aprendiendo == 0 -> "Ninguna regla aprendiendo"
                        else -> "${it.aprendiendo} ${if (it.aprendiendo == 1) "regla aprendiendo" else "reglas aprendiendo"}, " +
                            when (it.listas) { 0 -> "ninguna lista"; 1 -> "1 lista para decidir"; else -> "${it.listas} listas para decidir" }
                    },
                    false,
                )
            },
            espera = if (a == null && p == null) null else Respuesta(
                totalEspera.toString(), if (totalEspera == 1) "pendiente" else "pendientes",
                when {
                    a != null && a.total > 0 -> "${a.total} ${if (a.total == 1) "atorada" else "atoradas"} en aprobaciones · la más vieja, ${horasTexto(a.masVieja)}"
                    (p ?: 0) > 0 -> "$p ${if (p == 1) "decisión pide" else "decisiones piden"} tu sí"
                    else -> "Nada espera tu decisión"
                },
                a != null && a.total > 0,
            ),
        )
    }

    /** ¿El botón rojo está oprimido? Lo dicen los dos bloques que lo leen; basta con uno. */
    fun botonRojo(r: ResumenControlDto): Boolean =
        r.funciones?.datos?.botonRojo == true || r.reglas?.datos?.todasApagadas == true

    private val POSICIONES = mapOf("apagado" to "Apagado", "observar" to "Observar", "activo" to "Activo")
    fun palabraPosicion(p: String?): String = POSICIONES[p] ?: "Apagado"

    /** Fecha de un «pide tu sí» (AAAA-MM-DD). */
    fun desdeDia(dia: String?): String =
        dia?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.let { "desde el ${it.dayOfMonth} ${MESES[it.monthValue - 1]}" } ?: ""
}
