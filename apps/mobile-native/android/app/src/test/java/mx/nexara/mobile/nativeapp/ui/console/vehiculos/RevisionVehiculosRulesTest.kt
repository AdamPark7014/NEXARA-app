package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.ActividadCortaDto
import mx.nexara.mobile.nativeapp.data.api.AlertaKmDto
import mx.nexara.mobile.nativeapp.data.api.ControlDeHallazgoDto
import mx.nexara.mobile.nativeapp.data.api.DanosResumenDto
import mx.nexara.mobile.nativeapp.data.api.HallazgoDanoDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaResumenDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MomentoRegistradoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaRefDto
import mx.nexara.mobile.nativeapp.data.api.UnidadRefDto
import mx.nexara.mobile.nativeapp.data.api.UsoDeActividadDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * La bandeja «Revisión» de vehículos y el bloque «Vehículo» de la actividad: quién los ve, con qué palabras y
 * qué botón ofrece cada fila. Espejo de `apps/web/lib/vehiculos-revision.ts`; la regla de negocio vive en la API.
 */
class RevisionVehiculosRulesTest {

    // ── Quién ve qué ────────────────────────────────────────────────────────

    @Test
    fun laBandejaEsDeQuienTieneVehiclesReviewYDeDireccion() {
        assertTrue(RevisionVehiculosRules.puedeRevisar(isSuperAdmin = false, permisos = listOf("vehicles.view", "Vehicles.Review")))
        assertTrue(RevisionVehiculosRules.puedeRevisar(isSuperAdmin = true, permisos = null))
        assertFalse(RevisionVehiculosRules.puedeRevisar(isSuperAdmin = false, permisos = listOf("vehicles.request", "vehicles.inventory")))
        assertFalse(RevisionVehiculosRules.puedeRevisar(isSuperAdmin = false, permisos = null))
    }

    @Test
    fun cobrarAlResponsableEsSoloDeDireccion() {
        assertTrue(RevisionVehiculosRules.puedeDecidirCobro(isSuperAdmin = true))
        assertFalse(RevisionVehiculosRules.puedeDecidirCobro(isSuperAdmin = false))
    }

    // ── Daños de la IA ──────────────────────────────────────────────────────

    @Test
    fun laSeveridadSeDiceConSuTono() {
        assertEquals(RevisionVehiculosRules.Severidad.GRAVE, RevisionVehiculosRules.severidad("grave"))
        assertEquals(NxTone.Danger, RevisionVehiculosRules.severidad(" GRAVE ").tono)
        assertEquals(NxTone.Warning, RevisionVehiculosRules.severidad("media").tono)
        assertEquals(NxTone.Neutral, RevisionVehiculosRules.severidad("leve").tono)
        assertEquals("desconocida cae en leve, no en grave", RevisionVehiculosRules.Severidad.LEVE, RevisionVehiculosRules.severidad("rarisima"))
        assertEquals(RevisionVehiculosRules.Severidad.LEVE, RevisionVehiculosRules.severidad(null))
    }

    @Test
    fun elEncabezadoConcuerdaEnSingularYPlural() {
        assertEquals("Nada por revisar", RevisionVehiculosRules.encabezadoDanos(0))
        assertEquals("1 daño por revisar", RevisionVehiculosRules.encabezadoDanos(1))
        assertEquals("3 daños por revisar", RevisionVehiculosRules.encabezadoDanos(3))
    }

    @Test
    fun lasOpcionesDeLaHojaSonLasDeLaWeb() {
        assertEquals(listOf("YA_ESTABA", "REFLEJO_O_SUCIEDAD", "NO_ES_DANO", "OTRO"), RevisionVehiculosRules.MOTIVOS_DESCARTE.map { it.first })
        assertEquals(listOf("EMPRESA", "RESPONSABLE", "SEGURO"), RevisionVehiculosRules.QUIEN_PAGA.map { it.first })
        assertEquals("Responsable", RevisionVehiculosRules.etiquetaQuienPaga("RESPONSABLE"))
        assertEquals("Empresa", RevisionVehiculosRules.etiquetaQuienPaga("EMPRESA"))
        assertEquals("—", RevisionVehiculosRules.etiquetaQuienPaga(null))
    }

