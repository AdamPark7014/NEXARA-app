package mx.nexara.mobile.nativeapp.ui.chat

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Capataz 03-12-2026: la hora de la fila en 24 h y sin «05/10»; el tipo de conversación una sola vez. */
class ChatFormatoTest {

    // 2026-12-04 16:42 hora de México (UTC-6) = 22:42 UTC.
    private val ahora = Instant.parse("2026-12-04T22:42:00Z")

    @Test
    fun hoyEnLaFilaEsLaHoraEn24Horas() {
        // 19:24 México = 01:24 UTC del día siguiente.
        assertEquals("19:24", ChatFormato.fila(Instant.parse("2026-12-05T01:24:00Z"), Instant.parse("2026-12-05T03:00:00Z")))
        assertEquals("09:05", ChatFormato.fila(Instant.parse("2026-12-04T15:05:00Z"), ahora))
    }

    @Test
    fun ayerOtroDiaDelAnioYOtroAnioSeEscribenSinBarras() {
        assertEquals("Ayer", ChatFormato.fila(Instant.parse("2026-12-03T20:00:00Z"), ahora))
        assertEquals("5 oct", ChatFormato.fila(Instant.parse("2026-10-05T19:24:00Z"), ahora))
        assertEquals("5 oct 2025", ChatFormato.fila(Instant.parse("2025-10-05T19:24:00Z"), ahora))
        listOf("2026-10-05T19:24:00Z", "2025-10-05T19:24:00Z", "2026-12-04T15:05:00Z").forEach {
            val texto = ChatFormato.fila(Instant.parse(it), ahora)
            assertFalse("«$texto» no debe llevar barras", texto.contains("/"))
            assertFalse("«$texto» no debe llevar a. m./p. m.", texto.contains("m."))
        }
    }

    @Test
    fun elDiaSeCuentaEnHoraDeMexicoNoEnUtc() {
        // 03:30 UTC del 5 de diciembre todavía es 21:30 del 4 en México.
        assertEquals("21:30", ChatFormato.fila(Instant.parse("2026-12-05T03:30:00Z"), Instant.parse("2026-12-05T04:00:00Z")))
        assertEquals("Hoy", ChatFormato.etiquetaDia(Instant.parse("2026-12-05T03:30:00Z"), Instant.parse("2026-12-05T04:00:00Z")))
    }

    @Test
    fun elSeparadorDeDiaDiceHoyAyerOLaFechaLarga() {
        assertEquals("Hoy", ChatFormato.etiquetaDia(Instant.parse("2026-12-04T15:00:00Z"), ahora))
        assertEquals("Ayer", ChatFormato.etiquetaDia(Instant.parse("2026-12-03T15:00:00Z"), ahora))
        assertEquals("Lunes 30 de noviembre", ChatFormato.etiquetaDia(Instant.parse("2026-11-30T15:00:00Z"), ahora))
        assertEquals("Domingo 5 de octubre de 2025", ChatFormato.etiquetaDia(Instant.parse("2025-10-05T15:00:00Z"), ahora))
    }

    @Test
    fun elTipoNoSeRepiteEnLaConversacionDirecta() {
        // El API manda de tema «Mensaje directo» en los directos: antes salía «Mensaje directo · Mensaje directo».
        assertNull(ChatFormato.detalleCanal("DIRECT", "Mensaje directo"))
        assertNull(ChatFormato.detalleCanal("DIRECT", " mensaje directo "))
        assertNull(ChatFormato.detalleCanal("PUBLIC", "  "))
        assertNull(ChatFormato.detalleCanal("PRIVATE", null))
        assertEquals("Coordinación del trabajo en campo", ChatFormato.detalleCanal("PUBLIC", " Coordinación del trabajo en campo "))
        // El puesto de la persona sí se dice, si el API lo manda de tema.
        assertEquals("Ingeniero de Campo", ChatFormato.detalleCanal("DIRECT", "Ingeniero de Campo"))
    }

    @Test
    fun laCabeceraDiceElTipoUnaSolaVez() {
        assertEquals(
            "Mensaje directo",
            ChatFormato.subtituloCabecera("DIRECT", "Mensaje directo", miembros = 2, silenciado = false, soloLectura = false),
        )
        assertEquals(
            "Canal público · Avisos importantes del equipo · 12 miembros",
            ChatFormato.subtituloCabecera("PUBLIC", "Avisos importantes del equipo", 12, silenciado = false, soloLectura = false),
        )
        assertEquals(
            "Canal privado · 1 miembro · silenciado · solo lectura",
            ChatFormato.subtituloCabecera("PRIVATE", null, 1, silenciado = true, soloLectura = true),
        )
        assertTrue(!ChatFormato.subtituloCabecera("DIRECT", "Mensaje directo", 2, false, false).contains("·"))
    }

    @Test
    fun laConcordanciaDeMiembros() {
        assertEquals("1 miembro", ChatFormato.cuantosMiembros(1))
        assertEquals("2 miembros", ChatFormato.cuantosMiembros(2))
    }
}
