package mx.nexara.mobile.nativeapp.ui.console.recibos

import mx.nexara.mobile.nativeapp.data.api.ReciboCorreoDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosNominaRules.Tono
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Textos y reglas de los recibos de nómina (`docs/RECIBOS-NOMINA.md`): lo que la app dice y cuándo ofrece cada acción. */
class RecibosNominaRulesTest {

    private fun recibo(
        id: Long,
        estado: String = "PENDIENTE_FIRMA",
        userId: Long = 1L,
        emitidoAt: String? = null,
    ) = ReciboNominaDto(id = id, estado = estado, userId = userId, emitidoAt = emitidoAt)

    // ── Estado ──

    @Test
    fun `cada estado del recibo se dice en espanol y con su tono`() {
        assertEquals("Por firmar", RecibosNominaRules.etiquetaEstado("PENDIENTE_FIRMA"))
        assertEquals("Firmado", RecibosNominaRules.etiquetaEstado("FIRMADO"))
        assertEquals("Anulado", RecibosNominaRules.etiquetaEstado("ANULADO"))
        assertEquals("Sin estado", RecibosNominaRules.etiquetaEstado(null))
        assertEquals(Tono.AVISO, RecibosNominaRules.tonoEstado("PENDIENTE_FIRMA"))
        assertEquals(Tono.EXITO, RecibosNominaRules.tonoEstado("FIRMADO"))
        assertEquals(Tono.PELIGRO, RecibosNominaRules.tonoEstado("ANULADO"))
        assertEquals(Tono.NEUTRO, RecibosNominaRules.tonoEstado("OTRO"))
    }

    @Test
    fun `cuenta los recibos por firmar`() {
        assertEquals(0, RecibosNominaRules.porFirmar(null))
        assertEquals(0, RecibosNominaRules.porFirmar(emptyList()))
        assertEquals(2, RecibosNominaRules.porFirmar(listOf(recibo(1), recibo(2, "FIRMADO"), recibo(3), recibo(4, "ANULADO"))))
    }

    @Test
    fun `la lista pone primero lo que falta firmar y luego lo mas reciente`() {
        val ordenados = RecibosNominaRules.ordenar(
            listOf(
                recibo(1, "FIRMADO", emitidoAt = "2026-12-01T10:00:00Z"),
                recibo(2, "FIRMADO", emitidoAt = "2026-12-15T10:00:00Z"),
                recibo(3, "PENDIENTE_FIRMA", emitidoAt = "2026-12-08T10:00:00Z"),
                recibo(4, "ANULADO", emitidoAt = "2026-12-20T10:00:00Z"),
            ),
        )
        assertEquals(listOf(3L, 4L, 2L, 1L), ordenados.map { it.id })
    }

    // ── Textos ──

    @Test
    fun `periodo largo como el del PDF`() {
        assertEquals("14 al 20 de diciembre de 2026", RecibosNominaRules.periodoLargo("2026-12-14", "2026-12-20"))
        assertEquals("30 de noviembre al 6 de diciembre de 2026", RecibosNominaRules.periodoLargo("2026-11-30", "2026-12-06"))
        assertEquals("28 de diciembre de 2026 al 3 de enero de 2027", RecibosNominaRules.periodoLargo("2026-12-28", "2027-01-03"))
        // El API manda el día; si llegara con hora, se corta.
        assertEquals("14 al 20 de diciembre de 2026", RecibosNominaRules.periodoLargo("2026-12-14T00:00:00Z", "2026-12-20T00:00:00Z"))
    }

    @Test
    fun `el texto de conformidad es el mismo del API`() {
        assertEquals(
            "Yo, Ana Pérez, recibí de NEXARA la cantidad de \$1,234.50 (Mil doscientos treinta y cuatro pesos 50/100 M.N.) " +
                "por concepto de mi pago de nómina del periodo 14 al 20 de diciembre de 2026, con el detalle de este recibo. " +
                "Estoy de acuerdo con el importe y lo firmo de conformidad.",
            RecibosNominaRules.textoConformidad(
                nombre = "Ana Pérez",
                total = "\$1,234.50",
                totalLetra = "Mil doscientos treinta y cuatro pesos 50/100 M.N.",
                periodo = "14 al 20 de diciembre de 2026",
            ),
        )
    }

    @Test
    fun `los parentesis que envuelven la cantidad con letra no se duplican`() {
        val envuelta = RecibosNominaRules.textoConformidad("A", "\$1.00", "(Un peso 00/100 M.N.)", "p")
        assertTrue(envuelta.contains("\$1.00 (Un peso 00/100 M.N.) por concepto"))
        // Sin paréntesis, se agregan los del texto.
        val sinEnvolver = RecibosNominaRules.textoConformidad("A", "\$1.00", "Un peso 00/100 M.N.", "p")
        assertTrue(sinEnvolver.contains("\$1.00 (Un peso 00/100 M.N.) por concepto"))
    }

