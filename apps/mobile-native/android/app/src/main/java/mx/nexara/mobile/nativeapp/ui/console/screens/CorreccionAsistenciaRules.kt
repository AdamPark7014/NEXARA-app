package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.api.CorreccionBitacoraDto
import mx.nexara.mobile.nativeapp.data.api.CorreccionPermisosDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo

/**
 * Correcciones de asistencia para jefes, dirección y RH (Adam, 20-12-2026: «que los más altos mandos puedan hacerlo
 * tanto web como móvil»): poner la entrada o salida que faltó, cambiar su hora, deshacer una salida de hoy y quitar una
 * entrada mal puesta. Puro, sin Android: se prueba en la JVM (`CorreccionAsistenciaRulesTest`).
 *
 * **La regla de negocio vive en la API.** `GET attendance/correccion/permisos` dice qué botones existen para quien mira
 * y la API vuelve a exigirlo en cada llamada; aquí solo se decide qué opciones tienen sentido para la persona y el día
 * que se están viendo (no se ofrece «Poner entrada» a quien ya la tiene, ni «Deshacer salida» de otro día) y cómo se
 * valida lo que se teclea antes de mandarlo. Los textos son los de la web (`erp/asistencias/page.tsx`).
 */
object CorreccionAsistenciaRules {
    /** Igual que `motivoCorreccionValido` de la API: al menos 10 letras tras recortar. */
    const val MOTIVO_MINIMO = 10
    const val MOTIVO_MAXIMO = 1000

    /** Días atrás que se puede quitar una entrada si la API no dice otra cosa (`DIAS_ATRAS_CORRECCION`). */
    const val DIAS_ATRAS_POR_OMISION = 62

    /** La API tolera una hora que se adelanta un minuto al reloj del servidor (`registrarPorJefe`, `corregirChecada`). */
    private const val MARGEN_FUTURO_SEGUNDOS = 60L

    const val SIN_CONEXION =
        "Sin conexión. Esta corrección se guarda solo con señal: inténtalo de nuevo cuando la tengas."
    const val HORA_FUTURA = "La hora no puede estar en el futuro. Revisa el día antes de guardar."
    const val HORA_INVALIDA = "La hora no es válida."

    enum class Tipo {
        PONER_ENTRADA,
        PONER_SALIDA,
        CAMBIAR_ENTRADA,
        CAMBIAR_SALIDA,
        DESHACER_SALIDA,
        QUITAR_ENTRADA,
    }

    // ── Qué opciones se ofrecen ──────────────────────────────────────────────────

    /**
     * Quien puede cambiar la hora de su propia checada: dirección (el servidor lo exige igual). El resto de los
     * jefes y RH no se corrigen a sí mismos: «pídeselo a dirección».
     */
    fun corrigeLoPropio(email: String?, isSuperAdmin: Boolean): Boolean =
        isSuperAdmin || PlatformAccounts.isCeoEquivalentEmail(email)

    /**
     * Las opciones del botón «Corregir» para [persona] en el día [fecha] (`AAAA-MM-DD`). Vacía = no se muestra el botón.
     *
     * - Sin [permisos] (cargando, sin señal, API vieja) no se ofrece nada: la lista de quién puede vive en la API.
     * - «Poner entrada / salida»: `registrar`, nunca a uno mismo (la propia se checa desde la app), nunca de un día futuro.
     * - «Cambiar hora»: `corregirHora`, de la checada que exista; a uno mismo solo [sobreMi].
     * - «Deshacer salida»: `deshacerSalida`, solo de hoy y de otra persona (la propia tiene su botón de 10 minutos).
     * - «Quitar entrada»: `quitarEntrada`, de otra persona y dentro de `diasAtras`.
     */
    fun opciones(
        permisos: CorreccionPermisosDto?,
        persona: AttendancePersona,
        yoId: Long?,
        sobreMi: Boolean,
        fecha: String,
        hoy: String,
    ): List<Tipo> {
        if (permisos == null || fecha.isBlank() || fecha > hoy) return emptyList()
        val esMia = yoId != null && persona.userId == yoId
        return buildList {
            if (permisos.registrar == true && !esMia) {
                if (persona.entradaIso == null) add(Tipo.PONER_ENTRADA)
                if (persona.entradaIso != null && persona.salidaIso == null) add(Tipo.PONER_SALIDA)
            }
            if (permisos.corregirHora == true && (!esMia || sobreMi)) {
                if (persona.entradaId != null) add(Tipo.CAMBIAR_ENTRADA)
                if (persona.salidaId != null) add(Tipo.CAMBIAR_SALIDA)
            }
            if (permisos.deshacerSalida == true && !esMia && fecha == hoy && persona.salidaId != null) {
                add(Tipo.DESHACER_SALIDA)
            }
            if (permisos.quitarEntrada == true && !esMia && persona.entradaId != null &&
                dentroDeVentana(fecha, hoy, permisos.diasAtras)
            ) {
                add(Tipo.QUITAR_ENTRADA)
            }
        }
    }

