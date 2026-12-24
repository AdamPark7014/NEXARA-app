package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ActividadBreveDto
import mx.nexara.mobile.nativeapp.data.api.MisAcuerdosDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionBreveDto
import mx.nexara.mobile.nativeapp.ui.console.reuniones.AcuerdosRules.Opcion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Cómo va un acuerdo y qué se le puede hacer, igual que en la web (`AcuerdosGuardados.tsx`, `AcuerdosAbiertos.tsx`). */
class AcuerdosRulesTest {
    private fun acuerdo(
        estado: String = "PENDIENTE",
        tipo: String = "ACUERDO",
        vencido: Boolean = false,
        dias: Int = 0,
        actividad: ActividadBreveDto? = null,
        cumplidoPorActividad: Boolean? = null,
        responsable: Long? = 9,
        mio: Boolean? = null,
        puede: PuedeAcuerdoDto? = null,
    ) = AcuerdoDto(
        id = 1, meetingId = 5, tipo = tipo, descripcion = "Mandar el plano", estado = estado, responsableId = responsable,
        responsable = responsable?.let { PersonaBreveDto(it, "David Morales") }, fechaCompromiso = "2026-12-18T00:00:00.000Z", vencido = vencido, diasVencido = dias,
        activity = actividad, cumplidoPorActividad = cumplidoPorActividad, mio = mio, puede = puede,
        meeting = ReunionBreveDto(5, "Avance Biblioteca", "REVISION_AVANCES", "2026-12-16T00:00:00.000Z"),
    )

    @Test fun `dice como va`() {
        fun t(a: AcuerdoDto) = AcuerdosRules.estado(a).texto
        assertEquals("Pendiente", t(acuerdo()))
        assertEquals("Actividad creada", t(acuerdo(actividad = ActividadBreveDto(3, "AN-3"))))
        assertEquals("En proceso", t(acuerdo("EN_PROCESO", actividad = ActividadBreveDto(3, "AN-3"))))
        assertEquals("1 día tarde", t(acuerdo(vencido = true, dias = 1)))
        assertEquals("4 días tarde", t(acuerdo("EN_PROCESO", vencido = true, dias = 4)))
        assertEquals("Cumplido", t(acuerdo("CUMPLIDO", vencido = true, dias = 4)))
        assertEquals("Cancelado", t(acuerdo("CANCELADO")))
        assertEquals("Lección aprendida", t(acuerdo(tipo = "LECCION")))
        assertEquals(NxTone.Warning, AcuerdosRules.estado(acuerdo(tipo = "RIESGO")).tono)
    }

    @Test fun `si su actividad ya se termino cuenta como cumplido`() {
        val a = acuerdo(cumplidoPorActividad = true, actividad = ActividadBreveDto(3, "AN-3", estatus = "FINALIZADA"))
        assertEquals("Cumplido", AcuerdosRules.estado(a).texto)
        assertFalse(AcuerdosRules.abierto(a))
        assertTrue(AcuerdosRules.opciones(a, mueve = true, conduce = false, corrige = false).isEmpty())
    }

    @Test fun `quien conduce lo mueve, lo corrige y lo cancela`() {
        assertEquals(listOf(Opcion.CUMPLIDO, Opcion.EN_PROCESO, Opcion.CORREGIR, Opcion.CANCELAR), AcuerdosRules.opciones(acuerdo(), true, true, true))
        assertEquals(listOf(Opcion.CUMPLIDO, Opcion.CORREGIR, Opcion.CANCELAR), AcuerdosRules.opciones(acuerdo("EN_PROCESO"), true, true, true))
        // Uno cerrado solo se corrige (se regresa a pendiente desde ahí).
        assertEquals(listOf(Opcion.CORREGIR), AcuerdosRules.opciones(acuerdo("CUMPLIDO"), true, true, true))
    }

    @Test fun `el responsable solo dice como va y los demas nada`() {
        assertEquals(listOf(Opcion.CUMPLIDO, Opcion.EN_PROCESO), AcuerdosRules.opciones(acuerdo(), mueve = true, conduce = false, corrige = false))
        assertTrue(AcuerdosRules.opciones(acuerdo(), mueve = false, conduce = false, corrige = false).isEmpty())
    }

    @Test fun `se vuelve actividad solo si sigue abierto, tiene responsable y no la tiene ya`() {
        assertTrue(AcuerdosRules.puedeSerActividad(acuerdo(), permitido = true))
        assertFalse(AcuerdosRules.puedeSerActividad(acuerdo(), permitido = false))
        assertFalse(AcuerdosRules.puedeSerActividad(acuerdo(responsable = null), permitido = true))
        assertFalse(AcuerdosRules.puedeSerActividad(acuerdo(actividad = ActividadBreveDto(3)), permitido = true))
        assertFalse(AcuerdosRules.puedeSerActividad(acuerdo("CUMPLIDO"), permitido = true))
        assertFalse(AcuerdosRules.puedeSerActividad(acuerdo(tipo = "RIESGO"), permitido = true))
    }

    @Test fun `la linea dice a quien le toca, para cuando y su actividad`() {
        assertEquals("David · vie 18 dic · AN-3", AcuerdosRules.linea(acuerdo(actividad = ActividadBreveDto(3, "AN-3"))))
        assertEquals("vie 18 dic", AcuerdosRules.linea(acuerdo(responsable = null)))
        assertEquals("Avance Biblioteca, mié 16 dic", AcuerdosRules.reunion(acuerdo()))
    }

    @Test fun `los filtros de los abiertos`() {
        val lista = listOf(acuerdo(mio = true), acuerdo(mio = false, vencido = true, dias = 2), acuerdo(mio = false))
        assertEquals(listOf(3, 1, 1), AcuerdosRules.Filtro.entries.map { f -> lista.count(f.pasa) })
    }

    @Test fun `con un servidor anterior los abiertos son solo los mios`() {
        val r = AcuerdosRules.deRespaldo(MisAcuerdosDto(acuerdos = listOf(acuerdo(), acuerdo("CUMPLIDO"), acuerdo(vencido = true, dias = 1))))
        assertEquals(2, r.acuerdos?.size)
        assertEquals(1, r.vencidos)
        assertTrue(r.acuerdos.orEmpty().all { it.mio == true && it.puede?.mover == true && it.puede?.crearActividad == false })
    }
}
