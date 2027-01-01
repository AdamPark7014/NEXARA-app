package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Streaming

/**
 * Cotizaciones de Core en el teléfono — espejo de `apps/api/src/cotizaciones`:
 *
 * | Pantalla            | Endpoint                          |
 * |---------------------|-----------------------------------|
 * | Lista               | `GET cotizaciones/core?search=`   |
 * | Detalle             | `GET cotizaciones/core/:id`       |
 * | PDF de la propuesta | `GET cotizaciones/:id/pdf`        |
 * | «Ya la envié»       | `POST cotizaciones/:id/marcar-enviada` |
 * | «La ganamos»        | `POST cotizaciones/:id/ganar`     |
 * | «La perdimos» y descartar | `POST cotizaciones/:id/rechazar` |
 * | Aprobar (chat)      | `POST cotizaciones/:id/aprobar`   |
 *
 * Se usan **las rutas de Core** (`/core`) y no `GET cotizaciones`, porque son
 * las que el servidor ya devuelve presentadas: estado y segmento en español,
 * partidas agrupadas en Equipos / Materiales / Mano de obra y la cadena de
 * quienes intervinieron. Traducir eso en el cliente sería tener dos verdades.
 *
 * Todas piden el permiso `cotizaciones.access` (el PDF admite además
 * `sales.view` y `panel.ventas`), así que un 403 es una respuesta legítima: se
 * enseña el mensaje del servidor, que es quien decide.
 *
 * Reglas de los DTO, iguales que en el resto del árbol: **todo anulable con
 * valor por omisión**, para que un campo que el servidor deje de mandar no
 * tumbe la pantalla. Los `Decimal` de Prisma viajan unas veces como número
 * (`listaCore` hace `Number(...)`) y otras como texto (`detalleCore` reexpone la
 * fila tal cual), así que **todo importe se declara `String?`**: el adaptador de
 * Moshi sabe leer un número como texto, y nunca al revés. Quien necesita el
 * número llama a `CotizacionesRules`.
 */
interface CotizacionesApi {

    /** Lista de Core: folio, cliente, monto, estado y quién intervino. */
    @GET("cotizaciones/core")
    suspend fun lista(@Query("search") search: String? = null): List<CotizacionResumenDto>

    /**
     * Todas las vivas, cada una con su `seccion` (Adam, 30-12-2026: «en cada destino deben venir las propias y en el
     * módulo de puras cotizaciones es de todas divididas»). `core` solo trae las que aún no tienen destino.
     */
    @GET("cotizaciones/todas")
    suspend fun todas(@Query("search") search: String? = null): List<CotizacionResumenDto>

    /** Cambia de qué sección es (`PROYECTO` · `SERVICIO` · `OPERATIVO`), sin mandarla a ningún lado. */
    @POST("cotizaciones/{id}/area")
    suspend fun cambiarArea(@Path("id") id: Long, @Body body: AreaCotizacionBody): ResponseBody

    /** El archivo: lo vencido, fuera de la lista (Adam, 18-12-2026). Misma fila que la lista. */
    @GET("cotizaciones/archivo")
    suspend fun archivo(): List<CotizacionResumenDto>

    /** La regresa a la lista: la vencida vuelve a borrador con vigencia nueva. */
    @POST("cotizaciones/{id}/reactivar")
    suspend fun reactivar(@Path("id") id: Long, @Body body: Map<String, String> = emptyMap()): ResponseBody

    /** Detalle de Core: el mismo que lee el editor de la web, ya presentado. */
    @GET("cotizaciones/core/{id}")
    suspend fun detalle(@Path("id") id: Long): CotizacionDetalleDto

    /**
     * PDF de la propuesta tal como lo recibe el cliente.
     *
     * `@Streaming` para no cargar el documento entero en memoria antes de
     * tiempo: quien lo pide lo escribe a un archivo de caché y lo abre con el
     * visor del teléfono.
     */
    @Streaming
    @GET("cotizaciones/{id}/pdf")
    suspend fun pdf(@Path("id") id: Long): ResponseBody

    /** PDF interno: costo, markup y precio. La API responde 403 si el rol no ve costos. */
    @Streaming
    @GET("cotizaciones/{id}/pdf/internal")
    suspend fun pdfInterno(@Path("id") id: Long): ResponseBody

    /** El PDF salió por fuera: arranca el seguimiento y el aviso de por vencer. No manda correo. */
    @POST("cotizaciones/{id}/marcar-enviada")
    suspend fun marcarEnviada(@Path("id") id: Long, @Body body: MarcarEnviadaBody): ResponseBody

    /**
     * «Mandar a…» (punto 8.2): proyecto, cliente de servicio o cliente final. Con la regla
     * `cotizaciones.exigir_destino` el servidor no la deja salir ni aprobarse sin esto.
     */
    @POST("cotizaciones/{id}/destino")
    suspend fun mandarA(@Path("id") id: Long, @Body body: MandarCotizacionBody): ResponseBody

    /** Proyectos y clientes finales para «Mandar a…» (`GET documentos/opciones`, el mismo que usa la web). */
    @GET("documentos/opciones")
    suspend fun opcionesDocumento(): OpcionesDocumentoDto

    /** Clientes de servicio (`GET servicios/opciones`); si el módulo no está, la web solo apaga la opción. */
    @GET("servicios/opciones")
    suspend fun opcionesServicio(): OpcionesServicioCotizacionDto

