package mx.nexara.mobile.nativeapp.ui.console.asistente

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.EstadoAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaActividadDto
import mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Punto 3.17: quien no tiene gente a cargo se autoasigna con IA. */
class AsignarmeConIaTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    @Test
    fun `el modo sale del estado de la API`() {
        assertEquals(AsistenteIaRules.Modo.EQUIPO, AsistenteIaRules.modo(EstadoAsistenteDto(disponible = true)))
        assertEquals(AsistenteIaRules.Modo.PROPIO, AsistenteIaRules.modo(EstadoAsistenteDto(disponible = false, paraMi = true)))
        assertNull(AsistenteIaRules.modo(EstadoAsistenteDto(disponible = false)))
        assertNull(AsistenteIaRules.modo(null))
    }

    @Test
    fun `una API anterior sin paraMi se lee como antes`() {
        val e = moshi.adapter(EstadoAsistenteDto::class.java).fromJson("""{"disponible":false}""")!!
        assertNull(e.paraMi)
        val yo = moshi.adapter(RespuestaAsistenteIaDto::class.java)
            .fromJson("""{"propuestas":[],"yo":{"id":5,"nombre":"Ana","horaEntrada":"09:00"}}""")!!.yo
        assertEquals(5L, yo?.id)
        assertEquals("09:00", yo?.horaEntrada)
    }

    @Test
    fun `para mi no pide responsable ni tiempo`() {
        val p = AsistenteIaRules.aPropuesta(
            moshi.adapter(PropuestaActividadDto::class.java).fromJson("""{"tipo":"tarea","titulo":"Reporte de Banorte"}""")!!,
            0,
        ).copy(subtipo = "Reporte")
        val deEquipo = AsistenteIaRules.bloqueos(p)
        assertTrue(deEquipo.contains("Elige a quién se le asigna."))
        assertTrue(deEquipo.contains("Indica cuánto tiempo toma."))
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(p, null, paraMi = true))
    }
}
