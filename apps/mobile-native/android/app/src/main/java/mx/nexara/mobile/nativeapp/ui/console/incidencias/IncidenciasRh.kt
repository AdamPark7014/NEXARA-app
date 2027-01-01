package mx.nexara.mobile.nativeapp.ui.console.incidencias

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.YearMonth
import kotlin.math.roundToLong
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DecidirIncidenciaBody
import mx.nexara.mobile.nativeapp.data.api.IncidenciaDetalleDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaFilaDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciasRhApi
import mx.nexara.mobile.nativeapp.data.api.MisIncidenciasDto
import mx.nexara.mobile.nativeapp.data.api.OpcionIncidenciaDto
import mx.nexara.mobile.nativeapp.data.api.ResponderDescuentoBody
import mx.nexara.mobile.nativeapp.data.api.TableroIncidenciasDto
import mx.nexara.mobile.nativeapp.data.api.VersionIncidenciaBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.usuarios.HojaIncidencia
import mx.nexara.mobile.nativeapp.ui.console.usuarios.IncidenciasPersonal
import mx.nexara.mobile.nativeapp.ui.console.usuarios.PersonalRules
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.console.viaticos.MiniaturaDeComprobante
import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFiltroEnMenu
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSangrado
import retrofit2.HttpException

/** Todo en línea: una sanción o un descuento no se quedan en el teléfono esperando señal. */
private fun apiDeIncidencias(context: Context): IncidenciasRhApi {
    val auth = AuthRepository(context.applicationContext)
    return ApiClient.authed(tokenProvider = { auth.token() }, companyIdProvider = { auth.companyId() }, withOffline = false)
        .create(IncidenciasRhApi::class.java)
}

@Composable
private fun recordarApi(): IncidenciasRhApi {
    val context = LocalContext.current
    return remember(context) { apiDeIncidencias(context) }
}

private fun tono(clave: String?): NxTone = when (clave) {
    "warning" -> NxTone.Warning
    "info" -> NxTone.Info
    "success" -> NxTone.Success
    "danger" -> NxTone.Danger
    else -> NxTone.Neutral
}

private fun pesos(n: Double): String = Dinero.pesos((n * 100).roundToLong())

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun FilaDeIncidencia(f: IncidenciaFilaDto, propia: Boolean, separador: Boolean, conDia: Boolean = true, onAbrir: () -> Unit) {
    val hoy = NxFormat.hoyMexico()
    val aviso = when {
        propia && f.versionPedida == true && f.conVersion != true && f.situacion?.clave == IncidenciasRhRules.POR_DECIDIR -> "Piden tu versión"
        !propia && f.conVersion == true && f.situacion?.clave == IncidenciasRhRules.POR_DECIDIR -> "Ya contó su versión"
        else -> null
    }
    val cuando = if (conDia) IncidenciasRhRules.cuando(f.fecha, hoy) else ""
    NxFila(
        principal = if (propia) f.titulo.orEmpty() else f.persona?.nombre ?: "Persona",
        secundario = listOfNotNull(if (propia) null else f.titulo, cuando, aviso).filter { it.isNotBlank() }.joinToString(" · "),
        inicio = if (propia) null else ({ NxAvatar(f.persona?.nombre ?: "Persona", modifier = Modifier.abrePersona(f.persona?.id, f.persona?.nombre), fotoUrl = f.persona?.avatarUrl) }),
        fin = { NxStatusChip(f.situacion?.texto.orEmpty(), tono(f.situacion?.tono)) },
        onClick = onAbrir,
        separador = separador,
    )
}

@Composable
private fun GrupoDeIncidencias(titulo: String?, filas: List<IncidenciaFilaDto>, propias: Boolean, conDia: Boolean = true, onAbrir: (Long) -> Unit) {
    NxGrupo(titulo = titulo) {
        filas.forEachIndexed { i, f -> FilaDeIncidencia(f, propias, separador = i < filas.lastIndex, conDia = conDia) { onAbrir(f.id) } }
    }
}

