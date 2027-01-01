package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.LocalDate
import kotlin.math.roundToLong
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto

/**
 * El orden de un viático, en cinco pasos (Adam, 24-12-2026: «no deja claro el esquema y la secuencia»): los mismos pasos, en el
 * mismo orden y con las mismas palabras que `apps/web/lib/viaticos-pasos.ts` y `PasosViaticos.swift`. Sin Android: se prueba en
 * la JVM (`PasosViaticosRulesTest`).
 */
object PasosViaticosRules {
    enum class Paso(val titulo: String, val quien: String) {
        AUTORIZAR("Por aprobar", "Encargado de proyectos y luego Dirección"),
        DEPOSITAR("Por depositar", "Administración"),
        COMPROBAR("Por comprobar", "Quien gastó sube sus tickets"),
        REVISAR("Tickets por revisar", "Administración"),
        CERRADO("Cerrados", "Comprobados o rechazados"),
        ;

        val numero: Int get() = ordinal + 1
    }

    /** Quién mira: lo que decide si un paso le toca. */
    data class Quien(
        val id: Long? = null,
        val puedeAutorizar: Boolean = false,
        val puedeDepositar: Boolean = false,
        val revisaTickets: Boolean = false,
    )

    /** En qué pasos está. Normalmente uno; dos si faltan tickets y los que ya subió esperan revisión. */
    fun de(v: ViaticoDto): List<Paso> {
        val enRevision = (v.liquidacion?.ticketsEnRevision ?: 0) + (v.liquidacion?.ticketsSinConfirmar ?: 0) > 0
        return when (v.estatus) {
            "Rechazado", "Cancelado" -> listOf(Paso.CERRADO)
            "Aprobado" -> if (enRevision) listOf(Paso.DEPOSITAR, Paso.REVISAR) else listOf(Paso.DEPOSITAR)
            "Pagado" -> {
                val va = ViaticosBandejaRules.comprobacion(v)
                when {
                    va == "FALTA" -> if (enRevision) listOf(Paso.COMPROBAR, Paso.REVISAR) else listOf(Paso.COMPROBAR)
                    enRevision || va == "EN_REVISION" -> listOf(Paso.REVISAR)
                    else -> listOf(Paso.CERRADO)
                }
            }
            else -> listOf(Paso.AUTORIZAR)
        }
    }

    private fun esMio(v: ViaticoDto, quien: Quien) = quien.id != null && (v.usuario?.id ?: v.usuarioId) == quien.id

    /** Si en ese paso le toca a quien mira. Nadie revisa sus propios tickets. */
    fun teTocaEn(v: ViaticoDto, paso: Paso, quien: Quien): Boolean = paso in de(v) && when (paso) {
        // La API dice por viático si te toca (39e719eab); sin ese dato, el permiso general y «Pendiente».
        Paso.AUTORIZAR -> v.puedeDecidir?.aprobar ?: (quien.puedeAutorizar && v.estatus == "Pendiente")
        Paso.DEPOSITAR -> quien.puedeDepositar
        Paso.COMPROBAR -> esMio(v, quien)
        Paso.REVISAR -> quien.revisaTickets && !esMio(v, quien)
        Paso.CERRADO -> false
    }

    /** El dinero que se mueve en ese paso: lo pedido, lo que falta depositar, lo que falta comprobar, lo que espera revisión. */
    fun montoEn(v: ViaticoDto, paso: Paso): Double = when (paso) {
        Paso.AUTORIZAR -> v.montoSolicitado ?: 0.0
        Paso.DEPOSITAR -> v.porDepositar ?: v.montoVigente()
        Paso.COMPROBAR -> v.liquidacion?.faltaComprobar ?: v.montoVigente()
        Paso.REVISAR -> v.liquidacion?.enRevision ?: 0.0
        Paso.CERRADO -> if (v.estaPagado()) v.montoComprobado?.takeIf { it > 0 } ?: v.montoVigente() else 0.0
    }

    data class Resumen(val paso: Paso, val cuantos: Int, val centavos: Long, val teTocan: Int) {
        /** De quién es el paso o, si a quien mira le toca algo, cuántos. */
        val detalle: String
            get() = when (teTocan) {
                0 -> if (cuantos == 0) "Nada por ahora" else paso.quien
                1 -> "Te toca 1"
                else -> "Te tocan $teTocan"
            }
    }

    fun resumen(lista: List<ViaticoDto>, quien: Quien): List<Resumen> = Paso.entries.map { p ->
        val suyos = lista.filter { p in de(it) }
        Resumen(
            paso = p,
            cuantos = suyos.size,
            centavos = suyos.sumOf { (montoEn(it, p) * 100).roundToLong() },
            teTocan = suyos.count { teTocaEn(it, p, quien) },
        )
    }