    /** Sin cuerpo. Una aprobada ya no se reabre. */
    @POST("cotizaciones/{id}/aprobar")
    suspend fun aprobar(@Path("id") id: Long): ResponseBody

    /** «La ganamos», como la web: la deja ganada y crea su proyecto con las partidas como alcance. */
    @POST("cotizaciones/{id}/ganar")
    suspend fun ganar(@Path("id") id: Long, @Body body: GanarCotizacionBody): CotizacionGanadaDto

    /** «La perdimos» de una enviada y «Descartar» de un borrador: el motivo pide al menos 5 letras. */
    @POST("cotizaciones/{id}/rechazar")
    suspend fun rechazar(@Path("id") id: Long, @Body body: RechazarCotizacionBody): ResponseBody

    /** Deja constancia de quién la revisó, sin cambiar el estado. */
    @POST("cotizaciones/{id}/revisar")
    suspend fun revisar(@Path("id") id: Long): ResponseBody

    /** A quién se la puedes pasar: solo quienes pueden cotizar, sin ti. */
    @GET("cotizaciones/companeros")
    suspend fun companeros(): List<CotizacionCompaneroDto>

    /** La cotización sigue siendo de quien la hizo (el folio no cambia); a la otra persona le llega el aviso. */
    @POST("cotizaciones/{id}/asignar")
    suspend fun asignar(@Path("id") id: Long, @Body body: PasarCotizacionBody): ResponseBody

    /** Una perdida o vencida vuelve a borrador; el servidor guarda la versión que vio el cliente. */
    @PUT("cotizaciones/{id}")
    suspend fun cambiarEstado(@Path("id") id: Long, @Body body: EstadoCotizacionBody): ResponseBody

    // ── Textos de la propuesta, plantillas y versiones ──────────────────────

    /** «Redactar con IA»: propone los textos con las partidas del borrador; no guarda nada. */
    @POST("cotizaciones/redactar")
    suspend fun redactar(@Body body: RedactarCotizacionBody): CotizacionRedactadaDto

    @GET("cotizaciones/plantillas-guardadas")
    suspend fun plantillas(): List<PlantillaCotizacionDto>

    @GET("cotizaciones/plantillas-guardadas/{id}")
    suspend fun plantilla(@Path("id") id: Long): PlantillaCompletaDto

    /** De una cotización ya guardada, sin su cliente ni su folio. */
    @POST("cotizaciones/plantillas-guardadas")
    suspend fun guardarPlantilla(@Body body: GuardarPlantillaBody): ResponseBody

    /** La quita de la lista de toda la empresa; las cotizaciones hechas con ella no cambian. */
    @POST("cotizaciones/plantillas-guardadas/{id}/archivar")
    suspend fun archivarPlantilla(@Path("id") id: Long, @Body body: Map<String, String> = emptyMap()): ResponseBody

    /** Cada edición sobre una enviada deja una. */
    @GET("cotizaciones/{id}/versiones")
    suspend fun versiones(@Path("id") id: Long): List<CotizacionVersionDto>

    // ── Planos y anexos, paquetes y folio ───────────────────────────────────

    /** Sube un plano o anexo propio (imagen o PDF). Una que ya salió contesta 400. */
    @Multipart
    @POST("cotizaciones/{id}/planos")
    suspend fun subirPlano(@Path("id") id: Long, @Part file: MultipartBody.Part, @Part("nombre") nombre: RequestBody): ResponseBody

    @POST("cotizaciones/{id}/planos/quitar")
    suspend fun quitarPlano(@Path("id") id: Long, @Body body: QuitarPlanoBody): ResponseBody

    /** Solo reordena y renombra los que ya están. */
    @PUT("cotizaciones/{id}")
    suspend fun ordenarPlanos(@Path("id") id: Long, @Body body: OrdenarPlanosBody): ResponseBody

    @GET("cotizaciones/paquetes")
    suspend fun paquetes(): List<PaqueteCotizacionDto>

    /** Pone las partidas de N paquetes; si ya estaba, las reemplaza con la cantidad nueva. */
    @POST("cotizaciones/{id}/paquetes")
    suspend fun agregarPaquete(@Path("id") id: Long, @Body body: AgregarPaqueteBody): ResponseBody

    /** Partidas que hoy cuestan distinto en CT, por su id. Las que no cambiaron no vienen. */
    @GET("cotizaciones/{id}/costos-de-hoy")
    suspend fun costosDeHoy(@Path("id") id: Long): Map<String, CostoDeHoyDto>

    /** Le da folio con nomenclatura a un borrador viejo; el anterior queda en sus versiones. */
    @POST("cotizaciones/{id}/refoliar")
    suspend fun refoliar(@Path("id") id: Long, @Body body: Map<String, String> = emptyMap()): ResponseBody

    // ── «Nueva cotización» ──────────────────────────────────────────────────

    /** Crea el borrador (folio, totales y vigencia los pone el servidor). Pide `cotizaciones.access`. */
    @POST("cotizaciones")
    suspend fun crear(@Body body: CrearCotizacionBody): CotizacionCreadaDto

    /**
     * Guarda los cambios de una que ya existe: solo viaja lo que cambió. Las partidas llevan su `id` para que el servidor conserve lo que
     * la app no enseña. Editar una que ya salió guarda la versión enviada y la regresa a borrador.
     */
    @PUT("cotizaciones/{id}")
    suspend fun editar(@Path("id") id: Long, @Body body: EditarCotizacionBody): CotizacionCreadaDto

