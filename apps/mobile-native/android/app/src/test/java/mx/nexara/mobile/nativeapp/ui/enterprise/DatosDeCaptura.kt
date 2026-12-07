package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit

/**
 * El mundo de ejemplo de TODAS las capturas de la dirección v2 (`CapturasV2Test`, `CapturasVehiculosGuiadaTest`, `CapturasAsistenciaTest`): una sola mañana,
 * una sola empresa y las mismas personas, montos y folios en cada pantalla. Si una cifra sale en dos pantallas, sale de aquí.
 *
 * - **Cuándo:** viernes 4 de diciembre de 2026, 09:41 en México. [fijarReloj] congela el reloj de la interfaz ([NxReloj]) en ese instante: «hace 3 h»,
 *   «Vence en 2 días» o «Entrada 08:52 · 49 min» no dependen de la hora de la máquina que corre las capturas.
 * - **Quién:** Valeria Montes Rivera (directora, ve aprobaciones y dinero), Diego Ramírez Soto (técnico, entró a las 08:52 y lleva la actividad AN-0156 en
 *   Clínica Santa Elena), Mariana López (ventas), Rodrigo Palacios (ingeniería, también en Santa Elena), Andrea Salgado (dirección comercial), Iván Torres
 *   (almacén), Joel Hernández Ruiz y Brenda López (técnicos).
 * - **Qué cuadra:** 6 aprobaciones esperan = 5 solicitudes + 1 evidencia; «Por cerrar $297,133.00» = las dos cotizaciones enviadas; «Cotización 10» = NEX-0010 de
 *   Clínica Santa Elena (borrador, $51,063.20); Actividades 3 = la que corre y las 2 de «Lo que sigue hoy»; la caja del director = sus dos cuentas.
 */
internal object DatosDeCaptura {
    val ZONA: ZoneId = ZoneId.of("America/Mexico_City")

    /** Las 09:41 de la mañana que cuentan las capturas. */
    val AHORA: Instant = ZonedDateTime.of(2026, 12, 4, 9, 41, 0, 0, ZONA).toInstant()
    val HOY: LocalDate = LocalDate.of(2026, 12, 4)

    // Personas (el nombre completo se escribe igual en todas partes).
    const val VALERIA = "Valeria Montes Rivera"
    const val DIEGO = "Diego Ramírez Soto"
    const val MARIANA = "Mariana López"
    const val RODRIGO = "Rodrigo Palacios"
    const val ANDREA = "Andrea Salgado"
    const val IVAN = "Iván Torres"
    const val JOEL = "Joel Hernández Ruiz"
    const val BRENDA = "Brenda López"

    /**
     * La foto de cada persona del mundo de ejemplo: retratos FICTICIOS (generados, nadie real) en `src/test/resources/caras/`, como `data:` para que el
     * avatar los pinte sin red. Así las capturas enseñan lo que ve la gente cuando su equipo tiene foto (la API ya la manda en chat, asistencia, actividades
     * y perfil). Brenda y Joel se quedan sin foto a propósito: también se ve el caso de las iniciales sobre su color.
     */
    private val caraDe = mapOf(
        VALERIA to 1, DIEGO to 2, MARIANA to 3, RODRIGO to 4, ANDREA to 5, IVAN to 6, "Sofía Navarro Cruz" to 9,
    )
    private val cacheFotos = mutableMapOf<String, String?>()

    fun foto(nombre: String?): String? {
        val n = caraDe[nombre?.trim()] ?: return null
        val ruta = "caras/cara-%02d.jpg".format(n)
        return cacheFotos.getOrPut(ruta) {
            DatosDeCaptura::class.java.classLoader?.getResourceAsStream(ruta)?.use { it.readBytes() }
                ?.let { "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(it) }
        }
    }

    // La actividad que Diego tiene en curso y el cliente donde está.
    const val ACTIVIDAD_EN_CURSO = "Cableado de nodos, planta baja"
    const val CLIENTE_SANTA_ELENA = "Clínica Santa Elena"

    /** Hace [minutos] minutos, contando desde las 09:41. */
    fun hace(minutos: Long): Instant = AHORA.minus(minutos, ChronoUnit.MINUTES)

    /** Hoy a las [h]:[m] de México como texto ISO (UTC). */
    fun hoyA(h: Int, m: Int): String = HOY.atTime(h, m).atZone(ZONA).toInstant().toString()

    /** Congela el reloj de la interfaz; se llama antes de pintar y [restaurarReloj] al terminar. */
    fun fijarReloj() = NxReloj.fijar(AHORA, ZONA)

    fun restaurarReloj() = NxReloj.restaurar()
}
