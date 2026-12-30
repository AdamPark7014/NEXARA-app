package mx.nexara.mobile.nativeapp.ui.console.asistente

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.ZonedDateTime
import mx.nexara.mobile.nativeapp.data.api.MensajeChatIaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PreguntaIaDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoOpcionDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.SucursalOpcionDto
import mx.nexara.mobile.nativeapp.data.api.AltasDto
import mx.nexara.mobile.nativeapp.data.api.TipoUnicoDto
import mx.nexara.mobile.nativeapp.data.api.TrasladoIaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.TiempoEstandar
import mx.nexara.mobile.nativeapp.ui.console.activities.TipoActividadDto

/**
 * Reglas de «Asignar con IA y por voz» (Adam, 04-12-2026). Sin Android: se prueban en la JVM
 * (`AsistenteIaRulesTest`). La IA solo PROPONE; aquí se arma lo que la persona puede corregir en la tarjeta
 * y el cuerpo final de `POST activities`, con las mismas reglas de «Asignar» (espejo de `payloadFinal` y
 * `bloqueos` de `apps/web/lib/asistente-ia-api.ts`). La regla de negocio vive en la API: aquí solo se evita
 * mandar lo que ya se sabe que ella rechaza.
 */
object AsistenteIaRules {

    /** Tope de 12 h por actividad, como la rueda de la web. */
    const val TOPE_MIN = 720

    /** Las duraciones de la lista de la tarjeta (el formulario va de 5 en 5 hasta 12 h). */
    val DURACIONES_MIN = listOf(15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720)

    /** La grabación se corta sola a los 2 minutos (el API admite 10 MB; un encargo no pasa de ahí). */
    const val MAX_GRABACION_MS = 120_000L

    /** Menos de esto no es un encargo, es un toque sin querer. */
    const val MIN_GRABACION_MS = 700L

    /** El servidor no pudo ahora, no es que el audio esté mal: mandarlo otra vez puede servir (gemela en iOS). */
    fun sirveOtroIntento(codigo: Int): Boolean = codigo >= 500 || codigo == 408 || codigo == 429

    /** Cuántas barras de onda se muestran. */
    const val BARRAS_ONDA = 28

    val TIPOS_SERVICIO = listOf(
        "PREVENTIVO" to "Preventivo",
        "CORRECTIVO" to "Correctivo",
        "EMERGENCIA" to "Emergencia",
        "INSTALACION" to "Instalación",
    )

    // ── La propuesta editable ───────────────────────────────────────────────

    /** Cómo va la creación de UNA propuesta. */
    sealed interface Creacion {
        data object Pendiente : Creacion
        data object Creando : Creacion
        data class Creada(val id: Long?) : Creacion

        /** Sin señal: quedó en la cola y se manda al volver. */
        data object EnCola : Creacion

        /** No se creó: se le pidió a quien da de alta el cliente o el proyecto. */
        data class Solicitada(val mensaje: String) : Creacion
        data class Fallo(val mensaje: String) : Creacion
    }

    /** Algo que falta. [indices] = posiciones en la respuesta de la API; en cada [Propuesta] ya vienen las suyas. */
    data class Pregunta(
        val clave: String,
        val texto: String,
        val opciones: List<String>,
        val obligatoria: Boolean,
        val indices: List<Int>,
        val titulo: String? = null,
        /** `opciones` · `numero` · `texto`; null con una API anterior. */
        val entrada: String? = null,
        val ejemplo: String? = null,
        val frase: String? = null,
        val corta: String? = null,
    )

    data class Propuesta(
        val indice: Int,
        val tipo: String,
        val razon: String,
        val titulo: String,
        val responsableId: Long?,
        val responsableNombre: String?,
        /** Lo que la persona dijo del responsable cuando la IA no lo encontró («Chava»). */
        val textoResponsable: String?,
        val clienteId: Long?,
        val clienteNombre: String?,
        val textoCliente: String?,
        val clienteNuevo: String?,
        val proyectoId: Long?,
        val proyectoNombre: String?,
        /** AAAA-MM-DD en hora de México, o `null` si nadie dijo cuándo. */
        val dia: String?,
        /** HH:MM */
        val hora: String?,
        val horaDicha: Boolean,
        /** Hora compromiso («a más tardar a las 2»), HH:MM; vale solo si es después del inicio. */
        val compromiso: String? = null,
        val duracionMin: Int?,
        val duracionOrigenEstimada: Boolean,
        val duracionOriginalMin: Int?,
        val duracionDetalle: String?,
        val prioridad: String,
        val complejidad: String?,
        val indicaciones: String,
        /** Subtipo de Tarea (etiqueta del catálogo) o tipo de servicio (`PREVENTIVO`…). */
        val subtipo: String?,
        val motivoCambioTiempo: String,
        val avisos: List<String>,
        val faltantes: List<String>,
        val herramientas: List<String>,
        val ayudantes: List<String>,
        /** Los ayudantes que la IA reconoció (id + nombre): entran al equipo como TECNICO. */
        val ayudantesRef: List<ReferenciaDto> = emptyList(),
        /** Herramientas con cantidad, para el checklist de la OT. */
        val herramientasRef: List<mx.nexara.mobile.nativeapp.data.api.HerramientaPropuestaDto> = emptyList(),
        val camposEvidencia: List<mx.nexara.mobile.nativeapp.data.api.CampoEvidenciaPropuestaDto> = emptyList(),
        val cupo: Int? = null,
        val payload: Map<String, Any?>,
        val creacion: Creacion = Creacion.Pendiente,
        /**
         * Pregunta de la API cuando la actividad es ambigua («curso» → «¿De qué es el curso…?», Adam 18-12-2026).
         * Mientras siga abierta no se crea: se vuelve a dictar con lo que falta o se reescribe el título.
         */
        val duda: String? = null,
        /** Título con que llegó la propuesta: si la persona lo reescribe bien, la duda se da por respondida. */
        val tituloOriginal: String = titulo,
        /** La respuesta a la duda se está reinterpretando (no se puede crear mientras). */
        val aclarando: Boolean = false,
        /** Por qué no se pudo usar la respuesta (sin señal, la IA tardó…). */
        val falloAclaracion: String? = null,
        /** Cliente comercial (área Comercial): la actividad se liga a él después de crearla. */
        val clienteComercial: ReferenciaDto? = null,
        /** Lo que pasó después de crear (no se pudo ligar al cliente comercial). */
        val avisoPosterior: String? = null,
        /** Último día si la IA entendió varios (AAAA-MM-DD, `agenda.hasta`); null = un solo día. Solo lo lee «Escribe el atajo». */
        val hasta: String? = null,
        /** «Proyectos · Instalación»: el tipo que da la API según el cliente. Se enseña con [tipoNombreVigente]. */
        val tipoNombre: String? = null,
        val sistema: String? = null,
        val traslado: TrasladoIaDto? = null,
        /** Sucursal registrada que propuso la API (null si el lugar es texto libre o si ya se cambió). */
        val sucursalId: Long? = null,
        /** Nombre de la sucursal o lugar escrito. */
        val lugar: String? = null,
        /** La sucursal que se eligió a mano: sus datos llenan los del cuerpo. */
        val sucursalElegida: SucursalOpcionDto? = null,
        /** Lo que a ESTA actividad le falta. */
        val preguntas: List<Pregunta> = emptyList(),
        /** El tipo con su área fija; null con una API anterior (el tipo se elige como antes). */
        val unico: TipoUnicoDto? = null,
        /** Otro tipo de la misma área, elegido del catálogo. */
        val tipoElegido: TipoActividadDto? = null,
        /** Proyecto que se abre al confirmar, con el cliente puesto o con [clienteDelProyecto]. */
        val proyectoNuevo: String? = null,
        /** Cliente comercial al que se le abre el proyecto: todavía no tiene cliente de operación. */
        val clienteDelProyecto: ReferenciaDto? = null,
        /** La propuesta como llegó: contra ella se sabe qué cambió la persona a mano. */
        val original: Propuesta? = null,
    ) {
        val yaCreada: Boolean get() = creacion is Creacion.Creada || creacion is Creacion.EnCola || creacion is Creacion.Solicitada
        val base: Propuesta get() = original ?: this
    }