    /** Le manda al cliente el PDF y el enlace para firmarla o rechazarla, y la deja enviada. Si el correo no sale, el estado no cambia. */
    @POST("cotizaciones/{id}/send")
    suspend fun enviarPorCorreo(@Path("id") id: Long, @Body body: EnviarCotizacionBody): ResponseBody

    /** Mis actividades de cotización sin cotización todavía, las iniciadas primero (Adam, 18-12-2026: se cotiza desde la actividad iniciada). */
    @GET("cotizaciones/para-cotizar")
    suspend fun paraCotizar(): List<ActividadParaCotizarDto>

    /** Lo que la empresa ya cotizó con esas letras (`q` de 2 o más): nombre, marca, modelo, unidad y precio de la última vez. */
    @GET("cotizaciones/partidas-frecuentes")
    suspend fun partidasFrecuentes(@Query("q") q: String, @Query("moneda") moneda: String? = null): List<PartidaFrecuenteDto>

    /** A quién se le puede pedir revisión: personal activo de la empresa, sin quien pregunta. */
    @GET("cotizaciones/revisores")
    suspend fun revisores(): List<RevisorDto>

    /** Le pide a dirección que la autorice, sin enviarla. Contesta cómo quedó. */
    @POST("cotizaciones/{id}/pedir-aprobacion")
    suspend fun pedirAprobacion(@Path("id") id: Long): CotizacionAutorizacionDto

    /** Le deja una actividad a esa persona con esta cotización abierta (sin costo ni margen). */
    @POST("cotizaciones/{id}/pedir-apoyo")
    suspend fun pedirApoyo(@Path("id") id: Long, @Body body: PedirApoyoBody): ResponseBody

    /** A quién se le puede dejar una actividad, sin quien pregunta. */
    @GET("users/assignable")
    suspend fun asignables(): List<PersonaAsignableDto>

    /** Suma a esa persona como revisora; la cotización sigue con quien la tiene. */
    @POST("cotizaciones/{id}/pedir-revision")
    suspend fun pedirRevision(@Path("id") id: Long, @Body body: PedirRevisionBody): ResponseBody

    /** El padrón comercial: el mismo que usa el editor de la web (`sector=COMERCIAL`). */
    @GET("ventas/clientes")
    suspend fun clientes(@Query("sector") sector: String): List<CotizacionClienteDto>

    /**
     * Subtotal, IVA, margen, total y anticipo SIN guardar nada (API v2 §3.2): el mismo cálculo que al guardar. Es `POST` pero contesta `200`.
     * Pide `cotizaciones.access`. El cuerpo solo acepta `items`, `marginPercent`, `depositPercent`, `conIva` y `marginMode` (otro campo es 400).
     */
    @POST("cotizaciones/vista-previa")
    suspend fun vistaPrevia(@Body body: VistaPreviaBody): VistaPreviaDto

    /** Con qué abre una cotización nueva (API v2 §3.1): margen, anticipo, vigencia e IVA. La app los manda explícitos al guardar. */
    @GET("cotizaciones/valores-por-omision")
    suspend fun valoresPorOmision(): ValoresPorOmisionDto

    /**
     * «Cotizar con IA» (`POST cotizaciones/interpretar`): de una frase dictada o escrita a una PROPUESTA para revisar (cliente, proyecto y
     * partidas con precio de lo ya cotizado o del mayorista). No guarda nada. Primero lee el código del servidor; la IA solo si no alcanzó.
     */
    @POST("cotizaciones/interpretar")
    suspend fun interpretar(@Body body: InterpretarCotizacionBody): PropuestaCotizacionDto
}

data class InterpretarCotizacionBody(val texto: String, val moneda: String? = null)

/** Respuesta de `cotizaciones/interpretar` (`RespuestaCotizar` de la API). Todo anulable: lo que falte se ignora. */
data class PropuestaCotizacionDto(
    /** `lista` · `codigo` · `ia`: quién la resolvió (las dos primeras no gastan IA). */
    val via: String? = null,
    val cliente: ClientePropuestoDto? = null,
    val proyecto: String? = null,
    /** Margen dicho en la frase («con 30 de margen»); null si no se dijo. */
    val margen: Double? = null,
    val conIva: Boolean? = null,
    val partidas: List<PartidaPropuestaDto>? = null,
    /** Lo que suele ir con esto: se ofrece, no entra solo. */
    val complementos: List<PartidaPropuestaDto>? = null,
    val parecida: CotizacionParecidaDto? = null,
    val avisos: List<String>? = null,
)

data class ClientePropuestoDto(
    val salesClientId: Long? = null,
    val nombre: String? = null,
    /** `alta` = es este · `media` = parece (se pregunta) · `nuevo` = no está en el padrón · `falta` = no lo dijeron. */
    val seguridad: String? = null,
    val parecidos: List<ClienteParecidoDto>? = null,
)

data class ClienteParecidoDto(val id: Long, val nombre: String? = null)

data class PartidaPropuestaDto(
    /** Lo que se pidió, para comparar con lo que se eligió. */
    val pedido: String? = null,
    val cantidad: Double? = null,
    val unidad: String? = null,
    /** `usada` · `paquete` · `formato` · `catalogo` · `libre`. */
    val fuente: String? = null,
    /** `alta` · `media` · `ninguna`. */
    val seguridad: String? = null,
    val name: String? = null,
    val description: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val unitCost: String? = null,
    val unitPrice: String? = null,
    val veces: Int? = null,
)

