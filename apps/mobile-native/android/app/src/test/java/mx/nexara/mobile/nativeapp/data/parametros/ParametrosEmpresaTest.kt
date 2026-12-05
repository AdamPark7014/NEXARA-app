package mx.nexara.mobile.nativeapp.data.parametros

import android.app.Application
import mx.nexara.mobile.nativeapp.data.parametros.ParametrosEmpresa as P
import mx.nexara.mobile.nativeapp.ui.common.LivePhotoEncoding
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityGeofence
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.BandejaRules
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * Los parámetros de la empresa que manda `GET me/navigation` en `parametros`: la app los lee con su valor de siempre como respaldo (sin dato, fuera de rango, de
 * otro tipo o de otra empresa rige lo que estaba fijo) y los puntos que antes los tenían escritos (radio de la zona, foto, lote de evidencias y jornada) los leen de aquí.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class ParametrosEmpresaTest {
    @After fun suelta() = P.restaurar()

    /** Lo que contestaría la API a una empresa que cambió todo: números como JSON (Double) y horas como texto. */
    private val deLaEmpresa: Map<String, Any?> = mapOf(
        "actividades.radio_geocerca_m" to 800.0,
        "asistencia.radio_sitio_m" to 150.0,
        "evidencias.foto_max_px" to 1600.0,
        "evidencias.foto_calidad" to 0.8,
        "evidencias.lote_max" to 100.0,
        "jornada.entrada" to "09:00",
        "jornada.salida" to "17:30",
        "jornada.gracia_min" to 10.0,
    )

    // ── Respaldo ────────────────────────────────────────────────────────────

    @Test fun `sin parametros todo vale lo de siempre`() {
        assertEquals(500, P.radioGeocercaM)
        assertEquals(300, P.radioSitioM)
        assertEquals(1280, P.fotoMaxPx)
        assertEquals(0.6, P.fotoCalidad, 0.0)
        assertEquals(60, P.fotoCalidadPct)
        assertEquals(50, P.loteMax)
        assertEquals("10:00", P.jornadaEntrada)
        assertEquals("18:00", P.jornadaSalida)
        assertEquals(15, P.graciaMin)
    }

    @Test fun `una API vieja que manda null o vacio deja todo de fabrica`() {
        P.fijar(deLaEmpresa)
        P.fijar(null)
        assertEquals(500, P.radioGeocercaM)
        P.fijar(emptyMap())
        assertEquals("10:00", P.jornadaEntrada)
    }

    // ── Lo que dice la empresa ──────────────────────────────────────────────

    @Test fun `lee lo de la empresa, con numeros que llegan como Double y como texto`() {
        P.fijar(deLaEmpresa + mapOf("evidencias.lote_max" to "200"))
        assertEquals(800, P.radioGeocercaM)
        assertEquals(150, P.radioSitioM)
        assertEquals(1600, P.fotoMaxPx)
        assertEquals(0.8, P.fotoCalidad, 0.0)
        assertEquals(80, P.fotoCalidadPct)
        assertEquals(200, P.loteMax)
        assertEquals("09:00", P.jornadaEntrada)
        assertEquals("17:30", P.jornadaSalida)
        assertEquals(10, P.graciaMin)
    }

    @Test fun `una hora de un digito se entiende y una mal escrita cae a la de fabrica`() {
        P.fijar(mapOf("jornada.entrada" to "9:30", "jornada.salida" to "25:00"))
        assertEquals("09:30", P.jornadaEntrada)
        assertEquals("18:00", P.jornadaSalida)
    }

    @Test fun `fuera de rango, con decimales donde va un entero o de otro tipo cae al respaldo`() {
        P.fijar(
            mapOf(
                "actividades.radio_geocerca_m" to 50.0, // mínimo 100
                "asistencia.radio_sitio_m" to 300.5, // entero
                "evidencias.foto_max_px" to 99_999.0, // máximo 4096
                "evidencias.foto_calidad" to 2.0, // máximo 1
                "evidencias.lote_max" to "muchos",
                "jornada.gracia_min" to true,
            ),
        )
        assertEquals(500, P.radioGeocercaM)
        assertEquals(300, P.radioSitioM)
        assertEquals(1280, P.fotoMaxPx)
        assertEquals(60, P.fotoCalidadPct)
        assertEquals(50, P.loteMax)
        assertEquals(15, P.graciaMin)
    }

    @Test fun `una clave que la app no conoce se ignora`() {
        P.fijar(mapOf("herramientas.codigo_vigencia_h" to 72.0, "actividades.radio_geocerca_m" to 700.0))
        assertEquals(setOf("actividades.radio_geocerca_m"), P.actuales().keys)
        assertEquals(700, P.radioGeocercaM)
    }

    // ── Los puntos que antes lo tenían fijo ─────────────────────────────────

    @Test fun `la geocerca usa el radio de la empresa y sin dato los 500 de siempre`() {
        assertEquals(500, ActivityGeofence.radioM())
        assertEquals(ActivityGeofence.RADIO_M, ActivityGeofence.radioM())
        P.fijar(deLaEmpresa)
        assertEquals(800, ActivityGeofence.radioM())
        // El mensaje de salida dice el radio vigente.
        assertEquals(true, ActivityGeofence.mensajeSalida(900).contains("el máximo es 800 m"))
    }

    @Test fun `la foto se reduce y se comprime con lo de la empresa y sin dato 1280 y 60`() {
        assertEquals(1280, LivePhotoEncoding.maxEdgePx())
        assertEquals(60, LivePhotoEncoding.calidadJpeg())
        P.fijar(deLaEmpresa)
        assertEquals(1600, LivePhotoEncoding.maxEdgePx())
        assertEquals(80, LivePhotoEncoding.calidadJpeg())
    }

    @Test fun `el lote de evidencias de la bandeja usa el de la empresa y sin dato 50`() {
        assertEquals(50, BandejaRules.topeLote())
        P.fijar(deLaEmpresa)
        assertEquals(100, BandejaRules.topeLote())
    }

    @Test fun `la hora por omision de las actividades es la de entrada y la de salida de la empresa`() {
        assertEquals("10:00", CoreActivityKinds.horaDeOficina())
        assertEquals("10:00", CoreActivityKinds.horaDeEntrada(null))
        assertEquals("18:00", CoreActivityKinds.horaDeSalidaDeOficina())
        P.fijar(deLaEmpresa)
        assertEquals("09:00", CoreActivityKinds.horaDeOficina())
        // Sin la entrada de quien ejecuta (dirección no tiene horario) rige la de la oficina de la empresa; con la suya, la suya.
        assertEquals("09:00", CoreActivityKinds.horaDeEntrada(null))
        assertEquals("08:00", CoreActivityKinds.horaDeEntrada("08:00"))
        assertEquals("17:30", CoreActivityKinds.horaDeSalidaDeOficina())
        assertEquals(9 to 0, CoreActivityKinds.parseHora(null))
        assertEquals("09:00", CoreActivityKinds.FormState().hora)
    }

    // ── Guardado en el teléfono ─────────────────────────────────────────────

    private fun tienda() = ParametrosEmpresaStore(RuntimeEnvironment.getApplication())

    @Test fun `lo que llega se guarda y al arrancar en frio vuelve para la misma empresa`() {
        tienda().recibir(7L, deLaEmpresa)
        assertEquals(800, P.radioGeocercaM)
        // Arranque en frío: la memoria está de fábrica y se carga lo guardado.
        P.restaurar()
        assertEquals(500, P.radioGeocercaM)
        tienda().cargar(7L)
        assertEquals(800, P.radioGeocercaM)
        assertEquals("17:30", P.jornadaSalida)
        assertEquals(0.8, P.fotoCalidad, 0.0)
    }

    @Test fun `lo guardado de otra empresa o sin sesion nunca se usa`() {
        tienda().recibir(7L, deLaEmpresa)
        P.restaurar()
        tienda().cargar(8L)
        assertEquals(500, P.radioGeocercaM)
        tienda().cargar(null)
        assertEquals(500, P.radioGeocercaM)
    }

    @Test fun `una API vieja sin parametros no borra lo que ya habia`() {
        tienda().recibir(7L, deLaEmpresa)
        tienda().recibir(7L, null)
        assertEquals(800, P.radioGeocercaM)
        P.restaurar()
        tienda().cargar(7L)
        assertEquals(800, P.radioGeocercaM)
    }

    @Test fun `al cerrar sesion no queda nada de la empresa`() {
        tienda().recibir(7L, deLaEmpresa)
        tienda().olvidar()
        assertEquals(500, P.radioGeocercaM)
        tienda().cargar(7L)
        assertEquals(500, P.radioGeocercaM)
    }
}