    fun aPreguntas(dtos: List<PreguntaIaDto>?): List<Pregunta> = dtos.orEmpty()
        .filter { it.texto.isNotBlank() }
        .map {
            Pregunta(
                clave = it.clave,
                texto = it.texto.trim(),
                opciones = it.opciones.orEmpty().filter { o -> o.isNotBlank() },
                obligatoria = it.obligatoria,
                indices = it.indices.orEmpty(),
                titulo = it.titulo?.trim()?.takeIf { t -> t.isNotEmpty() },
                entrada = it.entrada,
                ejemplo = it.ejemplo?.trim()?.takeIf { t -> t.isNotEmpty() },
                frase = it.frase?.takeIf { t -> t.isNotBlank() },
                corta = it.corta?.trim()?.takeIf { t -> t.isNotEmpty() },
            )
        }

    /** Todas las propuestas de una respuesta, cada una con las preguntas que le tocan. Se numeran desde [desde]. */
    fun aPropuestas(dtos: List<PropuestaActividadDto>?, preguntas: List<Pregunta> = emptyList(), desde: Int = 0): List<Propuesta> =
        dtos.orEmpty().mapIndexed { i, dto -> aPropuesta(dto, desde + i, preguntas.filter { i in it.indices }) }

    fun aPropuesta(dto: PropuestaActividadDto, indice: Int, preguntas: List<Pregunta> = emptyList()): Propuesta {
        val payload = dto.payload.orEmpty()
        val tipo = dto.tipo?.trim()?.lowercase()?.takeIf { it in CoreActivityKinds.ALL } ?: CoreActivityKinds.TAREA
        val agenda = dto.agenda
        val duracion = dto.duracionMin?.toInt()?.takeIf { it > 0 } ?: (payload["tiempoEstimadoMin"] as? Number)?.toInt()?.takeIf { it > 0 }
        val responsableId = (payload["responsableId"] as? Number)?.toLong() ?: dto.responsable?.id?.takeIf { it > 0 }
        val clienteId = (payload["clientId"] as? Number)?.toLong() ?: dto.cliente?.id?.takeIf { it > 0 }
        val proyectoId = (payload["projectId"] as? Number)?.toLong() ?: dto.proyecto?.id?.takeIf { it > 0 }
        return Propuesta(
            indice = indice,
            tipo = tipo,
            razon = dto.razonTipo.orEmpty(),
            titulo = (dto.titulo ?: payload["titulo"] as? String).orEmpty().trim(),
            responsableId = responsableId,
            responsableNombre = dto.responsable?.nombre?.takeIf { it.isNotBlank() },
            textoResponsable = dto.textoResponsable?.takeIf { it.isNotBlank() },
            clienteId = clienteId,
            clienteNombre = dto.cliente?.nombre?.takeIf { it.isNotBlank() },
            textoCliente = dto.textoCliente?.takeIf { it.isNotBlank() },
            clienteNuevo = dto.clienteNuevo?.takeIf { it.isNotBlank() },
            proyectoId = proyectoId,
            proyectoNombre = dto.proyecto?.nombre?.takeIf { it.isNotBlank() },
            dia = agenda?.dia?.takeIf { it.length == 10 },
            hora = agenda?.hora?.takeIf { Regex("""\d{2}:\d{2}""").matches(it) },
            hasta = agenda?.hasta?.takeIf { it.length == 10 },
            horaDicha = agenda?.horaDicha == true,
            // Como la web (`agendaFinal`): con varios días no hay hora compromiso.
            compromiso = agenda?.compromiso?.takeIf { c -> Regex("""\d{2}:\d{2}""").matches(c) && !(agenda.hasta != null && agenda.dia != null && agenda.hasta > agenda.dia) },
            duracionMin = duracion,
            duracionOrigenEstimada = dto.duracionOrigen == "estimada",
            duracionOriginalMin = duracion,
            duracionDetalle = dto.duracionDetalle?.takeIf { it.isNotBlank() },
            prioridad = dto.prioridad?.takeIf { p -> CoreActivityKinds.PRIORIDADES.any { it.value == p } } ?: CoreActivityKinds.DEFAULT_PRIORIDAD,
            complejidad = dto.complejidad?.uppercase()?.takeIf { c -> mx.nexara.mobile.nativeapp.ui.console.activities.Complejidad.esComplejidad(c) },
            indicaciones = dto.indicaciones.orEmpty().trim(),
            subtipo = subtipoInicial(tipo, payload),
            motivoCambioTiempo = (payload["estandarCambiadoMotivo"] as? String).orEmpty(),
            avisos = dto.avisos.orEmpty(),
            faltantes = dto.faltantes.orEmpty(),
            herramientas = dto.herramientas.orEmpty().map { h -> if (h.cantidad > 1) "${h.cantidad} × ${h.descripcion}" else h.descripcion },
            ayudantes = dto.ayudantes.orEmpty().map { it.nombre }.filter { it.isNotBlank() },
            ayudantesRef = dto.ayudantes.orEmpty().filter { it.id > 0 },
            herramientasRef = dto.herramientas.orEmpty().filter { it.descripcion.isNotBlank() && it.cantidad > 0 },
            camposEvidencia = dto.camposEvidencia.orEmpty().filter { it.nombre.isNotBlank() && it.momentos.isNotEmpty() },
            cupo = dto.cupo?.toInt()?.takeIf { it > 0 },
            payload = payload,
            // Si la misma pregunta ya viene en el chat, se contesta ahí y no con la caja de la tarjeta.
            duda = dto.duda?.trim()?.takeIf { it.isNotBlank() && preguntas.none { q -> q.clave == "que" } },
            clienteComercial = dto.clienteComercial?.takeIf { it.id > 0 && it.nombre.isNotBlank() },
            tipoNombre = dto.tipoNombre?.trim()?.takeIf { it.isNotBlank() },
            sistema = (dto.sistema ?: payload["sistema"] as? String)?.trim()?.takeIf { it.isNotBlank() },
            traslado = dto.traslado?.takeIf { it.lugar.isNotBlank() },
            sucursalId = dto.sucursal?.id?.takeIf { it > 0 },
            lugar = (dto.sucursal?.nombre?.takeIf { it.isNotBlank() } ?: payload["branchName"] as? String)?.trim()?.takeIf { it.isNotBlank() },
            preguntas = preguntas,
            unico = dto.tipoUnico?.takeIf { it.clave.isNotBlank() && it.area.isNotBlank() },
            proyectoNuevo = dto.proyectoNuevo?.trim()?.takeIf { it.isNotBlank() && proyectoId == null && dto.tipoUnico != null },
            clienteDelProyecto = dto.proyectoNuevoCliente?.takeIf { it.id > 0 && it.nombre.isNotBlank() },
        ).let { it.copy(original = it) }
    }

    // ── Lo que la persona cambió a mano ─────────────────────────────────────

    fun clienteCambiado(p: Propuesta): Boolean = p.clienteId != p.base.clienteId || p.clienteNuevo != p.base.clienteNuevo

    /** Cambió el tipo o su detalle (de «Instalación» a «Levantamiento»): el tipo que propuso la API ya no vale. */
    fun tipoCambiado(p: Propuesta): Boolean = p.tipo != p.base.tipo || p.subtipo != p.base.subtipo || p.unico?.clave != p.base.unico?.clave

    fun lugarCambiado(p: Propuesta): Boolean = p.lugar?.trim().orEmpty() != p.base.lugar?.trim().orEmpty()

    /** «Proyectos · Instalación» mientras siga valiendo; null = se enseña la etiqueta de siempre. */
    fun tipoNombreVigente(p: Propuesta): String? = p.unico?.let { "${it.areaNombre} · ${it.nombre}" } ?: p.tipoNombre?.takeUnless { tipoCambiado(p) || clienteCambiado(p) }

    /** «Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta»; null si no hay traslado o si cambiaron el cliente o el lugar. */
    fun textoTraslado(p: Propuesta): String? {
        val t = p.traslado ?: return null
        if (clienteCambiado(p) || lugarCambiado(p)) return null
        val donde = listOfNotNull(t.lugar, t.direccion?.takeIf { it.isNotBlank() && it != t.lugar }).joinToString(", ")
        val minutos = t.minutos?.let { Math.round(it).toInt() }?.takeIf { it > 0 }
        return if (minutos == null) donde else "$donde · ${textoDuracion(minutos)} ida y vuelta"
    }