data class CotizacionParecidaDto(
    val id: Long,
    val folio: String? = null,
    val cliente: String? = null,
    val proyecto: String? = null,
    val enComun: Int? = null,
    val deLineas: Int? = null,
)

/**
 * `GET cotizaciones/valores-por-omision`: `{ marginPercent: 20, marginMode: "ANTES_IVA", depositPercent: 50, validityDays: 15, taxPercent: 16, conIva: true, currency: "MXN" }`.
 * La API no los aplica por su cuenta al guardar; son lo que se SUGIERE al empezar. Una API vieja no manda `marginMode`.
 */
data class ValoresPorOmisionDto(
    val marginPercent: Double? = null,
    val marginMode: String? = null,
    val depositPercent: Int? = null,
    val validityDays: Int? = null,
    val taxPercent: Int? = null,
    val conIva: Boolean? = null,
    val currency: String? = null,
)

/**
 * Cuerpo de `POST cotizaciones/vista-previa`; lo nulo no viaja. `marginPercent` es el margen GENERAL; `marginMode` (`ANTES_IVA` · `DESPUES_IVA`) dice
 * dónde se aplica (sin él, la API usa `ANTES_IVA`).
 */
data class VistaPreviaBody(
    val items: List<VistaPreviaPartidaBody>,
    val marginPercent: Double? = null,
    val depositPercent: Int? = null,
    val conIva: Boolean? = null,
    val marginMode: String? = null,
)

/** De cada partida solo cuentan estos campos (nombre y textos se ignoran); los mismos que viajan al guardar. */
data class VistaPreviaPartidaBody(
    val qty: Int,
    val unitPrice: Double,
    val unitCost: Double? = null,
    val discount: Int = 0,
    val tax: Int,
    val laborHours: Double? = null,
    val laborRate: Double? = null,
    val ieps: Int? = null,
    val retention: Int? = null,
)

/**
 * Respuesta de `POST cotizaciones/vista-previa`. Todo importe es `String?` y se lee con `NuevaCotizacionRules.centavosDe`: la app **no suma
 * ni multiplica** nada, pinta lo que el servidor calculó. `total` es el que se guardaría y es el mismo en los dos modos del margen.
 *
 * `marginMode` dice cómo leer el resto: `ANTES_IVA` → `subtotal`, `discountTotal`, `taxTotal`, `iepsTotal` y `retentionTotal` ya traen el margen y
 * suman al `total` (`marginAmount` es informativo, NO se suma otra vez; `marginSubtotalAmount` es lo que el margen puso en el subtotal);
 * `DESPUES_IVA` → subtotal e IVA van SIN margen y `marginAmount` se suma al final. Una API vieja no manda `marginMode` ni `marginSubtotalAmount`: se lee como `DESPUES_IVA`.
 */
data class VistaPreviaDto(
    val conIva: Boolean? = null,
    val subtotal: String? = null,
    val discountTotal: String? = null,
    val taxTotal: String? = null,
    val iepsTotal: String? = null,
    val retentionTotal: String? = null,
    val baseConImpuestos: String? = null,
    val marginPercent: String? = null,
    val marginAmount: String? = null,
    val total: String? = null,
    val depositPercent: Int? = null,
    val depositAmount: String? = null,
    val balanceAmount: String? = null,
    val items: List<VistaPreviaRenglonDto>? = null,
    /** `ANTES_IVA` · `DESPUES_IVA`; sin el campo (API vieja) se lee como `DESPUES_IVA`. */
    val marginMode: String? = null,
    /** Lo que el margen suma al subtotal antes de impuestos; 0 si el margen va después del IVA. */
    val marginSubtotalAmount: String? = null,
)

data class VistaPreviaRenglonDto(
    val unitPrice: String? = null,
    val lineTotal: String? = null,
)

/** Un cliente del padrón, con lo que la cotización copia (razón social, correo y teléfono de facturación). */
data class CotizacionClienteDto(
    val id: Long,
    val name: String? = null,
    val legalName: String? = null,
    val billingEmail: String? = null,
    val billingPhone: String? = null,
    /** `Activo` · `Inactivo`; sin dato cuenta como activo. */
    val status: String? = null,
) {
    val activo: Boolean get() = !status.orEmpty().trim().equals("Inactivo", ignoreCase = true)
}

/**
 * Una partida que la empresa ya cotizó (`partidas-frecuentes`). Los importes viajan como número; se declaran `String?` y se leen con
 * `NuevaCotizacionRules.centavosDe` (sin pasar por `Double`). Lo demás que manda el servidor (imagen, grupo, costo de hoy en CT) no se declara.
 */
data class PartidaFrecuenteDto(
    val name: String? = null,
    val description: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val unit: String? = null,
    /** Costo interno de la última vez; `null` si el rol no lo ve o no se capturó. */
    val unitCost: String? = null,
    val unitPrice: String? = null,
    /** En cuántas cotizaciones distintas salió. */
    val veces: Int? = null,
)

data class RevisorDto(
    val id: Long,
    val nombre: String? = null,
    val puesto: String? = null,
)

data class PedirRevisionBody(val userId: Long, val nota: String? = null)

