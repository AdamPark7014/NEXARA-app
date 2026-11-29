package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * Lo que pasa en la pantalla cuando una nota se escribe sin señal: queda «por enviar», no se
 * duplica, se confirma al volver la conexión y, si nunca llegó, no se pierde. Sin Android.
 */
class HistorialEstadoColaTest {

    private val yo = 5L

    private fun entrada(id: Long, at: String, nota: String? = null, autorId: Long = yo) = EntradaHistorial(
        id = id,
        instante = Instant.parse(at),
        clase = if (nota != null) ClaseEntrada.COMENTARIO else ClaseEntrada.CAMBIO,
        origen = OrigenEntrada.APP,
        autorId = autorId,
        autorNombre = "Marco",
        hayAutor = true,
        titulo = if (nota != null) "comentó" else "hizo algo",
        campos = emptyList(),
        nota = nota,
        motor = null,
    )

    private fun ms(at: String) = Instant.parse(at).toEpochMilli()

    private val vieja = entrada(1, "2026-11-28T10:00:00Z")
    private val historial = Historial("Activity", 12L, puedeComentar = true, entradas = listOf(vieja))

    private fun nota(id: String = "m1", texto: String = "Llegan el lunes.", creada: String = "2026-11-28T16:00:00Z") =
        NotaPendiente(id, texto, ms(creada))

    /** La pantalla de quien ya miró el historial y puede escribir. */
    private val lista = HistorialEstado.cargaLista(HistorialUi(yoId = yo, yoNombre = "Marco"), historial)

    // ── Sin la cola, todo es igual que antes ───────────────────────────────

    @Test
    fun sinNotasGuardadasLaPantallaEsLaDeSiempre() {
        val estados = listOf(
            HistorialUi(),
            HistorialUi(cargando = false, fallo = FalloHistorial(TipoFallo.SIN_CONEXION)),
            HistorialUi(cargando = false, fallo = FalloHistorial(TipoFallo.SIN_PERMISO)),
            HistorialUi(cargando = false, fallo = FalloHistorial(TipoFallo.SESION_VENCIDA)),
            lista,
            HistorialEstado.cargaLista(HistorialUi(), historial.copy(entradas = emptyList())),
            HistorialEstado.cargaFallida(lista, FalloHistorial(TipoFallo.SIN_CONEXION)),
            HistorialEstado.empezarCarga(lista),
        )
        estados.forEach { ui ->
            // La regla de antes, escrita aparte: lo nuevo no puede cambiarla cuando no hay notas guardadas.
            val antes = if (ui.fallo?.bloquea == true) {
                NxEstadoPantalla.ERROR
            } else {
                nxEstadoPantalla(
                    cargando = ui.cargando && !ui.cargado,
                    error = if (ui.cargado) null else ui.fallo?.let { HistorialFallos.mensaje(it) },
                    hayDatos = ui.cargado && ui.entradas.isNotEmpty(),
                )
            }
            assertEquals(antes, HistorialEstado.pantalla(ui))
            assertEquals(ui.fallo?.takeIf { ui.cargado && !it.bloquea }, HistorialEstado.avisoDeRecarga(ui))
            assertFalse(HistorialEstado.hayNotasLocales(ui))
            assertTrue(HistorialEstado.notasPorEnviar(ui).isEmpty())
        }
    }

    @Test
    fun sinNotasGuardadasUnaColaVaciaNoCambiaNada() {
        assertEquals(lista, HistorialEstado.colaCambio(lista, emptyList()))
        assertFalse(HistorialEstado.salieronDeLaCola(lista, emptyList()))
        assertEquals(lista, HistorialEstado.confirmarEntregas(lista, listOf(vieja), yo))
    }

