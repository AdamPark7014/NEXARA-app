package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.CorreccionBitacoraDto
import mx.nexara.mobile.nativeapp.data.api.CorreccionPermisosDto
import mx.nexara.mobile.nativeapp.ui.console.screens.CorreccionAsistenciaRules.Tipo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Corregir» en el equipo (Adam, 20-12-2026): qué opciones se ofrecen para cada persona y día según los permisos de la
 * API, cómo se valida la hora y el motivo, y que los textos sean los de la web. Sin Android: corre en la JVM.
 */
class CorreccionAsistenciaRulesTest {

    // Domingo 20-dic-2026, 14:00 en México (UTC-6).
    private val ahora = Instant.parse("2026-12-20T20:00:00Z")
    private val hoy = "2026-12-20"
    private val ayer = "2026-12-19"
    private val yo = 7L

    private val entrada = "2026-12-20T14:05:00Z" // 08:05 en México
    private val salida = "2026-12-20T23:30:00Z" // 17:30 en México

    private fun persona(
        id: Long = 21,
        entradaIso: String? = null,
        salidaIso: String? = null,
        entradaId: Long? = if (entradaIso != null) 100 else null,
        salidaId: Long? = if (salidaIso != null) 101 else null,
    ) = AttendancePersona(
        userId = id,
        nombre = "Ana Pérez",
        subtitulo = "Técnico",
        estado = if (entradaIso == null) AttendanceEstado.AUSENTE else AttendanceEstado.PRESENTE,
        entradaIso = entradaIso,
        salidaIso = salidaIso,
        fotoEntrada = null,
        fotoSalida = null,
        mapaEntrada = null,
        mapaSalida = null,
        entradaId = entradaId,
        salidaId = salidaId,
    )

    /** Un jefe de equipo: pone checadas y deshace salidas; no cambia horas ni quita entradas. */
    private val jefe = CorreccionPermisosDto(registrar = true, deshacerSalida = true, corregirHora = false, quitarEntrada = false, diasAtras = 62)

    /** Dirección y RH: todo. */
    private val direccion = CorreccionPermisosDto(registrar = true, deshacerSalida = true, corregirHora = true, quitarEntrada = true, diasAtras = 62)

    private fun opciones(
        permisos: CorreccionPermisosDto?,
        p: AttendancePersona,
        fecha: String = hoy,
        yoId: Long? = yo,
        sobreMi: Boolean = false,
    ) = CorreccionAsistenciaRules.opciones(permisos, p, yoId, sobreMi, fecha, hoy)

    // ── Qué se ofrece ────────────────────────────────────────────────────────

    @Test
    fun sinPermisosNoSeOfreceNada() {
        // Cargando, sin señal o API vieja: la lista de quién puede vive en la API, no se adivina.
        assertTrue(opciones(null, persona()).isEmpty())
        assertTrue(opciones(CorreccionPermisosDto(), persona(entradaIso = entrada, salidaIso = salida)).isEmpty())
        val todoFalso = CorreccionPermisosDto(registrar = false, deshacerSalida = false, corregirHora = false, quitarEntrada = false)
        assertTrue(opciones(todoFalso, persona(entradaIso = entrada, salidaIso = salida)).isEmpty())
    }

    @Test
    fun alQueNoChecoSeLePoneLaEntrada() {
        assertEquals(listOf(Tipo.PONER_ENTRADA), opciones(jefe, persona()))
        assertEquals(listOf(Tipo.PONER_ENTRADA), opciones(direccion, persona()))
        // Un día pasado también: es el caso del teléfono roto de ayer.
        assertEquals(listOf(Tipo.PONER_ENTRADA), opciones(jefe, persona(), fecha = ayer))
    }

    @Test
    fun alQueNoChecoLaSalidaSeLePoneLaSalida() {
        assertEquals(listOf(Tipo.PONER_SALIDA), opciones(jefe, persona(entradaIso = entrada)))
        // Con permisos de dirección además puede cambiar la hora de la entrada o quitarla.
        assertEquals(
            listOf(Tipo.PONER_SALIDA, Tipo.CAMBIAR_ENTRADA, Tipo.QUITAR_ENTRADA),
            opciones(direccion, persona(entradaIso = entrada)),
        )
    }