/** Lo que contesta `POST cotizaciones`: el id y el folio que emitió el servidor. */
data class CotizacionCreadaDto(
    val id: Long? = null,
    val quoteNumber: String? = null,
    val updatedAt: String? = null,
)

/**
 * Cuerpo de `POST cotizaciones` (`CreateCotizacionDto`). Lo nulo no viaja (Moshi no serializa nulls): la API lo toma como «no mandado».
 * Los valores por omisión salen de `NuevaCotizacionRules`, que copia los de `documentoVacio` de la web.
 */
data class CrearCotizacionBody(
    val segmento: String,
    val salesClientId: Long? = null,
    val clientName: String? = null,
    val clientCompany: String? = null,
    val clientEmail: String? = null,
    val clientPhone: String? = null,
    /** `true` = el nombre no es un cliente del padrón: la API lo guarda como texto y no lo da de alta. */
    val clienteSinAlta: Boolean? = null,
    val trabajo: String? = null,
    val projectName: String? = null,
    val issueDate: String? = null,
    val validUntil: String? = null,
    val depositPercent: Int? = null,
    val marginPercent: Double? = null,
    val conIva: Boolean? = null,
    val currency: String? = null,
    /** `ANTES_IVA` · `DESPUES_IVA`: dónde se aplica el margen general. Sin él, la API usa `ANTES_IVA` en una cotización nueva (una API vieja ni lo conoce). */
    val marginMode: String? = null,
    val items: List<CotizacionPartidaBody>,
    /** La actividad (iniciada) de la que sale la cotización; la API no deja cotizar desde una sin iniciar. */
    val activityId: Long? = null,
    /** Los textos de la propuesta (`TextosCotizacionRules`) y lo que trae una plantilla. */
    val objetivo: String? = null,
    val alcanceBloques: List<Map<String, Any?>>? = null,
    val scope: String? = null,
    val note: String? = null,
    val opciones: Map<String, Any?>? = null,
    /** La sección desde la que se empezó; sin ella, el servidor pone la de quien cotiza. */
    val area: String? = null,
)

/** Cuerpo de `PUT cotizaciones/:id`: lo nulo no viaja y el servidor lo deja como estaba. */
data class EditarCotizacionBody(
    /** El `updatedAt` con que se abrió: si alguien guardó en medio, el servidor avisa en vez de pisar su cambio. */
    val versionEsperada: String? = null,
    /** 0 = quitar la liga con el padrón (solo el nombre escrito). */
    val salesClientId: Long? = null,
    val clientName: String? = null,
    val clientCompany: String? = null,
    val clientEmail: String? = null,
    val clientPhone: String? = null,
    val clienteSinAlta: Boolean? = null,
    val projectName: String? = null,
    val validUntil: String? = null,
    val depositPercent: Int? = null,
    val marginPercent: Double? = null,
    val conIva: Boolean? = null,
    val currency: String? = null,
    val marginMode: String? = null,
    val items: List<CotizacionPartidaBody>? = null,
    val objetivo: String? = null,
    val alcanceBloques: List<Map<String, Any?>>? = null,
    val opciones: Map<String, Any?>? = null,
    /** Los términos reescritos, con su título (`TerminosCotizacionRules.escribir`). */
    val note: String? = null,
)

/** `POST cotizaciones/:id/send`. */
data class EnviarCotizacionBody(val email: String, val cc: List<String>? = null, val message: String? = null)

/** Una de mis actividades de cotización (`GET cotizaciones/para-cotizar`). */
data class ActividadParaCotizarDto(
    val id: Long = 0,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val iniciada: Boolean = false,
)

/** Una partida de `CotizacionItemDto`: `qty`, `discount` y `tax` son enteros; `unitPrice` y `unitCost`, números. */
data class CotizacionPartidaBody(
    val name: String,
    val description: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val unit: String? = null,
    val qty: Int,
    val unitPrice: Double,
    val unitCost: Double? = null,
    val discount: Int,
    val tax: Int,
    /** Solo al editar: la partida que ya estaba (el servidor conserva lo que no venga). */
    val id: Long? = null,
    val laborHours: Double? = null,
    val laborRate: Double? = null,
    val ieps: Int? = null,
    val retention: Int? = null,
    /** Solo de una plantilla: en qué grupo va y su foto. */
    val grupo: String? = null,
    val imagenUrl: String? = null,
)

/** Una partida para «Redactar con IA» (`PartidaParaRedactarDto`). */
data class PartidaRedactarBody(
    val name: String,
    val description: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val unit: String? = null,
    val grupo: String? = null,
    val qty: Int,
    val unitPrice: Double,
    val laborHours: Double? = null,
    val laborRate: Double? = null,
)

data class RedactarCotizacionBody(val partidas: List<PartidaRedactarBody>, val segmento: String? = null, val indicacion: String? = null)

/** `via`: `ia` · `general` (la IA no respondió y son los textos de siempre). */
data class CotizacionRedactadaDto(
    val via: String? = null,
    val proyecto: String? = null,
    val objetivo: ObjetivoRedactadoDto? = null,
    val bloques: List<Map<String, Any?>>? = null,
)

data class ObjetivoRedactadoDto(val intro: String? = null, val beneficios: List<String>? = null, val cierre: String? = null)

/** Una fila de `GET cotizaciones/plantillas-guardadas`. */
data class PlantillaCotizacionDto(
    val id: Long = 0,
    val nombre: String? = null,
    val conPartidas: Boolean? = null,
    val partidas: Int? = null,
    val projectName: String? = null,
    /** `MXN` · `USD`; null si la API todavía no lo manda. */
    val currency: String? = null,
)

