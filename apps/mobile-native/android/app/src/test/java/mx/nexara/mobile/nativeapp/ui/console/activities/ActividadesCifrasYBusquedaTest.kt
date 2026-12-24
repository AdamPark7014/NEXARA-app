package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: las cifras abren su lista filtrada y Actividades se busca (Mis actividades y Mi equipo). */
class ActividadesCifrasYBusquedaTest {
    @Test
    fun sinCifraElegidaSeVeTodoComoSiempre() {
        val s = ActividadesUx.seccionesVisibles(null)
        assertTrue(s.porHacer && s.seguimiento && s.hechasHoy)
        assertFalse("Hechas hoy sigue plegada hasta que se pide", s.hechasHoyAbiertas)
    }

    @Test
    fun cadaCifraAbreSoloSuLista() {
        val porHacer = ActividadesUx.seccionesVisibles(ActividadesUx.METRICA_POR_HACER)
        assertTrue(porHacer.porHacer); assertFalse(porHacer.seguimiento); assertFalse(porHacer.hechasHoy)

        val seguimiento = ActividadesUx.seccionesVisibles(ActividadesUx.METRICA_SEGUIMIENTO)
        assertFalse(seguimiento.porHacer); assertTrue(seguimiento.seguimiento); assertFalse(seguimiento.hechasHoy)

        val hechas = ActividadesUx.seccionesVisibles(ActividadesUx.METRICA_HECHAS)
        assertFalse(hechas.porHacer); assertFalse(hechas.seguimiento); assertTrue(hechas.hechasHoy)
        assertTrue("al tocar «Hechas hoy» su lista se abre sola", hechas.hechasHoyAbiertas)
    }

    @Test
    fun unaCifraDesconocidaNoEscondeNada() {
        assertEquals(ActividadesUx.seccionesVisibles(null), ActividadesUx.seccionesVisibles("otra"))
    }

    @Test
    fun tocarLaCifraElegidaLaSuelta() {
        assertEquals("hechas_hoy", ActividadesUx.alternarSeleccion(null, "hechas_hoy"))
        assertNull(ActividadesUx.alternarSeleccion("hechas_hoy", "hechas_hoy"))
        assertEquals("seguimiento", ActividadesUx.alternarSeleccion("hechas_hoy", "seguimiento"))
    }

    @Test
    fun cadaListaVaciaDiceCualEs() {
        assertEquals("Nada por hacer", ActividadesUx.tituloVacio(ActividadesUx.METRICA_POR_HACER))
        assertEquals("Nada hecho hoy", ActividadesUx.tituloVacio(ActividadesUx.METRICA_HECHAS))
        assertEquals("Nada en seguimiento", ActividadesUx.tituloVacio(ActividadesUx.METRICA_SEGUIMIENTO))
        assertEquals("Nada por mostrar", ActividadesUx.tituloVacio(null))
    }

    @Test
    fun reordenarSoloConLaColaCompletaALaVista() {
        assertTrue(ActividadesUx.puedeReordenar(true, "", null))
        assertTrue(ActividadesUx.puedeReordenar(true, "  ", ActividadesUx.METRICA_POR_HACER))
        assertFalse("con una búsqueda los lugares no son los de la cola", ActividadesUx.puedeReordenar(true, "bomba", null))
        assertFalse(ActividadesUx.puedeReordenar(true, "", ActividadesUx.METRICA_HECHAS))
        assertFalse(ActividadesUx.puedeReordenar(false, "", null))
    }

    @Test
    fun laPizarraFiltraPorLaCifraTocadaYLaSuelta() {
        assertEquals(EquipoAro.ATRASADO, ActividadesUx.alternarAro(null, "atrasado"))
        assertNull(ActividadesUx.alternarAro(EquipoAro.ATRASADO, "atrasado"))
        assertEquals(EquipoAro.LIBRE, ActividadesUx.alternarAro(EquipoAro.ATRASADO, "libre"))
        assertEquals("una clave que no es de la pizarra no cambia nada", EquipoAro.LIBRE, ActividadesUx.alternarAro(EquipoAro.LIBRE, "otra"))
    }

    private val mias = listOf(
        MyActivityItemDto(id = 1, anNumber = "AN-0042", titulo = "Revisar cámaras", cliente = "Clínica Santa Elena", proyecto = "CCTV Fase 2"),
        MyActivityItemDto(id = 2, anNumber = "AN-0043", titulo = "Cotizar control de acceso", cliente = "Hotel Atlixco"),
        MyActivityItemDto(id = 3, anNumber = "AN-0044", titulo = "Mantenimiento NVR", cliente = "Clínica Santa Elena"),
    )

    @Test
    fun misActividadesSeBuscanPorTituloFolioClienteOProyecto() {
        assertSame(mias, ActividadesUx.buscarMias(mias, ""))
        assertEquals(listOf(1L), ActividadesUx.buscarMias(mias, "camaras").map { it.id })
        assertEquals(listOf(2L), ActividadesUx.buscarMias(mias, "an-0043").map { it.id })
        assertEquals(listOf(1L, 3L), ActividadesUx.buscarMias(mias, "clinica").map { it.id })
        assertEquals(listOf(1L), ActividadesUx.buscarMias(mias, "clínica fase").map { it.id })
        assertTrue(ActividadesUx.buscarMias(mias, "zzz").isEmpty())
    }

    private val equipo = listOf(
        TeamBoardUserDto(id = 1, nombre = "Ana Pérez", puesto = "Instaladora", openActivities = listOf(TeamBoardOpenActivityDto(id = 9, anNumber = "AN-0100", titulo = "Tender cable", cliente = "Hotel Atlixco"))),
        TeamBoardUserDto(id = 2, nombre = "Luis Gómez", puesto = "Soporte"),
    )

    @Test
    fun miEquipoSeBuscaPorNombrePuestoOLoQueTieneAbierto() {
        assertSame(equipo, ActividadesUx.buscarEquipo(equipo, ""))
        assertEquals(listOf(1L), ActividadesUx.buscarEquipo(equipo, "ana").map { it.id })
        assertEquals(listOf(2L), ActividadesUx.buscarEquipo(equipo, "soporte").map { it.id })
        assertEquals(listOf(1L), ActividadesUx.buscarEquipo(equipo, "hotel").map { it.id })
        assertEquals(listOf(1L), ActividadesUx.buscarEquipo(equipo, "AN-0100").map { it.id })
        assertTrue(ActividadesUx.buscarEquipo(equipo, "zzz").isEmpty())
    }
}