    @Test
    fun conJornadaCompletaSoloSeDeshaceLaSalidaDeHoy() {
        val completa = persona(entradaIso = entrada, salidaIso = salida)
        assertEquals(listOf(Tipo.DESHACER_SALIDA), opciones(jefe, completa))
        // De otro día no: ahí se corrige la hora.
        assertTrue(opciones(jefe, completa, fecha = ayer).isEmpty())
    }

    @Test
    fun direccionTieneTodoYEnElOrdenDeLaHoja() {
        val completa = persona(entradaIso = entrada, salidaIso = salida)
        assertEquals(
            listOf(Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA, Tipo.DESHACER_SALIDA, Tipo.QUITAR_ENTRADA),
            opciones(direccion, completa),
        )
        // Ayer: sin «Deshacer salida».
        assertEquals(
            listOf(Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA, Tipo.QUITAR_ENTRADA),
            opciones(direccion, completa, fecha = ayer),
        )
    }

    @Test
    fun nadieSeCorrigeASiMismo() {
        val mia = persona(id = yo, entradaIso = entrada, salidaIso = salida)
        assertTrue(opciones(direccion, mia).isEmpty())
        assertTrue(opciones(direccion, persona(id = yo)).isEmpty())
        // Dirección sí cambia la hora de la suya (la API lo permite), pero no se pone, deshace ni quita nada propio.
        assertEquals(
            listOf(Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA),
            opciones(direccion, mia, sobreMi = true),
        )
    }

    @Test
    fun noSeOfreceUnDiaFuturo() {
        assertTrue(opciones(direccion, persona(), fecha = "2026-12-21").isEmpty())
    }

    @Test
    fun quitarEntradaSoloDentroDeLosDiasQueDiceLaApi() {
        val p = persona(entradaIso = entrada, salidaIso = salida)
        assertTrue(Tipo.QUITAR_ENTRADA in opciones(direccion, p, fecha = "2026-10-19")) // 62 días atrás
        assertFalse(Tipo.QUITAR_ENTRADA in opciones(direccion, p, fecha = "2026-10-18")) // 63 días
        // Cambiar la hora no tiene tope de días.
        assertTrue(Tipo.CAMBIAR_ENTRADA in opciones(direccion, p, fecha = "2026-10-18"))
        // Si la API cambia el tope, manda ella.
        assertFalse(Tipo.QUITAR_ENTRADA in opciones(direccion.copy(diasAtras = 7), p, fecha = "2026-12-12"))
        assertTrue(Tipo.QUITAR_ENTRADA in opciones(direccion.copy(diasAtras = 7), p, fecha = "2026-12-13"))
        // Sin tope en la respuesta, el de siempre (62).
        assertTrue(Tipo.QUITAR_ENTRADA in opciones(direccion.copy(diasAtras = null), p, fecha = "2026-10-19"))
    }

    @Test
    fun sinIdDeLaChecadaNoSePuedeTocar() {
        // La API del equipo manda el id de cada checada; sin él (API vieja) no hay a qué apuntar.
        val sinId = persona(entradaIso = entrada, salidaIso = salida, entradaId = null, salidaId = null)
        assertTrue(opciones(direccion, sinId).isEmpty())
    }

    @Test
    fun corrigeLoPropioSoloDireccion() {
        assertTrue(CorreccionAsistenciaRules.corrigeLoPropio("gerencia@nexara.com.mx", false))
        assertTrue(CorreccionAsistenciaRules.corrigeLoPropio("otro@nexara.com.mx", true))
        assertFalse(CorreccionAsistenciaRules.corrigeLoPropio("tere@nexara.com.mx", false))
        assertFalse(CorreccionAsistenciaRules.corrigeLoPropio(null, false))
    }

    // ── Ventana de días ──────────────────────────────────────────────────────