    /** Otro cliente: el proyecto y la sucursal eran del anterior y no se arrastran. Un lugar escrito libre sí se queda. */
    fun conCliente(p: Propuesta, cliente: ReferenciaDto?): Propuesta {
        val nuevo = p.copy(clienteId = cliente?.id, clienteNombre = cliente?.nombre, clienteNuevo = null, clienteDelProyecto = null)
        if (nuevo.clienteId == p.clienteId) return nuevo
        val deSucursal = p.sucursalId != null || p.sucursalElegida != null
        return nuevo.copy(
            proyectoId = null,
            proyectoNombre = null,
            sucursalId = null,
            sucursalElegida = null,
            lugar = if (deSucursal) null else p.lugar,
        )
    }

    /** Elegir (o quitar, con null) el proyecto. Sin cliente puesto, el cliente es el del proyecto. */
    fun conProyectoElegido(p: Propuesta, proyecto: ProyectoOpcionDto?, clientes: List<ReferenciaDto> = emptyList()): Propuesta {
        if (proyecto == null) return p.copy(proyectoId = null, proyectoNombre = null, proyectoNuevo = null)
        val conDueno = if (p.clienteId == null) conDuenoDe(p, proyecto.clientId, clientes, proyecto.clienteNombre) else p
        return conDueno.copy(proyectoId = proyecto.id, proyectoNombre = proyecto.nombre, proyectoNuevo = null, clienteDelProyecto = null)
    }

    // ── Un solo tipo, y lo que no se puede crear se solicita (Adam, 27-12-2026) ─

    /** Todo lo del área de Proyectos va en un proyecto, aunque sea un traslado o una junta. */
    fun llevaProyecto(p: Propuesta): Boolean = p.unico?.let { it.area == "proyectos" } ?: conProyecto(p.tipo)

    /** Operativo es interno: no lleva cliente ni proyecto. */
    fun esInterna(p: Propuesta): Boolean = p.unico?.area == "operativo" && p.clienteId == null && p.clienteNuevo == null

    /** Otro tipo de la misma área. Uno de otra área no se acepta: el área la dicen el cliente o lo que se pidió. */
    fun conTipoDelArea(p: Propuesta, t: TipoActividadDto): Propuesta {
        val u = p.unico ?: return p
        if (t.area != u.area) return p
        if (t.clave == p.base.unico?.clave) return p.copy(unico = p.base.unico, tipoElegido = null, tipo = p.base.tipo, subtipo = p.base.subtipo)
        return p.copy(
            unico = u.copy(clave = t.clave, nombre = t.nombre, grupo = t.grupo),
            tipoElegido = t,
            tipo = t.coreKind.takeIf { it in CoreActivityKinds.ALL } ?: p.tipo,
            subtipo = if (t.coreKind == CoreActivityKinds.SERVICIO) t.ticketType else t.ticketTypeCustom,
        )
    }

    /** Un cliente que no está en la lista: se crea al confirmar, o se le solicita a quien puede. */
    fun conClienteNuevo(p: Propuesta, nombre: String): Propuesta {
        val limpio = nombre.trim().replace(Regex("\\s+"), " ").take(200)
        return if (limpio.length < 2) p else conCliente(p, null).copy(clienteNuevo = limpio)
    }

    fun conProyectoNuevo(p: Propuesta, nombre: String): Propuesta {
        val limpio = nombre.trim().replace(Regex("\\s+"), " ").take(160)
        return if (limpio.length < 3) p else p.copy(proyectoId = null, proyectoNombre = null, proyectoNuevo = limpio)
    }

    private val SECCION = mapOf("proyectos" to "PROYECTO", "servicios" to "CORPORATIVO", "comercial" to "COMERCIAL")

    /** Los clientes que se pueden elegir: los de la sección del área. Un proyecto nuevo se le abre a cualquiera. */
    fun clientesPara(p: Propuesta, clientes: List<ReferenciaDto>): List<ReferenciaDto> {
        val seccion = SECCION[p.unico?.area] ?: return clientes
        if (p.proyectoNuevo != null) return clientes
        return clientes.filter { it.id == p.clienteId || it.sectores.isNullOrEmpty() || seccion in it.sectores }
    }

    /** Lo que quien asigna no puede crear y a quién se lo pide ([a] null = nadie puede: hay que elegir uno que exista). */
    data class Solicitud(val esCliente: Boolean, val nombre: String, val a: ReferenciaDto?)

    fun solicitud(p: Propuesta, altas: AltasDto?): Solicitud? {
        val area = p.unico?.area ?: return null
        if (altas == null || area == "operativo") return null
        val a = altas.a?.get(area)
        return when {
            p.clienteNuevo != null && !altas.cliente -> Solicitud(true, p.clienteNuevo, a)
            p.proyectoNuevo != null && !altas.proyecto -> Solicitud(false, p.proyectoNuevo, a)
            else -> null
        }
    }

    /** Lo que después de crear se guarda aparte, para que al autorizar quede igual. */
    fun extrasDeSolicitud(p: Propuesta, payload: Map<String, Any?>, destinoEmail: String?): Map<String, Any?> = mapOf(
        "equipo" to pasosEquipo(p, payload, destinoEmail).map { e ->
            listOfNotNull("userId" to e.userId, "rol" to e.rol, "horasPlan" to e.horasPlan, e.indicaciones?.let { "indicaciones" to it }).toMap()
        },
        "campos" to p.camposEvidencia.map { c -> listOfNotNull("nombre" to c.nombre, "momentos" to c.momentos, c.notas?.let { "notas" to it }).toMap() },
        "herramientas" to p.herramientasRef.map { mapOf("descripcion" to it.descripcion, "cantidad" to it.cantidad) },
    )

    /** El botón de una tarjeta: «Asignar» o «Solicitar a David Mora». */
    fun etiquetaCrear(p: Propuesta, altas: AltasDto?): String = when {
        p.creacion is Creacion.Fallo -> "Reintentar"
        else -> solicitud(p, altas)?.let { "Solicitar a ${it.a?.nombre ?: "tu superior"}" } ?: "Asignar"
    }

    /** El lugar: una sucursal registrada o lo que se escribió; vacío = sin lugar. */
    fun conLugar(p: Propuesta, sucursal: SucursalOpcionDto?, escrito: String? = null, clientes: List<ReferenciaDto> = emptyList()): Propuesta {
        if (sucursal == null) return p.copy(lugar = escrito?.trim()?.take(160)?.takeIf { it.isNotBlank() }, sucursalId = null, sucursalElegida = null)
        val conDueno = if (p.clienteId == null) conDuenoDe(p, sucursal.clientId, clientes, null) else p
        return conDueno.copy(lugar = sucursal.nombre.trim(), sucursalId = null, sucursalElegida = sucursal)
    }

    private fun conDuenoDe(p: Propuesta, clienteId: Long, clientes: List<ReferenciaDto>, nombre: String?): Propuesta {
        val cliente = clientes.firstOrNull { it.id == clienteId } ?: nombre?.takeIf { it.isNotBlank() && clienteId > 0 }?.let { ReferenciaDto(clienteId, it) }
        return if (cliente == null) p else conCliente(p, cliente)
    }

    /** Los proyectos que se pueden elegir en la tarjeta: los del cliente puesto o, sin cliente, todos. */
    fun proyectosPara(p: Propuesta, proyectos: List<ProyectoOpcionDto>): List<ProyectoOpcionDto> =
        if (p.clienteId != null) proyectos.filter { it.clientId == p.clienteId } else proyectos

    fun sucursalesPara(p: Propuesta, sucursales: List<SucursalOpcionDto>): List<SucursalOpcionDto> =
        if (p.clienteId != null) sucursales.filter { it.clientId == p.clienteId } else emptyList()