@Composable
private fun Meses(mes: YearMonth, onMes: (YearMonth) -> Unit) {
    val hoy = NxFormat.hoyMexico()
    NxPeriodNavigator(
        etiqueta = IncidenciasRhRules.nombreDelMes(mes, hoy),
        onAnterior = { onMes(mes.minusMonths(1)) },
        onSiguiente = { onMes(mes.plusMonths(1)) },
        siguienteHabilitado = mes < YearMonth.from(hoy),
        motivoSiguiente = "Es el mes de hoy",
    )
}

/** Debajo de las pestañas de Usuarios: la vista en un botón (nunca dos filas de chips) y «Registrar» en el mismo renglón. */
@Composable
private fun VistaDeIncidencias(porSemana: Boolean, onVista: (Boolean) -> Unit, onRegistrar: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        NxFiltroEnMenu(
            listOf(
                NxPastilla(etiqueta = "Por decidir", seleccionada = !porSemana, onClick = { onVista(false) }),
                NxPastilla(etiqueta = "Por semana", seleccionada = porSemana, onClick = { onVista(true) }),
            ),
            Modifier.weight(1f),
        )
        onRegistrar?.let { NxBotonDeFila("Registrar", it) }
    }
}

/**
 * La pestaña «Incidencias» de Usuarios: lo que espera decisión, lo que espera a otra persona y lo cerrado del mes. «Por
 * semana» conserva los totales y el paso a la prenómina. Con un servidor anterior queda solo eso.
 */
@Composable
internal fun TableroDeIncidencias(repo: PersonalRepository, puedeEscribir: Boolean, puedeAplicar: Boolean, abrir: Long? = null) {
    val api = recordarApi()
    val hoy = remember { NxFormat.hoyMexico() }
    var mesTexto by rememberSaveable { mutableStateOf(YearMonth.from(hoy).toString()) }
    val mes = YearMonth.parse(mesTexto)
    var tablero by remember { mutableStateOf<TableroIncidenciasDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var anterior by remember { mutableStateOf(false) }
    var porSemana by rememberSaveable { mutableStateOf(false) }
    var recarga by remember { mutableIntStateOf(0) }
    var nueva by rememberSaveable { mutableStateOf(false) }
    var abierta by rememberSaveable { mutableStateOf(abrir) }
    var aviso by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(mesTexto, recarga) {
        error = null
        try {
            tablero = api.tablero(mesTexto)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e is HttpException && (e.code() == 404 || e.code() == 403)) anterior = true else error = e.toUserMessage("No se pudieron cargar las incidencias")
        }
    }
    if (anterior || porSemana) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (porSemana && !anterior) VistaDeIncidencias(porSemana = true, onVista = { porSemana = it; recarga++ })
            IncidenciasPersonal(repo, puedeEscribir, puedeAplicar)
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        VistaDeIncidencias(porSemana = false, onVista = { porSemana = it }, onRegistrar = { nueva = true }.takeIf { puedeEscribir })
        Meses(mes) { mesTexto = it.toString(); tablero = null }
        aviso?.let { Nota(it) }
        val t = tablero
        when {
            error != null -> NxErrorBlock(error.orEmpty(), onRetry = { recarga++ })
            t == null -> NxSkeletonList(itemCount = 4, itemHeight = 64.dp)
            t.incidencias.isNullOrEmpty() -> NxEmptyState(
                title = "Sin incidencias en ${IncidenciasRhRules.nombreDelMes(mes, hoy).lowercase()}",
                subtitle = "Las de Asistencia, Almacén y Actividades llegan solas.",
                icon = IconosModulo.Usuarios,
            )
            else -> IncidenciasRhRules.grupos(t.incidencias, t.acceso?.autoriza == true, t.acceso?.yo).flatMap { IncidenciasRhRules.porDia(it, hoy) }.forEach { g ->
                GrupoDeIncidencias(g.titulo, g.filas, propias = false, conDia = g.conDia) { abierta = it }
            }
        }
    }
    if (nueva) {
        HojaIncidencia(repo, PersonalRules.lunes(hoy), hoy, conDecidir = true, onCerrar = { nueva = false }) {
            nueva = false
            aviso = "Incidencia registrada."
            recarga++
        }
    }
    abierta?.let { id ->
        HojaDeIncidencia(api, id, onCerrar = { abierta = null }) {
            aviso = it
            recarga++
        }
    }
}