data class PlantillaCompletaDto(val id: Long = 0, val nombre: String? = null, val contenido: PlantillaContenidoDto? = null)

data class PlantillaContenidoDto(
    val segmento: String? = null,
    val projectName: String? = null,
    val scope: String? = null,
    val objetivo: String? = null,
    val alcanceBloques: List<Map<String, Any?>>? = null,
    val note: String? = null,
    val depositPercent: Double? = null,
    val currency: String? = null,
    val opciones: Map<String, Any?>? = null,
    val items: List<PlantillaPartidaDto>? = null,
)

data class PlantillaPartidaDto(
    val name: String? = null,
    val description: String? = null,
    val unit: String? = null,
    val qty: Double? = null,
    val unitPrice: Double? = null,
    val discount: Double? = null,
    val tax: Double? = null,
    val grupo: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val imagenUrl: String? = null,
)

data class GuardarPlantillaBody(val nombre: String, val cotizacionId: Long, val conPartidas: Boolean)

/** Lo que vio el cliente antes de un cambio (`GET cotizaciones/:id/versiones`). */
data class CotizacionVersionDto(
    val version: Int? = null,
    val note: String? = null,
    val at: String? = null,
    val por: CotizacionPersonaDto? = null,
    val folio: String? = null,
    val total: String? = null,
)

/** `medio` es uno de `MEDIOS_ENVIO` del servidor (`CotizacionesRules.MedioEnvio`). */
data class MarcarEnviadaBody(val medio: String)

/** `via` es uno de `MEDIOS_ACEPTACION` del servidor (`CotizacionesRules.MedioAceptacion`). */
data class GanarCotizacionBody(val via: String? = null)

/** Ya quedó ganada; [errorProyecto] dice por qué no se pudo crear su proyecto (null = se creó o ya existía). */
data class CotizacionGanadaDto(val errorProyecto: String? = null)

data class RechazarCotizacionBody(val motivo: String)

data class CotizacionCompaneroDto(val id: Long = 0L, val nombre: String? = null, val puesto: String? = null)

data class PasarCotizacionBody(val destinatarioId: Long, val nota: String? = null)

data class EstadoCotizacionBody(val status: String)

data class PedirApoyoBody(val userId: Long, val nota: String? = null)

/** Si necesita la firma de dirección: `motivo` `monto` · `margen` · null; `estado` `por_pedir` · `pendiente` · `autorizada` · null. */
data class CotizacionAutorizacionDto(val motivo: String? = null, val estado: String? = null)

data class CotizacionMargenDto(val minimo: Double? = null)

/** `POST cotizaciones/:id/destino`. Solo va la liga de su destino; las otras dos, nulas. */
data class MandarCotizacionBody(
    val destino: String,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val clienteFinalId: Long? = null,
    /** Cliente final sin elegir: el propio de la cotización; si no está dado de alta, el servidor lo crea. */
    val suCliente: Boolean? = null,
)

data class OpcionesDocumentoDto(
    val proyectos: List<OpcionProyectoDto>? = null,
    val clientesFinales: List<OpcionNombreDto>? = null,
)

data class OpcionProyectoDto(
    val id: Long? = null,
    val titulo: String? = null,
    val cliente: String? = null,
    val terminado: Boolean? = null,
)

data class OpcionNombreDto(val id: Long? = null, val nombre: String? = null)

data class OpcionesServicioCotizacionDto(val clientes: List<OpcionNombreDto>? = null)

// ── Piezas compartidas por la lista y el detalle ─────────────────────────────

/** Quien elaboró la cotización, con la clave de RH congelada en el folio. */
data class CotizacionPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
    /** Nomenclatura con la que se emitió el folio. */
    val clave: String? = null,
    val siglas: String? = null,
    val puesto: String? = null,
)

/**
 * Quién intervino y con qué papel. `rol` es `ELABORO` · `LEVANTAMIENTO` ·
 * `REVISO` · `APROBO` · `ENVIO`; [rolEtiqueta] ya viene en español desde el
 * servidor (`ETIQUETA_ROL`) y es la que se enseña.
 */
data class CotizacionParticipanteDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    val clave: String? = null,
    val siglas: String? = null,
    val rol: String? = null,
    val rolEtiqueta: String? = null,
    val at: String? = null,
)

/** Actividad comercial ligada a la cotización (`AN-####`). */
data class CotizacionActividadDto(
    val id: Long? = null,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
)

// ── Lista ────────────────────────────────────────────────────────────────────

data class AreaCotizacionBody(val area: String)

