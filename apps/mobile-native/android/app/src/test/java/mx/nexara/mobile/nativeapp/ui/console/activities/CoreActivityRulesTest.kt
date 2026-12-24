package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.Instant
import java.time.ZoneId
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.ActivityAccionesDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoFotoDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoFotoRequest
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoFotosDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCamposJson
import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceReviewDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.CaptureRole
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Reglas de Core que la app tiene que decidir igual que la web. */
class CoreActivityRulesTest {

    // ── Quién captura ───────────────────────────────────────────────────────

    @Test
    fun leadOfADispatchOnlyDistributes() {
        val role = CoreActivityRules.captureRole(
            viewerId = 7L,
            viewerEmail = "jose.ramirez@nexara.com.mx",
            assignmentCharge = "despacho",
            responsableId = 3L,
            myActiveRol = "LEAD",
            hasActiveRow = true,
        )
        assertEquals(CaptureRole.REPARTE, role)
    }

    @Test
    fun responsableOfADispatchWithoutTeamRowAlsoDistributes() {
        val role = CoreActivityRules.captureRole(7L, "x@nexara.com.mx", "despacho", 7L, null, false)
        assertEquals(CaptureRole.REPARTE, role)
    }

    @Test
    fun technicianOfADispatchCaptures() {
        val role = CoreActivityRules.captureRole(9L, "soporte@nexara.com.mx", "despacho", 3L, "TECNICO", true)
        assertEquals(CaptureRole.CAPTURA, role)
    }

    @Test
    fun responsableOfDirectExecutionCaptures() {
        val role = CoreActivityRules.captureRole(4L, "a@nexara.com.mx", "ejecucion", 4L, null, false)
        assertEquals(CaptureRole.CAPTURA, role)
    }

    @Test
    fun ceoNeverCaptures() {
        val role = CoreActivityRules.captureRole(1L, "Gerencia@Nexara.com.mx", "ejecucion", 1L, "TECNICO", true)
        assertEquals(CaptureRole.NINGUNO, role)
    }

    @Test
    fun claudiaIsTreatedExactlyLikeTheCeo() {
        // Claudia (tester) tiene los mismos permisos que Christian sin ser empleada.
        val role = CoreActivityRules.captureRole(1L, "claudia.bernal@nexara.com.mx", "ejecucion", 1L, "TECNICO", true)
        assertEquals(CaptureRole.NINGUNO, role)
    }

    @Test
    fun outsiderDoesNotCapture() {
        assertEquals(
            CaptureRole.NINGUNO,
            CoreActivityRules.captureRole(5L, "b@nexara.com.mx", "ejecucion", 4L, null, false),
        )
        assertEquals(CaptureRole.NINGUNO, CoreActivityRules.captureRole(null, null, null, null, null, false))
    }

    // ── Pasos y formulario ──────────────────────────────────────────────────

    @Test
    fun onlyServicioHasTheServiceSheetPdf() {
        assertEquals(
            listOf("ENTRY_PHOTO", "EVIDENCE_PHOTOS", "SERVICE_SHEET_PDF", "SERVICE_SHEET_DATA", "EXIT_PHOTO"),
            CoreActivityRules.evidenceStepsForKind("Servicio"),
        )
        assertEquals(
            listOf("ENTRY_PHOTO", "EVIDENCE_PHOTOS", "SERVICE_SHEET_DATA", "EXIT_PHOTO"),
            CoreActivityRules.evidenceStepsForKind("tarea"),
        )
        assertEquals(4, CoreActivityRules.evidenceStepsForKind(null).size)
    }

    @Test
    fun comercialNamesItsFirstAndLastStepDifferently() {
        // Comercial no es trabajo «en sitio»: inicio y conclusión de actividad.
        assertEquals("Inicio de actividad", CoreActivityRules.stepLabel("ENTRY_PHOTO", "comercial"))
        assertEquals("Conclusión de actividad", CoreActivityRules.stepLabel("EXIT_PHOTO", " Comercial "))
        assertEquals("Formulario", CoreActivityRules.stepLabel("SERVICE_SHEET_DATA", "comercial"))
        // De escritorio no se pide foto de entrada ni de salida: el nombre tampoco la menciona.
        assertEquals("Empezar", CoreActivityRules.stepLabel("ENTRY_PHOTO", "tarea", true))
        assertEquals("Terminar", CoreActivityRules.stepLabel("EXIT_PHOTO", "comercial", true))
        assertEquals("Foto de entrada", CoreActivityRules.stepLabel("ENTRY_PHOTO", "tarea", false))
        // Los demás tipos conservan su nombre.
        for (kind in listOf("tarea", "proyecto", "obra", "servicio", null)) {
            assertEquals("Foto de entrada", CoreActivityRules.stepLabel("ENTRY_PHOTO", kind))
            assertEquals("Foto de salida", CoreActivityRules.stepLabel("EXIT_PHOTO", kind))
        }
    }

    @Test
    fun digitalFormKeysMatchTheWeb() {
        assertEquals(
            listOf("sucursal", "gerenteEncargado", "queSeHizo", "observaciones"),
            CoreActivityRules.digitalFormLabels("servicio").map { it.key },
        )
        assertEquals(
            listOf("lugar", "encargadoSitio", "queSeHizo", "observaciones"),
            CoreActivityRules.digitalFormLabels("obra").map { it.key },
        )
        assertEquals(
            listOf("queHiciste", "clienteOProyecto"),
            CoreActivityRules.digitalFormLabels("comercial").map { it.key },
        )
        assertEquals(listOf("queHiciste"), CoreActivityRules.digitalFormLabels(null).map { it.key })
        assertTrue(CoreActivityRules.digitalFormLabels("servicio").first { it.key == "queSeHizo" }.multiline)
        assertFalse(CoreActivityRules.digitalFormLabels("servicio").first { it.key == "sucursal" }.multiline)
    }

    @Test
    fun initialFormKeepsWhatWasSaved() {
        val values = CoreActivityRules.initialFormValues("comercial", mapOf("queHiciste" to "Visita", "otro" to "x"))
        assertEquals(mapOf("queHiciste" to "Visita", "clienteOProyecto" to ""), values)
    }

    @Test
    fun rejectedStepsPreferTheListOverTheLegacyField() {
        assertEquals(
            listOf("EXIT_PHOTO", "ENTRY_PHOTO"),
            CoreActivityRules.rejectedStepsList(listOf("EXIT_PHOTO", "ENTRY_PHOTO"), "EVIDENCE_PHOTOS"),
        )
        assertEquals(listOf("EVIDENCE_PHOTOS"), CoreActivityRules.rejectedStepsList(null, "EVIDENCE_PHOTOS"))
        assertEquals(emptyList<String>(), CoreActivityRules.rejectedStepsList(emptyList<String>(), null))
    }

