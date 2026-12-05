package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionHiloDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionHiloFacturaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionHiloProyectoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Las etapas de la ficha: mismas que `etapasDe` de la web (`lib/cotizaciones-detalle.ts`, con sus pruebas). Salen de `estado`, `sentAt` e `hilo`
 * (proyecto y factura) de `GET cotizaciones/core/:id`; nada se inventa: sin proyecto no hay etapa de proyecto hecha.
 */
class CotizacionesEtapasTest {
    private fun etapas(estado: String, sentAt: String? = null, hilo: CotizacionHiloDto? = null): List<String> =
        CotizacionesRules.etapas(CotizacionDetalleDto(estado = estado, sentAt = sentAt, hilo = hilo)).map { "${it.etiqueta}:${it.estado.name.lowercase()}" }

    private val enviada = "2026-12-01T10:00:00Z"

    @Test fun `borrador empieza en la primera`() {
        assertEquals(listOf("Borrador:actual", "Enviada:pendiente", "Ganada:pendiente", "Proyecto:pendiente", "Facturada:pendiente"), etapas("BORRADOR"))
    }

    @Test fun `enviada deja lo anterior hecho y falta la respuesta del cliente`() {
        assertEquals(listOf("Borrador:hecha", "Enviada:actual", "Ganada:pendiente", "Proyecto:pendiente", "Facturada:pendiente"), etapas("ENVIADA", enviada))
    }

    @Test fun `ganada sin proyecto lo que sigue es el proyecto`() {
        assertEquals(listOf("Borrador:hecha", "Enviada:hecha", "Ganada:hecha", "Proyecto:actual", "Facturada:pendiente"), etapas("APROBADA", enviada))
    }

    @Test fun `con el proyecto en curso ese es el actual y con todo cerrado todo esta hecho`() {
        val enCurso = CotizacionHiloDto(proyecto = CotizacionHiloProyectoDto(3, "P", "IN_PROGRESS"), factura = CotizacionHiloFacturaDto("SIN_FACTURA"))
        assertEquals("Proyecto:actual", etapas("APROBADA", enviada, enCurso)[3])
        val cerrado = CotizacionHiloDto(proyecto = CotizacionHiloProyectoDto(3, "P", "COMPLETED"), factura = CotizacionHiloFacturaDto("FACTURADA", 1, "A-1"))
        assertEquals(listOf("Borrador:hecha", "Enviada:hecha", "Ganada:hecha", "Proyecto:hecha", "Facturada:hecha"), etapas("APROBADA", enviada, cerrado))
    }

    @Test fun `perdida y vencida se quedan en tres y la ultima se marca`() {
        assertEquals(listOf("Borrador:hecha", "Enviada:hecha", "Perdida:mala"), etapas("RECHAZADA", enviada))
        // Un borrador descartado nunca pasó por enviada.
        assertEquals(listOf("Borrador:hecha", "Enviada:pendiente", "Descartada:mala"), etapas("RECHAZADA"))
        assertEquals(listOf("Borrador:hecha", "Enviada:hecha", "Vencida:mala"), etapas("VENCIDA", "2026-11-01T10:00:00Z"))
    }

    @Test fun `un estado que la app no conoce no pinta etapas`() {
        assertEquals(emptyList<String>(), etapas("EN_REVISION_RARA"))
        assertEquals(emptyList<String>(), CotizacionesRules.etapas(CotizacionDetalleDto()).map { it.etiqueta })
    }

    @Test fun `siempre hay una sola etapa en curso salvo en lo cerrado mal`() {
        for (estado in listOf("BORRADOR", "ENVIADA", "APROBADA")) {
            val actuales = CotizacionesRules.etapas(CotizacionDetalleDto(estado = estado, sentAt = enviada)).count { it.estado == CotizacionesRules.EstadoEtapa.ACTUAL }
            assertEquals(estado, 1, actuales)
        }
        assertEquals(0, CotizacionesRules.etapas(CotizacionDetalleDto(estado = "RECHAZADA", sentAt = enviada)).count { it.estado == CotizacionesRules.EstadoEtapa.ACTUAL })
    }

    @Test fun `el hilo de la API se lee con el proyecto y la factura y aguanta que falte`() {
        val a = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(CotizacionDetalleDto::class.java)
        val d = a.fromJson(
            """{"id":10,"estado":"APROBADA","sentAt":"2026-12-01T10:00:00Z","marginPercent":20,"hilo":{"proyecto":{"id":3,"title":"CCTV Santa Elena","status":"IN_PROGRESS"},"factura":{"estado":"FACTURADA","id":8,"folio":"A-8"},"cobro":{"estado":"PARCIAL"}}}""",
        )!!
        assertEquals(3L, d.hilo?.proyecto?.id)
        assertEquals("CCTV Santa Elena", d.hilo?.proyecto?.title)
        assertEquals("A-8", d.hilo?.factura?.folio)
        assertEquals("PARCIAL", d.hilo?.cobro?.estado)
        assertEquals("20", d.marginPercent)
        assertNull(a.fromJson("""{"id":11,"estado":"BORRADOR","hilo":null}""")!!.hilo)
        assertNull(a.fromJson("""{"id":12,"estado":"BORRADOR"}""")!!.hilo)
    }

    @Test fun `el margen se lee como texto del servidor y no se inventa si falta`() {
        assertEquals("Margen 20 %", CotizacionesRules.margenTexto(CotizacionDetalleDto(marginPercent = "20")))
        assertEquals("Margen 12.5 %", CotizacionesRules.margenTexto(CotizacionDetalleDto(marginPercent = "12.5")))
        assertNull(CotizacionesRules.margenTexto(CotizacionDetalleDto()))
        assertNull(CotizacionesRules.margenTexto(CotizacionDetalleDto(marginPercent = "abc")))
    }
}