/** El aviso «Incidencia por decidir» abre esta pantalla con la incidencia encima. */
@Composable
fun IncidenciasPorDecidirScreen(puedeEscribir: Boolean, puedeAplicar: Boolean, abrir: Long?) {
    val context = LocalContext.current
    val repo = remember(context) { PersonalRepository(context) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp)) {
        item(key = "tablero") { TableroDeIncidencias(repo, puedeEscribir, puedeAplicar, abrir) }
    }
}

/** «Mis incidencias»: lo que quedó registrado a tu nombre, tu versión y, si llevas gente, lo de ellos para que te enteres. */
@Composable
fun MisIncidenciasScreen(abrir: Long? = null) {
    val api = recordarApi()
    val hoy = remember { NxFormat.hoyMexico() }
    var mesTexto by rememberSaveable { mutableStateOf(YearMonth.from(hoy).toString()) }
    var deMiGente by rememberSaveable { mutableStateOf(false) }
    var datos by remember { mutableStateOf<MisIncidenciasDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var recarga by remember { mutableIntStateOf(0) }
    var abierta by rememberSaveable { mutableStateOf(abrir) }
    var aviso by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(mesTexto, recarga) {
        cargando = true
        error = null
        try {
            datos = api.mias(mesTexto)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // El servidor anterior no tiene la ruta: se dice en palabras, no «sin permisos».
            error = if (e is HttpException && (e.code() == 404 || e.code() == 403)) "Tus incidencias todavía no están disponibles." else e.toUserMessage("No se pudieron cargar tus incidencias")
        }
        cargando = false
    }
    NxScreenScaffold(isRefreshing = cargando && datos != null, onRefresh = { recarga++ }) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val d = datos
            if (d?.tieneGente == true) {
                item(key = "de") { NxTabs(options = listOf("Mías", "De mi gente"), selectedIndex = if (deMiGente) 1 else 0, onSelect = { deMiGente = it == 1 }, modifier = Modifier.nxSangrado(16.dp)) }
            }
            val equipo = deMiGente && d?.tieneGente == true
            if (equipo) item(key = "mes") { Meses(YearMonth.parse(mesTexto)) { mesTexto = it.toString() } }
            aviso?.let { item(key = "aviso") { Nota(it) } }
            error?.let { item(key = "error") { NxErrorBlock(it, onRetry = { recarga++ }) } }
            if (d == null) {
                if (cargando) item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 64.dp) }
                return@LazyColumn
            }
            val filas = (if (equipo) d.equipo else d.mias).orEmpty()
            item(key = "lista") {
                if (filas.isEmpty()) {
                    NxEmptyState(
                        title = if (equipo) "Tu gente no tiene incidencias en este mes" else "No tienes incidencias",
                        subtitle = if (equipo) "" else "Si algo queda registrado a tu nombre lo ves aquí y puedes contar qué pasó.",
                        icon = IconosModulo.Usuarios,
                    )
                } else {
                    GrupoDeIncidencias(null, filas, propias = !equipo) { abierta = it }
                }
            }
            if (equipo && filas.isNotEmpty()) item(key = "quien") { Nota("Para que estés al tanto. Las decide Recursos Humanos.") }
        }
    }
    abierta?.let { id ->
        HojaDeIncidencia(api, id, onCerrar = { abierta = null }) {
            aviso = it
            recarga++
        }
    }
}

