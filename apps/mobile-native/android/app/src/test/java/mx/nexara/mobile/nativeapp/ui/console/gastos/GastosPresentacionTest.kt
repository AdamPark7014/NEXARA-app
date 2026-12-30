package mx.nexara.mobile.nativeapp.ui.console.gastos

import mx.nexara.mobile.nativeapp.data.api.GastoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Concordancia del «bloquea/bloquean el cierre», acción visible por fila y fecha con año solo si no es el actual. */
class GastosPresentacionTest {

    private fun sinTicket(id: Long) = GastoDto(
        id = id,
        concepto = "Gasolina",
        montoSolicitado = "100.00",
        estatusPago = "Aprobado",
        ticketEvidenciaUrl = null,
    )

    @Test
    fun `con dos sin comprobante bloquean, con uno bloquea`() {
        val dos = GastosRules.cifras(listOf(sinTicket(1), sinTicket(2)))
        assertEquals("2", dos[3].valor)
        assertEquals("bloquean el cierre", dos[3].pista)
        val uno = GastosRules.cifras(listOf(sinTicket(1)))
        assertEquals("1", uno[3].valor)
        assertEquals("bloquea el cierre", uno[3].pista)
    }

    @Test
    fun `lo pagado dice cuando y con que, y lo viejo no inventa nada`() {
        val pagado = GastoDto(id = 3, estatusPago = "Pagado", fechaPago = "2026-12-28T00:00:00.000Z", formaPago = "TRANSFERENCIA")
        assertEquals("${GastosRules.fechaLarga("2026-12-28")} · Transferencia", GastosRules.pagoTexto(pagado))
        assertEquals("Efectivo", GastosRules.pagoTexto(pagado.copy(fechaPago = null, formaPago = "EFECTIVO")))
        assertNull(GastosRules.pagoTexto(GastoDto(id = 4, estatusPago = "Pagado")))
        assertNull(GastosRules.pagoTexto(pagado.copy(estatusPago = "Aprobado")))
    }

    @Test
    fun `la accion visible depende del estado y de quien decide`() {
        val pendiente = GastoDto(id = 1, estatusPago = "Pendiente")
        val aprobado = GastoDto(id = 2, estatusPago = "Aprobado")
        val pagado = GastoDto(id = 3, estatusPago = "Pagado")
        assertEquals("Aprobar", GastosRules.accionVisible(pendiente, puedeDecidir = true))
        assertEquals("Marcar pagado", GastosRules.accionVisible(aprobado, puedeDecidir = true))
        assertNull(GastosRules.accionVisible(pagado, puedeDecidir = true))
        assertNull(GastosRules.accionVisible(pendiente, puedeDecidir = false))
    }

    @Test
    fun `la fecha lleva el año solo si no es el actual`() {
        val hoy = java.time.LocalDate.of(2026, 12, 3)
        assertEquals("18 sept", GastosRules.fechaCorta("2026-09-18", hoy))
        assertEquals("18 sept 2025", GastosRules.fechaCorta("2025-09-18", hoy))
        assertEquals("18 sept", GastosRules.fechaTexto(GastoDto(fechaGasto = "2026-09-18T12:00:00.000Z"), hoy))
        assertEquals("—", GastosRules.fechaTexto(GastoDto(), hoy))
    }

    // ── FIN-08: nadie autoriza lo suyo y lo de más de $5,000 lo autoriza dirección (espejo de la API) ──

    @Test
    fun `nadie aprueba un gasto suyo, ni lo que registro`() {
        val mio = GastoDto(id = 1, estatusPago = "Pendiente", montoSolicitado = "100.00", usuarioId = 7)
        val registrado = GastoDto(id = 2, estatusPago = "Pendiente", montoSolicitado = "100.00", usuarioId = 9, createdBy = mx.nexara.mobile.nativeapp.data.api.GastoPersonaDto(id = 7))
        val ajeno = GastoDto(id = 3, estatusPago = "Pendiente", montoSolicitado = "100.00", usuarioId = 9)
        assertEquals(true, GastosRules.motivoParaNoAutorizar(mio, 7, esDireccion = true) != null)
        assertEquals(true, GastosRules.motivoParaNoAutorizar(registrado, 7, esDireccion = true) != null)
        assertNull(GastosRules.motivoParaNoAutorizar(ajeno, 7, esDireccion = false))
        assertNull("sin saber quién soy no se inventa un motivo", GastosRules.motivoParaNoAutorizar(mio, null, esDireccion = false))
    }

    @Test
    fun `mas de cinco mil lo aprueba solo direccion`() {
        val grande = GastoDto(id = 1, estatusPago = "Pendiente", montoSolicitado = "5000.01", usuarioId = 9)
        val justo = GastoDto(id = 2, estatusPago = "Pendiente", montoSolicitado = "5000.00", usuarioId = 9)
        assertEquals(true, GastosRules.motivoParaNoAutorizar(grande, 7, esDireccion = false) != null)
        assertNull(GastosRules.motivoParaNoAutorizar(grande, 7, esDireccion = true))
        assertNull("5,000 exactos todavía no pasan el tope", GastosRules.motivoParaNoAutorizar(justo, 7, esDireccion = false))
    }

    @Test
    fun `la fila no ofrece Aprobar si el servidor lo negaria`() {
        val pendiente = GastoDto(id = 1, estatusPago = "Pendiente")
        assertEquals("Revisar", GastosRules.accionVisible(pendiente, puedeDecidir = true, motivoNoAutorizar = "x"))
        assertEquals("Aprobar", GastosRules.accionVisible(pendiente, puedeDecidir = true, motivoNoAutorizar = null))
    }

    @Test
    fun `el folio dice si es la referencia o la poliza`() {
        assertEquals("Referencia", GastosRules.etiquetaDeFolio(GastoDto(id = 1, contabilidadRef = "GAS-1-2026-12-29")))
        assertEquals("Póliza", GastosRules.etiquetaDeFolio(GastoDto(id = 1, contabilidadRef = "JE-2026-0004")))
    }
}