    @Test
    fun completedEvidenceIsLockedUntilItIsReturned() {
        assertTrue(CoreActivityRules.isEvidenceLocked("COMPLETED", null))
        assertTrue(CoreActivityRules.isEvidenceLocked("COMPLETED", "APPROVED"))
        assertFalse(CoreActivityRules.isEvidenceLocked("COMPLETED", "REJECTED"))
        assertFalse(CoreActivityRules.isEvidenceLocked("EXIT_PHOTO", null))
    }

    // ── Detalle ─────────────────────────────────────────────────────────────

    @Test
    fun deepLinkTabsMapToTheThreeCoreTabs() {
        assertEquals(ACTIVITY_TAB_DETALLE, activityDetailTabIndex(null))
        assertEquals(ACTIVITY_TAB_DETALLE, activityDetailTabIndex("info"))
        assertEquals(ACTIVITY_TAB_DETALLE, activityDetailTabIndex("operacion"))
        assertEquals(ACTIVITY_TAB_EVIDENCIAS, activityDetailTabIndex("evidencias"))
        assertEquals(ACTIVITY_TAB_EVIDENCIAS, activityDetailTabIndex("aprobaciones"))
        assertEquals(ACTIVITY_TAB_HISTORIAL, activityDetailTabIndex("historial"))
    }

    // ── Evidencias del equipo ───────────────────────────────────────────────

    @Test
    fun teamStateFollowsTheWebSemantics() {
        assertEquals("Finalizada: todo aprobado", CoreActivityRules.teamActivityState(2, 2, 2).label)
        assertEquals("Por validar", CoreActivityRules.teamActivityState(2, 2, 1).label)
        assertEquals("En curso", CoreActivityRules.teamActivityState(2, 1, 0).label)
        assertEquals("En curso", CoreActivityRules.teamActivityState(0, 0, 0).label)
        assertEquals(NxGlyph.APPROVED, CoreActivityRules.teamActivityState(2, 2, 2).glyph)
        assertEquals(NxGlyph.TO_REVIEW, CoreActivityRules.teamActivityState(2, 2, 1).glyph)
    }

    @Test
    fun memberStateLabels() {
        assertEquals("Aprobada", CoreActivityRules.memberEstadoUi("COMPLETED", "APPROVED").label)
        assertEquals("Corrigiendo", CoreActivityRules.memberEstadoUi("EXIT_PHOTO", "REJECTED").label)
        assertEquals("Por revisar", CoreActivityRules.memberEstadoUi("COMPLETED", null).label)
        assertEquals("En curso", CoreActivityRules.memberEstadoUi("EVIDENCE_PHOTOS", null).label)
    }

    @Test
    fun reviewNeedsStepsRatingAndObservations() {
        assertEquals(
            listOf("marca qué pasos debe corregir", "califica su eficiencia", "escribe qué debe corregir"),
            CoreActivityRules.revisionFaltantes(aprobar = false, todo = false, pasosMarcados = 0, calificacion = 0, observaciones = "mal"),
        )
        // Aprobar en dos toques: con estrellas basta, la nota es opcional.
        assertTrue(
            CoreActivityRules.revisionFaltantes(aprobar = true, todo = false, pasosMarcados = 0, calificacion = 5, observaciones = "").isEmpty(),
        )
        assertTrue(
            CoreActivityRules.revisionFaltantes(aprobar = false, todo = true, pasosMarcados = 0, calificacion = 3, observaciones = "Rehaz todo").isEmpty(),
        )
    }

    @Test
    fun photosKeepTheirOwnLocation() {
        val ev = TeamEvidenceDto(
            entryPhotoUrl = "/activities/e.jpg",
            entryLatitude = "19.0414",
            entryLongitude = -98.2063,
            evidencePhotos = listOf("/activities/a1.jpg", "/activities/a2.jpg"),
            evidencePhotosGeo = listOf(
                mapOf("latitude" to 19.1, "longitude" to -98.1, "capturedAt" to "2026-09-14T10:00:00Z"),
                null,
            ),
            evidencePhotosUploadedAt = "2026-09-14T10:05:00Z",
            exitPhotoUrl = "/activities/x.jpg",
        )
        val set = CoreActivityRules.fotosDe(ev, "Alejandro González Pérez")
        assertEquals(4, set.fotos.size)
        assertEquals(0, set.entrada)
        assertEquals(listOf(1, 2), set.sitio)
        assertEquals(3, set.salida)
        assertEquals(19.0414, set.fotos[0].lat!!, 0.0)
        assertEquals(19.1, set.fotos[1].lat!!, 0.0)
        assertEquals("2026-09-14T10:00:00Z", set.fotos[1].at)
        assertNull(set.fotos[2].lat)
        assertEquals("2026-09-14T10:05:00Z", set.fotos[2].at)
        assertEquals("Alejandro González · Salida", set.fotos[3].titulo)
        assertEquals(
            listOf("Entrada", "Evidencia 1", "Evidencia 2", "Salida"),
            set.fotos.map { it.etiqueta },
        )
    }

    @Test
    fun historyPhotosAreLabeledEvenWithoutEntry() {
        val fotos = CoreActivityRules.fotosEtiquetadas(null, listOf("/a.jpg", " "), "/x.jpg", "Ana")
        assertEquals(listOf("Evidencia 1", "Salida"), fotos.map { it.etiqueta })
    }

    // ── Corrección enviada (contrato 2026-09-15) ───────────────────────────