/** Una incidencia de cerca. La misma hoja para quien decide, la persona y su jefe: los botones salen de `puede`. */
@Composable
private fun HojaDeIncidencia(api: IncidenciasRhApi, id: Long, onCerrar: () -> Unit, onCambio: (String) -> Unit) {
    val context = LocalContext.current
    val yo = remember(context) { AuthRepository(context.applicationContext).loadSession()?.id }
    val envio = recordarEnvio()
    var d by remember(id) { mutableStateOf<IncidenciaDetalleDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var intento by remember(id) { mutableIntStateOf(0) }
    var clave by rememberSaveable(id) { mutableStateOf<String?>(null) }
    var nota by rememberSaveable(id) { mutableStateOf("") }
    var monto by rememberSaveable(id) { mutableStateOf("") }
    var version by rememberSaveable(id) { mutableStateOf("") }
    var pidiendo by rememberSaveable(id) { mutableStateOf<String?>(null) }
    var hecho by remember(id) { mutableStateOf<String?>(null) }

    LaunchedEffect(id, intento) {
        error = null
        try {
            d = api.detalle(id).also { if (version.isEmpty()) version = it.version?.texto.orEmpty() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir la incidencia")
        }
    }

    fun llego(r: IncidenciaDetalleDto, texto: String) {
        d = r
        clave = null
        nota = ""
        monto = ""
        pidiendo = null
        hecho = texto
        onCambio(texto)
    }

    val x = d
    val mia = x != null && x.persona?.id == yo
    val puede = x?.puede
    val actual = x?.decision?.clave
    val elegida = x?.opciones.orEmpty().firstOrNull { it.clave == clave }
    val falta = when {
        x == null -> null
        puede?.escribirVersion == true -> IncidenciasRhRules.faltaVersion(version) ?: "Sin cambios".takeIf { version.trim() == x.version?.texto?.trim() }
        puede?.decidir == true -> IncidenciasRhRules.falta(elegida, actual, nota, monto)
        else -> null
    }
    val accion: Pair<String, () -> Unit>? = when {
        x == null -> null
        puede?.escribirVersion == true -> "Mandar mi versión" to {
            envio.enviar("No se pudo mandar. Lo que escribiste sigue aquí.") {
                llego(api.escribirVersion(id, VersionIncidenciaBody(version.trim())), "Tu versión ya quedó con tu incidencia.")
            }
        }
        puede?.decidir == true -> IncidenciasRhRules.accion(elegida, x.autoriza == true) to {
            elegida?.let { o ->
                envio.enviar("No se pudo guardar. Lo que escribiste sigue aquí.") {
                    val r = api.decidir(id, IncidenciasRhRules.cuerpo(o, nota, monto))
                    llego(r, IncidenciasRhRules.hecho(o.clave, r.autoriza == true))
                }
            }
        }
        puede?.autorizar == true -> (if (IncidenciasRhRules.soloCaptura(x)) "Pasar a la nómina" else "Aprobar") to {
            envio.enviar("No se pudo aprobar") { llego(api.responder(id, ResponderDescuentoBody("autorizar")), "Ya está en su nómina.") }
        }
        else -> null
    }
    val destructiva: String? = when {
        puede?.decidir == true -> "Dejar sin efecto"
        puede?.autorizar == true -> "Rechazar"
        else -> null
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = x?.titulo ?: "Incidencia",
        subtitulo = x?.let {
            listOfNotNull(
                IncidenciasRhRules.cuando(it.fecha, NxFormat.hoyMexico()),
                if (mia) it.levanto?.replaceFirstChar { c -> c.uppercase() } else it.persona?.nombre,
                if (mia) null else it.persona?.jefe?.let { j -> "con $j" },
            ).filter { t -> t.isNotBlank() }.joinToString(" · ")
        },
        fraccionDeAlto = 0.9f,
        etiquetaAccion = accion?.first,
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = accion?.second,
        etiquetaDestructiva = destructiva,
        onDestructiva = destructiva?.let { { pidiendo = it } },
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            when {
                error != null -> NxErrorBlock(error.orEmpty(), onRetry = { intento++ })
                x == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
                else -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        NxStatusChip(x.situacion?.texto.orEmpty(), tono(x.situacion?.tono))
                        Nota(IncidenciasRhRules.cuenta(x))
                    }
                    hecho?.let { Nota(it) }
                    envio.error?.let { NxErrorBlock(it) }
                    x.notaAnterior?.takeIf { x.situacion?.clave == IncidenciasRhRules.POR_DECIDIR }?.let { Nota(it) }
                    Hechos(x)
                    if (puede?.escribirVersion == true) {
                        NxFormTextField(
                            value = version,
                            onValueChange = { version = it.take(IncidenciasRhRules.TOPE_VERSION) },
                            label = "Cuenta qué pasó",
                            singleLine = false,
                            minLines = 4,
                        )
                        Nota("La leen Recursos Humanos y Dirección antes de decidir.")
                    } else {
                        NxGrupo(titulo = if (mia) "Tu versión" else "Su versión") {
                            NxFila(principal = x.version?.texto ?: IncidenciasRhRules.sinVersion(x, mia), separador = false, maxLineasPrincipal = 40, negrita = false)
                        }
                        // Junto a «No se le ha pedido», no debajo de la decisión: primero se oye a la persona.
                        if (puede?.decidir == true && puede.pedirVersion == true) {
                            NxSecondaryButton(
                                text = if (x.versionPedida == true) "Recordarle su versión" else "Pedirle su versión",
                                enabled = !envio.ocupado,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    envio.enviar("No se pudo mandar el aviso") {
                                        llego(api.pedirVersion(id), "${IncidenciasRhRules.primerNombre(x.persona?.nombre)} ya tiene el aviso para contar su versión.")
                                    }
                                },
                            )
                        }
                    }
                    if (puede?.decidir == true) {
                        QueProcede(x, clave ?: actual, onElegir = { clave = it })
                        elegida?.takeIf { it.clave != actual }?.let { o ->
                            if (IncidenciasRhRules.conMonto(o)) {
                                NxFormTextField(value = monto, onValueChange = { monto = it }, label = "De cuánto es", keyboardType = KeyboardType.Decimal)
                            }
                            val campo = IncidenciasRhRules.campo(o)
                            NxFormTextField(value = nota, onValueChange = { nota = it.take(500) }, label = campo.etiqueta, singleLine = false, minLines = 2)
                            campo.pista?.let { Nota(it) }
                        }
                    } else {
                        Decidido(x)
                    }
                    x.justificanteUrl?.takeIf { it.isNotBlank() }?.let { Justificante(it) }
                    if (puede?.reabrir == true) {
                        NxSecondaryButton(
                            text = "Abrir de nuevo",
                            enabled = !envio.ocupado,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = { envio.enviar("No se pudo abrir de nuevo") { llego(api.reabrir(id), "Está abierta de nuevo: lo decidido ya no cuenta.") } },
                        )
                    }
                    if (!mia) IncidenciasRhRules.quienesLaVen(x)?.let { Nota(it) }
                }
            }
        }
    }
    if (pidiendo != null && x != null) {
        val noAutoriza = puede?.autorizar == true && puede.decidir != true
        HojaDeMotivo(
            titulo = if (noAutoriza) "Rechazar" else "Dejar sin efecto",
            explica = if (noAutoriza) "Vuelve a quedar por decidir, con tu motivo a la vista." else "Deja de contar en su expediente. Se puede abrir de nuevo.",
            ocupado = envio.ocupado,
            error = envio.error,
            onCerrar = { pidiendo = null },
        ) { motivo ->
            envio.enviar("No se pudo guardar. Lo que escribiste sigue aquí.") {
                if (noAutoriza) {
                    llego(api.responder(id, ResponderDescuentoBody("rechazar", motivo)), "No se descuenta. Quedó otra vez por decidir.")
                } else {
                    llego(api.decidir(id, DecidirIncidenciaBody(medida = "SIN_EFECTO", nota = motivo)), "Quedó sin efecto.")
                }
            }
        }
    }
}

