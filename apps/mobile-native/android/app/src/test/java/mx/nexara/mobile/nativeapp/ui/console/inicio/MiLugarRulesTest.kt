package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.MiLugarDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarSinLugarDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarTendenciaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Tu lugar» del Inicio (Adam, 20-12-2026). Mismos casos que `apps/web/lib/inicio-lugar.spec.ts`: la regla vive en la API y la app solo
 * decide qué se enseña y con qué palabras; web, Android e iOS dicen lo mismo.
 */
class MiLugarRulesTest {
    private val base = MiLugarDto(
        periodo = "semana",
        desde = "2026-12-14",
        hasta = "2026-12-20",
        grupo = "campo",
        tituloGrupo = "Campo y soporte",
        posicion = 3,
        total = 8,
        indice = 92.0,
        nivel = "EN_TIEMPO",
        promedioGrupo = 85.0,
        mejorIndice = 120.0,
        medidas = 6,
        minimoMedidas = 3,
        tendencia = MiLugarTendenciaDto(indiceAnterior = 88.0, delta = 4.0, sentido = "sube"),
        sinLugar = null,
    )

    @Test
    fun diceLaPosicionElIndiceElPromedioYElMejor() {
        val l = MiLugarRules.lectura(base)!!
        assertEquals("3.º de 8", l.principal)
        assertTrue(l.conLugar)
        assertEquals(
            listOf(
                MiLugarRules.Cifra("Tu índice", "92", destaca = true),
                MiLugarRules.Cifra("Promedio", "85"),
                MiLugarRules.Cifra("El mejor", "120"),
            ),
            l.cifras,
        )
        assertEquals("Estás arriba del promedio de tu rango.", l.mensaje)
        assertEquals("Campo y soporte · esta semana", l.subtitulo)
    }

    @Test
    fun laTendenciaSeLeeContraElPeriodoAnteriorYSeDiceConPalabras() {
        val sube = MiLugarRules.lectura(base)!!.tendencia!!
        assertEquals("▲ 4 vs semana pasada", sube.texto)
        assertEquals("Subes 4 puntos contra la semana pasada", sube.lectura)
        assertEquals(MiLugarRules.Sentido.SUBE, sube.sentido)

        val baja = MiLugarRules.lectura(base.copy(periodo = "mes", tendencia = MiLugarTendenciaDto(96.0, -1.0, "baja")))!!.tendencia!!
        assertEquals("▼ 1 vs mes pasado", baja.texto)
        assertEquals("Bajas 1 punto contra el mes pasado", baja.lectura)
        assertEquals(MiLugarRules.Sentido.BAJA, baja.sentido)

        assertEquals("Igual que la semana pasada", MiLugarRules.lectura(base.copy(tendencia = MiLugarTendenciaDto(92.0, 0.0, "igual")))!!.tendencia?.texto)
        assertNull(MiLugarRules.lectura(base.copy(tendencia = null))!!.tendencia)
    }

    @Test
    fun elPrimeroLoSabePorDebajoDelPromedioTambien() {
        assertEquals("Vas al frente de tu rango.", MiLugarRules.lectura(base.copy(posicion = 1, indice = 120.0))!!.mensaje)
        assertEquals("Estás por debajo del promedio de tu rango.", MiLugarRules.lectura(base.copy(indice = 70.0))!!.mensaje)
        assertEquals("Vas justo en el promedio de tu rango.", MiLugarRules.lectura(base.copy(indice = 85.0))!!.mensaje)
    }

    @Test
    fun soloEnSuRangoNoHayConQuienCompararse() {
        val l = MiLugarRules.lectura(base.copy(posicion = 1, total = 1, promedioGrupo = 92.0, mejorIndice = 92.0))!!
        assertEquals("1.º de 1", l.principal)
        assertEquals(listOf("Tu índice", "Promedio"), l.cifras.map { it.etiqueta })
        assertNull(l.mensaje)
    }

    @Test
    fun sinLugarAunDiceCuantasActividadesFaltanSinCifrasNiBarra() {
        val motivo = "Llevas 1 de 3 actividades medidas esta semana; con 3 entras al ranking."
        val l = MiLugarRules.lectura(
            base.copy(posicion = null, indice = 100.0, medidas = 1, tendencia = null, sinLugar = MiLugarSinLugarDto("pocas_actividades", motivo)),
        )!!
        assertEquals("Sin lugar aún", l.principal)
        assertFalse(l.conLugar)
        assertTrue(l.cifras.isEmpty())
        assertNull(l.barra)
        assertNull(l.tendencia)
        assertEquals(motivo, l.motivo)
        assertTrue(l.motivo!!.contains("1 de 3"))
    }

    @Test
    fun quienNoSeMideOAunNoLlegaNoVeLaTarjeta() {
        assertNull(MiLugarRules.lectura(null))
        assertNull(
            MiLugarRules.lectura(
                base.copy(
                    grupo = null,
                    tituloGrupo = null,
                    posicion = null,
                    total = 0,
                    indice = null,
                    sinLugar = MiLugarSinLugarDto("no_se_mide", "Tu puesto no entra a la comparación entre compañeros."),
                ),
            ),
        )
        // Aun con grupo, «no se mide» manda.
        assertNull(MiLugarRules.lectura(base.copy(sinLugar = MiLugarSinLugarDto("no_se_mide", "x"))))
    }

    @Test
    fun laBarraPoneElIndiceCienALaMitadYNoSeSaleDeCeroACien() {
        val b = MiLugarRules.lectura(base.copy(indice = 100.0, promedioGrupo = 100.0, mejorIndice = 100.0))!!.barra!!
        assertEquals(0.5f, b.indice, 0.0001f)
        assertEquals(0.5f, b.promedio!!, 0.0001f)
        assertEquals(0.5f, b.mejor!!, 0.0001f)
        assertEquals(1f, MiLugarRules.lectura(base.copy(indice = 300.0))!!.barra!!.indice, 0.0001f)
        assertEquals(0.04f, MiLugarRules.lectura(base.copy(indice = 40.0))!!.barra!!.indice, 0.0001f)
    }

    @Test
    fun ordinalEnMasculino() {
        assertEquals("1.º", MiLugarRules.ordinal(1))
        assertEquals("12.º", MiLugarRules.ordinal(12))
    }

    @Test
    fun elMesCambiaLasPalabrasDelSubtituloYDeLaTendencia() {
        val l = MiLugarRules.lectura(base.copy(periodo = "mes"))!!
        assertEquals("Campo y soporte · este mes", l.subtitulo)
        assertEquals("▲ 4 vs mes pasado", l.tendencia!!.texto)
    }

    @Test
    fun laLecturaParaTalkBackDiceTodoEnUnaFrase() {
        val frase = MiLugarRules.lectura(base)!!.lectura
        assertTrue(frase.contains("3.º de 8"))
        assertTrue(frase.contains("Tu índice 92"))
        assertTrue(frase.contains("Subes 4 puntos contra la semana pasada"))
        assertNotNull(MiLugarRules.lectura(base)!!.mensaje)
    }

    @Test
    fun losDecimalesNoSeDisfrazanDeEnteros() {
        assertEquals("92", MiLugarRules.numero(92.0))
        assertEquals("92.5", MiLugarRules.numero(92.5))
    }

    @Test
    fun deCuantosConYSinRango() {
        assertEquals("de 9 en Campo y soporte", MiLugarRules.deCuantos(MiLugarDto(grupo = "campo", tituloGrupo = "Campo y soporte", total = 9)))
        assertEquals("de 4", MiLugarRules.deCuantos(MiLugarDto(grupo = "campo", total = 4)))
    }
}
