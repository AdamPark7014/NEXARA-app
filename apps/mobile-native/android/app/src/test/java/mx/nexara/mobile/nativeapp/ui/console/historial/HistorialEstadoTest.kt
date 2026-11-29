package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** Los estados de la pantalla del Historial y lo que pasa con la nota, sin Android. */
class HistorialEstadoTest {

    private fun entrada(id: Long, at: String, clase: ClaseEntrada = ClaseEntrada.CAMBIO, nota: String? = null) =
        EntradaHistorial(
            id = id,
            instante = Instant.parse(at),
            clase = clase,
            origen = OrigenEntrada.WEB,
            autorId = 5L,
            autorNombre = "Marco",
            hayAutor = true,
            titulo = "hizo algo",
            campos = emptyList(),
            nota = nota,
            motor = null,
        )

    private val vieja = entrada(1, "2026-11-28T10:00:00Z")
    private val historial = Historial("Activity", 5L, puedeComentar = true, entradas = listOf(vieja))
    private val sinRed = FalloHistorial(TipoFallo.SIN_CONEXION)

    // ── Cuál de las cuatro pantallas ────────────────────────────────────────

    @Test
    fun alAbrirSeVeElEsqueleto() {
        assertEquals(NxEstadoPantalla.CARGANDO, HistorialEstado.pantalla(HistorialUi()))
    }

