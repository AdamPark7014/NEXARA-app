package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mismos textos que `cargaDelDia` de la web. */
class CargaDelDiaRulesTest {
    // 18-12-2026 12:00 en México = 18:00 UTC.
    private val ahora = Instant.parse("2026-12-18T18:00:00Z").toEpochMilli()
    private fun u(
        entrada: String? = "2026-12-18T15:00:00Z",
        salida: String? = null,
        abiertas: List<TeamBoardOpenActivityDto> = emptyList(),
        idle: String? = null,
    ) = TeamBoardUserDto(id = 1, nombre = "Ana", entradaHoyAtJson = entrada, salidaHoyAt = salida, openActivities = abiertas, idleSinceAt = idle)

    @Test
    fun textosDeLaCarga() {
        assertEquals("Ya salió", CargaDelDiaRules.carga(u(salida = "2026-12-18T17:00:00Z"), ahora)?.texto)
        assertEquals("Sin checar hoy", CargaDelDiaRules.carga(u(entrada = null), ahora)?.texto)
        assertEquals("Libre desde 10:40", CargaDelDiaRules.carga(u(idle = "2026-12-18T16:40:00Z"), ahora)?.texto)
        val dos = listOf(
            TeamBoardOpenActivityDto(id = 1, minutosPlan = 120.0, enCurso = true),
            TeamBoardOpenActivityDto(id = 2, minutosPlan = 60.0),
        )
        assertEquals("2 abiertas · 3 h planeadas · trabajando", CargaDelDiaRules.carga(u(abiertas = dos), ahora)?.texto)
        assertNull(CargaDelDiaRules.carga(u().copy(entradaHoyAtJson = TeamBoardUserDto.NO_VINO), ahora))
    }
}
