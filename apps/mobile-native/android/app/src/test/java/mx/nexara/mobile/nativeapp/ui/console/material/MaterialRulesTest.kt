package mx.nexara.mobile.nativeapp.ui.console.material

import mx.nexara.mobile.nativeapp.data.api.MaterialActividadDto
import mx.nexara.mobile.nativeapp.data.api.MaterialPersonaDto
import mx.nexara.mobile.nativeapp.data.api.RenglonMaterialDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.ui.console.material.MaterialRules.Accion
import mx.nexara.mobile.nativeapp.ui.console.material.MaterialRules.Paso
import mx.nexara.mobile.nativeapp.ui.console.material.MaterialRules.Vista
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lo mismo que `apps/web/components/material/material.spec.tsx`: textos y pasos iguales en web, Android y iPhone. */
class MaterialRulesTest {
    private val cable = RenglonMaterialDto(id = 1, productId = 10, nombre = "Cable UTP", unidad = "m", pedida = 40.0)
    private val tubo = RenglonMaterialDto(id = 2, productId = 11, nombre = "Tubo", unidad = "pz", pedida = 12.0)
    private fun solicitud(estatus: String, vararg items: RenglonMaterialDto) =
        SolicitudMaterialDto(id = 5, estatus = estatus, usuario = MaterialPersonaDto(id = 7, nombre = "Marco"), items = items.toList())

    @Test
    fun almacenDiceLoQueEsperaRespuesta() {
        val uno = SolicitudMaterialDto(id = 1, estatus = "PENDIENTE", usuario = MaterialPersonaDto(id = 7, nombre = "Marco"))
        val apartado = uno.copy(id = 3, estatus = "APARTADO")
        val entregado = SolicitudMaterialDto(id = 2, estatus = "ENTREGADO", usuario = MaterialPersonaDto(id = 8, nombre = "Ana"))
        assertEquals("1 por aprobar", MaterialRules.enEspera(listOf(uno, entregado), miId = 1))
        assertEquals("2 por aprobar", MaterialRules.enEspera(listOf(uno, uno), miId = 1))
        assertEquals("1 por entregar · 1 por aprobar", MaterialRules.enEspera(listOf(uno, apartado), miId = 1))
        assertEquals("2 por entregar", MaterialRules.enEspera(listOf(apartado, apartado, entregado), miId = 1))
        assertNull(MaterialRules.enEspera(listOf(entregado), miId = 1))
        assertNull(MaterialRules.enEspera(emptyList(), miId = 1))
        // Nadie aprueba lo suyo; entregar lo ya apartado sí espera.
        assertNull(MaterialRules.enEspera(listOf(uno), miId = 7))
        assertEquals("1 por entregar", MaterialRules.enEspera(listOf(uno, apartado), miId = 7))
    }

    @Test
    fun `cada quien ve solo el paso que le toca`() {
        fun a(estatus: String, yo: Long, opera: Boolean) = MaterialRules.acciones(solicitud(estatus), yo, opera)
        assertEquals(listOf(Accion.APROBAR, Accion.RECHAZAR), a("PENDIENTE", 1, true))
        assertEquals(listOf(Accion.CANCELAR), a("PENDIENTE", 7, false))
        // Nadie aprueba lo suyo, aunque opere el almacén.
        assertEquals(listOf(Accion.CANCELAR), a("PENDIENTE", 7, true))
        assertEquals(listOf(Accion.ENTREGAR, Accion.CANCELAR), a("APARTADO", 1, true))
        assertTrue(a("APARTADO", 7, false).isEmpty())
        assertEquals(listOf(Accion.COMPROBAR), a("ENTREGADO", 7, false))
        assertTrue(a("ENTREGADO", 1, true).isEmpty())
        assertEquals(listOf(Accion.RECIBIR), a("POR_DEVOLVER", 1, true))
        listOf("CERRADO", "RECHAZADO", "CANCELADO", "ALGO_NUEVO").forEach { assertTrue(a(it, 7, true).isEmpty()) }
    }

    @Test
    fun `solo los metros llevan fraccion`() {
        assertEquals(12.5, MaterialRules.cantidad("12,5", "m")!!, 0.0)
        assertNull(MaterialRules.cantidad("12.5", "pz"))
        assertEquals(12.0, MaterialRules.cantidad(" 12 ", "pz")!!, 0.0)
        listOf("", "-1", "1.234", "doce").forEach { assertNull(MaterialRules.cantidad(it, "m")) }
        assertEquals("1,200 pz", MaterialRules.conUnidad(1200.0, "pz"))
        assertEquals("2 cajas", MaterialRules.conUnidad(2.0, "Caja"))
        assertEquals("1200", MaterialRules.comoTexto(1200.0))
        assertEquals("30.5", MaterialRules.comoTexto(30.5))
    }

    @Test
    fun `como va cada renglon en una linea`() {
        assertEquals("40 m", MaterialRules.comoVa(cable))
        assertEquals("pidió 40 m, no se surtió", MaterialRules.comoVa(cable.copy(apartada = 0.0)))
        assertEquals("30.5 m de 40 m", MaterialRules.comoVa(cable.copy(apartada = 30.5)))
        assertEquals("30.5 m de 40 m · usó 25 m, regresa 5.5 m", MaterialRules.comoVa(cable.copy(apartada = 30.5, usada = 25.0)))
        assertEquals("40 m · usó 25 m, regresó 15 m", MaterialRules.comoVa(cable.copy(apartada = 40.0, usada = 25.0, devuelta = 15.0)))
        assertEquals("12 pz · se usó todo", MaterialRules.comoVa(tubo.copy(apartada = 12.0, usada = 12.0)))
    }

