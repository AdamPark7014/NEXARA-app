package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.ExtensionPedidaDto
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.RevisionDeUnidadDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Los mismos casos que `PrestamosReglasTests.swift`. Jueves 24-dic-2026, 10:10 en México. */
class PrestamosRulesTest {
    private val ahora = Instant.parse("2026-12-24T16:10:00Z")

    private fun s(estatus: String?, entrega: String? = "Pendiente", id: Long? = 5, espera: String? = null, puede: Boolean? = null) =
        SolicitudResumenDto(id = id, estatusAprobacion = estatus, entregaEstatus = entrega, espera = espera, puedeCancelar = puede)

    @Test
    fun `antes de pedir otro se dice el que ya tiene`() {
        assertNull(PrestamosRules.yaTengo(null, emptyList()))
        assertNull(PrestamosRules.yaTengo(null, listOf(s("Rechazado").copy(nombreVehiculo = "Versa"))))
        assertEquals("Ya pediste: Tornado. Falta que te contesten.", PrestamosRules.yaTengo(null, listOf(s("Pendiente").copy(nombreVehiculo = "Tornado"))))
        assertEquals("Ya tienes apartado: Nissan.", PrestamosRules.yaTengo(null, listOf(s("Pendiente").copy(nombreVehiculo = "Tornado"), s("Aprobado").copy(nombreVehiculo = "Nissan"))))
    }

    @Test
    fun `los papeles por renovar se dicen en la entrada de Mantenimiento`() {
        val bien = FilaVehiculoDto(id = 1, nombre = "Versa")
        val poliza = FilaVehiculoDto(id = 2, nombre = "Tornado", papel = mx.nexara.mobile.nativeapp.data.api.PapelPorVencerDto("Póliza vencida el 8 ene", true))
        assertEquals(null, PrestamosRules.papelesPorRenovar(listOf(bien)))
        assertEquals("Tornado: póliza vencida el 8 ene", PrestamosRules.papelesPorRenovar(listOf(bien, poliza)))
        assertEquals("2 unidades con papeles por renovar", PrestamosRules.papelesPorRenovar(listOf(poliza, poliza.copy(id = 3))))
    }

    @Test
    fun `cada solicitud dice en que va y de quien espera firma`() {
        assertEquals("En espera de Lizeth", PrestamosRules.estadoDeSolicitud(s("Pendiente", espera = "Lizeth")).texto)
        assertEquals("Por aprobar", PrestamosRules.estadoDeSolicitud(s("Pendiente")).texto)
        assertEquals(PrestamosRules.Estado("Aprobada", NxTone.Success, true), PrestamosRules.estadoDeSolicitud(s("Aprobado")))
        assertEquals("Lo traes", PrestamosRules.estadoDeSolicitud(s("Aprobado", "En uso")).texto)
        assertFalse(PrestamosRules.estadoDeSolicitud(s("Aprobado", "Devuelto")).viva)
        assertFalse(PrestamosRules.estadoDeSolicitud(s("Rechazado")).viva)
        assertFalse(PrestamosRules.estadoDeSolicitud(s("Cancelado")).viva)
    }

    @Test
    fun `se cancela lo pendiente y se suelta lo aprobado que no ha salido`() {
        assertTrue(PrestamosRules.puedeCancelar(s("Pendiente")))
        assertFalse(PrestamosRules.puedeCancelar(s("Pendiente", puede = false)))
        assertFalse(PrestamosRules.puedeCancelar(s("Aprobado")))
        assertTrue(PrestamosRules.seSuelta(s("Aprobado")))
        assertFalse(PrestamosRules.seSuelta(s("Aprobado", "En uso")))
        assertFalse(PrestamosRules.seSuelta(s("Aprobado", id = null)))
    }

