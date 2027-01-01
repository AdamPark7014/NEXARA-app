package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ProyectoAvanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoClienteDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoCompletitudDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoHitoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * En proyectos lo que no puede fallar es el semáforo: de él depende el orden de
 * la lista y qué ve primero quien abre la pantalla con el teléfono en la mano.
 */
class ProyectosRulesTest {

    private fun proyecto(
        id: Long = 1L,
        titulo: String? = "Enlace Puebla",
        salud: String? = "EN_TIEMPO",
        etiqueta: String? = null,
        enRiesgo: Boolean? = false,
        diasDeRetraso: Int? = 0,
        diasRestantes: Int? = null,
        motivo: String? = null,
        avance: ProyectoAvanceDto? = null,
        cliente: String? = "ACME",
        responsable: String? = "Ana",
        hito: ProyectoHitoDto? = null,
        equipoCount: Int? = null,
        status: String? = null,
        completitud: ProyectoCompletitudDto? = null,
        clienteId: Long = 9L,
    ) = ProyectoResumenDto(
        id = id,
        title = titulo,
        status = status,
        client = cliente?.let { ProyectoClienteDto(id = clienteId, name = it) },
        responsable = responsable?.let { ProyectoPersonaDto(id = 8L, nombre = it) },
        proximoHito = hito,
        equipoCount = equipoCount,
        resumen = ProyectoResumenSaludDto(
            salud = salud,
            etiqueta = etiqueta,
            enRiesgo = enRiesgo,
            diasDeRetraso = diasDeRetraso,
            diasRestantes = diasRestantes,
            motivo = motivo,
            avance = avance,
            completitud = completitud,
        ),
    )

    // ── Salud ────────────────────────────────────────────────────────────────

    @Test
    fun theHealthIsReadFromTheServer() {
        assertEquals(ProyectosRules.Salud.EN_RIESGO, ProyectosRules.salud("EN_RIESGO"))
        assertEquals(ProyectosRules.Salud.RETRASADO, ProyectosRules.salud(" retrasado "))
        assertEquals(ProyectosRules.Salud.DESCONOCIDA, ProyectosRules.salud(null))
        assertEquals(ProyectosRules.Salud.DESCONOCIDA, ProyectosRules.salud("INVENTADA"))
    }

    /** Un estado que la app no conoce no se pinta como si fuera bueno. */
    @Test
    fun anUnknownHealthIsNotSilentlyGood() {
        assertEquals("Sin clasificar", ProyectosRules.etiquetaSalud(proyecto(salud = "NUEVO_ESTADO")))
    }

    @Test
    fun theServerLabelWinsWhenItComes() {
        assertEquals("En tiempo", ProyectosRules.etiquetaSalud(proyecto(etiqueta = "En tiempo")))
        assertEquals("En riesgo", ProyectosRules.etiquetaSalud(proyecto(salud = "EN_RIESGO", etiqueta = "  ")))
    }

    // ── Orden ────────────────────────────────────────────────────────────────

    /** Lo que arde primero: nadie baja veinte tarjetas buscando el retrasado. */
    @Test
    fun whatIsBurningComesFirst() {
        val lista = listOf(
            proyecto(1, "Terminado", salud = "TERMINADO"),
            proyecto(2, "En tiempo", salud = "EN_TIEMPO"),
            proyecto(3, "Retrasado", salud = "RETRASADO"),
            proyecto(4, "Riesgo", salud = "EN_RIESGO"),
            proyecto(5, "Planeado", salud = "PLANEADO"),
        )
        assertEquals(
            listOf("Retrasado", "Riesgo", "En tiempo", "Planeado", "Terminado"),
            ProyectosRules.ordenar(lista).map { it.title },
        )
    }

    // ── Filtros ──────────────────────────────────────────────────────────────

    @Test
    fun theFociAreTheWebOnes() {
        val f = ProyectosRules.Filtro.entries.map { it.etiqueta }
        assertEquals(listOf("Vigentes", "En riesgo", "Atrasados", "Datos por llenar", "Terminados", "Todos"), f)
    }

