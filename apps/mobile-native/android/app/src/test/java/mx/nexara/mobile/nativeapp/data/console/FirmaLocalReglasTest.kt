package mx.nexara.mobile.nativeapp.data.console

import java.time.ZoneId
import java.time.ZonedDateTime
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.WfInstanciaDto
import mx.nexara.mobile.nativeapp.data.api.WfPersonaDto
import mx.nexara.mobile.nativeapp.data.console.FirmaLocalReglas.Decision
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Tu firma» se cuenta con lo que el teléfono sabe de sí mismo: cada decisión confirmada por el servidor, a quién se destrababa y cuánto llevaba
 * esperando. Aquí se prueba la cuenta (siete días en hora de México, personas distintas, promedio y máximo) y que una línea mala guardada no
 * rompa nada.
 */
class FirmaLocalReglasTest {
    private val mx = ZoneId.of("America/Mexico_City")
    private fun ms(dia: Int, hora: Int, mes: Int = 12) = ZonedDateTime.of(2026, mes, dia, hora, 0, 0, 0, mx).toInstant().toEpochMilli()

    /** Viernes 4 de diciembre, 09:41 de México. */
    private val ahora = ZonedDateTime.of(2026, 12, 4, 9, 41, 0, 0, mx).toInstant().toEpochMilli()

    private fun d(dia: Int, hora: Int, aprobada: Boolean = true, persona: Long? = 5, espera: Long? = 20, mes: Int = 12) = Decision(ms(dia, hora, mes), aprobada, persona, espera)

    @Test fun `sin decisiones no hay resumen y no se inventa uno`() {
        assertNull(FirmaLocalReglas.resumen(emptyList(), ahora))
    }

    @Test fun `cuenta aprobadas y rechazadas de los ultimos siete dias`() {
        val r = FirmaLocalReglas.resumen(
            listOf(d(4, 8), d(3, 17), d(2, 9, aprobada = false), d(28, 10, mes = 11), d(27, 10, mes = 11)),
            ahora,
        )!!
        // El 4, 3 y 2 de dic y el 28 de nov caen en la ventana (28-nov…4-dic); el 27 de nov ya no.
        assertEquals(4, r.total)
        assertEquals(3, r.aprobadas)
        assertEquals(1, r.rechazadas)
    }

    @Test fun `el dia de hoy cuenta aunque sea de madrugada y lo de manana no`() {
        val r = FirmaLocalReglas.resumen(listOf(d(4, 0), d(5, 1)), ahora)!!
        assertEquals(1, r.total)
    }

    @Test fun `destrabar cuenta personas distintas solo en lo aprobado`() {
        val r = FirmaLocalReglas.resumen(
            listOf(d(4, 8, persona = 5), d(4, 9, persona = 5), d(3, 9, persona = 6), d(3, 10, aprobada = false, persona = 7), d(2, 9, persona = null)),
            ahora,
        )!!
        assertEquals(2, r.personas)
    }

    @Test fun `promedio y maximo de la espera salen de lo que se supo`() {
        val r = FirmaLocalReglas.resumen(
            listOf(d(4, 8, espera = 10), d(3, 8, espera = 30), d(2, 8, espera = 125), d(1, 8, espera = null)),
            ahora,
        )!!
        assertEquals(55, r.minutosPromedio) // (10 + 30 + 125) / 3 = 55
        assertEquals(3, r.maxEsperaHoras) // 125 min = 2 h 5 min → se redondea hacia arriba
    }

    @Test fun `si ninguna espera se supo no se dice un promedio`() {
        val r = FirmaLocalReglas.resumen(listOf(d(4, 8, espera = null)), ahora)!!
        assertNull(r.minutosPromedio)
        assertNull(r.maxEsperaHoras)
    }

    @Test fun `una espera de segundos es de una hora y no de cero`() {
        assertEquals(1, FirmaLocalReglas.resumen(listOf(d(4, 8, espera = 0)), ahora)!!.maxEsperaHoras)
    }

    // ── Registro ────────────────────────────────────────────────────────────

    private fun pendiente(id: Long, creada: String, quien: Long?) = AprobacionPendienteDto(
        id = id, createdAt = creada, instance = WfInstanciaDto(id = id * 10, startedBy = quien?.let { WfPersonaDto(id = it, nombre = "X") }),
    )

    @Test fun `la decision toma de la bandeja a quien se destrababa y cuanto llevaba esperando`() {
        val p = FirmaLocalReglas.dePendiente(pendiente(7, "2026-12-04T15:00:00.000Z", 5))
        assertEquals(5L, p.personaId)
        val ahoraMs = java.time.Instant.parse("2026-12-04T15:42:30.000Z").toEpochMilli()
        val dec = FirmaLocalReglas.decision(aprobada = true, ahoraMs = ahoraMs, pendiente = p)
        assertEquals(42L, dec.minutosEspera)
        assertEquals(5L, dec.personaId)
        assertTrue(dec.aprobada)
    }

    @Test fun `sin datos de la bandeja la decision se anota igual, sin espera ni persona`() {
        val dec = FirmaLocalReglas.decision(aprobada = false, ahoraMs = ahora, pendiente = null)
        assertNull(dec.minutosEspera)
        assertNull(dec.personaId)
        assertEquals(false, dec.aprobada)
        // Una fecha rota o de «el futuro» tampoco da una espera negativa.
        assertNull(FirmaLocalReglas.dePendiente(pendiente(1, "no es fecha", null)).creadaMs)
        assertEquals(0L, FirmaLocalReglas.decision(true, 1_000L, FirmaLocalReglas.DePendiente(null, 5_000_000L)).minutosEspera)
    }

    @Test fun `una decision se guarda y se lee igual, y una linea mala se descarta`() {
        val original = Decision(ahora, aprobada = true, personaId = 5, minutosEspera = 12)
        assertEquals(original, FirmaLocalReglas.deLinea(FirmaLocalReglas.aLinea(original)))
        val sinDatos = Decision(ahora, aprobada = false, personaId = null, minutosEspera = null)
        assertEquals(sinDatos, FirmaLocalReglas.deLinea(FirmaLocalReglas.aLinea(sinDatos)))
        assertNull(FirmaLocalReglas.deLinea("basura"))
        assertNull(FirmaLocalReglas.deLinea("123|Z|1|1"))
        assertNull(FirmaLocalReglas.deLinea("x|A|1|1"))
        assertNotNull(FirmaLocalReglas.deLinea("123|A"))
    }
}
