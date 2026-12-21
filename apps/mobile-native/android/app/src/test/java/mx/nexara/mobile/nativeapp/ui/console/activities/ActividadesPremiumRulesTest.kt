package mx.nexara.mobile.nativeapp.ui.console.activities

import kotlinx.coroutines.runBlocking
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules.Cuando
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules.Filtros
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.LocalDate

/** «Mis actividades» A1 «Obra»: filtros, ruta del día y los destinos que se piden al detalle. */
class ActividadesPremiumRulesTest {
    private val hoy = LocalDate.of(2026, 12, 4)

    private fun act(
        id: Long,
        titulo: String = "Actividad $id",
        cliente: String? = null,
        prioridad: String? = null,
        coreKind: String? = "tarea",
        inicio: String? = null,
    ) = MyActivityItemDto(id = id, titulo = titulo, cliente = cliente, prioridad = prioridad, coreKind = coreKind, fechaInicio = inicio)

    private val cola = listOf(
        act(1, cliente = "Clínica Santa Elena", prioridad = "Urgente", inicio = "2026-12-04T15:00:00Z"),
        act(2, cliente = "Clínica Santa Elena", coreKind = "servicio", inicio = "2026-12-05T15:00:00Z"),
        act(3, cliente = "Hotel Real", coreKind = "obra", inicio = "2026-12-12T15:00:00Z"),
        act(4, cliente = "Hotel Real", inicio = null),
        act(5, cliente = null, prioridad = "Urgente", inicio = "2026-12-01T15:00:00Z"),
    )

    // ── Filtros ─────────────────────────────────────────────────────────────

    @Test
    fun sinFiltrosLaColaSeQuedaIgualYEnElMismoOrden() {
        val f = Filtros()
        assertTrue(f.vacio)
        assertEquals(0, f.cantidad)
        assertEquals(cola, ActividadesPremiumRules.aplicar(cola, f, hoy))
    }

    @Test
    fun urgentesDejaSoloLasUrgentes() {
        val r = ActividadesPremiumRules.aplicar(cola, Filtros(urgentes = true), hoy)
        assertEquals(listOf(1L, 5L), r.map { it.id })
    }

    @Test
    fun hoyIncluyeLoQueVencioYSigueAbiertoPeroNoLoQueNoTieneFecha() {
        val r = ActividadesPremiumRules.aplicar(cola, Filtros(cuando = Cuando.HOY), hoy)
        assertEquals("hoy y lo atrasado; sin fecha no cuenta como de hoy", listOf(1L, 5L), r.map { it.id })
    }

    @Test
    fun estaSemanaLlegaSeisDiasAdelante() {
        val r = ActividadesPremiumRules.aplicar(cola, Filtros(cuando = Cuando.SEMANA), hoy)
        assertEquals(listOf(1L, 2L, 5L), r.map { it.id })
    }

    @Test
    fun tipoYClienteSeCombinanConLosDemas() {
        val porCliente = ActividadesPremiumRules.aplicar(cola, Filtros(cliente = "hotel real"), hoy)
        assertEquals("el cliente no distingue mayúsculas", listOf(3L, 4L), porCliente.map { it.id })
        val porTipo = ActividadesPremiumRules.aplicar(cola, Filtros(tipo = CoreActivityRules.kindLabel("obra", null)), hoy)
        assertEquals(listOf(3L), porTipo.map { it.id })
        val combinado = ActividadesPremiumRules.aplicar(cola, Filtros(urgentes = true, cliente = "Clínica Santa Elena"), hoy)
        assertEquals(listOf(1L), combinado.map { it.id })
    }

    @Test
    fun laInsigniaCuentaLosFiltrosPuestos() {
        assertEquals(1, Filtros(urgentes = true).cantidad)
        assertEquals(3, Filtros(urgentes = true, cuando = Cuando.HOY, tipo = "Obra").cantidad)
        assertFalse(Filtros(cuando = Cuando.SEMANA).vacio)
    }

    @Test
    fun losTiposYClientesSalenDelMasRepetidoAlMenos() {
        assertEquals(listOf("Clínica Santa Elena", "Hotel Real"), ActividadesPremiumRules.clientesDe(cola))
        val tipos = ActividadesPremiumRules.tiposDe(cola)
        assertEquals("tarea manda: está en tres", CoreActivityRules.kindLabel("tarea", null), tipos.first())
        assertEquals(3, tipos.size)
    }

