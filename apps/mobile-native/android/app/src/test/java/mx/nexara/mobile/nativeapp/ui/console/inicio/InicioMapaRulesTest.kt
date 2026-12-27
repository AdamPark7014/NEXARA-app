package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.ActivityDestinoDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.GpsUserDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.util.DeviceCoords
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** El mapa de Inicio (A1 «Obra»): qué punto vale, de dónde sale el lugar, cómo se encuadra y qué pin lleva cada persona. */
class InicioMapaRulesTest {
    private val puebla = NxPuntoMapa(19.0414, -98.2063)

    // ── Puntos ──────────────────────────────────────────────────────────────

    @Test
    fun unPuntoValidoEsFinitoDentroDeRangoYNoEsElCeroCero() {
        assertEquals(puebla, InicioMapaRules.punto(19.0414, -98.2063))
        assertEquals("llegan como texto o número en el API", puebla, InicioMapaRules.punto("19.0414", -98.2063))
        assertNull(InicioMapaRules.punto(null, -98.0))
        assertNull(InicioMapaRules.punto(19.0, null))
        assertNull("el (0, 0) es un GPS vacío", InicioMapaRules.punto(0.0, 0.0))
        assertNull(InicioMapaRules.punto(91.0, 10.0))
        assertNull(InicioMapaRules.punto(10.0, 181.0))
        assertNull(InicioMapaRules.punto(Double.NaN, 10.0))
        assertNull(InicioMapaRules.punto("abc", 10.0))
        assertNotNull("uno solo en cero sí vale (el ecuador existe)", InicioMapaRules.punto(0.0, -98.0))
    }

    // ── El lugar de la actividad ────────────────────────────────────────────

    @Test
    fun elLugarSaleDelDestinoDelDetalle() {
        val d = InicioMapaRules.destino(ActivityDestinoDto(direccion = " Av. Juárez 12 ", lat = 19.0414, lng = -98.2063))!!
        assertEquals(puebla, d.punto)
        assertEquals("Av. Juárez 12", d.direccion)
        assertNull("sin coordenadas no hay mapa", InicioMapaRules.destino(ActivityDestinoDto(direccion = "Av. Juárez 12")))
        assertNull(InicioMapaRules.destino(null))
        assertNull(InicioMapaRules.destino(ActivityDestinoDto(lat = 0.0, lng = 0.0)))
    }

    @Test
    fun sinCoordenadasLaActividadNoTieneMapa() {
        assertNull(InicioMapaRules.destinoDe(null))
        assertNull(InicioMapaRules.destinoDe(ActivityDto(id = 1L, estatus = "PENDIENTE")))
    }

    @Test
    fun siElApiAlgunDiaMandaLasCoordenadasDeLaSucursalSeUsan() {
        val d = InicioMapaRules.destinoDe(
            ActivityDto(id = 1L, estatus = "PENDIENTE", branchLatitude = 19.0414, branchLongitude = -98.2063, branchAddress = "Calle 5", branchCity = "Puebla"),
        )!!
        assertEquals(puebla, d.punto)
        assertEquals("Calle 5, Puebla", d.direccion)
        // El destino de la actividad manda sobre la sucursal.
        val otro = InicioMapaRules.destinoDe(
            ActivityDto(id = 2L, estatus = "PENDIENTE", destino = ActivityDestinoDto(lat = 19.5, lng = -98.5), branchLatitude = 19.0414, branchLongitude = -98.2063),
        )!!
        assertEquals(NxPuntoMapa(19.5, -98.5), otro.punto)
    }

    // ── Posición propia ─────────────────────────────────────────────────────

    @Test
    fun laPosicionPropiaSoloSirveSiEsRealYReciente() {
        assertEquals(puebla, InicioMapaRules.posicionPropia(DeviceCoords(19.0414, -98.2063, fixAgeMs = 60_000)))
        assertEquals("sin edad conocida se acepta", puebla, InicioMapaRules.posicionPropia(DeviceCoords(19.0414, -98.2063, fixAgeMs = null)))
        assertNull("simulada", InicioMapaRules.posicionPropia(DeviceCoords(19.0414, -98.2063, mock = true)))
        assertNull("de hace 16 min", InicioMapaRules.posicionPropia(DeviceCoords(19.0414, -98.2063, fixAgeMs = 16 * 60_000L)))
        assertEquals("justo 15 min todavía", puebla, InicioMapaRules.posicionPropia(DeviceCoords(19.0414, -98.2063, fixAgeMs = 15 * 60_000L)))
        assertNull(InicioMapaRules.posicionPropia(null))
        assertNull(InicioMapaRules.posicionPropia(DeviceCoords(0.0, 0.0)))
    }