    @Test
    fun ventanaDeDias() {
        assertTrue(CorreccionAsistenciaRules.dentroDeVentana("2026-12-20", "2026-12-20", 62))
        assertTrue(CorreccionAsistenciaRules.dentroDeVentana("2026-10-19", "2026-12-20", 62))
        assertFalse(CorreccionAsistenciaRules.dentroDeVentana("2026-10-18", "2026-12-20", 62))
        assertFalse(CorreccionAsistenciaRules.dentroDeVentana("no es fecha", "2026-12-20", 62))
        assertFalse(CorreccionAsistenciaRules.dentroDeVentana("2026-12-20", "", 62))
    }

    // ── La hora ──────────────────────────────────────────────────────────────

    @Test
    fun horaConLaQueAbreElSelector() {
        val h = CorreccionAsistenciaRules::horaInicial
        // Poner una checada hoy: «vacío = ahora» (14:00 en México).
        assertEquals("14:00", h(Tipo.PONER_ENTRADA, hoy, hoy, ahora, null))
        assertEquals("14:00", h(Tipo.PONER_SALIDA, hoy, hoy, ahora, null))
        // De un día pasado la hora hay que elegirla.
        assertNull(h(Tipo.PONER_ENTRADA, ayer, hoy, ahora, null))
        // Cambiar una checada abre con la hora que tiene, en hora de México.
        assertEquals("08:05", h(Tipo.CAMBIAR_ENTRADA, hoy, hoy, ahora, entrada))
        assertEquals("17:30", h(Tipo.CAMBIAR_SALIDA, hoy, hoy, ahora, salida))
        // Deshacer y quitar no piden hora.
        assertNull(h(Tipo.DESHACER_SALIDA, hoy, hoy, ahora, salida))
        assertNull(h(Tipo.QUITAR_ENTRADA, hoy, hoy, ahora, entrada))
    }

    @Test
    fun laHoraEsDelDiaQueSeVe() {
        assertEquals(ayer, CorreccionAsistenciaRules.diaDeLaHora(Tipo.PONER_ENTRADA, ayer, null))
        assertEquals(hoy, CorreccionAsistenciaRules.diaDeLaHora(Tipo.CAMBIAR_ENTRADA, hoy, entrada))
        // Un turno de noche cierra pasada la medianoche (00:30 del 21 en México) y sigue siendo del día que se ve.
        assertEquals("2026-12-21", CorreccionAsistenciaRules.diaDeLaHora(Tipo.CAMBIAR_SALIDA, hoy, "2026-12-21T06:30:00Z"))
        // Sin la checada, el día que se ve.
        assertEquals(hoy, CorreccionAsistenciaRules.diaDeLaHora(Tipo.CAMBIAR_SALIDA, hoy, null))
    }

    @Test
    fun laHoraSeConvierteDeMexicoAUtc() {
        assertEquals(Instant.parse("2026-12-20T14:05:00Z"), CorreccionAsistenciaRules.instante(hoy, "08:05"))
        assertEquals(Instant.parse("2026-12-20T06:00:00Z"), CorreccionAsistenciaRules.instante(hoy, "00:00"))
        assertNull(CorreccionAsistenciaRules.instante(hoy, null))
        assertNull(CorreccionAsistenciaRules.instante(hoy, ""))
        assertNull(CorreccionAsistenciaRules.instante(hoy, "25:99"))
        assertNull(CorreccionAsistenciaRules.instante("2026-13-45", "08:05"))
    }

    @Test
    fun unaHoraFuturaNoSeGuarda() {
        // Ahora son las 14:00 en México.
        assertNull(CorreccionAsistenciaRules.errorHora(hoy, "13:59", ahora))
        assertNull(CorreccionAsistenciaRules.errorHora(hoy, "14:00", ahora))
        // Hasta un minuto de adelanto lo tolera la API; más, no.
        assertNull(CorreccionAsistenciaRules.errorHora(hoy, "14:01", ahora))
        assertEquals(CorreccionAsistenciaRules.HORA_FUTURA, CorreccionAsistenciaRules.errorHora(hoy, "14:02", ahora))
        assertEquals(CorreccionAsistenciaRules.HORA_FUTURA, CorreccionAsistenciaRules.errorHora("2026-12-21", "01:00", ahora))
        assertEquals(CorreccionAsistenciaRules.HORA_INVALIDA, CorreccionAsistenciaRules.errorHora(hoy, "99:99", ahora))
        // Sin elegir todavía no es un error: el botón sigue apagado.
        assertNull(CorreccionAsistenciaRules.errorHora(hoy, null, ahora))
    }