@Composable
private fun Hechos(x: IncidenciaDetalleDto) {
    val hechos = x.hechos.orEmpty()
    if (hechos.isEmpty()) return
    val hoy = NxFormat.hoyMexico()
    NxGrupo(titulo = "Qué pasó, según los registros") {
        hechos.forEachIndexed { i, h ->
            val cuando = if (h.at != null) IncidenciasRhRules.momento(h.at, hoy) else IncidenciasRhRules.cuando(h.dia, hoy)
            NxFila(
                principal = h.titulo.orEmpty(),
                secundario = listOfNotNull(cuando, h.texto?.trim()).filter { it.isNotBlank() }.joinToString(" · "),
                separador = i < hechos.lastIndex,
                maxLineasSecundario = 4,
            )
        }
    }
}

@Composable
private fun QueProcede(x: IncidenciaDetalleDto, elegida: String?, onElegir: (String?) -> Unit) {
    val opciones: List<OpcionIncidenciaDto> = x.opciones.orEmpty()
    val porque = opciones.mapNotNull { it.noProcede }.distinct() +
        listOfNotNull("Si se perdió o se dañó, regístralo en la pestaña Cargos.".takeIf { x.puede?.cargoPorPerdida == true })
    NxGrupo(titulo = "Qué procede", pie = porque.joinToString("\n").ifEmpty { null }) {
        opciones.forEachIndexed { i, o ->
            NxFila(
                principal = o.titulo.orEmpty(),
                secundario = if (o.noProcede != null) "Aquí no procede" else o.texto,
                fin = if (o.clave == elegida) ({ Icon(Icons.Filled.Check, contentDescription = "Elegida", tint = NxColors.Brand) }) else null,
                onClick = if (o.noProcede == null) ({ onElegir(o.clave) }) else null,
                separador = i < opciones.lastIndex,
                flecha = false,
            )
        }
    }
}