    @Test
    fun cadaChipSeQuitaConSuClave() {
        val f = Filtros(urgentes = true, cuando = Cuando.HOY, tipo = "Tarea", cliente = "Hotel Real")
        assertEquals(listOf("urgentes", "cuando", "tipo", "cliente"), ActividadesPremiumRules.etiquetas(f).map { it.first })
        assertEquals("Hoy", ActividadesPremiumRules.etiquetas(f)[1].second)
        var g = f
        ActividadesPremiumRules.etiquetas(f).forEach { (clave, _) -> g = ActividadesPremiumRules.quitar(g, clave) }
        assertTrue(g.vacio)
        assertEquals("una clave que no existe no cambia nada", f, ActividadesPremiumRules.quitar(f, "nada"))
    }

    @Test
    fun elBotonDeLaHojaDiceCuantasQuedan() {
        assertEquals("Sin actividades", ActividadesPremiumRules.textoVer(0))
        assertEquals("Ver 1 actividad", ActividadesPremiumRules.textoVer(1))
        assertEquals("Ver 5 actividades", ActividadesPremiumRules.textoVer(5))
        assertEquals("3 de 7 actividades", ActividadesPremiumRules.resumenFiltrado(3, 7))
        assertEquals("7 actividades", ActividadesPremiumRules.resumenFiltrado(7, 7))
        assertEquals("1 actividad", ActividadesPremiumRules.resumenFiltrado(1, 1))
    }

    // ── Ruta del día ────────────────────────────────────────────────────────

    private val punto = NxPuntoMapa(19.0414, -98.2063)
    private fun destino(lat: Double, lng: Double) = InicioMapaRules.Destino(NxPuntoMapa(lat, lng), "Calle $lat")

    @Test
    fun laRutaTomaLasPrimerasOchoDeLaCola() {
        val larga = (1L..12L).map { act(it) }
        assertEquals((1L..8L).toList(), ActividadesPremiumRules.candidatas(larga).map { it.id })
    }

    @Test
    fun lasParadasLlevanElNumeroQueTienenEnLaCola() {
        val destinos = mapOf(1L to destino(19.04, -98.20), 3L to destino(19.05, -98.21))
        val paradas = ActividadesPremiumRules.paradas(cola) { destinos[it] }
        assertEquals("el número es el de la cola, no el de la parada", listOf(1, 3), paradas.map { it.numero })
        assertEquals(listOf(1L, 3L), paradas.map { it.actividad.id })
        val sin = ActividadesPremiumRules.sinUbicacion(cola) { destinos[it] }
        assertEquals("las que no tienen lugar no desaparecen", listOf(2L, 4L, 5L), sin.map { it.id })
    }

    @Test
    fun elRecorridoSumaTramoATramoYSeDiceEnLineaRecta() {
        val p1 = NxPuntoMapa(19.0, -98.0)
        val p2 = NxPuntoMapa(19.0, -97.9)   // ~10.5 km al este
        assertEquals(0.0, ActividadesPremiumRules.recorridoM(listOf(p1)), 0.0)
        assertEquals(10_500.0, ActividadesPremiumRules.recorridoM(listOf(p1, p2)), 300.0)
        val una = ActividadesPremiumRules.paradas(cola.take(1)) { destino(19.0, -98.0) }
        assertEquals("1 parada", ActividadesPremiumRules.resumenRuta(una))
        val dos = ActividadesPremiumRules.paradas(cola.take(2)) { if (it == 1L) InicioMapaRules.Destino(p1, null) else InicioMapaRules.Destino(p2, null) }
        val resumen = ActividadesPremiumRules.resumenRuta(dos)
        assertTrue(resumen, resumen.startsWith("2 paradas · ~"))
        assertTrue(resumen, resumen.endsWith("en línea recta"))
    }

    @Test
    fun lasDistanciasSeDicenComoSeLeen() {
        assertEquals("20 m", ActividadesPremiumRules.distanciaTexto(18.0))
        assertEquals("10 m", ActividadesPremiumRules.distanciaTexto(2.0))
        assertEquals("350 m", ActividadesPremiumRules.distanciaTexto(347.0))
        assertEquals("1.8 km", ActividadesPremiumRules.distanciaTexto(1_840.0))
        assertEquals("12 km", ActividadesPremiumRules.distanciaTexto(11_900.0))
        assertEquals("—", ActividadesPremiumRules.distanciaTexto(Double.NaN))
    }

    @Test
    fun laDistanciaDeTiSoloSaleConPosicionYDiceCuandoYaEstasEnElSitio() {
        assertNull(ActividadesPremiumRules.distanciaDeTi(null, punto))
        assertNull(ActividadesPremiumRules.distanciaDeTi(punto, null))
        assertEquals("Ya estás en el sitio", ActividadesPremiumRules.distanciaDeTi(punto, NxPuntoMapa(punto.lat + 0.0002, punto.lng)))
        val lejos = ActividadesPremiumRules.distanciaDeTi(punto, NxPuntoMapa(punto.lat + 0.02, punto.lng))!!
        assertTrue(lejos, lejos.startsWith("A ") && lejos.endsWith(" de ti"))
    }

