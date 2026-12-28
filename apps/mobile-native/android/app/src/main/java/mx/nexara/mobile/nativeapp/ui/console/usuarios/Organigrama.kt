package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.CambiarJefeBody
import mx.nexara.mobile.nativeapp.data.api.ColocarAlLadoBody
import mx.nexara.mobile.nativeapp.data.api.PersonaOrgDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/** El organigrama para todo el personal, de lectura. Se entra desde el Perfil; dirección y RH lo tienen en Usuarios. */
@Composable
fun OrganigramaScreen() {
    val context = LocalContext.current
    val repo = remember(context) { PersonalRepository(context) }
    var intento by remember { mutableIntStateOf(0) }
    NxScreenScaffold(isRefreshing = false, onRefresh = { intento++ }) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp)) {
            item(key = "organigrama") { Organigrama(repo, editable = false, recarga = intento) }
        }
    }
}

/** La lista, con su gente debajo de cada jefe. Con [editable] (dirección) se toca a alguien para cambiarle el jefe o ponerlo al lado de otro. */
@Composable
internal fun Organigrama(repo: PersonalRepository, editable: Boolean, recarga: Int = 0) {
    var raices by remember { mutableStateOf<List<PersonaOrgDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var consulta by rememberSaveable { mutableStateOf("") }
    var editando by remember { mutableStateOf<PersonaOrgDto?>(null) }

    LaunchedEffect(intento, recarga) {
        error = null
        try {
            raices = repo.api.organigrama()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el organigrama")
        }
    }

    val filas = remember(raices) { OrganigramaRules.filas(raices.orEmpty()) }
    val visibles = remember(filas, consulta) { OrganigramaRules.buscar(filas, consulta) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        error?.let { NxErrorBlock(it, onRetry = { intento++ }) }
        if (raices == null) {
            if (error == null) NxSkeletonList(itemCount = 6, itemHeight = 64.dp)
            return@Column
        }
        if (filas.size > OrganigramaRules.CON_BUSQUEDA) NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Nombre, puesto o área")
        when {
            filas.isEmpty() -> NxEmptyState(title = "Sin personas en el organigrama", subtitle = "", icon = IconosModulo.Usuarios)
            visibles.isEmpty() -> NxEmptyState(
                title = "Sin coincidencias",
                subtitle = "",
                actionLabel = "Limpiar búsqueda",
                onAction = { consulta = "" },
                icon = IconosModulo.Usuarios,
            )
            else -> NxGrupo(pie = if (editable) "Toca a alguien para cambiar a quién reporta." else null) {
                visibles.forEachIndexed { i, fila ->
                    NxFila(
                        principal = fila.persona.nombre.orEmpty().ifBlank { "Sin nombre" },
                        modifier = Modifier.padding(start = (fila.nivel * 18).dp),
                        secundario = OrganigramaRules.subtitulo(fila).ifEmpty { null },
                        maxLineasSecundario = 2,
                        inicio = { NxAvatar(nombre = fila.persona.nombre, modifier = Modifier.abrePersona(fila.persona.id, fila.persona.nombre), fotoUrl = fila.persona.avatarUrl, lado = 36.dp) },
                        onClick = if (editable) ({ editando = fila.persona }) else null,
                        separador = i < visibles.lastIndex,
                    )
                }
            }
        }
    }
    editando?.let { persona ->
        HojaColocar(repo, persona, OrganigramaRules.opciones(filas, persona), onCerrar = { editando = null }, onCambio = { intento++ }) {
            editando = null
        }
    }
}

/** A quién reporta (cambia quién le aprueba) y al lado de quién se dibuja (solo dibujo). Se manda solo lo que cambió. */
@Composable
private fun HojaColocar(
    repo: PersonalRepository,
    persona: PersonaOrgDto,
    opciones: List<PersonaOrgDto>,
    onCerrar: () -> Unit,
    onCambio: () -> Unit,
    onHecho: () -> Unit,
) {
    val envio = recordarEnvio()
    // Lo que ya quedó en el servidor: si lo segundo falla, no se vuelve a mandar lo primero.
    var jefeGuardado by remember(persona.id) { mutableStateOf(persona.managerId) }
    var jefe by rememberSaveable(persona.id) { mutableStateOf(persona.managerId) }
    var lateral by rememberSaveable(persona.id) { mutableStateOf(persona.lateralDeId) }
    val cambio = jefe != jefeGuardado || lateral != persona.lateralDeId
    NxSheet(
        onDismiss = onCerrar,
        titulo = persona.nombre.orEmpty().ifBlank { "Organigrama" },
        subtitulo = persona.puesto?.trim()?.ifEmpty { null },
        etiquetaAccion = "Guardar",
        accionHabilitada = cambio,
        accionCargando = envio.ocupado,
        onAccion = {
            envio.enviar("No se pudo guardar el cambio") {
                if (jefe != jefeGuardado) {
                    repo.api.cambiarJefe(persona.id, CambiarJefeBody(jefe)).close()
                    jefeGuardado = jefe
                    onCambio()
                }
                if (lateral != persona.lateralDeId) {
                    repo.api.colocarAlLado(persona.id, ColocarAlLadoBody(lateral)).close()
                    onCambio()
                }
                onHecho()
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            ElegirPersona("Reporta a", opciones, jefe, "Nadie: sin jefe") { jefe = it }
            OrganigramaRules.avisoDeJefe(jefeGuardado, jefe, opciones.firstOrNull { it.id == jefe }?.nombre)?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            ElegirPersona("Al lado de", opciones, lateral, "En su lugar") { lateral = it }
            Text(
                "Solo cambia dónde se dibuja: no manda sobre esa persona ni cuenta como su gente.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

@Composable
private fun ElegirPersona(etiqueta: String, opciones: List<PersonaOrgDto>, elegida: Long?, vacio: String, onElegir: (Long?) -> Unit) = PickerField(
    label = etiqueta,
    value = opciones.firstOrNull { it.id == elegida }?.nombre,
    placeholder = vacio,
    options = opciones,
    optionText = { p -> listOfNotNull(p.nombre, p.puesto?.trim()?.ifEmpty { null }).joinToString(" · ") },
    onPick = { onElegir(it?.id) },
    allowClear = true,
)
