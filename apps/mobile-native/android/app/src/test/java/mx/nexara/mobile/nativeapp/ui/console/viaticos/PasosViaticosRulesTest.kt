package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ViaticoProyectoRefDto
import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoLiquidacionDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.PasosViaticosRules.Paso
import mx.nexara.mobile.nativeapp.ui.console.viaticos.PasosViaticosRules.Quien
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Los mismos casos que `apps/web/lib/viaticos-pasos.spec.ts`: el orden tiene que ser igual en web, Android e iOS. */
class PasosViaticosRulesTest {
    private fun v(id: Long = 1, estatus: String = "Pendiente", liquidacion: ViaticoLiquidacionDto? = null) =
        ViaticoDto(id = id, estatus = estatus, montoSolicitado = 1000.0, usuario = SimpleUserDto(id = 9, nombre = "Persona de prueba"), liquidacion = liquidacion)

    private val gestora = Quien(id = 2, puedeDepositar = true, revisaTickets = true)
    private val tecnico = Quien(id = 9)

    @Test
    fun sigueElOrden() {
        assertEquals(listOf("Por aprobar", "Por depositar", "Por comprobar", "Tickets por revisar", "Cerrados"), Paso.entries.map { it.titulo })
        assertEquals(listOf(Paso.AUTORIZAR), PasosViaticosRules.de(v()))
        assertEquals(listOf(Paso.AUTORIZAR), PasosViaticosRules.de(v(estatus = "Aprobado_Coordinador")))
        assertEquals(listOf(Paso.DEPOSITAR), PasosViaticosRules.de(v(estatus = "Aprobado")))
        assertEquals(listOf(Paso.COMPROBAR), PasosViaticosRules.de(v(estatus = "Pagado")))
        assertEquals(listOf(Paso.REVISAR), PasosViaticosRules.de(v(estatus = "Pagado", liquidacion = ViaticoLiquidacionDto(comprobacion = "EN_REVISION"))))
        assertEquals(listOf(Paso.CERRADO), PasosViaticosRules.de(v(estatus = "Pagado", liquidacion = ViaticoLiquidacionDto(comprobacion = "COMPLETA"))))
        assertEquals(listOf(Paso.CERRADO), PasosViaticosRules.de(v(estatus = "Rechazado")))
        assertEquals("Por depositar", PasosViaticosRules.enQueVa(v(estatus = "Aprobado")))
    }

    @Test
    fun cadaPasoTieneUnSoloColor() {
        val cerrado = mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Danger
        assertEquals(mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning, PasosViaticosRules.tono(v(), cerrado))
        assertEquals(mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning, PasosViaticosRules.tono(v(estatus = "Pagado"), cerrado))
        assertEquals(mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Info, PasosViaticosRules.tono(v(estatus = "Aprobado"), cerrado))
        assertEquals(cerrado, PasosViaticosRules.tono(v(estatus = "Rechazado"), cerrado))
    }

    @Test
    fun quienAtiendeAbreEnSolicitudes() {
        val porDepositar = listOf(v(estatus = "Aprobado"))
        val propio = listOf(v(id = 5, estatus = "Rechazado"))
        assertTrue(PasosViaticosRules.abreEnSolicitudes(propio, porDepositar, gestora))
        // Nada le toca y tiene lo suyo: abre en lo suyo.
        assertFalse(PasosViaticosRules.abreEnSolicitudes(propio, porDepositar, tecnico))
        // Nada le toca pero lo suyo está vacío.
        assertTrue(PasosViaticosRules.abreEnSolicitudes(emptyList(), porDepositar, tecnico))
        assertFalse(PasosViaticosRules.abreEnSolicitudes(emptyList(), emptyList(), gestora))
        assertTrue(PasosViaticosRules.abreEnReporte(emptyList(), emptyList(), 0))
        assertFalse(PasosViaticosRules.abreEnReporte(emptyList(), emptyList(), 1))
        assertFalse(PasosViaticosRules.abreEnReporte(propio, emptyList(), 0))
        // Solo lo que espera a quien mira le gana a «Por facturar».
        assertFalse(PasosViaticosRules.algoLeEspera(porDepositar, tecnico))
        assertTrue(PasosViaticosRules.algoLeEspera(porDepositar, gestora))
    }

