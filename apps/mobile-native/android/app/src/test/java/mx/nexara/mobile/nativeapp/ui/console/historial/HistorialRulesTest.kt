package mx.nexara.mobile.nativeapp.ui.console.historial

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Filtro, agrupado por día, textos de cada entrada y la validación de la nota. */
class HistorialRulesTest {

    /** Sábado 28 de noviembre de 2026, el «hoy» de la muestra. */
    private val hoy = LocalDate.of(2026, 11, 28)

    private fun entrada(
        id: Long,
        at: String? = "2026-11-28T22:12:00Z",
        clase: ClaseEntrada = ClaseEntrada.CAMBIO,
        origen: OrigenEntrada = OrigenEntrada.WEB,
        autor: String? = "Luis García",
        autorId: Long? = 8L,
        hayAutor: Boolean = autor != null,
        titulo: String = "cambió la entrega",
        campos: List<CampoHistorial> = emptyList(),
        nota: String? = null,
        motor: String? = null,
    ) = EntradaHistorial(
        id = id,
        instante = at?.let { Instant.parse(it) },
        clase = clase,
        origen = origen,
        autorId = autorId,
        autorNombre = autor,
        hayAutor = hayAutor,
        titulo = titulo,
        campos = campos,
        nota = nota,
        motor = motor,
    )

    // La muestra: 3 de hoy, 2 de ayer y el alta del jueves 26.
    private val muestra = listOf(
        entrada(106, "2026-11-28T22:12:00Z"),
        entrada(105, "2026-11-28T16:07:00Z"),
        entrada(104, "2026-11-28T15:40:00Z", clase = ClaseEntrada.COMENTARIO, titulo = "comentó", nota = "Faltan 6."),
        entrada(
            103, "2026-11-27T14:31:00Z", origen = OrigenEntrada.REGLA, autor = null, autorId = null,
            titulo = "la reasignó sola", nota = "El responsable anterior se dio de baja.", motor = "R7",
        ),
        entrada(102, "2026-11-27T14:02:00Z"),
        entrada(101, "2026-11-26T23:48:00Z", clase = ClaseEntrada.ALTA, titulo = "la creó"),
    )

    // ── Filtro ──────────────────────────────────────────────────────────────

    @Test
    fun todoDejaTodo() {
        assertEquals(muestra, HistorialRules.filtrar(muestra, FiltroHistorial.TODOS))
    }

    @Test
    fun cambiosEsTodoLoQueNoEsUnComentario() {
        val ids = HistorialRules.filtrar(muestra, FiltroHistorial.CAMBIOS).map { it.id }
        assertEquals(listOf(106L, 105L, 103L, 102L, 101L), ids)
    }

    @Test
    fun notasSonSoloLosComentarios() {
        assertEquals(listOf(104L), HistorialRules.filtrar(muestra, FiltroHistorial.NOTAS).map { it.id })
    }

    @Test
    fun unaClaseDelSistemaCuentaComoCambioNuncaComoNota() {
        val aviso = entrada(9, clase = ClaseEntrada.SISTEMA, titulo = "dejó un aviso")
        assertEquals(listOf(aviso), HistorialRules.filtrar(listOf(aviso), FiltroHistorial.CAMBIOS))
        assertTrue(HistorialRules.filtrar(listOf(aviso), FiltroHistorial.NOTAS).isEmpty())
    }

    @Test
    fun losTresFiltrosSonLosDelTelefono() {
        assertEquals(listOf("Todo", "Cambios", "Notas"), FiltroHistorial.entries.map { it.etiqueta })
    }

    // ── Orden ───────────────────────────────────────────────────────────────

    @Test
    fun ordenaDeLaMasRecienteALaMasVieja() {
        val revuelto = listOf(muestra[5], muestra[0], muestra[3], muestra[1], muestra[4], muestra[2])
        assertEquals(muestra.map { it.id }, HistorialRules.ordenar(revuelto).map { it.id })
    }

    @Test
    fun aIgualHoraGanaElIdMayor() {
        val a = entrada(1, "2026-11-28T10:00:00Z")
        val b = entrada(2, "2026-11-28T10:00:00Z")
        assertEquals(listOf(2L, 1L), HistorialRules.ordenar(listOf(a, b)).map { it.id })
    }

