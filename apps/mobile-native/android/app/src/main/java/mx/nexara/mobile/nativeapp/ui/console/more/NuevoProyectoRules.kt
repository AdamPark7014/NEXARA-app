package mx.nexara.mobile.nativeapp.ui.console.more

import java.text.Normalizer

/**
 * Dar de alta un proyecto desde el teléfono (Adam, 24-12-2026: en la app lo mismo que en la web). Mismas reglas que
 * `lib/proyecto-nombre.ts` y `lib/proyecto-alta.ts`: lo indispensable en una hoja; etapas, equipo y alcance se suman después en
 * «Editar el plan». La API decide. Espejo: `NuevoProyectoReglas.swift`.
 */
object NuevoProyectoRules {
    val TIPOS = listOf(
        "PROYECTO_INTEGRAL" to "Proyecto integral",
        "INSTALACION_CCTV" to "Instalación CCTV",
        "CABLEADO_ESTRUCTURADO" to "Cableado estructurado",
        "CONTROL_ACCESO" to "Control de acceso",
        "REDES_WIFI" to "Redes y WiFi",
        "COMPUTO" to "Cómputo y endpoints",
        "AUDITORIA_NODOS" to "Auditoría de nodos o sucursales",
        "MANTENIMIENTO" to "Mantenimiento",
        "SUSTITUCION_EQUIPOS" to "Sustitución de equipos",
        "OTRO" to "Otro",
    )

    /** [servicioId]: su cliente de operación, el que usa el proyecto; `null` = se activa al crear. */
    data class Cliente(val id: Long, val nombre: String, val servicioId: Long? = null, val razonSocial: String? = null)

    data class Borrador(
        val cliente: Cliente? = null,
        val titulo: String = "",
        val tipo: String = "",
        val inicio: String = "",
        val fin: String = "",
        val responsable: Long? = null,
        val descripcion: String = "",
        val sitios: String = "",
        val cotizacion: Long? = null,
    )

    private val RAZON_SOCIAL = Regex("""\bs\.?\s*a\.?\s*de\s*c\.?\s*v\.?""")
    private val VACIAS = setOf("de", "del", "la", "el", "los", "las", "y", "en", "a", "para", "con")

    private fun sinAcentos(t: String): String =
        Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()

    private fun palabras(t: String): List<String> =
        sinAcentos(t).replace(RAZON_SOCIAL, " ").split(Regex("[^a-z0-9]+")).filter { it.isNotEmpty() && it !in VACIAS }

    /** Dice qué se hace: al menos 3 palabras y dos que no sean del nombre del cliente. */
    fun nombreValido(titulo: String, cliente: String): Boolean {
        val t = titulo.trim().replace(Regex("\\s+"), " ")
        val suyas = palabras(cliente).toSet()
        return t.length >= 12 && t.split(" ").size >= 3 && palabras(t).count { it !in suyas } >= 2
    }

    /** Se enseña antes de usarse; nunca sustituye lo escrito. */
    fun nombreSugerido(tipo: String, cliente: String): String? {
        if (cliente.isBlank() || tipo.isEmpty()) return null
        val que = when (tipo) {
            "INSTALACION_CCTV" -> "Instalación de cámaras"
            "MANTENIMIENTO" -> "Mantenimiento de equipos"
            "CONTROL_ACCESO" -> "Instalación de control de acceso"
            "CABLEADO_ESTRUCTURADO", "REDES_WIFI" -> "Instalación de infraestructura de red"
            else -> "Implementación de soluciones"
        }
        return "$que ${cliente.trim()}"
    }

    /** Lo primero que falta, en el orden de la hoja; `null` = se puede crear. */
    fun falta(b: Borrador): String? = when {
        b.cliente == null -> "Elige el cliente."
        b.tipo.isEmpty() -> "Elige el tipo de proyecto."
        !nombreValido(b.titulo, b.cliente.nombre) -> "En el nombre di qué se hace y dónde: al menos 3 palabras, no solo el cliente."
        b.inicio.isEmpty() -> "Pon cuándo empieza."
        b.fin.isEmpty() -> "Pon cuándo termina."
        b.fin < b.inicio -> "El fin no puede ser antes del inicio."
        b.responsable == null -> "Elige quién lo lleva."
        b.tipo == "OTRO" && b.descripcion.isBlank() -> "Describe el trabajo o elige otro tipo."
        else -> null
    }

    /** Alta rápida desde «Nueva actividad»: solo nombre y cliente; lo demás se completa en Proyectos. */
    fun faltaRapido(titulo: String, cliente: Cliente?): String? = when {
        titulo.trim().length < 3 -> "Ponle nombre al proyecto."
        cliente == null -> "Elige el cliente."
        else -> null
    }

    fun cuerpo(b: Borrador, clienteServicioId: Long): Map<String, Any?> = buildMap {
        put("title", b.titulo.trim())
        put("clientId", clienteServicioId)
        put("responsableId", b.responsable)
        put("projectType", b.tipo)
        put("startDate", b.inicio)
        put("endDate", b.fin)
        b.descripcion.trim().takeIf { it.isNotEmpty() }?.let { put("description", it) }
        b.sitios.trim().toIntOrNull()?.takeIf { it >= 0 }?.let { put("siteCount", it) }
        b.cotizacion?.let {
            put("cotizacionId", it)
            put("importarAlcanceDeCotizacion", true)
        }
    }

    fun filtrar(clientes: List<Cliente>, consulta: String): List<Cliente> {
        val q = sinAcentos(consulta)
        if (q.isEmpty()) return clientes
        return clientes.filter { q in sinAcentos(it.nombre) || q in sinAcentos(it.razonSocial.orEmpty()) }
    }

    /** «Dar de alta «X»»: solo con un nombre que todavía no está en la lista. */
    fun nombreDeAlta(clientes: List<Cliente>, consulta: String): String? =
        consulta.trim().takeIf { t -> t.length >= 2 && clientes.none { sinAcentos(it.nombre) == sinAcentos(t) } }

    /** ¿Esta cotización es de ese cliente? Se compara por nombre, como la web. */
    fun esDelCliente(cliente: Cliente, vararg nombres: String?): Boolean {
        val c = sinAcentos(cliente.nombre)
        return c.isNotEmpty() && nombres.any { c in sinAcentos(it.orEmpty()) }
    }
}