    @Test
    fun elCostoEscritoSeLeeComoLaGenteLoEscribe() {
        assertEquals(1250.5, RevisionVehiculosRules.costoOpcional("1,250.50")!!, 0.0001)
        assertEquals(1250.0, RevisionVehiculosRules.costoOpcional("$1250")!!, 0.0001)
        assertEquals("4,800 sin punto son cuatro mil ochocientos", 4800.0, RevisionVehiculosRules.costoOpcional("4,800")!!, 0.0001)
        assertEquals(1234.56, RevisionVehiculosRules.costoOpcional("1234,56")!!, 0.0001)
        assertNull(RevisionVehiculosRules.costoOpcional(""))
        assertNull(RevisionVehiculosRules.costoOpcional("mucho"))
        assertNull("negativos no", RevisionVehiculosRules.costoOpcional("-5"))
        assertTrue("vacío vale: el costo es opcional", RevisionVehiculosRules.costoValido(""))
        assertTrue(RevisionVehiculosRules.costoValido("800"))
        assertFalse(RevisionVehiculosRules.costoValido("ochocientos"))
    }

    @Test
    fun laConfianzaSoloSeDiceSiEsUnaProporcion() {
        assertEquals("Confianza 87 %", RevisionVehiculosRules.confianzaTexto(0.87))
        assertNull(RevisionVehiculosRules.confianzaTexto(null))
        assertNull(RevisionVehiculosRules.confianzaTexto(87.0))
        assertNull(RevisionVehiculosRules.confianzaTexto(Double.NaN))
    }

    @Test
    fun elHallazgoDiceUnidadPersonaYFechaEnHoraDeMexico() {
        val h = HallazgoDanoDto(
            id = 1,
            createdAt = "2026-12-04T15:30:00.000Z",
            control = ControlDeHallazgoDto(
                vehiculo = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"),
                encargado = PersonaRefDto(7, "Diego Ramírez"),
                actividad = ActividadCortaDto(5, "AN-0156", "Cableado"),
            ),
        )
        assertEquals("Nissan Frontier", RevisionVehiculosRules.unidadTexto(h))
        assertEquals("TXA-12-34 · Diego Ramírez · 4 dic 09:30", RevisionVehiculosRules.contextoHallazgo(h))
        assertEquals("Diego Ramírez", RevisionVehiculosRules.responsableTexto(h))
        assertEquals(7L, RevisionVehiculosRules.responsableId(h))
    }

    @Test
    fun sinFichaDeUnidadQuedaElNombreDelControl() {
        val h = HallazgoDanoDto(id = 2, control = ControlDeHallazgoDto(nombreVehiculo = "Kia Rio", placasVehiculo = "ABC-1", solicitante = PersonaRefDto(9, "Ana")))
        assertEquals("Kia Rio", RevisionVehiculosRules.unidadTexto(h))
        assertTrue(RevisionVehiculosRules.contextoHallazgo(h).startsWith("ABC-1 · Ana"))
        assertEquals("Unidad", RevisionVehiculosRules.unidadTexto(HallazgoDanoDto(id = 3)))
        assertEquals("quien llevó la unidad", RevisionVehiculosRules.responsableTexto(HallazgoDanoDto(id = 3)))
    }

    // ── Incidencias ─────────────────────────────────────────────────────────

    @Test
    fun laIncidenciaAvanzaAbiertaReparacionCerrada() {
        assertEquals("EN_REPARACION", RevisionVehiculosRules.siguienteEstatus("ABIERTA"))
        assertEquals("CERRADA", RevisionVehiculosRules.siguienteEstatus("EN_REPARACION"))
        assertNull(RevisionVehiculosRules.siguienteEstatus("CERRADA"))
        assertEquals("A reparación", RevisionVehiculosRules.accionSiguiente("ABIERTA"))
        assertEquals("Cerrar", RevisionVehiculosRules.accionSiguiente("EN_REPARACION"))
        assertNull(RevisionVehiculosRules.accionSiguiente("CERRADA"))
        assertEquals("En reparación", RevisionVehiculosRules.etiquetaEstatus("EN_REPARACION"))
    }