    @Test
    fun `lo que ya esta en la tarjeta no se repite en la lista`() {
        val filas = listOf(s("Aprobado", id = 1), s("Pendiente", id = 2), s("Rechazado", id = 3))
        assertEquals(listOf(2L), PrestamosRules.pendientes(filas, AsignacionActivaDto(id = 1, origen = "solicitud")).map { it.id })
        // Con una unidad del inventario el id es de otra cosa: no esconde la solicitud que se llame igual.
        assertEquals(listOf(1L, 2L), PrestamosRules.pendientes(filas, AsignacionActivaDto(id = 1, origen = "inventario")).map { it.id })
        assertEquals(listOf(3L), PrestamosRules.anteriores(filas).map { it.id })
    }

    @Test
    fun `las fechas se dicen como se hablan`() {
        assertEquals("hoy, 18:00", PrestamosRules.momento(Instant.parse("2026-12-25T00:00:00Z"), ahora))
        assertEquals("mañana, de 07:00 a 18:00", PrestamosRules.periodo("2026-12-25T13:00:00Z", "2026-12-26T00:00:00Z", ahora))
        assertEquals("de hoy, 11:00 a lun 28 dic, 18:00", PrestamosRules.periodo("2026-12-24T17:00:00.000Z", "2026-12-29T00:00:00.000Z", ahora))
        assertEquals("sin fecha", PrestamosRules.periodo(null, "", ahora))
    }

    @Test
    fun `las sugerencias nunca caen en el pasado`() {
        assertEquals("2026-12-24T10:30", PrestamosRules.salidaSugerida(ahora))
        assertEquals("2026-12-24T11:00", PrestamosRules.salidaSugerida(Instant.parse("2026-12-24T16:30:00Z")))
        assertEquals("2026-12-24T18:00", PrestamosRules.regresoSugerido(ahora))
        assertEquals("2026-12-25T18:00", PrestamosRules.regresoSugerido(Instant.parse("2026-12-24T23:30:00Z")))
        assertEquals("2026-12-24T16:30:00Z", PrestamosRules.aIso("2026-12-24T10:30"))
        assertNull(PrestamosRules.aIso(""))
    }

    @Test
    fun `los atajos parten del regreso acordado o de ahora si ya se paso`() {
        assertEquals("2026-12-24T21:00", PrestamosRules.atajos("2026-12-25T00:00:00Z", ahora).first().second)
        assertEquals("2026-12-24T13:10", PrestamosRules.atajos("2026-12-24T12:00:00Z", ahora).first().second)
    }

    @Test
    fun `mover el regreso pide una hora futura y posterior a la de hoy`() {
        val hasta = "2026-12-25T00:00:00Z"
        assertEquals("Esa hora ya pasó.", PrestamosRules.fallaDeExtension("2026-12-24T09:00", hasta, ahora))
        assertEquals("Tiene que ser después del regreso de hoy.", PrestamosRules.fallaDeExtension("2026-12-24T17:00", hasta, ahora))
        assertNull(PrestamosRules.fallaDeExtension("2026-12-24T20:00", hasta, ahora))
        assertEquals("Elige el nuevo regreso.", PrestamosRules.fallaDeExtension("", hasta, ahora))
    }

    @Test
    fun `a quien pidio le dice que su hora ya paso`() {
        val mia = SolicitudResumenDto(id = 7, estatusAprobacion = "Pendiente", fechaInicioSolicitada = ahora.minusSeconds(900).toString(), fechaFinSolicitada = ahora.plusSeconds(3600).toString())
        assertEquals("ya pasó tu hora de salida", PrestamosRules.horaVencida(mia, ahora))
        assertEquals("ya pasó hasta el regreso: cámbiale la hora", PrestamosRules.horaVencida(mia.copy(fechaFinSolicitada = ahora.minusSeconds(60).toString()), ahora))
        assertNull(PrestamosRules.horaVencida(mia.copy(fechaInicioSolicitada = ahora.plusSeconds(60).toString()), ahora))
        val (sale, regresa) = PrestamosRules.horarioSugerido(mia, ahora)
        assertNull(PrestamosRules.fallaDeHorario(sale, regresa, ahora))
        assertEquals("El regreso tiene que ser después de la salida.", PrestamosRules.fallaDeHorario(regresa, sale, ahora))
        assertNull(PrestamosRules.horaVencida(mia.copy(estatusAprobacion = "Aprobado"), ahora))
    }

