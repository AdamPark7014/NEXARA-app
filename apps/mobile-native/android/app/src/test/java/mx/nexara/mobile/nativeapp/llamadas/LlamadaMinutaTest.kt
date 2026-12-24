package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.NotaAcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.NotaTemaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NotasTramoDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import mx.nexara.mobile.nativeapp.reuniones.AdtsPartidor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Quién graba, en qué parte va y qué notas se ven: las mismas reglas que la web (`LlamadasProvider.tsx`). */
class LlamadaMinutaTest {
    private fun persona(id: Long, userId: Long?, estado: String = "DENTRO", rol: String = "PERSONAL", nombre: String = "Ana Ríos", empresa: String? = null) =
        ParticipanteDto(id = id, userId = userId, nombre = nombre, empresa = empresa, rol = rol, estado = estado)

    private fun llamada(vararg p: ParticipanteDto, estado: String = "EN_CURSO") = LlamadaDto(id = 1, estado = estado, participantes = p.toList())

    @Test
    fun grabaSoloElPrimeroDelEquipoQueSigueDentro() {
        val l = llamada(persona(10, 1), persona(11, 2))
        assertTrue(LlamadaMinuta.meTocaGrabar(l, yoId = 1, minuta = true))
        assertFalse(LlamadaMinuta.meTocaGrabar(l, yoId = 2, minuta = true))
    }

    @Test
    fun siElPrimeroSaleSigueElSiguiente() {
        val l = llamada(persona(10, 1, estado = "SALIO"), persona(11, 2))
        assertTrue(LlamadaMinuta.meTocaGrabar(l, yoId = 2, minuta = true))
    }

    @Test
    fun elClienteYLosInvitadosNoCuentan() {
        val l = llamada(persona(5, null, rol = "CLIENTE"), persona(11, 2))
        assertTrue(LlamadaMinuta.meTocaGrabar(l, yoId = 2, minuta = true))
    }

    @Test
    fun noSeGrabaSinMinutaNiAntesDeContestar() {
        val p = persona(10, 1)
        assertFalse(LlamadaMinuta.meTocaGrabar(llamada(p), yoId = 1, minuta = false))
        assertFalse(LlamadaMinuta.meTocaGrabar(llamada(p, estado = "SONANDO"), yoId = 1, minuta = true))
        assertFalse(LlamadaMinuta.meTocaGrabar(null, yoId = 1, minuta = true))
    }

    @Test
    fun elNumeroDeParteSaleDelTiempoIgualQueEnLaWeb() {
        assertEquals(1, LlamadaMinuta.numeroDeParte(ahoraMs = 1_000, contestadaMs = 1_000))
        assertEquals(11, LlamadaMinuta.numeroDeParte(ahoraMs = 61_000, contestadaMs = 1_000))
        assertEquals(1, LlamadaMinuta.numeroDeParte(ahoraMs = 0, contestadaMs = 5_000))
        assertEquals(9_999, LlamadaMinuta.numeroDeParte(ahoraMs = 999_999_999, contestadaMs = 0))
    }

    @Test
    fun quienEsperaAfueraYComoSeAnuncia() {
        val l = llamada(
            persona(1, 9),
            persona(2, null, estado = "ESPERANDO", rol = "INVITADO", nombre = "Rosa Méndez", empresa = "Farmacias Aurora"),
            persona(3, null, estado = "ESPERANDO", rol = "INVITADO", nombre = "Iván Soto"),
            persona(4, null, estado = "RECHAZO", rol = "INVITADO"),
        )
        val esperan = LlamadaMinuta.esperando(l)
        assertEquals(listOf(2L, 3L), esperan.map { it.id })
        assertEquals("de Farmacias Aurora pide entrar con el enlace de invitados", LlamadaMinuta.pideEntrar(esperan[0]))
        assertEquals("pide entrar con el enlace de invitados", LlamadaMinuta.pideEntrar(esperan[1]))
    }

    @Test
    fun notasEnVivoLoNuevoArribaYSinRepetir() {
        val viejas = NotasGuardadasDto(notas = NotasTramoDto(decisiones = listOf("Cambiar la cámara 4"), pendientes = listOf("Mandar la cotización")))
        val nuevas = NotasGuardadasDto(
            notas = NotasTramoDto(
                decisiones = listOf("Cambiar la cámara 4"),
                acuerdos = listOf(NotaAcuerdoDto(que = "Visita el lunes", responsable = "Iván"), NotaAcuerdoDto(que = "Enviar fotos")),
                temas = listOf(NotaTemaDto("Accesos", listOf("Falta un lector", "Hay dos tarjetas", "Uno más"))),
            ),
        )
        assertEquals(
            listOf(
                "Decisión: Cambiar la cámara 4",
                "Acuerdo: Visita el lunes (Iván)",
                "Acuerdo: Enviar fotos",
                "Accesos: Falta un lector",
                "Accesos: Hay dos tarjetas",
                "Pendiente: Mandar la cotización",
            ),
            LlamadaMinuta.notasEnVivo(listOf(viejas, nuevas)),
        )
        assertEquals(2, LlamadaMinuta.notasEnVivo(listOf(viejas, nuevas), max = 2).size)
        assertEquals(emptyList<String>(), LlamadaMinuta.notasEnVivo(null))
    }

    @Test
    fun cadaTrozoDeAacLlevaUnEncabezadoQueElServidorEntiende() {
        val cuerpo = ByteArray(300) { 7 }
        val frame = CodificadorAac.encabezado(cuerpo.size) + cuerpo
        val leido = AdtsPartidor.extraer(frame + frame)
        assertEquals(2, leido.frames)
        assertEquals(frame.size * 2, leido.usados)
    }
}
