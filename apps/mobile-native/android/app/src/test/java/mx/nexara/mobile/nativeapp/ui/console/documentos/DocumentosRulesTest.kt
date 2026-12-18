package mx.nexara.mobile.nativeapp.ui.console.documentos

import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DocumentoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionNombreDto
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
}