    @Test
    fun atRiskCatchesLateAtRiskAndTheServerFlag() {
        assertTrue(ProyectosRules.cumple(proyecto(salud = "RETRASADO"), ProyectosRules.Filtro.EN_RIESGO))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "EN_RIESGO"), ProyectosRules.Filtro.EN_RIESGO))
        // La bandera del servidor manda aunque la salud diga otra cosa.
        assertTrue(ProyectosRules.cumple(proyecto(salud = "EN_TIEMPO", enRiesgo = true), ProyectosRules.Filtro.EN_RIESGO))
        assertTrue(!ProyectosRules.cumple(proyecto(salud = "EN_TIEMPO"), ProyectosRules.Filtro.EN_RIESGO))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "RETRASADO"), ProyectosRules.Filtro.ATRASADOS))
        assertTrue(!ProyectosRules.cumple(proyecto(salud = "EN_RIESGO"), ProyectosRules.Filtro.ATRASADOS))
    }

    @Test
    fun currentHidesOnlyTheCancelled() {
        assertTrue(ProyectosRules.cumple(proyecto(salud = "EN_TIEMPO"), ProyectosRules.Filtro.VIGENTES))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "TERMINADO"), ProyectosRules.Filtro.VIGENTES))
        assertTrue(!ProyectosRules.cumple(proyecto(salud = "CANCELADO"), ProyectosRules.Filtro.VIGENTES))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "TERMINADO"), ProyectosRules.Filtro.TERMINADOS))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "CANCELADO"), ProyectosRules.Filtro.TODOS))
    }

    @Test
    fun dataToFillFollowsTheWeb() {
        val sinFicha = proyecto(completitud = ProyectoCompletitudDto(fichaOk = false, planOk = true))
        val enCursoSinPlan = proyecto(status = "ACTIVE", completitud = ProyectoCompletitudDto(fichaOk = true, planOk = false))
        val planeadoSinPlan = proyecto(status = "PLANNED", completitud = ProyectoCompletitudDto(fichaOk = true, planOk = false))
        assertTrue(ProyectosRules.cumple(sinFicha, ProyectosRules.Filtro.POR_LLENAR))
        assertTrue(ProyectosRules.cumple(enCursoSinPlan, ProyectosRules.Filtro.POR_LLENAR))
        assertTrue(!ProyectosRules.cumple(planeadoSinPlan, ProyectosRules.Filtro.POR_LLENAR))
        assertTrue(ProyectosRules.cumple(proyecto(salud = "INCOMPLETO"), ProyectosRules.Filtro.POR_LLENAR))
        assertTrue(!ProyectosRules.cumple(proyecto(), ProyectosRules.Filtro.POR_LLENAR))
    }

    @Test
    fun filterSearchAndClientWorkTogether() {
        val lista = listOf(
            proyecto(1, "Enlace Puebla", salud = "RETRASADO", cliente = "ACME"),
            proyecto(2, "Cámaras Angelópolis", salud = "RETRASADO", cliente = "Otro", clienteId = 7L),
            proyecto(3, "Cerrado viejo", salud = "TERMINADO", cliente = "ACME"),
        )
        assertEquals(
            listOf("Enlace Puebla"),
            ProyectosRules.aplicar(lista, ProyectosRules.Filtro.EN_RIESGO, "acme").map { it.title },
        )
        assertEquals(2, ProyectosRules.aplicar(lista, ProyectosRules.Filtro.EN_RIESGO, "").size)
        assertEquals(3, ProyectosRules.aplicar(lista, ProyectosRules.Filtro.TODOS, "  ").size)
        assertEquals(listOf(2L), ProyectosRules.aplicar(lista, ProyectosRules.Filtro.VIGENTES, "", clienteId = 7L).map { it.id })
    }

    @Test
    fun theChipsCarryTheirCount() {
        val lista = listOf(
            proyecto(1, salud = "RETRASADO", enRiesgo = true),
            proyecto(2, salud = "EN_TIEMPO"),
            proyecto(3, salud = "TERMINADO"),
            proyecto(4, salud = "CANCELADO"),
        )
        val conteos = ProyectosRules.conteos(lista)
        // Un estado sin proyectos no ocupa la fila, salvo el elegido.
        val vacios = ProyectosRules.filtrosConAlgo(emptyMap(), ProyectosRules.Filtro.ATRASADOS)
        assertEquals(listOf(ProyectosRules.Filtro.VIGENTES, ProyectosRules.Filtro.ATRASADOS, ProyectosRules.Filtro.TODOS), vacios)
        assertEquals(4, conteos[ProyectosRules.Filtro.TODOS])
        assertEquals(3, conteos[ProyectosRules.Filtro.VIGENTES])
        assertEquals(1, conteos[ProyectosRules.Filtro.EN_RIESGO])
        assertEquals(1, conteos[ProyectosRules.Filtro.ATRASADOS])
        assertEquals(1, conteos[ProyectosRules.Filtro.TERMINADOS])
    }

    @Test
    fun projectClientsPutRiskFirst() {
        val lista = listOf(
            proyecto(1, salud = "EN_TIEMPO", cliente = "Bravo", clienteId = 1L),
            proyecto(2, salud = "EN_TIEMPO", cliente = "Bravo", clienteId = 1L),
            proyecto(3, salud = "RETRASADO", cliente = "Zeta", clienteId = 2L),
            proyecto(4, salud = "TERMINADO", cliente = "Alfa", clienteId = 3L),
            proyecto(5, salud = "CANCELADO", cliente = "Cancelado", clienteId = 4L),
            proyecto(6, salud = "EN_TIEMPO", cliente = null),
        )
        val clientes = ProyectosRules.clientes(lista)
        assertEquals(listOf("Zeta", "Bravo", "Alfa"), clientes.map { it.nombre })
        assertEquals("1 abierto · 1 en riesgo", ProyectosRules.resumenCliente(clientes[0]))
        assertEquals("2 abiertos", ProyectosRules.resumenCliente(clientes[1]))
        assertEquals("Sin proyectos abiertos", ProyectosRules.resumenCliente(clientes[2]))
    }

    // ── Avance ───────────────────────────────────────────────────────────────

    /** El avance desconocido no es cero: una barra vacía diría «fracaso». */
    @Test
    fun anUnknownProgressIsNotZero() {
        assertNull(ProyectosRules.avancePct(proyecto(avance = null)))
        assertNull(ProyectosRules.avancePct(proyecto(avance = ProyectoAvanceDto(porcentaje = null))))
        assertEquals(40, ProyectosRules.avancePct(proyecto(avance = ProyectoAvanceDto(porcentaje = 40))))
        // Un porcentaje corrupto se acota en vez de desbordar la barra.
        assertEquals(100, ProyectosRules.avancePct(proyecto(avance = ProyectoAvanceDto(porcentaje = 180))))
    }

    @Test
    fun theProgressCaptionSaysWhereItComesFrom() {
        assertEquals("Sin avance que calcular", ProyectosRules.avanceTexto(proyecto(avance = null)))
        assertEquals(
            "Sin actividades ligadas",
            ProyectosRules.avanceTexto(proyecto(avance = ProyectoAvanceDto(total = 0, origen = "ninguno"))),
        )
        assertEquals(
            "Avance por cronograma",
            ProyectosRules.avanceTexto(proyecto(avance = ProyectoAvanceDto(total = 0, origen = "hitos"))),
        )
        assertEquals(
            "8 de 12 actividades",
            ProyectosRules.avanceTexto(proyecto(avance = ProyectoAvanceDto(total = 12, cerradas = 8))),
        )
        assertEquals(
            "0 de 7 actividades · 1 por revisar",
            ProyectosRules.avanceTexto(proyecto(avance = ProyectoAvanceDto(total = 7, cerradas = 0, porRevisar = 1))),
        )
    }

    // ── Plazo ────────────────────────────────────────────────────────────────

    @Test
    fun theDeadlineLineIsReadyToShowAClient() {
        assertEquals("Retrasado 6 días", ProyectosRules.plazoTexto(proyecto(diasDeRetraso = 6)))
        assertEquals("Retrasado 1 día", ProyectosRules.plazoTexto(proyecto(diasDeRetraso = 1)))
        assertEquals("Quedan 3 días", ProyectosRules.plazoTexto(proyecto(diasRestantes = 3)))
        assertEquals("Queda 1 día", ProyectosRules.plazoTexto(proyecto(diasRestantes = 1)))
        assertEquals("Vence hoy", ProyectosRules.plazoTexto(proyecto(diasRestantes = 0)))
        assertEquals("Sin fecha de fin", ProyectosRules.plazoTexto(proyecto()))
        assertEquals("Falta el alcance", ProyectosRules.plazoTexto(proyecto(motivo = "Falta el alcance")))
    }

    // ── Próximo hito y contexto ──────────────────────────────────────────────

    @Test
    fun theNextMilestoneOnlyAppearsIfItHasAName() {
        assertNull(ProyectosRules.proximoHitoTexto(proyecto(hito = null)))
        assertNull(ProyectosRules.proximoHitoTexto(proyecto(hito = ProyectoHitoDto(name = "  "))))
        assertEquals(
            "Próximo: Entrega",
            ProyectosRules.proximoHitoTexto(proyecto(hito = ProyectoHitoDto(name = "Entrega"))),
        )
    }

    @Test
    fun theDateIsShortOrAbsentButNeverInvented() {
        assertNull(ProyectosRules.fechaCorta(null))
        assertNull(ProyectosRules.fechaCorta("mañana"))
        assertNull(ProyectosRules.fechaCorta("2026-13-45"))
        assertTrue(ProyectosRules.fechaCorta("2026-09-25")!!.contains("25"))
        // Con hora también: el API manda ISO completo en varios sitios.
        assertTrue(ProyectosRules.fechaCorta("2026-09-25T10:00:00.000Z")!!.contains("25"))
    }

    @Test
    fun theContextLineJoinsClientAndOwner() {
        assertEquals("ACME · Ana", ProyectosRules.contextoTexto(proyecto()))
        assertEquals("ACME", ProyectosRules.contextoTexto(proyecto(responsable = null)))
        assertEquals(
            "Sin cliente ni responsable",
            ProyectosRules.contextoTexto(proyecto(cliente = null, responsable = null)),
        )
    }

    @Test
    fun elProyectoDelAvisoVaPrimeroAunqueElFiltroLoEsconda() {
        val a = proyecto(id = 1L)
        val b = proyecto(id = 2L)
        val escondido = proyecto(id = 3L)
        val todos = listOf(a, b, escondido)
        assertEquals(listOf(3L, 1L, 2L), ProyectosRules.conResaltado(listOf(a, b), todos, 3L).map { it.id })
        assertEquals(listOf(2L, 1L), ProyectosRules.conResaltado(listOf(a, b), todos, 2L).map { it.id })
        assertEquals(listOf(1L, 2L), ProyectosRules.conResaltado(listOf(a, b), todos, null).map { it.id })
        assertEquals(listOf(1L, 2L), ProyectosRules.conResaltado(listOf(a, b), todos, 99L).map { it.id })
    }
}
