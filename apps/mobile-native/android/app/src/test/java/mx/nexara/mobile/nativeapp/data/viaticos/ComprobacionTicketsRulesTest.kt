package mx.nexara.mobile.nativeapp.data.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ComprobacionTicketsRulesTest {
    @Test
    fun elTotalQueLeyoLaIaSeApruebaOSeCorrige() {
        val leida = LecturaDeFotoDto(importe = 120.5, mensaje = "La IA leyó este total.")
        fun nota(leyendo: Boolean, l: LecturaDeFotoDto?, c: Long?) = ComprobacionTicketsRules.notaDeLectura(leyendo, l, c)
        assertEquals("Leyendo el total de la foto… Si prefieres, escríbelo.", nota(true, null, null))
        assertEquals("La IA leyó este total.", nota(false, leida, 12050))
        assertEquals("La IA leyó $120.50. Se aprueba con lo que escribiste.", nota(false, leida, 12500))
        // Con «Aprobar» apagado siempre se dice por qué.
        assertEquals("Escribe el total para aprobar.", nota(false, leida, null))
        assertEquals("Escribe el total para aprobar.", nota(false, null, 0))
        val sinLeer = LecturaDeFotoDto(mensaje = "No se pudo leer la foto. Escribe el total que se ve.")
        assertEquals(sinLeer.mensaje, nota(false, sinLeer, null))
        assertNull(nota(false, sinLeer, 8000))
    }

    @Test
    fun importeSinComasNiNotacionCientifica() {
        assertEquals("1234.50", ComprobacionTicketsRules.importe(123450))
        assertEquals("0.05", ComprobacionTicketsRules.importe(5))
    }

    @Test
    fun pesosConSignoYMiles() {
        assertEquals("$1,470.00", ComprobacionTicketsRules.pesos(1470.0))
        assertEquals("$589.00", ComprobacionTicketsRules.pesos(589.0))
        assertEquals("$0.00", ComprobacionTicketsRules.pesos(null))
    }

    @Test
    fun alGuardarDiceCuantoFaltaOLasGracias() {
        val falta = AvanceComprobacionDto(completo = false, mensaje = "Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar.")
        assertEquals(
            "Ticket de $589.00 guardado. Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar.",
            ComprobacionTicketsRules.alGuardar(TicketSubidoDto(monto = 589.0, avance = falta)),
        )
        val listo = AvanceComprobacionDto(completo = true, mensaje = "Ya comprobaste todos tus gastos, gracias.")
        assertEquals("Ya comprobaste todos tus gastos, gracias.", ComprobacionTicketsRules.alGuardar(TicketSubidoDto(monto = 411.0, avance = listo)))
        assertEquals("Sin conexión: el ticket se sube al volver la señal.", ComprobacionTicketsRules.alGuardar(TicketSubidoDto(queued = true)))
    }

    @Test
    fun notaDelTicket() {
        val dudoso = TicketComprobacionDto(id = 1, estado = "PENDIENTE", dudas = listOf("Parece repetido: ya hay un ticket igual en este viático."))
        assertEquals("Por revisar: Parece repetido: ya hay un ticket igual en este viático.", ComprobacionTicketsRules.nota(dudoso))
        val rechazado = TicketComprobacionDto(id = 2, estado = "RECHAZADO", motivoRechazo = "Foto ilegible")
        assertEquals("Rechazado: Foto ilegible. Sube otro en su lugar.", ComprobacionTicketsRules.nota(rechazado))
        assertNull(ComprobacionTicketsRules.nota(TicketComprobacionDto(id = 3, estado = "APROBADO")))
    }

    @Test
    fun variosTicketsDeUnEscaneo() {
        val r = TicketSubidoDto(monto = 100.0, avance = AvanceComprobacionDto(mensaje = "Te faltan $300.00 por comprobar."))
        org.junit.Assert.assertEquals("Se guardaron 3 tickets. Te faltan $300.00 por comprobar.", ComprobacionTicketsRules.alGuardarVarios(3, r))
        org.junit.Assert.assertEquals(ComprobacionTicketsRules.alGuardar(r), ComprobacionTicketsRules.alGuardarVarios(1, r))
        // Voucher y nota en el mismo escaneo: se guardaron los dos y suma uno.
        assertEquals(
            "Se guardaron 2 papeles; 1 es del mismo gasto que otro y no se sumó. Te faltan $300.00 por comprobar.",
            ComprobacionTicketsRules.alGuardarVarios(2, r, sinSumar = 1),
        )
    }

    // Adam, 21-12-2026: el voucher y la nota del mismo gasto son dos papeles y un solo gasto.
    private val nota = TicketComprobacionDto(id = 1, tipo = "COMIDA", monto = 250.0, estacionComercio = "Fonda de prueba", estado = "PENDIENTE", fechaHora = "2026-12-20T18:00:00.000Z")
    private val voucher = TicketComprobacionDto(id = 2, monto = 250.0, estado = "RESPALDO", respaldoDeId = 1)

    @Test
    fun elRespaldoVaConSuTicketYNoEsOtroGasto() {
        val gastos = ComprobacionTicketsRules.gastos(listOf(nota, voucher))
        assertEquals(1, gastos.size)
        assertEquals(listOf(2L), gastos.first().respaldos.map { it.id })
        // Un respaldo sin su ticket a la vista no se esconde.
        assertEquals(1, ComprobacionTicketsRules.gastos(listOf(voucher)).size)
    }

    @Test
    fun alSubirOtroPapelDelMismoGastoSeDiceQueNoSumo() {
        val r = TicketSubidoDto(id = 2, monto = 250.0, dudas = listOf("Es otro papel del mismo gasto."), respaldoDeId = 1, avance = AvanceComprobacionDto(completo = true, mensaje = "Listo"))
        assertEquals("Es otro papel del mismo gasto.", ComprobacionTicketsRules.alGuardar(r))
        val repetida = TicketSubidoDto(id = 1, yaEstaba = true)
        assertEquals("Ese papel ya estaba: no se sumó otra vez.", ComprobacionTicketsRules.alGuardar(repetida))
    }

    @Test
    fun preguntaSoloSiLaApiDejaJuntar() {
        val otro = nota.copy(id = 3, estacionComercio = null, mismoGastoQue = 1, puedeJuntar = true)
        assertEquals("Cuesta lo mismo que «Fonda de prueba» del 2026-12-20. ¿Es el mismo gasto?", ComprobacionTicketsRules.pregunta(otro, listOf(nota, otro)))
        assertNull(ComprobacionTicketsRules.pregunta(otro.copy(puedeJuntar = false), listOf(nota, otro)))
        assertNull(ComprobacionTicketsRules.pregunta(nota, listOf(nota, otro)))
    }

    @Test
    fun elQueYaEstaEnOtroViaticoSePreguntaYDiceSuNumero() {
        val aviso = "Este ticket ya está en otro viático (número T-20450): el de Ana, por $250.50, subido el 11 dic."
        val repetido = nota.copy(id = 9, tipo = "COMIDA", fechaHora = "2026-12-11T20:00:00Z", folioTicket = "T-20450", yaEstaEn = aviso)
        assertEquals("¿Es el mismo ticket que ya está en el otro viático?", ComprobacionTicketsRules.pregunta(repetido, listOf(repetido)))
        assertEquals("Comida · 2026-12-11 · Núm. T-20450", ComprobacionTicketsRules.detalle(repetido))
        assertEquals("Comida · 2026-12-11", ComprobacionTicketsRules.detalle(repetido.copy(folioTicket = " ")))
        assertEquals(aviso.removeSuffix("."), ComprobacionTicketsRules.motivoDeRepetido("$aviso Si es el mismo ticket, no lo apruebes."))
        assertEquals("Es el mismo gasto que otro ticket ya aprobado en este viático", ComprobacionTicketsRules.motivoDeRepetido("Ya aprobaste otro ticket."))
        val otroImporte = nota.copy(id = 3, monto = 1.0, mismoGastoQue = 1, puedeJuntar = true)
        assertEquals(true, ComprobacionTicketsRules.pregunta(otroImporte, listOf(nota, otroImporte))?.startsWith("Trae el mismo número que"))
    }

    // 24-12-2026: la API manda la hora en UTC; después de las 6 de la tarde salía con la fecha del día siguiente.
    @Test
    fun elDiaDelTicketEsElDeMexico() {
        val cena = nota.copy(fechaHora = "2026-12-21T02:30:00.000Z")
        val otro = nota.copy(id = 3, mismoGastoQue = 1, puedeJuntar = true)
        assertEquals("Comida · 2026-12-20", ComprobacionTicketsRules.detalle(cena))
        assertEquals("Cuesta lo mismo que «Fonda de prueba» del 2026-12-20. ¿Es el mismo gasto?", ComprobacionTicketsRules.pregunta(otro, listOf(cena, otro)))
        assertEquals("Comida · 2026-12-21", ComprobacionTicketsRules.detalle(nota.copy(fechaHora = "2026-12-21")))
        assertEquals("Comida", ComprobacionTicketsRules.detalle(nota.copy(fechaHora = null)))
    }

    @Test
    fun conTicketsDeMasNoSePintaComoTerminado() {
        assertEquals(true, ComprobacionTicketsRules.cuadra(AvanceComprobacionDto(completo = true, excedente = 0.0)))
        assertEquals(false, ComprobacionTicketsRules.cuadra(AvanceComprobacionDto(completo = true, excedente = 250.0)))
    }

    @Test
    fun elVisorSabeSiEsPdf() {
        assertEquals(true, ComprobacionTicketsRules.esPdf("/uploads/viatico-tickets/abc.pdf"))
        assertEquals(false, ComprobacionTicketsRules.esPdf("/uploads/viatico-tickets/abc"))
        assertEquals("Comprobante 1.pdf", ComprobacionTicketsRules.nombreArchivo("/uploads/viatico-tickets/abc.pdf", 1))
        assertEquals("Comprobante 2.jpg", ComprobacionTicketsRules.nombreArchivo("/uploads/viatico-tickets/abc", 2))
    }
}