    @Test
    fun `dice para cuando la pidio otra persona`() {
        val v = VehiculoFlotaDto(id = 1, pedidaPorOtro = true, pedidaDesde = "2026-12-25T13:00:00Z", pedidaHasta = "2026-12-26T00:00:00Z")
        assertEquals("Otra persona lo pidió: mañana, de 07:00 a 18:00", PrestamosRules.pedidaPorOtro(v, ahora))
        assertEquals(
            "Pablo Nieto lo pidió: mañana, de 07:00 a 18:00 · falta la firma final",
            PrestamosRules.pedidaPorOtro(v.copy(pedidaPor = "Pablo Nieto", pedidaFirmada = true), ahora),
        )
        assertNull(PrestamosRules.pedidaPorOtro(v.copy(pedidaPorOtro = false), ahora))
        // Un servidor anterior no manda las fechas; una que ya pasó no estorba.
        assertNull(PrestamosRules.pedidaPorOtro(v.copy(pedidaDesde = null, pedidaHasta = null), ahora))
        assertNull(PrestamosRules.pedidaPorOtro(v.copy(pedidaDesde = "2026-12-20T13:00:00Z", pedidaHasta = "2026-12-20T20:00:00Z"), ahora))
    }

    @Test
    fun `pedir avisa si la unidad esta apartada en ese rato`() {
        // Apartada el 24 de 16:00 a 20:00 (hora de México).
        val v = VehiculoPedibleDto(id = 1, nombre = "Frontier", disponible = false, apartadoDesde = "2026-12-24T22:00:00Z", apartadoHasta = "2026-12-25T02:00:00Z")
        val aviso = "Frontier está apartado hoy, de 16:00 a 20:00. Mueve las fechas o elige otro."
        assertEquals(aviso, PrestamosRules.avisoDeUnidad(v, "2026-12-24T17:00", ahora, regresa = "2026-12-24T18:00"))
        assertEquals(aviso, PrestamosRules.avisoDeUnidad(v, "2026-12-24T15:00", ahora, regresa = "2026-12-24T17:00"))
        // Antes de que salga o después de que vuelva no estorba.
        assertNull(PrestamosRules.avisoDeUnidad(v, "2026-12-24T13:00", ahora, regresa = "2026-12-24T15:30"))
        // «Salir …» propone cuando queda libre, y ya no choca.
        val libre = PrestamosRules.libreDesde(v, "2026-12-24T17:00", ahora, regresa = "2026-12-24T18:00")!!
        assertNull(PrestamosRules.avisoDeUnidad(v, PrestamosRules.aCampo(libre), ahora, regresa = PrestamosRules.aCampo(libre.plusSeconds(3600))))
        assertNull(PrestamosRules.libreDesde(v, "2026-12-24T13:00", ahora, regresa = "2026-12-24T15:30"))
        assertNull(PrestamosRules.avisoDeUnidad(v, "2026-12-25T08:00", ahora, regresa = "2026-12-25T18:00"))
    }