    @Test
    fun yaEstaEnElSitioConMenosDeOchentaMetros() {
        val cerca = NxPuntoMapa(puebla.lat + 0.0003, puebla.lng) // ~33 m
        val lejos = NxPuntoMapa(puebla.lat + 0.01, puebla.lng) // ~1.1 km
        assertTrue(InicioMapaRules.enElSitio(puebla, cerca))
        assertFalse(InicioMapaRules.enElSitio(puebla, lejos))
        assertFalse(InicioMapaRules.enElSitio(puebla, null))
        assertEquals("en el sitio, un solo pin", listOf(puebla), InicioMapaRules.puntosAhora(puebla, cerca))
        assertEquals(listOf(puebla, lejos), InicioMapaRules.puntosAhora(puebla, lejos))
        assertEquals(listOf(puebla), InicioMapaRules.puntosAhora(puebla, null))
    }

    @Test
    fun laDistanciaEsLaDeLaTierra() {
        // Un grado de latitud ≈ 111 km.
        val d = InicioMapaRules.distanciaM(NxPuntoMapa(19.0, -98.0), NxPuntoMapa(20.0, -98.0))
        assertEquals(111_195.0, d, 300.0)
        assertEquals(0.0, InicioMapaRules.distanciaM(puebla, puebla), 0.001)
    }

    // ── Cómo llegar ─────────────────────────────────────────────────────────

    @Test
    fun comoLlegarUsaElPuntoExactoYSiempreConPunto() {
        assertEquals("google.navigation:q=19.041400,-98.206300&mode=d", InicioMapaRules.uriNavegacion(puebla))
        assertEquals("https://www.google.com/maps/dir/?api=1&destination=19.041400,-98.206300", InicioMapaRules.uriWeb(puebla))
        assertEquals("geo:19.041400,-98.206300?q=19.041400,-98.206300(Cl%C3%ADnica%20Santa%20Elena)", InicioMapaRules.uriGeo(puebla, "Clínica Santa Elena"))
        assertEquals("geo:19.041400,-98.206300?q=19.041400,-98.206300", InicioMapaRules.uriGeo(puebla, "  "))
    }

    // ── Encuadre ────────────────────────────────────────────────────────────

    @Test
    fun unSoloPuntoOPuntosEncimadosVanAZoomDeCalle() {
        assertEquals(NxMapaMedidas.ZOOM_UN_PUNTO, NxMapaMedidas.zoomPara(listOf(puebla), 358f, 24f, 8f), 0f)
        assertEquals(NxMapaMedidas.ZOOM_UN_PUNTO, NxMapaMedidas.zoomPara(listOf(puebla, puebla), 358f, 24f, 8f), 0f)
    }

    @Test
    fun elZoomHaceCaberTodosLosPuntosEnElAreaLibre() {
        // Dos puntos a ~1.1 km uno de otro en el eje norte-sur: el alto libre manda.
        val norte = NxPuntoMapa(puebla.lat + 0.01, puebla.lng)
        val z = NxMapaMedidas.zoomPara(listOf(puebla, norte), 358f, 40f, 8f)
        // Con 24 dp libres, 1.1 km caben en ~46 m/dp: a ese zoom un dp mide metrosPorDp.
        val metrosPorDp = 156_543.03 * Math.cos(Math.toRadians(puebla.lat)) / Math.pow(2.0, z.toDouble()) / 1.0
        assertTrue("el tramo (1112 m) cabe en 24 dp: $z", 1_112.0 / metrosPorDp <= 24.5)
        // Más alto el área, más cerca se puede estar.
        assertTrue(NxMapaMedidas.zoomPara(listOf(puebla, norte), 358f, 150f, 8f) > z)
        // Separados en el eje este-oeste manda el ancho, que es mucho mayor: se acerca más que en norte-sur.
        val este = NxPuntoMapa(puebla.lat, puebla.lng + 0.01)
        assertTrue(NxMapaMedidas.zoomPara(listOf(puebla, este), 358f, 40f, 8f) > z)
    }

    @Test
    fun elZoomNoSePasaDeSusTopes() {
        val casi = NxPuntoMapa(puebla.lat + 0.00001, puebla.lng)
        assertEquals(NxMapaMedidas.ZOOM_MAXIMO, NxMapaMedidas.zoomPara(listOf(puebla, casi), 358f, 150f, 8f), 0f)
        val lejos = NxPuntoMapa(25.67, -100.31) // Monterrey
        assertEquals(NxMapaMedidas.ZOOM_MINIMO, NxMapaMedidas.zoomPara(listOf(puebla, lejos), 358f, 24f, 8f), 0f)
        // Un área menor que el margen no divide entre cero ni da un zoom absurdo.
        assertTrue(NxMapaMedidas.zoomPara(listOf(puebla, NxPuntoMapa(puebla.lat + 0.01, puebla.lng)), 10f, 4f, 16f).isFinite())
    }