    @Test
    fun conSenalElEnvioDeSiempreNoTocaLaCola() {
        val escrito = HistorialEstado.escribir(lista, "Llegan el lunes.")
        val creada = entrada(1001, "2026-11-28T16:01:00Z", "Llegan el lunes.")
        val ui = HistorialEstado.envioLogrado(HistorialEstado.empezarEnvio(escrito), creada)
        assertTrue(ui.pendientes.isEmpty())
        assertTrue(ui.porConfirmar.isEmpty())
        assertTrue(ui.perdidas.isEmpty())
        assertEquals(listOf(1001L, 1L), ui.entradas.map { it.id })
    }

    // ── Sin señal: la nota queda en el teléfono ────────────────────────────

    @Test
    fun alQuedarEnLaColaSeVaciaElCampoYNoSeAgregaAlHistorial() {
        val escrito = HistorialEstado.escribir(lista, "Llegan el lunes.")
        val enviando = HistorialEstado.empezarEnvio(escrito)
        val ui = HistorialEstado.colaCambio(HistorialEstado.envioEnCola(enviando), listOf(nota()))
        assertEquals("", ui.nota)
        assertFalse(ui.enviando)
        assertNull(ui.falloNota)
        assertEquals(1, ui.notasAgregadas)
        // El historial del servidor no cambió: la nota todavía no existe allá.
        assertEquals(listOf(vieja), ui.entradas)
        assertEquals(listOf(nota()), ui.pendientes)
    }

