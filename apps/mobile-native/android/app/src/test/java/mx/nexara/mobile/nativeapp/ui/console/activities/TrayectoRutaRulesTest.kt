package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.DesvioDto
import mx.nexara.mobile.nativeapp.data.api.PasajeDto
import mx.nexara.mobile.nativeapp.data.api.PasoRutaDto
import mx.nexara.mobile.nativeapp.data.api.RutaTrayectoDto
import mx.nexara.mobile.nativeapp.data.api.TrayectoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Traslados con ruta (16-12-2026): la línea del mapa, el pasaje, los pasos y el aviso de desvío. */
class TrayectoRutaRulesTest {
    private val r = TrayectoRutaRules

    @Test
    fun decodificaLaPolilineaDeEjemploDeGoogle() {
        val puntos = r.decodificar("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
        assertEquals(3, puntos.size)
        assertEquals(38.5, puntos[0].first, 1e-9)
        assertEquals(-120.2, puntos[0].second, 1e-9)
        assertEquals(40.7, puntos[1].first, 1e-9)
        assertEquals(-120.95, puntos[1].second, 1e-9)
        assertEquals(43.252, puntos[2].first, 1e-9)
        assertEquals(-126.453, puntos[2].second, 1e-9)
    }

    @Test
    fun polilineaVaciaORotaNoDibujaNada() {
        assertTrue(r.decodificar(null).isEmpty())
        assertTrue(r.decodificar("").isEmpty())
        assertTrue(r.decodificar("_p~iF~ps|U_ulL").isEmpty())
        assertTrue(r.decodificar("   ").isEmpty())
    }

    @Test
    fun resumenConCaminataSoloEnTransporte() {
        val t = RutaTrayectoDto(modo = "TRANSPORTE", minutos = 35.0, km = 4.24, caminataMin = 12.0)
        assertEquals("35 min · 4.2 km · caminas 12 min", r.resumen(t))
        assertEquals("35 min · 4.2 km", r.resumen(t.copy(modo = "AUTO")))
        assertEquals("1 h 5 min · 800 m", r.resumen(RutaTrayectoDto(modo = "AUTO", minutos = 65.0, km = 0.8)))
    }

    @Test
    fun pasajeDiceMontoCamionesYDeDondeSalio() {
        val t = RutaTrayectoDto(modo = "TRANSPORTE", pasaje = PasajeDto(monto = 17.0, fuente = "tarifa", abordajes = 2))
        assertEquals("Pasaje $17 · 2 camiones · tarifa de la empresa", r.pasaje(t))
        assertEquals(
            "Pasaje $8.50 · 1 camión · tarifa de Google",
            r.pasaje(t.copy(pasaje = PasajeDto(monto = 8.5, fuente = "google", abordajes = 1))),
        )
        assertEquals("Pasaje $8.50 · aproximado", r.pasaje(t.copy(pasaje = PasajeDto(monto = 8.5))))
        assertNull(r.pasaje(t.copy(modo = "AUTO")))
        assertNull(r.pasaje(t.copy(pasaje = PasajeDto(monto = 0.0))))
        assertNull(r.pasaje(t.copy(pasaje = null)))
    }

    @Test
    fun avisaCuandoLaRutaEsAproximada() {
        assertTrue(r.avisoAproximada(RutaTrayectoDto(aproximada = true))!!.startsWith("Ruta aproximada"))
        assertNull(r.avisoAproximada(RutaTrayectoDto(aproximada = false)))
        assertNull(r.avisoAproximada(RutaTrayectoDto()))
    }

    @Test
    fun pasosUsanElTextoDeLaApiOUnoMinimo() {
        assertEquals("Toma L2 en Paseo Bravo", r.textoPaso(PasoRutaDto(tipo = "CAMION", texto = " Toma L2 en Paseo Bravo ")))
        assertEquals(
            "Toma L2 en Paseo Bravo y baja en CAPU",
            r.textoPaso(PasoRutaDto(tipo = "CAMION", linea = "L2", sube = "Paseo Bravo", baja = "CAPU")),
        )
        assertEquals("Toma el camión", r.textoPaso(PasoRutaDto(tipo = "CAMION", texto = "")))
        assertEquals("Camina 4 min", r.textoPaso(PasoRutaDto(tipo = "CAMINAR", minutos = 4.0)))
        assertEquals("Maneja 20 min", r.textoPaso(PasoRutaDto(tipo = "AUTO", minutos = 20.0)))
        assertEquals(TrayectoRutaRules.TipoPaso.AUTO, r.tipoPaso(PasoRutaDto(tipo = null)))
    }

    @Test
    fun avisoDeDesvioSoloFueraDeLaRuta() {
        assertNull(r.avisoDesvio(null))
        assertNull(r.avisoDesvio(DesvioDto(metros = 120.0, fuera = false)))
        assertEquals("Te saliste de la ruta: vas a 420 m de ella.", r.avisoDesvio(DesvioDto(metros = 420.4, fuera = true)))
        assertEquals("Te saliste de la ruta: vas a 1.5 km de ella.", r.avisoDesvio(DesvioDto(metros = 1500.0, fuera = true)))
        assertEquals("Te saliste de la ruta.", r.avisoDesvio(DesvioDto(fuera = true)))
    }

    @Test
    fun tramoCerradoDiceElPasajeEnViaticosYElDesvio() {
        val t = TrayectoDto(id = 1, modo = "TRANSPORTE", pasaje = 17.0, viaticoId = 9, desviado = true, desvioMaxM = 512.6)
        assertEquals(
            listOf("Pasaje $17 · ya está en tus viáticos por comprobar", "Se salió de la ruta (hasta 513 m)"),
            r.extrasDeTramo(t),
        )
        assertEquals(listOf("Pasaje $17"), r.extrasDeTramo(t.copy(viaticoId = null, desviado = false)))
        assertEquals(listOf("Se salió de la ruta (hasta 513 m)"), r.extrasDeTramo(t.copy(modo = "AUTO")))
        assertTrue(r.extrasDeTramo(TrayectoDto(id = 2)).isEmpty())
    }

    @Test
    fun modoInicialEsTransporteSalvoQueYaVengaEnAuto() {
        assertEquals(TrayectoRutaRules.Modo.AUTO, r.modoInicial("AUTO"))
        assertEquals(TrayectoRutaRules.Modo.TRANSPORTE, r.modoInicial(null))
        assertEquals(TrayectoRutaRules.Modo.TRANSPORTE, r.modoInicial("TRANSPORTE"))
    }
}
