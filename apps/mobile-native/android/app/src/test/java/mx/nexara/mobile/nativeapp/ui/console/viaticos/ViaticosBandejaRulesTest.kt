package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.DecisionViaticoDto
import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoLiquidacionDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.PasosViaticosRules.Paso
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticoCadenaRules.EstadoPaso
import org.junit.Assert.assertEquals
import org.junit.Test

class ViaticosBandejaRulesTest {
    private val hoy = LocalDate.of(2026, 12, 17)
    private val lista = listOf(
        ViaticoDto(id = 1, estatus = "Pendiente", montoSolicitado = 300.0, fechaSolicitud = "2026-12-17T15:00:00Z"),
        ViaticoDto(id = 2, estatus = "Aprobado", montoSolicitado = 500.0, fechaSolicitud = "2026-12-10T15:00:00Z"),
        ViaticoDto(id = 3, estatus = "Pagado", montoSolicitado = 800.0, montoComprobado = 750.0, ticketEvidenciaUrl = "x", fechaSolicitud = "2026-12-05T15:00:00Z"),
        ViaticoDto(id = 4, estatus = "Pagado", montoSolicitado = 200.0, ticketEvidenciaUrl = "y", fechaSolicitud = "2026-11-28T15:00:00Z"),
        ViaticoDto(id = 5, estatus = "Pendiente", categoria = "TRANSPORTE", motivo = "Pasaje de Puebla a Tlaxcala", montoSolicitado = 85.5, fechaSolicitud = "2026-12-17T14:00:00Z"),
        ViaticoDto(id = 6, estatus = "Rechazado", categoria = "TRANSPORTE", motivo = "Pasaje de vuelta", montoSolicitado = 85.0, fechaSolicitud = "2026-12-17T14:00:00Z"),
    )

    @Test
    fun cifrasDelMesComoLaWeb() {
        val c = ViaticosBandejaRules.cifras(lista, hoy)
        assertEquals(750.0, c.comprobadoMes, 0.001)
        assertEquals("diciembre", c.mes)
        assertEquals(85.5, c.pasajesHoy, 0.001)
        assertEquals(1, c.trasladosHoy)
    }

    // Los tickets ya estaban subidos, y hasta aprobados, y la lista seguía en «Falta comprobar» (22-12-2026).
    @Test
    fun laComprobacionLaDicenLosTickets() {
        fun pagado(id: Long, l: ViaticoLiquidacionDto) = ViaticoDto(id = id, estatus = "Pagado", montoSolicitado = 640.0, fechaSolicitud = "2026-12-10T15:00:00Z", liquidacion = l)
        val enRevision = pagado(1, ViaticoLiquidacionDto(comprobacion = "EN_REVISION", faltaComprobar = 0.0, ticketsEnRevision = 1))
        val completa = pagado(2, ViaticoLiquidacionDto(comprobacion = "COMPLETA", faltaComprobar = 0.0))
        val parcial = pagado(3, ViaticoLiquidacionDto(comprobacion = "FALTA", faltaComprobar = 140.0, ticketsEnRevision = 1))
        val fotoDeAntes = pagado(4, ViaticoLiquidacionDto(comprobacion = "EN_REVISION", faltaComprobar = 640.0)).copy(ticketEvidenciaUrl = "/uploads/viatics/a.jpg")
        val todos = listOf(enRevision, completa, parcial, fotoDeAntes)
        fun en(p: Paso) = todos.filter { p in PasosViaticosRules.de(it) }.map { it.id }
        assertEquals(listOf(1L, 3L, 4L), en(Paso.REVISAR))
        assertEquals(listOf(3L), en(Paso.COMPROBAR))
        assertEquals(listOf(2L), en(Paso.CERRADO))
        assertEquals(EstadoPaso.HECHO, ViaticoCadenaRules.cadena(completa).last().estado)
        assertEquals(EstadoPaso.ACTUAL, ViaticoCadenaRules.cadena(enRevision)[4].estado)
    }

