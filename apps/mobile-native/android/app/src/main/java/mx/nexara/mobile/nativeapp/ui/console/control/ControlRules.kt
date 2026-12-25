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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo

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

    fun instante(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }

    /** «3 dic» (con año solo si no es el actual), en la fecha de México; los meses salen como en toda la app. */
    fun diaCorto(i: Instant?, ahora: Instant, zona: ZoneId = ZONA): String {
        if (i == null) return "Sin fecha"
        return NxFormat.fechaCorta(i.atZone(zona).toLocalDate(), ahora.atZone(zona).toLocalDate())
    }

    /** «22:53» en 24 h y hora de México; nunca «10:53 p. m.». */
    fun horaCorta(i: Instant?, zona: ZoneId = ZONA): String =
        if (i == null) "" else NxFormatoCampo.hora(i, zona)

    /** «Actualizado 3 dic, 22:53». */
    fun actualizadoTexto(i: Instant?, ahora: Instant, zona: ZoneId = ZONA): String =
        if (i == null) "Sin fecha de actualización" else "Actualizado ${diaCorto(i, ahora, zona)}, ${horaCorta(i, zona)}"

    fun diasDesde(i: Instant?, ahora: Instant, zona: ZoneId = ZONA): Long? =
        i?.let { maxOf(0, ChronoUnit.DAYS.between(it.atZone(zona).toLocalDate(), ahora.atZone(zona).toLocalDate())) }

    fun haceDias(n: Long?): String = when (n) {
        null -> ""
        0L -> "hoy"
        1L -> "desde ayer"
        else -> "hace $n días"
    }

    // ───────────────────────── Los casos de cada fila ─────────────────────────

    /** Un registro concreto dentro de una fila: con [ruta], tocarlo lo abre en su módulo de la app. */
    data class Caso(val id: String, val titulo: String, val detalle: String, val ruta: String?)

    /** Lo que la app sí tiene como pantalla; lo demás se lee aquí y no se ofrece abrirlo. */
    private val RUTAS_EN_APP = listOf(
        "/erp/actividades/", "/erp/cotizaciones/", "/erp/proyectos/", "/erp/vehiculos/", "/erp/finance/viatics",
        "/erp/finance/expenses", "/erp/finance/employee-payments", "/erp/approvals", "/erp/almacen/herramientas",
    )

    fun rutaEnApp(ruta: String?): String? = ruta?.trim()?.takeIf { r -> RUTAS_EN_APP.any { r.startsWith(it) } }

    private val NOMBRE_DE_REGISTRO = listOf(
        "/erp/actividades/" to "Actividad", "/erp/cotizaciones/" to "Cotización", "/erp/proyectos/" to "Proyecto",
        "/erp/vehiculos/" to "Vehículo", "/erp/finance/viatics" to "Viático", "/erp/finance/expenses" to "Gasto", "/erp/hr/" to "Persona",
    )

    fun nombreDeRegistro(id: Long, ruta: String?): String =
        "${NOMBRE_DE_REGISTRO.firstOrNull { ruta?.startsWith(it.first) == true }?.second ?: "Registro"} #$id"

    private val ACTIVIDAD_EN_TITULO = Regex("actividad #(\\d+)", RegexOption.IGNORE_CASE)

    /** Una evidencia se revisa en su actividad: la API liga a la lista completa y su título trae el número. */
    fun rutaDeAtorada(fuente: String?, titulo: String?, ruta: String?): String? {
        val actividad = if (fuente == "evidencia") ACTIVIDAD_EN_TITULO.find(titulo.orEmpty())?.groupValues?.get(1) else null
        return rutaEnApp(actividad?.let { "/erp/actividades/$it/evidencias" } ?: ruta)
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
        val casos: List<Caso> = emptyList(),
    )

    data class Hallazgos(val filas: List<Hallazgo>, val reglas: Int, val importantes: Int, val sinDato: Int)

    fun hallazgos(r: RevisionVigilanteDto, ahora: Instant, zona: ZoneId = ZONA): Hallazgos {
        val todas = r.reglas.orEmpty()
        val filas = todas.filter { it.estado == "rota" }.map { g ->
            val rotos = g.rotos ?: 0
            val n = if ((g.abiertos ?: 0) > rotos) g.abiertos!! else rotos
            val desde = instante(g.desde)
            val id = g.id.orEmpty()
            // `debe` dice lo que tendría que ser cierto: en una lista de problemas se lee al revés.
            val pasa = g.pasa?.trim()?.takeIf { it.isNotEmpty() }
            Hallazgo(
                id = id,
                regla = id,
                area = AREAS[g.area] ?: g.area.orEmpty(),
                importante = g.importante == true,
                titulo = pasa ?: g.debe.orEmpty(),
                // La frase ya trae el número: no se dice dos veces.
                registros = if (pasa != null) "" else if (g.hayMas == true) "$n+" else n.toString(),
                // Sin fecha de inicio no se dice nada (nada de «todavía no se guarda desde cuándo»).
                desde = if (desde != null) diaCorto(desde, ahora, zona) else "",
                hace = if (desde != null) "sin corregir ${haceDias(diasDesde(desde, ahora, zona))}" else "",
                casos = g.muestra.orEmpty().mapNotNull { m ->
                    m.id?.let { Caso("$id-$it", nombreDeRegistro(it, m.ruta), "", rutaEnApp(m.ruta)) }
                },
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
        "viatico" to ("Un viático espera aprobación" to "viáticos esperan aprobación"),
        "flujo" to ("Una aprobación espera tu respuesta" to "aprobaciones esperan tu respuesta"),
        "rh" to ("Un cambio de personal espera aprobación" to "cambios de personal esperan aprobación"),
        "herramienta" to ("Una solicitud de herramienta espera aprobación" to "solicitudes de herramienta esperan aprobación"),
        "baja" to ("Una baja espera aprobación" to "bajas esperan aprobación"),
        "gasto" to ("Un gasto espera aprobación" to "gastos esperan aprobación"),
        "horas_extra" to ("Una solicitud de horas extra espera aprobación" to "solicitudes de horas extra esperan aprobación"),
        "multa" to ("Una multa espera aprobación" to "multas esperan aprobación"),
        "pago" to ("Un pago sigue sin aprobar" to "pagos siguen sin aprobar"),
    )

    /** Horas de trabajo como duración legible: 27.9 → «27 h 54 min», 12 → «12 h». */
    fun horasTexto(h: Double): String = NxFormatoCampo.duracion((h.coerceAtLeast(0.0) * 60).roundToInt())

    /**
     * Cuánto lleva algo detenido, en palabras de dirección: «menos de 1 h», «12 h», «más de 1 día»,
     * «más de 3 días». Nada de «27 h 54 min»: la cifra exacta no cambia lo que se decide.
     */
    fun llevaTexto(horas: Double): String {
        val h = horas.coerceAtLeast(0.0)
        return when {
            h < 1.0 -> "menos de 1 h"
            h < 24.0 -> "${h.toInt()} h"
            else -> {
                val dias = (h / 24.0).toInt()
                "más de $dias ${if (dias == 1) "día" else "días"}"
            }
        }
    }

    data class Grupo(val fuente: String, val titulo: String, val horas: List<Double>, val masVieja: Double, val nota: String, val soloSeCuenta: Boolean, val casos: List<Caso> = emptyList())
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
                nota = "${if (cosas.size == 1) "Lleva" else "La más vieja lleva"} ${llevaTexto(vieja)}${if (sinQuien) " · nadie tiene asignado aprobarla" else ""}",
                soloSeCuenta = avisa[fuente] == false,
                // Una API anterior no manda el título: sin él no hay nada que enseñar al abrir la fila.
                casos = cosas.sortedByDescending { it.horasHabiles ?: 0.0 }.mapNotNull { c ->
                    c.titulo?.takeIf { it.isNotBlank() }?.let { t ->
                        Caso("$fuente-${c.id}", t, "Lleva ${llevaTexto(c.horasHabiles ?: 0.0)}", rutaDeAtorada(fuente, t, c.ruta))
                    }
                },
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

    /** Lo que dice la fila «Servidor y servicios» cerrada. El segundo valor: ¿hay algo que ver? */
    fun resumenSalud(s: List<Salud>): Pair<String, Boolean> {
        val mal = s.count { it.estado == "rojo" }
        val revisar = s.count { it.estado == "aviso" }
        return when {
            s.isEmpty() -> "Sin datos" to false
            mal > 0 -> "$mal con falla" to true
            revisar > 0 -> "$revisar por revisar" to true
            else -> "Todo bien" to false
        }
    }

    /** Funciones de Nexara y reglas en prueba, en una sola lista: su nombre y cómo van. */
    fun automaticas(r: ResumenControlDto, ahora: Instant, zona: ZoneId = ZONA): List<Caso> {
        val funciones = (bloque(r.funciones) as? Bloque.Listo)?.datos?.funciones.orEmpty().map {
            Caso("f-${it.clave}", it.titulo.orEmpty(), palabraPosicion(it.posicion), null)
        }
        val enPrueba = (bloque(r.reglas) as? Bloque.Listo)?.let { reglas(it.datos, ahora, zona).filas }.orEmpty().map {
            Caso("r-${it.clave}", it.titulo, listOf(if (it.modo == "aprendizaje") "En prueba" else "", it.avance, it.cuenta).filter(String::isNotBlank).joinToString(" · "), null)
        }
        return (funciones + enPrueba).filter { it.titulo.isNotBlank() }
    }

    // ───────────────────────── Las tres preguntas ─────────────────────────

    /**
     * Una de las tres cifras de arriba: [cifra] grande y [detalle] corto (cabe en dos renglones de una
     * celda de tres). [unidad] dice qué se cuenta y es para lectores de pantalla. Sin siglas ni jerga:
     * «datos por corregir», no «reglas rotas»; «detenidas», no «atoradas en aprobaciones».
     */
    data class Respuesta(val cifra: String, val unidad: String, val detalle: String, val alerta: Boolean)
    data class Tres(val encontro: Respuesta?, val hizo: Respuesta?, val espera: Respuesta?)

    private fun cuenta(n: Int, uno: String, varios: String): String = "$n ${if (n == 1) uno else varios}"

    fun tres(r: ResumenControlDto, ahora: Instant, zona: ZoneId = ZONA): Tres {
        val h = (bloque(r.hallazgos) as? Bloque.Listo)?.let { hallazgos(it.datos, ahora, zona) }
        val g = (bloque(r.reglas) as? Bloque.Listo)?.let { reglas(it.datos, ahora, zona) }
        val a = (bloque(r.escalacion) as? Bloque.Listo)?.let { atoradas(it.datos) }
        val activas = g?.filas?.count { it.modo == "activa" } ?: 0
        return Tres(
            encontro = h?.let {
                Respuesta(
                    cifra = it.filas.size.toString(),
                    unidad = if (it.filas.size == 1) "dato por corregir" else "datos por corregir",
                    detalle = when {
                        it.filas.isEmpty() -> "todo en orden"
                        it.importantes == 0 -> "ninguno importante"
                        else -> cuenta(it.importantes, "importante", "importantes")
                    },
                    alerta = it.importantes > 0,
                )
            },
            hizo = g?.let {
                Respuesta(
                    cifra = activas.toString(),
                    unidad = if (activas == 1) "función activa" else "funciones activas",
                    detalle = when {
                        it.botonRojo -> "en pausa"
                        it.listas > 0 -> cuenta(it.listas, "lista para activar", "listas para activar")
                        it.aprendiendo > 0 -> "${it.aprendiendo} en prueba"
                        else -> "nada en prueba"
                    },
                    alerta = false,
                )
            },
            // Solo lo que se decide desde el teléfono (firmas detenidas). Los pendientes de ingeniería del
            // API (`control/resumen` → `pendientes`) no se cuentan ni se enseñan aquí.
            espera = a?.let {
                Respuesta(
                    cifra = it.total.toString(),
                    unidad = if (it.total == 1) "aprobación detenida" else "aprobaciones detenidas",
                    detalle = if (it.total == 0) "nada detenido" else cuenta(it.total, "detenida", "detenidas"),
                    alerta = it.total > 0,
                )
            },
        )
    }

    // ───────────────────────── Plazo de lo que espera ─────────────────────────

    enum class NivelPlazo { EN_TIEMPO, AVISO, VENCIDO }

    data class Plazo(val nivel: NivelPlazo, val texto: String)

    /**
     * Dónde va lo más viejo de un grupo contra los plazos de aviso: sustituye a la «escalera» de puntos
     * negros. Una palabra y un color solo cuando urge (aviso = ámbar, vencido = rojo).
     */
    fun plazo(masVieja: Double, horasAviso: Double, horasSuperior: Double): Plazo = when {
        masVieja >= horasSuperior -> Plazo(NivelPlazo.VENCIDO, "Pasó el plazo de ${horasTexto(horasSuperior)}")
        masVieja >= horasAviso -> Plazo(NivelPlazo.AVISO, "Pasó ${horasTexto(horasAviso)}")
        else -> Plazo(NivelPlazo.EN_TIEMPO, "Dentro del plazo")
    }

    /** Qué pasa con lo detenido, en una frase y sin hablar de «escalación». */
    fun explicacionAvisos(a: Atoradas): String =
        if (a.avisa) {
            "Pasadas ${horasTexto(a.horasAviso)} sin respuesta se avisa a quien aprueba, y a las " +
                "${horasTexto(a.horasSuperior)}, a su superior. Cuenta solo horas de trabajo."
        } else {
            "Los avisos automáticos están apagados: por ahora no se avisa a nadie. Cuenta solo horas de trabajo."
        }

    /** ¿El botón rojo está oprimido? Lo dicen los dos bloques que lo leen; basta con uno. */
    fun botonRojo(r: ResumenControlDto): Boolean =
        r.funciones?.datos?.botonRojo == true || r.reglas?.datos?.todasApagadas == true

    private val POSICIONES = mapOf("apagado" to "Apagado", "observar" to "Observar", "activo" to "Activo")
    fun palabraPosicion(p: String?): String = POSICIONES[p] ?: "Apagado"

    /** Fecha de un «pide tu sí» (AAAA-MM-DD). */
    fun desdeDia(dia: String?, hoy: LocalDate = NxFormat.hoyMexico()): String =
        dia?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.let { "desde el ${NxFormat.fechaCorta(it, hoy)}" } ?: ""
}
