package mx.nexara.mobile.nativeapp.data.api

import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/*
 * Historial de un registro (actividad, cotización, proyecto, vehículo…): quién cambió qué,
 * con su antes y su después, más las notas del equipo.
 *
 * Espejo de `apps/api/src/common/expediente` y de la web.
 *
 * | Qué              | Endpoint                                  |
 * |------------------|-------------------------------------------|
 * | Leer             | `GET  expediente/:tipo/:id?limite=100`    |
 * | Agregar una nota | `POST expediente/:tipo/:id/notas`         |
 *
 * `:tipo` es la clave canónica del registro: `Activity`, `Cotizacion`, `OperationalProject`…
 *
 * Todo campo es opcional a propósito (como el resto de los DTO de la app): un campo nuevo
 * que la API agregue se ignora, y uno que falte no tumba la pantalla. Las respuestas de error
 * son 404 (no existe o no lo puede ver; la lista roja sin ser administrador da 403),
 * 400 (el tipo no tiene historial), 403 en notas (no puede comentar) y 429 en notas
 * (más de 20 por minuto).
 */
interface ExpedienteApi {

    /** De la entrada más reciente a la más vieja. */
    @GET("expediente/{tipo}/{id}")
    suspend fun historial(
        @Path("tipo") tipo: String,
        @Path("id") registroId: Long,
        @Query("limite") limite: Int,
    ): ExpedienteHistorialDto

    /**
     * 201 con la entrada creada (clase `comentario`).
     *
     * Devuelve [Response] y no la entrada a secas porque, sin señal, la cola sin conexión de la
     * app contesta un 202 con `{"queued":true}` y la cabecera `X-Nexara-Offline: queued`: la nota
     * quedó guardada en el teléfono, todavía no en el servidor. Quien llama distingue las dos
     * respuestas por la cabecera.
     *
     * [clave] va como `Idempotency-Key` y es **la misma** en el primer envío, en cada repetición de
     * esa nota y en cada reenvío de la cola (se guarda con la nota en el teléfono). Contrato con el
     * servidor: si la misma persona manda la misma clave para el mismo registro, el servidor no
     * guarda otra nota; contesta la ya guardada, con el mismo cuerpo y el mismo código de éxito.
     * Por eso un corte a media petición se puede repetir o guardar para después sin riesgo de
     * duplicar. Sin la cabecera, el servidor solo junta notas iguales dentro de 30 segundos.
     */
    @POST("expediente/{tipo}/{id}/notas")
    suspend fun agregarNota(
        @Path("tipo") tipo: String,
        @Path("id") registroId: Long,
        @Header("Idempotency-Key") clave: String,
        @Body body: NotaExpedienteRequest,
    ): Response<ExpedienteEntradaDto>
}

/** Cuerpo de una nota: de 1 a 500 caracteres ya recortados. */
data class NotaExpedienteRequest(val nota: String)

data class ExpedienteHistorialDto(
    /** Clave canónica del tipo: `Activity`, `Cotizacion`, `OperationalProject`, `VehicleAsset`… */
    val tipo: String? = null,
    val registroId: Long? = null,
    /** Si quien consulta puede agregar una nota. */
    val puedeComentar: Boolean? = null,
    val entradas: List<ExpedienteEntradaDto>? = null,
)

data class ExpedienteEntradaDto(
    val id: Long? = null,
    /** ISO 8601 en UTC. */
    val at: String? = null,
    /** `cambio` · `alta` · `comentario` · `sistema` (puede llegar uno nuevo). */
    val clase: String? = null,
    /** `web` · `app` · `regla` · `ia` · `sistema` (puede llegar uno nuevo). */
    val origen: String? = null,
    /** `null` = lo hizo el sistema («Nexara»). */
    val autor: ExpedienteAutorDto? = null,
    /** La frase ya armada, sin el nombre de quien lo hizo: «cambió la entrega», «comentó». */
    val titulo: String? = null,
    val campos: List<ExpedienteCampoDto>? = null,
    /** Texto del comentario o explicación del sistema. */
    val nota: String? = null,
    /** Regla o función automática que lo hizo («R7»), si aplica. */
    val motor: String? = null,
)

data class ExpedienteAutorDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** Un dato que cambió; los textos ya vienen listos para mostrar (fechas en español, nombres en vez de ids). */
data class ExpedienteCampoDto(
    val campo: String? = null,
    val etiqueta: String? = null,
    val antes: String? = null,
    val despues: String? = null,
)