    @Test
    fun submittedCorrectionIsReviewedAgain() {
        val devolucion = TeamEvidenceReviewDto(id = 2L, decision = "DEVUELTA_PASOS", pasos = listOf("EXIT_PHOTO", "SERVICE_SHEET_DATA"))
        val aprobadaVieja = TeamEvidenceReviewDto(id = 1L, decision = "APROBADA")
        val revisiones = listOf(devolucion, aprobadaVieja)
        val ev = TeamEvidenceDto(status = "COMPLETED", reviewStatus = "PENDING", correctionSubmittedAt = "2026-09-15T16:10:00Z")

        assertEquals(
            "Corrección por revisar",
            CoreActivityRules.memberEstadoUi(ev.status, ev.reviewStatus, ev.correctionSubmittedAt).label,
        )
        assertTrue(CoreActivityRules.esCorreccion(ev, revisiones))
        assertEquals(listOf("EXIT_PHOTO", "SERVICE_SHEET_DATA"), CoreActivityRules.pasosCorregidos(ev, revisiones))
        val zone = ZoneId.of("America/Mexico_City")
        val texto = CoreActivityRules.correccionTexto(ev.correctionSubmittedAt, revisiones, zone)
        val hora = CoreActivityRules.formatWhen(ev.correctionSubmittedAt, zone)
        assertEquals(
            "Corrigió lo que se le devolvió (Foto de salida, Formulario): revisa la corrección y apruébala o devuélvela de nuevo.\n$hora",
            texto,
        )

        val todo = listOf(TeamEvidenceReviewDto(id = 3L, decision = "DEVUELTA_TODO"))
        assertEquals(
            "Corrigió lo que se le devolvió (rehízo toda la actividad): revisa la corrección y apruébala o devuélvela de nuevo.",
            CoreActivityRules.correccionTexto(null, todo, zone),
        )

        // Sin corrección enviada, o ya aprobada: no es corrección.
        assertFalse(CoreActivityRules.esCorreccion(ev.copy(correctionSubmittedAt = null), revisiones))
        assertFalse(CoreActivityRules.esCorreccion(ev.copy(reviewStatus = "APPROVED"), revisiones))
        assertEquals(emptyList<String>(), CoreActivityRules.pasosCorregidos(ev, listOf(aprobadaVieja)))
    }

    @Test
    fun correctingCopyTellsTheReviewerWhatComesNext() {
        assertEquals(
            "Está corrigiendo: Foto de entrada · «Sin GPS»: cuando envíe la corrección podrás aprobarla o devolverla otra vez.",
            CoreActivityRules.corrigiendoTexto(listOf("ENTRY_PHOTO"), "Sin GPS", avisarReenvio = true),
        )
        assertEquals(
            "Está corrigiendo: Fotos en sitio",
            CoreActivityRules.corrigiendoTexto(listOf("EVIDENCE_PHOTOS"), null, avisarReenvio = false),
        )
    }

    @Test
    fun avisosDeCorreccionSonUnaFraseYLaHoraVaEnSuRenglon() {
        val viejoEnviada =
            "Corrigió lo que se le devolvió (Foto de salida, Formulario) · lun 5 oct 18:38. Revisa la corrección y apruébala o devuélvela de nuevo."
        val viejoCorrigiendo =
            "Está corrigiendo: Foto de entrada · «Sin GPS». Cuando envíe la corrección podrás aprobarla o devolverla otra vez."
        val zone = ZoneId.of("America/Mexico_City")
        val devolucion = TeamEvidenceReviewDto(
            id = 2L,
            decision = "DEVUELTA_PASOS",
            pasos = listOf("EXIT_PHOTO", "SERVICE_SHEET_DATA"),
        )
        val texto = CoreActivityRules.correccionTexto("2026-10-06T00:38:00Z", listOf(devolucion), zone)
        val frase = "Corrigió lo que se le devolvió (Foto de salida, Formulario): revisa la corrección y apruébala o devuélvela de nuevo."
        val hora = CoreActivityRules.formatWhen("2026-10-06T00:38:00Z", zone)

        assertNotEquals(viejoEnviada, texto)
        assertFalse(texto.contains(". Revisa la corrección"))
        assertEquals(listOf(frase, hora), texto.split("\n"))
        assertEquals(1, frase.count { it == '.' })
        assertFalse(frase.contains("18:38"))
        assertTrue(hora!!.endsWith("18:38"))

        val corrigiendo = CoreActivityRules.corrigiendoTexto(listOf("ENTRY_PHOTO"), "Sin GPS", avisarReenvio = true)
        assertNotEquals(viejoCorrigiendo, corrigiendo)
        assertFalse(corrigiendo.contains(". Cuando envíe"))
        assertEquals(
            "Está corrigiendo: Foto de entrada · «Sin GPS»: cuando envíe la corrección podrás aprobarla o devolverla otra vez.",
            corrigiendo,
        )
        assertEquals(1, corrigiendo.count { it == '.' })
        assertFalse(corrigiendo.contains("\n"))
    }

    @Test
    fun chainSkipsBlanksAndRepeats() {
        assertEquals(
            listOf("Luis Hernández", "Antonio Ramírez", "Alejandro González"),
            CoreActivityRules.cadena(
                "Luis Hernández Soto",
                listOf("Antonio Ramírez Díaz", "Alejandro González", null, "Antonio Ramírez Díaz"),
            ),
        )
    }

    // ── Despacho ────────────────────────────────────────────────────────────

    @Test
    fun luisPendingDispatchesAreTheOnesWithoutAntonio() {
        val pending = listOf(
            TeamBoardOpenActivityDto(id = 1L, assignmentCharge = "despacho", teamEmails = listOf("direccion.operaciones@nexara.com.mx")),
            TeamBoardOpenActivityDto(id = 2L, assignmentCharge = "despacho", teamEmails = listOf("direccion.operaciones@nexara.com.mx", "jose.ramirez@nexara.com.mx")),
            TeamBoardOpenActivityDto(id = 3L, assignmentCharge = "ejecucion", teamEmails = emptyList()),
        )
        assertEquals(
            listOf(1L),
            CoreActivityRules.despachosPendientes("direccion.operaciones@nexara.com.mx", pending).map { it.id },
        )
    }

    @Test
    fun dispatchCandidatesComeFromTheManagersPool() {
        val roster = listOf(
            TeamBoardUserDto(id = 7L, email = "jose.ramirez@nexara.com.mx"),
            TeamBoardUserDto(id = 8L, email = "soporte@nexara.com.mx"),
            TeamBoardUserDto(id = 9L, email = "alejandro.gonzalez@nexara.com.mx"),
            TeamBoardUserDto(id = 10L, email = "otro@nexara.com.mx"),
        )
        assertEquals(
            listOf(8L, 9L),
            CoreActivityRules.despachoCandidates("jose.ramirez@nexara.com.mx", 7L, roster).map { it.id },
        )
        assertEquals(3, CoreActivityRules.parseDispatchHeadcount("Cupo: 3 personas · llevar escalera"))
        assertNull(CoreActivityRules.parseDispatchHeadcount("sin cupo"))
    }

    // ── Mis actividades ─────────────────────────────────────────────────────