    @Test
    fun `el vehiculo se elige de una lista con lo libre aparte`() {
        val libre = VehiculoPedibleDto(id = 2, nombre = "Tornado", placas = "TSK-77", disponible = true)
        val afuera = VehiculoPedibleDto(id = 1, nombre = "Frontier", placas = "TXA", disponible = false, ocupadoHasta = "2026-12-25T00:00:00Z")
        val taller = VehiculoPedibleDto(id = 3, nombre = "Aveo", disponible = true, enRevision = true)
        val (libres, otros) = PrestamosRules.paraElegir(listOf(afuera, taller, libre), "")
        assertEquals(listOf(2L), libres.map { it.id })
        // En revisión no cuenta como libre aunque nadie la traiga.
        assertEquals(listOf(3L, 1L), otros.map { it.id })
        // Se busca por nombre o por placas, sin importar mayúsculas.
        assertEquals(listOf(1L), PrestamosRules.paraElegir(listOf(afuera, taller, libre), " txa ").second.map { it.id })
        assertTrue(PrestamosRules.paraElegir(listOf(afuera, libre), "torn").second.isEmpty())
        // Sin elegir, la fila dice en qué va la lista.
        assertEquals("Cargando…", PrestamosRules.sinVehiculo(null, fallo = false))
        assertEquals("No cargaron", PrestamosRules.sinVehiculo(null, fallo = true))
        assertEquals("Sin vehículos", PrestamosRules.sinVehiculo(emptyList(), fallo = false))
        assertEquals("Elige el vehículo", PrestamosRules.sinVehiculo(listOf(libre), fallo = false))
    }

    @Test
    fun `pedir avisa si la unidad no habra vuelto`() {
        val v = VehiculoPedibleDto(id = 1, nombre = "Frontier", placas = "TXA", disponible = false, ocupadoHasta = "2026-12-25T00:00:00Z")
        assertEquals("Frontier · TXA · afuera hasta hoy, 18:00", PrestamosRules.opcion(v, ahora))
        assertEquals("TXA · afuera hasta hoy, 18:00", PrestamosRules.porQueNo(v, ahora))
        // La que traigo y las libres no se repiten abajo; la que anda con otro sí se ve.
        val libre = VehiculoPedibleDto(id = 2, nombre = "Tornado", disponible = true)
        val mia = VehiculoPedibleDto(id = 3, nombre = "Hilux", disponible = false)
        assertEquals(listOf(1L), PrestamosRules.noDisponibles(listOf(libre, mia, v), listOf(2L), 3L).map { it.id })
        // Quien gestiona ya la ve arriba con quién la trae: no sale dos veces.
        assertTrue(PrestamosRules.noDisponibles(listOf(libre, mia, v), listOf(2L), 3L, yaArriba = setOf(1L)).isEmpty())
        assertEquals("Frontier anda afuera hasta hoy, 18:00. Mueve la salida o elige otro.", PrestamosRules.avisoDeUnidad(v, "2026-12-24T12:00", ahora))
        assertNull(PrestamosRules.avisoDeUnidad(v, "2026-12-25T08:00", ahora))
        assertEquals("El regreso tiene que ser después de la salida.", PrestamosRules.fallaDePeriodo("2026-12-24T12:00", "2026-12-24T12:00", ahora))
        assertNull(PrestamosRules.fallaDePeriodo("2026-12-24T12:00", "2026-12-24T18:00", ahora))
    }

