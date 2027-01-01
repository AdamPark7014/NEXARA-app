package mx.nexara.mobile.nativeapp.ui.console.facturas

import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.FacturaComplementoDto
import mx.nexara.mobile.nativeapp.data.api.FacturaConceptoDto
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoRespuestaDto
import mx.nexara.mobile.nativeapp.data.api.FacturasConexionDto
import mx.nexara.mobile.nativeapp.data.api.FacturasResumenDto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasRules.Concepto
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasRules.Filtro
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FacturasRulesTest {
    private val borrador = FacturaDto(
        id = 1, invoiceNumber = "FAC-1", type = "ACCOUNTS_RECEIVABLE", status = "DRAFT", receptorName = "Cliente de prueba",
        receptorRfc = "XAXX010101000", totalAmount = "1160", paidAmount = "0", satPaymentMethod = "PUE", issueDate = "2026-12-24T00:00:00.000Z",
    )
    private val timbrada = borrador.copy(id = 2, status = "SENT", cfdiUuid = "uuid", satPaymentMethod = "PPD")
    private val cancelada = timbrada.copy(id = 3, status = "CANCELLED", isCancelled = true)
    private val pagada = timbrada.copy(id = 4, status = "PAID", paidAmount = "1160")
    private val nota = timbrada.copy(id = 5, esNotaCredito = true)
    private val egreso = FacturaDto(id = 6, type = "ACCOUNTS_PAYABLE", status = "DRAFT", emisorName = "Proveedor", totalAmount = "500.5", paidAmount = "100")

    private fun concepto(cantidad: String = "1", precio: String = "1000") = Concepto(clave = 1, descripcion = "Servicio", cantidad = cantidad, precio = precio)

    @Test
    fun `una factura en dolares dice que son dolares`() {
        assertEquals("$1,160.00", FacturasRules.importe(borrador))
        assertEquals("$1,160.00", FacturasRules.importe(borrador.copy(currency = "MXN")))
        assertEquals("$1,160.00 USD", FacturasRules.importe(borrador.copy(currency = "usd")))
    }

    @Test
    fun `la lista dice que le falta a la factura y no repite lo vencido`() {
        val sin = { datos: List<String> -> FacturasRules.queFalta(borrador.copy(faltaParaTimbrar = datos)) }
        assertNull(sin(emptyList()))
        assertEquals("falta uso de CFDI", sin(listOf("uso de CFDI")))
        assertEquals("falta RFC y CP fiscal", sin(listOf("RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "RFC del emisor")))
        assertEquals("falta RFC, CP fiscal y 1 más", sin(listOf("RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "uso de CFDI")))
        assertTrue(FacturasRules.todoVencido(FacturasResumenDto(vencido = "100", porCobrar = "100.00")))
        assertFalse(FacturasRules.todoVencido(FacturasResumenDto(vencido = "50", porCobrar = "100")))
        assertFalse(FacturasRules.todoVencido(FacturasResumenDto(vencido = "0", porCobrar = "0")))
    }

    @Test
    fun `la vencida dice cuanto lleva y no cuando se emitio`() {
        val hoy = java.time.LocalDate.of(2026, 12, 30)
        val vencida = timbrada.copy(vencida = true, dueDate = "2026-11-24T00:00:00.000Z")
        assertEquals("FAC-1 · venció hace 36 días", FacturasRules.secundario(vencida, hoy))
        assertEquals("FAC-1 · venció ayer", FacturasRules.secundario(vencida.copy(dueDate = "2026-12-29"), hoy))
        assertEquals("FAC-1 · 24 dic", FacturasRules.secundario(vencida.copy(dueDate = null), hoy))
        assertNull(FacturasRules.vencio(timbrada.copy(dueDate = "2026-11-24"), hoy))
    }

    @Test
    fun `el estado dice lo fiscal hasta que se timbra y luego el cobro`() {
        assertEquals("Sin timbrar", FacturasRules.estadoDeFila(borrador).first)
        assertEquals("Faltan datos", FacturasRules.estadoDeFila(borrador.copy(faltaParaTimbrar = listOf("uso de CFDI"))).first)
        assertEquals("Enviada", FacturasRules.estadoDeFila(timbrada).first)
        assertEquals("Timbrada · PPD", FacturasRules.estadoFiscal(timbrada).first)
        assertEquals("Cancelada", FacturasRules.estadoDeFila(cancelada).first)
        assertEquals("Cancelación en espera", FacturasRules.estadoDeFila(timbrada.copy(cancelRequestedAt = "2026-12-24T10:00:00Z")).first)
        assertEquals("Vencida", FacturasRules.estadoDeFila(timbrada.copy(vencida = true)).first)
        assertEquals("Nota de crédito", FacturasRules.estadoDeFila(nota).first)
        // Un egreso no se timbra aquí: no le falta nada fiscal.
        assertEquals("Borrador", FacturasRules.estadoDeFila(egreso).first)
    }

    @Test
    fun `las fechas de calendario no se recorren un dia`() {
        assertEquals("24 de diciembre de 2026", FacturasRules.fechaLarga("2026-12-24T00:00:00.000Z"))
        assertEquals("—", FacturasRules.fecha(null))
    }

    @Test
    fun `cada filtro ensena lo suyo`() {
        val todas = listOf(borrador, timbrada, cancelada, pagada, nota, egreso)
        fun ids(f: Filtro, q: String = "") = FacturasRules.aplicar(todas, f, q).map { it.id }
        assertEquals(6, ids(Filtro.TODAS).size)
        assertEquals(listOf(1L), ids(Filtro.POR_TIMBRAR))
        assertEquals(listOf(2L), ids(Filtro.POR_COBRAR))
        assertEquals(listOf(4L), ids(Filtro.PAGADAS))
        assertEquals(listOf(5L), ids(Filtro.NOTAS))
        assertEquals(listOf(6L), ids(Filtro.EGRESOS))
        assertEquals(listOf(3L), ids(Filtro.CANCELADAS))
        assertEquals(listOf(6L), ids(Filtro.TODAS, "  proveedor "))
        assertTrue(ids(Filtro.TODAS, "nadie").isEmpty())
    }

    @Test
    fun `lo enviado sin cfdi aqui si se debe y el borrador no`() {
        val enviada = borrador.copy(id = 7, status = "SENT", vencida = true)
        assertEquals("Vencida", FacturasRules.estadoDeFila(enviada).first)
        assertTrue(FacturasRules.cumple(enviada, Filtro.POR_COBRAR))
        assertFalse(FacturasRules.cumple(enviada, Filtro.POR_TIMBRAR))
        assertTrue(FacturasRules.puedePagar(enviada))
        assertFalse(FacturasRules.puedePagar(borrador))
        assertFalse(FacturasRules.cumple(borrador, Filtro.POR_COBRAR))
    }

    @Test
    fun `dice que falta para timbrar`() {
        assertNull(FacturasRules.faltaParaTimbrar(borrador))
        assertEquals("Del cliente: RFC.", FacturasRules.faltaParaTimbrar(borrador.copy(faltaParaTimbrar = listOf("RFC del receptor"))))
        assertEquals(
            "Del cliente: RFC y CP fiscal.\nDe la factura: uso de CFDI.\nDe tu empresa: RFC.",
            FacturasRules.faltaParaTimbrar(borrador.copy(faltaParaTimbrar = listOf("RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "uso de CFDI", "RFC del emisor"))),
        )
        val soloImporte = borrador.copy(items = emptyList(), totalAmount = "9200", faltaParaTimbrar = listOf("al menos un concepto (CFDI 4.0)"))
        assertEquals("De la factura: descripción del concepto.", FacturasRules.faltaParaTimbrar(soloImporte))
        assertNull(FacturasRules.faltaParaTimbrar(timbrada.copy(faltaParaTimbrar = listOf("RFC del receptor"))))
    }

    @Test
    fun `solo se ofrece lo que se puede`() {
        assertTrue(FacturasRules.puedeTimbrar(borrador))
        assertTrue(FacturasRules.puedeTimbrar(borrador.copy(status = "STAMPING", timbradoAtorado = true)))
        assertFalse(FacturasRules.puedeTimbrar(borrador.copy(status = "STAMPING")))
        assertFalse(FacturasRules.puedeTimbrar(timbrada))
        assertFalse(FacturasRules.puedeTimbrar(egreso))

        assertTrue(FacturasRules.puedePagar(timbrada))
        assertTrue(FacturasRules.puedePagar(egreso))
        assertFalse(FacturasRules.puedePagar(pagada))
        assertFalse(FacturasRules.puedePagar(nota))
        assertFalse(FacturasRules.puedePagar(egreso.copy(purchaseOrderId = 3, matchStatus = "VARIANCE")))
        assertTrue(FacturasRules.puedePagar(egreso.copy(purchaseOrderId = 3, matchStatus = "WAIVED")))

        assertTrue(FacturasRules.puedeAcreditar(timbrada))
        assertFalse(FacturasRules.puedeAcreditar(nota))
        assertFalse(FacturasRules.puedeAcreditar(cancelada))
        assertTrue(FacturasRules.puedeCancelar(timbrada))
        assertFalse(FacturasRules.puedeCancelar(timbrada.copy(cancelRequestedAt = "2026-12-24")))
        assertFalse(FacturasRules.puedeEliminar(timbrada))
    }

    @Test
    fun `el boton grande sigue el camino de la factura`() {
        assertEquals(PrincipalDeFactura.TIMBRAR, principalDe(borrador, edita = true))
        assertEquals(PrincipalDeFactura.ENVIAR, principalDe(timbrada, edita = true))
        assertEquals(PrincipalDeFactura.PAGAR, principalDe(timbrada.copy(emailSentAt = "2026-12-24"), edita = true))
        assertNull(principalDe(cancelada, edita = true))
        assertNull(principalDe(borrador, edita = false))
    }

    @Test
    fun `avisa cuando una sola exhibicion vence despues del mes`() {
        assertTrue(FacturasRules.avisoDePue("PUE", "2026-12-29", "2027-01-28") != null)
        assertNull(FacturasRules.avisoDePue("PUE", "2026-12-01", "2026-12-31"))
        assertNull(FacturasRules.avisoDePue("PPD", "2026-12-29", "2027-01-28"))
        assertNull(FacturasRules.avisoDePue("PUE", "2026-12-29", ""))
    }

    @Test
    fun `falta el complemento solo en parcialidades`() {
        val pago = FacturaPagoDto(id = 1, amount = "100")
        assertTrue(FacturasRules.faltaComplemento(timbrada, pago))
        assertFalse(FacturasRules.faltaComplemento(timbrada, pago.copy(cfdiPaymentUuid = "u")))
        assertFalse(FacturasRules.faltaComplemento(timbrada.copy(satPaymentMethod = "PUE"), pago))
    }

    @Test
    fun `sin acceso no se timbra, con el proveedor caido se deja intentar`() {
        assertFalse(FacturasRules.timbradoBloqueado(null))
        assertFalse(FacturasRules.timbradoBloqueado(FacturasConexionDto(estado = "conectado")))
        assertFalse(FacturasRules.timbradoBloqueado(FacturasConexionDto(estado = "sin_respuesta")))
        assertTrue(FacturasRules.timbradoBloqueado(FacturasConexionDto(estado = "credenciales")))
        assertEquals("Timbra con Facturama", FacturasRules.textoDeTimbrado(FacturasConexionDto(proveedor = "facturama", ambiente = "produccion")))
        assertTrue(FacturasRules.textoDeTimbrado(FacturasConexionDto(proveedor = "facturama", ambiente = "pruebas")).endsWith("no son fiscales"))
    }

    @Test
    fun `el pago dice si el complemento quedo`() {
        assertEquals("Pago registrado", FacturasRules.avisoDePago(FacturaPagoRespuestaDto()))
        assertEquals("Pago registrado y complemento timbrado", FacturasRules.avisoDePago(FacturaPagoRespuestaDto(FacturaComplementoDto("u"))))
        assertTrue(FacturasRules.avisoDePago(FacturaPagoRespuestaDto(complementStampWarning = "sin saldo")).contains("no se timbró: sin saldo"))
    }

    @Test
    fun `el total adelanta lo mismo que cobra el servidor`() {
        assertEquals(116_000L, FacturasRules.total(listOf(concepto())))
        assertEquals(231_999L, FacturasRules.total(listOf(concepto(precio = "1999.99"))))
        // Honorarios: IVA 16, ISR 10 e IVA retenido 10.6667.
        assertEquals(95_333L, FacturasRules.total(listOf(concepto().copy(retIsr = 10.0, retIva = 10.6667))))
        assertEquals(104_400L, FacturasRules.total(listOf(concepto().copy(descuento = 100.0))))
    }

    @Test
    fun `se dice lo primero que falta`() {
        val vacio = FacturasRules.Borrador(emision = "2026-12-24", vencimiento = "2027-01-23")
        assertTrue(FacturasRules.falta(vacio)!!.contains("cliente"))
        val conNombre = vacio.copy(nombre = "Cliente")
        // Un borrador se guarda sin código postal; a medias no, porque estaría mal escrito.
        assertEquals("El código postal fiscal lleva 5 dígitos", FacturasRules.falta(conNombre.copy(cp = "72")))
        assertNull(FacturasRules.falta(conNombre.copy(conceptos = listOf(concepto()))))
        assertEquals("Escribe la descripción.", FacturasRules.falta(conNombre.copy(conceptos = listOf(concepto().copy(descripcion = "")))))
        assertEquals(
            "Para timbrar falta: RFC, CP fiscal y descripción del concepto.",
            FacturasRules.faltaDespues(conNombre.copy(conceptos = listOf(concepto().copy(descripcion = "")))),
        )
        assertEquals(
            "Para timbrar falta: CP fiscal.\nDe tu empresa falta: RFC y CP fiscal.",
            FacturasRules.faltaDespues(conNombre.copy(rfc = "XAXX010101000", faltaDeEmpresa = listOf("RFC", "CP fiscal"))),
        )
        val conCp = conNombre.copy(cp = "72000")
        assertEquals("Agrega al menos un concepto", FacturasRules.falta(conCp))
        assertEquals("El precio debe ser mayor a cero.", FacturasRules.falta(conCp.copy(conceptos = listOf(concepto(precio = "")))))
        assertTrue(FacturasRules.falta(conCp.copy(conceptos = listOf(concepto(), concepto(cantidad = "0"))))!!.startsWith("Concepto 2:"))
        assertNull(FacturasRules.falta(conCp.copy(conceptos = listOf(concepto()))))
    }

    @Test
    fun `lo que se manda respeta al SAT`() {
        val b = FacturasRules.Borrador(
            contraparteId = 7, nombre = " Cliente ", rfc = "xaxx010101000", cp = "72000", metodo = "PPD", emision = "2026-12-24",
            vencimiento = "2027-01-23", conceptos = listOf(concepto(precio = "1,500.50")),
        )
        val nueva = FacturasRules.cuerpo(b, nueva = true)
        assertEquals("ACCOUNTS_RECEIVABLE", nueva.type)
        assertEquals(7L, nueva.clientId)
        assertEquals("99", nueva.satPaymentForm)
        assertEquals("XAXX010101000", nueva.receptorRfc)
        assertEquals("Cliente", nueva.receptorName)
        assertEquals(1500.5, nueva.items!!.single().unitPrice, 0.0)
        assertEquals("03", FacturasRules.cuerpo(b.copy(metodo = "PUE"), nueva = true).satPaymentForm)
        // Al editar no se cambia de tipo ni de cliente.
        val edicion = FacturasRules.cuerpo(b, nueva = false)
        assertNull(edicion.type)
        assertNull(edicion.clientId)
    }

    @Test
    fun `un borrador guardado vuelve a la pantalla sin perder nada`() {
        val b = FacturasRules.borradorDe(
            borrador.copy(
                receptorRegime = "R626", satPaymentForm = "FP01", receptorZipCode = "72000",
                items = listOf(FacturaConceptoDto(description = "Cámara", quantity = "2.0000", unitPrice = "1500.50", taxRate = "8.00", isrRetRate = "1.25", ivaRetRate = "0")),
            ),
        )
        assertEquals("626", b.regimen)
        assertEquals("01", b.forma)
        val c = b.conceptos.single()
        assertEquals("2", c.cantidad)
        assertEquals("1500.5", c.precio)
        assertEquals("8", c.iva)
        assertEquals(1.25, c.retIsr!!, 0.0)
        assertNull(c.retIva)
    }

    @Test
    fun `una factura con solo su importe abre el editor con el mismo total`() {
        val b = FacturasRules.borradorDe(borrador)
        assertEquals("1000", b.conceptos.single().precio)
        // Sin tocar el renglón del importe se pueden guardar los datos del cliente, y no se mandan conceptos.
        assertNull(FacturasRules.falta(b))
        assertNull(FacturasRules.cuerpo(b, nueva = false).items)
        assertEquals("Escribe la descripción.", FacturasRules.falta(b.copy(conceptos = listOf(b.conceptos.single().copy(precio = "900")))))
        assertEquals(116_000L, FacturasRules.total(b.conceptos))
        assertEquals(1_067_200L, FacturasRules.total(FacturasRules.borradorDe(borrador.copy(totalAmount = "10672.00")).conceptos))
        assertTrue(FacturasRules.borradorDe(borrador.copy(totalAmount = "0")).conceptos.isEmpty())
    }

    @Test
    fun `correos y motivos`() {
        assertEquals(listOf("a@b.mx", "c@d.mx"), FacturasRules.correos("a@b.mx; c@d.mx, a@b.mx"))
        assertTrue(FacturasRules.correoValido("pagos@empresa.com.mx"))
        assertFalse(FacturasRules.correoValido("pagos@empresa"))
        assertNull(FacturasRules.problemaDeCancelacion("02", ""))
        assertFalse(FacturasRules.problemaDeCancelacion("01", "corto").isNullOrBlank())
        assertNull(FacturasRules.problemaDeCancelacion("01", "ad662d33-6934-459c-a128-bdf0393e0f44"))
    }

    @Test
    fun `los numeros se teclean o se pegan como salgan`() {
        assertEquals("1500.00", decimal("1,500.00"))
        assertEquals("1500.50", decimal("1500,50"))
        assertEquals("2.123456", decimal("2.1234567"))
        assertEquals("12", decimal("a12"))
    }

    @Test
    fun `facturan los mismos puestos que en la web`() {
        fun con(rol: String, superAdmin: Boolean = false) =
            SessionUser(id = 1, nombre = "Prueba", email = "prueba@demo.invalid", role = rol, department = "", token = "", roleKey = rol, isSuperAdmin = superAdmin)
        listOf("ceo", "dir_admin", "contabilidad", "administrativo").forEach { assertTrue(it, PorRol.puedeFacturar(con(it))) }
        listOf("rh", "coord_admin", "arquitecto", "tecnico").forEach { assertFalse(it, PorRol.puedeFacturar(con(it))) }
        assertTrue(PorRol.puedeFacturar(con("rh", superAdmin = true)))
        assertFalse(PorRol.puedeCrearSeriesDeFactura(con("administrativo")))
        assertTrue(PorRol.puedeCrearSeriesDeFactura(con("contabilidad")))
        assertFalse(PorRol.puedeFacturar(null))
    }

    @Test
    fun `el descuento y las retenciones se capturan en el concepto`() {
        assertEquals("", FacturasRules.claveDeTasa(null))
        assertEquals("10", FacturasRules.claveDeTasa(10.0))
        assertEquals("10.6667", FacturasRules.claveDeTasa(10.6667))
        assertEquals(FacturasRules.RETENCIONES_ISR, FacturasRules.conLaActual(FacturasRules.RETENCIONES_ISR, 1.25))
        assertEquals("6" to "6 %", FacturasRules.conLaActual(FacturasRules.RETENCIONES_IVA, 6.0).last())
        val c = FacturasRules.Concepto(clave = 1, descripcion = "Servicio", precio = "100")
        assertNull(FacturasRules.problemaDeConcepto(c.copy(descuento = 99.99)))
        assertEquals("El descuento debe ser menor que el importe.", FacturasRules.problemaDeConcepto(c.copy(descuento = 100.0)))
    }

    @Test
    fun `una factura en dolares lleva su tipo de cambio y una en pesos no`() {
        val usd = FacturasRules.borradorDe(borrador.copy(currency = "USD", exchangeRate = "18.4300", receptorZipCode = "72000"))
        assertEquals("USD", usd.moneda)
        assertEquals("18.43", usd.tipoCambio)
        assertEquals(18.4321, FacturasRules.cuerpo(usd.copy(tipoCambio = "18.4321"), nueva = false).exchangeRate!!, 0.0)
        assertEquals("El tipo de cambio lleva hasta 4 decimales", FacturasRules.falta(usd.copy(tipoCambio = "18.43215")))
        assertNull(FacturasRules.cuerpo(usd.copy(moneda = "MXN"), nueva = false).exchangeRate)
        assertNull(FacturasRules.tipoDeCambio("0"))
    }
}
