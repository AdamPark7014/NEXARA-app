package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.util.Locale

/**
 * Expediente laboral: qué datos se editan, qué documentos se guardan y qué se manda a la API. Gemela de la web
 * (`lib/expediente-rh.ts`) y de iOS `FichaLaboralRules.swift`.
 */
object FichaLaboralRules {
    enum class Teclado { TEXTO, NUMERO, TELEFONO, CORREO, FECHA }

    data class Campo(val clave: String, val etiqueta: String, val largo: Int, val teclado: Teclado = Teclado.TEXTO, val mayusculas: Boolean = false)

    /** En el orden en que se leen en el expediente. */
    val DATOS = listOf(
        Campo("telefono", "Teléfono", 30, Teclado.TELEFONO),
        Campo("correoContacto", "Correo personal", 150, Teclado.CORREO),
        Campo("fechaNacimiento", "Fecha de nacimiento", 10, Teclado.FECHA),
        Campo("rfc", "RFC", 20, mayusculas = true),
        Campo("curp", "CURP", 30, mayusculas = true),
        Campo("nss", "NSS", 30, Teclado.NUMERO),
        Campo("clabe", "CLABE para la nómina", 22, Teclado.NUMERO),
        Campo("direccion", "Calle y número", 200),
        Campo("colonia", "Colonia", 120),
        Campo("ciudad", "Ciudad", 120),
        Campo("estado", "Estado", 60),
        Campo("codigoPostal", "Código postal", 10, Teclado.NUMERO),
        Campo("contactoEmergenciaNombre", "Contacto de emergencia", 120),
        Campo("contactoEmergenciaTelefono", "Teléfono de emergencia", 30, Teclado.TELEFONO),
    )
    val DOCUMENTOS = listOf(
        "INE" to "INE",
        "COMPROBANTE_DOMICILIO" to "Comprobante de domicilio",
        "CONTRATO" to "Contrato",
        "CSF" to "Constancia de situación fiscal",
        "ACTA" to "Acta de nacimiento",
        "CURP" to "CURP",
        "NSS" to "Número de seguridad social",
        "REGLAMENTO" to "Reglamento interior de trabajo",
    )
    val CONTRATOS = listOf("Planta", "Honorarios", "Contratista")
    val SITUACIONES = listOf("Activo", "Vacaciones", "Incidencia", "Baja")

    const val SUELDO = "AJUSTE_SUELDO"
    const val PUESTO = "CAMBIO_PUESTO"
    const val JEFE = "CAMBIO_JEFE"
    val CAMBIOS = listOf(SUELDO to "Sueldo semanal", PUESTO to "Puesto", JEFE to "Jefe directo")

    fun documento(tipo: String?): String =
        DOCUMENTOS.firstOrNull { it.first.equals(tipo?.trim(), ignoreCase = true) }?.second ?: tipo?.trim()?.ifEmpty { null } ?: "Documento"

    fun iniciales(sensibles: Map<String, String?>?): Map<String, String> = DATOS.associate { c ->
        val v = sensibles?.get(c.clave).orEmpty()
        c.clave to if (c.teclado == Teclado.FECHA) v.take(10) else v
    }

    /** Solo lo que cambió: vacío borra el dato. */
    fun cambios(antes: Map<String, String>, ahora: Map<String, String>): Map<String, String> =
        DATOS.map { it.clave to ahora[it.clave].orEmpty().trim() }.filter { (k, v) -> v != antes[k].orEmpty().trim() }.toMap()

    /** Lo que se lee en la ficha: el domicilio y la emergencia van juntos, y la CLABE con su banco. */
    fun renglones(s: Map<String, String?>?): List<Pair<String, String>> {
        fun v(k: String) = s?.get(k)?.trim()?.ifEmpty { null }
        return listOf(
            "Sueldo semanal" to v("sueldoSemanal")?.toDoubleOrNull()?.let(::pesos),
            "Teléfono" to v("telefono"),
            "Correo personal" to v("correoContacto"),
            "RFC" to v("rfc"),
            "CURP" to v("curp"),
            "NSS" to v("nss"),
            "CLABE para la nómina" to v("clabe")?.let { listOfNotNull(it, v("banco")).joinToString(" · ") },
            "Domicilio" to listOfNotNull(v("direccion"), v("colonia"), v("ciudad"), v("estado"), v("codigoPostal")).joinToString(", ").ifEmpty { null },
            "Emergencia" to listOfNotNull(v("contactoEmergenciaNombre"), v("contactoEmergenciaTelefono")).joinToString(" · ").ifEmpty { null },
        ).map { (k, valor) -> k to (valor ?: "Sin registrar") }
    }

    private fun monto(valor: String): Double? = valor.replace(Regex("[$,\\s]"), "").toDoubleOrNull()

    /** Por qué todavía no se puede mandar, o `null`. */
    fun faltaCambio(tipo: String, valor: String): String? = when (tipo) {
        JEFE -> if (valor.isBlank()) "Elige a su jefe" else null
        PUESTO -> if (valor.trim().length < 2) "Escribe el puesto nuevo" else null
        else -> if ((monto(valor) ?: 0.0) > 0.0) null else "Escribe el sueldo semanal"
    }

    /** El sueldo se escribe «$2,500»: a la API va solo el número. */
    fun valorDeCambio(tipo: String, valor: String): String = if (tipo == SUELDO) valor.replace(Regex("[$,\\s]"), "") else valor.trim()

    private fun pesos(v: Double) = String.format(Locale.US, "$%,.2f", v)
    private fun numero(v: Any?): Double = (v as? Number)?.toDouble() ?: v?.toString()?.toDoubleOrNull() ?: 0.0

    /** «Sueldo semanal: de $1,000.00 a $2,500.00». */
    fun resumen(tipo: String?, datos: Map<String, Any?>?): String {
        val d = datos.orEmpty()
        fun texto(k: String) = d[k]?.toString()?.trim()?.ifEmpty { null }
        return when (tipo) {
            SUELDO -> "Sueldo semanal: " + (d["sueldoAnterior"]?.let { "de ${pesos(numero(it))} a " }.orEmpty()) + pesos(numero(d["sueldoNuevo"]))
            PUESTO -> "Puesto: " + (texto("puestoAnterior")?.let { "de $it a " }.orEmpty()) + (texto("puestoNuevo") ?: "sin registrar")
            JEFE -> "Jefe directo: " + (texto("jefeNombre") ?: "sin registrar")
            else -> "Solicitud de personal"
        }
    }

    /** Un movimiento de la historia laboral. Sin detalle (a un jefe no le llega) se dice solo qué pasó. */
    fun evento(tipo: String?, detalle: Map<String, Any?>?): String {
        val pedido = detalle?.get("tipo")?.toString()
        val cambio = CAMBIOS.firstOrNull { it.first == pedido }?.second?.lowercase()
        return when (tipo) {
            "ALTA" -> "Alta"
            "BAJA" -> "Baja"
            "DOCUMENTO" -> when {
                pedido == null -> "Documento agregado"
                detalle["quitado"] == true -> "Se quitó: ${documento(pedido)}"
                else -> "Se agregó: ${documento(pedido)}"
            }
            SUELDO, PUESTO, JEFE -> if (detalle.isNullOrEmpty()) CAMBIOS.first { it.first == tipo }.second + ": cambió" else resumen(tipo, detalle)
            else -> when {
                cambio == null -> "Otro movimiento"
                detalle?.get("estado") == "CANCELADA" -> "Se canceló el cambio de $cambio"
                else -> "Se pidió cambiar $cambio"
            }
        }
    }
}
