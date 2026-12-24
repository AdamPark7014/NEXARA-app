package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.DayOfWeek
import java.time.LocalDate

/**
 * Programar una etapa del proyecto desde el teléfono: una actividad por día de trabajo, con quien la lleva. Mismas cuentas que
 * la web (`ProgramarActividades.tsx`) y que la API (`proyecto-programacion-dias.ts`), que es la que decide.
 *
 * Sin Android: se prueba en la JVM. Espejo: `ProgramarProyectoReglas.swift`.
 */
object ProgramarProyectoRules {
    /** El tope por vez de la API. */
    const val TOPE = 200

    data class Forma(
        val hitoId: Long,
        val inicio: String,
        val fin: String,
        val persona: Long?,
        val apoyo: List<Long> = emptyList(),
        val porSitio: Boolean = false,
    )

    private fun dia(texto: String): LocalDate? = runCatching { LocalDate.parse(texto.trim().take(10)) }.getOrNull()

    /** Lunes a viernes; si la etapa cae entera en fin de semana, sus días de calendario. */
    fun dias(inicio: String, fin: String): List<LocalDate> {
        val desde = dia(inicio) ?: return emptyList()
        val hasta = dia(fin) ?: return emptyList()
        if (hasta < desde) return emptyList()
        val todos = generateSequence(desde) { it.plusDays(1) }.takeWhile { it <= hasta }.take(800).toList()
        return todos.filter { it.dayOfWeek != DayOfWeek.SATURDAY && it.dayOfWeek != DayOfWeek.SUNDAY }.ifEmpty { todos.take(400) }
    }

    /** Cuántas actividades se van a crear: los días que ya pasaron no se crean. */
    fun porCrear(f: Forma, hoy: LocalDate, sitios: Int?): Int =
        dias(f.inicio, f.fin).count { it >= hoy } * (if (f.porSitio) (sitios ?: 1).coerceAtLeast(1) else 1)

    fun yaPasaron(f: Forma, hoy: LocalDate): Int = dias(f.inicio, f.fin).count { it < hoy }

    /** Lo que falta para poder crear; null = listo. */
    fun falta(f: Forma, hoy: LocalDate, sitios: Int?): String? {
        val desde = dia(f.inicio)
        val hasta = dia(f.fin)
        val total = porCrear(f, hoy, sitios)
        return when {
            desde == null || hasta == null -> "Pon el primer y el último día."
            hasta < desde -> "El último día no puede ser antes del primero."
            f.persona == null -> "Elige quién la lleva."
            total == 0 -> "Todos esos días ya pasaron: mueve las fechas."
            total > TOPE -> "Serían $total actividades y el tope por vez es $TOPE. Prográmala por partes."
            else -> null
        }
    }

    /** Lo que conviene revisar, sin estorbar. */
    fun avisos(f: Forma, hoy: LocalDate, inicioProyecto: String?, finProyecto: String?): List<String> = buildList {
        val desde = dia(f.inicio) ?: return@buildList
        val hasta = dia(f.fin) ?: return@buildList
        val pasados = yaPasaron(f, hoy)
        if (pasados > 0) add(if (pasados == 1) "1 día ya pasó y no se crea." else "$pasados días ya pasaron y no se crean.")
        finProyecto?.let(::dia)?.let { if (hasta > it) add("Termina después del fin planeado del proyecto.") }
        inicioProyecto?.let(::dia)?.let { if (desde < it) add("Empieza antes del inicio planeado del proyecto.") }
    }

    fun cuerpo(f: Forma): Map<String, Any?> = mapOf(
        "porSitio" to f.porSitio,
        "etapas" to listOf(
            buildMap<String, Any> {
                put("hitoId", f.hitoId)
                put("inicio", f.inicio.take(10))
                put("fin", f.fin.take(10))
                put("responsableId", f.persona ?: 0L)
                val apoyo = f.apoyo.filter { it != f.persona }.distinct()
                if (apoyo.isNotEmpty()) put("apoyoIds", apoyo)
            },
        ),
    )

    /** Qué pasó, en una o varias frases: lo creado y lo que quedó pendiente. */
    fun resultado(creadas: Int, yaEstaban: Boolean, fallidas: Int, apoyosFallidos: Int): String = buildList {
        add(
            when (creadas) {
                0 -> "No se creó ninguna actividad nueva."
                1 -> "Se creó 1 actividad de un día."
                else -> "Se crearon $creadas actividades de un día."
            },
        )
        if (yaEstaban) add("Los días que ya estaban programados no se repitieron.")
        if (fallidas > 0) {
            add(
                (if (fallidas == 1) "1 día no se pudo crear" else "$fallidas días no se pudieron crear") +
                    ": vuelve a programar la etapa con las mismas fechas y solo se crea lo que falta.",
            )
        }
        if (apoyosFallidos > 0) add("Faltó sumar apoyo en alguna: súmalo desde la actividad.")
    }.joinToString(" ")

    fun boton(total: Int): String = if (total == 1) "Crear 1 actividad" else "Crear $total actividades"
}
