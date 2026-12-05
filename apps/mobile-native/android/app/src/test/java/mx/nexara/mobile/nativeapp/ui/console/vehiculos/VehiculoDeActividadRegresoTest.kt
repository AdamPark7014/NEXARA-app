package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.MomentoRegistradoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaRefDto
import mx.nexara.mobile.nativeapp.data.api.UsoDeActividadDto
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.ActividadDeViajeDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoRefDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Registrar regreso» en la actividad: solo a quien responde por la unidad, y solo mientras la unidad sigue fuera. */
class VehiculoDeActividadRegresoTest {
    private fun uso(estatus: String = "En uso", devuelto: Boolean = false, encargado: Long? = 7L, solicitante: Long? = 5L) = UsoDeActividadDto(
        id = 1,
        estatus = estatus,
        salida = MomentoRegistradoDto(en = "2026-12-04T15:30:00Z", km = 48_000),
        devolucion = if (devuelto) MomentoRegistradoDto(en = "2026-12-04T23:00:00Z", km = 48_130) else null,
        encargado = encargado?.let { PersonaRefDto(it, "Diego") },
        solicitante = solicitante?.let { PersonaRefDto(it, "Mariana") },
    )

    @Test fun `el encargado de la unidad que sigue fuera puede registrar el regreso`() {
        assertTrue(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(), miId = 7L))
    }

    @Test fun `sin encargado responde quien la pidio`() {
        assertTrue(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(encargado = null), miId = 5L))
        assertFalse(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(encargado = null), miId = 7L))
    }

    @Test fun `otra persona, otra sesion o la unidad ya devuelta no ven el boton`() {
        assertFalse(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(), miId = 5L))
        assertFalse(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(), miId = null))
        assertFalse(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(estatus = "Devuelto", devuelto = true), miId = 7L))
        assertFalse(VehiculoDeActividadRules.puedeRegistrarRegreso(uso(encargado = null, solicitante = null), miId = 7L))
    }

    @Test fun `el aviso ya no manda a navegar cuando hay boton`() {
        assertFalse(VehiculoDeActividadRules.RECORDATORIO_FUERA_CON_BOTON.contains("Módulos"))
        assertTrue(VehiculoDeActividadRules.RECORDATORIO_FUERA.contains("Módulos › Vehículos"))
    }

    @Test fun `el flujo de regreso lleva el km de salida, el encabezado con el trabajo y es de inventario si salio de la flota`() {
        val activa = AsignacionActivaDto(
            id = 9, origen = "inventario",
            vehiculo = VehiculoRefDto(id = 3, nombre = "Nissan Frontier", placas = "TXA-12-34"),
            actividad = ActividadDeViajeDto(id = 1, titulo = "Cableado de nodos", proyecto = "Clínica Santa Elena"),
            odometroInicio = 48_000, requiereDevolucion = true,
        )
        val f = activa.flujoDeRegreso()
        assertTrue(f.devolucion)
        assertTrue(f.inventario)
        assertEquals(9L, f.id)
        assertEquals(48_000, f.kmInicio)
        assertEquals("Nissan Frontier · TXA-12-34", f.vehiculo)
        assertEquals("Regreso", f.titulo)
        assertEquals(listOf("Nissan Frontier · Cableado de nodos", "Clínica Santa Elena"), f.encabezadoRegreso)
    }

    @Test fun `una solicitud con unidad sin nombre se rotula con una frase neutra`() {
        val f = AsignacionActivaDto(id = 4, origen = "solicitud", requiereDevolucion = true).flujoDeRegreso()
        assertFalse(f.inventario)
        assertEquals("Vehículo asignado", f.vehiculo)
    }
}
