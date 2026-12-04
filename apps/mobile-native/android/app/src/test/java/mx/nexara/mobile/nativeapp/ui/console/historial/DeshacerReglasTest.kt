package mx.nexara.mobile.nativeapp.ui.console.historial

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** «Deshacer» desde el Historial: a qué entradas se ofrece y cómo se dicen las respuestas de la API (igual que la web). */
class DeshacerReglasTest {

    private fun entrada(
        id: Long = 9,
        clase: ClaseEntrada = ClaseEntrada.CAMBIO,
        origen: OrigenEntrada = OrigenEntrada.WEB,
        autor: String? = "Ana Torres",
        campos: List<CampoHistorial> = listOf(CampoHistorial("Prioridad", "Media", "Alta")),
        deshechaPorId: Long? = null,
        instante: String = "2026-12-03T22:12:00Z",
    ) = EntradaHistorial(
        id = id,
        instante = Instant.parse(instante),
        clase = clase,
        origen = origen,
        autorId = autor?.let { 2L },
        autorNombre = autor,
        hayAutor = autor != null,
        titulo = "cambió la prioridad",
        campos = campos,
        nota = null,
        motor = null,
        deshechaPorId = deshechaPorId,
    )

    @Test
    fun `solo cambios de personas en actividad, proyecto o vehiculo que nadie ha deshecho`() {
        assertTrue(DeshacerReglas.puedeOfrecer("Activity", entrada()))
        assertTrue(DeshacerReglas.puedeOfrecer("VehicleAsset", entrada(origen = OrigenEntrada.APP)))
        assertFalse(DeshacerReglas.puedeOfrecer("Cotizacion", entrada()))
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(autor = null)))
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(origen = OrigenEntrada.REGLA)))
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(clase = ClaseEntrada.COMENTARIO)))
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(campos = emptyList())))
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(deshechaPorId = 10)))
        // Una entrada sin id propio de la API no se puede pedir.
        assertFalse(DeshacerReglas.puedeOfrecer("Activity", entrada(id = -1)))
    }

    @Test
    fun `una entrada deshecha dice quien la deshizo y a que hora de Mexico`() {
        val quien = entrada(id = 10, autor = "Adam Pozo", instante = "2026-12-03T22:40:00Z")
        val deshecha = entrada(id = 9, deshechaPorId = 10)
        val texto = DeshacerReglas.textoDeshecha(deshecha, listOf(quien, deshecha))!!
        assertTrue(texto, texto.startsWith("Deshecho por Adam Pozo a las 16:40"))
        assertEquals("Este cambio ya se deshizo.", DeshacerReglas.textoDeshecha(deshecha, listOf(deshecha)))
        assertNull(DeshacerReglas.textoDeshecha(entrada(), emptyList()))
    }

    @Test
    fun `apagado esconde, en prueba informa, ya cambio avisa y lo demas es error con el texto de la API`() {
        val apagado = DeshacerReglas.traducir(404, """{"message":"Deshacer desde el historial todavía no está disponible."}""")
        assertTrue(apagado.apagado)
        assertFalse(DeshacerReglas.traducir(404, """{"message":"No encontramos esa entrada del historial."}""").apagado)

        val prueba = DeshacerReglas.traducir(409, """{"message":"En prueba.","code":"DESHACER_EN_OBSERVAR"}""")
        assertEquals(AvisoDeshacer(TonoDeshacer.INFO, "En prueba."), prueba.aviso)

        val yaCambio = DeshacerReglas.traducir(409, """{"message":"Ya cambió después.","code":"YA_CAMBIO_DESPUES"}""")
        assertEquals(TonoDeshacer.AVISO, yaCambio.aviso.tono)
        assertEquals("YA_CAMBIO_DESPUES", yaCambio.codigo)
        assertEquals(TonoDeshacer.AVISO, DeshacerReglas.traducir(410, """{"message":"Venció."}""").aviso.tono)
        assertEquals(AvisoDeshacer(TonoDeshacer.ERROR, "No se puede."), DeshacerReglas.traducir(422, """{"message":"No se puede."}""").aviso)
        // Un proxy caído no enseña HTML.
        assertFalse(DeshacerReglas.traducir(502, "<html>").aviso.texto.contains("html"))
        assertEquals(DeshacerReglas.SIN_CONEXION, DeshacerReglas.traducir(java.io.IOException("x")).aviso.texto)
    }
}
