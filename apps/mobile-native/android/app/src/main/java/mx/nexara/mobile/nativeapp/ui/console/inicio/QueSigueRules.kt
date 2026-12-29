package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.SugerenciaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule

/** Lo que decide «¿Qué sigue?» en el teléfono. Espejo: `QueSigueRules.swift`. Las sugerencias vienen de la API. */
object QueSigueRules {
    const val LARGO_PENDIENTE = 200

    enum class Boton { EMPEZAR, ABRIR_ACTIVIDAD, ABRIR_ACTIVIDADES, ABRIR_MODULO, NINGUNO }

    private val RUTA_ACTIVIDAD = Regex("^/erp/actividades/(\\d+)")

    /** Solo cuando no trae nada corriendo: con el reloj andando, estorba. A dirección no le aplica. */
    fun mostrar(esDireccion: Boolean, algoCorriendo: Boolean): Boolean = !esDireccion && !algoCorriendo

    fun actividadDe(href: String?): Long? = href?.let { RUTA_ACTIVIDAD.find(it)?.groupValues?.get(1)?.toLongOrNull() }

    /** El módulo del teléfono que abre la liga («/erp/vehiculos»); una pantalla más adentro que solo está en la web, no. */
    fun moduloDe(href: String?, modulos: List<CoreExtraModule>): CoreExtraModule? = modulos.firstOrNull { it.webPath == href }

    /** Lo que ya debe la persona (recoger su vehículo, comprobar su viático, lo que espera a su puesto), no una idea para llenar el rato. */
    fun esSuya(s: SugerenciaDto): Boolean = s.tipo == "viatico" || s.tipo == "vehiculo" || s.tipo == "puesto"

    /** Todo lo que ya es suyo: además, su actividad abierta y lo que anotó en sus pendientes. */
    fun esTrabajoSuyo(s: SugerenciaDto): Boolean = esSuya(s) || s.tipo == "abierta" || s.tipo == "pendiente"

    /** La evidencia de su equipo ya sale en «Te toca decidir», en esta misma pantalla: aquí se repetía con otro botón. */
    fun saleArriba(s: SugerenciaDto): Boolean = s.tipo == "revisar"

    /** Lo de Mesa contable y Obra vive en la web: en el teléfono se lee, sin botón que no lleve a ningún lado. */
    fun botonDe(s: SugerenciaDto, modulos: List<CoreExtraModule> = emptyList()): Boton = when {
        s.accion == "empezar" -> Boton.EMPEZAR
        actividadDe(s.href) != null -> Boton.ABRIR_ACTIVIDAD
        s.href?.startsWith("/erp/pizarra") == true -> Boton.ABRIR_ACTIVIDADES
        moduloDe(s.href, modulos) != null -> Boton.ABRIR_MODULO
        else -> Boton.NINGUNO
    }

    fun pendienteValido(texto: String): Boolean = texto.trim().length in 1..LARGO_PENDIENTE
}
