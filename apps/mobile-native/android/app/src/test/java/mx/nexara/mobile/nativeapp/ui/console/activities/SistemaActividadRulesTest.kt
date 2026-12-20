package mx.nexara.mobile.nativeapp.ui.console.activities

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Sistema» de la actividad (20-12-2026): lista, «Otro: texto» de 3 a 60 caracteres, y lo que llega de `GET activities/tipos`. */
class SistemaActividadRulesTest {
    private val r = SistemaActividadRules

    @Test
    fun lasOchoDeRespaldoSonLasDeLaApi() {
        assertEquals(8, r.RESPALDO.size)
        assertEquals("Cámaras (CCTV)", r.RESPALDO.first())
        assertEquals("Energía y UPS", r.RESPALDO.last())
        // La que manda la API gana; sin ella (o vacía) se usa la de respaldo.
        assertEquals(listOf("Solar"), r.lista(listOf("Solar")))
        assertEquals(r.RESPALDO, r.lista(null))
        assertEquals(r.RESPALDO, r.lista(emptyList()))
        assertEquals(r.RESPALDO, r.lista(listOf(" ")))
    }

    @Test
    fun otroSeReconoceConOSinPuntosYAcentos() {
        assertTrue(r.esOtro("Otro"))
        assertTrue(r.esOtro("Otro…"))
        assertTrue(r.esOtro("otro..."))
        assertTrue(r.esOtro("Otro: Cercas eléctricas"))
        assertTrue(r.esOtro("  OTRO:  "))
        assertFalse(r.esOtro("Otros sistemas"))
        assertFalse(r.esOtro("Cámaras (CCTV)"))
        assertFalse(r.esOtro(null))
        assertFalse(r.esOtro(""))
    }

    @Test
    fun elTextoDeOtroSeSacaSinElPrefijo() {
        assertEquals("Cercas eléctricas", r.nombreOtro("Otro: Cercas eléctricas"))
        assertEquals("Cercas eléctricas", r.nombreOtro("otro:   Cercas   eléctricas  "))
        assertEquals("", r.nombreOtro("Otro: "))
        assertEquals("", r.nombreOtro("Otro"))
        assertEquals("", r.nombreOtro(null))
        assertEquals("Otro: Cercas", r.deOtro("Cercas"))
        assertEquals("Otro: ", r.deOtro(""))
    }

    @Test
    fun elCampoConservaElEspacioRecienTecleado() {
        // «Cercas» + espacio: si se recortara al mostrarlo, no se podrían escribir dos palabras.
        assertEquals("Cercas ", r.nombreOtroCrudo(r.deOtro("Cercas ")))
        assertEquals("Cercas eléctricas", r.nombreOtroCrudo(r.deOtro("Cercas eléctricas")))
        // Pero lo que se valida y se guarda va limpio.
        assertEquals("Cercas", r.nombreOtro(r.deOtro("Cercas ")))
        assertEquals("Otro: Cercas", r.paraGuardar(r.deOtro("Cercas ")))
    }

    @Test
    fun deOtroNoPasaDeSesentaCaracteres() {
        val largo = "x".repeat(80)
        assertEquals(60, r.nombreOtro(r.deOtro(largo)).length)
        assertNull(r.validar(r.deOtro(largo)))
    }

    @Test
    fun otroPideDeTresASesentaCaracteres() {
        assertNull(r.validar(null))
        assertNull(r.validar(""))
        assertNull(r.validar("Cámaras (CCTV)"))
        assertEquals("Escribe qué sistema es (al menos 3 caracteres)", r.validar("Otro: "))
        assertEquals("Escribe qué sistema es (al menos 3 caracteres)", r.validar("Otro: ab"))
        assertEquals("Escribe qué sistema es (al menos 3 caracteres)", r.validar(r.deOtro("  ab  ")))
        assertNull(r.validar("Otro: abc"))
        assertNull(r.validar("Otro: " + "x".repeat(60)))
        assertEquals("Máximo 60 caracteres", r.validar("Otro: " + "x".repeat(61)))
    }

