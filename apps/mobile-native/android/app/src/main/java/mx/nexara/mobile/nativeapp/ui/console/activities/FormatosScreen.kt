package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Remove
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import kotlin.math.ceil
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.AplicarFormatoRequest
import mx.nexara.mobile.nativeapp.data.api.FormatoActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProcesoTiempoRequest
import mx.nexara.mobile.nativeapp.data.api.RenglonAplicarDto
import mx.nexara.mobile.nativeapp.data.api.RenglonFormatoDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoAplicarDto
import mx.nexara.mobile.nativeapp.data.api.SalesClientDto
import mx.nexara.mobile.nativeapp.data.api.VisibleUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLosaInferior
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberListaDeApoyo

/** Reglas de los formatos en la app, espejo de `lib/formatos-actividad.ts` en la web. */
object FormatosRules {
    /** Con 3 días laborales de cronómetro para comparar: viernes 06-11 a las 6:00 de México. */
    private val VISIBLES_DESDE_MS = Instant.parse("2026-11-06T12:00:00Z").toEpochMilli()

    private val ROLES = setOf(
        "ceo", "dir_admin", "dir_operaciones", "arquitecto", "coord_operaciones", "coord_admin", "enc_soporte",
    )

    /** Solo decide si se enseña el acceso; quien manda es la API. */
    fun visible(user: SessionUser?, ahoraMs: Long = System.currentTimeMillis()): Boolean {
        if (ahoraMs < VISIBLES_DESDE_MS || user == null) return false
        return user.isSuperAdmin || "activities.manage" in user.permissions || user.roleKey in ROLES
    }

    fun minutos(r: RenglonFormatoDto, cantidad: Int): Int =
        (r.minutosBase + r.minutosPorUnidad * cantidad.coerceAtLeast(0)).coerceAtLeast(5)

    /** Una jornada de 10 a 18 con una hora de comida. */
    fun jornadas(totalMin: Int): Int = ceil(totalMin / 420.0).toInt().coerceAtLeast(1)

    fun duracion(min: Int): String = mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo.duracion(min)

    fun total(totalMin: Int): String {
        val j = jornadas(totalMin)
        return "Total ${duracion(totalMin)} · cabe en $j ${if (j == 1) "jornada" else "jornadas"}"
    }

    fun evidencia(r: RenglonFormatoDto): String =
        r.puntos.map { it.nombre }.filter { it.isNotBlank() }.joinToString(", ").ifBlank { "${r.fotos} fotos" }

    /** Mañana, o el lunes si mañana cae en fin de semana. */
    fun siguienteDiaLaboral(hoy: LocalDate): LocalDate {
        var d = hoy.plusDays(1)
        while (d.dayOfWeek == DayOfWeek.SATURDAY || d.dayOfWeek == DayOfWeek.SUNDAY) d = d.plusDays(1)
        return d
    }

    /** «Mañana» o «Lun 9»: se lee mejor que una fecha. */
    fun etiquetaDia(d: LocalDate, hoy: LocalDate): String {
        if (d == hoy.plusDays(1)) return "Mañana"
        val nombre = listOf("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")[d.dayOfWeek.value - 1]
        return "$nombre ${d.dayOfMonth}"
    }

    fun faltante(responsableId: Long?, clienteId: Long?, renglones: List<RenglonEditable>): String? = when {
        renglones.isEmpty() -> "Deja al menos una actividad"
        renglones.any { it.titulo.isBlank() } -> "A una actividad le falta el título"
        sistemaIncompleto(renglones) != null -> sistemaIncompleto(renglones)
        renglones.any { it.base.coreKind == "servicio" } && clienteId == null -> "Elige el cliente: lleva actividades de servicio"
        responsableId == null -> "Elige quién la lleva"
        else -> null
    }

    /** «Otro…» de «Sistema» sin escribir en un renglón (20-12-2026): el aviso, o null si todo bien. Mismo texto que la web. */
    fun sistemaIncompleto(renglones: List<RenglonEditable>): String? {
        for (r in renglones) {
            val motivo = SistemaActividadRules.validar(r.sistema) ?: continue
            return "A «${r.titulo.trim().ifEmpty { "una actividad" }}»: ${motivo.replaceFirstChar { it.lowercase() }}"
        }
        return null
    }

    fun etiqueta(n: Int): String = if (n == 1) "Asignar 1 actividad" else "Asignar $n actividades"