    /** ¿[fecha] está a lo más [dias] días antes de [hoy]? Una fecha que no se entiende no entra. */
    fun dentroDeVentana(fecha: String, hoy: String, dias: Int?): Boolean {
        val dia = runCatching { LocalDate.parse(fecha) }.getOrNull() ?: return false
        val hoyDia = runCatching { LocalDate.parse(hoy) }.getOrNull() ?: return false
        return ChronoUnit.DAYS.between(dia, hoyDia) <= (dias ?: DIAS_ATRAS_POR_OMISION)
    }

    // ── Textos (los de la web) ───────────────────────────────────────────────────

    /** Lo que dice la fila de la lista de opciones. */
    fun etiqueta(tipo: Tipo): String = when (tipo) {
        Tipo.PONER_ENTRADA -> "Poner entrada"
        Tipo.PONER_SALIDA -> "Poner salida"
        Tipo.CAMBIAR_ENTRADA -> "Cambiar hora de la entrada"
        Tipo.CAMBIAR_SALIDA -> "Cambiar hora de la salida"
        Tipo.DESHACER_SALIDA -> "Deshacer salida"
        Tipo.QUITAR_ENTRADA -> "Quitar entrada"
    }

    /** El renglón de apoyo de cada opción. */
    fun descripcion(tipo: Tipo, persona: AttendancePersona): String = when (tipo) {
        Tipo.PONER_ENTRADA -> "No pudo checar desde su teléfono"
        Tipo.PONER_SALIDA -> "No checó su salida"
        Tipo.CAMBIAR_ENTRADA -> "Ahora dice ${horaDe(persona.entradaIso)}"
        Tipo.CAMBIAR_SALIDA -> "Ahora dice ${horaDe(persona.salidaIso)}"
        Tipo.DESHACER_SALIDA -> "Su jornada vuelve a quedar abierta"
        Tipo.QUITAR_ENTRADA -> "Ese día queda sin jornada"
    }

    /** Título de la hoja del formulario. */
    fun tituloHoja(tipo: Tipo): String = when (tipo) {
        Tipo.PONER_ENTRADA -> "Registrar entrada"
        Tipo.PONER_SALIDA -> "Registrar salida"
        Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA -> "Corregir hora de la checada"
        Tipo.DESHACER_SALIDA -> "Deshacer la salida"
        Tipo.QUITAR_ENTRADA -> "Quitar la entrada"
    }

    /** El texto de arriba del formulario: qué pasa al guardar. [hora] es la de la checada que se toca. */
    fun nota(tipo: Tipo, hora: String?): String = when (tipo) {
        Tipo.PONER_ENTRADA, Tipo.PONER_SALIDA ->
            "Úsalo solo cuando la persona no pudo checar desde su teléfono. Queda registrado con tu nombre y el " +
                "motivo, y la checada sale marcada para revisión: nadie midió su ubicación."
        Tipo.CAMBIAR_ENTRADA ->
            "Entrada de las ${hora ?: "—"}. La checada original no se borra: queda el antes, el después, " +
                "tu motivo y tu nombre. Se avisa a la persona y a sus jefes."
        Tipo.CAMBIAR_SALIDA ->
            "Salida de las ${hora ?: "—"}. La checada original no se borra: queda el antes, el después, " +
                "tu motivo y tu nombre. Se avisa a la persona y a sus jefes."
        Tipo.DESHACER_SALIDA ->
            "Salida de las ${hora ?: "—"}. Su jornada vuelve a quedar abierta y regresa lo que quedó " +
                "«No cumplida» por esta salida. Sus relojes no se reabren: los reanuda en su actividad. Queda tu " +
                "nombre y tu motivo, y se avisa a la persona y a sus jefes."
        Tipo.QUITAR_ENTRADA ->
            "Entrada de las ${hora ?: "—"}. Ese día queda sin jornada y deja de contar para la nómina. " +
                "Queda tu nombre y tu motivo, y se avisa a la persona."
    }

