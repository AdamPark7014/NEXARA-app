package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityDockRules.Kind
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityDockRules.PasoEstado
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ActivityDockRulesTest {

    private fun dock(
        puedeIniciar: Boolean = false,
        sesion: SesionActividad? = null,
        despachador: Boolean = false,
        estatus: String? = "En Proceso",
        captura: Boolean = true,
        flow: EvidenceFlowDto? = null,
        coreKind: String? = "tarea",
        fotosRequeridas: Int = 4,
    ) = ActivityDockRules.principal(puedeIniciar, sesion, despachador, estatus, captura, flow, coreKind, fotosRequeridas)

    @Test
    fun cerradaNoTieneDock() {
        assertNull(dock(estatus = "Finalizada", puedeIniciar = true))
        assertNull(dock(estatus = "Cancelada"))
        assertNull(dock(estatus = "No cumplida", puedeIniciar = true))
    }

    @Test
    fun iniciarVaPrimero() {
        val d = dock(puedeIniciar = true)
        assertEquals(Kind.INICIAR, d?.kind)
        assertEquals("Iniciar actividad", d?.label)
    }

    @Test
    fun enPausaOfreceReanudar() {
        val d = dock(sesion = SesionActividad(enPausa = true, pausaTipo = "SALIDA"))
        assertEquals(Kind.REANUDAR, d?.kind)
        assertEquals("Se detuvo al marcar tu salida.", d?.hint)
        assertFalse(d!!.pausable)
    }

    @Test
    fun quienNoCapturaNoTieneDock() {
        assertNull(dock(captura = false))
    }

    @Test
    fun sinFlujoEsLaFotoDeEntrada() {
        val d = dock()
        assertEquals(Kind.EVIDENCIAS, d?.kind)
        assertEquals("Tomar foto de entrada", d?.label)
        assertEquals("Paso 1 de 4", d?.hint)
        assertEquals("Tomar foto de inicio", dock(coreKind = "comercial")?.label)
    }

    /** Con el avance sin llegar, «En revisión» pedía otra vez la foto de entrada y decía «0 de 4». */
    @Test
    fun enRevisionSinFlujoNoPideRehacer() {
        val d = dock(estatus = "Por Validar")
        assertEquals(Kind.VER, d?.kind)
        assertEquals("Ver evidencias", d?.label)
        val pasos = ActivityDockRules.pasos(null, "tarea", 4, estatus = "Por Validar")
        assertTrue(pasos.all { it.estado == ActivityDockRules.PasoEstado.HECHO })
        assertTrue(pasos.none { it.detalle.startsWith("0 ") })
    }

    @Test
    fun fotosEnSitioCuentaLasQueFaltan() {
        val flow = EvidenceFlowDto(status = "EVIDENCE_PHOTOS", entryPhotoUrl = "u", evidencePhotos = listOf("a", "b"))
        val tomar = dock(flow = flow)
        assertNotEquals("Tomar fotos · 2 de 4", tomar?.label)
        assertEquals("Tomar fotos\n2 de 4", tomar?.label)
        assertEquals(listOf("Tomar fotos", "2 de 4"), tomar!!.label.split("\n"))
        assertEquals("Faltan 2 fotos para seguir.", tomar.hint)

        val enviar = dock(flow = flow.copy(evidencePhotos = listOf("a", "b", "c", "d")))
        assertNotEquals("Enviar fotos · 2 de 4", enviar?.label)
        assertNotEquals("Enviar fotos · 4 de 4", enviar?.label)
        assertEquals("Enviar fotos\n4 de 4", enviar?.label)
        assertEquals(listOf("Enviar fotos", "4 de 4"), enviar!!.label.split("\n"))

        val correccion = dock(flow = flow.copy(reviewStatus = "REJECTED", rejectedStep = "EVIDENCE_PHOTOS"))
        assertNotEquals("Corregir · Tomar fotos · 2 de 4", correccion?.label)
        assertEquals("Corregir · Tomar fotos\n2 de 4", correccion?.label)
        assertEquals(listOf("Corregir · Tomar fotos", "2 de 4"), correccion!!.label.split("\n"))
        assertEquals("Faltan 2 fotos para seguir.", correccion.hint)
    }

    @Test
    fun salidaYEnviadaYCorreccion() {
        val salida = dock(flow = EvidenceFlowDto(status = "EXIT_PHOTO", entryPhotoUrl = "u", evidencePhotos = listOf("a")))
        assertEquals("Tomar foto de salida", salida?.label)
        val enviada = dock(flow = EvidenceFlowDto(status = "COMPLETED", completedAt = "x"))
        assertEquals(Kind.VER, enviada?.kind)
        val correccion = dock(flow = EvidenceFlowDto(status = "EXIT_PHOTO", reviewStatus = "REJECTED", rejectedStep = "EXIT_PHOTO"))
        assertTrue(correccion!!.label.startsWith("Corregir · "))
    }

    @Test
    fun pausarSoloConElRelojCorriendo() {
        assertTrue(dock(sesion = SesionActividad(enCurso = true))!!.pausable)
        assertFalse(dock(sesion = SesionActividad(enCurso = true), despachador = true, captura = true)!!.pausable)
        assertFalse(dock(sesion = null)!!.pausable)
    }

    @Test
    fun pasosHechoActualPendiente() {
        val flow = EvidenceFlowDto(status = "EVIDENCE_PHOTOS", entryPhotoUrl = "u", evidencePhotos = listOf("a"))
        val pasos = ActivityDockRules.pasos(flow, "tarea", 4)
        assertEquals(4, pasos.size)
        assertEquals(PasoEstado.HECHO, pasos[0].estado)
        assertEquals(PasoEstado.ACTUAL, pasos[1].estado)
        assertEquals("1 de 4 fotos", pasos[1].detalle)
        assertEquals(PasoEstado.PENDIENTE, pasos[2].estado)
        assertEquals(1, ActivityDockRules.hechos(pasos))
    }

    @Test
    fun escritorioEmpezadoSinFotoCuentaLaEntradaComoHecha() {
        val flow = EvidenceFlowDto(status = "EVIDENCE_PHOTOS", entryPhotoUrl = null, entryPhotoUploadedAt = "2026-12-21T18:14:00Z")
        val pasos = ActivityDockRules.pasos(flow, "tarea", 4)
        assertEquals(PasoEstado.HECHO, pasos[0].estado)
        assertEquals(PasoEstado.ACTUAL, pasos[1].estado)
        assertEquals(1, ActivityDockRules.hechos(pasos))
    }

    @Test
    fun deEscritorioLosPasosSeLlamanIgualAntesDeIniciar() {
        val pasos = ActivityDockRules.pasos(null, "tarea", 4, deEscritorio = true)
        assertEquals("Empezar", pasos[0].label)
        assertEquals("Evidencia de lo que hiciste", pasos[1].label)
    }

    @Test
    fun sinFlujoTodoPendienteSalvoElPrimero() {
        val pasos = ActivityDockRules.pasos(null, "servicio", 4)
        assertEquals(5, pasos.size)
        assertEquals(PasoEstado.ACTUAL, pasos[0].estado)
        assertTrue(pasos.drop(1).all { it.estado == PasoEstado.PENDIENTE })
    }

    @Test
    fun enviadaMarcaTodoHecho() {
        val pasos = ActivityDockRules.pasos(EvidenceFlowDto(status = "COMPLETED", completedAt = "x"), "tarea", 4)
        assertTrue(pasos.all { it.estado == PasoEstado.HECHO })
        assertEquals("Enviada a revisión", pasos.last().detalle)
    }

    /** De escritorio no se pide foto de entrada ni de salida, y un archivo cuenta como evidencia. */
    @Test
    fun escritorioNoAnunciaFotosDeEntradaNiDeSalida() {
        fun paso(status: String, archivos: Int? = null, review: String? = null) = dock(
            flow = EvidenceFlowDto(status = status, deEscritorio = true, archivos = archivos, reviewStatus = review),
        )
        // Ya está iniciada: «Empezar» otra vez confundía.
        assertEquals("Continuar", paso("ENTRY_PHOTO")?.label)
        assertEquals("Adjuntar evidencia", paso("EVIDENCE_PHOTOS")?.label)
        assertEquals("Continuar", paso("EVIDENCE_PHOTOS", archivos = 1)?.label)
        assertEquals("Terminar", paso("EXIT_PHOTO")?.label)
        assertEquals("Con esto mandas la actividad a revisión. No hace falta foto.", paso("EXIT_PHOTO")?.hint)
        val nombres = ActivityDockRules.pasos(EvidenceFlowDto(status = "EVIDENCE_PHOTOS", deEscritorio = true), "tarea", 1).map { it.label }
        assertEquals("Empezar", nombres.first())
        assertEquals("Terminar", nombres.last())
    }
}