    @Test
    fun laNotaPorEnviarSeVeEncimaDelHistorial() {
        val ui = HistorialEstado.colaCambio(lista, listOf(nota()))
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(ui))
        assertEquals(listOf(nota() to false), HistorialEstado.notasPorEnviar(ui))
    }

    @Test
    fun conSoloNotasPorEnviarYSinMovimientosNoSeVeElVacio() {
        val vacio = HistorialEstado.cargaLista(HistorialUi(yoId = yo), historial.copy(entradas = emptyList()))
        assertEquals(NxEstadoPantalla.VACIO, HistorialEstado.pantalla(vacio))
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(HistorialEstado.colaCambio(vacio, listOf(nota()))))
    }

    @Test
    fun alReabrirSinSenalLasNotasGuardadasSiSeVenAunqueElHistorialNoCargue() {
        val sinLeer = HistorialEstado.cargaFallida(HistorialUi(yoId = yo), FalloHistorial(TipoFallo.SIN_CONEXION))
        assertEquals(NxEstadoPantalla.ERROR, HistorialEstado.pantalla(sinLeer))
        val ui = HistorialEstado.colaCambio(sinLeer, listOf(nota()))
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(ui))
        // Y el aviso no promete lo que nunca se vio.
        val aviso = HistorialEstado.avisoDeRecarga(ui)
        assertEquals(TipoFallo.SIN_CONEXION, aviso?.tipo)
        assertEquals("Sin conexión. Tus notas guardadas siguen aquí.", HistorialFallos.avisoConDatos(aviso!!, historialVisto = false))
        assertEquals("Sin conexión. Lo que ya habías visto sigue aquí.", HistorialFallos.avisoConDatos(aviso))
    }

    @Test
    fun alReabrirSinSenalMientrasCargaNoSeEnseniaElEsqueleto() {
        val cargando = HistorialUi(yoId = yo)
        assertEquals(NxEstadoPantalla.CARGANDO, HistorialEstado.pantalla(cargando))
        assertEquals(NxEstadoPantalla.CONTENIDO, HistorialEstado.pantalla(HistorialEstado.colaCambio(cargando, listOf(nota()))))
    }

    @Test
    fun sinPermisoOConSesionVencidaManda_aunqueHayaNotasGuardadas() {
        listOf(TipoFallo.SIN_PERMISO, TipoFallo.SESION_VENCIDA).forEach { tipo ->
            val ui = HistorialEstado.cargaFallida(HistorialEstado.colaCambio(lista, listOf(nota())), FalloHistorial(tipo))
            assertEquals(NxEstadoPantalla.ERROR, HistorialEstado.pantalla(ui))
            assertNull(HistorialEstado.avisoDeRecarga(ui))
        }
    }

    @Test
    fun conCambiosPuestoNoSeMuestranLasNotasPorEnviarYAlEnviarlasSePasaATodo() {
        val enCambios = HistorialEstado.elegirFiltro(HistorialEstado.colaCambio(lista, listOf(nota())), FiltroHistorial.CAMBIOS)
        assertTrue(HistorialEstado.notasPorEnviar(enCambios).isEmpty())
        // Pero si la persona escribe otra con «Cambios» puesto, la ve: el filtro pasa a «Todo».
        val escrita = HistorialEstado.empezarEnvio(HistorialEstado.escribir(enCambios, "Otra"))
        assertEquals(FiltroHistorial.TODOS, HistorialEstado.envioEnCola(escrita).filtro)
        // Con «Notas» sí se ven.
        val enNotas = HistorialEstado.elegirFiltro(HistorialEstado.colaCambio(lista, listOf(nota())), FiltroHistorial.NOTAS)
        assertEquals(1, HistorialEstado.notasPorEnviar(enNotas).size)
    }

    @Test
    fun lasNotasPorEnviarVanDeLaMasVieja_aLaMasNueva() {
        val dos = listOf(
            nota(id = "b", texto = "Segunda", creada = "2026-11-28T16:05:00Z"),
            nota(id = "a", texto = "Primera", creada = "2026-11-28T16:00:00Z"),
        )
        val ui = HistorialEstado.colaCambio(lista, dos)
        assertEquals(listOf("a", "b"), HistorialEstado.notasPorEnviar(ui).map { it.first.id })
    }

    // ── Doble toque ────────────────────────────────────────────────────────

    @Test
    fun siLaMismaNotaYaEsperaEnLaColaNoSeGuardaOtraIgual() {
        val ui = HistorialEstado.colaCambio(lista, listOf(nota(texto = "Llegan el lunes.")))
        assertTrue(HistorialEstado.yaEstaEnCola(ui, "Llegan el lunes."))
        // Con espacios de más o saltos al final sigue siendo la misma.
        assertTrue(HistorialEstado.yaEstaEnCola(ui, "  Llegan el lunes.\n"))
        assertFalse(HistorialEstado.yaEstaEnCola(ui, "Llegan el martes."))
        assertFalse(HistorialEstado.yaEstaEnCola(ui, "   "))
        assertFalse(HistorialEstado.yaEstaEnCola(lista, "Llegan el lunes."))
    }

    @Test
    fun elDobleToqueSinSenalVaciaElCampoSinAgregarNada() {
        val ui = HistorialEstado.colaCambio(lista, listOf(nota()))
        val segundoToque = HistorialEstado.escribir(ui, "Llegan el lunes.")
        assertTrue(HistorialEstado.yaEstaEnCola(segundoToque, HistorialRules.notaParaEnviar(segundoToque.nota)))
        val resultado = HistorialEstado.envioEnCola(segundoToque)
        assertEquals("", resultado.nota)
        assertEquals(listOf(nota()), resultado.pendientes)
    }

    @Test
    fun mientrasViajaLaNotaElBotonYaNoPuede() {
        val enviando = HistorialEstado.empezarEnvio(HistorialEstado.escribir(lista, "Hola"))
        assertFalse(HistorialEstado.puedeEnviar(enviando))
    }

    // ── Al volver la señal ─────────────────────────────────────────────────

    @Test
    fun cuandoUnaNotaSaleDeLaColaSeAvisaQueHayQueVolverALeer() {
        val ui = HistorialEstado.colaCambio(lista, listOf(nota()))
        assertTrue(HistorialEstado.salieronDeLaCola(ui, emptyList()))
        assertFalse(HistorialEstado.salieronDeLaCola(ui, listOf(nota())))
        // Un reintento que solo cambia sus intentos no es una salida.
        assertFalse(HistorialEstado.salieronDeLaCola(ui, listOf(nota().copy(intentos = 1, ultimoError = "HTTP 503"))))
    }

    @Test
    fun unaNotaQueSaleDeLaColaNoSeDaPorEnviadaHastaLeerElHistorial() {
        val conNota = HistorialEstado.colaCambio(lista, listOf(nota()))
        val ui = HistorialEstado.colaCambio(conNota, emptyList())
        assertTrue(ui.pendientes.isEmpty())
        assertEquals(listOf(nota()), ui.porConfirmar)
        assertTrue(ui.perdidas.isEmpty())
        // Mientras tanto se sigue viendo, «confirmando», para que no parpadee.
        assertEquals(listOf(nota() to true), HistorialEstado.notasPorEnviar(ui))
        assertTrue(HistorialEstado.hayNotasLocales(ui))
    }

    @Test
    fun siElHistorialYaTraeLaNotaLlegoYSeVaDeLaPantalla() {
        val ui = HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList())
        val llego = entrada(2, "2026-11-28T16:00:20Z", "Llegan el lunes.")
        val fresco = HistorialEstado.cargaLista(ui, historial.copy(entradas = listOf(vieja, llego)))
        val confirmado = HistorialEstado.confirmarEntregas(fresco, fresco.entradas, yo)
        assertTrue(confirmado.porConfirmar.isEmpty())
        assertTrue(confirmado.perdidas.isEmpty())
        assertTrue(HistorialEstado.notasPorEnviar(confirmado).isEmpty())
        assertEquals(listOf(2L, 1L), confirmado.entradas.map { it.id })
    }

    @Test
    fun siLaNotaLlegoPeroLaColaAunNoLaBorraNoSeVeDoble() {
        val llego = entrada(2, "2026-11-28T16:00:20Z", "Llegan el lunes.")
        val ui = HistorialEstado.cargaLista(HistorialEstado.colaCambio(lista, listOf(nota())), historial.copy(entradas = listOf(vieja, llego)))
        assertEquals(1, ui.pendientes.size)
        assertTrue(HistorialEstado.notasPorEnviar(ui).isEmpty())
    }

    @Test
    fun siLaColaLaDesechoYNoLlegoSeAvisaConSuTexto() {
        val ui = HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList())
        // El historial fresco no trae la nota: la cola la tiró (permiso negado, registro borrado…).
        val confirmado = HistorialEstado.confirmarEntregas(HistorialEstado.cargaLista(ui, historial), historial.entradas, yo)
        assertTrue(confirmado.porConfirmar.isEmpty())
        assertEquals(listOf(nota()), confirmado.perdidas)
        assertTrue(HistorialEstado.notasPorEnviar(confirmado).isEmpty())
        assertTrue(HistorialEstado.hayNotasLocales(confirmado))
    }

    @Test
    fun unaNotaIgualDeOtraPersonaNoCuentaComoLlegada() {
        val ui = HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList())
        val deOtro = listOf(vieja, entrada(2, "2026-11-28T16:00:20Z", "Llegan el lunes.", autorId = 9L))
        assertEquals(listOf(nota()), HistorialEstado.confirmarEntregas(ui, deOtro, yo).perdidas)
    }

    @Test
    fun sinSaberQuienSoyNoSeDeclaraPerdidaNingunaNota() {
        val ui = HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList())
        val igual = HistorialEstado.confirmarEntregas(ui, listOf(vieja), miId = null)
        assertEquals(ui, igual)
        assertTrue(igual.perdidas.isEmpty())
    }

    @Test
    fun confirmarDosVecesNoRepiteLaNotaPerdida() {
        val ui = HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList())
        val una = HistorialEstado.confirmarEntregas(ui, listOf(vieja), yo)
        val dos = HistorialEstado.confirmarEntregas(una, listOf(vieja), yo)
        assertEquals(1, dos.perdidas.size)
    }

    // ── La nota que no llegó no se pierde ──────────────────────────────────

    private val conPerdida: HistorialUi
        get() = HistorialEstado.confirmarEntregas(
            HistorialEstado.colaCambio(HistorialEstado.colaCambio(lista, listOf(nota())), emptyList()),
            listOf(vieja),
            yo,
        )

    @Test
    fun volverAEscribirlaDevuelveElTextoAlCampo() {
        val ui = HistorialEstado.recuperarPerdida(conPerdida, "m1")
        assertEquals("Llegan el lunes.", ui.nota)
        assertTrue(ui.perdidas.isEmpty())
        assertTrue(HistorialEstado.puedeEnviar(ui))
    }

    @Test
    fun volverAEscribirlaNoPisaLoQueYaSeEstabaEscribiendo() {
        val escribiendo = HistorialEstado.escribir(conPerdida, "Otra cosa que decir")
        val ui = HistorialEstado.recuperarPerdida(escribiendo, "m1")
        assertEquals("Otra cosa que decir\nLlegan el lunes.", ui.nota)
    }

    @Test
    fun descartarlaLaQuitaYUnIdQueNoExisteNoHaceNada() {
        assertTrue(HistorialEstado.descartarPerdida(conPerdida, "m1").perdidas.isEmpty())
        assertEquals(conPerdida, HistorialEstado.descartarPerdida(conPerdida, "no-existe"))
        assertEquals(conPerdida, HistorialEstado.recuperarPerdida(conPerdida, "no-existe"))
    }

    @Test
    fun unaNotaPerdidaSeAvisaConCualquierFiltro() {
        // La pantalla la pinta aparte del filtro: aquí solo se comprueba que el estado la conserva.
        FiltroHistorial.entries.forEach { f ->
            assertEquals(1, HistorialEstado.elegirFiltro(conPerdida, f).perdidas.size)
        }
    }

    // ── Sesión vencida y permiso negado al escribir con señal ──────────────

    @Test
    fun conSesionVencidaElTextoSeQuedaYSeDiceQueSeInicieSesion() {
        val escrito = HistorialEstado.escribir(lista, "Llegan el lunes.")
        val ui = HistorialEstado.envioFallido(HistorialEstado.empezarEnvio(escrito), FalloHistorial(TipoFallo.SESION_VENCIDA))
        assertEquals("Llegan el lunes.", ui.nota)
        assertTrue(ui.pendientes.isEmpty())
        assertEquals(
            "Tu sesión venció. Inicia sesión de nuevo. Tu nota sigue aquí.",
            HistorialFallos.mensajeDeNota(ui.falloNota!!),
        )
    }

    @Test
    fun conPermisoNegadoElTextoSeQuedaYNoSeReintentaHastaEditar() {
        val escrito = HistorialEstado.escribir(lista, "Hola")
        val ui = HistorialEstado.envioFallido(HistorialEstado.empezarEnvio(escrito), FalloHistorial(TipoFallo.SIN_PERMISO))
        assertEquals("Hola", ui.nota)
        assertTrue(ui.pendientes.isEmpty())
        assertFalse(HistorialEstado.puedeEnviar(ui))
    }

    // ── La conexión ────────────────────────────────────────────────────────

    @Test
    fun laPantallaSabeSiHayConexionYSiSeEstaReenviando() {
        assertTrue(lista.enLinea)
        assertFalse(HistorialEstado.conLinea(lista, false).enLinea)
        assertTrue(HistorialEstado.reenviando(lista, true).reenviando)
        assertFalse(HistorialEstado.reenviando(HistorialEstado.reenviando(lista, true), false).reenviando)
    }

    @Test
    fun cambiarDeConexionNoTocaLasNotas() {
        val ui = HistorialEstado.colaCambio(lista, listOf(nota()))
        val sinRed = HistorialEstado.conLinea(ui, false)
        assertEquals(ui.pendientes, sinRed.pendientes)
        assertEquals(ui.entradas, sinRed.entradas)
    }
}