    @Test
    fun sinFechaVaAlFinalYUnIdRepetidoSeQuedaUnaVez() {
        val sinFecha = entrada(1, at = null)
        val con = entrada(2, "2026-11-28T10:00:00Z")
        val orden = HistorialRules.ordenar(listOf(sinFecha, con, con))
        assertEquals(listOf(2L, 1L), orden.map { it.id })
    }

    @Test
    fun unaNotaNuevaEntraEnSuSitioSinRepetirse() {
        val nueva = entrada(1001, "2026-11-28T23:00:00Z", clase = ClaseEntrada.COMENTARIO, titulo = "comentó", nota = "Llegan el lunes.")
        val lista = HistorialRules.conNueva(muestra, nueva)
        assertEquals(1001L, lista.first().id)
        assertEquals(7, lista.size)
        // Meterla otra vez la reemplaza, no la duplica.
        assertEquals(7, HistorialRules.conNueva(lista, nueva.copy(nota = "Corregida")).size)
    }

    // ── Días ────────────────────────────────────────────────────────────────

    @Test
    fun agrupaPorDiaConLasEtiquetasDeLaMuestra() {
        val dias = HistorialRules.agrupar(muestra, hoy)
        assertEquals(
            listOf("Hoy, sáb 28 nov", "Vie 27 nov", "Jue 26 nov"),
            dias.map { it.etiqueta },
        )
        assertEquals(listOf(3, 2, 1), dias.map { it.entradas.size })
        assertEquals(listOf(106L, 105L, 104L), dias[0].entradas.map { it.id })
    }

    @Test
    fun elDiaCorreEnHoraDeMexicoNoEnUtc() {
        // 05:59 UTC del 29 todavía es el 28 a las 23:59 en México; 06:00 UTC ya es el 29.
        val tarde = entrada(1, "2026-11-29T05:59:59Z")
        val medianoche = entrada(2, "2026-11-29T06:00:00Z")
        val dias = HistorialRules.agrupar(listOf(tarde, medianoche), LocalDate.of(2026, 11, 29))
        assertEquals(listOf("Hoy, dom 29 nov", "Sáb 28 nov"), dias.map { it.etiqueta })
        assertEquals(listOf(2L), dias[0].entradas.map { it.id })
        assertEquals(listOf(1L), dias[1].entradas.map { it.id })
    }

    @Test
    fun laZonaSePuedeCambiarParaProbar() {
        val e = entrada(1, "2026-11-29T01:00:00Z")
        val utc = HistorialRules.agrupar(listOf(e), LocalDate.of(2026, 11, 29), ZoneId.of("UTC"))
        assertEquals("Hoy, dom 29 nov", utc.single().etiqueta)
        val mexico = HistorialRules.agrupar(listOf(e), LocalDate.of(2026, 11, 29))
        assertEquals("Sáb 28 nov", mexico.single().etiqueta)
    }

    @Test
    fun otroAnioLoLleva() {
        assertEquals(
            "Vie 28 nov 2025",
            HistorialRules.etiquetaDia(LocalDate.of(2025, 11, 28), hoy),
        )
        assertEquals("Hoy, sáb 28 nov", HistorialRules.etiquetaDia(hoy, hoy))
    }

    @Test
    fun losNombresDeDiasYMesesSonFijosEnEspanol() {
        assertEquals("Lun 1 jun", HistorialRules.etiquetaDia(LocalDate.of(2026, 6, 1), hoy))
        assertEquals("Mié 2 dic", HistorialRules.etiquetaDia(LocalDate.of(2026, 12, 2), hoy))
        assertEquals("Dom 3 may", HistorialRules.etiquetaDia(LocalDate.of(2026, 5, 3), hoy))
    }

    @Test
    fun lasEntradasSinFechaVanEnSuPropioGrupoAlFinal() {
        val dias = HistorialRules.agrupar(listOf(entrada(1, at = null), entrada(2, "2026-11-28T10:00:00Z")), hoy)
        assertEquals(listOf("Hoy, sáb 28 nov", "Sin fecha"), dias.map { it.etiqueta })
        assertNull(dias[1].fecha)
    }

    @Test
    fun sinEntradasNoHayDias() {
        assertTrue(HistorialRules.agrupar(emptyList(), hoy).isEmpty())
    }

    @Test
    fun agruparDespuesDeFiltrarNoDejaDiasVacios() {
        val soloNotas = HistorialRules.agrupar(HistorialRules.filtrar(muestra, FiltroHistorial.NOTAS), hoy)
        assertEquals(listOf("Hoy, sáb 28 nov"), soloNotas.map { it.etiqueta })
    }

