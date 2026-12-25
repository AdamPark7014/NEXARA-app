package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.security.SecureRandom
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import java.util.Random
import mx.nexara.mobile.nativeapp.data.api.IncidenciaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.TipoPersonaDto

/**
 * Personal en el teléfono (24-12-2026): altas, bajas, incidencias, medidas y cargos, con los mismos nombres y pasos que
 * la web. Gemela de iOS `PersonalRules.swift`. Quién puede cada cosa lo vuelve a comprobar la API.
 */
object PersonalRules {
    enum class Pestana(val etiqueta: String) {
        CUENTAS("Cuentas"), ORGANIGRAMA("Organigrama"), INCIDENCIAS("Incidencias"), MEDIDAS("Medidas"), CARGOS("Cargos"), EVALUACIONES("Evaluaciones")
    }

    val INCIDENCIAS = listOf(
        "RETARDO" to "Retardo",
        "FALTA_JUSTIFICADA" to "Falta justificada",
        "FALTA_INJUSTIFICADA" to "Falta injustificada",
        "PERMISO_CON_GOCE" to "Permiso con goce",
        "PERMISO_SIN_GOCE" to "Permiso sin goce",
        "INCAPACIDAD" to "Incapacidad",
        "VACACIONES" to "Vacaciones",
        "HORAS_EXTRA" to "Horas extra",
        "BONO" to "Bono",
        "DESCUENTO" to "Descuento",
        "PRESTAMO" to "Préstamo",
        "OTRO" to "Otro",
    )
    val MEDIDAS = listOf(
        "AMONESTACION_VERBAL" to "Amonestación verbal",
        "AMONESTACION_ESCRITA" to "Amonestación escrita",
        "ACTA_ADMINISTRATIVA" to "Acta administrativa",
        "SUSPENSION" to "Suspensión",
    )
    val BAJAS = listOf(
        "RENUNCIA" to "Renuncia",
        "ABANDONO" to "Abandono",
        "DESPIDO" to "Despido",
        "FIN_CONTRATO" to "Fin de contrato",
        "OTRO" to "Otro",
    )
    private val ESTADOS = mapOf(
        "REGISTRADA" to "Registrada", "APLICADA" to "En prenómina", "CANCELADA" to "Cancelada",
        "BORRADOR" to "Borrador", "NOTIFICADA" to "Notificada", "FIRMADA" to "Firmada", "CERRADA" to "Cerrada", "ANULADA" to "Anulada",
        "PENDIENTE_DIRECCION" to "Pendiente de dirección", "APROBADO" to "Aprobado", "RECHAZADO" to "Rechazado",
        "EN_COBRO" to "En prenómina", "CERRADO" to "Cerrado",
    )