    /**
     * Solo los pasos con algo (o el que se está viendo): cinco renglones en cero empujaban lo propio fuera de la pantalla.
     * A quien deposita ([deposita]) su paso se le dice aunque esté en cero: sin él no sabía si no había nada o si no se cargó.
     */
    fun visibles(resumen: List<Resumen>, elegido: Paso?, deposita: Boolean = false): List<Resumen> =
        resumen.filter { it.cuantos > 0 || it.paso == elegido || (deposita && it.paso == Paso.DEPOSITAR) }

    /** Con qué paso abre la pantalla: el primero que espera a quien mira; si nada espera, todos. */
    fun inicial(resumen: List<Resumen>): Paso? = resumen.firstOrNull { it.teTocan > 0 }?.paso

    /** Si la pantalla abre en «Solicitudes»: algo de los demás le espera a quien mira, o lo suyo está vacío y lo de su gente no. */
    fun abreEnSolicitudes(mios: List<ViaticoDto>, delEquipo: List<ViaticoDto>, quien: Quien): Boolean =
        algoLeEspera(delEquipo, quien) || (mios.isEmpty() && delEquipo.isNotEmpty())

    /** Contabilidad no pide ni recibe solicitudes: sin nada propio ni tickets por revisar, lo suyo es el reporte y no «Míos» vacío. */
    fun abreEnReporte(mios: List<ViaticoDto>, delEquipo: List<ViaticoDto>, ticketsPorRevisar: Int): Boolean =
        mios.isEmpty() && delEquipo.isEmpty() && ticketsPorRevisar == 0

    /** Algo de los demás espera a quien mira. */
    fun algoLeEspera(delEquipo: List<ViaticoDto>, quien: Quien): Boolean = inicial(resumen(delEquipo, quien)) != null

    /** Los de un paso (todos sin paso), primero los que le tocan a quien mira. */
    fun enPaso(lista: List<ViaticoDto>, paso: Paso?, quien: Quien): List<ViaticoDto> =
        if (paso == null) lista else lista.filter { paso in de(it) }.sortedByDescending { teTocaEn(it, paso, quien) }

    /** Estados que repiten el nombre del paso: «Por autorizar · Por aprobar» decía lo mismo dos veces. */
    val YA_LO_DICE_EL_PASO = setOf("Por aprobar", "Por depositar", "Falta comprobar")

    /** «Por comprobar»: en qué va un viático. Sin «Paso 3 de 5», que no casaba con los pasos dibujados en su detalle. */
    fun enQueVa(v: ViaticoDto): String = de(v).first().let { if (it == Paso.CERRADO) "Cerrado" else it.titulo }

    /** Un color por paso, el mismo en la lista y en el detalle: «Por comprobar» salía ámbar en una y verde en el otro. */
    fun tono(v: ViaticoDto, cerrado: mx.nexara.mobile.nativeapp.ui.enterprise.NxTone): mx.nexara.mobile.nativeapp.ui.enterprise.NxTone = when (de(v).first()) {
        Paso.AUTORIZAR, Paso.COMPROBAR, Paso.REVISAR -> mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning
        Paso.DEPOSITAR -> mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Info
        Paso.CERRADO -> cerrado
    }

    /** A qué se carga, con su nombre: lo manda resuelto la API nueva; con una anterior, el proyecto o la actividad. */
    fun cargo(v: ViaticoDto): String =
        listOf(v.cargo?.nombre, v.project?.name, v.actividad?.anNumber).firstNotNullOfOrNull { it?.trim()?.ifEmpty { null } } ?: "Operativo"

    fun vacio(paso: Paso?): String = when (paso) {
        null -> "Tu equipo no tiene viáticos."
        Paso.AUTORIZAR -> "Nada espera autorización."
        Paso.DEPOSITAR -> "Nada por depositar."
        Paso.COMPROBAR -> "Todos ya subieron sus tickets."
        Paso.REVISAR -> "No hay tickets por revisar."
        Paso.CERRADO -> "Todavía no hay viáticos cerrados."
    }

    /** Lo comprobado este mes y los pasajes que apuntaron los traslados de hoy, en una línea; `null` si no hay nada. */
    fun pie(lista: List<ViaticoDto>, hoy: LocalDate): String? {
        val c = ViaticosBandejaRules.cifras(lista, hoy)
        fun pesos(n: Double) = Dinero.pesos((n * 100).roundToLong())
        return listOfNotNull(
            "Comprobado en ${c.mes}: ${pesos(c.comprobadoMes)}".takeIf { c.comprobadoMes > 0 },
            "Pasajes de traslados hoy: ${pesos(c.pasajesHoy)}".takeIf { c.trasladosHoy > 0 },
        ).joinToString(" · ").ifEmpty { null }
    }
}
