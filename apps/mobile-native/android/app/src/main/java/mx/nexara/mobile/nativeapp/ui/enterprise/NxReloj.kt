package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * El reloj de la interfaz: lo que la pantalla llama «ahora» y «hoy».
 *
 * En la app es el del teléfono (igual que `Instant.now()` y `LocalDate.now()`), pero las pantallas ya no lo leen de la máquina directamente:
 * las capturas de la JVM lo fijan en la mañana que cuentan (viernes 4 de diciembre, 09:41 de México) para que «Entrada 08:52 · 49 min», «hace 3 h» y
 * «Vence en 2 días» cuadren entre pantallas y no dependan de la hora en que corre la prueba. [fijar] solo lo llaman las pruebas.
 */
object NxReloj {
    @Volatile
    private var reloj: Clock = Clock.systemDefaultZone()

    /** Ahora, como instante. */
    fun ahora(): Instant = Instant.now(reloj)

    /** Ahora, en milisegundos desde 1970 (para los cronómetros que se actualizan cada segundo). */
    fun ahoraMs(): Long = reloj.millis()

    /** Hoy, en la zona del reloj (la del teléfono en la app). */
    fun hoy(): LocalDate = LocalDate.now(reloj)

    /** Hoy en [zona] (por ejemplo la de México, que es la de la operación). */
    fun hoyEn(zona: ZoneId): LocalDate = LocalDate.now(reloj.withZone(zona))

    /** Solo pruebas y capturas: congela el reloj en [instante] y lo lee en [zona]. */
    fun fijar(instante: Instant, zona: ZoneId = NxFormat.ZONA_MEXICO) {
        reloj = Clock.fixed(instante, zona)
    }

    /** Solo pruebas y capturas: vuelve al reloj del teléfono. */
    fun restaurar() {
        reloj = Clock.systemDefaultZone()
    }
}