    private fun legible(clave: String?): String =
        clave.orEmpty().lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() }

    fun etiqueta(lista: List<Pair<String, String>>, clave: String?): String = lista.firstOrNull { it.first == clave }?.second ?: legible(clave)

    fun estado(clave: String?): String = ESTADOS[clave] ?: legible(clave)

    // Incidencias: por semana de lunes a domingo, como la prenómina.

    fun lunes(dia: LocalDate): LocalDate = dia.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))

    /** El día que se propone al registrar: hoy si es la semana que se está viendo; si no, su lunes. */
    fun diaInicial(semana: LocalDate, hoy: LocalDate): LocalDate = if (lunes(hoy) == semana) hoy else semana

    /** `null` = se puede guardar. */
    fun faltaIncidencia(persona: Long?, concepto: String, monto: String, cantidad: String): String? = when {
        persona == null -> "Elige a la persona"
        concepto.trim().length < 2 -> "Escribe el concepto"
        monto.isNotBlank() && numero(monto) == null -> "Revisa el monto"
        cantidad.isNotBlank() && numero(cantidad) == null -> "Revisa la cantidad"
        else -> null
    }

    /** «1,250.5» → «1250.5»; `null` si no es un número positivo. */
    fun numero(texto: String): String? =
        texto.trim().removePrefix("$").replace(",", "").trim().takeIf { Regex("""\d{1,9}(\.\d{1,2})?""").matches(it) }

    /** «Ana Ruiz: Retardo × 2 · Bono × 1», sin lo cancelado. */
    fun totales(lista: List<IncidenciaPersonalDto>): List<Pair<String, String>> =
        lista.filter { it.estado != "CANCELADA" }
            .groupBy { it.user?.nombre?.trim()?.ifEmpty { null } ?: "Persona ${it.userId}" }
            .toSortedMap()
            .map { (nombre, suyas) ->
                nombre to suyas.groupingBy { it.tipo }.eachCount().entries.joinToString(" · ") { "${etiqueta(INCIDENCIAS, it.key)} × ${it.value}" }
            }

    // Medidas: Borrador → Notificada → Firmada → Cerrada, o Anulada antes de cerrar.

    data class Paso(val estado: String, val etiqueta: String, val pideHoja: Boolean = false)

    private val PASOS = mapOf(
        "BORRADOR" to Paso("NOTIFICADA", "Ya se le notificó"),
        "NOTIFICADA" to Paso("FIRMADA", "Subir la hoja firmada", pideHoja = true),
        "FIRMADA" to Paso("CERRADA", "Cerrar"),
    )

    /** Una suspensión sin reglamento interior no avanza: solo se puede anular. */
    fun siguiente(estado: String?, tipo: String?, avisoReglamento: String?): Paso? =
        if (tipo == "SUSPENSION" && !avisoReglamento.isNullOrBlank()) null else PASOS[estado]

    fun puedeAnularse(estado: String?): Boolean = estado in PASOS

    fun faltaMedida(persona: Long?, hechos: String): String? = when {
        persona == null -> "Elige a la persona"
        hechos.trim().length < 10 -> "Cuenta qué pasó, en al menos 10 letras"
        else -> null
    }

    // Cargos por pérdida.

    fun faltaCargo(persona: Long?, centavos: Long?, hechos: String, actividad: Long?, descargo: String, hayEvidencia: Boolean): String? = when {
        persona == null -> "Elige a la persona"
        centavos == null || centavos <= 0 -> "Escribe el monto"
        hechos.trim().length < 10 -> "Cuenta qué se perdió, en al menos 10 letras"
        actividad == null -> "Elige la actividad"
        descargo.isBlank() -> "Escribe lo que dice la persona"
        !hayEvidencia -> "Agrega la foto o el PDF"
        else -> null
    }

    // Altas.

    private val CORREO = Regex("""[^\s@]+@[^\s@]+\.[^\s@]+""")

    fun correoValido(texto: String): Boolean = CORREO.matches(texto.trim())

    fun telefonoValido(texto: String): Boolean = texto.count { it.isDigit() } in 10..15 && texto.trim().length <= 30

    fun contrasenaValida(texto: String): Boolean =
        texto.length in 8..72 && texto.any { it in 'a'..'z' || it in 'A'..'Z' } && texto.any { it in '0'..'9' }

    /** Con `correo` y `contrasena` nulos es una edición: esos dos no se piden. */
    fun faltaPersona(nombre: String, correo: String?, telefono: String, telefonoObligatorio: Boolean, rol: String?, contrasena: String?): String? = when {
        nombre.trim().length < 3 -> "Escribe el nombre completo"
        correo != null && !correoValido(correo) -> "Escribe un correo válido"
        telefono.isBlank() && telefonoObligatorio -> "Escribe el teléfono"
        telefono.isNotBlank() && !telefonoValido(telefono) -> "El teléfono lleva 10 dígitos"
        correo != null && rol.isNullOrBlank() -> "Elige el tipo de usuario"
        contrasena != null && !contrasenaValida(contrasena) -> "La contraseña lleva 8 caracteres, con letras y números"
        else -> null
    }

    // Qué puede ver: lo que trae el puesto, menos lo que se le quita a la persona.

    const val MAX_PEDIDO = 1500

    fun partesDe(tipos: List<TipoPersonaDto>, rol: String?): List<String> = tipos.firstOrNull { it.roleKey == rol }?.partes.orEmpty()

    /** Lo quitado que ese puesto no trae se olvida. */
    fun soloDelTipo(tipos: List<TipoPersonaDto>, rol: String?, ocultas: List<String>): List<String> =
        partesDe(tipos, rol).let { suyas -> ocultas.filter { it in suyas } }

    fun conParte(ocultas: List<String>, id: String, ve: Boolean): List<String> = if (ve) ocultas - id else (ocultas - id) + id

    /** «Todo lo de su puesto» · «13 de 14». */
    fun cuantoVe(suyas: Int, quitadas: Int): String = if (quitadas == 0) "Todo lo de su puesto" else "${suyas - quitadas} de $suyas"

    /** Como viaja al guardar: los campos vacíos no se mandan, por eso «ninguna» regresa todo. */
    fun ocultasParaApi(ocultas: List<String>): String = ocultas.joinToString(",").ifEmpty { "ninguna" }

    /** El pedido, listo para mandarse; `null` si todavía no dice nada. */
    fun pedidoDePerfil(texto: String): String? = texto.trim().take(MAX_PEDIDO).takeIf { it.length >= 3 }

    // Sin 0/O ni 1/l/I: se lee y se dicta sin confusiones.
    private const val MAYUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    private const val MINUSCULAS = "abcdefghijkmnpqrstuvwxyz"
    private const val NUMEROS = "23456789"

    fun generarContrasena(azar: Random = SecureRandom()): String {
        fun de(letras: String) = letras[azar.nextInt(letras.length)]
        val letras = mutableListOf(de(MAYUSCULAS), de(MINUSCULAS), de(NUMEROS))
        while (letras.size < 14) letras += de(MAYUSCULAS + MINUSCULAS + NUMEROS)
        letras.shuffle(azar)
        return letras.joinToString("")
    }

    fun faltaBaja(yaAutorizada: Boolean, justificacion: String): String? =
        if (yaAutorizada && justificacion.trim().length < 10) "Explica la autorización, en al menos 10 letras" else null
}