    // ── El motivo ────────────────────────────────────────────────────────────

    @Test
    fun elMotivoPideDiezLetras() {
        assertFalse(CorreccionAsistenciaRules.motivoOk(""))
        assertFalse(CorreccionAsistenciaRules.motivoOk("corto"))
        assertFalse(CorreccionAsistenciaRules.motivoOk("123456789"))
        assertTrue(CorreccionAsistenciaRules.motivoOk("1234567890"))
        // Los espacios de los lados no cuentan, como en la API.
        assertFalse(CorreccionAsistenciaRules.motivoOk("   123456789   "))
        assertTrue(CorreccionAsistenciaRules.motivoOk("   1234567890   "))
        assertEquals("Se le descompuso el teléfono", CorreccionAsistenciaRules.motivoLimpio("  Se le   descompuso\nel teléfono "))
    }

    @Test
    fun elContadorDiceCuantoLlevaYCuantoFalta() {
        assertEquals("0/10 caracteres mínimo", CorreccionAsistenciaRules.contador(""))
        assertEquals("5/10 caracteres mínimo", CorreccionAsistenciaRules.contador("  hola!  "))
        assertEquals("21/10 caracteres mínimo", CorreccionAsistenciaRules.contador("Olvidó su teléfono ya"))
    }

    // ── El botón que guarda ──────────────────────────────────────────────────

    private fun puede(
        tipo: Tipo,
        hora: String? = "08:05",
        motivo: String = "Se le descompuso el teléfono",
        requiereSalida: Boolean = false,
        confirmoSalida: Boolean = false,
        guardando: Boolean = false,
        enLinea: Boolean = true,
        dia: String = hoy,
    ) = CorreccionAsistenciaRules.puedeGuardar(
        tipo = tipo,
        dia = dia,
        hora = hora,
        motivo = motivo,
        ahora = ahora,
        requiereSalida = requiereSalida,
        confirmoSalida = confirmoSalida,
        guardando = guardando,
        enLinea = enLinea,
    )

    @Test
    fun elBotonSeEnciendeConHoraYMotivo() {
        assertTrue(puede(Tipo.PONER_ENTRADA))
        assertTrue(puede(Tipo.CAMBIAR_SALIDA, hora = "13:30")) // ahora son las 14:00: 17:30 sería futuro
        assertFalse(puede(Tipo.CAMBIAR_SALIDA, hora = "17:30"))
        // Deshacer y quitar no piden hora.
        assertTrue(puede(Tipo.DESHACER_SALIDA, hora = null))
        assertTrue(puede(Tipo.QUITAR_ENTRADA, hora = null))
    }

    @Test
    fun elBotonSeApagaSinMotivoSinHoraOConHoraMala() {
        assertFalse(puede(Tipo.PONER_ENTRADA, motivo = "corto"))
        assertFalse(puede(Tipo.DESHACER_SALIDA, hora = null, motivo = "corto"))
        assertFalse(puede(Tipo.PONER_ENTRADA, hora = null))
        assertFalse(puede(Tipo.PONER_ENTRADA, hora = "23:00")) // futuro
        assertFalse(puede(Tipo.CAMBIAR_ENTRADA, hora = "99:99"))
    }

    @Test
    fun elBotonSeApagaMientrasGuardaYSinSenal() {
        assertFalse(puede(Tipo.PONER_ENTRADA, guardando = true)) // doble toque
        assertFalse(puede(Tipo.QUITAR_ENTRADA, hora = null, guardando = true))
        assertFalse(puede(Tipo.PONER_ENTRADA, enLinea = false)) // solo en línea
        assertFalse(puede(Tipo.DESHACER_SALIDA, hora = null, enLinea = false))
    }

    @Test
    fun alQuitarUnaEntradaConSalidaHayQueConfirmarLaSalida() {
        assertFalse(puede(Tipo.QUITAR_ENTRADA, hora = null, requiereSalida = true, confirmoSalida = false))
        assertTrue(puede(Tipo.QUITAR_ENTRADA, hora = null, requiereSalida = true, confirmoSalida = true))
        // Sin salida no hay nada que confirmar.
        assertTrue(puede(Tipo.QUITAR_ENTRADA, hora = null, requiereSalida = false, confirmoSalida = false))
    }