    @Test
    fun siFaltanTicketsYOtrosEsperanSaleEnLosDos() {
        val x = v(estatus = "Pagado", liquidacion = ViaticoLiquidacionDto(comprobacion = "FALTA", faltaComprobar = 400.0, ticketsEnRevision = 1, enRevision = 200.0))
        assertEquals(listOf(Paso.COMPROBAR, Paso.REVISAR), PasosViaticosRules.de(x))
        assertTrue(PasosViaticosRules.teTocaEn(x, Paso.COMPROBAR, tecnico))
        assertFalse(PasosViaticosRules.teTocaEn(x, Paso.REVISAR, tecnico))
        assertFalse(PasosViaticosRules.teTocaEn(x, Paso.COMPROBAR, gestora))
        assertTrue(PasosViaticosRules.teTocaEn(x, Paso.REVISAR, gestora))
        // Nadie revisa sus propios tickets.
        assertFalse(PasosViaticosRules.teTocaEn(x, Paso.REVISAR, gestora.copy(id = 9)))
        assertEquals(400.0, PasosViaticosRules.montoEn(x, Paso.COMPROBAR), 0.001)
        assertEquals(200.0, PasosViaticosRules.montoEn(x, Paso.REVISAR), 0.001)
    }

    @Test
    fun abreEnElPrimerPasoQueEsperaAQuienMira() {
        val lista = listOf(
            v(),
            v(id = 2, estatus = "Aprobado").copy(montoAprobado = 800.0),
            v(id = 3, estatus = "Aprobado").copy(montoAprobado = 900.0, porDepositar = 100.0),
        )
        val pasos = PasosViaticosRules.resumen(lista, gestora)
        // Los pasos en cero no se pintan, salvo el que se está viendo.
        assertEquals(pasos.filter { it.cuantos > 0 }, PasosViaticosRules.visibles(pasos, null))
        val enCero = PasosViaticosRules.visibles(PasosViaticosRules.resumen(emptyList(), PasosViaticosRules.Quien()), null, deposita = true)
        assertEquals(listOf(Paso.DEPOSITAR), enCero.map { it.paso })
        assertEquals("Nada por ahora", enCero.single().detalle)
        assertEquals(listOf(Paso.CERRADO), PasosViaticosRules.visibles(PasosViaticosRules.resumen(emptyList(), gestora), Paso.CERRADO).map { it.paso })
        assertEquals(2, pasos[1].cuantos)
        assertEquals(90_000L, pasos[1].centavos)
        assertEquals("Te tocan 2", pasos[1].detalle)
        assertEquals("Encargado de proyectos y luego Dirección", pasos[0].detalle)
        assertEquals(Paso.DEPOSITAR, PasosViaticosRules.inicial(pasos))
        assertNull(PasosViaticosRules.inicial(PasosViaticosRules.resumen(lista, tecnico)))
        assertEquals(listOf(2L, 3L), PasosViaticosRules.enPaso(lista, Paso.DEPOSITAR, gestora).map { it.id })
        assertEquals(lista, PasosViaticosRules.enPaso(lista, null, gestora))
    }

    @Test
    fun aQueSeCargaYElPie() {
        assertEquals("Operativo", PasosViaticosRules.cargo(v()))
        assertEquals("IPADE", PasosViaticosRules.cargo(v().copy(project = ViaticoProyectoRefDto(name = "IPADE"))))
        assertNull(PasosViaticosRules.pie(listOf(v()), LocalDate.of(2026, 12, 24)))
    }
}