    fun placeholderMotivo(tipo: Tipo): String = when (tipo) {
        Tipo.PONER_ENTRADA, Tipo.PONER_SALIDA -> "Ej. Se le descompuso el teléfono en la obra."
        Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA -> "Ej. Entró a la planta a las 8:05 y el teléfono no tenía señal."
        Tipo.DESHACER_SALIDA -> "Ej. Marcó su salida por error y siguió en la obra."
        Tipo.QUITAR_ENTRADA -> "Ej. Checó en su día de descanso por error."
    }

    /** El botón que guarda. [conSalida]: al quitar una entrada, también se quita la salida de esa jornada. */
    fun etiquetaAccion(tipo: Tipo, conSalida: Boolean = false): String = when (tipo) {
        Tipo.PONER_ENTRADA -> "Registrar entrada"
        Tipo.PONER_SALIDA -> "Registrar salida"
        Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA -> "Guardar corrección"
        Tipo.DESHACER_SALIDA -> "Deshacer salida"
        Tipo.QUITAR_ENTRADA -> if (conSalida) "Quitar entrada y salida" else "Quitar entrada"
    }

    /** La casilla que pide confirmar la salida al quitar una entrada. */
    fun textoConfirmarSalida(horaSalida: String?): String =
        if (horaSalida.isNullOrBlank()) "También quitar su salida" else "También quitar su salida de las $horaSalida"

    const val AYUDA_CONFIRMAR_SALIDA = "Una jornada no se queda con salida y sin entrada."

    /** «3/10 caracteres mínimo», como en la web. */
    fun contador(motivo: String): String = "${motivoLimpio(motivo).length}/$MOTIVO_MINIMO caracteres mínimo"

    // ── Qué se pide y cómo se valida ─────────────────────────────────────────────

    /** ¿La corrección pide una hora? Deshacer y quitar no: se actúa sobre la checada que ya existe. */
    fun pideHora(tipo: Tipo): Boolean =
        tipo == Tipo.PONER_ENTRADA || tipo == Tipo.PONER_SALIDA || tipo == Tipo.CAMBIAR_ENTRADA || tipo == Tipo.CAMBIAR_SALIDA

    /** `entrada` o `salida`, como lo escribe `registro-asistido`. */
    fun tipoDeChecada(tipo: Tipo): String = when (tipo) {
        Tipo.PONER_ENTRADA, Tipo.CAMBIAR_ENTRADA, Tipo.QUITAR_ENTRADA -> "entrada"
        Tipo.PONER_SALIDA, Tipo.CAMBIAR_SALIDA, Tipo.DESHACER_SALIDA -> "salida"
    }

    /**
     * La hora con la que abre el selector (`HH:mm`): al cambiar una checada, la que tiene; al poner una, ahora si el
     * día que se ve es hoy («Vacío = ahora» en la web) y nada si es un día pasado: ahí la hora hay que elegirla.
     */
    fun horaInicial(tipo: Tipo, fecha: String, hoy: String, ahora: Instant, checadaIso: String?): String? = when (tipo) {
        Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA -> NxFormatoCampo.horaIso(checadaIso)
        Tipo.PONER_ENTRADA, Tipo.PONER_SALIDA -> if (fecha == hoy) NxFormatoCampo.hora(ahora) else null
        else -> null
    }

    /**
     * El día (`AAAA-MM-DD`) al que pertenece la hora que se teclea: el que se está viendo; al cambiar una checada, el de
     * esa checada en hora de México (un turno de noche puede cerrar pasada la medianoche y sigue siendo del día que se ve).
     */
    fun diaDeLaHora(tipo: Tipo, fecha: String, checadaIso: String?): String {
        if (tipo != Tipo.CAMBIAR_ENTRADA && tipo != Tipo.CAMBIAR_SALIDA) return fecha
        val instante = parseInstante(checadaIso) ?: return fecha
        return instante.atZone(NxFormat.ZONA_MEXICO).toLocalDate().toString()
    }

