package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.LocalDate
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.AplicarFormatoRequest
import mx.nexara.mobile.nativeapp.data.api.FormatoActividadDto
import mx.nexara.mobile.nativeapp.data.api.PuntoFormatoDto
import mx.nexara.mobile.nativeapp.data.api.RecetaFormatoDto
import mx.nexara.mobile.nativeapp.data.api.RenglonAplicarDto
import mx.nexara.mobile.nativeapp.data.api.RenglonFormatoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FormatosRulesTest {
    private val montaje = RenglonFormatoDto(titulo = "Montaje", minutosBase = 30, minutosPorUnidad = 45)

    @Test
    fun `base más lo que suma cada unidad, nunca menos de 5`() {
        assertEquals(210, FormatosRules.minutos(montaje, 4))
        assertEquals(5, FormatosRules.minutos(RenglonFormatoDto(minutosBase = 0, minutosPorUnidad = 45), 0))
    }

    @Test
    fun `el total dice cuántas jornadas de 7 horas`() {
        assertEquals("Total 30 min · cabe en 1 jornada", FormatosRules.total(30))
        assertEquals("Total 7 h · cabe en 1 jornada", FormatosRules.total(420))
        assertEquals("Total 9 h 5 min · cabe en 2 jornadas", FormatosRules.total(545))
    }

    @Test
    fun `la evidencia se nombra si tiene puntos, si no se cuentan las fotos`() {
        assertEquals("4 fotos", FormatosRules.evidencia(montaje))
        assertEquals("Rack", FormatosRules.evidencia(montaje.copy(puntos = listOf(PuntoFormatoDto("Rack", listOf("DESPUES"))))))
    }

    @Test
    fun `el siguiente día laboral salta el fin de semana`() {
        assertEquals(LocalDate.of(2026, 11, 11), FormatosRules.siguienteDiaLaboral(LocalDate.of(2026, 11, 10)))
        assertEquals(LocalDate.of(2026, 11, 16), FormatosRules.siguienteDiaLaboral(LocalDate.of(2026, 11, 13)))
    }

    @Test
    fun `el día se lee fácil`() {
        val martes = LocalDate.of(2026, 11, 10)
        assertEquals("Mañana", FormatosRules.etiquetaDia(LocalDate.of(2026, 11, 11), martes))
        assertEquals("Jue 12", FormatosRules.etiquetaDia(LocalDate.of(2026, 11, 12), martes))
        assertEquals("Lun 16", FormatosRules.etiquetaDia(LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 13)))
    }

    @Test
    fun `dice lo que falta`() {
        val r = RenglonEditable(montaje, "Montaje", 210)
        assertNull(FormatosRules.faltante(1, null, listOf(r)))
        assertEquals("Elige quién la lleva", FormatosRules.faltante(null, null, listOf(r)))
        assertEquals("Deja al menos una actividad", FormatosRules.faltante(1, null, emptyList()))
        assertEquals("A una actividad le falta el título", FormatosRules.faltante(1, null, listOf(r.copy(titulo = " "))))
        val servicio = r.copy(base = montaje.copy(coreKind = "servicio"))
        assertEquals("Elige el cliente: lleva actividades de servicio", FormatosRules.faltante(1, null, listOf(servicio)))
        assertNull(FormatosRules.faltante(1, 3, listOf(servicio)))
    }

    @Test
    fun `el botón cuenta bien`() {
        assertEquals("Asignar 1 actividad", FormatosRules.etiqueta(1))
        assertEquals("Asignar 5 actividades", FormatosRules.etiqueta(5))
    }

    // ── «Sistema» y la lista de atajos (20-12-2026) ──────────────────────────────────────────────────────────────

    @Test
    fun `el sistema de un atajo llega al renglon editable y viaja al aplicar`() {
        val base = montaje.copy(coreKind = "obra", tipoClave = "proyectos.cableado", sistema = "Red y cableado")
        val r = RenglonEditable(base, "Cableado", 120)
        assertEquals("Red y cableado", r.sistema)
        // Lo que se cambia en la pantalla manda sobre lo del atajo.
        assertEquals("Control de acceso", r.copy(sistema = "Control de acceso").sistema)
        // Y llega a la API con el tipo del catálogo: ahí se aplica `ticketTypeDeServicio(tipoClave)`.
        val cuerpo = RenglonAplicarDto(
            titulo = r.titulo, coreKind = base.coreKind, tipo = base.tipo, tipoClave = base.tipoClave,
            sistema = SistemaActividadRules.paraGuardar(r.copy(sistema = " otro:  Cercas  eléctricas ").sistema),
            minutos = r.minutos, minutosBase = base.minutosBase, minutosPorUnidad = base.minutosPorUnidad,
            fotos = base.fotos, indicaciones = base.indicaciones, puntos = base.puntos, herramientas = base.herramientas,
        )
        val json = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(AplicarFormatoRequest::class.java)
            .toJson(AplicarFormatoRequest("k", 7, emptyList(), "2026-12-21", null, null, listOf(cuerpo)))
        assertTrue(json, json.contains(""""tipoClave":"proyectos.cableado""""))
        assertTrue(json, json.contains(""""sistema":"Otro: Cercas eléctricas""""))
    }

    @Test
    fun `sin sistema ni tipo de catalogo el cuerpo no manda esos campos`() {
        val cuerpo = RenglonAplicarDto("Montaje", "tarea", null, null, SistemaActividadRules.paraGuardar(""), 30, 30, 0, 4, null, emptyList(), emptyList())
        val json = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(RenglonAplicarDto::class.java).toJson(cuerpo)
        assertFalse(json, json.contains("sistema"))
        assertFalse(json, json.contains("tipoClave"))
    }

    @Test
    fun `un otro sin escribir en un renglon no deja asignar`() {
        val r = RenglonEditable(montaje.copy(coreKind = "obra"), "Cableado", 60)
        assertNull(FormatosRules.sistemaIncompleto(listOf(r)))
        assertNull(FormatosRules.faltante(1, null, listOf(r.copy(sistema = "Red y cableado"))))
        val incompleto = r.copy(sistema = "Otro: ab")
        assertEquals("A «Cableado»: escribe qué sistema es (al menos 3 caracteres)", FormatosRules.sistemaIncompleto(listOf(incompleto)))
        assertEquals("A «Cableado»: escribe qué sistema es (al menos 3 caracteres)", FormatosRules.faltante(1, null, listOf(incompleto)))
        // «Otro: Cercas» sí vale.
        assertNull(FormatosRules.faltante(1, null, listOf(r.copy(sistema = "Otro: Cercas"))))
    }

    @Test
    fun `la lista de atajos dice cuantas actividades trae y cuantas veces se uso`() {
        fun f(n: Int) = FormatoActividadDto(nombre = "Instalación de cámaras", receta = RecetaFormatoDto(renglones = List(n) { montaje }))
        assertEquals("Instalación de cámaras · 1 actividad", FormatosRules.opcion(f(1)))
        assertEquals("Instalación de cámaras · 4 actividades", FormatosRules.opcion(f(4)))
        assertEquals("Todavía no se usa.", FormatosRules.usos(0))
        assertEquals("Se usó 1 vez.", FormatosRules.usos(1))
        assertEquals("Se usó 12 veces.", FormatosRules.usos(12))
    }

    @Test
    fun `el renglon que trae la api se lee con tipo y sistema`() {
        val json = """{"titulo": "Cableado", "coreKind": "obra", "tipoClave": "proyectos.cableado", "sistema": "Red y cableado", "minutosBase": 90}"""
        val r = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(RenglonFormatoDto::class.java).fromJson(json)!!
        assertEquals("proyectos.cableado", r.tipoClave)
        assertEquals("Red y cableado", r.sistema)
        // Una API vieja no los manda: se leen vacíos.
        val vieja = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(RenglonFormatoDto::class.java).fromJson("""{"titulo": "Montaje"}""")!!
        assertNull(vieja.tipoClave)
        assertNull(vieja.sistema)
        assertEquals("", RenglonEditable(vieja, "Montaje", 60).sistema)
    }
}