    @Test
    fun reorderMovesOneItem() {
        assertEquals(listOf(3L, 1L, 2L), CoreActivityRules.reorderIds(listOf(1L, 2L, 3L), 2, 0))
        assertNull(CoreActivityRules.reorderIds(listOf(1L, 2L), 0, 0))
        assertNull(CoreActivityRules.reorderIds(listOf(1L, 2L), 0, 5))
    }

    @Test
    fun priorityAndStatusLabels() {
        assertEquals("Urgente", CoreActivityRules.priorityUi("ALTA").label)
        assertEquals("Esta semana", CoreActivityRules.priorityUi(null).label)
        assertEquals("Puede esperar", CoreActivityRules.priorityUi("baja").label)
        assertEquals("En curso", CoreActivityRules.estatusUi("En Proceso").label)
        assertEquals("En revisión", CoreActivityRules.estatusUi("Por Validar").label)
        assertEquals("Por empezar", CoreActivityRules.estatusUi("Pendiente").label)
        // «No cumplida» es un cierre con falla: rojo, no el gris de «Cancelada».
        assertEquals(CoreActivityRules.Tone("No cumplida", CoreActivityRules.ROJO), CoreActivityRules.estatusUi("No cumplida"))
        assertEquals("No cumplida", CoreActivityRules.estatusUi("INCUMPLIDA").label)
        assertTrue(CoreActivityRules.esNoCumplida("No cumplida"))
        assertFalse(CoreActivityRules.esNoCumplida("Cumplida"))
        assertEquals("No cumplida", CoreActivityRules.timelineKindLabel("no_cumplida"))
        assertEquals("Reprogramada", CoreActivityRules.timelineKindLabel("reprogramada"))
        assertEquals("Tarea · Junta", CoreActivityRules.kindLabel("tarea", "Junta"))
        assertEquals("Servicio", CoreActivityRules.kindLabel("servicio", "Junta"))
        assertEquals(NxGlyph.SERVICE, CoreActivityRules.kindTone("servicio", null).glyph)
        assertEquals(NxGlyph.ACTIVITY, CoreActivityRules.kindGlyph(null))
    }

    @Test
    fun ceoEmailIsCaseInsensitive() {
        assertTrue(CoreActivityRules.isCeoEmail(" GERENCIA@nexara.com.mx "))
        assertFalse(CoreActivityRules.isCeoEmail("developer@nexara.com.mx"))
    }

    @Test
    fun claudiaCountsAsCeoEquivalent() {
        // Owner rule: Claudia debe tener EXACTAMENTE los mismos permisos que Christian.
        assertTrue(CoreActivityRules.isCeoEmail(" Claudia.Bernal@nexara.com.mx "))
        assertFalse(CoreActivityRules.isCeoEmail("play.review@nexara.com.mx"))
    }

    // ── Formatos ────────────────────────────────────────────────────────────

    @Test
    fun minutesFormat() {
        assertEquals("—", CoreActivityRules.formatMinutes(null))
        assertEquals("45 min", CoreActivityRules.formatMinutes(45.0))
        assertEquals("2 h", CoreActivityRules.formatMinutes(120.0))
        assertEquals("1 h 5 min", CoreActivityRules.formatMinutes(65.0))
    }

    @Test
    fun localInputRoundTripsThroughIso() {
        val zone = ZoneId.of("America/Mexico_City")
        val iso = CoreActivityRules.localInputToIso("2026-09-15T09:30", zone)
        assertEquals("2026-09-15T15:30:00Z", iso)
        assertEquals("2026-09-15T09:30", CoreActivityRules.isoToLocalInput(iso, zone))
        assertNull(CoreActivityRules.localInputToIso("", zone))
    }

    @Test
    fun `editar la hora de inicio se lee y se guarda en hora de Mexico`() {
        val zone = ZoneId.of("America/Mexico_City")
        val guardada = "2026-12-22T16:00:00.000Z"
        assertEquals("2026-12-22T10:00", CoreActivityRules.isoToLocalInput(guardada, zone))
        assertEquals("2026-12-22T20:30:00Z", CoreActivityRules.fechaHoraEditada(guardada, "2026-12-22T14:30", zone))
        // Sin moverla no se manda: reenviarla podía caer fuera de la ventana de la API.
        assertNull(CoreActivityRules.fechaHoraEditada(guardada, "2026-12-22T10:00", zone))
        assertNull(CoreActivityRules.fechaHoraEditada("2026-12-22T16:00:41.250Z", "2026-12-22T10:00", zone))
        assertNull(CoreActivityRules.fechaHoraEditada(guardada, "", zone))
        assertEquals("2026-12-22T20:30:00Z", CoreActivityRules.fechaHoraEditada(null, "2026-12-22T14:30", zone))
    }

    @Test
    fun relativeTimeReadsLikeTheWeb() {
        val now = Instant.parse("2026-09-14T12:00:00Z")
        assertEquals("Justo ahora", CoreActivityRules.relativeTime("2026-09-14T11:59:30Z", now))
        assertEquals("Hace 12 min", CoreActivityRules.relativeTime("2026-09-14T11:48:00Z", now))
        assertEquals("En 3 h", CoreActivityRules.relativeTime("2026-09-14T15:00:00Z", now))
        assertEquals("Hace 2 días", CoreActivityRules.relativeTime("2026-09-12T12:00:00Z", now))
        assertEquals("Hace 1 día", CoreActivityRules.relativeTime("2026-09-13T12:00:00Z", now))
    }

    /** Las horas de la app son de México aunque el teléfono tenga otra zona (sin pasar la zona a mano). */
    @Test
    fun formatsDefaultToMexicoTimeAndHideTheCurrentYear() {
        val hoy = java.time.LocalDate.of(2026, 12, 3)
        // 22:42 UTC = 16:42 en México (UTC-6).
        assertEquals("16:42", CoreActivityRules.formatClock("2026-12-03T22:42:00Z"))
        assertEquals("jue 3 dic · 16:42", CoreActivityRules.formatWhen("2026-12-03T22:42:00Z", hoy = hoy))
        // Otro año: lleva el año.
        assertEquals("sáb 3 dic 2022 · 16:42", CoreActivityRules.formatWhen("2022-12-03T22:42:00Z", hoy = hoy))
        assertEquals("3 dic · 16:42", CoreActivityRules.formatFull("2026-12-03T22:42:00Z", hoy = hoy))
        assertEquals("3 dic 2022 · 16:42", CoreActivityRules.formatFull("2022-12-03T22:42:00Z", hoy = hoy))
        // La una de la mañana UTC sigue siendo el día anterior en México.
        assertEquals("mié 2 dic · 19:00", CoreActivityRules.formatWhen("2026-12-03T01:00:00Z", hoy = hoy))
    }