    // ── Hora ────────────────────────────────────────────────────────────────

    @Test
    fun laHoraSeEscribeComoEnLaMuestra() {
        assertEquals("16:12", HistorialRules.hora(Instant.parse("2026-11-28T22:12:00Z")))
        assertEquals("10:07", HistorialRules.hora(Instant.parse("2026-11-28T16:07:00Z")))
        assertEquals("08:02", HistorialRules.hora(Instant.parse("2026-11-27T14:02:00Z")))
    }

    @Test
    fun mediodiaYMedianocheNoSonCero() {
        assertEquals("12:00", HistorialRules.hora(Instant.parse("2026-11-28T18:00:00Z")))
        assertEquals("00:05", HistorialRules.hora(Instant.parse("2026-11-28T06:05:00Z")))
        assertEquals("23:59", HistorialRules.hora(Instant.parse("2026-11-29T05:59:00Z")))
    }

    @Test
    fun sinFechaNoHayHora() {
        assertEquals("", HistorialRules.hora(null))
    }

    // ── Quién ───────────────────────────────────────────────────────────────

    @Test
    fun inicialesPrimeraYUltimaPalabra() {
        assertEquals("LG", HistorialRules.iniciales("Luis García"))
        assertEquals("MR", HistorialRules.iniciales("Marco Antonio Rosales"))
        assertEquals("JM", HistorialRules.iniciales("  José   Luis Méndez "))
        assertEquals("LU", HistorialRules.iniciales("Luis"))
        assertEquals("?", HistorialRules.iniciales("   "))
        assertEquals("?", HistorialRules.iniciales(null))
    }

    @Test
    fun sinAutorLaHizoNexara() {
        val sola = muestra[3]
        assertEquals("Nexara", HistorialRules.quien(sola))
        val v = HistorialRules.vista(sola)
        assertTrue(v.automatico)
        assertEquals("N", v.iniciales)
    }

    @Test
    fun unAutorSinNombreNoSeConfundeConNexara() {
        val e = entrada(1, autor = null, autorId = 4L, hayAutor = true)
        assertEquals("Alguien del equipo", HistorialRules.quien(e))
        assertFalse(HistorialRules.vista(e).automatico)
    }

    // ── Cómo se pinta cada entrada ──────────────────────────────────────────

    @Test
    fun unCambioLlevaNombreFraseHoraYCampos() {
        val e = entrada(
            1, "2026-11-28T22:12:00Z",
            campos = listOf(CampoHistorial("Entrega", "sáb 28 nov, 6:00 p.m.", "lun 30 nov, 6:00 p.m.")),
        )
        val v = HistorialRules.vista(e)
        assertEquals("Luis García", v.quien)
        assertEquals("cambió la entrega", v.frase)
        assertEquals("LG", v.iniciales)
        assertEquals("16:12", v.hora)
        assertEquals(1, v.campos.size)
        assertNull(v.comentario)
        assertNull(v.textoSuelto)
        assertNull(v.origen)
    }

    @Test
    fun unComentarioVaEnSuCajaYNoComoTextoSuelto() {
        val v = HistorialRules.vista(muestra[2])
        assertEquals("Faltan 6.", v.comentario)
        assertNull(v.textoSuelto)
        assertNull(v.origen)
    }

    @Test
    fun loAutomaticoDiceDeDondeSalio() {
        val v = HistorialRules.vista(muestra[3])
        assertEquals("Regla automática · El responsable anterior se dio de baja.", v.origen)
        // La explicación ya va en la línea de origen: no se repite como texto suelto.
        assertNull(v.textoSuelto)
        assertNull(v.comentario)
    }

    @Test
    fun reglaSinMotorNiNotaDiceSoloRegla() {
        val e = entrada(1, origen = OrigenEntrada.REGLA, autor = null, autorId = null)
        assertEquals("Regla automática", HistorialRules.vista(e).origen)
    }

    @Test
    fun laIaDiceQueFueElAsistente() {
        val e = entrada(1, origen = OrigenEntrada.IA, autor = null, autorId = null, motor = "asignar", nota = "Era quien menos carga tenía.")
        assertEquals("Asistente de Nexara (asignar) · Era quien menos carga tenía.", HistorialRules.vista(e).origen)
    }