    /** «Lago Azul · 611»: con el número se busca y no se confunden dos parecidas. */
    fun nombreConNumero(s: SucursalOpcionDto): String =
        s.branchNumber?.trim()?.takeIf { it.isNotEmpty() }?.let { "${s.nombre} · $it" } ?: s.nombre

    /** El renglón del lugar, con el número de la sucursal para comprobar que es la que dijeron. */
    fun textoLugar(p: Propuesta): String? {
        val numero = if (p.sucursalElegida != null) p.sucursalElegida.branchNumber else p.payload["branchNumber"]?.toString().takeIf { !lugarCambiado(p) }
        return p.lugar?.let { l -> numero?.trim()?.takeIf { it.isNotEmpty() }?.let { "$l · $it" } ?: l }
    }

    /** El renglón Proyecto sale si el tipo lo pide, si ya hay uno, si se preguntó o si el cliente tiene proyectos. */
    fun muestraProyecto(p: Propuesta, proyectos: List<ProyectoOpcionDto>): Boolean =
        llevaProyecto(p) || p.proyectoId != null || p.unico == null && (p.preguntas.any { it.clave == "proyecto" } ||
            (p.clienteId != null && proyectosPara(p, proyectos).isNotEmpty()))

    fun muestraLugar(p: Propuesta, sucursales: List<SucursalOpcionDto>): Boolean =
        !p.lugar.isNullOrBlank() || lugarCambiado(p) || p.preguntas.any { it.clave == "lugar" } || sucursalesPara(p, sucursales).isNotEmpty()

    // ── El chat del pedido ──────────────────────────────────────────────────

    /** La API admite 24 mensajes contando el último: se guarda el pedido original y lo más reciente. */
    const val MAX_CONVERSACION = 23

    /** Lo que se dijo antes, listo para mandarse. */
    fun conversacionParaApi(conversacion: List<MensajeChatIaDto>): List<MensajeChatIaDto> =
        if (conversacion.size <= MAX_CONVERSACION) conversacion else listOf(conversacion.first()) + conversacion.takeLast(MAX_CONVERSACION - 1)

    /** La conversación después de que la API contestó: lo que dijo la persona y, si algo falta, lo que se le preguntó. */
    fun conversacionTras(previa: List<MensajeChatIaDto>, texto: String, mensaje: String?, preguntas: List<Pregunta>): List<MensajeChatIaDto> {
        val pregunta = (mensaje?.trim()?.takeIf { it.isNotBlank() } ?: preguntas.joinToString("\n") { it.texto }).take(2000)
        return previa + listOfNotNull(MensajeChatIaDto("persona", texto), pregunta.takeIf { it.isNotBlank() }?.let { MensajeChatIaDto("ia", it) })
    }

    /** Lo que se contesta: aquí «sí» o «2» ya dicen algo. Cada renglón es una respuesta y se separa con punto. */
    fun textoDeRespuesta(texto: String): String? = texto.lines()
        .map { it.trim().replace(Regex("""\s+"""), " ") }
        .filter { it.isNotEmpty() }
        .joinToString(" ") { if (it.last() in ".,;:!?") it else "$it." }
        .removeSuffix(".")
        .take(2000)
        .takeIf { it.isNotBlank() }

    /** Lo que se manda según en qué va la hoja: un pedido nuevo o la respuesta a uno. */
    fun textoParaMandar(texto: String, respondiendo: Boolean): String? = if (respondiendo) textoDeRespuesta(texto) else textoParaInterpretar(texto)

    /** ¿Ya se arregló en la tarjeta, sin contestar en el chat? */
    fun resueltaAMano(p: Propuesta, q: Pregunta): Boolean = when (q.clave) {
        // «Propongo a X, ¿va u otra?»: sigue abierta hasta que se contesta o se cambia a la persona.
        "quien" -> p.responsableId != null && (q.obligatoria || p.responsableId != p.base.responsableId)
        "cliente" -> p.clienteId != null || (p.clienteNuevo != null && p.clienteNuevo != p.base.clienteNuevo)
        // Con otro cliente la pregunta («¿qué proyecto de X?») ya no aplica.
        "proyecto" -> p.proyectoId != null || (p.proyectoNuevo != null && p.proyectoNuevo != p.base.proyectoNuevo) || (p.clienteId != null && clienteCambiado(p))
        "lugar" -> !p.lugar.isNullOrBlank() || (p.clienteId != null && clienteCambiado(p))
        "que" -> tituloAclarado(p)
        // Estas se contestan solas si se tocó ese dato en la tarjeta.
        "cuando" -> !p.dia.isNullOrBlank() && p.dia != p.base.dia
        "falla" -> p.indicaciones.isNotBlank() && p.indicaciones != p.base.indicaciones
        "dias" -> p.duracionMin != p.base.duracionMin
        else -> false
    }

    /** Las preguntas de esta tarjeta que impiden crearla. */
    fun preguntasQueBloquean(p: Propuesta): List<Pregunta> = p.preguntas.filter { it.obligatoria && !resueltaAMano(p, it) }

    /** Un renglón vacío no manda a elegir lo que ya se está preguntando arriba. */
    fun porElegir(p: Propuesta, clave: String): String =
        if (preguntasQueBloquean(p).any { it.clave == clave }) "Contéstalo arriba" else "Elegir…"

    /** El cliente propuesto que todavía se pregunta arriba no se enseña como un hecho. */
    fun clientePorConfirmar(p: Propuesta, texto: String): String = when {
        preguntasQueBloquean(p).none { it.clave == "cliente" } -> texto
        texto == "Sin cliente" -> "Contéstalo arriba"
        else -> "${p.clienteNuevo ?: texto} · por confirmar arriba"
    }

    /** Las que siguen abiertas en el bloque de arriba: se quitan si ya se resolvieron a mano o si su actividad ya se creó. */
    fun preguntasAbiertas(preguntas: List<Pregunta>, propuestas: List<Propuesta>): List<Pregunta> = preguntas.filter { q ->
        q.indices.isEmpty() || propuestas.any { !it.yaCreada && q in it.preguntas && !resueltaAMano(it, q) }
    }

    /** Misma persona + mismo título + mismo día = la misma actividad. */
    private fun clave(p: Propuesta): Triple<String, String, String?> = Triple(
        p.responsableId?.toString() ?: CoreActivityKinds.normalizarTextoTarea(p.textoResponsable),
        CoreActivityKinds.normalizarTextoTarea(p.titulo),
        p.dia,
    )

    private fun esLaMisma(vieja: Propuesta, nueva: Propuesta): Boolean = clave(nueva) == clave(vieja.base) || clave(nueva) == clave(vieja)

    /**
     * La API regresa el pedido completo otra vez. Lo ya creado se queda y no se vuelve a proponer; una tarjeta que sigue
     * siendo la misma conserva lo que se le corrigió a mano; el resto se cambia por lo nuevo.
     */
    fun reemplazar(actuales: List<Propuesta>, nuevas: List<Propuesta>): List<Propuesta> {
        val (quedan, abiertas) = actuales.partition { it.yaCreada || it.creacion is Creacion.Creando }
        val porCasar = quedan.toMutableList()
        val porConservar = abiertas.toMutableList()
        var siguiente = (actuales.maxOfOrNull { it.indice } ?: -1) + 1
        val siguen = nuevas.mapNotNull { nueva ->
            val creada = porCasar.indexOfFirst { esLaMisma(it, nueva) }
            if (creada >= 0) {
                porCasar.removeAt(creada)
                return@mapNotNull null
            }
            val i = porConservar.indexOfFirst { esLaMisma(it, nueva) }
            if (i >= 0) {
                val vieja = porConservar.removeAt(i)
                conservarAjustes(vieja, nueva).copy(indice = vieja.indice)
            } else {
                nueva.copy(indice = siguiente++)
            }
        }
        return quedan + siguen
    }