/** Una fila de `GET cotizaciones/todas` (`listaCore`). */
data class CotizacionResumenDto(
    val id: Long? = null,
    val folio: String? = null,
    /** El folio sigue la nomenclatura de RH (`NEX-LJ75100126-0007…`); los viejos no. */
    val conNomenclatura: Boolean? = null,
    /** Borrador viejo sin nomenclatura: se le puede asignar uno nuevo desde su ficha. */
    val necesitaRefolio: Boolean? = null,
    val folioNomenclatura: String? = null,
    val folioConsecutivo: Int? = null,
    val projectName: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val clienteNombre: String? = null,
    val clienteEmpresa: String? = null,
    /** `COMERCIAL` · `OBRA` · `LICITACION` · `SERVICIO`. */
    val segmento: String? = null,
    val segmentoEtiqueta: String? = null,
    /** `BORRADOR` · `ENVIADA` · `APROBADA` · `RECHAZADA` · `VENCIDA`. */
    val estado: String? = null,
    val estadoEtiqueta: String? = null,
    val total: String? = null,
    val currency: String? = null,
    val issueDate: String? = null,
    val validUntil: String? = null,
    val sentAt: String? = null,
    val revision: Int? = null,
    val elaboro: CotizacionPersonaDto? = null,
    val intervinieron: List<CotizacionParticipanteDto>? = null,
    val actividades: List<CotizacionActividadDto>? = null,
    /** `SIN_DESTINO` · `PROYECTO` · `SERVICIO` · `OPERATIVO`: la decide el servidor. */
    val seccion: String? = null,
)

// ── Detalle ──────────────────────────────────────────────────────────────────

/** Una partida de la propuesta, ya dentro de su grupo. */
data class CotizacionPartidaDto(
    val id: Long? = null,
    /** `EQUIPOS` · `MATERIALES` · `MANO_DE_OBRA` cuando quien cotiza lo eligió. */
    val grupo: String? = null,
    val category: String? = null,
    val name: String? = null,
    val description: String? = null,
    val unit: String? = null,
    val qty: String? = null,
    val unitPrice: String? = null,
    val laborHours: String? = null,
    val laborRate: String? = null,
    val lineTotal: String? = null,
    val paqueteClave: String? = null,
    val paqueteCantidad: String? = null,
)

/**
 * Un grupo de la propuesta técnica con su subtotal. El servidor ya los manda en
 * orden Equipos → Materiales → Mano de obra y **sin los vacíos**
 * (`agruparPartidas`), así que la pantalla los pinta tal cual.
 */
data class CotizacionGrupoDto(
    val grupo: String? = null,
    val etiqueta: String? = null,
    val subtotal: String? = null,
    val partidas: List<CotizacionPartidaDto>? = null,
)

/** Subtotal de cada grupo, siempre los tres (`totalesPorGrupo`). */
data class CotizacionTotalesGrupoDto(
    @com.squareup.moshi.Json(name = "EQUIPOS") val equipos: String? = null,
    @com.squareup.moshi.Json(name = "MATERIALES") val materiales: String? = null,
    @com.squareup.moshi.Json(name = "MANO_DE_OBRA") val manoDeObra: String? = null,
)

/** Una condición de los términos, con su título ya en español. */
data class CotizacionTerminoParteDto(
    val clave: String? = null,
    val titulo: String? = null,
    val texto: String? = null,
    /** Lo reescribió quien cotiza; no es el texto por omisión del segmento. */
    val personalizado: Boolean? = null,
)

/** `terminos` del detalle: lo que el cliente lee al final de la propuesta. */
data class CotizacionTerminosDto(
    val modalidad: String? = null,
    val titulo: String? = null,
    val lineas: List<String>? = null,
    val partes: List<CotizacionTerminoParteDto>? = null,
)

/** A quién se le pasó la cotización por dentro (no sale en el PDF). */
data class CotizacionAsignacionDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
)

/**
 * `GET cotizaciones/core/:id` (`detalleCore` → `presentar`).
 *
 * Trae mucho más de lo que la app enseña (objetivo, bloques de alcance, planos,
 * personalización): esos campos se editan en la computadora y aquí ni se
 * declaran — un DTO que no pide lo que no pinta es un DTO que no se rompe
 * cuando el editor de la web cambia.
 */
