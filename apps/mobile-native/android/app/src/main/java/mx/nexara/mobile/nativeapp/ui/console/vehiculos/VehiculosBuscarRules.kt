package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules

/**
 * Buscar una unidad en la flotilla (Adam: «buscador en Vehículos»). Por nombre, placas, quién la trae o su estado: «hilux», «PUE-12»,
 * «Luis». Con pocas unidades la lista cabe en una pantalla y el buscador sobra; desde [MINIMO_PARA_BUSCAR] aparece la lupa. Reglas puras
 * (`VehiculosBuscarRulesTest`); el mismo criterio de [BuscarRules] que Actividades, Viáticos y Aprobaciones.
 */
object VehiculosBuscarRules {
    /** Desde cuántas unidades se ofrece la lupa. */
    const val MINIMO_PARA_BUSCAR = 5

    fun ofreceBuscar(unidades: Int): Boolean = unidades >= MINIMO_PARA_BUSCAR

    fun camposBusqueda(v: VehiculoFlotaDto): List<String?> =
        listOf(v.nombre, v.placas, v.conductor?.nombre, v.estatus, v.gpsProveedor)

    fun buscar(lista: List<VehiculoFlotaDto>, consulta: String): List<VehiculoFlotaDto> =
        BuscarRules.filtrar(lista, consulta, ::camposBusqueda)
}
