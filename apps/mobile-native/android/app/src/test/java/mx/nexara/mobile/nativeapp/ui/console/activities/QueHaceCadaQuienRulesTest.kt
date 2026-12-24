package mx.nexara.mobile.nativeapp.ui.console.activities

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.PanelEnCursoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.QueHaceCadaQuienRules.Vista
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QueHaceCadaQuienRulesTest {
    @Test fun soloLosPuestosQueLaApiContesta() {
        assertTrue(QueHaceCadaQuienRules.ve("rh", false))
        assertTrue(QueHaceCadaQuienRules.ve(" CEO ", false))
        assertTrue(QueHaceCadaQuienRules.ve("dir_operaciones", false))
        assertTrue(QueHaceCadaQuienRules.ve(null, true))
        assertFalse(QueHaceCadaQuienRules.ve("coord_operaciones", false))
        assertFalse(QueHaceCadaQuienRules.ve(null, false))
    }

    @Test fun duracionComoLaWeb() {
        assertEquals("1 h 35 min", QueHaceCadaQuienRules.duracion(95.0))
        assertEquals("40 min", QueHaceCadaQuienRules.duracion(40.0))
        assertEquals("2 h", QueHaceCadaQuienRules.duracion(120.0))
        assertEquals("0 min", QueHaceCadaQuienRules.duracion(null))
        assertEquals("0 min", QueHaceCadaQuienRules.duracion(-3.0))
    }

    @Test fun leeLaRespuestaDeLaApiYFiltra() {
        val json = """{"enCurso":[
            {"userId":104,"nombre":"Javier Morales","actividadId":7,"frase":"Javier está instalando cámaras","vertiente":"PROYECTO","clase":"campo","proyectoId":3,"desde":"2026-12-24T15:00:00Z","minutos":95,"estimadoMin":60,"pasada":true},
            {"userId":105,"nombre":"Sofía Martínez","actividadId":8,"frase":"Sofía está haciendo una cotización","vertiente":"OPERATIVO","clase":"administrativa","proyectoId":null,"desde":"2026-12-24T16:00:00Z","minutos":20,"estimadoMin":null,"pasada":false}
        ],"cuenta":{"personas":2,"campo":1,"administrativas":1}}"""
        val panel = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(PanelEnCursoDto::class.java).fromJson(json)!!
        val filas = panel.enCurso.orEmpty()
        assertEquals(2, panel.cuenta?.personas)
        assertEquals(listOf(104L, 105L), QueHaceCadaQuienRules.filtrar(filas, Vista.TODAS).map { it.userId })
        assertEquals(listOf(7L), QueHaceCadaQuienRules.filtrar(filas, Vista.CAMPO).map { it.actividadId })
        assertEquals(listOf(8L), QueHaceCadaQuienRules.filtrar(filas, Vista.ADMINISTRATIVA).map { it.actividadId })
        assertEquals("Proyecto · De campo · estimado 1 h", QueHaceCadaQuienRules.meta(filas[0]))
        assertEquals("Operativo · Administrativa", QueHaceCadaQuienRules.meta(filas[1]))
    }
}