    @Test
    fun lasCerradasSeEscondenYLosCobrosSeCuentan() {
        val lista = listOf(
            IncidenciaVehiculoDto(id = 1, estatus = "ABIERTA", cobroEstatus = "PENDIENTE"),
            IncidenciaVehiculoDto(id = 2, estatus = "CERRADA", cobroEstatus = "PENDIENTE"),
            IncidenciaVehiculoDto(id = 3, estatus = "EN_REPARACION", cobroEstatus = "APROBADO"),
        )
        assertEquals(listOf(1L, 3L), RevisionVehiculosRules.visibles(lista, verCerradas = false).map { it.id })
        assertEquals(3, RevisionVehiculosRules.visibles(lista, verCerradas = true).size)
        assertEquals(2, RevisionVehiculosRules.cobrosPendientes(lista))
        assertEquals("Cobro por aprobar", RevisionVehiculosRules.cobroTexto(lista[0]))
        assertEquals("Cobro aprobado", RevisionVehiculosRules.cobroTexto(lista[2]))
        assertNull(RevisionVehiculosRules.cobroTexto(IncidenciaVehiculoDto(id = 4, cobroEstatus = "RECHAZADO")))
    }

    @Test
    fun elCostoNuncaSeInventaYPrefiereElReal() {
        assertEquals("$1,250.50", RevisionVehiculosRules.costoTexto(IncidenciaVehiculoDto(costoEstimado = 1000.0, costoReal = 1250.5)))
        assertEquals("$1,000.00", RevisionVehiculosRules.costoTexto(IncidenciaVehiculoDto(costoEstimado = 1000.0)))
        assertNull("sin cifra no se dice $0", RevisionVehiculosRules.costoTexto(IncidenciaVehiculoDto()))
    }

    @Test
    fun laFilaDiceUnidadTipoYResponsable() {
        val i = IncidenciaVehiculoDto(
            tipo = "MULTA",
            descripcion = "Exceso de velocidad",
            vehiculo = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"),
            responsable = PersonaRefDto(7, "Diego Ramírez"),
        )
        assertEquals("Nissan Frontier · TXA-12-34", RevisionVehiculosRules.unidadDeIncidencia(i))
        assertEquals("Multa", RevisionVehiculosRules.etiquetaTipo(i.tipo))
        assertEquals("Exceso de velocidad · Responsable: Diego Ramírez", RevisionVehiculosRules.detalleIncidencia(i))
        // En la lista el responsable va en su propio renglón junto a su cara: no se repite en el detalle.
        assertEquals("Exceso de velocidad", RevisionVehiculosRules.detalleIncidencia(i, conResponsable = false))
        assertEquals("Sin unidad", RevisionVehiculosRules.unidadDeIncidencia(IncidenciaVehiculoDto()))
    }

    // ── Bloque «Vehículo» de la actividad ───────────────────────────────────

    private fun uso(
        estatus: String = "En uso",
        salida: MomentoRegistradoDto? = MomentoRegistradoDto(en = "2026-12-04T15:00:00.000Z", km = 48215),
        devolucion: MomentoRegistradoDto? = null,
    ) = UsoDeActividadDto(
        id = 1,
        estatus = estatus,
        unidad = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"),
        solicitante = PersonaRefDto(5, "Ana"),
        encargado = PersonaRefDto(7, "Diego Ramírez"),
        salida = salida,
        devolucion = devolucion,
    )

    @Test
    fun sinUnidadNoHayBloque() {
        assertFalse(VehiculoDeActividadRules.hayQueMostrar(null))
        assertFalse(VehiculoDeActividadRules.hayQueMostrar(emptyList()))
        assertTrue(VehiculoDeActividadRules.hayQueMostrar(listOf(uso())))
    }