    /** Lo que dice la lista de atajos: «Instalación de cámaras · 4 actividades». */
    fun opcion(f: FormatoActividadDto): String {
        val n = f.receta.renglones.size
        return "${f.nombre} · $n ${if (n == 1) "actividad" else "actividades"}"
    }

    /** Cuántas veces se usó, debajo de la lista. */
    fun usos(n: Int): String = when {
        n <= 0 -> "Todavía no se usa."
        n == 1 -> "Se usó 1 vez."
        else -> "Se usó $n veces."
    }
}

/** Un renglón en pantalla: lo que se edita al asignar no cambia el formato. */
data class RenglonEditable(
    val base: RenglonFormatoDto,
    val titulo: String,
    val minutos: Int,
    val minutosEditado: Boolean = false,
    /** «Sistema» del renglón (20-12-2026): el del atajo o el que se cambió aquí; vacío = ninguno. «Otro: texto» si no es de la lista. */
    val sistema: String = base.sistema.orEmpty(),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FormatosScreen(
    onBack: () -> Unit,
    onOpenActivity: (Long) -> Unit,
    /**
     * Asignar como en la web (Adam, 18-12-2026): eliges a la persona y se abre el mismo formulario de la web
     * (tipo que puede recibir → proyecto, servicio o cliente según el tipo). El formato queda como atajo.
     */
    onAsignarA: ((Long) -> Unit)? = null,
    /** «Asignar con IA» con lo escrito, para el atajo que necesita revisión; null si la cuenta no tiene el asistente. */
    onAbrirEnAsistente: ((String) -> Unit)? = null,
    /** Solo para las capturas en la JVM: sin red. */
    formatosDePrueba: List<FormatoActividadDto>? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val consola = remember(context) { ConsoleRepository(context) }
    val scope = rememberCoroutineScope()
    val c = NxTheme.colors
    val zona = remember { ZoneId.of("America/Mexico_City") }

    var formatos by remember { mutableStateOf<List<FormatoActividadDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val dePersonas = rememberListaDeApoyo("las personas") { if (formatosDePrueba != null) emptyList() else consola.usersFetch() }
    val deClientes = rememberListaDeApoyo("los clientes") {
        if (formatosDePrueba != null) emptyList() else repo.salesClientsTodos()
    }
    val personas = dePersonas.lista
    val clientes = deClientes.lista
    /** El catálogo de tipos (20-12-2026): dice qué renglones preguntan «Sistema» y trae la lista de sistemas. */
    var catalogo by remember { mutableStateOf<CatalogoTiposDto?>(null) }

    var elegido by remember { mutableStateOf<FormatoActividadDto?>(null) }
    var cantidad by remember { mutableIntStateOf(1) }
    var renglones by remember { mutableStateOf<List<RenglonEditable>>(emptyList()) }
    var cliente by remember { mutableStateOf<SalesClientDto?>(null) }
    var clienteServicioId by remember { mutableStateOf<Long?>(null) }
    var buscaCliente by remember { mutableStateOf("") }
    var sucursal by remember { mutableStateOf("") }
    var responsable by remember { mutableStateOf<VisibleUserDto?>(null) }
    var fecha by remember { mutableStateOf(FormatosRules.siguienteDiaLaboral(LocalDate.now(zona))) }
    var abreQuien by remember { mutableStateOf(false) }
    var abreQuienWeb by remember { mutableStateOf(false) }
    var intento by remember { mutableStateOf(false) }
    var enviando by remember { mutableStateOf(false) }
    var resultado by remember { mutableStateOf<ResultadoAplicarDto?>(null) }
    var clave by remember { mutableStateOf(UUID.randomUUID().toString()) }

    var inicioMs by remember { mutableLongStateOf(0L) }
    var toques by remember { mutableIntStateOf(0) }
    var segundos by remember { mutableIntStateOf(0) }

    fun elegir(f: FormatoActividadDto) {
        val n = if (f.receta.unidad != null) f.receta.cantidadPorOmision else 1
        elegido = f
        cantidad = n
        renglones = f.receta.renglones.map { RenglonEditable(it, it.titulo, FormatosRules.minutos(it, n)) }
    }

    LaunchedEffect(Unit) {
        try {
            val lista = formatosDePrueba ?: withContext(Dispatchers.IO) { repo.formatosActividad() }
            formatos = lista
            // Sin elegir uno por la persona: salía «Asignar 2 actividades» de un atajo que nadie tocó.
            if (formatosDePrueba != null) {
                lista.firstOrNull()?.let { elegir(it) }
                return@LaunchedEffect
            }
            catalogo = withContext(Dispatchers.IO) { runCatching { repo.tiposActividad() }.getOrNull() }
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los formatos")
        }
    }

    fun cambiarCantidad(n: Int) {
        cantidad = n.coerceIn(1, 200)
        renglones = renglones.map {
            if (it.minutosEditado) it else it.copy(minutos = FormatosRules.minutos(it.base, cantidad))
        }
    }

    val total = renglones.sumOf { it.minutos }
    val faltante = FormatosRules.faltante(responsable?.id, clienteServicioId, renglones)

    /** Vuelve a dejar el atajo elegido listo para otra asignación (nueva clave: no se confunde con la anterior). */
    fun asignarOtra() {
        resultado = null
        intento = false
        clave = UUID.randomUUID().toString()
        inicioMs = 0L
        toques = 0
        cliente = null
        clienteServicioId = null
        sucursal = ""
        responsable = null
        elegido?.let { elegir(it) }
    }

    fun asignar() {
        val f = elegido ?: return
        intento = true
        val quien = responsable?.id
        if (faltante != null || quien == null) return
        enviando = true
        error = null
        scope.launch {
            try {
                val r = withContext(Dispatchers.IO) {
                    repo.aplicarFormato(
                        f.id,
                        AplicarFormatoRequest(
                            clave = clave,
                            responsableId = quien,
                            fecha = fecha.toString(),
                            clientId = clienteServicioId,
                            sucursal = sucursal.trim().ifBlank { null },
                            renglones = renglones.map {
                                RenglonAplicarDto(
                                    titulo = it.titulo.trim(),
                                    coreKind = it.base.coreKind,
                                    tipo = it.base.tipo,
                                    tipoClave = it.base.tipoClave,
                                    sistema = SistemaActividadRules.paraGuardar(it.sistema),
                                    minutos = it.minutos.coerceAtLeast(5),
                                    minutosBase = it.base.minutosBase,
                                    minutosPorUnidad = it.base.minutosPorUnidad,
                                    fotos = it.base.fotos,
                                    indicaciones = it.base.indicaciones,
                                    puntos = it.base.puntos,
                                    herramientas = it.base.herramientas,
                                )
                            },
                        ),
                    )
                }
                resultado = r
                val ms = if (inicioMs > 0) System.currentTimeMillis() - inicioMs else 0L
                segundos = (ms / 1000).toInt()
                if (r.actividades.isNotEmpty()) {
                    withContext(Dispatchers.IO) {
                        repo.registrarTiempo(
                            ProcesoTiempoRequest(
                                proceso = "asignar_formato",
                                duracionMs = ms,
                                clics = toques,
                                entidadId = r.actividades.first().id,
                                detalle = "${r.actividades.size} actividades · app",
                            ),
                        )
                    }
                }
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo asignar")
            } finally {
                enviando = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .nxFondoDePantalla()
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    toques += 1
                    if (inicioMs == 0L) inicioMs = System.currentTimeMillis()
                }
            },
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            NxAvisoDeApoyo(dePersonas, deClientes)
            if (onAsignarA != null) {
                NxSectionTitle(
                    title = "Asignar actividad",
                    subtitle = "Elige a la persona: verás los tipos que puede recibir y el proyecto, servicio o cliente, igual que en la web.",
                )
                Column {
                    NxSecondaryButton(
                        text = "¿A quién se la asignas?",
                        onClick = { abreQuienWeb = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    DropdownMenu(expanded = abreQuienWeb, onDismissRequest = { abreQuienWeb = false }) {
                        personas.forEach { p ->
                            DropdownMenuItem(text = { Text(p.nombre) }, onClick = {
                                abreQuienWeb = false
                                onAsignarA(p.id)
                            })
                        }
                    }
                }
                NxSectionTitle(
                    title = "O usa un atajo",
                    subtitle = "Elígelo de la lista o escríbelo con tus palabras: ya trae las actividades, sus pasos y su evidencia.",
                )
            } else {
                NxSectionTitle(
                    title = "Asignar actividad",
                    subtitle = "Elige un atajo de la lista o escríbelo con tus palabras: ya trae las actividades, sus pasos y su evidencia.",
                )
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = c.dangerText) }
            val lista = formatos
            if (lista == null && error == null) NxSkeletonList(itemCount = 2, itemHeight = 72.dp)
            if (lista != null) {
                // Lista desplegable en lugar de fichas (Adam, 20-12-2026): con cinco atajos o más, las fichas se hacían bolas.
                // Uno por uno, como la web: la API aplica un atajo por vez.
                PickerField(
                    label = "Atajo",
                    value = elegido?.let { FormatosRules.opcion(it) },
                    placeholder = "Elige un atajo",
                    options = lista,
                    optionText = { FormatosRules.opcion(it) },
                    allowClear = false,
                    onPick = { f ->
                        if (f != null) {
                            // Elegir otro después de asignar es empezar otra asignación.
                            if (resultado != null) asignarOtra()
                            elegir(f)
                        }
                    },
                )
                elegido?.let { Text(FormatosRules.usos(it.usos), fontSize = 12.sp, color = c.muted) }
                // «Quién» sirve al atajo de la lista y al escrito: va antes de los dos.
                Etiqueta(if (onAsignarA != null) "Quién lleva el atajo *" else "Quién *")
                Column {
                    NxSecondaryButton(
                        text = responsable?.nombre ?: "Elige a la persona",
                        onClick = { abreQuien = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    DropdownMenu(expanded = abreQuien, onDismissRequest = { abreQuien = false }) {
                        personas.forEach { p ->
                            DropdownMenuItem(text = { Text(p.nombre) }, onClick = {
                                responsable = p
                                abreQuien = false
                            })
                        }
                    }
                }
                if (intento && responsable == null) Text("Elige quién la lleva", fontSize = 12.sp, color = c.dangerText)
                if (formatosDePrueba == null) {
                    AtajoEscrito(
                        persona = responsable,
                        onAbrirActividad = onOpenActivity,
                        onAbrirEnAsistente = onAbrirEnAsistente,
                    )
                }
            }
            elegido?.let { f ->
                Etiqueta("Cliente${if (renglones.any { it.base.coreKind == "servicio" }) " *" else ""}")
                if (cliente != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(cliente?.name.orEmpty(), fontSize = 15.sp, color = c.fg, modifier = Modifier.weight(1f))
                        IconButton(onClick = {
                            cliente = null
                            clienteServicioId = null
                        }) {
                            Icon(Icons.Outlined.Close, contentDescription = "Quitar cliente", tint = c.muted)
                        }
                    }
                } else {
                    OutlinedTextField(
                        value = buscaCliente,
                        onValueChange = { buscaCliente = it },
                        placeholder = { Text("Buscar cliente") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Sin escribir ya salen los recientes de las tres listas, con su etiqueta (Adam, 18-12-2026).
                    BuscadorClientesRules.vacio(clientes, buscaCliente)?.takeIf { deClientes.leida }?.let {
                        Text(it, fontSize = 13.sp, color = c.muted, modifier = Modifier.padding(vertical = 8.dp))
                    }
                    run {
                        BuscadorClientesRules.opciones(clientes, buscaCliente).forEach { op ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = NxMedidas.Tactil)
                                    .clickable {
                                        cliente = op
                                        buscaCliente = ""
                                        clienteServicioId = op.serviceClientId
                                        if (op.serviceClientId == null) {
                                            scope.launch {
                                                clienteServicioId = withContext(Dispatchers.IO) {
                                                    runCatching { repo.provisionServiceClient(op.id) }.getOrNull()
                                                }
                                            }
                                        }
                                    }
                                    .padding(vertical = 10.dp),
                            ) {
                                Text(op.name.orEmpty(), fontSize = 15.sp, color = c.fg)
                                BuscadorClientesRules.etiqueta(op)?.let { Text(it, fontSize = 12.sp, color = c.muted) }
                            }
                        }
                    }
                }
                OutlinedTextField(
                    value = sucursal,
                    onValueChange = { sucursal = it.take(160) },
                    label = { Text("Sucursal (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Etiqueta("Cuándo")
                val hoy = LocalDate.now(zona)
                val manana = FormatosRules.siguienteDiaLaboral(hoy)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxFilterChip(selected = fecha == manana, onClick = { fecha = manana }, label = { Text(FormatosRules.etiquetaDia(manana, hoy)) })
                    NxFilterChip(selected = fecha == hoy, onClick = { fecha = hoy }, label = { Text("Hoy") })
                    val otro = FormatosRules.siguienteDiaLaboral(manana)
                    NxFilterChip(selected = fecha == otro, onClick = { fecha = otro }, label = { Text(FormatosRules.etiquetaDia(otro, hoy)) })
                }
                f.receta.unidad?.let { unidad ->
                    Etiqueta(unidad)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { cambiarCantidad(cantidad - 1) },
                            enabled = cantidad > 1,
                            modifier = Modifier.size(NxMedidas.Tactil),
                            contentPadding = PaddingValues(0.dp),
                        ) {
                            Icon(Icons.Outlined.Remove, contentDescription = "Menos")
                        }
                        Text("$cantidad", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
                        OutlinedButton(
                            onClick = { cambiarCantidad(cantidad + 1) },
                            modifier = Modifier.size(NxMedidas.Tactil),
                            contentPadding = PaddingValues(0.dp),
                        ) {
                            Icon(Icons.Outlined.Add, contentDescription = "Más")
                        }
                    }
                }
                renglones.forEachIndexed { i, r ->
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = r.titulo,
                                onValueChange = { v ->
                                    renglones = renglones.mapIndexed { j, x -> if (j == i) x.copy(titulo = v) else x }
                                },
                                isError = intento && r.titulo.isBlank(),
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedTextField(
                                value = "${r.minutos}",
                                onValueChange = { v ->
                                    val m = v.filter { it.isDigit() }.take(4).toIntOrNull() ?: 0
                                    renglones = renglones.mapIndexed { j, x ->
                                        if (j == i) x.copy(minutos = m, minutosEditado = true) else x
                                    }
                                },
                                singleLine = true,
                                suffix = { Text("min", fontSize = 12.sp) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.width(92.dp),
                            )
                            IconButton(onClick = { renglones = renglones.filterIndexed { j, _ -> j != i } }) {
                                Icon(Icons.Outlined.Close, contentDescription = "Quitar ${r.titulo}", tint = c.muted)
                            }
                        }
                        Text(FormatosRules.evidencia(r.base), fontSize = 12.sp, color = c.brandText)
                        // «Sistema» (20-12-2026): solo en los renglones cuyo tipo lo pregunta o que ya lo traen; se cambia aquí y «Otro…» se escribe.
                        if (r.sistema.isNotEmpty() || catalogo?.tipos?.firstOrNull { it.clave == r.base.tipoClave }?.pideSistema == true) {
                            SistemaCampo(
                                value = r.sistema,
                                onChange = { v -> renglones = renglones.mapIndexed { j, x -> if (j == i) x.copy(sistema = v) else x } },
                                sistemas = catalogo?.sistemas,
                                intentado = intento,
                            )
                        }
                    }
                }
                resultado?.let { res ->
                    Column(
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.successSoft)
                            .padding(12.dp),
                    ) {
                        if (res.actividades.isNotEmpty()) {
                            Text(
                                "Listo: ${res.actividades.size} " +
                                    "${if (res.actividades.size == 1) "actividad" else "actividades"} para " +
                                    "${responsable?.nombre.orEmpty()}${cliente?.name?.let { " en $it" }.orEmpty()}.",
                                fontSize = 15.sp,
                                color = c.fg,
                            )
                        }
                        res.actividades.forEach { a ->
                            Text(
                                "${a.anNumber.orEmpty()} ${a.titulo}",
                                fontSize = 13.sp,
                                color = c.brandText,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = NxMedidas.Tactil)
                                    .clickable { onOpenActivity(a.id) }
                                    .padding(vertical = 14.dp),
                            )
                        }
                        res.fallidas.forEach { x ->
                            Text("No se pudo crear: ${x.titulo} (${x.motivo})", fontSize = 13.sp, color = c.dangerText)
                        }
                        NxSecondaryButton(text = "Asignar otra", onClick = { asignarOtra() })
                    }
                }
            }
        }
        if (elegido != null) {
            NxLosaInferior {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    // Lo que falta se dice desde el principio: el botón parecía listo sin persona ni cliente.
                    FormatosRules.total(total) + if (faltante != null) " · $faltante" else "",
                    fontSize = 13.sp,
                    color = if (intento && faltante != null) c.dangerText else c.fg2,
                )
                NxPrimaryButton(
                    text = if (enviando) "Asignando…" else FormatosRules.etiqueta(renglones.size),
                    onClick = { asignar() },
                    enabled = !enviando && resultado == null && renglones.isNotEmpty(),
                )
            }
            }
        }
    }
}

@Composable
private fun Etiqueta(texto: String) {
    Text(texto, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NxTheme.colors.fg)
}