    @Test
    fun alGuardarVaLimpioOVacioNoSeManda() {
        assertNull(r.paraGuardar(null))
        assertNull(r.paraGuardar("   "))
        assertEquals("Control de acceso", r.paraGuardar("  Control de acceso "))
        assertEquals("Otro: Cercas eléctricas", r.paraGuardar("otro:   Cercas    eléctricas "))
        assertEquals("Otro: Cercas eléctricas", r.paraGuardar("Otro: Cercas eléctricas"))
    }

    @Test
    fun enPantallaSeLeeSoloElTexto() {
        assertEquals("", r.visible(null))
        assertEquals("", r.visible("  "))
        assertEquals("Cámaras (CCTV)", r.visible("Cámaras (CCTV)"))
        assertEquals("Cercas eléctricas", r.visible("Otro: Cercas eléctricas"))
        assertEquals("Otro", r.visible("Otro: "))
    }

    @Test
    fun laListaMuestraElSistemaOLaOpcionOtro() {
        val lista = r.RESPALDO
        assertEquals("", r.opcion(null, lista))
        assertEquals("", r.opcion("", lista))
        assertEquals("Red y cableado", r.opcion("Red y cableado", lista))
        assertEquals(r.OPCION_OTRO, r.opcion("Otro: ", lista))
        assertEquals(r.OPCION_OTRO, r.opcion("Otro: Cercas", lista))
        assertEquals("Otro…", r.etiquetaDeOpcion(r.OPCION_OTRO))
        assertEquals("Red y cableado", r.etiquetaDeOpcion("Red y cableado"))
    }

    @Test
    fun soloLosTiposQueLoPidenPreguntanElSistema() {
        assertTrue(r.pide(TipoActividadDto(clave = "proyectos.cableado", pideSistema = true)))
        assertFalse(r.pide(TipoActividadDto(clave = "operativo.compra")))
        assertFalse(r.pide(null))
    }

    @Test
    fun elCatalogoDeLaApiSeLeeConSistemasYOtro() {
        val json = """
            {
              "areas": [{"clave": "proyectos", "nombre": "Proyectos", "ayuda": "Obra de un proyecto"}],
              "tipos": [
                {"clave": "proyectos.cableado", "area": "proyectos", "nombre": "Cableado y canalización", "ayuda": "Tender cable",
                 "coreKind": "obra", "ticketType": "INSTALACION", "ticketTypeCustom": null, "titulo": "Cableado y canalización: ",
                 "pide": ["proyecto", "horario", "equipos"], "cierre": "Fotos de la ruta", "lugar": "campo", "formulario": [], "pideSistema": true},
                {"clave": "proyectos.cierre", "area": "proyectos", "nombre": "Cierre y entrega", "ayuda": "Entregar",
                 "coreKind": "proyecto", "ticketType": "OTRO", "ticketTypeCustom": "Cierre y entrega", "titulo": "Cierre y entrega: ",
                 "pide": ["proyecto"], "cierre": "Acta", "lugar": "campo", "formulario": [], "pideSistema": false}
              ],
              "sistemas": ["Cámaras (CCTV)", "Control de acceso", "Red y cableado", "Alarma e intrusión",
                           "Detección de incendio", "Videoportero e interfon", "Audio y voceo", "Energía y UPS"],
              "sistemaOtro": {"prefijo": "Otro: ", "etiqueta": "Otro…", "min": 3, "max": 60}
            }
        """.trimIndent()
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        val c = moshi.adapter(CatalogoTiposDto::class.java).fromJson(json)!!
        assertEquals(8, c.sistemas.size)
        assertEquals(SistemaOtroDto("Otro: ", "Otro…", 3, 60), c.sistemaOtro)
        assertTrue(r.pide(c.tipos[0]))
        assertFalse(r.pide(c.tipos[1]))
        // Lo que manda la API es lo que se enseña.
        assertEquals(c.sistemas, r.lista(c.sistemas))
    }

    @Test
    fun unaApiVieja_sinSistemas_seSigueLeyendo() {
        val json = """{"areas": [], "tipos": [{"clave": "proyectos.instalacion", "area": "proyectos", "nombre": "Instalación", "coreKind": "obra"}]}"""
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        val c = moshi.adapter(CatalogoTiposDto::class.java).fromJson(json)!!
        assertTrue(c.sistemas.isEmpty())
        assertNull(c.sistemaOtro)
        assertFalse(r.pide(c.tipos[0]))
        assertEquals(r.RESPALDO, r.lista(c.sistemas))
    }
}