    @Test
    fun la409AlQuitarPideConfirmarLaSalida() {
        assertTrue(CorreccionAsistenciaRules.pideConfirmarSalida(409))
        assertFalse(CorreccionAsistenciaRules.pideConfirmarSalida(400))
        assertFalse(CorreccionAsistenciaRules.pideConfirmarSalida(null))
    }

    // ── Qué se manda ─────────────────────────────────────────────────────────

    @Test
    fun cadaCorreccionSabeDeQueChecadaHabla() {
        assertEquals("entrada", CorreccionAsistenciaRules.tipoDeChecada(Tipo.PONER_ENTRADA))
        assertEquals("salida", CorreccionAsistenciaRules.tipoDeChecada(Tipo.PONER_SALIDA))
        assertEquals("entrada", CorreccionAsistenciaRules.tipoDeChecada(Tipo.CAMBIAR_ENTRADA))
        assertEquals("salida", CorreccionAsistenciaRules.tipoDeChecada(Tipo.CAMBIAR_SALIDA))
        assertEquals("salida", CorreccionAsistenciaRules.tipoDeChecada(Tipo.DESHACER_SALIDA))
        assertEquals("entrada", CorreccionAsistenciaRules.tipoDeChecada(Tipo.QUITAR_ENTRADA))
        assertEquals(
            setOf(Tipo.PONER_ENTRADA, Tipo.PONER_SALIDA, Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA),
            Tipo.entries.filter { CorreccionAsistenciaRules.pideHora(it) }.toSet(),
        )
    }

    // ── Textos (los de la web) ───────────────────────────────────────────────

    @Test
    fun losNombresDeLasOpciones() {
        assertEquals("Poner entrada", CorreccionAsistenciaRules.etiqueta(Tipo.PONER_ENTRADA))
        assertEquals("Poner salida", CorreccionAsistenciaRules.etiqueta(Tipo.PONER_SALIDA))
        assertEquals("Cambiar hora de la entrada", CorreccionAsistenciaRules.etiqueta(Tipo.CAMBIAR_ENTRADA))
        assertEquals("Cambiar hora de la salida", CorreccionAsistenciaRules.etiqueta(Tipo.CAMBIAR_SALIDA))
        assertEquals("Deshacer salida", CorreccionAsistenciaRules.etiqueta(Tipo.DESHACER_SALIDA))
        assertEquals("Quitar entrada", CorreccionAsistenciaRules.etiqueta(Tipo.QUITAR_ENTRADA))
    }

    @Test
    fun laOpcionDiceQueHoraTieneAhora() {
        val p = persona(entradaIso = entrada, salidaIso = salida)
        assertEquals("Ahora dice 08:05", CorreccionAsistenciaRules.descripcion(Tipo.CAMBIAR_ENTRADA, p))
        assertEquals("Ahora dice 17:30", CorreccionAsistenciaRules.descripcion(Tipo.CAMBIAR_SALIDA, p))
    }

    @Test
    fun titulosYBotonesComoLaWeb() {
        assertEquals("Corregir hora de la checada", CorreccionAsistenciaRules.tituloHoja(Tipo.CAMBIAR_ENTRADA))
        assertEquals("Deshacer la salida", CorreccionAsistenciaRules.tituloHoja(Tipo.DESHACER_SALIDA))
        assertEquals("Quitar la entrada", CorreccionAsistenciaRules.tituloHoja(Tipo.QUITAR_ENTRADA))
        assertEquals("Guardar corrección", CorreccionAsistenciaRules.etiquetaAccion(Tipo.CAMBIAR_SALIDA))
        assertEquals("Deshacer salida", CorreccionAsistenciaRules.etiquetaAccion(Tipo.DESHACER_SALIDA))
        assertEquals("Quitar entrada", CorreccionAsistenciaRules.etiquetaAccion(Tipo.QUITAR_ENTRADA, conSalida = false))
        assertEquals("Quitar entrada y salida", CorreccionAsistenciaRules.etiquetaAccion(Tipo.QUITAR_ENTRADA, conSalida = true))
        assertEquals("También quitar su salida de las 17:30", CorreccionAsistenciaRules.textoConfirmarSalida("17:30"))
        assertEquals("También quitar su salida", CorreccionAsistenciaRules.textoConfirmarSalida(null))
        assertEquals("Una jornada no se queda con salida y sin entrada.", CorreccionAsistenciaRules.AYUDA_CONFIRMAR_SALIDA)
    }

