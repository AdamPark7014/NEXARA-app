package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.data.api.ClienteFinalActividadDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalBody
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalParecidoDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.data.api.OperativoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.UltimoMovimientoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OperativoRulesTest {
    @Test
    fun fechasIdaYVuelta() {
        assertEquals(0L, OperativoRules.diaDe("1970-01-01"))
        assertEquals("2026-12-14", OperativoRules.deDia(OperativoRules.diaDe("2026-12-14")!!))
        assertEquals("2027-01-01", OperativoRules.deDia(OperativoRules.diaDe("2026-12-31")!! + 1))
        assertEquals("2028-02-29", OperativoRules.deDia(OperativoRules.diaDe("2028-02-28")!! + 1))
        assertNull(OperativoRules.diaDe("ayer"))
        // Con hora, el día es el de México; la medianoche UTC es una fecha sola.
        assertEquals("2026-12-27", OperativoRules.fechaMexico("2026-12-28T05:59:00.000Z"))
        assertEquals("2026-12-28", OperativoRules.fechaMexico("2026-12-28T00:00:00.000Z"))
    }

    @Test
    fun entregaContraHoy() {
        val hoy = "2026-12-14"
        assertEquals("Venció hace 2 días" to NxTone.Danger, OperativoRules.entrega("2026-12-12T18:00:00.000Z", hoy))
        assertEquals("Venció ayer" to NxTone.Danger, OperativoRules.entrega("2026-12-13", hoy))
        assertEquals("Para hoy" to NxTone.Warning, OperativoRules.entrega("2026-12-14", hoy))
        assertEquals("Para mañana" to NxTone.Neutral, OperativoRules.entrega("2026-12-15", hoy))
        assertEquals("Para el 2 ene" to NxTone.Neutral, OperativoRules.entrega("2027-01-02", hoy))
        assertNull(OperativoRules.entrega(null, hoy))
    }

    @Test
    fun vencidoPrimeroYSinFechaAlFinal() {
        val l = listOf(
            OperativoActividadDto(id = 1, entrega = null),
            OperativoActividadDto(id = 2, entrega = "2026-12-20"),
            OperativoActividadDto(id = 3, entrega = "2026-12-01"),
        )
        assertEquals(listOf(3L, 2L, 1L), OperativoRules.ordenar(l).map { it.id })
    }

    @Test
    fun clientesYContacto() {
        val l = listOf(ClienteFinalFilaDto(1, "Ferretería Juárez", telefono = "222 123 4567", rfc = "FJU010101AB1"), ClienteFinalFilaDto(2, "Hotel Real"))
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "juárez").map { it.id })
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "JUAREZ ferreteria").map { it.id })
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "221234").map { it.id })
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "fju01").map { it.id })
        assertEquals("3 ventas · 1 cotización", OperativoRules.conteoCliente(3, 1))
        assertNull(OperativoRules.conteoCliente(0, null))
        assertEquals("tel:2221234567", OperativoRules.marcar("222 123 4567"))
        assertNull(OperativoRules.marcar("12"))
        assertEquals("https://wa.me/522221234567", OperativoRules.whatsapp("(222) 123-4567"))
        assertEquals("$12,500", OperativoRules.pesos(12500.0))
        assertEquals("$1,234.50", OperativoRules.pesos(1234.5))
    }

    @Test
    fun loUltimoConCadaCliente() {
        // Ya es 13 en Londres; en México sigue siendo 12.
        assertEquals("última venta 12 dic", OperativoRules.loUltimo(UltimoMovimientoDto("venta", "2026-12-13T03:00:00.000Z", "Finalizada")))
        assertEquals("cotización enviada 10 dic", OperativoRules.loUltimo(UltimoMovimientoDto("cotizacion", "2026-12-10T18:00:00.000Z", "SENT")))
        assertEquals("cotización en borrador 10 dic", OperativoRules.loUltimo(UltimoMovimientoDto("cotizacion", "2026-12-10T18:00:00.000Z", "DRAFT")))
        assertEquals("Sin contacto ni ventas todavía", OperativoRules.detalleCliente(ClienteFinalFilaDto(1)))
        assertEquals("Cliente final desde octubre", OperativoRules.desdeCuando("2026-10-03T18:00:00.000Z", "2026-12-14"))
        assertEquals("Cliente final desde octubre de 2025", OperativoRules.desdeCuando("2025-10-03T18:00:00.000Z", "2026-12-14"))
        assertEquals("Cliente final", OperativoRules.desdeCuando(null, "2026-12-14"))
    }

    @Test
    fun ventasYCotizacionesDeLaFicha() {
        val hoy = "2026-12-14"
        assertEquals("Venció ayer", OperativoRules.marcaDeVenta(true, "En progreso", "2026-12-13", hoy)?.texto)
        assertEquals("Finalizada", OperativoRules.marcaDeVenta(false, "Finalizada", "2026-12-13", hoy)?.texto)
        assertEquals("Cancelada", OperativoRules.marcaDeVenta(false, "Cancelada", null, hoy)?.texto)
        val entregada = ClienteFinalActividadDto(1, "AN-1", abierta = false, cuenta = true, fechaFinalizacion = "2026-12-12T18:00:00.000Z")
        assertEquals("AN-1 · Entregada el 12 dic", OperativoRules.detalleVenta(entregada))
        assertEquals("AN-1", OperativoRules.detalleVenta(entregada.copy(cuenta = false)))
        assertEquals(1, OperativoRules.ventasQueCuentan(ClienteFinalDto(1, actividades = listOf(entregada, entregada.copy(cuenta = false)))))
        assertEquals("$48,720 · enviada el 3 dic", OperativoRules.detalleCotizacion(ClienteFinalCotizacionDto(1, total = 48720.0, sentAt = "2026-12-03T18:00:00.000Z")))
    }

    @Test
    fun unClienteNoSeRepiteNiSeGuardaMal() {
        assertEquals("Escribe el nombre del cliente", OperativoRules.faltaCliente(ClienteFinalBody()))
        val bien = ClienteFinalBody("Hotel Real", telefono = "222 123 4567", correo = "a@b.mx", rfc = "hre010101ab1")
        assertNull(OperativoRules.faltaCliente(bien))
        assertEquals("El teléfono lleva al menos 7 dígitos", OperativoRules.faltaCliente(bien.copy(telefono = "123")))
        assertEquals("El correo no se ve bien escrito", OperativoRules.faltaCliente(bien.copy(correo = "a@b")))
        assertEquals("El RFC no tiene la forma de un RFC", OperativoRules.faltaCliente(bien.copy(rfc = "123")))
        val otro = ClienteFinalParecidoDto(1, "Hotel Real", archivado = true, porque = "Tiene el mismo RFC")
        assertEquals("archivado · Tiene el mismo RFC", OperativoRules.detalleParecido(otro))
        org.junit.Assert.assertFalse(OperativoRules.esElMismo(listOf(otro)))
        org.junit.Assert.assertTrue(OperativoRules.esElMismo(listOf(otro, otro.copy(porque = "Es el mismo nombre"))))
    }

    @Test
    fun ventaOTareaNueva() {
        val gente = listOf(OperativoPersonaDto(7, "Ana"), OperativoPersonaDto(8, "Beto"))
        val n = OperativoRules.Nueva(comercial = true, fecha = "2026-12-14")
        assertEquals("Escribe qué se vende", OperativoRules.faltaNueva(n, gente))
        assertEquals("Elige el cliente final", OperativoRules.faltaNueva(n.copy(titulo = "Laptop"), gente))
        val lista = n.copy(titulo = "Laptop", clienteId = 3)
        assertEquals("Espera a que cargue quién la puede llevar", OperativoRules.faltaNueva(lista, null))
        assertEquals("Elige quién la lleva", OperativoRules.faltaNueva(lista, gente))
        assertNull(OperativoRules.faltaNueva(lista.copy(responsableId = 7), gente))
        // Una tarea no lleva cliente.
        assertNull(OperativoRules.faltaNueva(OperativoRules.Nueva(false, "2026-12-14", "Llamar al proveedor", responsableId = 7), gente))
        assertEquals(7L, OperativoRules.responsableInicial(gente, 7))
        // Quien no lleva actividades propias tiene que elegir a alguien; quien no gestiona, solo se la da a sí mismo.
        assertNull(OperativoRules.responsableInicial(gente, 9))
        assertEquals(9L, OperativoRules.responsableInicial(emptyList(), 9))
        assertEquals(listOf("Ana (yo)", "Beto"), OperativoRules.quienLaLleva(gente, 7).map { it.second })
        assertEquals("Venta AN-9 creada.", OperativoRules.avisoCreada(true, "AN-9"))
        assertEquals("Tarea guardada. Se manda cuando haya señal.", OperativoRules.avisoCreada(false, null))
    }

    @Test
    fun dosAreasComoLaWeb() {
        org.junit.Assert.assertEquals(OperativoRules.Area.INTERNA, OperativoRules.areaDe(OperativoRules.Vista.TAREAS))
        // El área interna se rotula «Operativo», como su tarjeta del Inicio.
        org.junit.Assert.assertEquals("Operativo", OperativoRules.Area.INTERNA.etiqueta)
        org.junit.Assert.assertEquals(OperativoRules.Area.COMERCIAL, OperativoRules.areaDe(OperativoRules.Vista.PROSPECTOS))
        org.junit.Assert.assertEquals(
            listOf("Clientes", "Ventas", "Prospectos"),
            OperativoRules.Area.COMERCIAL.vistas.map { it.etiqueta },
        )
        // Cada vista vive en una sola área.
        OperativoRules.Vista.entries.forEach { v ->
            org.junit.Assert.assertEquals(1, OperativoRules.Area.entries.count { v in it.vistas })
        }
    }
}
