package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.OperationalProjectDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.NuevoProyectoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import retrofit2.HttpException

/**
 * «¿No está el proyecto? Créalo aquí», dentro de «Nueva actividad»: nombre y cliente, y queda elegido (`OpsActivityForm` de la web).
 * Quien no los crea (`puedeCrearProyecto`) o no ve el padrón no tiene el botón: se le dice a quién pedírselo. Espejo: `ProyectoRapidoView.swift`.
 */
@Composable
fun ProyectoRapido(onCreado: (OperationalProjectDto) -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val repo = remember(context) { NuevoProyectoRepository(context) }
    val scope = rememberCoroutineScope()
    var clientes by remember { mutableStateOf<List<NuevoProyectoRules.Cliente>?>(null) }
    var errorClientes by remember { mutableStateOf<String?>(null) }
    var sinPadron by remember { mutableStateOf(false) }
    var intento by remember { mutableIntStateOf(0) }
    var abierta by remember { mutableStateOf(false) }
    var eligiendo by remember { mutableStateOf(false) }
    var titulo by remember { mutableStateOf("") }
    var cliente by remember { mutableStateOf<NuevoProyectoRules.Cliente?>(null) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(intento) {
        errorClientes = null
        if (!repo.puedeCrear()) {
            sinPadron = true
            return@LaunchedEffect
        }
        runCatching { repo.clientes() }
            .onSuccess { clientes = it }
            .onFailure {
                if ((it as? HttpException)?.code() == 403) sinPadron = true else errorClientes = it.toUserMessage("No se pudieron cargar los clientes")
            }
    }

    if (sinPadron) {
        Text(
            "¿No está el proyecto? Pídele a tu encargado que lo dé de alta.",
            modifier = modifier,
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        return
    }
    NxTextButton("¿No está el proyecto? Créalo aquí", onClick = { abierta = true }, modifier = modifier)
    if (!abierta) return

    if (eligiendo) {
        ElegirClienteDeProyecto(
            repo = repo,
            clientes = clientes,
            error = errorClientes,
            onReintentar = { intento++ },
            onElegir = { c ->
                if (clientes.orEmpty().none { it.id == c.id }) clientes = clientes.orEmpty() + c
                cliente = c
                eligiendo = false
            },
            onVolver = { eligiendo = false },
        )
        return
    }

    val falta = NuevoProyectoRules.faltaRapido(titulo, cliente)
    NxSheet(
        onDismiss = { if (!guardando) abierta = false },
        titulo = "Nuevo proyecto",
        subtitulo = "Fechas, alcance y equipo se completan después en Proyectos.",
        etiquetaAccion = "Crear y usar",
        accionHabilitada = falta == null && !guardando,
        motivoDeshabilitada = falta,
        accionCargando = guardando,
        onAccion = {
            val elegido = cliente
            if (!guardando && elegido != null) {
                guardando = true
                error = null
                scope.launch {
                    runCatching { repo.altaRapida(titulo, elegido) }
                        .onSuccess {
                            abierta = false
                            titulo = ""
                            cliente = null
                            onCreado(it)
                        }
                        .onFailure { error = it.toUserMessage("No se pudo crear el proyecto") }
                    guardando = false
                }
            }
        },
    ) {
        NxFormTextField(value = titulo, onValueChange = { titulo = it.take(200) }, label = "Nombre del proyecto")
        NxGrupo {
            NxFila(
                principal = cliente?.nombre ?: "Elige el cliente",
                secundario = if (cliente == null) "Del padrón de proyectos, o dalo de alta" else "Cliente",
                onClick = { if (!guardando) eligiendo = true },
                separador = false,
            )
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
    }
}