    @Test
    fun `quien gestiona ve primero lo que pide atencion`() {
        val filas = listOf(
            FilaVehiculoDto(id = 1, nombre = "A", estado = "DISPONIBLE", revision = RevisionDeUnidadDto("Frenos")),
            FilaVehiculoDto(id = 2, nombre = "B", estado = "PRESTADO"),
            FilaVehiculoDto(id = 3, nombre = "C", estado = "PRESTADO", extension = ExtensionPedidaDto("2026-12-26T00:00:00Z")),
            FilaVehiculoDto(id = 4, nombre = "D", estado = "PRESTADO", atrasado = true),
            FilaVehiculoDto(id = 5, nombre = "E", estado = "DISPONIBLE"),
            FilaVehiculoDto(id = 6, nombre = "F", estado = "APARTADO"),
            FilaVehiculoDto(id = 7, nombre = "G", estado = "INACTIVO"),
        )
        assertEquals(listOf(4L, 3L, 2L, 6L), PrestamosRules.prestados(filas).map { it.id })
        assertEquals("Pide más tiempo", PrestamosRules.estadoDeFila(filas[2]).first)
        assertEquals("1 de 6 libre ahora" to "E · 1 en revisión", PrestamosRules.libres(filas))
        // La que alguien ya pidió no es libre: abajo «Disponibles» tampoco la cuenta.
        assertEquals("Ninguna libre ahora" to "1 pedida · 1 en revisión", PrestamosRules.libres(filas, pedidas = setOf(5L)))
        assertEquals("Ninguna libre ahora" to null, PrestamosRules.libres(filas.filter { it.id == 2L }))
        assertNull(PrestamosRules.libres(filas.filter { it.id == 7L }))
        // Al pie de «Prestados y apartados» va en una línea.
        assertEquals("1 de 6 libre ahora: E · 1 en revisión", PrestamosRules.pieDeLibres(filas))
        assertEquals("Ninguna libre ahora", PrestamosRules.pieDeLibres(filas.filter { it.id == 2L }))
        assertNull(PrestamosRules.pieDeLibres(filas.filter { it.id == 7L }))
    }

    @Test
    fun `se asigna cualquier unidad activa, tambien la que anda afuera`() {
        val filas = listOf(
            FilaVehiculoDto(id = 1, nombre = "A", estado = "DISPONIBLE", revision = RevisionDeUnidadDto("Frenos")),
            FilaVehiculoDto(id = 2, nombre = "B", estado = "PRESTADO", hasta = "2026-12-25T00:00:00Z"),
            FilaVehiculoDto(id = 3, nombre = "C", estado = "APARTADO", desde = "2026-12-25T15:00:00Z", hasta = "2026-12-26T00:00:00Z"),
            FilaVehiculoDto(id = 4, nombre = "D", estado = "DISPONIBLE"),
            FilaVehiculoDto(id = 5, nombre = "E", estado = "INACTIVO"),
        )
        val unidades = PrestamosRules.ordenar(PrestamosRules.asignables(filas))
        assertEquals(
            listOf("D", "A · en revisión", "B · afuera hasta hoy, 18:00", "C · apartado mañana, de 09:00 a 18:00"),
            unidades.map { PrestamosRules.opcion(it, ahora) },
        )
        assertEquals("A está en revisión. Asígnalo solo si ya se puede manejar.", PrestamosRules.avisoDeUnidad(unidades[1], "2026-12-24T12:00", ahora, asigna = true))
    }

    @Test
    fun `una actividad de otro dia propone ese dia`() {
        assertEquals("2026-12-28T09:00" to "2026-12-28T18:00", PrestamosRules.fechasSugeridas("2026-12-28T20:00:00.000Z", ahora))
        assertEquals("2026-12-24T10:30" to "2026-12-24T18:00", PrestamosRules.fechasSugeridas("2026-12-24T20:00:00.000Z", ahora))
        assertEquals("2026-12-24T10:30" to "2026-12-24T18:00", PrestamosRules.fechasSugeridas(null, ahora))
        // De noche, con la entrega hoy mismo, regresa hoy y no mañana a las seis.
        val noche = Instant.parse("2026-12-25T02:10:00Z")
        assertEquals("2026-12-24T20:30" to "2026-12-24T23:00", PrestamosRules.fechasSugeridas("2026-12-25T04:50:00.000Z", noche))
        assertEquals("2026-12-25T09:00" to "2026-12-25T18:00", PrestamosRules.fechasSugeridas("2026-12-25T02:30:00.000Z", noche))
        // De madrugada no propone salir a la una: la mañana de ese mismo día.
        assertEquals("2026-12-24T09:00" to "2026-12-24T18:00", PrestamosRules.fechasSugeridas(null, Instant.parse("2026-12-24T07:10:00Z")))
    }