    /**
     * Pasa a [nueva] solo lo que en [vieja] se cambió a mano. Si la respuesta nueva trae ese dato distinto, vale lo último
     * que se dijo en el chat (igual que en la web y en el iPhone).
     */
    fun conservarAjustes(vieja: Propuesta, nueva: Propuesta): Propuesta {
        val o = vieja.base
        var r = nueva
        // «A mano»: cambió contra lo propuesto. «Sigue»: la API no trae ahora otro valor.
        fun <T> aMano(dato: (Propuesta) -> T): Boolean = dato(vieja) != dato(o) && (dato(nueva) == null || dato(nueva) == dato(o))
        if (vieja.titulo != o.titulo) r = r.copy(titulo = vieja.titulo)
        if (aMano { it.responsableId }) r = r.copy(responsableId = vieja.responsableId, responsableNombre = vieja.responsableNombre, textoResponsable = null)
        if (aMano { it.clienteId }) {
            r = conCliente(r, vieja.clienteId?.let { ReferenciaDto(it, vieja.clienteNombre.orEmpty()) })
        }
        if (vieja.clienteNuevo != o.clienteNuevo && vieja.clienteNuevo != null && r.clienteId == null) r = conClienteNuevo(r, vieja.clienteNuevo)
        // Con el área fija, el tipo elegido a mano sigue solo si la respuesta nueva quedó en la misma área.
        if (nueva.unico != null) {
            if (aMano { it.unico?.clave }) vieja.tipoElegido?.let { r = conTipoDelArea(r, it) }
        } else if (aMano { it.tipo to it.subtipo }) r = r.copy(tipo = vieja.tipo, subtipo = vieja.subtipo)
        // El proyecto y la sucursal solo valen si el cliente sigue siendo el mismo.
        if (r.clienteId == vieja.clienteId) {
            if (vieja.proyectoNuevo != o.proyectoNuevo && vieja.proyectoNuevo != null && r.proyectoId == null) r = conProyectoNuevo(r, vieja.proyectoNuevo)
            if (aMano { it.proyectoId }) r = r.copy(proyectoId = vieja.proyectoId, proyectoNombre = vieja.proyectoNombre)
            if (lugarCambiado(vieja) && (nueva.lugar.isNullOrBlank() || nueva.lugar == o.lugar)) r = r.copy(lugar = vieja.lugar, sucursalId = vieja.sucursalId, sucursalElegida = vieja.sucursalElegida)
        }
        if (aMano { it.dia }) r = r.copy(dia = vieja.dia)
        if (aMano { it.hora }) r = r.copy(hora = vieja.hora, horaDicha = vieja.horaDicha)
        if (aMano { it.duracionMin }) r = r.copy(duracionMin = vieja.duracionMin, motivoCambioTiempo = vieja.motivoCambioTiempo)
        if (vieja.prioridad != o.prioridad) r = r.copy(prioridad = vieja.prioridad)
        if (vieja.complejidad != o.complejidad) r = r.copy(complejidad = vieja.complejidad)
        if (vieja.indicaciones != o.indicaciones) r = r.copy(indicaciones = vieja.indicaciones)
        return r
    }

    // ── Crear todas ─────────────────────────────────────────────────────────

    /**
     * [listas]: los `indice` que ya se pueden crear. [faltan]: a quién y qué le falta. [soloPiden]: ninguna de las listas
     * se crea, todas se le mandan a quien autoriza ([autoriza], si es la misma persona).
     */
    data class ResumenCrear(
        val listas: List<Int>,
        val faltan: List<Pair<String, String>>,
        val pendientes: Int,
        val soloPiden: Boolean = false,
        val autoriza: String? = null,
    )

    fun resumenCrear(
        propuestas: List<Propuesta>,
        permitidos: (Propuesta) -> List<String>?,
        paraMi: Boolean = false,
        proyectos: List<ProyectoOpcionDto>? = null,
        altas: AltasDto? = null,
    ): ResumenCrear {
        val pendientes = propuestas.filter { !it.yaCreada && it.creacion !is Creacion.Creando }
        val motivos = pendientes.map { it to bloqueos(it, permitidos(it), paraMi, proyectos, altas) }
        val quien = { p: Propuesta -> p.responsableNombre ?: p.textoResponsable ?: "Sin persona" }
        val faltan = motivos.filter { it.second.isNotEmpty() }.map { (p, porque) ->
            val titulo = p.titulo.ifBlank { "Actividad sin título" }
            val nombre = when {
                paraMi -> titulo
                pendientes.count { quien(it) == quien(p) } > 1 -> "${quien(p)} («$titulo»)"
                else -> quien(p)
            }
            nombre to porque.joinToString(" ")
        }
        val listas = motivos.filter { it.second.isEmpty() }.map { it.first }
        val piden = listas.mapNotNull { solicitud(it, altas) }
        return ResumenCrear(
            listas = listas.map { it.indice },
            faltan = faltan,
            pendientes = pendientes.size,
            soloPiden = listas.isNotEmpty() && piden.size == listas.size,
            autoriza = piden.map { it.a?.nombre }.distinct().singleOrNull(),
        )
    }

    /** «Asignar 2» si todas están listas; «Asignar 1 de 2» si a alguna le falta algo; «Solicitar 2 a David» si solo se piden. */
    fun etiquetaCrearTodas(r: ResumenCrear): String {
        val verbo = if (r.soloPiden) "Solicitar" else "Asignar"
        if (r.faltan.isNotEmpty()) return "$verbo ${r.listas.size} de ${r.pendientes}"
        return "$verbo ${r.listas.size}" + r.autoriza?.takeIf { r.soloPiden }?.let { " a $it" }.orEmpty()
    }

    /**
     * Lo que se lee sobre el botón apagado: «Diego y Javier: Elige el proyecto.». Lo mismo para varios va junto. Si solo
     * faltan las preguntas que ya se ven [arriba], no se repiten: «Falta 1 dato: contéstalo arriba.», como en la web.
     */
    fun textoFaltan(r: ResumenCrear, arriba: List<String> = emptyList()): String =
        soloFaltaArriba(r.faltan.map { it.second }, arriba) ?: r.faltan.groupBy({ it.second }, { it.first }).entries.joinToString("\n") { (motivo, quienes) ->
            val juntos = if (quienes.size == 1) quienes.single() else quienes.dropLast(1).joinToString(", ") + " y " + quienes.last()
            "$juntos: $motivo"
        }

    private fun soloFaltaArriba(motivos: List<String>, arriba: List<String>): String? {
        val preguntas = arriba.filter { q -> q.isNotBlank() && motivos.any { q in it } }.distinct()
        val sobra = motivos.any { m -> preguntas.fold(m) { resto, q -> resto.replace(q, "") }.isNotBlank() }
        return when {
            preguntas.isEmpty() || sobra -> null
            preguntas.size == 1 -> "Falta 1 dato: contéstalo arriba."
            else -> "Faltan ${preguntas.size} datos: contéstalos arriba."
        }
    }

    /** Las duraciones que se ofrecen; la que ya trae la propuesta siempre está, aunque no sea de las redondas. */
    fun duracionesPara(actual: Int?): List<Int> =
        if (actual == null || actual <= 0 || actual in DURACIONES_MIN) DURACIONES_MIN else (DURACIONES_MIN + actual).sorted()

    /**
     * En cuál de las cuatro áreas de Nexara queda (Adam, 18-12-2026: Operativo, Proyectos, Servicios y Comercial), con lo
     * elegido ahora en la tarjeta: mismo texto que la web.
     */
    fun quedaEn(p: Propuesta, porAutorizar: Boolean = false): String = when {
        p.proyectoId != null && p.proyectoNombre != null -> "Proyectos · «${p.proyectoNombre}»"
        p.proyectoNuevo != null -> "Proyectos · «${p.proyectoNuevo}» (${if (porAutorizar) "por autorizar" else "proyecto nuevo"})"
        p.clienteId != null && p.clienteNombre != null -> "${areaPorCliente(p)} · «${p.clienteNombre}»"
        p.clienteNuevo != null -> "${p.unico?.areaNombre ?: "Servicios"} · «${p.clienteNuevo}» (${if (porAutorizar) "por autorizar" else "se da de alta al confirmar"})"
        p.clienteComercial != null -> "Comercial · «${p.clienteComercial.nombre}»"
        else -> "Operativo"
    }

