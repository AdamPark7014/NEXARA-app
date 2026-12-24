package mx.nexara.mobile.nativeapp.ui.console.documentos

import mx.nexara.mobile.nativeapp.data.api.AccesoDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DocumentoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionNombreDto
import mx.nexara.mobile.nativeapp.data.api.ResumenDocumentosDto
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Cuales
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Datos
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Destino
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DocumentosRulesTest {

    @Test
    fun faltaDiceLoMismoQueLaWeb() {
        assertEquals("escribe el asunto", DocumentosRules.falta(Datos(titulo = "abc")))
        val base = Datos(titulo = "Carta de entrega", cuerpo = "Por medio de la presente…")
        assertNull(DocumentosRules.falta(base))
        assertEquals("elige el proyecto", DocumentosRules.falta(base.conDestino(Destino.PROYECTO)))
        assertEquals("elige el cliente de servicio", DocumentosRules.falta(base.conDestino(Destino.SERVICIO)))
        assertEquals("elige el cliente final", DocumentosRules.falta(base.conDestino(Destino.OPERATIVO)))
        assertEquals("escribe el contenido", DocumentosRules.falta(base.copy(cuerpo = "corto")))
    }

    @Test
    fun cambiarDeDestinoSueltaLoElegidoYElCuerpoSoloLlevaElSuyo() {
        val d = Datos(titulo = "Informe", cuerpo = "Contenido suficiente", destino = Destino.PROYECTO, proyecto = 7L to "IPADE")
        assertEquals(7L, d.aBody().proyectoId)
        assertNull(d.aBody().clienteFinalId)
        val otro = d.conDestino(Destino.OPERATIVO)
        assertNull(otro.proyecto)
        assertNull(otro.aBody().proyectoId)
        assertEquals(3L, otro.conEleccion(3L to "ARTA").aBody().clienteFinalId)
        assertEquals("OPERATIVO", otro.aBody().destino)
    }

    @Test
    fun filaLigaYTexto() {
        val f = DocumentoFilaDto(
            id = 1, folio = "DOC-0012", tipo = "INFORME", titulo = "Informe", destinatario = "IPADE",
            estado = "EMITIDO", destino = "PROYECTO", proyecto = DocumentoProyectoDto(5, "Renovación CCTV"),
            emitidoAt = "2026-12-17T18:00:00Z",
        )
        assertEquals("Renovación CCTV", DocumentosRules.ligaDe(f))
        assertEquals("DOC-0012 · Informe técnico · Para IPADE", DocumentosRules.secundario(f))
        assertEquals("Emitido", DocumentosRules.estadoTexto(f))
        assertEquals("17 dic 2026", DocumentosRules.fechaDe(f))
        assertEquals("Interno", DocumentosRules.ligaDe(f.copy(destino = "INTERNO")))
        assertEquals("ARTA", DocumentosRules.ligaDe(f.copy(destino = "OPERATIVO", clienteFinal = OpcionNombreDto(2, "ARTA"))))
    }

    @Test
    fun soloElAutorEditaUnBorrador() {
        val borrador = DocumentoFilaDto(id = 1, estado = "BORRADOR", createdById = 9)
        assertTrue(DocumentosRules.puedeEditar(borrador, 9, false))
        assertFalse(DocumentosRules.puedeEditar(borrador, 4, false))
        assertTrue(DocumentosRules.puedeEditar(borrador, 4, true))
        assertFalse(DocumentosRules.puedeEditar(borrador.copy(estado = "EMITIDO"), 9, true))
        assertTrue(DocumentosRules.puedeEditar(null, null, false))
        val ficha = DocumentosRules.desde(borrador.copy(titulo = "Oficio", tipo = "OFICIO", destino = "OPERATIVO", clienteFinal = OpcionNombreDto(3, "BUAP")))
        assertEquals(DocumentosRules.Tipo.OFICIO, ficha.tipo)
        assertEquals(3L to "BUAP", ficha.clienteFinal)
    }

    @Test
    fun losBotonesSalenDeLoQueDiceLaApi() {
        val ajeno = DocumentoFilaDto(id = 1, estado = "BORRADOR", createdById = 9, acceso = AccesoDocumentoDto(editar = true))
        assertTrue(DocumentosRules.puedeEditar(ajeno, 4, false))
        assertFalse(DocumentosRules.puedeEditar(ajeno.copy(acceso = AccesoDocumentoDto(editar = false)), 9, true))
        assertTrue(DocumentosRules.pista(ajeno, false).startsWith("Es un borrador de otra persona"))
        assertTrue(DocumentosRules.pista(ajeno, true).startsWith("Mientras es borrador"))
    }

    @Test
    fun leeElCuerpoComoElPdf() {
        val b = DocumentosRules.bloques("## Alcance\nSe revisaron\nlas cámaras.\n\n- Una\n• Dos\nFin")
        assertEquals(
            listOf("TITULO:Alcance", "PARRAFO:Se revisaron las cámaras.", "VINETA:Una", "VINETA:Dos", "PARRAFO:Fin"),
            b.map { "${it.tipo}:${it.texto}" },
        )
        assertTrue(DocumentosRules.bloques(null).isEmpty())
    }

    @Test
    fun cadaPestanaDiceCuantosHay() {
        val r = ResumenDocumentosDto(todos = 5, mios = 2, destinos = mapOf("PROYECTO" to 3))
        assertEquals(listOf(5, 2, 3, null), listOf(Cuales.TODOS, Cuales.MIOS, Cuales.PROYECTO, Cuales.INTERNO).map { DocumentosRules.conteo(it, r) })
        assertNull(DocumentosRules.conteo(Cuales.TODOS, null))
        assertEquals("5 documentos", DocumentosRules.encabezado(Cuales.TODOS, r))
        assertNull(DocumentosRules.encabezado(Cuales.INTERNO, r))
    }
}