    @Test
    fun `lo asignado dice quien lo mando`() {
        assertEquals("Te lo asignó Lizeth · «Lleva la escalera»", PrestamosRules.quienLoAsigno("Lizeth", " Lleva la escalera "))
        assertNull(PrestamosRules.quienLoAsigno(" ", "algo"))
    }

    @Test
    fun `el resumen dice quien la trae y cuando vuelve`() {
        val v = FilaVehiculoDto(id = 2, estado = "PRESTADO", conQuien = PersonaVehiculoDto(9, "Oscar"), hasta = "2026-12-24T14:00:00Z", atrasado = true)
        assertEquals("Oscar · debía regresar hoy, 08:00", PrestamosRules.resumenDeFila(v, ahora))
        assertEquals("Oscar · sin fecha de regreso", PrestamosRules.resumenDeFila(v.copy(hasta = null, atrasado = false), ahora))
        assertEquals("Vehículo 2", PrestamosRules.yaTrae(listOf(v), 8, 9))
        assertNull(PrestamosRules.yaTrae(listOf(v), 2, 9))
    }

    @Test
    fun `recibir una salida directa va contra la unidad`() {
        val directa = FilaVehiculoDto(id = 2, nombre = "B", estado = "PRESTADO")
        assertEquals(FlujoChecklist(2, "B", devolucion = true, inventario = true), PrestamosRules.flujoDeQuienGestiona(directa, true))
        val prestamo = directa.copy(prestamoId = 40)
        assertEquals(FlujoChecklist(40, "B", devolucion = true, inventario = false), PrestamosRules.flujoDeQuienGestiona(prestamo, true))
        assertNull(PrestamosRules.flujoDeQuienGestiona(prestamo, false))
        assertEquals(40L, PrestamosRules.flujoDeQuienGestiona(prestamo.copy(estado = "APARTADO"), false)?.id)
    }

    @Test
    fun `la solicitud pendiente se reconoce por placas y si faltan por nombre`() {
        val unidad = mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto(id = 1, nombre = "Tiida", placas = "ABC-123")
        fun pedida(placas: String?, nombre: String?, estatus: String?) =
            SolicitudResumenDto(id = 9, placasVehiculo = placas, nombreVehiculo = nombre, estatusAprobacion = estatus)
        org.junit.Assert.assertTrue(PrestamosRules.tieneSolicitudPendiente(unidad, listOf(pedida(" abc-123", "Otra", "Pendiente"))))
        org.junit.Assert.assertTrue(PrestamosRules.tieneSolicitudPendiente(unidad, listOf(pedida(null, "tiida", null))))
        org.junit.Assert.assertFalse(PrestamosRules.tieneSolicitudPendiente(unidad, listOf(pedida("XYZ-1", "Tiida", "Pendiente"))))
        org.junit.Assert.assertFalse(PrestamosRules.tieneSolicitudPendiente(unidad, listOf(pedida("ABC-123", "Tiida", "Aprobada"))))
    }

    /** Inicio dice «por entregar hoy» desde la mañana: el botón está ahí, y el de mañana todavía no. */
    @Test
    fun `entregar sale el dia que toca y no antes`() {
        val v = FilaVehiculoDto(id = 3, nombre = "C", estado = "APARTADO", desde = "2026-12-25T22:00:00Z")
        org.junit.Assert.assertTrue(PrestamosRules.tocaEntregar(v, java.time.Instant.parse("2026-12-25T15:00:00Z")))
        org.junit.Assert.assertFalse(PrestamosRules.faltaEntregar(v, java.time.Instant.parse("2026-12-25T15:00:00Z")))
        org.junit.Assert.assertFalse(PrestamosRules.tocaEntregar(v, java.time.Instant.parse("2026-12-24T15:00:00Z")))
        org.junit.Assert.assertFalse(PrestamosRules.tocaEntregar(v.copy(estado = "FUERA"), java.time.Instant.parse("2026-12-25T15:00:00Z")))
    }
}