    @Test
    fun laExplicacionDeUnaPersonaVaSuelta() {
        val e = entrada(1, clase = ClaseEntrada.ALTA, titulo = "la creó", nota = "Salió de «Programar actividades del proyecto», día 3 de 5.")
        val v = HistorialRules.vista(e)
        assertEquals("Salió de «Programar actividades del proyecto», día 3 de 5.", v.textoSuelto)
        assertNull(v.origen)
        assertNull(v.comentario)
    }

    @Test
    fun elProcesoDelSistemaSinMotorNoInventaUnaLinea() {
        val e = entrada(1, origen = OrigenEntrada.SISTEMA, autor = null, autorId = null, nota = "Cierre del día.")
        val v = HistorialRules.vista(e)
        assertNull(v.origen)
        assertEquals("Cierre del día.", v.textoSuelto)
    }

    @Test
    fun elCampoSeDiceCompletoParaElLectorDePantalla() {
        assertEquals(
            "Estado: antes Asignada, ahora En proceso",
            HistorialRules.descripcionDeCampo(CampoHistorial("Estado", "Asignada", "En proceso")),
        )
        assertEquals(
            "Notas: antes sin dato, ahora Listo",
            HistorialRules.descripcionDeCampo(CampoHistorial("Notas", null, "Listo")),
        )
    }

    // ── Encabezado ──────────────────────────────────────────────────────────

    @Test
    fun elContadorHablaEnSingularYPlural() {
        assertEquals("6 movimientos", HistorialRules.contador(6, 6))
        assertEquals("1 movimiento", HistorialRules.contador(1, 1))
        assertEquals("", HistorialRules.contador(0, 0))
    }

    @Test
    fun conFiltroDiceCuantosDeCuantos() {
        assertEquals("1 de 6 movimientos", HistorialRules.contador(6, 1))
        assertEquals("0 de 6 movimientos", HistorialRules.contador(6, 0))
    }

    @Test
    fun laReferenciaUneFolioYTitulo() {
        assertEquals("AN-0407 · Instalar 14 cámaras", HistorialRules.referencia("AN-0407", "Instalar 14 cámaras"))
        assertEquals("AN-0407", HistorialRules.referencia("AN-0407", null))
        assertEquals("Instalar 14 cámaras", HistorialRules.referencia("  ", "Instalar 14 cámaras"))
        assertNull(HistorialRules.referencia(null, " "))
    }

    @Test
    fun laReferenciaLargaSeCortaConPuntosSuspensivos() {
        val larga = HistorialRules.referencia("AN-1", "x".repeat(200))!!
        assertEquals(80, larga.length)
        assertTrue(larga.endsWith("…"))
    }

    @Test
    fun cuandoElFiltroNoDejaNadaSeExplica() {
        assertEquals("Todavía no hay notas. Escribe la primera abajo.", HistorialRules.sinResultados(FiltroHistorial.NOTAS, true))
        assertEquals("Todavía no hay notas.", HistorialRules.sinResultados(FiltroHistorial.NOTAS, false))
        assertEquals("No hay cambios registrados.", HistorialRules.sinResultados(FiltroHistorial.CAMBIOS, true))
    }

    // ── La nota ─────────────────────────────────────────────────────────────

    @Test
    fun laNotaSeRecortaAntesDeMandarse() {
        assertEquals("Llegan el lunes.", HistorialRules.notaParaEnviar("  Llegan el lunes.\n "))
    }

    @Test
    fun enBlancoNoSeManda() {
        assertEquals(ErrorNota.VACIA, HistorialRules.validarNota(""))
        assertEquals(ErrorNota.VACIA, HistorialRules.validarNota("  \n\t "))
        assertNull(HistorialRules.mensajeDeNota("   "))
    }

    @Test
    fun hastaQuinientosCaracteresTrasRecortarEsValida() {
        assertNull(HistorialRules.validarNota("a"))
        assertNull(HistorialRules.validarNota("a".repeat(500)))
        // Los espacios de las orillas no cuentan.
        assertNull(HistorialRules.validarNota("  " + "a".repeat(500) + "  "))
    }

    @Test
    fun pasarseDeQuinientosSeAvisaConCuantosLleva() {
        assertEquals(ErrorNota.LARGA, HistorialRules.validarNota("a".repeat(501)))
        assertEquals("Máximo 500 caracteres: llevas 501.", HistorialRules.mensajeDeNota("a".repeat(501)))
    }

    // ── ¿Ya llegó la nota? ──────────────────────────────────────────────────

