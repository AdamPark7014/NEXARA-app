package mx.nexara.mobile.nativeapp.ui.console.herramientas

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.ParaQuePrestamoDto
import mx.nexara.mobile.nativeapp.data.api.PoseedorDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto

/**
 * Seguir lo que anda fuera: quién trae cada pieza y hasta cuándo, mover la fecha y avisarle a quien va tarde.
 * Los textos son los de la web (`lib/herramientas-api.ts`, `lib/almacen-resumen-api.ts`); gemelo:
 * `SeguimientoHerramientas.swift`. Sin Android: se prueba en la JVM.
 */
object SeguimientoHerramientas {
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «hoy», «ayer», «mañana», «lun 14» en la semana, o «14 ene». */
    fun diaCercano(dia: LocalDate, hoy: LocalDate): String {
        val dias = ChronoUnit.DAYS.between(hoy, dia)
        return when {
            dias == 0L -> "hoy"
            dias == -1L -> "ayer"
            dias == 1L -> "mañana"
            dias in -6L..6L -> "${DIAS[dia.dayOfWeek.value - 1]} ${dia.dayOfMonth}"
            else -> "${dia.dayOfMonth} ${MESES[dia.monthValue - 1]}"
        }
    }

    /** El mismo día dentro de una frase: «hoy», «mañana» o «el mar 22». */
    fun elDia(dia: LocalDate, hoy: LocalDate): String =
        diaCercano(dia, hoy).let { if (it.contains(' ')) "el $it" else it }

    fun diasTarde(dias: Int): String = if (dias == 1) "1 día tarde" else "$dias días tarde"

    /** «Proyecto: Migración CCTV», «Operativo». `null` = préstamo suelto. */
    fun paraQue(para: ParaQuePrestamoDto?): String? {
        val tipo = when (para?.tipo?.trim()?.uppercase()) {
            "PROYECTO" -> "Proyecto"
            "SERVICIO" -> "Servicio"
            "OPERATIVO" -> "Operativo"
            "ACTIVIDAD" -> "Actividad"
            else -> return null
        }
        val nombre = para.nombre?.trim()?.ifEmpty { null } ?: return tipo
        return "$tipo: $nombre"
    }

    /** Quién la trae y cuándo vuelve, en una línea. `null` si nadie la tiene (o el servidor no lo dice). */
    fun quienLaTrae(poseedor: PoseedorDto?, hoy: LocalDate): String? {
        val nombre = poseedor?.persona?.nombre?.trim()?.ifEmpty { null } ?: return null
        val vuelve = HerramientasRules.fecha(poseedor.vuelve)
        val tarde = poseedor.tarde ?: 0
        return when (poseedor.tipo?.trim()?.uppercase()) {
            "KIT" -> "En el kit de $nombre"
            "APARTADA" -> "Reservada para $nombre"
            "PRESTAMO" -> when {
                tarde > 0 -> "La trae $nombre · ${diasTarde(tarde)}"
                vuelve != null -> "La trae $nombre · vuelve ${elDia(vuelve, hoy)}"
                else -> "La trae $nombre"
            }
            else -> null
        }
    }

    /** Nadie se aprueba ni se mueve lo suyo: a quien administra se lo hace dirección. */
    fun esMio(prestamo: PrestamoHerramientaDto, miId: Long?): Boolean = miId != null && prestamo.usuarioId == miId

    /** El servidor solo mueve la fecha de lo que sigue vivo. */
    fun puedeMoverFecha(prestamo: PrestamoHerramientaDto, miId: Long?): Boolean =
        HerramientasRules.estaAbierto(prestamo) && !esMio(prestamo, miId)

    /** «Avisarle» es para lo que ya anda fuera y no volvió a tiempo. */
    fun puedeAvisar(prestamo: PrestamoHerramientaDto, miId: Long?, hoy: LocalDate): Boolean =
        prestamo.status?.trim()?.uppercase() == "IN_USE" && HerramientasRules.estaVencido(prestamo, hoy) && !esMio(prestamo, miId)

    /** El servidor acepta un recordatorio por hora. */
    fun yaSeLeAviso(avisadoEl: String?, ahora: Instant): Boolean {
        val momento = HerramientasRules.instante(avisadoEl) ?: return false
        return Duration.between(momento, ahora) < Duration.ofHours(1)
    }

    /** La devolución no puede quedar antes de hoy ni antes del día en que empieza el préstamo. */
    fun primerDia(prestamo: PrestamoHerramientaDto, hoy: LocalDate): LocalDate =
        HerramientasRules.fecha(prestamo.startDate)?.takeIf { it.isAfter(hoy) } ?: hoy

    /** Los plazos de un toque: dos días más es lo de todos los días. Se cuentan desde la fecha vigente, o desde hoy si ya pasó. */
    fun atajos(prestamo: PrestamoHerramientaDto, hoy: LocalDate): List<Pair<String, LocalDate>> {
        val primero = primerDia(prestamo, hoy)
        val base = HerramientasRules.fecha(prestamo.expectedReturnDate)?.takeIf { !it.isBefore(primero) } ?: primero
        return listOf(2L, 7L, 15L).map { "$it días más" to base.plusDays(it) }
    }

    /** Qué le falta a la fecha nueva; `null` si ya se puede guardar. */
    fun fallaDeFecha(dia: LocalDate?, prestamo: PrestamoHerramientaDto, hoy: LocalDate): String? = when {
        dia == null -> "Elige qué día la devuelve."
        dia.isBefore(hoy) -> "Elige hoy o un día que venga."
        dia.isBefore(primerDia(prestamo, hoy)) -> "No puede ser antes del día en que empieza el préstamo."
        dia == HerramientasRules.fecha(prestamo.expectedReturnDate) -> "Es la fecha que ya tiene."
        else -> null
    }

    fun avisoDeFecha(prestamo: PrestamoHerramientaDto, dia: LocalDate, hoy: LocalDate): String =
        "${HerramientasRules.tituloPrestamo(prestamo)}: ahora se devuelve ${elDia(dia, hoy)}. Se le avisó a ${primerNombre(prestamo)}."

    fun primerNombre(prestamo: PrestamoHerramientaDto): String =
        prestamo.usuario?.nombre?.trim()?.split(Regex("\\s+"))?.firstOrNull()?.ifEmpty { null } ?: "la persona"
}
