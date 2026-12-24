package mx.nexara.mobile.nativeapp.ui.console.activities

/**
 * El cliente de «Nueva actividad» (servicio y comercial). Gemelo de `ClienteActividadReglas.swift`.
 *
 * Un cliente llega de tres formas: ya en operación (`servicioId`, lo que guarda la actividad), dado de alta pero todavía
 * sin activar (`padronId`: se activa al guardar) o cliente final para quien no ve el padrón (`finalId`).
 */
object ClienteActividadRules {
    data class Opcion(
        val nombre: String,
        val servicioId: Long? = null,
        val padronId: Long? = null,
        val finalId: Long? = null,
    ) {
        /** Con qué se reconoce la elegida: dos clientes pueden llamarse igual. */
        val clave: String get() = when {
            servicioId != null -> "s$servicioId"
            finalId != null -> "f$finalId"
            else -> "p$padronId"
        }
        val hayQueActivar: Boolean get() = servicioId == null && finalId == null && padronId != null
    }

    /** Sin repetidos (un cliente puede venir en dos secciones) y por nombre. */
    fun ordenar(opciones: List<Opcion>): List<Opcion> =
        opciones.filter { it.nombre.isNotBlank() }.distinctBy { it.clave }.sortedBy { it.nombre.trim().lowercase() }

    fun elegida(opciones: List<Opcion>, clave: String?, servicioId: Long?): Opcion? =
        opciones.firstOrNull { it.clave == clave } ?: servicioId?.let { id -> opciones.firstOrNull { it.servicioId == id } }

    /** Qué falta para guardar; null = nada. Un traslado puede ir sin cliente: ahí decide su propia pregunta. */
    fun falta(pideCliente: Boolean, conProyecto: Boolean, esTraslado: Boolean, elegida: Opcion?, hayOpciones: Boolean): String? =
        if (pideCliente && !conProyecto && !esTraslado && hayOpciones && elegida == null) "Elige el cliente" else null

    fun sinOpciones(error: String?): String = error ?: "Todavía no hay clientes de esta sección. Pídele a tu encargado que lo dé de alta."
}
