package mx.nexara.mobile.nativeapp.ui.console.perfil

import mx.nexara.mobile.nativeapp.data.api.PerfilActividadDto
import mx.nexara.mobile.nativeapp.data.api.PerfilActividadesDto
import mx.nexara.mobile.nativeapp.data.api.PerfilHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.PerfilKitDto
import mx.nexara.mobile.nativeapp.data.api.PerfilPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PerfilRendimientoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilUnicoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilViaticosDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PerfilUnicoRulesTest {
    private val completo = PerfilUnicoDto(
        campo = true,
        actividades = PerfilActividadesDto(
            abiertas = 4,
            vencidas = 1,
            enCurso = PerfilActividadDto(id = 7, titulo = "Instalar 6 cámaras", lugar = "IPADE"),
        ),
        viaticos = PerfilViaticosDto(porComprobar = 850.0, porComprobarCuantos = 2, enTramite = 1),
        vehiculo = PerfilVehiculoDto(nombre = "NP300", placas = "TXA-123", estado = "EN_USO", hasta = "2026-12-17T18:00:00.000Z"),
        herramienta = PerfilHerramientaDto(
            enMiPoder = 2,
            vencidas = 0,
            piezas = listOf(PerfilPiezaDto(id = 1, nombre = "Taladro", devolverEl = "2026-12-18T18:00:00.000Z")),
        ),
        kit = PerfilKitDto(piezas = 5, nombres = listOf("Ponchadora", "Probador"), proximaInspeccion = "2026-12-20T18:00:00.000Z"),
        rendimiento = PerfilRendimientoDto(nivel = "BAJO", medidas = 3, noCumplidas = 1),
        sinLeer = emptyList(),
    )

    @Test
    fun `seis cifras siempre en el mismo orden`() {
        val t = PerfilUnicoRules.tarjetas(completo)
        assertEquals(listOf("actividades", "viaticos", "vehiculo", "herramienta", "kit", "rendimiento"), t.map { it.clave })
        assertEquals("4", t[0].valor)
        assertEquals("1 vencida · En curso: Instalar 6 cámaras · IPADE", t[0].pista)
        assertEquals(PerfilUnicoRules.ROJO, t[0].color)
        assertEquals("$850.00", t[1].valor)
        assertEquals("2 por comprobar · 1 en trámite", t[1].pista)
        assertEquals("NP300", t[2].valor)
        assertEquals("TXA-123 · En uso hasta el 17 dic", t[2].pista)
        assertEquals("Taladro, se devuelve el 18 dic", t[3].pista)
        assertEquals("5 piezas", t[4].valor)
        assertEquals("Ponchadora, Probador · inspección el 20 dic", t[4].pista)
        assertEquals("Bajo", t[5].valor)
        assertEquals("3 medidas esta semana · 1 no cumplida", t[5].pista)
        assertEquals(PerfilUnicoRules.AMBAR, t[5].color)
    }

    @Test
    fun `lo que no se pudo leer lo dice en vez de un cero`() {
        val t = PerfilUnicoRules.tarjetas(completo.copy(sinLeer = listOf("viaticos")))
        assertEquals("—", t[1].valor)
        assertEquals("No se pudo leer", t[1].pista)
        assertNull(t[1].color)
    }

    @Test
    fun `sin vehiculo, sin kit y sin medir`() {
        val t = PerfilUnicoRules.tarjetas(PerfilUnicoDto(campo = true, rendimiento = PerfilRendimientoDto(nivel = null, medidas = 0)))
        assertEquals("Ninguno", t[2].valor)
        assertEquals("Sin kit", t[4].valor)
        assertEquals("Sin medir", t[5].valor)
        val vacio = PerfilUnicoDto(campo = true, rendimiento = PerfilRendimientoDto(nivel = null, medidas = 0))
        assertEquals(
            listOf(PerfilUnicoRules.ACTIVIDADES, PerfilUnicoRules.VIATICOS, PerfilUnicoRules.HERRAMIENTA, PerfilUnicoRules.RENDIMIENTO),
            PerfilUnicoRules.visibles(vacio).map { it.clave },
        )
        // Actividades sin dato (y no en sinLeer): tampoco se inventa un cero.
        assertEquals("—", t[0].valor)
    }

    @Test
    fun `solo se ensena a quien es de campo`() {
        assertTrue(PerfilUnicoRules.mostrar(completo))
        assertFalse(PerfilUnicoRules.mostrar(completo.copy(campo = false)))
        assertFalse(PerfilUnicoRules.mostrar(null))
    }

    @Test
    fun `herramienta vencida pide devolverla ya`() {
        val t = PerfilUnicoRules.tarjetas(
            completo.copy(
                herramienta = PerfilHerramientaDto(enMiPoder = 1, vencidas = 1, piezas = listOf(PerfilPiezaDto(nombre = "Escalera"))),
            ),
        )
        assertEquals("1 vencida · Devolver ya: Escalera", t[3].pista)
        assertEquals(PerfilUnicoRules.ROJO, t[3].color)
    }
}