    /** `AAAA-MM-DD` + `HH:mm` en hora de México → el instante que se manda a la API; `null` si no se entiende. */
    fun instante(dia: String, hora: String?): Instant? {
        if (hora.isNullOrBlank()) return null
        return runCatching {
            LocalDate.parse(dia).atTime(LocalTime.parse(hora.trim())).atZone(NxFormat.ZONA_MEXICO).toInstant()
        }.getOrNull()
    }

    /** Por qué la hora no vale; `null` si vale (o si todavía no se elige: eso lo dice [puedeGuardar]). */
    fun errorHora(dia: String, hora: String?, ahora: Instant): String? {
        if (hora.isNullOrBlank()) return null
        val instante = instante(dia, hora) ?: return HORA_INVALIDA
        return if (instante.isAfter(ahora.plusSeconds(MARGEN_FUTURO_SEGUNDOS))) HORA_FUTURA else null
    }

    fun motivoLimpio(motivo: String): String = motivo.trim().replace(Regex("\\s+"), " ")

    fun motivoOk(motivo: String): Boolean = motivoLimpio(motivo).length >= MOTIVO_MINIMO

    /**
     * ¿Se enciende el botón que guarda? Apagado mientras guarda (doble toque), sin señal, con un motivo corto, con una
     * hora sin elegir o inválida, y —al quitar una entrada cuya jornada tiene salida— hasta confirmar que también se
     * quita la salida.
     */
    fun puedeGuardar(
        tipo: Tipo,
        dia: String,
        hora: String?,
        motivo: String,
        ahora: Instant,
        requiereSalida: Boolean,
        confirmoSalida: Boolean,
        guardando: Boolean,
        enLinea: Boolean,
    ): Boolean {
        if (guardando || !enLinea) return false
        if (!motivoOk(motivo)) return false
        if (pideHora(tipo) && (hora.isNullOrBlank() || errorHora(dia, hora, ahora) != null)) return false
        if (tipo == Tipo.QUITAR_ENTRADA && requiereSalida && !confirmoSalida) return false
        return true
    }

    /** Lo primero que falta para guardar, en el orden de la hoja; se lee sobre el botón apagado, como en iPhone. */
    fun falta(tipo: Tipo, dia: String, hora: String?, motivo: String, ahora: Instant, pideConfirmar: Boolean, horaSalida: String?, enLinea: Boolean): String? = when {
        !enLinea -> "Sin conexión: esta acción necesita señal."
        pideHora(tipo) && hora.isNullOrBlank() -> "Elige la hora."
        pideHora(tipo) && errorHora(dia, hora, ahora) != null -> errorHora(dia, hora, ahora)
        pideConfirmar -> "Confirma que también se quita su salida${if (horaSalida.isNullOrBlank()) "" else " de las $horaSalida"}."
        !motivoOk(motivo) -> "Escribe el motivo: mínimo $MOTIVO_MINIMO caracteres."
        else -> null
    }

    /** La API contesta 409 al quitar una entrada cuya jornada tiene salida y no se mandó `conSalida`. */
    fun pideConfirmarSalida(codigoHttp: Int?): Boolean = codigoHttp == 409

    // ── «Cambios de este día» ────────────────────────────────────────────────────

    /** Lo que se enseña de la bitácora: lo que dice algo, en el orden que manda la API. */
    fun bitacoraVisible(eventos: List<CorreccionBitacoraDto>?): List<CorreccionBitacoraDto> =
        eventos.orEmpty().filter { !it.texto.isNullOrBlank() }

    /** «Christian Ruiz · «Se le descompuso el teléfono»»; sin quien, «Sistema». */
    fun bitacoraAutor(e: CorreccionBitacoraDto): String {
        val por = e.por?.trim().orEmpty().ifBlank { "Sistema" }
        val motivo = e.motivo?.trim().orEmpty()
        return if (motivo.isBlank()) por else "$por · «$motivo»"
    }

    private fun horaDe(iso: String?): String = NxFormatoCampo.horaIso(iso) ?: "—"

    /** `HH:mm` de una checada para los textos de la hoja. */
    fun hora(iso: String?): String? = NxFormatoCampo.horaIso(iso)
}