    @Test
    fun decimalsArriveAsTextOrNumbers() {
        assertEquals(19.04, CoreActivityRules.anyToDouble("19.04")!!, 0.0)
        assertEquals(-98.2, CoreActivityRules.anyToDouble(-98.2)!!, 0.0)
        assertNull(CoreActivityRules.anyToDouble("n/a"))
        assertNull(CoreActivityRules.anyToDouble(null))
    }

    // ── Pizarra: estados con detalle (contrato 2026-09-14) ─────────────────

    @Test
    fun boardStatusCopyMatchesTheWeb() {
        val now = Instant.parse("2026-09-14T18:00:00Z")
        assertEquals("Atrasado 1 h 20 min", CoreActivityRules.boardEstadoTexto("atrasado", 80.0, null, now))
        assertEquals(
            "Sin actividad desde hace 2 h 5 min",
            CoreActivityRules.boardEstadoTexto("libre", null, "2026-09-14T15:55:00Z", now),
        )
        assertEquals(
            "Sin actividad desde hace un momento",
            CoreActivityRules.boardEstadoTexto("libre", null, "2026-09-14T17:59:40Z", now),
        )
        assertEquals("Atrasado", CoreActivityRules.boardEstadoTexto("atrasado", null, null, now))
        assertEquals("Sin actividad", CoreActivityRules.boardEstadoTexto("sin_actividad", null, null, now))
        assertEquals("Terminó", CoreActivityRules.boardStatusLabel("libre"))
        assertFalse("inactivo ya no se produce", "inactivo" in CoreActivityRules.BOARD_STATUS_ORDER)
    }

    @Test
    fun boardMinutesUseTheFieldFormat() {
        // Formato de campo del sistema de apps: «13 h», «1 h 30 min»; nunca «2 h 00 min».
        assertEquals("45 min", CoreActivityRules.formatBoardMinutes(45.0))
        assertEquals("1 h 5 min", CoreActivityRules.formatBoardMinutes(65.0))
        assertEquals("2 h", CoreActivityRules.formatBoardMinutes(120.0))
        assertEquals("1 h 30 min", CoreActivityRules.formatBoardMinutes(90.0))
        assertEquals("—", CoreActivityRules.formatBoardMinutes(null))
    }

    @Test
    fun lastFinishedLineSaysLateOrOnTime() {
        val zone = ZoneId.of("America/Mexico_City")
        assertEquals(
            "Finalizó a las 10:49 con 1 h 20 min de atraso",
            CoreActivityRules.boardTerminoTexto("2026-09-14T16:49:00Z", 80.0, zone),
        )
        assertEquals("Finalizó a las 10:49, a tiempo", CoreActivityRules.boardTerminoTexto("2026-09-14T16:49:00Z", 0.0, zone))
        assertEquals("Finalizó a las 10:49", CoreActivityRules.boardTerminoTexto("2026-09-14T16:49:00Z", null, zone))
        assertEquals("En espera de aprobación", CoreActivityRules.boardEnEsperaTexto(1))
        assertEquals("3 en espera de aprobación", CoreActivityRules.boardEnEsperaTexto(3))
    }

    @Test
    fun vistaIsNormalized() {
        assertEquals("mias", CoreActivityRules.normalizeVista("MIAS"))
        assertEquals("equipo", CoreActivityRules.normalizeVista("equipo"))
        assertNull(CoreActivityRules.normalizeVista("otra"))
    }

    // ── Evidencia por campos ────────────────────────────────────────────────

    private fun foto(url: String?) = url?.let { EvidenceCampoFotoDto(photoUrl = it) }

    private fun campo(
        id: Long,
        nombre: String,
        orden: Int? = null,
        momentos: List<String>? = listOf("ANTES", "DESPUES"),
        antes: String? = null,
        enProgreso: String? = null,
        despues: String? = null,
    ) = EvidenceCampoDto(
        id = id,
        nombre = nombre,
        orden = orden,
        momentos = momentos,
        fotos = EvidenceCampoFotosDto(antes = foto(antes), enProgreso = foto(enProgreso), despues = foto(despues)),
    )

    /** Misma configuración que ApiClient: Moshi reflexivo de Kotlin. */
    private val moshi: Moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /**
     * `GET activity-evidence/:id` tal como lo arma el API (activity-evidence.service.ts
     * `getActivityEvidence` + `listarCamposDeActividad`): fotos por momento con
     * claves en mayúsculas y cada foto como objeto.
     */
    private val flujoConCamposJson = """
        {
          "id": 55,
          "activityId": 812,
          "userId": 31,
          "status": "EVIDENCE_PHOTOS",
          "reviewStatus": null,
          "rejectedSteps": null,
          "entryPhotoUrl": "/uploads/activities/entrada.jpg",
          "entryLatitude": "19.0433",
          "entryLongitude": "-98.1981",
          "evidencePhotos": [],
          "createdAt": "2026-09-17T14:58:00.000Z",
          "activity": {
            "id": 812,
            "indicaciones": null,
            "coreKind": "obra",
            "evidencePhotoRequired": 4,
            "responsableId": 7,
            "companyId": 1,
            "estatus": "En Proceso",
            "assignees": [{ "userId": 31, "indicaciones": null, "rol": "TECNICO" }]
          },
          "assigneeIndicaciones": null,
          "stepsForKind": ["ENTRY_PHOTO", "EVIDENCE_PHOTOS", "SERVICE_SHEET_DATA", "EXIT_PHOTO"],
          "progressPct": 25,
          "campos": [
            {
              "id": 102,
              "nombre": "Rack",
              "momentos": ["DESPUES"],
              "notas": null,
              "orden": 1,
              "fotos": { "ANTES": null, "EN_PROGRESO": null, "DESPUES": null },
              "pendientes": ["DESPUES"],
              "completo": false
            },
            {
              "id": 101,
              "nombre": "Cámara 1",
              "momentos": ["ANTES", "EN_PROGRESO", "DESPUES"],
              "notas": "Pasillo norte",
              "orden": 0,
              "fotos": {
                "ANTES": {
                  "id": 900,
                  "momento": "ANTES",
                  "photoUrl": "/uploads/activities/camara1-antes.jpg",
                  "latitude": 19.0433,
                  "longitude": -98.1981,
                  "capturedAt": "2026-09-17T15:04:05.000Z",
                  "por": { "id": 31, "nombre": "Joan Sánchez" }
                },
                "EN_PROGRESO": null,
                "DESPUES": null
              },
              "pendientes": ["EN_PROGRESO", "DESPUES"],
              "completo": false
            }
          ],
          "camposProgreso": {
            "requeridas": 4,
            "cumplidas": 1,
            "pct": 25,
            "completo": false,
            "faltantes": ["Cámara 1 (en progreso)", "Cámara 1 (después)", "Rack (después)"]
          },
          "avancesAnteriores": []
        }
    """.trimIndent()

