package mx.nexara.mobile.nativeapp.ui.correcciones

import mx.nexara.mobile.nativeapp.data.correcciones.CampoCorreccionDto
import mx.nexara.mobile.nativeapp.data.correcciones.CorreccionesDto
import mx.nexara.mobile.nativeapp.data.correcciones.CorregirRequest
import mx.nexara.mobile.nativeapp.data.correcciones.OpcionCorreccionDto
import mx.nexara.mobile.nativeapp.data.correcciones.SolicitudCorreccionDto
import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Corregir» de cada módulo: los mismos casos que `Corregir.spec.tsx` de la web y `CorregirReglasTests` de iOS. */
class CorregirRulesTest {
    private val reabrir = OpcionCorreccionDto(clave = "reabrir-salida", titulo = "Reabrir mi jornada", modo = "pedir", aQuien = "Luis", pideMotivo = true)
    private val hora = reabrir.copy(
        clave = "hora-salida",
        campos = listOf(CampoCorreccionDto(clave = "hora", tipo = "hora", etiqueta = "Hora correcta", obligatorio = true, valor = "18:02")),
    )

    @Test
    fun `la hora llega llena y viaja con el motivo recortado`() {
        val b = CorregirRules.borrador(hora)
        assertEquals("18:02", b.campos["hora"])
        val cuerpo = CorregirRules.cuerpo(hora, b.copy(motivo = "  salí más tarde  "))
        assertEquals("hora-salida", cuerpo.clave)
        assertEquals("salí más tarde", cuerpo.motivo)
        assertEquals("18:02", cuerpo.hora)
        assertNull(cuerpo.fecha)
    }

    @Test
    fun `una comida que falto viaja con sus dos horas`() {
        val poner = hora.copy(
            clave = "poner-comida",
            campos = listOf("hora", "regreso").map { CampoCorreccionDto(clave = it, tipo = "hora", etiqueta = it, obligatorio = true) },
        )
        val b = CorregirRules.Borrador("Se me pasó registrarla", mapOf("hora" to "15:10", "regreso" to ""))
        assertEquals("Pon la hora", CorregirRules.falta(poner, b, 10))
        val completo = b.copy(campos = mapOf("hora" to "15:10", "regreso" to "15:55"))
        assertNull(CorregirRules.falta(poner, completo, 10))
        assertEquals(
            CorregirRequest(clave = "poner-comida", motivo = "Se me pasó registrarla", hora = "15:10", regreso = "15:55"),
            CorregirRules.cuerpo(poner, completo),
        )
    }

    @Test
    fun `dice que falta antes de mandar`() {
        assertEquals("Pon la hora", CorregirRules.falta(hora, CorregirRules.Borrador("Me equivoqué de hora", mapOf("hora" to "")), 10))
        assertEquals("Cuenta qué pasó en al menos 10 letras", CorregirRules.falta(reabrir, CorregirRules.Borrador("corto"), 10))
        assertNull(CorregirRules.falta(reabrir.copy(pideMotivo = false), CorregirRules.Borrador(), 10))
    }

    @Test
    fun `hoy y seis dias atras aunque cambie el anio`() {
        val dias = CorregirRules.dias("2027-01-02")
        assertEquals(listOf("2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27"), dias.map { it.valor })
        assertEquals(listOf("Hoy", "Ayer"), dias.take(2).map { it.etiqueta })
        assertTrue(CorregirRules.dias("").isEmpty())
    }

    @Test
    fun `sin nada que corregir no sale el boton`() {
        assertFalse(CorregirRules.hayAlgo(null))
        assertFalse(CorregirRules.hayAlgo(CorreccionesDto()))
        assertFalse(CorregirRules.hayAlgo(CorreccionesDto(solicitudes = listOf(SolicitudCorreccionDto(estado = "aplicada")))))
        assertTrue(CorregirRules.hayAlgo(CorreccionesDto(solicitudes = listOf(SolicitudCorreccionDto(estado = "pendiente")))))
    }

    @Test
    fun `con una sola opcion se abre directo salvo que haya una peticion en espera`() {
        assertEquals(reabrir, CorregirRules.directa(CorreccionesDto(opciones = listOf(reabrir))))
        assertNull(CorregirRules.directa(CorreccionesDto(opciones = listOf(reabrir, hora))))
        assertNull(CorregirRules.directa(CorreccionesDto(opciones = listOf(reabrir), solicitudes = listOf(SolicitudCorreccionDto(estado = "pendiente")))))
    }

    @Test
    fun `una correccion no se encola sin senal`() {
        val base = "https://app.nexara.com.mx/api"
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/correcciones/asistencia/2026-12-24", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/correcciones/comida/2026-12-24:7", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/correcciones/solicitudes/3/cancelar", "POST"))
    }
}