    @Test
    fun cadenaConNombresYRechazo() {
        val v = ViaticoDto(
            id = 1,
            estatus = "Aprobado_Coordinador",
            usuario = SimpleUserDto(id = 4, nombre = "Óscar Muñoz"),
            approvalTrail = listOf(mapOf("action" to "aprobado", "userName" to "Lizeth Antonio")),
        )
        val c = ViaticoCadenaRules.cadena(v)
        assertEquals(listOf("Lo pidió Óscar", "Lizeth", "Dirección", "Depósito", "Tickets"), c.map { it.etiqueta })
        assertEquals(listOf(EstadoPaso.HECHO, EstadoPaso.HECHO, EstadoPaso.ACTUAL, EstadoPaso.PENDIENTE, EstadoPaso.PENDIENTE), c.map { it.estado })

        val r = ViaticoCadenaRules.cadena(v.copy(estatus = "Rechazado", approvalStep = 1, approvalTrail = "no es lista"))
        assertEquals(EstadoPaso.RECHAZADO, r[2].estado)
        assertEquals("Encargado de proyectos", r[1].etiqueta)

        val comprobado = ViaticoCadenaRules.cadena(v.copy(estatus = "Pagado", ticketEvidenciaUrl = "t"))
        assertEquals(EstadoPaso.HECHO, comprobado.last().estado)
    }

    @Test
    fun enElProyectoDeUnArquitectoDiceSuNombre() {
        val v = ViaticoDto(id = 1, estatus = "Pendiente", puedeDecidir = DecisionViaticoDto(espera = "Paula Rey"))
        assertEquals("Paula", ViaticoCadenaRules.cadena(v)[1].etiqueta)
        assertEquals("Lo aprueba Paula", ViaticoCadenaRules.conQuien(v))
        assertEquals("Lo aprueba Proyectos", ViaticoCadenaRules.conQuien(v.copy(puedeDecidir = null)))
        assertEquals("Lo aprueba Proyectos", ViaticoCadenaRules.conQuien(v.copy(puedeDecidir = DecisionViaticoDto(espera = "Project manager"))))
        assertEquals("Lo aprueba Dirección", ViaticoCadenaRules.conQuien(v.copy(puedeDecidir = DecisionViaticoDto(espera = "Dirección"))))
        assertEquals("Encargado de proyectos", ViaticoCadenaRules.cadena(v.copy(puedeDecidir = DecisionViaticoDto(espera = "Dirección")))[1].etiqueta)
        val firmado = v.copy(approvalTrail = listOf(mapOf("action" to "approve", "userName" to "Paula Rey")), puedeDecidir = null)
        assertEquals("Lo aprueba Dirección", ViaticoCadenaRules.conQuien(firmado))
        // Quien lo pidió ve lo mismo; sin el dato del servidor no se adivina.
        assertEquals("Lo aprueba Paula", ViaticoCadenaRules.conQuienElMio(v))
        assertEquals("Por aprobar", ViaticoCadenaRules.conQuienElMio(v.copy(puedeDecidir = null)))
    }

    @Test
    fun conLaFirmaDelProjectManagerYaVaEnDireccion() {
        val firma = mapOf("action" to "approve", "userName" to "Primera Firma")
        val v = ViaticoDto(id = 1, estatus = "Pendiente")
        assertEquals(EstadoPaso.ACTUAL, ViaticoCadenaRules.cadena(v)[1].estado)
        val firmado = ViaticoCadenaRules.cadena(v.copy(approvalTrail = listOf(firma)))
        assertEquals(EstadoPaso.HECHO, firmado[1].estado)
        assertEquals(EstadoPaso.ACTUAL, firmado[2].estado)
        // Regresada la decisión, empieza otra vez con el project manager.
        val regresado = ViaticoCadenaRules.cadena(v.copy(approvalTrail = listOf(firma, mapOf("action" to "revert"))))
        assertEquals("Encargado de proyectos", regresado[1].etiqueta)
        assertEquals(EstadoPaso.ACTUAL, regresado[1].estado)
    }
}