    @Test
    fun `sin campos nada bloquea la salida`() {
        // Actividad sin campos: la captura es la de siempre (fotos libres).
        assertTrue(CoreActivityRules.camposListos(null))
        assertTrue(CoreActivityRules.camposListos(emptyList()))
        assertNull(CoreActivityRules.camposBloqueoSalida(null))
        assertEquals(0, CoreActivityRules.camposRequeridos(null))
    }

    @Test
    fun `los momentos se normalizan como en el API`() {
        // El API manda y recibe ANTES | EN_PROGRESO | DESPUES; también acepta minúsculas.
        assertEquals("ANTES", CoreActivityRules.normMomento(" ANTES "))
        assertEquals("ANTES", CoreActivityRules.normMomento("antes"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("EN_PROGRESO"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("en_progreso"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("en progreso"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("En-Progreso"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("progreso"))
        assertEquals("EN_PROGRESO", CoreActivityRules.normMomento("durante"))
        assertEquals("DESPUES", CoreActivityRules.normMomento("DESPUES"))
        assertEquals("DESPUES", CoreActivityRules.normMomento("después"))
        assertEquals("DESPUES", CoreActivityRules.normMomento("DESPUÉS"))
        assertNull(CoreActivityRules.normMomento("al rato"))
        assertNull(CoreActivityRules.normMomento(""))
        assertNull(CoreActivityRules.normMomento(null))
        // Lo que ve la persona sigue en español.
        assertEquals("Antes", CoreActivityRules.momentoLabel("ANTES"))
        assertEquals("En progreso", CoreActivityRules.momentoLabel("EN_PROGRESO"))
        assertEquals("Después", CoreActivityRules.momentoLabel("DESPUES"))
        // Llegue como llegue, siempre se pide en el mismo orden y sin repetidos.
        val c = campo(1, "Cámara 1", momentos = listOf("DESPUES", "antes", "ANTES", "al rato"))
        assertEquals(listOf("ANTES", "DESPUES"), CoreActivityRules.momentosDeCampo(c))
    }

    @Test
    fun `la salida espera a que no falte ninguna foto de campo`() {
        val campos = listOf(
            campo(1, "Cámara 1", orden = 1, momentos = listOf("ANTES", "DESPUES"), antes = "https://a.jpg"),
            campo(2, "Rack", orden = 2, momentos = listOf("EN_PROGRESO")),
        )
        assertEquals(3, CoreActivityRules.camposRequeridos(campos))
        assertEquals(2, CoreActivityRules.camposFaltantes(campos))
        assertFalse(CoreActivityRules.camposListos(campos))
        assertEquals("1 de 3 fotos por campo", CoreActivityRules.camposResumen(campos))
        assertEquals(
            "Faltan 2 fotos por campo antes de cerrar la actividad.",
            CoreActivityRules.camposBloqueoSalida(campos),
        )

        val completos = listOf(
            campo(1, "Cámara 1", momentos = listOf("ANTES"), antes = "https://a.jpg"),
            campo(2, "Rack", momentos = listOf("EN_PROGRESO"), enProgreso = "https://b.jpg"),
        )
        assertTrue(CoreActivityRules.camposListos(completos))
        assertNull(CoreActivityRules.camposBloqueoSalida(completos))
        assertEquals(listOf("https://a.jpg", "https://b.jpg"), CoreActivityRules.camposFotoUrls(completos))
    }

    @Test
    fun `una sola foto pendiente se dice en singular`() {
        val campos = listOf(campo(1, "Rack", momentos = listOf("ANTES")))
        assertEquals(
            "Falta 1 foto por campo antes de cerrar la actividad.",
            CoreActivityRules.camposBloqueoSalida(campos),
        )
    }

    @Test
    fun `una foto sin URL sigue siendo hueco pendiente`() {
        val c = EvidenceCampoDto(
            id = 1,
            momentos = listOf("ANTES"),
            fotos = EvidenceCampoFotosDto(antes = EvidenceCampoFotoDto(id = 3, photoUrl = "  ")),
        )
        assertNull(CoreActivityRules.fotoDeCampo(c, "ANTES"))
        assertEquals(listOf("ANTES"), CoreActivityRules.momentosPendientes(c))
    }

    @Test
    fun `los campos se pintan por orden y con nombre`() {
        val campos = listOf(campo(9, "Rack", orden = 2), campo(4, "Cámara 1", orden = 1))
        assertEquals(listOf("Cámara 1", "Rack"), CoreActivityRules.camposOrdenados(campos).map { it.nombre })
        // Sin nombre no se pinta un hueco vacío.
        assertEquals("Campo 7", CoreActivityRules.campoNombre(EvidenceCampoDto(id = 7)))
        assertEquals("Campo", CoreActivityRules.campoNombre(EvidenceCampoDto(nombre = "  ")))
    }

    @Test
    fun `el GET del API se lee con fotos por momento`() {
        val flow = moshi.adapter(EvidenceFlowDto::class.java).fromJson(flujoConCamposJson)!!
        val campos = CoreActivityRules.camposOrdenados(flow.campos)
        assertEquals(listOf("Cámara 1", "Rack"), campos.map { it.nombre })

        val camara = campos[0]
        assertEquals(listOf("ANTES", "EN_PROGRESO", "DESPUES"), CoreActivityRules.momentosDeCampo(camara))
        // La foto que ya se tomó se encuentra (antes se perdía: claves y forma no cuadraban).
        assertEquals("/uploads/activities/camara1-antes.jpg", CoreActivityRules.fotoDeCampo(camara, "ANTES"))
        assertNull(CoreActivityRules.fotoDeCampo(camara, "EN_PROGRESO"))
        assertNull(CoreActivityRules.fotoDeCampo(camara, "DESPUES"))
        val antes = camara.fotos?.antes
        assertEquals("Joan Sánchez", antes?.por?.nombre)
        assertEquals(19.0433, CoreActivityRules.anyToDouble(antes?.latitude)!!, 1e-9)
        assertEquals("2026-09-17T15:04:05.000Z", antes?.capturedAt)

        // Lo que falta, igual que lo calcula el API (`pendientes` / `camposProgreso`).
        assertEquals(camara.pendientes, CoreActivityRules.momentosPendientes(camara))
        assertEquals(listOf("EN_PROGRESO", "DESPUES"), CoreActivityRules.momentosPendientes(camara))
        assertEquals(listOf("DESPUES"), CoreActivityRules.momentosPendientes(campos[1]))
        assertEquals(4, CoreActivityRules.camposRequeridos(campos))
        assertEquals(3, CoreActivityRules.camposFaltantes(campos))
        assertEquals("1 de 4 fotos por campo", CoreActivityRules.camposResumen(campos))
        assertFalse(CoreActivityRules.campoListo(camara))
        assertEquals(listOf("/uploads/activities/camara1-antes.jpg"), CoreActivityRules.camposFotoUrls(campos))
        assertEquals(
            "Faltan 3 fotos por campo antes de cerrar la actividad.",
            CoreActivityRules.camposBloqueoSalida(campos),
        )
    }

    @Test
    fun `la foto de campo viaja con el cuerpo que espera el API`() {
        val json = moshi.adapter(EvidenceCampoFotoRequest::class.java).toJson(
            EvidenceCampoFotoRequest(
                momento = CoreActivityRules.MOMENTO_EN_PROGRESO,
                photoUrl = "data:image/jpeg;base64,/9j/4AAQ",
                latitude = 19.04,
                longitude = -98.19,
                capturedAt = "2026-09-17T15:04:05Z",
            ),
        )
        assertTrue(json, json.contains("\"momento\":\"EN_PROGRESO\""))
        assertTrue(json, json.contains("\"photoUrl\":\"data:image/jpeg;base64,/9j/4AAQ\""))
        assertTrue(json, json.contains("\"latitude\":19.04"))
        assertTrue(json, json.contains("\"longitude\":-98.19"))
        assertTrue(json, json.contains("\"capturedAt\":\"2026-09-17T15:04:05Z\""))
        assertFalse(json, json.contains("fotoBase64"))
        assertFalse(json, json.contains("\"lat\""))
    }

    @Test
    fun `la respuesta del POST reemplaza todos los campos`() {
        val previos = moshi.adapter(EvidenceFlowDto::class.java).fromJson(flujoConCamposJson)!!.campos
        // El API responde con la lista COMPLETA de campos, no con uno solo.
        val respuesta = EvidenceCamposJson.lista(
            """
            [
              {
                "id": 101, "nombre": "Cámara 1", "momentos": ["ANTES", "EN_PROGRESO", "DESPUES"],
                "notas": "Pasillo norte", "orden": 0,
                "fotos": {
                  "ANTES": { "id": 900, "momento": "ANTES", "photoUrl": "/uploads/activities/camara1-antes.jpg",
                             "latitude": 19.0433, "longitude": -98.1981, "capturedAt": "2026-09-17T15:04:05.000Z",
                             "por": { "id": 31, "nombre": "Joan Sánchez" } },
                  "EN_PROGRESO": null,
                  "DESPUES": null
                },
                "pendientes": ["EN_PROGRESO", "DESPUES"], "completo": false
              },
              {
                "id": 102, "nombre": "Rack", "momentos": ["DESPUES"], "notas": null, "orden": 1,
                "fotos": {
                  "ANTES": null,
                  "EN_PROGRESO": null,
                  "DESPUES": { "id": 901, "momento": "DESPUES", "photoUrl": "/uploads/activities/rack-despues.jpg",
                               "latitude": null, "longitude": null, "capturedAt": null, "por": null }
                },
                "pendientes": [], "completo": true
              }
            ]
            """.trimIndent(),
        )!!
        val campos = CoreActivityRules.camposTrasFoto(
            previos = previos,
            respuesta = respuesta,
            campoId = 102,
            momento = "DESPUES",
            urlLocal = "data:image/jpeg;base64,xx",
        )
        assertEquals(respuesta, campos)
        val rack = campos.first { it.id == 102L }
        assertEquals("/uploads/activities/rack-despues.jpg", CoreActivityRules.fotoDeCampo(rack, "DESPUES"))
        assertTrue(CoreActivityRules.campoListo(rack))
        assertEquals(2, CoreActivityRules.camposFaltantes(campos))
        // Lo que ya estaba en otros campos sigue ahí.
        assertEquals(
            "/uploads/activities/camara1-antes.jpg",
            CoreActivityRules.fotoDeCampo(campos.first { it.id == 101L }, "ANTES"),
        )
    }

    @Test
    fun `sin conexion la respuesta es la cola y no una lista`() {
        assertNull(EvidenceCamposJson.lista("""{"queued":true,"offline":true}"""))
        assertNull(EvidenceCamposJson.lista(""))
        assertNull(EvidenceCamposJson.lista(null))
        assertEquals(emptyList<EvidenceCampoDto>(), EvidenceCamposJson.lista("[]"))
    }

    @Test
    fun `sin conexion el hueco igual se marca tomado`() {
        val previos = listOf(
            campo(1, "Rack", momentos = listOf("EN_PROGRESO")),
            campo(2, "Cámara 1", momentos = listOf("ANTES"), antes = "https://a.jpg"),
        )
        val marcados = CoreActivityRules.camposTrasFoto(
            previos = previos,
            respuesta = null,
            campoId = 1,
            momento = "en progreso",
            urlLocal = "data:image/jpeg;base64,xx",
        )
        val rack = marcados.first { it.id == 1L }
        assertEquals("data:image/jpeg;base64,xx", CoreActivityRules.fotoDeCampo(rack, "EN_PROGRESO"))
        assertTrue(CoreActivityRules.campoListo(rack))
        assertEquals(previos[1], marcados.first { it.id == 2L })
        // Lo que ya venía del servidor manda sobre la copia local.
        val servido = campo(1, "Rack", momentos = listOf("EN_PROGRESO"), enProgreso = "https://real.jpg")
        assertEquals(
            "https://real.jpg",
            CoreActivityRules.fotoDeCampo(CoreActivityRules.conFoto(servido, "EN_PROGRESO", "data:x"), "EN_PROGRESO"),
        )
    }

    @Test
    fun accionesDeUnaApiViejaYDeLaNueva() {
        val adapter = moshi.adapter(ActivityAccionesDto::class.java)
        val vieja = adapter.fromJson("""{"puedeCancelar":true,"puedePasar":false,"cerrada":false,"motivoMinimo":10}""")!!
        assertNull(vieja.puedeRegistrarIncumplimiento)
        assertNull(vieja.puedeReprogramar)
        assertNull(vieja.causasIncumplimiento)

        val nueva = adapter.fromJson(
            """{"cerrada":true,"estatus":"No cumplida","puedeRegistrarIncumplimiento":false,"puedeReprogramar":true,
               "causasIncumplimiento":[{"clave":"SIN_ENTREGA","etiqueta":"Sin entrega al cierre de la jornada"}]}""",
        )!!
        assertEquals(true, nueva.puedeReprogramar)
        assertEquals("SIN_ENTREGA", nueva.causasIncumplimiento?.single()?.clave)
    }

    @Test
    fun detalleConIncumplimiento() {
        val a = moshi.adapter(ActivityDto::class.java).fromJson(
            """{"id":12,"estatus":"No cumplida","incumplimiento":{"id":1,"origen":"CIERRE_JORNADA","causa":"SIN_ENTREGA",
               "causaEtiqueta":"Sin entrega al cierre de la jornada","observaciones":null,"limite":"2026-10-23T00:00:00.000Z",
               "registradoAt":"2026-10-23T00:00:05.000Z","registradoPor":null,"pendientes":[{"id":7,"nombre":"Ana López"}],
               "reprogramadaAt":null,"reprogramadaPara":null,"reprogramadaPor":null,"motivoReprogramacion":null}}""",
        )!!
        assertEquals("CIERRE_JORNADA", a.incumplimiento?.origen)
        assertNull(a.incumplimiento?.registradoPor)
        assertEquals("Ana López", a.incumplimiento?.pendientes?.single()?.nombre)
        // Sin el campo (API vieja) el detalle sigue cargando.
        assertNull(moshi.adapter(ActivityDto::class.java).fromJson("""{"id":1,"estatus":"Pendiente"}""")!!.incumplimiento)
    }

    /** La API manda un emoji en cada evento de la línea de tiempo; la app pinta un ícono de línea por tipo. */
    @Test
    fun timelineEventsGetALineIconByKindNotTheApiEmoji() {
        assertEquals(NxGlyph.DISPATCH, CoreActivityRules.timelineGlyph("enviada"))
        assertEquals(NxGlyph.DISPATCH, CoreActivityRules.timelineGlyph("despacho"))
        assertEquals(NxGlyph.EVENT, CoreActivityRules.timelineGlyph("reprogramada"))
        assertEquals(NxGlyph.REJECTED, CoreActivityRules.timelineGlyph("no_cumplida"))
        assertEquals(NxGlyph.DONE, CoreActivityRules.timelineGlyph("cumplida"))
        assertEquals(NxGlyph.TO_REVIEW, CoreActivityRules.timelineGlyph("Revisión"))
        assertEquals(NxGlyph.PHOTO, CoreActivityRules.timelineGlyph("evidencia"))
        assertEquals(NxGlyph.ACTIVITY, CoreActivityRules.timelineGlyph(null))
        assertEquals(NxGlyph.ACTIVITY, CoreActivityRules.timelineGlyph("algo-nuevo"))
        // «ACS» es una sigla interna: se dice «Control de acceso».
        assertEquals("Control de acceso", CoreActivityRules.timelineKindLabel("acs"))
    }

    @Test
    fun comoDireccionTereSinMiasLizSinEquipoTampocoTecnicoSi() {
        assertTrue(CoreActivityRules.comoDireccion(esDireccion = true, sinActividades = false, tieneEquipo = false, cargandoPizarra = false))
        assertTrue(CoreActivityRules.comoDireccion(esDireccion = false, sinActividades = true, tieneEquipo = true, cargandoPizarra = false))
        assertTrue(CoreActivityRules.comoDireccion(esDireccion = false, sinActividades = true, tieneEquipo = false, cargandoPizarra = true))
        assertFalse(CoreActivityRules.comoDireccion(esDireccion = false, sinActividades = true, tieneEquipo = false, cargandoPizarra = false))
        assertFalse(CoreActivityRules.comoDireccion(esDireccion = false, sinActividades = false, tieneEquipo = true, cargandoPizarra = false))
    }

    @Test
    fun horaPasoCuentaEntradaYSalidaDeEscritorioSinFoto() {
        val ev = TeamEvidenceDto(entryPhotoUploadedAt = "2026-12-21T18:14:00Z", exitPhotoUploadedAt = "2026-12-21T22:00:00Z")
        assertEquals("2026-12-21T18:14:00Z", CoreActivityRules.horaPaso(ev, CoreActivityRules.STEP_ENTRY))
        assertEquals("2026-12-21T22:00:00Z", CoreActivityRules.horaPaso(ev, CoreActivityRules.STEP_EXIT))
        assertNull(CoreActivityRules.horaPaso(TeamEvidenceDto(), CoreActivityRules.STEP_ENTRY))
        assertEquals("", CoreActivityRules.horaPaso(TeamEvidenceDto(entryPhotoUrl = "u"), CoreActivityRules.STEP_ENTRY))
        // Sin foto no hay miniatura que abrir.
        assertNull(CoreActivityRules.fotosDe(ev, "Persona").entrada)
    }

    @Test
    fun `solo se quita la foto que ya esta en el servidor`() {
        assertTrue(CoreActivityRules.sePuedeQuitarFoto("/uploads/activities/a.jpg"))
        listOf(null, "", "data:image/jpeg;base64,AAAA").forEach { assertFalse(CoreActivityRules.sePuedeQuitarFoto(it)) }
    }

    @Test
    fun `lo guardado no borra lo que solo trae la consulta`() {
        val previo = EvidenceFlowDto(status = "ENTRY_PHOTO", deEscritorio = true, archivos = 0, tipoClave = "operativo.oficina", formulario = emptyList())
        val junto = CoreActivityRules.conLoDelGet(EvidenceFlowDto(status = "EVIDENCE_PHOTOS"), previo)
        assertEquals("EVIDENCE_PHOTOS", junto.status)
        assertEquals(true, junto.deEscritorio)
        assertEquals("operativo.oficina", junto.tipoClave)
        assertEquals(emptyList<Any>(), junto.formulario)
        assertEquals("ENTRY_PHOTO", CoreActivityRules.conLoDelGet(EvidenceFlowDto(status = "ENTRY_PHOTO"), null).status)
    }
}
