package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DevolverPlanRequest
import mx.nexara.mobile.nativeapp.data.api.EntregarCierreRequest
import mx.nexara.mobile.nativeapp.data.api.EnviarPlanRequest
import mx.nexara.mobile.nativeapp.data.api.GuardarRenglonRequest
import mx.nexara.mobile.nativeapp.data.api.MoverRequest
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.ProgramarRenglonRequest
import mx.nexara.mobile.nativeapp.data.api.RecordarPlanRequest
import mx.nexara.mobile.nativeapp.data.api.SepararTextoRequest
import mx.nexara.mobile.nativeapp.data.api.SupervisionApi

/**
 * Supervisión. Leer usa la caché sin señal; mandar, programar, devolver o entregar **no se encola**: el servidor puede
 * negarlo y la persona tiene que saberlo en el momento. El plan que se está armando se guarda en el teléfono, por cuenta
 * y por día, para que una llamada o una app cerrada no lo borren.
 */
class SupervisionRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val prefs = context.applicationContext.getSharedPreferences("nexara_supervision", Context.MODE_PRIVATE)

    private val json = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        .adapter<List<PlanRenglonDto>>(Types.newParameterizedType(List::class.java, PlanRenglonDto::class.java))

    private fun api(sinSenal: Boolean): SupervisionApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = sinSenal,
    ).create(SupervisionApi::class.java)

    private val lectura = api(sinSenal = true)
    private val escritura = api(sinSenal = false)

    suspend fun planes(fecha: String?) = withContext(Dispatchers.IO) { lectura.planes(fecha) }

    suspend fun equipo(fecha: String) = withContext(Dispatchers.IO) { lectura.equipo(fecha) }

    suspend fun cierre(fecha: String) = withContext(Dispatchers.IO) { lectura.cierre(fecha) }

    suspend fun enviarPlan(fecha: String, renglones: List<PlanRenglonDto>, autorId: Long?) =
        withContext(Dispatchers.IO) { escritura.enviarPlan(EnviarPlanRequest(fecha, renglones, autorId)) }

    suspend fun separar(texto: String, autorId: Long?) = withContext(Dispatchers.IO) { escritura.separar(SepararTextoRequest(texto, autorId)) }

    suspend fun recordar(autorId: Long, fecha: String) = withContext(Dispatchers.IO) { escritura.recordar(RecordarPlanRequest(autorId, fecha)) }

    suspend fun guardarRenglon(planId: Long, r: PlanRenglonDto) =
        withContext(Dispatchers.IO) { escritura.guardarRenglon(planId, GuardarRenglonRequest(r)).close() }

    suspend fun quitarRenglon(planId: Long, renglonId: String) = withContext(Dispatchers.IO) { escritura.quitarRenglon(planId, renglonId).close() }

    suspend fun mover(planId: Long, renglonId: String, si: Boolean) =
        withContext(Dispatchers.IO) { escritura.mover(planId, renglonId, MoverRequest(si)).close() }

    suspend fun retomar(planId: Long) = withContext(Dispatchers.IO) { escritura.retomar(planId).close() }

    suspend fun programarRenglon(planId: Long, renglonId: String) =
        withContext(Dispatchers.IO) { escritura.programarRenglon(planId, ProgramarRenglonRequest(renglonId)) }

    suspend fun programarTodo(planId: Long) =
        withContext(Dispatchers.IO) { escritura.programarTodo(planId).resultados.orEmpty() }

    suspend fun devolver(planId: Long, nota: String?) =
        withContext(Dispatchers.IO) { escritura.devolver(planId, DevolverPlanRequest(nota)) }

    suspend fun entregarCierre(fecha: String, comentario: String?) =
        withContext(Dispatchers.IO) { escritura.entregarCierre(EntregarCierreRequest(fecha, comentario)) }

    // ── Borrador del plan ────────────────────────────────────────────────────

    suspend fun borrador(cuenta: Long, fecha: String): List<PlanRenglonDto>? = withContext(Dispatchers.IO) {
        prefs.getString(clave(cuenta, fecha), null)?.let { runCatching { json.fromJson(it) }.getOrNull() }
    }

    /** null = ya no hay borrador. Los de días que ya pasaron se borran aquí mismo. */
    suspend fun guardarBorrador(cuenta: Long, fecha: String, renglones: List<PlanRenglonDto>?, hoy: String) = withContext(Dispatchers.IO) {
        val editor = prefs.edit()
        prefs.all.keys.filter { it.takeLast(10) < hoy }.forEach { editor.remove(it) }
        if (renglones == null) editor.remove(clave(cuenta, fecha)) else editor.putString(clave(cuenta, fecha), json.toJson(renglones))
        editor.apply()
    }

    private fun clave(cuenta: Long, fecha: String) = "plan-$cuenta-$fecha"
}