    @Test
    fun `la conformidad de un recibo usa su nombre, su total y su semana`() {
        val r = ReciboNominaDto(
            id = 12, nombre = "Luis Gómez", total = 1500.0, moneda = "MXN", totalLetra = "Mil quinientos pesos 00/100 M.N.",
            semana = "2026-12-14", fin = "2026-12-20",
        )
        val texto = RecibosNominaRules.conformidadDe(r)
        assertTrue(texto, texto.startsWith("Yo, Luis Gómez, recibí de NEXARA la cantidad de \$1,500.00 (Mil quinientos pesos 00/100 M.N.)"))
        assertTrue(texto, texto.contains("del periodo 14 al 20 de diciembre de 2026,"))
    }

    @Test
    fun `lo que se marca para firmar`() {
        assertEquals("Recibí el pago y estoy de acuerdo", RecibosNominaRules.TEXTO_ACEPTO)
        assertEquals("Marca que recibiste el pago y estás de acuerdo", RecibosNominaRules.faltaParaFirmar(acepto = false, trazoOk = true))
        assertEquals("Traza tu firma con el dedo", RecibosNominaRules.faltaParaFirmar(acepto = true, trazoOk = false))
        // Sin nada marcado, primero la casilla.
        assertEquals("Marca que recibiste el pago y estás de acuerdo", RecibosNominaRules.faltaParaFirmar(acepto = false, trazoOk = false))
        assertNull(RecibosNominaRules.faltaParaFirmar(acepto = true, trazoOk = true))
    }

    // ── Correos ──

    @Test
    fun `estados del correo`() {
        assertEquals("Enviado", RecibosNominaRules.etiquetaCorreo("ENVIADO"))
        assertEquals("Entregado", RecibosNominaRules.etiquetaCorreo("ENTREGADO"))
        assertEquals("Abierto", RecibosNominaRules.etiquetaCorreo("ABIERTO"))
        assertEquals("Rebotado", RecibosNominaRules.etiquetaCorreo("REBOTADO"))
        assertEquals("Error", RecibosNominaRules.etiquetaCorreo("ERROR"))
        assertEquals("No enviado", RecibosNominaRules.etiquetaCorreo("NO_ENVIADO"))
        assertEquals(Tono.EXITO, RecibosNominaRules.tonoCorreo("ABIERTO"))
        assertEquals(Tono.PELIGRO, RecibosNominaRules.tonoCorreo("REBOTADO"))
        assertEquals(Tono.PELIGRO, RecibosNominaRules.tonoCorreo("ERROR"))
        assertEquals(Tono.INFO, RecibosNominaRules.tonoCorreo("ENVIADO"))
    }

    @Test
    fun `modo prueba y correo apagado se avisan, el real no`() {
        assertEquals("Modo prueba", RecibosNominaRules.etiquetaModo("prueba"))
        assertEquals("Correo apagado", RecibosNominaRules.etiquetaModo("apagado"))
        assertNull(RecibosNominaRules.etiquetaModo("real"))
        assertNull(RecibosNominaRules.etiquetaModo(null))
    }

    @Test
    fun `tipos de correo`() {
        assertEquals("Recibo para firma", RecibosNominaRules.tipoCorreo("EMITIDO"))
        assertEquals("Recibo firmado", RecibosNominaRules.tipoCorreo("FIRMADO"))
    }

    @Test
    fun `un correo se abre solo si salio`() {
        assertTrue(RecibosNominaRules.sePuedeVerCorreo(ReciboCorreoDto(id = 4, estado = "ENVIADO")))
        assertTrue(RecibosNominaRules.sePuedeVerCorreo(ReciboCorreoDto(id = 4, estado = "REBOTADO")))
        assertFalse(RecibosNominaRules.sePuedeVerCorreo(ReciboCorreoDto(id = 4, estado = "NO_ENVIADO")))
        assertFalse(RecibosNominaRules.sePuedeVerCorreo(ReciboCorreoDto(id = null, estado = "ENVIADO")))
    }

