package mx.nexara.mobile.nativeapp.ui.console.more

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import mx.nexara.mobile.nativeapp.data.api.GuardarPlaneacionRequest
import mx.nexara.mobile.nativeapp.data.api.GuardarRepartoRequest
import mx.nexara.mobile.nativeapp.data.api.PartidaPlanRequest
import mx.nexara.mobile.nativeapp.data.api.ProyectoPlaneacionDto
import mx.nexara.mobile.nativeapp.data.api.RepartoPersonaRequest

/**
 * La planeación del proyecto (cantidades, gente y horas) y su reparto por persona, sin Android. Gemela de
 * `PlaneacionReglas.swift`; en la web, `SeccionPlaneacion.tsx` y `RepartoPorPersona.tsx`. La API manda al guardar.
 */
object PlaneacionRules {
    data class Fila(val clave: Int, val concepto: String = "", val cantidad: String = "", val horas: String = "1")

    data class Formulario(
        val personas: String = "1",
        val jornada: String = "8",
        val deNoche: Boolean = false,
        val foraneo: Boolean = false,
        val filas: List<Fila> = emptyList(),
        val jornadaMaxima: Int = 12,
        val diasPorSemana: Int? = null,
        /** Ya había plan guardado: vaciarlo lo quita. */
        val conPlan: Boolean = false,
    ) {
        fun cambiar(nueva: Fila) = copy(filas = filas.map { if (it.clave == nueva.clave) nueva else it })
        fun sinFila(clave: Int) = copy(filas = filas.filter { it.clave != clave })
        fun conOtraFila() = copy(filas = filas + Fila((filas.maxOfOrNull { it.clave } ?: 0) + 1))
    }

    /** Lo escrito para una persona y un concepto. */
    data class Celda(val persona: Long, val concepto: String)

    const val MAX_FILAS = 40
    private const val MAX_PERSONAS = 200

    /** «1.5» o «40»: como se escribe en el campo; el cero se deja vacío. */
    fun escrito(n: Double?): String {
        val v = n?.takeIf { it.isFinite() && it != 0.0 } ?: return ""
        return v.toBigDecimal().stripTrailingZeros().toPlainString()
    }

    /** Vacío cuenta como cero; `null` si no es un número de cero en adelante. */
    private fun numero(texto: String): Double? = if (texto.isBlank()) 0.0 else OrdenCompraRules.montoDe(texto)

    private fun entero(texto: String, hasta: Int): Int? = texto.trim().toIntOrNull()?.takeIf { it in 1..hasta }

    fun formulario(p: ProyectoPlaneacionDto): Formulario {
        val conPlan = p.tienePlan == true
        val base = if (conPlan) p.partidas.orEmpty() else p.sugeridas.orEmpty()
        val maxima = min(12, (p.jornadaMaxima ?: 12.0).toInt())
        return Formulario(
            personas = max(1, p.personas ?: 1).toString(),
            jornada = (p.jornada ?: p.jornadaNormal ?: 8.0).toInt().coerceIn(1, maxima).toString(),
            deNoche = p.turno == "NOCHE",
            foraneo = p.foraneo == true,
            filas = base.mapIndexed { i, x -> Fila(i + 1, x.concepto.orEmpty(), escrito(x.cantidad), escrito(x.horasPorUnidad)) },
            jornadaMaxima = maxima,
            diasPorSemana = p.diasPorSemana,
            conPlan = conPlan,
        )
    }

    private fun conCantidad(f: Formulario): List<Fila> = f.filas.filter { (numero(it.cantidad) ?: 0.0) > 0 }

    /** Lo que falta o no cuadra; `null` si ya se puede guardar. Un concepto sin cantidad simplemente no entra al plan. */
    fun problema(f: Formulario): String? {
        if (entero(f.personas, MAX_PERSONAS) == null) return "Escribe cuántas personas van, de 1 a $MAX_PERSONAS"
        if (entero(f.jornada, f.jornadaMaxima) == null) return "Las horas por día van de 1 a ${f.jornadaMaxima}"
        val vistos = mutableSetOf<String>()
        f.filas.forEach { x ->
            val nombre = x.concepto.trim()
            val cantidad = numero(x.cantidad)
            if (cantidad == null) return "Revisa la cantidad de ${if (nombre.isEmpty()) "un concepto" else "«$nombre»"}"
            if (cantidad == 0.0) return@forEach
            if (nombre.isEmpty()) return "Falta decir qué es lo que lleva ${escrito(cantidad)}"
            if (OrdenCompraRules.numeroDe(x.horas) == null) return "Escribe cuántas horas lleva cada unidad de «$nombre»"
            if (!vistos.add(nombre.lowercase())) return "«$nombre» está dos veces: júntalos en uno"
        }
        if (conCantidad(f).isEmpty() && !f.conPlan) return "Escribe al menos una cantidad"
        return null
    }

    /** «60 horas de trabajo: 30 por persona, 4 días de jornada.», con lo que se va escribiendo. */
    fun resumen(f: Formulario): String {
        val horas = conCantidad(f).sumOf { (numero(it.cantidad) ?: 0.0) * (numero(it.horas) ?: 0.0) }
        if (horas <= 0) {
            return if (f.conPlan) "Sin cantidades, el proyecto se queda sin plan." else "Escribe las cantidades y sale cuántas horas y días lleva."
        }
        val gente = entero(f.personas, MAX_PERSONAS) ?: 1
        val dia = entero(f.jornada, f.jornadaMaxima) ?: min(8, f.jornadaMaxima)
        val dias = ceil(horas / (gente * dia) - 1e-9).toInt()
        val n = ProyectoPlanRules::numero
        return "${n(horas)} horas de trabajo: ${n(horas / gente)} por persona, $dias ${if (dias == 1) "día" else "días"} de jornada."
    }