data class CotizacionDetalleDto(
    val id: Long? = null,
    val folio: String? = null,
    val folioBase: String? = null,
    val quoteNumber: String? = null,
    val conNomenclatura: Boolean? = null,
    val necesitaRefolio: Boolean? = null,
    val revision: Int? = null,
    val cadenaParticipantes: String? = null,
    val estado: String? = null,
    val estadoEtiqueta: String? = null,
    /** Enviada o cerrada: en la web editarla crea una versión nueva. */
    val bloqueada: Boolean? = null,
    val segmento: String? = null,
    val segmentoEtiqueta: String? = null,
    /** Cliente dado de alta. Sin él el servidor no deja que salga (`validarParaEnviar`). */
    val salesClientId: Long? = null,
    val clientName: String? = null,
    val clientCompany: String? = null,
    val clientEmail: String? = null,
    val clientPhone: String? = null,
    val clientAddress: String? = null,
    val projectName: String? = null,
    /** Párrafo de entrada de «02 Alcance». */
    val scope: String? = null,
    /** Los textos de la propuesta: se editan en el teléfono desde el 24-12-2026. */
    val objetivo: String? = null,
    val alcanceBloques: List<Map<String, Any?>>? = null,
    /** Personalización del PDF, como llegó: solo se regresa si «Redactar con IA» enciende sus secciones. */
    val opciones: Map<String, Any?>? = null,
    val issueDate: String? = null,
    val validUntil: String? = null,
    val sentAt: String? = null,
    val sentToEmail: String? = null,
    val currency: String? = null,
    val subtotal: String? = null,
    val taxTotal: String? = null,
    /** false = el cliente no requiere factura: la cotización va sin IVA. */
    val conIva: Boolean? = null,
    val total: String? = null,
    /** La lleva otra persona y quien mira no ve el margen ajeno: llega con los precios del cliente, sin PDF interno y sin editar. */
    val margenReservado: Boolean? = null,
    /** Margen general (número del servidor, como texto); null si no se capturó. Dónde se aplicó lo dice [marginMode]. */
    val marginPercent: String? = null,
    /** `ANTES_IVA` · `DESPUES_IVA`. Sin el campo (API vieja o cotización de antes) se lee como `DESPUES_IVA`: la forma de siempre. */
    val marginMode: String? = null,
    /** Con `ANTES_IVA` el subtotal y los impuestos ya traen el margen; estos tres completan la suma `subtotal − descuento + IVA + IEPS − retención = total`. */
    val discountTotal: String? = null,
    val iepsTotal: String? = null,
    val retentionTotal: String? = null,
    val depositPercent: String? = null,
    val rejectedReason: String? = null,
    val rejectedByName: String? = null,
    val incluyeInstalacion: Boolean? = null,
    val elaboro: CotizacionPersonaDto? = null,
    val asignadoA: CotizacionAsignacionDto? = null,
    val asignadoPor: CotizacionAsignacionDto? = null,
    val asignadoNota: String? = null,
    val asignadoEn: String? = null,
    /** Las partidas tal como se guardaron (con marca, costo e impuestos): de aquí se arma «Editar». */
    val items: List<CotizacionItemGuardadoDto>? = null,
    /** La versión que se abrió; viaja como `versionEsperada` al guardar. */
    val updatedAt: String? = null,
    val grupos: List<CotizacionGrupoDto>? = null,
    val totalesPorGrupo: CotizacionTotalesGrupoDto? = null,
    val terminos: CotizacionTerminosDto? = null,
    val participantes: List<CotizacionParticipanteDto>? = null,
    val actividades: List<CotizacionActividadDto>? = null,
    /** Los del segmento sin tocar, para «Restablecer». */
    val terminosBase: CotizacionTerminosDto? = null,
    /** Tiempo de entrega capturado a la antigua; las condiciones comerciales lo pisan si traen el suyo. */
    val deliveryTime: String? = null,
    /** Los anexos del PDF: los propios y, solo de lectura, los del levantamiento. */
    val planos: List<PlanoCotizacionDto>? = null,
    /** Lo que salió de la cotización una vez ganada: su proyecto, su factura y su cobro (`hiloDe`). Alimenta las etapas de la ficha. */
    val hilo: CotizacionHiloDto? = null,
    /** En qué sección vive, como en la lista. */
    val seccion: String? = null,
    /** `PROYECTO` · `SERVICIO` · `OPERATIVO`; null = todavía es borrador sin destino. */
    val destino: String? = null,
    /** Punto 8.2: la empresa exige decir para qué es y esta todavía no lo dice. API vieja = null = no se pide. */
    val faltaDestino: Boolean? = null,
    val autorizacion: CotizacionAutorizacionDto? = null,
    val margen: CotizacionMargenDto? = null,
)

/** Una partida guardada, completa. Los números viajan a veces como texto: todo se declara `String?`. */
data class CotizacionItemGuardadoDto(
    val id: Long? = null,
    val name: String? = null,
    val description: String? = null,
    val brand: String? = null,
    val model: String? = null,
    val unit: String? = null,
    val qty: String? = null,
    val unitPrice: String? = null,
    val unitCost: String? = null,
    val discount: String? = null,
    val tax: String? = null,
    val ieps: String? = null,
    val retention: String? = null,
    val laborHours: String? = null,
    val laborRate: String? = null,
    /** De qué paquete salió; al volver a agregarlo, esta partida se reemplaza. */
    val paqueteClave: String? = null,
)

data class CotizacionHiloDto(
    val proyecto: CotizacionHiloProyectoDto? = null,
    val factura: CotizacionHiloFacturaDto? = null,
    val cobro: CotizacionHiloCobroDto? = null,
)

/** `status`: `COMPLETED` cuando el proyecto ya cerró; cualquier otro, en curso. */
data class CotizacionHiloProyectoDto(val id: Long? = null, val title: String? = null, val status: String? = null)

/** `estado`: `SIN_FACTURA` · `BORRADOR` · `FACTURADA`. */
data class CotizacionHiloFacturaDto(val estado: String? = null, val id: Long? = null, val folio: String? = null)

/** `estado`: `PENDIENTE` · `PARCIAL` · `PAGADA`. */
data class CotizacionHiloCobroDto(val estado: String? = null)

/** Un plano o anexo. [origen] `actividad` = viene del levantamiento y se cambia en la actividad. */
data class PlanoCotizacionDto(
    val url: String? = null,
    val nombre: String? = null,
    /** `pdf` · `imagen`. */
    val tipo: String? = null,
    val origen: String? = null,
)

data class QuitarPlanoBody(val url: String)

data class PlanoOrdenadoBody(val url: String, val nombre: String)

data class OrdenarPlanosBody(val planos: List<PlanoOrdenadoBody>)

/** Un conjunto de partidas ya armado («Cámara bala instalada»). */
data class PaqueteCotizacionDto(
    val clave: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val partidas: List<PartidaDePaqueteDto>? = null,
)

data class PartidaDePaqueteDto(val name: String? = null)

/** [diferencia]: fracción contra el costo guardado (`0.12` = 12 % más caro hoy). */
data class CostoDeHoyDto(val diferencia: Double? = null)

data class AgregarPaqueteBody(val clave: String, val cantidad: Int)
