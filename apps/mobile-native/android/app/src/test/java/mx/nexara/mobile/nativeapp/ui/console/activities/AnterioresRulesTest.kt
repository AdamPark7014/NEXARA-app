package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.MyActivitiesAnterioresDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 2 de «funciones que faltan» (20-12-2026): «Anteriores», lo ya terminado por rango y de 20 en 20. */
class AnterioresRulesTest {
    private val hoy = LocalDate.of(2026, 12, 20)

    private fun item(id: Long) = MyActivityItemDto(id = id, titulo = "A$id")

    private fun pagina(n: Int, de: Int, total: Int, vararg ids: Long) =
        MyActivitiesAnterioresDto(from = "2026-11-21", to = "2026-12-20", page = n, limit = 20, total = total, totalPages = de, data = ids.map(::item))

    @Test
    fun elRangoPorOmisionSonTreintaDiasContandoHoy() {
        assertEquals(AnterioresRules.Rango.MES, AnterioresRules.POR_OMISION)
        // Igual que el servidor: to = hoy, from = to − 29.
        assertEquals("2026-11-21" to "2026-12-20", AnterioresRules.fechas(hoy, AnterioresRules.POR_OMISION))
        assertEquals("2026-12-14" to "2026-12-20", AnterioresRules.fechas(hoy, AnterioresRules.Rango.SEMANA))
        assertEquals("2026-09-22" to "2026-12-20", AnterioresRules.fechas(hoy, AnterioresRules.Rango.TRIMESTRE))
    }

    @Test
    fun losAtajosNuncaPasanElTopeDelServidor() {
        AnterioresRules.Rango.entries.forEach {
            assertTrue(it.name, AnterioresRules.rangoValido(AnterioresRules.desde(hoy, it), hoy))
        }
        assertFalse("from después de to", AnterioresRules.rangoValido(hoy, hoy.minusDays(1)))
        assertTrue("un solo día", AnterioresRules.rangoValido(hoy, hoy))
        assertTrue(AnterioresRules.rangoValido(hoy.minusDays(365), hoy))
        assertFalse("367 días", AnterioresRules.rangoValido(hoy.minusDays(366), hoy))
    }

    @Test
    fun laEtiquetaDelRangoSeLeeEnEspanol() {
        assertEquals("del 21 nov al 20 dic", AnterioresRules.etiquetaRango("2026-11-21", "2026-12-20", hoy))
        assertEquals("del 22 dic 2025 al 20 dic 2026", AnterioresRules.etiquetaRango("2025-12-22", "2026-12-20", hoy))
        assertEquals("20 dic", AnterioresRules.etiquetaRango("2026-12-20", "2026-12-20", hoy))
        assertNull(AnterioresRules.etiquetaRango(null, "2026-12-20", hoy))
        assertNull(AnterioresRules.etiquetaRango("ayer", "2026-12-20", hoy))
        assertEquals("del 21 nov al 20 dic", AnterioresRules.etiquetaRango("2026-11-21T00:00:00.000Z", "2026-12-20T23:59:59Z", hoy))
    }

    @Test
    fun laPrimeraPaginaReemplazaYLasSiguientesSeSuman() {
        val uno = AnterioresRules.sumar(AnterioresRules.Pagina(), pagina(1, 3, 45, 1, 2, 3))
        assertEquals(listOf(1L, 2L, 3L), uno.items.map { it.id })
        assertTrue(uno.hayMas)
        assertEquals(2, uno.siguiente)
        assertEquals(45, uno.total)

        val dos = AnterioresRules.sumar(uno, pagina(2, 3, 45, 4, 5))
        assertEquals(listOf(1L, 2L, 3L, 4L, 5L), dos.items.map { it.id })
        assertEquals(3, dos.siguiente)

        val tres = AnterioresRules.sumar(dos, pagina(3, 3, 45, 6))
        assertFalse("era la última", tres.hayMas)
        assertEquals(6, tres.items.size)

        // Volver a pedir la primera (cambió el rango) no se queda con lo viejo.
        val otraVez = AnterioresRules.sumar(tres, pagina(1, 1, 1, 9))
        assertEquals(listOf(9L), otraVez.items.map { it.id })
    }

    @Test
    fun unaFilaQueCaeEnDosPaginasNoSeRepite() {
        val uno = AnterioresRules.sumar(AnterioresRules.Pagina(), pagina(1, 2, 4, 1, 2))
        val dos = AnterioresRules.sumar(uno, pagina(2, 2, 4, 2, 3, 4))
        assertEquals(listOf(1L, 2L, 3L, 4L), dos.items.map { it.id })
    }

    @Test
    fun sinResultadosLaPaginaEstaVaciaPeroNoPideMas() {
        val vacia = AnterioresRules.sumar(AnterioresRules.Pagina(), MyActivitiesAnterioresDto(page = 1, total = 0, totalPages = 0, data = emptyList()))
        assertTrue(vacia.vacia)
        assertFalse(vacia.hayMas)
        assertFalse("antes de pedir nada no está «vacía»", AnterioresRules.Pagina().vacia)
        assertEquals(1, AnterioresRules.Pagina().siguiente)
    }

    @Test
    fun unaRespuestaSinNumerosNoRompeNada() {
        val raro = AnterioresRules.sumar(AnterioresRules.Pagina(), MyActivitiesAnterioresDto(data = listOf(item(1), item(2))))
        assertEquals(2, raro.items.size)
        assertEquals(2, raro.total)
        assertFalse(raro.hayMas)
    }

    @Test
    fun elTituloLlevaElTotalSoloCuandoYaSeSabe() {
        assertEquals("Anteriores", AnterioresRules.titulo(AnterioresRules.Pagina()))
        assertEquals("Anteriores · 45", AnterioresRules.titulo(AnterioresRules.sumar(AnterioresRules.Pagina(), pagina(1, 3, 45, 1))))
    }

    @Test
    fun elDiaDeCierreSigueElOrdenDelServidor() {
        val a = MyActivityItemDto(id = 1, fechaFinalizacion = "2026-12-10", fechaInicio = "2026-12-01", fechaAsignacion = "2026-11-30")
        assertEquals("2026-12-10", AnterioresRules.fechaDeCierre(a))
        assertEquals("2026-12-01", AnterioresRules.fechaDeCierre(a.copy(fechaFinalizacion = null)))
        assertEquals("2026-11-30", AnterioresRules.fechaDeCierre(a.copy(fechaFinalizacion = " ", fechaInicio = null)))
        assertNull(AnterioresRules.fechaDeCierre(MyActivityItemDto(id = 2)))
    }

    @Test
    fun elTextoVacioDiceElRango() {
        assertEquals("Sin actividades terminadas en los últimos 30 días.", AnterioresRules.textoVacio(AnterioresRules.Rango.MES))
    }
}