@Composable
private fun Decidido(x: IncidenciaDetalleDto) {
    val que = IncidenciasRhRules.decidido(x, ::pesos) ?: return
    NxGrupo(titulo = "Qué se decidió") {
        NxFila(
            principal = que,
            secundario = listOfNotNull(IncidenciasRhRules.quienDecidio(x, NxFormat.hoyMexico()), IncidenciasRhRules.hoja(x.medida?.estado)).joinToString(" "),
            separador = false,
            maxLineasPrincipal = 12,
            maxLineasSecundario = 6,
        )
    }
}

@Composable
private fun Justificante(url: String) {
    var abierto by remember(url) { mutableStateOf(false) }
    if (abierto) VisorDeComprobante(url = url, titulo = "Justificante", onClose = { abierto = false })
    NxGrupo(titulo = "Justificante") {
        Column(Modifier.padding(16.dp)) { MiniaturaDeComprobante(url = url, descripcion = "Justificante", onAbrir = { abierto = true }) }
    }
}

@Composable
private fun HojaDeMotivo(titulo: String, explica: String, ocupado: Boolean, error: String?, onCerrar: () -> Unit, onListo: (String) -> Unit) {
    var motivo by rememberSaveable { mutableStateOf("") }
    val falta = if (motivo.trim().length < IncidenciasRhRules.MINIMO_MOTIVO) "Escribe por qué" else null
    NxSheet(
        onDismiss = onCerrar,
        titulo = titulo,
        etiquetaAccion = titulo,
        accionHabilitada = falta == null,
        accionCargando = ocupado,
        motivoDeshabilitada = falta,
        onAccion = { onListo(motivo.trim()) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { NxErrorBlock(it) }
            Nota(explica)
            NxFormTextField(value = motivo, onValueChange = { motivo = it.take(400) }, label = "Por qué", singleLine = false, minLines = 3)
        }
    }
}