    @Test
    fun lasNotasDicenQueHoraYQuePasaAlGuardar() {
        val quitar = CorreccionAsistenciaRules.nota(Tipo.QUITAR_ENTRADA, "08:05")
        assertTrue(quitar.startsWith("Entrada de las 08:05."))
        assertTrue(quitar.contains("deja de contar para la nómina"))
        val deshacer = CorreccionAsistenciaRules.nota(Tipo.DESHACER_SALIDA, "17:30")
        assertTrue(deshacer.startsWith("Salida de las 17:30."))
        assertTrue(deshacer.contains("«No cumplida»"))
        assertTrue(CorreccionAsistenciaRules.nota(Tipo.CAMBIAR_ENTRADA, "08:05").contains("La checada original no se borra"))
        assertTrue(CorreccionAsistenciaRules.nota(Tipo.PONER_SALIDA, null).contains("nadie midió su ubicación"))
    }

    @Test
    fun loQueFaltaSeDiceEnOrden() {
        val ahora = java.time.Instant.parse("2026-12-20T18:00:00Z")
        fun falta(tipo: Tipo, hora: String? = "08:05", motivo: String = "Se le descompuso el teléfono", confirmar: Boolean = false, enLinea: Boolean = true) =
            CorreccionAsistenciaRules.falta(tipo, "2026-12-20", hora, motivo, ahora, confirmar, "17:30", enLinea)
        assertEquals("Sin conexión: esta acción necesita señal.", falta(Tipo.PONER_SALIDA, enLinea = false))
        assertEquals("Elige la hora.", falta(Tipo.PONER_SALIDA, hora = null))
        assertEquals("Confirma que también se quita su salida de las 17:30.", falta(Tipo.QUITAR_ENTRADA, confirmar = true))
        assertEquals("Escribe el motivo: mínimo 10 caracteres.", falta(Tipo.QUITAR_ENTRADA, motivo = "corto"))
        assertEquals(null, falta(Tipo.PONER_ENTRADA))
    }

    // ── «Cambios de este día» ────────────────────────────────────────────────

    @Test
    fun laBitacoraSoloEnseñaLoQueDiceAlgo() {
        val lista = listOf(
            CorreccionBitacoraDto(tipo = "hora", texto = "Entrada de 08:15 a 08:05", por = "Christian Ruiz", motivo = "Sin señal en la planta"),
            CorreccionBitacoraDto(tipo = "hora", texto = " ", por = "Alguien"),
            CorreccionBitacoraDto(tipo = "registrada", texto = null),
        )
        assertEquals(listOf("Entrada de 08:15 a 08:05"), CorreccionAsistenciaRules.bitacoraVisible(lista).map { it.texto })
        assertTrue(CorreccionAsistenciaRules.bitacoraVisible(null).isEmpty())
    }

    @Test
    fun laBitacoraDiceQuienYPorQue() {
        assertEquals(
            "Christian Ruiz · «Sin señal en la planta»",
            CorreccionAsistenciaRules.bitacoraAutor(CorreccionBitacoraDto(texto = "x", por = "Christian Ruiz", motivo = "Sin señal en la planta")),
        )
        assertEquals("Christian Ruiz", CorreccionAsistenciaRules.bitacoraAutor(CorreccionBitacoraDto(texto = "x", por = "Christian Ruiz", motivo = " ")))
        assertEquals("Sistema · «Cierre»", CorreccionAsistenciaRules.bitacoraAutor(CorreccionBitacoraDto(texto = "x", por = null, motivo = "Cierre")))
        assertEquals("Sistema", CorreccionAsistenciaRules.bitacoraAutor(CorreccionBitacoraDto(texto = "x")))
    }
}