    @Test
    fun conDatosSeVeLaLista() {
        val ui = HistorialEstado.cargaLista(HistorialUi(), historial)
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(ui))
        assertTrue(ui.puedeComentar)
        assertFalse(ui.cargando)
    }

    @Test
    fun sinMovimientosSeVeElVacioNoElEsqueleto() {
        val ui = HistorialEstado.cargaLista(HistorialUi(), historial.copy(entradas = emptyList()))
        assertEquals(NxEstadoPantalla.VACIO, HistorialEstado.pantalla(ui))
    }

    @Test
    fun recargarConDatosNoLosBorra() {
        val conDatos = HistorialEstado.cargaLista(HistorialUi(), historial)
        val recargando = HistorialEstado.empezarCarga(conDatos)
        assertTrue(recargando.cargando)
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(recargando))
        // Y un vacío que se recarga sigue siendo vacío: no parpadea el esqueleto.
        val vacio = HistorialEstado.empezarCarga(HistorialEstado.cargaLista(HistorialUi(), historial.copy(entradas = emptyList())))
        assertEquals(NxEstadoPantalla.VACIO, HistorialEstado.pantalla(vacio))
    }

    @Test
    fun siLaPrimeraLecturaFallaSeVeElError() {
        val ui = HistorialEstado.cargaFallida(HistorialUi(), sinRed)
        assertEquals(NxEstadoPantalla.ERROR, HistorialEstado.pantalla(ui))
        assertNull(HistorialEstado.avisoDeRecarga(ui))
    }

    @Test
    fun reintentarVuelveAlEsqueleto() {
        val ui = HistorialEstado.empezarCarga(HistorialEstado.cargaFallida(HistorialUi(), sinRed))
        assertEquals(NxEstadoPantalla.CARGANDO, HistorialEstado.pantalla(ui))
        assertNull(ui.fallo)
    }

    @Test
    fun siFallaUnaRecargaConDatosLoYaVistoSeQuedaYSeAvisa() {
        val ui = HistorialEstado.cargaFallida(HistorialEstado.cargaLista(HistorialUi(), historial), sinRed)
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(ui))
        assertEquals(listOf(vieja), ui.entradas)
        assertEquals(sinRed, HistorialEstado.avisoDeRecarga(ui))
    }

    @Test
    fun unaRecargaAutomaticaQueFallaNoAvisaNiBorra() {
        val conDatos = HistorialEstado.cargaLista(HistorialUi(), historial)
        val ui = HistorialEstado.cargaFallidaEnSilencio(HistorialEstado.empezarCarga(conDatos, limpiarFallo = false))
        assertFalse(ui.cargando)
        assertNull(HistorialEstado.avisoDeRecarga(ui))
        assertEquals(listOf(vieja), ui.entradas)
    }

    @Test
    fun unaRecargaAutomaticaNoQuitaUnAvisoQueYaEstaba() {
        val conAviso = HistorialEstado.cargaFallida(HistorialEstado.cargaLista(HistorialUi(), historial), sinRed)
        val ui = HistorialEstado.empezarCarga(conAviso, limpiarFallo = false)
        assertEquals(sinRed, ui.fallo)
    }

    @Test
    fun sinPermisoMandaAunqueHubieraDatosEnPantalla() {
        val ui = HistorialEstado.cargaFallida(
            HistorialEstado.cargaLista(HistorialUi(), historial),
            FalloHistorial(TipoFallo.SIN_PERMISO),
        )
        assertEquals(NxEstadoPantalla.ERROR, HistorialEstado.pantalla(ui))
        assertNull(HistorialEstado.avisoDeRecarga(ui))
    }

    @Test
    fun laSesionVencidaTambienBloquea() {
        val ui = HistorialEstado.cargaFallida(HistorialUi(), FalloHistorial(TipoFallo.SESION_VENCIDA))
        assertEquals(NxEstadoPantalla.ERROR, HistorialEstado.pantalla(ui))
        assertTrue(ui.fallo!!.bloquea)
    }

    @Test
    fun cargarBienOtraVezQuitaElAviso() {
        val conAviso = HistorialEstado.cargaFallida(HistorialEstado.cargaLista(HistorialUi(), historial), sinRed)
        val ui = HistorialEstado.cargaLista(conAviso, historial)
        assertNull(ui.fallo)
    }

    @Test
    fun laListaQueLlegaSeOrdena() {
        val nueva = entrada(2, "2026-11-28T12:00:00Z")
        val ui = HistorialEstado.cargaLista(HistorialUi(), historial.copy(entradas = listOf(vieja, nueva)))
        assertEquals(listOf(2L, 1L), ui.entradas.map { it.id })
    }

    // ── Doble toque y texto que no se pierde ────────────────────────────────

    private val listoParaEscribir = HistorialEstado.cargaLista(HistorialUi(), historial)

    @Test
    fun enBlancoOSinPermisoElBotonNoHaceNada() {
        assertFalse(HistorialEstado.puedeEnviar(listoParaEscribir))
        val sinPermiso = HistorialEstado.cargaLista(HistorialUi(), historial.copy(puedeComentar = false))
        assertFalse(HistorialEstado.puedeEnviar(HistorialEstado.escribir(sinPermiso, "Hola")))
    }

    @Test
    fun conTextoSePuedeEnviar() {
        assertTrue(HistorialEstado.puedeEnviar(HistorialEstado.escribir(listoParaEscribir, "Llegan el lunes.")))
    }

    @Test
    fun alEmpezarElEnvioUnSegundoToqueYaNoPuede() {
        val escrito = HistorialEstado.escribir(listoParaEscribir, "Llegan el lunes.")
        val enviando = HistorialEstado.empezarEnvio(escrito)
        assertTrue(enviando.enviando)
        assertFalse(HistorialEstado.puedeEnviar(enviando))
    }

    @Test
    fun pasadaDeQuinientosNoSePuedeEnviar() {
        assertFalse(HistorialEstado.puedeEnviar(HistorialEstado.escribir(listoParaEscribir, "a".repeat(501))))
        assertTrue(HistorialEstado.puedeEnviar(HistorialEstado.escribir(listoParaEscribir, "a".repeat(500))))
    }

    @Test
    fun siFallaElEnvioElTextoSeQuedaYSeDiceElMotivo() {
        val escrito = HistorialEstado.escribir(listoParaEscribir, "Llegan el lunes.")
        val ui = HistorialEstado.envioFallido(HistorialEstado.empezarEnvio(escrito), sinRed)
        assertEquals("Llegan el lunes.", ui.nota)
        assertFalse(ui.enviando)
        assertEquals(sinRed, ui.falloNota)
        assertTrue(HistorialFallos.mensajeDeNota(ui.falloNota!!).endsWith("Tu nota sigue aquí."))
        // Y se puede reintentar.
        assertTrue(HistorialEstado.puedeEnviar(ui))
    }

    @Test
    fun siSeLeNiegaElPermisoNoSeReintentaHastaEditar() {
        val escrito = HistorialEstado.escribir(listoParaEscribir, "Hola")
        val ui = HistorialEstado.envioFallido(HistorialEstado.empezarEnvio(escrito), FalloHistorial(TipoFallo.SIN_PERMISO))
        assertEquals("Hola", ui.nota)
        assertTrue(ui.puedeComentar)
        assertFalse(HistorialEstado.puedeEnviar(ui))
        assertTrue(HistorialEstado.puedeEnviar(HistorialEstado.escribir(ui, "Hola otra vez")))
    }

    @Test
    fun editarElTextoQuitaElErrorAnterior() {
        val ui = HistorialEstado.envioFallido(HistorialEstado.empezarEnvio(HistorialEstado.escribir(listoParaEscribir, "Hola")), sinRed)
        assertNull(HistorialEstado.escribir(ui, "Hola,").falloNota)
    }

    @Test
    fun cuandoLaNotaQuedaArribaSeVaciaElCampoYEntraPrimero() {
        val enviando = HistorialEstado.empezarEnvio(HistorialEstado.escribir(listoParaEscribir, "Llegan el lunes."))
        val creada = entrada(1001, "2026-11-28T23:00:00Z", ClaseEntrada.COMENTARIO, "Llegan el lunes.")
        val ui = HistorialEstado.envioLogrado(enviando, creada)
        assertEquals("", ui.nota)
        assertFalse(ui.enviando)
        assertNull(ui.falloNota)
        assertEquals(listOf(1001L, 1L), ui.entradas.map { it.id })
        assertEquals(1, ui.notasAgregadas)
    }

    @Test
    fun conCambiosPuestoLaNotaNuevaNoSeEscondeTrasElFiltro() {
        val enSoloCambios = HistorialEstado.elegirFiltro(listoParaEscribir, FiltroHistorial.CAMBIOS)
        val creada = entrada(1001, "2026-11-28T23:00:00Z", ClaseEntrada.COMENTARIO, "Hola")
        assertEquals(FiltroHistorial.TODOS, HistorialEstado.envioLogrado(enSoloCambios, creada).filtro)
        // Con «Notas» o «Todo» se queda como estaba.
        val enNotas = HistorialEstado.elegirFiltro(listoParaEscribir, FiltroHistorial.NOTAS)
        assertEquals(FiltroHistorial.NOTAS, HistorialEstado.envioLogrado(enNotas, creada).filtro)
    }

    @Test
    fun siLaApiNoDevuelveLaEntradaSeVaciaElCampoYSePideLaLista() {
        val enviando = HistorialEstado.empezarEnvio(HistorialEstado.escribir(listoParaEscribir, "Hola"))
        val ui = HistorialEstado.envioLogradoSinEntrada(enviando)
        assertEquals("", ui.nota)
        assertFalse(ui.enviando)
        assertEquals(1, ui.notasAgregadas)
        assertEquals(listOf(vieja), ui.entradas)
    }

    @Test
    fun siLaNotaYaEstabaSeTomaLaListaFrescaYSeVaciaElCampo() {
        val enviando = HistorialEstado.empezarEnvio(HistorialEstado.escribir(listoParaEscribir, "Hola"))
        val fresca = historial.copy(entradas = listOf(vieja, entrada(2, "2026-11-28T12:00:00Z", ClaseEntrada.COMENTARIO, "Hola")))
        val ui = HistorialEstado.envioYaRegistrado(enviando, fresca)
        assertEquals("", ui.nota)
        assertFalse(ui.enviando)
        assertEquals(listOf(2L, 1L), ui.entradas.map { it.id })
        assertEquals(1, ui.notasAgregadas)
    }

    @Test
    fun elTextoSobreviveAUnaRecargaDelHistorial() {
        val escribiendo = HistorialEstado.escribir(listoParaEscribir, "Algo a medias")
        val ui = HistorialEstado.cargaLista(HistorialEstado.empezarCarga(escribiendo), historial)
        assertEquals("Algo a medias", ui.nota)
    }

    @Test
    fun elFiltroSeCambiaSinTocarLaLista() {
        val ui = HistorialEstado.elegirFiltro(listoParaEscribir, FiltroHistorial.NOTAS)
        assertEquals(FiltroHistorial.NOTAS, ui.filtro)
        assertEquals(listoParaEscribir.entradas, ui.entradas)
    }
}