    /** El cliente de un proyecto no es de Servicios (Adam, 22-12-2026): el área la dice el tipo que propuso la API. */
    private fun areaPorCliente(p: Propuesta): String {
        p.unico?.let { return it.areaNombre }
        val clave = if (tipoCambiado(p)) "" else p.payload["tipoClave"]?.toString().orEmpty()
        return when {
            clave.startsWith("proyectos.") -> "Proyectos"
            clave.startsWith("comercial.") -> "Comercial"
            else -> "Servicios"
        }
    }

    /** Se liga al cliente comercial al crear solo si sigue sin proyecto ni cliente de servicio. */
    fun ligaComercial(p: Propuesta): Long? =
        p.clienteComercial?.id?.takeIf { p.proyectoId == null && p.proyectoNuevo == null && p.clienteId == null && p.clienteNuevo == null }

    /** Avisos para la tarjeta: la duda ya sale arriba con su caja de respuesta, no se repite. */
    fun avisosVisibles(p: Propuesta): List<String> {
        val preguntado = p.preguntas.map { it.texto }
        val avisos = p.avisos.filterNot { a ->
            // La app no da de alta proyectos: aquí se elige uno o se usa el formulario normal.
            a.startsWith("Falta claridad:") || a in preguntado || (a.startsWith("El proyecto «") && a.contains("se crea al confirmar"))
        }
        return (avisos + faltantesSinPregunta(p)).distinct()
    }

    /** Lo que la IA dijo que faltaba («proyecto», «responsable») sin lo que ya se pregunta con todas sus letras. */
    fun faltantesSinPregunta(p: Propuesta): List<String> {
        val claves = p.preguntas.map { it.clave }.toSet()
        return p.faltantes.map { it.trim() }.filterNot {
            it.isEmpty() || it == "aclaración" || (it == "proyecto" && "proyecto" in claves) || (it == "responsable" && "quien" in claves)
        }
    }

    /** La pregunta que sigue abierta (espejo de `dudaPendiente` de la web): se cierra con un título de 3+ palabras nuevo. */
    fun dudaPendiente(p: Propuesta): String? {
        val duda = p.duda ?: return null
        return if (tituloAclarado(p)) null else duda
    }

    /** Reescribieron el título y ya dice de qué es (3 palabras o más). */
    private fun tituloAclarado(p: Propuesta): Boolean {
        val nuevo = p.titulo.trim()
        return nuevo != p.tituloOriginal.trim() && nuevo.split(Regex("\\s+")).count { it.length > 2 } >= 3
    }

    /** El encargo que se vuelve a interpretar con la respuesta: mismo formato que la web. */
    fun textoAclarado(p: Propuesta, respuesta: String, paraMi: Boolean = false): String {
        val quien = if (paraMi) null else (p.responsableNombre ?: p.textoResponsable)
        val cliente = (p.clienteNombre ?: p.textoCliente)?.takeIf { it.isNotBlank() && !p.titulo.contains(it) }
        return listOfNotNull(quien?.let { "Que $it:" }, p.titulo, cliente?.let { "de $it" }, "—", respuesta.trim())
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .take(2000)
    }

    private fun subtipoInicial(tipo: String, payload: Map<String, Any?>): String? = when (tipo) {
        CoreActivityKinds.TAREA -> (payload["ticketTypeCustom"] as? String)?.takeIf { s ->
            // «Otro: Traslado» también es un subtipo; «Otro» solo, no: hay que decir cuál.
            CoreActivityKinds.TAREA_TIPOS.any { it.label == s } ||
                (CoreActivityKinds.esOtroLibre(s) && CoreActivityKinds.validarNombreOtro(CoreActivityKinds.nombreOtroLibre(s)) == null)
        }
        CoreActivityKinds.SERVICIO -> (payload["ticketType"] as? String)?.takeIf { s -> TIPOS_SERVICIO.any { it.first == s } } ?: "PREVENTIVO"
        else -> null
    }

    // ── Reglas de tipo ──────────────────────────────────────────────────────

    fun conProyecto(tipo: String): Boolean = tipo == CoreActivityKinds.OBRA || tipo == CoreActivityKinds.PROYECTO

    /** Cambiar el tipo reinicia el subtipo (el de tarea no vale para un servicio); volver al propuesto recupera el suyo. */
    fun conTipo(p: Propuesta, tipo: String): Propuesta = when (tipo) {
        p.tipo -> p
        p.base.tipo -> p.copy(tipo = tipo, subtipo = p.base.subtipo)
        else -> p.copy(tipo = tipo, subtipo = if (tipo == CoreActivityKinds.SERVICIO) "PREVENTIVO" else null)
    }

    /**
     * Lo que puede recibir esa persona: lo que dice la API (`opciones.recibe`). Si no la menciona (API anterior), la lista
     * de la app ([local]).
     */
    fun tiposQueRecibe(recibe: Map<String, List<String>>?, responsableId: Long?, local: () -> List<String>?): List<String>? =
        responsableId?.let { recibe?.get(it.toString()) } ?: local()

    /** La lista de personas con quien escribe al final: `users/assignable` nunca lo trae. */
    fun conQuienEscribe(personas: List<PersonaAsignableDto>, yo: PersonaAsignableDto?): List<PersonaAsignableDto> =
        if (yo == null || yo.nombre.isBlank()) personas else personas.filter { it.id != yo.id } + yo

    /** Cuánto se espera para volver a preguntar si se puede usar el asistente cuando falló la conexión. */
    fun esperaDeReintento(intento: Int): Long = when (intento) {
        0 -> 2_000L
        1 -> 8_000L
        2 -> 30_000L
        else -> 60_000L
    }

    /** Los chips de tipo: lo que esa persona recibe y quien asigna puede crear, con el tipo puesto siempre a la vista. */
    fun tiposParaElegir(permitidos: List<String>?, creables: List<String>?, actual: String): List<String> {
        val tipos = (permitidos ?: CoreActivityKinds.ALL).filter { creables == null || it in creables }
        return if (actual in tipos) tipos else tipos + actual
    }

    /** Los tipos que esta persona puede asignar a esa otra (los mismos del formulario normal). */
    fun tiposPermitidos(creadorEmail: String?, destinoEmail: String?, roleKey: String?, esSuperAdmin: Boolean): List<String> =
        CoreActivityKinds.kindsForAssignment(creadorEmail, destinoEmail, roleKey, esSuperAdmin)

    // ── Cuándo ──────────────────────────────────────────────────────────────

    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic")

    /** «Hoy, 9:00» · «Mañana, 9:00» · «vie 6 nov, 16:30» · «Sin día». Hora de 24 h, como toda la app. */
    fun textoCuando(dia: String?, hora: String?, hoy: LocalDate): String {
        val d = dia?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return "Sin día"
        val nombre = when (d) {
            hoy -> "Hoy"
            hoy.plusDays(1) -> "Mañana"
            else -> "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
        }
        return if (hora.isNullOrBlank()) nombre else "$nombre, $hora"
    }

    /** «30 min» · «1 h» · «1 h 30 min». */
    fun textoDuracion(min: Int?): String = when {
        min == null || min <= 0 -> "Sin tiempo"
        min < 60 -> "$min min"
        min % 60 == 0 -> "${min / 60} h"
        else -> "${min / 60} h ${min % 60} min"
    }

    // ── El cuerpo de POST /activities ───────────────────────────────────────

    private val CAMPOS_SUCURSAL = listOf("branchName", "branchNumber", "branchCity", "branchState", "branchAddress")
    private val CAMPOS_TRASLADO = listOf("destino", "trasladoMin", "trasladoModo")
    private val CAMPOS_FECHA = listOf("fechaInicio", "fechaEntregaEsperada", "fechaMaxima", "periodoInicio", "periodoFin")

    /** Día y hora de México → instante ISO en UTC (México no tiene horario de verano desde 2022). */
    fun aIso(dia: String, hora: String?): String? {
        val d = runCatching { LocalDate.parse(dia) }.getOrNull() ?: return null
        val h = runCatching { LocalTime.parse(hora?.takeIf { it.isNotBlank() } ?: CoreActivityKinds.horaDeOficina()) }.getOrNull() ?: return null
        return ZonedDateTime.of(d, h, CoreActivityKinds.MEXICO).withZoneSameInstant(ZoneOffset.UTC)
            .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"))
    }