    @Test
    fun `asignar no deja pasar de lo que hay, pedir si`() {
        assertEquals("Solo hay 10 pz", MaterialRules.problemaAlElegir("11", "pz", 10.0, asigna = true))
        assertNull(MaterialRules.problemaAlElegir("11", "pz", 10.0, asigna = false))
        assertEquals("Va por pieza completa", MaterialRules.problemaAlElegir("1.5", "pz", 10.0, asigna = false))
        assertEquals("Escribe metros, ej. 12.5", MaterialRules.problemaAlElegir("x", "m", 10.0, asigna = false))
        assertEquals("Tiene que ser más de cero", MaterialRules.problemaAlElegir("0", "m", 10.0, asigna = false))
        assertNull(MaterialRules.problemaAlElegir("", "m", 10.0, asigna = true))
    }

    @Test
    fun `aprobar propone lo que alcanza y no deja surtir nada`() {
        val x = solicitud("PENDIENTE", cable, tubo).copy(disponibles = mapOf("10" to 30.0, "11" to 50.0))
        assertEquals(30.0, MaterialRules.propuesta(Paso.APROBAR, cable, x), 0.0)
        assertEquals(12.0, MaterialRules.propuesta(Paso.APROBAR, tubo, x), 0.0)
        assertEquals("Pide 40 m · hay 30 m", MaterialRules.detalle(Paso.APROBAR, cable, x))
        assertNull(MaterialRules.falta(Paso.APROBAR, x, mapOf(1L to "30", 2L to "0"), 0))
        assertEquals("Cable UTP: son 30 m como máximo.", MaterialRules.falta(Paso.APROBAR, x, mapOf(1L to "31", 2L to "0"), 0))
        assertEquals("Tubo: va por pieza completa.", MaterialRules.falta(Paso.APROBAR, x, mapOf(1L to "30", 2L to "1.5"), 0))
        assertEquals("Surte al menos un artículo, o recházala.", MaterialRules.falta(Paso.APROBAR, x, mapOf(1L to "0", 2L to "0"), 0))
    }

    @Test
    fun `entregar y comprobar piden foto y saltan lo que no se surtio`() {
        val x = solicitud("APARTADO", cable.copy(apartada = 30.5), tubo.copy(apartada = 0.0))
        assertEquals(listOf(1L), MaterialRules.renglones(Paso.ENTREGAR, x).map { it.id })
        assertEquals("Falta una foto.", MaterialRules.falta(Paso.ENTREGAR, x, emptyMap(), 0))
        assertNull(MaterialRules.falta(Paso.ENTREGAR, x, emptyMap(), 1))
        assertEquals("Falta una foto.", MaterialRules.falta(Paso.COMPROBAR, x, mapOf(1L to "25"), 0))
        assertNull(MaterialRules.falta(Paso.COMPROBAR, x, mapOf(1L to "25"), 1))
    }

    @Test
    fun `al recibir entra solo lo que falta por regresar`() {
        val x = solicitud("POR_DEVOLVER", cable.copy(apartada = 30.5, usada = 25.0), tubo.copy(apartada = 12.0, usada = 12.0))
        assertEquals(listOf(1L), MaterialRules.renglones(Paso.RECIBIR, x).map { it.id })
        assertEquals("Debe regresar 5.5 m", MaterialRules.detalle(Paso.RECIBIR, x.items!!.first(), x))
        assertNull(MaterialRules.falta(Paso.RECIBIR, x, mapOf(1L to "5.5"), 0))
    }

    @Test
    fun `las vistas dependen de quien opera`() {
        assertEquals(listOf(Vista.MIO), MaterialRules.vistas(opera = false, pide = true))
        assertEquals(Vista.entries.toList(), MaterialRules.vistas(opera = true, pide = true))
        assertEquals(listOf(Vista.ABIERTAS, Vista.TODAS), MaterialRules.vistas(opera = true, pide = false))
    }

    @Test
    fun `los textos dicen de quien es y que sigue`() {
        val x = solicitud("APARTADO").copy(asignadoPor = MaterialPersonaDto(id = 1, nombre = "Hugo"), actividad = MaterialActividadDto(titulo = "Cámaras norte"), para = "Operativo")
        assertEquals("Te lo asignó Hugo", MaterialRules.quienAsigno(x, 7))
        assertEquals("Lo asignó Hugo", MaterialRules.quienAsigno(x, 1))
        assertEquals("Cámaras norte", MaterialRules.trabajo(x))
        assertEquals("Operativo", MaterialRules.trabajo(x.copy(actividad = null)))
        assertEquals("Pasa por él al almacén.", MaterialRules.queSigue(x, 7, opera = false))
        assertNull(MaterialRules.queSigue(x, 1, opera = true))
        assertEquals("Lo pediste tú: lo aprueba dirección.", MaterialRules.queSigue(solicitud("PENDIENTE"), 7, opera = true))
    }
}