    @Test
    fun siLaMismaPersonaYaDejoEsaNotaNoSeRepite() {
        val intento = Instant.parse("2026-11-28T23:00:00Z")
        val lista = listOf(
            entrada(7, "2026-11-28T23:00:05Z", clase = ClaseEntrada.COMENTARIO, titulo = "comentó", nota = "Llegan el lunes.", autorId = 5L),
        )
        assertTrue(HistorialRules.yaEnviada(lista, "  Llegan el lunes. ", autorId = 5L, desde = intento))
    }

    @Test
    fun otroTextoOtraPersonaOUnaNotaVieja_noCuentan() {
        val intento = Instant.parse("2026-11-28T23:00:00Z")
        val lista = listOf(
            entrada(7, "2026-11-28T23:00:05Z", clase = ClaseEntrada.COMENTARIO, nota = "Llegan el lunes.", autorId = 5L),
            entrada(8, "2026-11-28T10:00:00Z", clase = ClaseEntrada.COMENTARIO, nota = "Listo", autorId = 5L),
        )
        assertFalse(HistorialRules.yaEnviada(lista, "Llegan el martes.", 5L, intento))
        assertFalse(HistorialRules.yaEnviada(lista, "Llegan el lunes.", 9L, intento))
        // Una nota igual pero de horas antes no es la del intento que se cortó.
        assertFalse(HistorialRules.yaEnviada(lista, "Listo", 5L, intento))
    }

    @Test
    fun sinSaberQuienEsNuncaDaPorEnviada() {
        val lista = listOf(entrada(7, "2026-11-28T23:00:05Z", clase = ClaseEntrada.COMENTARIO, nota = "Hola", autorId = 5L))
        assertFalse(HistorialRules.yaEnviada(lista, "Hola", null, Instant.parse("2026-11-28T23:00:00Z")))
    }

    @Test
    fun unCambioConElMismoTextoNoEsUnaNota() {
        val lista = listOf(entrada(7, "2026-11-28T23:00:05Z", clase = ClaseEntrada.CAMBIO, nota = "Hola", autorId = 5L))
        assertFalse(HistorialRules.yaEnviada(lista, "Hola", 5L, Instant.parse("2026-11-28T23:00:00Z")))
    }

    // ── Vocabulario y formatos únicos (sistema de apps, 03-12-2026) ─────────

    @Test
    fun lasHorasDeLaApiSePasanA24Horas() {
        assertEquals("sáb 28 nov, 18:00", HistorialRules.horasA24("sáb 28 nov, 6:00 p.m."))
        assertEquals("lun 30 nov, 00:05", HistorialRules.horasA24("lun 30 nov, 12:05 a.m."))
        assertEquals("de 09:30 a 12:00", HistorialRules.horasA24("de 9:30 AM a 12:00 PM"))
        // Lo que ya viene en 24 h o no tiene hora no se toca.
        assertEquals("hoy 16:42", HistorialRules.horasA24("hoy 16:42"))
        assertEquals("Asignada", HistorialRules.horasA24("Asignada"))
    }

    @Test
    fun unSoloVocabularioDeEstatus() {
        assertEquals("En curso", HistorialRules.vocabulario("En Proceso"))
        assertEquals("En curso", HistorialRules.vocabulario("En proceso"))
        assertEquals("En revisión", HistorialRules.vocabulario("Por Validar"))
        assertEquals("Terminada", HistorialRules.vocabulario("Finalizada"))
        assertEquals("la dejó en curso", HistorialRules.vocabulario("la dejó en proceso"))
        assertEquals("Asignada", HistorialRules.vocabulario("Asignada"))
    }

    @Test
    fun laHoraSaleUnaSolaVezEn24HorasDeMexico() {
        // 22:12 UTC = 16:12 en México; ni «p.m.» ni la hora del teléfono.
        val v = HistorialRules.vista(
            entrada(9, "2026-11-28T22:12:00Z"),
            ZoneId.of("America/Mexico_City"),
        )
        assertEquals("16:12", v.hora)
        assertFalse(v.hora.contains("m."))
    }

    @Test
    fun elCodigoInternoDeLaReglaNoSeEnseña() {
        val e = entrada(10, "2026-11-27T14:31:00Z", origen = OrigenEntrada.REGLA, motor = "R7", nota = "Se dio de baja.", autor = null, autorId = null)
        val origen = HistorialRules.vista(e).origen.orEmpty()
        assertFalse(origen, origen.contains("R7"))
        assertTrue(origen.startsWith("Regla automática"))
    }
}
