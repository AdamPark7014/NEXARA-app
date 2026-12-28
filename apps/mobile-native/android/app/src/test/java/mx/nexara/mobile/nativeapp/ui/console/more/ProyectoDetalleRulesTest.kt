package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ClienteComercialDto
import mx.nexara.mobile.nativeapp.data.api.MovidasAComercialDto
import mx.nexara.mobile.nativeapp.data.api.PasadoAComercialDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoAlcanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoEtapaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoMiPapelDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProyectoDetalleRulesTest {
    @Test
    fun `las pestanas son las de la web, con su numero`() {
        val p = ProyectoDetalleDto(
            milestones = listOf(ProyectoEtapaDto(id = 1), ProyectoEtapaDto(id = 9, status = "CANCELADO")),
            activities = listOf(ProyectoActividadDto(id = 2)),
        )
        assertEquals(
            listOf("Resumen", "Cronograma", "Alcance", "Requerimientos", "Equipo", "Documentos", "Actividades"),
            ProyectoDetalleRules.secciones(p).map { it.etiqueta },
        )
        assertEquals(1, ProyectoDetalleRules.conteo(p, ProyectoDetalleRules.Seccion.CRONOGRAMA))
        assertEquals(0, ProyectoDetalleRules.conteo(p, ProyectoDetalleRules.Seccion.EQUIPO))
        assertEquals(null, ProyectoDetalleRules.conteo(p, ProyectoDetalleRules.Seccion.RESUMEN))
    }

    // Adam 18-12-2026: «que un proyecto solo vea lo que tiene que ver» (API 438f101).
    @Test
    fun `quien no gestiona ve Resumen, Documentos y Actividades, y sin dinero`() {
        val liz = ProyectoDetalleDto(miPapel = ProyectoMiPapelDto(gestiona = false, veDinero = false))
        assertEquals(listOf("Resumen", "Documentos", "Actividades"), ProyectoDetalleRules.secciones(liz).map { it.etiqueta })
        assertFalse(ProyectoDetalleRules.gestiona(liz))
        assertFalse(ProyectoDetalleRules.veDinero(liz))
        val contadora = ProyectoDetalleDto(miPapel = ProyectoMiPapelDto(gestiona = false, veDinero = true))
        assertTrue(ProyectoDetalleRules.veDinero(contadora))
        // API vieja sin miPapel: como antes.
        val viejo = ProyectoDetalleDto()
        assertTrue(ProyectoDetalleRules.gestiona(viejo))
        assertTrue(ProyectoDetalleRules.veDinero(viejo))
        assertEquals(7, ProyectoDetalleRules.secciones(viejo).size)
    }

    @Test
    fun `la cronologia marca hecha, actual y vencida`() {
        val etapas = listOf(
            ProyectoEtapaDto(id = 1, name = "Levantamiento", orden = 1, status = "CUMPLIDO", actualDate = "2026-12-01T00:00:00.000Z"),
            ProyectoEtapaDto(id = 2, name = "Planos", orden = 2, status = "PENDIENTE", plannedDate = "2026-12-10T00:00:00.000Z"),
            ProyectoEtapaDto(id = 3, name = "Planeación", orden = 3, status = "PENDIENTE", plannedDate = "2026-12-30T00:00:00.000Z"),
            ProyectoEtapaDto(id = 4, name = "Extra", orden = 4, status = "CANCELADO"),
        )
        assertTrue(ProyectoDetalleRules.tieneCronologia(etapas))
        val pasos = ProyectoDetalleRules.cronologia(etapas, "2026-12-13")
        assertEquals(listOf("Levantamiento", "Planos", "Planeación"), pasos.map { it.etiqueta })
        assertEquals(
            listOf(ProyectoDetalleRules.EstadoPaso.HECHO, ProyectoDetalleRules.EstadoPaso.ACTUAL, ProyectoDetalleRules.EstadoPaso.PENDIENTE),
            pasos.map { it.estado },
        )
        assertTrue(pasos[0].pista.startsWith("Cumplida el"))
        assertTrue(pasos[1].pista.startsWith("Venció el"))
        // Cerrado: ninguna es la actual.
        assertFalse(ProyectoDetalleRules.cronologia(etapas, "2026-12-13", cerrado = true).any { it.estado == ProyectoDetalleRules.EstadoPaso.ACTUAL })
        // Una sola etapa no es cronología.
        assertFalse(ProyectoDetalleRules.tieneCronologia(etapas.take(1)))
    }

    @Test
    fun `los botones de estado son los de la web`() {
        val planeado = ProyectoDetalleRules.accionesDeEstado("PLANNED")
        assertEquals(listOf("Arrancar proyecto", "Poner en pausa", "Cancelar proyecto"), planeado.map { it.etiqueta })
        assertEquals("ACTIVE", ProyectoDetalleRules.accionPrincipal(planeado, "PLANNED", hayPaso = false)?.hacia)
        // El único botón lleno es el del paso; arrancar queda en «⋯».
        assertEquals(null, ProyectoDetalleRules.accionPrincipal(planeado, "PLANNED", hayPaso = true))
        assertEquals("Reanudar", ProyectoDetalleRules.accionPrincipal(ProyectoDetalleRules.accionesDeEstado("ON_HOLD"), "ON_HOLD", hayPaso = true)?.etiqueta)
        assertTrue(planeado.last().pideMotivo && planeado.last().peligro)
        val enCurso = ProyectoDetalleRules.accionesDeEstado("ACTIVE")
        assertEquals(null, ProyectoDetalleRules.accionPrincipal(enCurso, "ACTIVE", hayPaso = false)?.hacia)
        assertTrue(enCurso.first { it.hacia == "COMPLETED" }.pideFechaDeEntrega)
        assertEquals(listOf("Reabrir"), ProyectoDetalleRules.accionesDeEstado("COMPLETED").map { it.etiqueta })
        assertEquals(emptyList<Any>(), ProyectoDetalleRules.accionesDeEstado(null))
    }

    @Test
    fun `el siguiente paso sigue a la web`() {
        val sinActividades = ProyectoDetalleDto(status = "PLANNED")
        assertEquals(ProyectoDetalleRules.AccionDePaso.ACTIVIDAD, ProyectoDetalleRules.siguientePaso(sinActividades)?.accion)
        assertEquals("Falta decidir quién hace qué y cuándo.", ProyectoDetalleRules.siguientePaso(sinActividades)?.texto)
        val conActividad = ProyectoDetalleDto(status = "PLANNED", activities = listOf(ProyectoActividadDto(id = 1)))
        assertEquals("Siguiente paso: arrancar", ProyectoDetalleRules.siguientePaso(conActividad)?.titulo)
        assertEquals(null, ProyectoDetalleRules.siguientePaso(conActividad.copy(status = "ACTIVE")))
        val entregado = ProyectoDetalleDto(
            status = "COMPLETED",
            cotizacion = mx.nexara.mobile.nativeapp.data.api.ProyectoCotizacionRefDto(id = 7, quoteNumber = "COT-7"),
        )
        assertEquals(ProyectoDetalleRules.AccionDePaso.FACTURAR, ProyectoDetalleRules.siguientePaso(entregado)?.accion)
        assertEquals(null, ProyectoDetalleRules.siguientePaso(entregado.copy(factura = mx.nexara.mobile.nativeapp.data.api.ProyectoFacturaDto(estado = "FACTURADA"))))
        assertEquals(null, ProyectoDetalleRules.siguientePaso(ProyectoDetalleDto(status = "CANCELLED")))
    }

    @Test
    fun `al plan le falta fecha, equipo y requerimientos`() {
        val p = ProyectoDetalleDto(status = "PLANNED")
        assertEquals(
            listOf("Fecha de entrega", "Equipo de trabajo", "Requerimientos del sitio"),
            ProyectoDetalleRules.faltantes(p).map { it.etiqueta },
        )
        assertEquals(ProyectoDetalleRules.Seccion.EQUIPO, ProyectoDetalleRules.faltantes(p)[1].seccion)
        assertEquals(emptyList<Any>(), ProyectoDetalleRules.faltantes(p.copy(status = "COMPLETED")))
    }

    @Test
    fun `el alcance va en el orden de la web y cada grupo por su orden`() {
        val grupos = ProyectoDetalleRules.alcancePorTipo(
            listOf(
                ProyectoAlcanceDto(id = 1, kind = "SUPUESTO", orden = 1),
                ProyectoAlcanceDto(id = 2, kind = "ENTREGABLE", orden = 2),
                ProyectoAlcanceDto(id = 3, kind = "ENTREGABLE", orden = 1),
                ProyectoAlcanceDto(id = 4, kind = "EXCLUSION", orden = 1),
            ),
        )
        assertEquals(listOf("Qué entregamos", "Qué no incluye", "De qué partimos"), grupos.map { it.first })
        assertEquals(listOf(3L, 2L), grupos.first().second.map { it.id })
    }

    @Test
    fun `las etapas van por su orden y las que no tienen, al final`() {
        val r = ProyectoDetalleRules.etapasEnOrden(
            listOf(ProyectoEtapaDto(id = 1), ProyectoEtapaDto(id = 2, orden = 2), ProyectoEtapaDto(id = 3, orden = 1)),
        )
        assertEquals(listOf(3L, 2L, 1L), r.map { it.id })
    }

    @Test
    fun `la etapa actual es la que esta en curso o la primera que falta`() {
        val etapas = listOf(
            ProyectoEtapaDto(id = 1, name = "Levantamiento", orden = 1, status = "CUMPLIDO"),
            ProyectoEtapaDto(id = 2, name = "Planos", orden = 2, status = "PENDIENTE"),
            ProyectoEtapaDto(id = 3, name = "Ejecución", orden = 3, status = "EN_CURSO"),
            ProyectoEtapaDto(id = 4, name = "Extra", orden = 4, status = "CANCELADO"),
        )
        assertEquals("Ejecución", ProyectoDetalleRules.nombreDeEtapaActual(etapas))
        assertEquals("1 de 3 cumplidas", ProyectoDetalleRules.conteoDeEtapas(etapas))
        // Sin ninguna en curso, la primera pendiente.
        assertEquals("Planos", ProyectoDetalleRules.nombreDeEtapaActual(etapas.filter { it.id != 3L }))
        // Todas cumplidas y sin etapas.
        assertEquals("Todas cumplidas", ProyectoDetalleRules.nombreDeEtapaActual(etapas.take(1)))
        assertEquals(null, ProyectoDetalleRules.nombreDeEtapaActual(emptyList()))
        assertEquals(null, ProyectoDetalleRules.conteoDeEtapas(null))
    }

    @Test
    fun `cambiar de estado no ofrece el actual y cancelar pide motivo`() {
        assertFalse("ACTIVE" in ProyectoDetalleRules.estadosPosibles("ACTIVE"))
        assertEquals(4, ProyectoDetalleRules.estadosPosibles("ACTIVE").size)
        assertFalse(ProyectoDetalleRules.motivoValido("CANCELLED", "  "))
        assertTrue(ProyectoDetalleRules.motivoValido("CANCELLED", "El cliente desistió"))
        assertTrue(ProyectoDetalleRules.motivoValido("ON_HOLD", ""))
    }

    @Test
    fun `las etiquetas son las de la web`() {
        assertEquals("En curso", ProyectoDetalleRules.etiquetaEstado("ACTIVE"))
        assertEquals("Cumplida", ProyectoDetalleRules.etiquetaEtapa("CUMPLIDO"))
        assertEquals("Listo", ProyectoDetalleRules.etiquetaRequerimiento("CUMPLIDO"))
        assertEquals("Instalador", ProyectoDetalleRules.etiquetaRol(null, "INSTALADOR"))
        assertEquals("Jefe de obra", ProyectoDetalleRules.etiquetaRol("Jefe de obra", "INSTALADOR"))
    }

    @Test
    fun `pasar a Comercial dice que se movio y a quien`() {
        val r = PasadoAComercialDto(ClienteComercialDto("IPADE"), MovidasAComercialDto(actividades = 3, cotizaciones = 1, documentos = 0))
        assertEquals("Quedó con «IPADE»: 3 actividades y 1 cotización.", ProyectoDetalleRules.avisoDeComercial(r))
        assertEquals("Quedó con su cliente comercial. No tenía nada más que mover.", ProyectoDetalleRules.avisoDeComercial(PasadoAComercialDto()))
        assertTrue(ProyectoDetalleRules.preguntaComercial(" ").contains("comercial de su cliente, con"))
    }
}