    fun cuerpo(f: Formulario) = GuardarPlaneacionRequest(
        foraneo = f.foraneo,
        turno = if (f.deNoche) "NOCHE" else "DIA",
        horasPorDia = entero(f.jornada, f.jornadaMaxima) ?: 8,
        personas = entero(f.personas, MAX_PERSONAS) ?: 1,
        diasPorSemana = f.diasPorSemana,
        partidas = conCantidad(f).map { PartidaPlanRequest(it.concepto.trim(), numero(it.cantidad) ?: 0.0, numero(it.horas) ?: 0.0) },
    )

    /** La fila de la ficha: «Planeación» y qué dice debajo. */
    fun detalleDeFila(p: ProyectoPlaneacionDto): String {
        if (p.tienePlan != true) return "Cantidades, gente y horas: sale cuántos días lleva"
        val n = ProyectoPlanRules::numero
        return "Van ${n(p.horasReales ?: 0.0)} h trabajadas de ${n(p.horasPersona ?: 0.0)} h planeadas"
    }

    // ── Reparto por persona ──

    fun sePuedeRepartir(p: ProyectoPlaneacionDto?): Boolean =
        p?.tienePlan == true && !p.reparto?.personas.isNullOrEmpty() && conceptos(p).isNotEmpty()

    fun conceptos(p: ProyectoPlaneacionDto?): List<String> =
        p?.reparto?.partidas.orEmpty().mapNotNull { x -> x.concepto?.takeIf { it.isNotBlank() } }

    fun celdas(p: ProyectoPlaneacionDto): Map<Celda, String> = buildMap {
        p.reparto?.personas.orEmpty().forEach { persona ->
            val id = persona.userId ?: return@forEach
            persona.partidas.orEmpty().forEach { x -> x.concepto?.let { put(Celda(id, it), escrito(x.cantidad)) } }
        }
    }

    private fun delPlan(p: ProyectoPlaneacionDto, concepto: String) = p.partidas.orEmpty().firstOrNull { it.concepto == concepto }

    private fun repartido(concepto: String, celdas: Map<Celda, String>): Double =
        celdas.filterKeys { it.concepto == concepto }.values.sumOf { numero(it) ?: 0.0 }

    /** Lo que impide guardar: un número mal escrito o repartir más de lo que tiene el plan. */
    fun problemaDelReparto(p: ProyectoPlaneacionDto, celdas: Map<Celda, String>): String? {
        val nombres = p.reparto?.personas.orEmpty().associate { it.userId to it.nombre.orEmpty() }
        celdas.forEach { (celda, texto) ->
            if (numero(texto) == null) return "Revisa «${celda.concepto}» de ${nombres[celda.persona].orEmpty()}"
        }
        conceptos(p).forEach { c ->
            val plan = delPlan(p, c)?.cantidad ?: 0.0
            val suma = repartido(c, celdas)
            if (suma > plan + 0.005) return "Repartiste ${escrito(redondo(suma))} de «$c» y el plan tiene ${escrito(plan).ifEmpty { "0" }}"
        }
        return null
    }

    /** «Faltan 4 de «Cámaras» por repartir.», uno por concepto. Se puede guardar así. */
    fun porRepartir(p: ProyectoPlaneacionDto, celdas: Map<Celda, String>): List<String> = conceptos(p).mapNotNull { c ->
        val falta = redondo((delPlan(p, c)?.cantidad ?: 0.0) - repartido(c, celdas))
        if (falta <= 0) null else "${if (abs(falta - 1) < 1e-9) "Falta" else "Faltan"} ${escrito(falta)} de «$c» por repartir."
    }

    private fun redondo(n: Double): Double = Math.round(n * 100) / 100.0

    data class Carga(val texto: String, val pasaLaJornada: Boolean)

    /** «30 h en total · 7,5 h por día» con lo que se va escribiendo. */
    fun carga(p: ProyectoPlaneacionDto, persona: Long, celdas: Map<Celda, String>): Carga {
        val horas = conceptos(p).sumOf { c -> (numero(celdas[Celda(persona, c)].orEmpty()) ?: 0.0) * (delPlan(p, c)?.horasPorUnidad ?: 0.0) }
        val n = ProyectoPlanRules::numero
        val dias = p.reparto?.dias ?: 0
        if (dias <= 0) return Carga("${n(horas)} h en total", false)
        val alDia = Math.round(horas / dias * 10) / 10.0
        return Carga("${n(horas)} h en total · ${n(alDia)} h por día", alDia > (p.jornada ?: 8.0))
    }

    fun cuerpoDelReparto(p: ProyectoPlaneacionDto, celdas: Map<Celda, String>) = GuardarRepartoRequest(
        reparto = p.reparto?.personas.orEmpty().mapNotNull { it.userId }.flatMap { id ->
            conceptos(p).mapNotNull { c ->
                numero(celdas[Celda(id, c)].orEmpty())?.takeIf { it > 0 }?.let { RepartoPersonaRequest(id, c, it) }
            }
        },
    )

    fun ajustado(p: ProyectoPlaneacionDto): Boolean = p.reparto?.origen == "AJUSTADO"
}
