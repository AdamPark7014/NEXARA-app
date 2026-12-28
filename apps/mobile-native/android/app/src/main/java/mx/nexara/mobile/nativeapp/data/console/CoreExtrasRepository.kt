package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CoreExtrasApi
import mx.nexara.mobile.nativeapp.data.api.DecidirExtraBody
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.CambiarEstadoProyectoRequest
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoExpedienteDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPlaneacionDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto

/**
 * Lectura de los tres módulos de consulta de «Más»: KPIs del equipo, proyectos
 * y almacén. (El organigrama está en `PersonalRepository`.)
 *
 * Son de solo lectura a propósito: lo que mueve inventario desde el teléfono (el escáner) vive en
 * `EscaneoRepository`. Lo que la app no hace, lo dice la pantalla; no hay ningún
 * botón que eche al navegador.
 */
class CoreExtrasRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: CoreExtrasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(CoreExtrasApi::class.java)

    suspend fun kpisEquipo(desde: String, hasta: String): KpisEquipoDto =
        withContext(Dispatchers.IO) { api.kpisEquipo(desde, hasta) }

    suspend fun decidirHorasExtra(userId: Long, fecha: String, minutos: Int, aprobar: Boolean) = withContext(Dispatchers.IO) {
        api.decidirHorasExtra(DecidirExtraBody(userId, fecha, minutos, if (aprobar) "APROBADO" else "RECHAZADO"))
    }

    suspend fun proyectos(): List<ProyectoResumenDto> =
        withContext(Dispatchers.IO) { api.proyectos() }

    suspend fun proyectosArchivo(): List<ProyectoResumenDto> = withContext(Dispatchers.IO) { api.proyectosArchivo() }

    suspend fun reactivarProyecto(id: Long, fin: String?) = withContext(Dispatchers.IO) {
        api.reactivarProyecto(id, if (fin.isNullOrBlank()) emptyMap() else mapOf("fin" to fin)).close()
    }

    suspend fun situacionClientes(): List<mx.nexara.mobile.nativeapp.data.api.SituacionClienteDto> =
        withContext(Dispatchers.IO) { api.situacionClientes() }

    suspend fun proyecto(id: Long): ProyectoDetalleDto =
        withContext(Dispatchers.IO) { api.proyecto(id) }

    suspend fun planeacionProyecto(id: Long): ProyectoPlaneacionDto =
        withContext(Dispatchers.IO) { api.planeacionProyecto(id) }

    suspend fun guardarPlaneacion(id: Long, body: mx.nexara.mobile.nativeapp.data.api.GuardarPlaneacionRequest): ProyectoPlaneacionDto =
        withContext(Dispatchers.IO) { api.guardarPlaneacion(id, body) }

    suspend fun guardarReparto(id: Long, body: mx.nexara.mobile.nativeapp.data.api.GuardarRepartoRequest): ProyectoPlaneacionDto =
        withContext(Dispatchers.IO) { api.guardarReparto(id, body) }

    suspend fun expedienteProyecto(id: Long): ProyectoExpedienteDto =
        withContext(Dispatchers.IO) { api.expedienteProyecto(id) }

    suspend fun indicacionesDePaso(id: Long, paso: String, nota: String?): mx.nexara.mobile.nativeapp.data.api.IndicacionesDePasoDto =
        withContext(Dispatchers.IO) { api.indicacionesDePaso(id, paso, mx.nexara.mobile.nativeapp.data.api.NotaDePasoBody(nota?.trim()?.ifBlank { null })) }

    /** Crea la actividad del paso y suma a los demás como técnicos (como la web). Devuelve el id de la actividad. */
    suspend fun asignarPaso(
        id: Long,
        body: mx.nexara.mobile.nativeapp.data.api.CrearActividadDeProyectoBody,
        vanTambien: List<Long>,
    ): Long = withContext(Dispatchers.IO) {
        val creada = api.crearActividadDeProyecto(id, body)
        vanTambien.filter { it != body.responsableId }.distinct().forEach { u ->
            api.sumarAlEquipo(creada.id, mx.nexara.mobile.nativeapp.data.api.AddTeamMemberRequest(userId = u, rol = "TECNICO")).close()
        }
        creada.id
    }

    suspend fun costosProyecto(id: Long): mx.nexara.mobile.nativeapp.data.api.CostosProyectoDto =
        withContext(Dispatchers.IO) { api.costosProyecto(id) }

    suspend fun cambiarEstadoProyecto(
        id: Long,
        estado: String,
        motivo: String?,
        fechaDeEntrega: String? = null,
    ): ProyectoDetalleDto =
        withContext(Dispatchers.IO) {
            api.cambiarEstadoProyecto(
                id,
                CambiarEstadoProyectoRequest(estado, motivo?.trim()?.takeIf { it.isNotEmpty() }, fechaDeEntrega),
            )
        }

    /** Con [productId], solo los de ese producto. */
    suspend fun movimientosDeAlmacen(productId: Long? = null): List<MovimientoStockDto> =
        withContext(Dispatchers.IO) { api.movimientosDeAlmacen(productId) }

    /** Solo nivel alto; el 403 del servidor sube tal cual. */
    suspend fun borrarArticulo(productId: Long): mx.nexara.mobile.nativeapp.data.api.ArticuloBorradoDto =
        withContext(Dispatchers.IO) { api.borrarArticulo(productId) }

    suspend fun cambiarMinimo(nivelId: Long, minimo: Double) = withContext(Dispatchers.IO) {
        api.cambiarMinimo(nivelId, mx.nexara.mobile.nativeapp.data.api.MinimoStockBody(minimo, minimo)).close()
    }

    /** Existencias y alertas de mínimo. */
    data class Almacen(
        val niveles: List<StockLevelDto>,
        val bajoMinimo: List<StockLevelDto>,
    )

    /**
     * Las dos consultas de almacén van en paralelo. Si `alerts/low-stock`
     * falla pero las existencias llegan, la pantalla se pinta igual: el bajo
     * mínimo se deduce de los propios niveles (misma regla que el servidor,
     * `cantidad <= punto de reorden` con punto > 0). Al revés no: sin
     * existencias no hay nada que enseñar y el error sube.
     */
    suspend fun almacen(): Almacen = coroutineScope {
        val nivelesTask = async(Dispatchers.IO) { api.stockLevels() }
        val alertasTask = async(Dispatchers.IO) { runCatching { api.lowStock() } }
        val niveles = nivelesTask.await()
        val bajoMinimo = alertasTask.await().getOrNull()
            ?: niveles.filter { mx.nexara.mobile.nativeapp.ui.console.more.AlmacenRules.bajoMinimo(it) }
        Almacen(niveles = niveles, bajoMinimo = bajoMinimo)
    }
}