    /**
     * El cuerpo final: el de la IA con lo que la persona corrigió. Mismo mapeo que el API y que «Asignar»
     * para `coreKind`, `activityType`, `ticketType` y `ticketTypeCustom`.
     */
    fun payloadFinal(p: Propuesta, entradaDelResponsable: String? = null): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>(p.payload)
        if (p.responsableId != null) out["responsableId"] = p.responsableId
        val elegido = p.tipoElegido
        if (p.unico != null) {
            // Con el área fija, lo que nadie cambió viaja como lo mandó la API.
            out["tipoClave"] = p.unico.clave
            if (elegido != null) {
                out["coreKind"] = p.tipo
                out["activityType"] = if (conProyecto(p.tipo)) "CLIENT" else "INTERNAL"
                out["ticketType"] = elegido.ticketType
                if (elegido.ticketTypeCustom != null) out["ticketTypeCustom"] = elegido.ticketTypeCustom else out.remove("ticketTypeCustom")
            }
        } else {
        out["coreKind"] = p.tipo
        out["activityType"] = if (conProyecto(p.tipo)) "CLIENT" else "INTERNAL"
        out["ticketType"] = when (p.tipo) {
            CoreActivityKinds.OBRA -> "INSTALACION"
            CoreActivityKinds.SERVICIO -> p.subtipo ?: "PREVENTIVO"
            CoreActivityKinds.PROYECTO -> p.payload["ticketType"] ?: "PREVENTIVO"
            else -> "OTRO"
        }
        when (p.tipo) {
            CoreActivityKinds.COMERCIAL -> out["ticketTypeCustom"] = "COMERCIAL"
            CoreActivityKinds.ADMINISTRATIVA -> out["ticketTypeCustom"] = "ADMINISTRATIVA"
            CoreActivityKinds.TAREA -> out["ticketTypeCustom"] = p.subtipo
            // Un levantamiento de proyecto trae su detalle aquí: se respeta mientras no cambien el tipo.
            CoreActivityKinds.PROYECTO -> if (tipoCambiado(p)) out.remove("ticketTypeCustom")
            else -> out.remove("ticketTypeCustom")
        }
        }
        val otroCliente = clienteCambiado(p)
        val otroLugar = lugarCambiado(p)
        if (p.unico == null && (tipoCambiado(p) || otroCliente)) out.remove("tipoClave")
        if (p.clienteId != null) out["clientId"] = p.clienteId else out.remove("clientId")
        // El proyecto va con cualquier tipo: es del cliente puesto, porque cambiar el cliente lo quita ([conCliente]).
        if (p.proyectoId != null) out["projectId"] = p.proyectoId else out.remove("projectId")
        // El cliente y el proyecto nuevos los abre la API al crear, con las mismas reglas que la web.
        for (k in listOf("clienteNuevo", "proyectoNuevo", "proyectoNuevoClienteFinalId")) if (p.unico != null) out.remove(k)
        if (p.unico != null && p.clienteId == null && p.clienteNuevo != null) out["clienteNuevo"] = p.clienteNuevo
        if (p.unico != null && p.proyectoId == null && p.proyectoNuevo != null) {
            out["proyectoNuevo"] = p.proyectoNuevo
            if (p.clienteId == null && p.clienteNuevo == null) p.clienteDelProyecto?.let { out["proyectoNuevoClienteFinalId"] = it.id }
        }
        if (p.proyectoId == null || p.proyectoId != p.base.proyectoId) {
            out.remove("proyectoPropuestoId")
            out.remove("projectMilestoneId")
        }
        if (otroCliente || otroLugar) CAMPOS_TRASLADO.forEach { out.remove(it) }
        if (otroLugar) {
            CAMPOS_SUCURSAL.forEach { out.remove(it) }
            p.lugar?.trim()?.takeIf { it.isNotEmpty() }?.let { out["branchName"] = it.take(160) }
            p.sucursalElegida?.let { s ->
                s.branchNumber?.takeIf { it.isNotBlank() }?.let { out["branchNumber"] = it.take(60) }
                s.city?.takeIf { it.isNotBlank() }?.let { out["branchCity"] = it.take(120) }
                s.state?.takeIf { it.isNotBlank() }?.let { out["branchState"] = it.take(120) }
                s.address?.takeIf { it.isNotBlank() }?.let { out["branchAddress"] = it.take(220) }
            }
        }
        out["titulo"] = p.titulo.trim().take(200)
        if (p.indicaciones.isNotBlank()) out["indicaciones"] = p.indicaciones.trim().take(4000) else out.remove("indicaciones")
        out["prioridad"] = p.prioridad
        if (p.duracionMin != null && p.duracionMin > 0) out["tiempoEstimadoMin"] = p.duracionMin.coerceAtMost(TOPE_MIN) else out.remove("tiempoEstimadoMin")
        if (p.complejidad != null) {
            out["complejidad"] = p.complejidad
            out["complejidadSugerida"] = p.payload["complejidadSugerida"] ?: p.complejidad
        }
        if (p.duracionOrigenEstimada && p.duracionMin != p.duracionOriginalMin && p.motivoCambioTiempo.isNotBlank()) {
            out["estandarCambiadoMotivo"] = p.motivoCambioTiempo.trim().take(300)
        }
        // Fechas como el formulario: inicio = entrega = máxima. Sin día no se manda ninguna.
        if (p.dia != null) {
            val hora = p.hora ?: entradaDelResponsable
            val iso = aIso(p.dia, hora)
            if (iso != null) {
                for (k in CAMPOS_FECHA) out.remove(k)
                // La entrega es la hora compromiso si la hay (como la web); si no, el inicio.
                val limite = p.compromiso?.takeIf { hora != null && CoreActivityKinds.compromisoValido(hora, it) }?.let { aIso(p.dia, it) } ?: iso
                out["fechaInicio"] = iso
                out["fechaEntregaEsperada"] = limite
                out["fechaMaxima"] = limite
            }
        }
        return out
    }

    /** Un integrante del equipo que se suma después de crear (igual que «Asignar actividad»). */
    data class PasoEquipo(val userId: Long, val rol: String, val horasPlan: Double, val indicaciones: String?)

    /**
     * Como la web y iOS: el responsable entra como LEAD con el tiempo estimado (y el cupo si es despacho) y cada
     * ayudante reconocido como TECNICO. Sin responsable o sin tiempo no se arma equipo.
     */
    fun pasosEquipo(p: Propuesta, payload: Map<String, Any?>, destinoEmail: String?): List<PasoEquipo> {
        val responsable = (payload["responsableId"] as? Number)?.toLong()?.takeIf { it > 0 } ?: return emptyList()
        val minutos = (payload["tiempoEstimadoMin"] as? Number)?.toDouble()?.takeIf { it > 0 } ?: return emptyList()
        val horas = Math.round(minutos / 60.0 * 100) / 100.0
        val nota = if (CoreActivityKinds.forcesDespachoOnly(destinoEmail, p.tipo)) CoreActivityKinds.formatDispatchHeadcountNote(p.cupo ?: 1, null) else null
        val pasos = mutableListOf(PasoEquipo(responsable, "LEAD", horas, nota))
        for (a in p.ayudantesRef) {
            if (a.id != responsable && pasos.none { it.userId == a.id }) pasos += PasoEquipo(a.id, "TECNICO", horas, null)
        }
        return pasos
    }

    // ── Qué impide crearla ──────────────────────────────────────────────────

    /** Lo que falta para poder crearla, con las reglas de «Asignar». Vacío = lista para crear. */
    /** Quién puede usar el asistente (3.17): con gente a cargo reparte; sin ella, solo se autoasigna. */
    enum class Modo { EQUIPO, PROPIO }

    fun modo(e: mx.nexara.mobile.nativeapp.data.api.EstadoAsistenteDto?): Modo? = when {
        e == null -> null
        e.disponible -> Modo.EQUIPO
        e.paraMi == true -> Modo.PROPIO
        else -> null
    }

    /**
     * Lo que impide crear la propuesta. En la autoasignación ([paraMi]) el responsable es quien escribe y el tiempo lo
     * fija el sistema al crearla, como en el formulario de autoasignación: no se piden.
     *
     * Lo que ya se preguntó se dice con la pregunta y no se repite con la frase de siempre. [proyectos]: los que se pueden
     * elegir (null si no se sabe), para no pedir uno que no está en la lista.
     */
    fun bloqueos(
        p: Propuesta,
        permitidos: List<String>? = null,
        paraMi: Boolean = false,
        proyectos: List<ProyectoOpcionDto>? = null,
        altas: AltasDto? = null,
    ): List<String> = buildList {
        val preguntas = preguntasQueBloquean(p).filterNot { paraMi && it.clave == "quien" }
        val preguntado = preguntas.map { it.clave }.toSet()
        preguntas.forEach { add(it.texto) }
        dudaPendiente(p)?.let { add("Antes de crearla: $it Respóndela aquí abajo o escribe un título que diga de qué es.") }
        if (p.aclarando) add("Entendiendo tu respuesta…")
        if (p.responsableId == null && !paraMi && "quien" !in preguntado) add("Elige a quién se le asigna.")
        if (p.tipo == CoreActivityKinds.SERVICIO && p.clienteId == null && "cliente" !in preguntado && !(p.unico != null && p.clienteNuevo != null)) {
            add(if (p.clienteNuevo != null) "«${p.clienteNuevo}» no está registrado: dalo de alta en Clientes o elige otro." else "Un servicio necesita un cliente registrado.")
        }
        solicitud(p, altas)?.takeIf { it.a == null }?.let {
            add("No puedes crear ${if (it.esCliente) "clientes" else "proyectos"}: elige uno que ya exista o pídeselo a tu superior.")
        }
        if (p.unico != null && llevaProyecto(p) && p.proyectoId == null && "proyecto" !in preguntado) {
            if (p.proyectoNuevo == null) add("Elige el proyecto.")
            else if (p.clienteId == null && p.clienteNuevo == null && p.clienteDelProyecto == null && "cliente" !in preguntado) add("El proyecto nuevo necesita un cliente.")
        } else if (p.unico == null && conProyecto(p.tipo) && p.proyectoId == null && "proyecto" !in preguntado) {
            val sinDonde = proyectos != null && proyectosPara(p, proyectos).isEmpty()
            add(if (sinDonde) "Elige el proyecto en el formulario normal: este cliente no tiene ninguno en la lista." else "Elige el proyecto.")
        }
        if ((p.tipo == CoreActivityKinds.SERVICIO || p.tipo == CoreActivityKinds.OBRA) && p.dia == null) {
            add(if (p.tipo == CoreActivityKinds.SERVICIO) "Indica el día del servicio." else "Indica el día de la obra.")
        }
        if (!paraMi && (p.duracionMin == null || p.duracionMin <= 0)) add("Indica cuánto tiempo toma.")
        if (!paraMi && p.duracionOrigenEstimada && p.duracionMin != null && p.duracionMin != p.duracionOriginalMin &&
            !TiempoEstandar.motivoValido(p.motivoCambioTiempo)
        ) {
            add("Indica por qué cambias el tiempo estimado.")
        }
        if (p.titulo.isBlank()) add("Escribe el título.")
        if (p.unico == null && p.tipo == CoreActivityKinds.TAREA && p.subtipo.isNullOrBlank()) add("Elige qué tarea es.")
        if (permitidos != null && p.responsableId != null && p.tipo !in permitidos) {
            add("Esa persona no puede recibir una actividad de tipo ${CoreActivityKinds.meta(p.tipo)?.title?.lowercase() ?: p.tipo}.")
        }
    }

    /** Pide el motivo solo cuando la persona cambió un tiempo que había estimado la tabla. */
    fun pideMotivoDeTiempo(p: Propuesta): Boolean =
        p.duracionOrigenEstimada && p.duracionMin != null && p.duracionMin != p.duracionOriginalMin

    // ── Voz ─────────────────────────────────────────────────────────────────

    /** Qué hizo el dedo sobre el micrófono: soltó, deslizó arriba (bloquear) o a un lado (cancelar). */
    enum class GestoMicrofono { MANTENER, BLOQUEAR, CANCELAR }

    const val UMBRAL_GESTO_DP = 72f

    fun gestoDeMicrofono(dxDp: Float, dyDp: Float): GestoMicrofono = when {
        -dxDp > UMBRAL_GESTO_DP && -dxDp > -dyDp -> GestoMicrofono.CANCELAR
        -dyDp > UMBRAL_GESTO_DP -> GestoMicrofono.BLOQUEAR
        else -> GestoMicrofono.MANTENER
    }

    /** Amplitud cruda de MediaRecorder (0…32767) → 0…1, con curva suave para que se vea la voz y no el ruido. */
    fun nivelDeOnda(amplitud: Int): Float {
        val x = (amplitud / 32767f).coerceIn(0f, 1f)
        return Math.sqrt(x.toDouble()).toFloat().coerceIn(0.06f, 1f)
    }

    /** «0:07» · «1:32». */
    fun temporizador(ms: Long): String {
        val s = (ms / 1000).coerceAtLeast(0)
        return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
    }

    /** ¿Vale la pena subirla? Un toque sin querer no se transcribe. */
    fun grabacionUtil(ms: Long): Boolean = ms >= MIN_GRABACION_MS

    /** Lo que se interpreta: el texto escrito o dictado, sin espacios de sobra; vacío = no se manda. */
    fun textoParaInterpretar(texto: String): String? = texto.trim().replace(Regex("""\s+"""), " ").takeIf { it.length >= 3 }

    /** El dictado se SUMA a lo ya escrito, no lo borra. */
    fun unirDictado(actual: String, dictado: String): String {
        val a = actual.trim()
        val d = dictado.trim()
        return when {
            d.isEmpty() -> a
            a.isEmpty() -> d
            else -> "$a $d"
        }
    }

    // ── Mensajes de error ───────────────────────────────────────────────────

    enum class Falla { SIN_IA, SIN_CONEXION, TARDO, SIN_MICROFONO, GRABACION, OTRA }

    /** Frases en español; la de la API (403/«IA no disponible») va tal cual cuando existe. */
    fun mensaje(falla: Falla, delServidor: String? = null): String = when (falla) {
        Falla.SIN_IA -> delServidor?.takeIf { it.isNotBlank() } ?: "La IA no está disponible ahora. Puedes asignar con el formulario normal."
        Falla.SIN_CONEXION -> "Sin conexión. Tu texto se guardó: reintenta cuando tengas señal."
        Falla.TARDO -> "La IA tardó demasiado en contestar. Inténtalo de nuevo."
        Falla.SIN_MICROFONO -> "Sin permiso del micrófono. Puedes escribir el encargo o dar el permiso en Ajustes."
        Falla.GRABACION -> "No se pudo grabar. Escribe el encargo o inténtalo otra vez."
        Falla.OTRA -> delServidor?.takeIf { it.isNotBlank() } ?: "No se pudo interpretar. Inténtalo de nuevo."
    }

    /** Un caso que se enseña con el campo vacío y lo que la IA sacará de él (los mismos que la web y iPhone). */
    data class Ejemplo(val icono: String, val texto: String, val etiquetas: List<String>)

    fun ejemplos(paraMi: Boolean): List<Ejemplo> = if (paraMi) {
        listOf(
            Ejemplo("barras", "Mañana de 9 a 2 instalo las 6 cámaras del lobby de Plaza Norte, con foto antes y después.", listOf("Proyecto", "6 piezas", "5 h")),
            Ejemplo("cotizaciones", "El viernes antes de la 1 envío la cotización de Bodegas VDM con el PDF adjunto.", listOf("Administrativa", "PDF")),
        )
    } else {
        listOf(
            Ejemplo("barras", "Josué instala 6 cámaras en el lobby de Plaza Norte mañana de 9 a 2, con foto antes y después de cada una.", listOf("Proyecto", "6 piezas", "5 h")),
            Ejemplo("servicios", "Iván da mantenimiento preventivo al NVR de Hotel Casa Azul el jueves a las 10.", listOf("Servicio", "Preventivo", "2 h")),
            Ejemplo("cotizaciones", "Daniela envía la cotización de Bodegas VDM el viernes antes de la 1, con el PDF adjunto.", listOf("Administrativa", "PDF")),
        )
    }
}
