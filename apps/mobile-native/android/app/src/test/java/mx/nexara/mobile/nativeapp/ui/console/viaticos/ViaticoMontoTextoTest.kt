package mx.nexara.mobile.nativeapp.ui.console.viaticos

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * 18-12-2026: la API mandó los montos como texto («1000.00») y el iPhone enseñó $0.00. Android lee los dos (Moshi
 * acepta número entre comillas); esto lo deja probado. La hoja de Aprobar ya trae puesto lo asignado.
 */
class ViaticoMontoTextoTest {
    private val adapter = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(ViaticoDto::class.java)

    @Test
    fun montosComoTextoOComoNumero() {
        val texto = adapter.fromJson("""{"id":1,"montoSolicitado":"1000.00","montoAprobado":"800.50","montoComprobado":null}""")!!
        assertEquals(1000.0, texto.montoSolicitado!!, 0.0)
        assertEquals(800.5, texto.montoAprobado!!, 0.0)
        val numero = adapter.fromJson("""{"id":2,"montoSolicitado":1000}""")!!
        assertEquals(1000.0, numero.montoSolicitado!!, 0.0)
    }

    @Test
    fun laHojaTraePuestoLoAsignado() {
        assertEquals("1000.00", montoInicial(ViaticoDto(id = 1, montoSolicitado = 1000.0)))
        assertEquals("12345.50", montoInicial(ViaticoDto(id = 2, montoSolicitado = 12345.5)))
        assertEquals("", montoInicial(ViaticoDto(id = 3, montoSolicitado = null)))
    }
}