    @Test
    fun laUnidadFueraSeAvisaYLaDevueltaSeCierra() {
        val fuera = uso()
        assertTrue(VehiculoDeActividadRules.sigueFuera(fuera))
        assertEquals("En uso", VehiculoDeActividadRules.estadoTexto(fuera))
        assertEquals(NxTone.Brand, VehiculoDeActividadRules.estadoTono(fuera))

        val devuelta = uso(estatus = "Devuelto", devolucion = MomentoRegistradoDto(en = "2026-12-04T23:00:00.000Z", km = 48335))
        assertFalse(VehiculoDeActividadRules.sigueFuera(devuelta))
        assertEquals("Devuelto", VehiculoDeActividadRules.estadoTexto(devuelta))
        assertEquals(NxTone.Success, VehiculoDeActividadRules.estadoTono(devuelta))

        assertEquals("Sin salida", VehiculoDeActividadRules.estadoTexto(uso(estatus = "", salida = null)))
    }

    @Test
    fun salidaRegresoYRecorridoSeDicenConHoraDeMexico() {
        val u = uso(devolucion = MomentoRegistradoDto(en = "2026-12-04T23:00:00.000Z", km = 48335))
            .copy(kmRecorridos = 120, kmEsperados = 130)
        assertEquals("4 dic 09:00 · 48,215 km", VehiculoDeActividadRules.salidaTexto(u))
        assertEquals("4 dic 17:00 · 48,335 km", VehiculoDeActividadRules.regresoTexto(u))
        assertEquals("120 km de 130 km esperados", VehiculoDeActividadRules.recorridoTexto(u))
        assertEquals("Diego Ramírez", VehiculoDeActividadRules.respondeTexto(u))
    }

    @Test
    fun sinRegresoSeDiceElPrevistoYSinDatoUnaRaya() {
        assertEquals("Previsto 4 dic 18:00", VehiculoDeActividadRules.regresoTexto(uso().copy(regresoPrevisto = "2026-12-05T00:00:00.000Z")))
        assertEquals("—", VehiculoDeActividadRules.regresoTexto(uso()))
        assertEquals("—", VehiculoDeActividadRules.recorridoTexto(uso()))
        assertEquals("—", VehiculoDeActividadRules.salidaTexto(uso(salida = null)))
    }

    @Test
    fun losMontosSoloSeEnseñanSiLaApiLosManda() {
        val u = uso()
        assertNull(VehiculoDeActividadRules.costoViajeTexto(u))
        assertEquals("$850.00", VehiculoDeActividadRules.costoViajeTexto(u.copy(costoViaje = 850.0)))
        assertNull(VehiculoDeActividadRules.incidenciasTexto(u))
        val conIncidencias = u.copy(incidencias = listOf(IncidenciaResumenDto(id = 1), IncidenciaResumenDto(id = 2)), costoIncidencias = 3500.0)
        assertEquals("2 incidencias · $3,500.00", VehiculoDeActividadRules.incidenciasTexto(conIncidencias))
        assertEquals("1 incidencia", VehiculoDeActividadRules.incidenciasTexto(u.copy(incidencias = listOf(IncidenciaResumenDto(id = 1)))))
    }

    @Test
    fun losAvisosDeKmYLosDanosSeCuentan() {
        val u = uso().copy(
            alertasKm = listOf(AlertaKmDto(tipo = "KM_DE_MAS", mensaje = "Recorrió 40 km más de lo esperado"), AlertaKmDto(tipo = "X", mensaje = " ")),
            danos = DanosResumenDto(estatus = "REVISAR", propuestos = 2, confirmados = 1),
        )
        assertEquals(listOf("Recorrió 40 km más de lo esperado"), VehiculoDeActividadRules.avisosKm(u))
        assertEquals("2 daños por revisar", VehiculoDeActividadRules.danosPorRevisarTexto(VehiculoDeActividadRules.danosPorRevisar(u)))
        assertEquals("1 confirmado", VehiculoDeActividadRules.danosConfirmadosTexto(VehiculoDeActividadRules.danosConfirmados(u)))
        assertTrue(VehiculoDeActividadRules.tieneDanosOIncidencias(u))
        assertFalse(VehiculoDeActividadRules.tieneDanosOIncidencias(uso()))
    }
}
