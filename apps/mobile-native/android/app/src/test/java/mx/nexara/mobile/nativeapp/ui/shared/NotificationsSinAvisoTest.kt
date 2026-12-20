package mx.nexara.mobile.nativeapp.ui.shared

import mx.nexara.mobile.nativeapp.data.api.NotificationRowDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: al borrar un aviso (deslizándolo) sale en el acto y el contador de no leídos baja bien. */
class NotificationsSinAvisoTest {
    private val filas = listOf(
        NotificationRowDto(id = 1, isRead = false),
        NotificationRowDto(id = 2, isRead = true),
        NotificationRowDto(id = 3, isRead = null),
    )

    @Test
    fun borrarUnoNoLeidoBajaElContador() {
        val (resto, cuenta) = NotificationSeen.sinAviso(filas, unreadCount = 2, id = 1)
        assertEquals(listOf(2L, 3L), resto.map { it.id })
        assertEquals(1, cuenta)
    }

    @Test
    fun borrarUnoLeidoNoTocaElContador() {
        val (resto, cuenta) = NotificationSeen.sinAviso(filas, unreadCount = 2, id = 2)
        assertEquals(listOf(1L, 3L), resto.map { it.id })
        assertEquals(2, cuenta)
    }

    @Test
    fun elContadorNuncaQuedaEnNegativo() {
        val (_, cuenta) = NotificationSeen.sinAviso(filas, unreadCount = 0, id = 3)
        assertEquals(0, cuenta)
    }

    @Test
    fun unIdQueYaNoEstaNoCambiaNada() {
        val (resto, cuenta) = NotificationSeen.sinAviso(filas, unreadCount = 2, id = 99)
        assertSame(filas, resto)
        assertEquals(2, cuenta)
    }
}