    @Test
    fun `el detalle del correo dice para quien, el modo y por que fallo`() {
        val prueba = RecibosNominaRules.detalleDeCorreo(ReciboCorreoDto(id = 1, para = "ana@x.mx", modo = "prueba", estado = "ENVIADO"))
        assertTrue(prueba, prueba.startsWith("ana@x.mx"))
        assertTrue(prueba, prueba.contains("Modo prueba"))
        val rebote = RecibosNominaRules.detalleDeCorreo(
            ReciboCorreoDto(id = 2, para = "ana@x.mx", modo = "real", estado = "REBOTADO", error = "Buzón inexistente"),
        )
        assertTrue(rebote, rebote.contains("Buzón inexistente"))
        assertFalse(rebote, rebote.contains("Modo prueba"))
        // Una falla vieja no se repite en un correo que luego sí llegó.
        val bueno = RecibosNominaRules.detalleDeCorreo(ReciboCorreoDto(id = 3, para = "a@x.mx", estado = "ENTREGADO", error = "viejo"))
        assertFalse(bueno, bueno.contains("viejo"))
    }

    // ── Pago semanal ──

    @Test
    fun `el recibo que cuenta de una persona es el vigente`() {
        val vigente = RecibosNominaRules.vigenteDe(listOf(recibo(1, "ANULADO"), recibo(2, "PENDIENTE_FIRMA"), recibo(3, "ANULADO")))
        assertEquals(2L, vigente?.id)
        // Solo anulados: el último.
        assertEquals(3L, RecibosNominaRules.vigenteDe(listOf(recibo(1, "ANULADO"), recibo(3, "ANULADO")))?.id)
        assertNull(RecibosNominaRules.vigenteDe(emptyList()))
    }

    @Test
    fun `los recibos de la semana se agrupan por persona`() {
        val mapa = RecibosNominaRules.porPersona(
            listOf(recibo(1, "ANULADO", userId = 7), recibo(2, "FIRMADO", userId = 7), recibo(3, "PENDIENTE_FIRMA", userId = 9)),
        )
        assertEquals(setOf(7L, 9L), mapa.keys)
        assertEquals(2L, mapa[7L]?.id)
        assertEquals(3L, mapa[9L]?.id)
        assertTrue(RecibosNominaRules.porPersona(null).isEmpty())
    }

    @Test
    fun `emitir recibo solo con permiso, semana pagada y sin recibo vigente`() {
        // Sí: el CEO, semana pagada, sin recibo.
        assertTrue(RecibosNominaRules.puedeEmitir(true, "pagado", null))
        // Un recibo anulado deja emitir otro.
        assertTrue(RecibosNominaRules.puedeEmitir(true, "pagado", recibo(1, "ANULADO")))
        // No: sin permiso, semana sin pagar o parcial, o ya hay recibo vigente.
        assertFalse(RecibosNominaRules.puedeEmitir(false, "pagado", null))
        assertFalse(RecibosNominaRules.puedeEmitir(true, "parcial", null))
        assertFalse(RecibosNominaRules.puedeEmitir(true, "por_pagar", null))
        assertFalse(RecibosNominaRules.puedeEmitir(true, "sin_monto", null))
        assertFalse(RecibosNominaRules.puedeEmitir(true, "pagado", recibo(1, "PENDIENTE_FIRMA")))
        assertFalse(RecibosNominaRules.puedeEmitir(true, "pagado", recibo(1, "FIRMADO")))
    }

    @Test
    fun `la fila de la semana dice el estado del recibo o que falta`() {
        assertEquals("Recibo por firmar", RecibosNominaRules.etiquetaEnSemana("pagado", recibo(1, "PENDIENTE_FIRMA")))
        assertEquals("Recibo firmado", RecibosNominaRules.etiquetaEnSemana("pagado", recibo(1, "FIRMADO")))
        assertEquals("Recibo anulado", RecibosNominaRules.etiquetaEnSemana("pagado", recibo(1, "ANULADO")))
        assertEquals("Sin recibo", RecibosNominaRules.etiquetaEnSemana("pagado", null))
        // Si aún no se paga completo no hay recibo que esperar: no se dice nada.
        assertNull(RecibosNominaRules.etiquetaEnSemana("parcial", null))
        assertNull(RecibosNominaRules.etiquetaEnSemana("por_pagar", null))
    }

    @Test
    fun `aviso cuando el pago emite el recibo`() {
        assertEquals("Recibo enviado para firma", RecibosNominaRules.AVISO_RECIBO_ENVIADO)
    }

    // ── Anular ──

    @Test
    fun `anular pide un motivo de al menos cinco letras`() {
        assertFalse(RecibosNominaRules.motivoValido(""))
        assertFalse(RecibosNominaRules.motivoValido("  ab  "))
        assertFalse(RecibosNominaRules.motivoValido("1234"))
        assertTrue(RecibosNominaRules.motivoValido("Error de importe"))
        assertTrue(RecibosNominaRules.motivoValido("  12345 "))
        assertNull(RecibosNominaRules.faltaMotivo("Importe equivocado"))
        assertEquals("Escribe por qué se anula (al menos 5 letras)", RecibosNominaRules.faltaMotivo("no"))
    }
}
