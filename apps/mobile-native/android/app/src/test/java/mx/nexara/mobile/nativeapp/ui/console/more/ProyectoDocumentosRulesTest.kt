package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ProyectoDocumentoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: los documentos de un proyecto se abren en la app (antes: «Se abre desde la computadora»). */
class ProyectoDocumentosRulesTest {
    private val hoy = LocalDate.of(2026, 12, 20)

    private fun doc(nombre: String? = "Plano planta baja", url: String? = "/uploads/proyectos/12/plano.pdf", kind: String? = "PLANO", creado: String? = "2026-12-12T15:00:00.000Z") =
        ProyectoDocumentoDto(id = 4, nombre = nombre, fileUrl = url, kind = kind, createdAt = creado)

    @Test
    fun elTipoSaleDeLaExtension() {
        assertEquals("PDF", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/plano.PDF")))
        assertEquals("Excel", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/presupuesto.xlsx?v=3")))
        assertEquals("Word", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/contrato.docx")))
        assertEquals("PowerPoint", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/kickoff.pptx")))
        assertEquals("Imagen", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/foto.jpeg")))
    }

    @Test
    fun sinExtensionConocidaManda_laClaseDelDocumento() {
        assertEquals("Plano", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/12345", kind = "plano")))
        assertEquals("Acta", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/12345", kind = "ACTA")))
        assertEquals("Archivo", ProyectoDetalleRules.tipoDeDocumento(doc(url = "/uploads/a/12345", kind = "OTRO")))
        assertEquals("Archivo", ProyectoDetalleRules.tipoDeDocumento(doc(url = null, nombre = "Sin extensión", kind = null)))
    }

    @Test
    fun elRenglonDiceTipoYCuandoSeSubio() {
        assertEquals("PDF · subido el 12 dic", ProyectoDetalleRules.detalleDeDocumento(doc(), hoy))
        assertEquals("PDF", ProyectoDetalleRules.detalleDeDocumento(doc(creado = null), hoy))
    }

    @Test
    fun sinArchivoSeDiceYNoSeFingeQueAbre() {
        assertFalse(ProyectoDetalleRules.puedeAbrirDocumento(doc(url = null)))
        assertFalse(ProyectoDetalleRules.puedeAbrirDocumento(doc(url = "  ")))
        assertTrue(ProyectoDetalleRules.puedeAbrirDocumento(doc()))
        assertEquals("Sin archivo cargado", ProyectoDetalleRules.detalleDeDocumento(doc(url = ""), hoy))
    }

    @Test
    fun elNombreDeArchivoTraeLaExtensionDelArchivo() {
        assertEquals("Plano planta baja.pdf", ProyectoDetalleRules.nombreDeArchivo(doc()))
        assertEquals("Plano.pdf", ProyectoDetalleRules.nombreDeArchivo(doc(nombre = "Plano.pdf")))
        assertEquals("Presupuesto.xlsx", ProyectoDetalleRules.nombreDeArchivo(doc(nombre = "Presupuesto", url = "/uploads/a/abc123.xlsx?x=1")))
        assertEquals("Acta", ProyectoDetalleRules.nombreDeArchivo(doc(nombre = "Acta", url = "/uploads/a/sin-extension")))
        assertEquals("Documento 4", ProyectoDetalleRules.nombreDeArchivo(doc(nombre = null, url = "/uploads/a/sin-extension")))
    }
}