    @Test
    fun elIndiceDelCarruselSeQuedaDentroDeLasParadas() {
        val paradas = ActividadesPremiumRules.paradas(cola) { destino(19.0 + it / 100.0, -98.0) }
        assertNull(ActividadesPremiumRules.indiceSeguro(emptyList(), 3))
        assertEquals(0, ActividadesPremiumRules.indiceSeguro(paradas, null))
        assertEquals(paradas.lastIndex, ActividadesPremiumRules.indiceSeguro(paradas, 99))
        assertEquals(0, ActividadesPremiumRules.indiceSeguro(paradas, -4))
    }

    // ── Los destinos que se piden al detalle ────────────────────────────────

    @Test
    fun conCoordenadasNoSeVuelveAPedirYSinEllasEspera10Minutos() = runBlocking {
        var ahora = 0L
        var llamadas = 0
        val d = ActividadesDestinos(reloj = { ahora }, consulta = { id ->
            llamadas++
            if (id == 1L) InicioMapaRules.Destino(punto, "Av. Juárez") else null
        })
        assertTrue("la primera vez algo cambió", d.asegurar(listOf(1L, 2L)))
        assertEquals(2, llamadas)
        assertNotNull(d.destino(1L))
        assertNull("sin coordenadas = sin destino, pero ya se consultó", d.destino(2L))
        assertTrue(d.consultada(2L))

        assertFalse("nada que pedir de nuevo", d.asegurar(listOf(1L, 2L)))
        assertEquals(2, llamadas)

        ahora = 11 * 60_000L
        d.asegurar(listOf(1L, 2L))
        assertEquals("pasados 10 min se vuelve a preguntar solo por la que no tenía coordenadas", 3, llamadas)
    }

    @Test
    fun unaFallaNoCortaALasDemasYTrasTresSeRinde() = runBlocking {
        var llamadas = 0
        val d = ActividadesDestinos(consulta = { id ->
            llamadas++
            if (id == 1L) throw IOException("sin señal") else InicioMapaRules.Destino(punto, null)
        })
        assertTrue(d.asegurar(listOf(1L, 2L)))
        assertNotNull("la 2 sí llegó", d.destino(2L))
        assertTrue(d.hayFallos(listOf(1L, 2L)))
        assertFalse("la que falló no está consultada", d.consultada(1L))

        d.asegurar(listOf(1L))
        d.asegurar(listOf(1L))
        assertTrue("tres fallos y se da por perdida", d.perdida(1L))
        val antes = llamadas
        d.asegurar(listOf(1L))
        assertEquals("ya no insiste", antes, llamadas)

        d.reintentar(listOf(1L))
        assertFalse(d.perdida(1L))
        d.asegurar(listOf(1L))
        assertEquals("el «Reintentar» de la persona vuelve a preguntar", antes + 1, llamadas)
    }

    @Test
    fun dibujoDeLaFilaSegunVertiente() {
        assertEquals("operativo", ActividadesPremiumRules.dibujo(MyActivityItemDto(id = 1, titulo = "Traslado a bodega", proyecto = "IPADE")))
        assertEquals("barras", ActividadesPremiumRules.dibujo(MyActivityItemDto(id = 2, titulo = "Cableado", proyecto = "IPADE")))
        assertEquals("servicios", ActividadesPremiumRules.dibujo(MyActivityItemDto(id = 3, titulo = "NVR", cliente = "Hotel Casa Azul")))
        assertEquals("actividades", ActividadesPremiumRules.dibujo(MyActivityItemDto(id = 4, titulo = "Inventario")))
    }

    @Test
    fun lineaAhoraCorriendoDiceAhoraTiempoYSemaforo() {
        val a = MyActivityItemDto(id = 1, titulo = "Cableado", enCurso = true, semaforo = "verde")
        val linea = ActividadesPremiumRules.lineaAhora(a, 37L * 60)
        assertTrue(linea, linea.startsWith("Ahora · "))
        assertTrue(linea, linea.contains("37"))
        assertTrue(linea, linea.endsWith(" · en tiempo"))
    }

    @Test
    fun pausaEnTarjetaSoloConMiRelojCorriendo() {
        assertTrue(ActividadesPremiumRules.pausaEnTarjeta(MyActivityItemDto(id = 1, enCurso = true, estatus = "En Proceso")))
        assertFalse(ActividadesPremiumRules.pausaEnTarjeta(MyActivityItemDto(id = 2, enCurso = false)))
        assertFalse(ActividadesPremiumRules.pausaEnTarjeta(MyActivityItemDto(id = 3, enCurso = true, despachador = true)))
        assertFalse(ActividadesPremiumRules.pausaEnTarjeta(MyActivityItemDto(id = 4, enCurso = true, enPausa = true)))
    }
}