    @Test
    fun elCentroEsElDeLaCaja() {
        assertEquals(NxPuntoMapa(19.0464, -98.2063), NxMapaMedidas.centro(listOf(puebla, NxPuntoMapa(puebla.lat + 0.01, puebla.lng))))
        assertEquals(puebla, NxMapaMedidas.centro(listOf(puebla)))
    }

    // ── Equipo en campo (dirección) ─────────────────────────────────────────

    private fun fila(id: Long, usuarioId: Long, lat: Any, lng: Any, nombre: String? = "Persona $usuarioId") =
        GpsLocationDto(id = id, usuarioId = usuarioId, latitud = lat, longitud = lng, usuario = nombre?.let { GpsUserDto(usuarioId, it) })

    @Test
    fun quienesEstanEnElMismoLugarSonUnSoloPinConCuantosSon() {
        fun persona(id: Long, lat: Double, lng: Double) = InicioMapaRules.Persona(id, "P $id", NxPuntoMapa(lat, lng))
        val oficina = listOf(persona(1, 19.0400, -98.2000), persona(2, 19.0401, -98.2001), persona(3, 19.0402, -98.2000))
        assertEquals(listOf(3), InicioMapaRules.grupos(oficina).map { it.personas.size })
        val conObra = InicioMapaRules.grupos(oficina + persona(4, 19.0900, -98.2500))
        assertEquals(listOf(3, 1), conObra.map { it.personas.size })
        assertEquals(InicioMapaRules.Atencion.ATRASADA, InicioMapaRules.atencionDe(conObra[0], mapOf(2L to InicioMapaRules.Atencion.ATRASADA, 3L to InicioMapaRules.Atencion.SIN_ACTIVIDAD)))
        assertEquals(InicioMapaRules.Atencion.NORMAL, InicioMapaRules.atencionDe(conObra[1], emptyMap()))
        assertTrue(InicioMapaRules.grupos(emptyList()).isEmpty())
    }

    @Test
    fun elEquipoEnCampoDescartaPuntosInvalidosRepetidosYAQuienConsulta() {
        val filas = listOf(
            fila(1, 10, 19.04, -98.20),
            fila(2, 10, 19.05, -98.21), // la misma persona otra vez
            fila(3, 11, "19.06", "-98.22"),
            fila(4, 12, 0.0, 0.0), // GPS vacío
            fila(5, 13, 200.0, 0.0), // fuera de rango
            fila(6, 99, 19.07, -98.23), // quien consulta
            fila(7, 14, 19.08, -98.24, nombre = null),
        )
        val e = InicioMapaRules.equipoEnCampo(filas, excluyendo = 99L)
        assertEquals(listOf(10L, 11L, 14L), e.map { it.id })
        assertEquals("Persona 10", e[0].nombre)
        assertEquals("Usuario #14", e[2].nombre)
        assertTrue(InicioMapaRules.equipoEnCampo(null, null).isEmpty())
        assertTrue(InicioMapaRules.equipoEnCampo(emptyList(), 1L).isEmpty())
    }

    @Test
    fun soloLasExcepcionesYaCalculadasLlevanColor() {
        fun ex(id: Long, m: InicioV2Rules.MotivoExcepcion) = InicioV2Rules.Excepcion(TeamBoardUserDto(id = id, nombre = "P$id"), m, null)
        val mapa = InicioMapaRules.atencion(
            listOf(
                ex(1, InicioV2Rules.MotivoExcepcion.ATRASADA),
                ex(2, InicioV2Rules.MotivoExcepcion.SIN_ACTIVIDAD),
                ex(3, InicioV2Rules.MotivoExcepcion.SIN_ENTRADA),
            ),
        )
        assertEquals(InicioMapaRules.Atencion.ATRASADA, mapa[1L])
        assertEquals(InicioMapaRules.Atencion.SIN_ACTIVIDAD, mapa[2L])
        assertNull("sin entrada no es de campo: sin color", mapa[3L])
    }

    // ── Textos ──────────────────────────────────────────────────────────────

    @Test
    fun losTextosDelMapa() {
        assertEquals("6 en jornada", InicioMapaRules.enCampoTexto(6))
        assertEquals("6 en jornada", InicioMapaRules.resumenEquipo(6, 0))
        assertEquals("6 en jornada · 1 atrasada", InicioMapaRules.resumenEquipo(6, 1))
        assertEquals("6 en jornada · 2 atrasadas", InicioMapaRules.resumenEquipo(6, 2))
        assertEquals("Cómo llegar a Clínica Santa Elena", InicioMapaRules.etiquetaComoLlegar("Clínica Santa Elena"))
        assertEquals("Cómo llegar", InicioMapaRules.etiquetaComoLlegar(null))
        assertEquals("DP", InicioMapaRules.iniciales("Diego Pérez Luna"))
        assertEquals("D", InicioMapaRules.iniciales("diego"))
        assertEquals("?", InicioMapaRules.iniciales("  "))
        assertEquals("?", InicioMapaRules.iniciales(null))
    }
}
