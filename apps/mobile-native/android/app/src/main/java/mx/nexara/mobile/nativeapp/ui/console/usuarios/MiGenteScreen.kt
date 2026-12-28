package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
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
import mx.nexara.mobile.nativeapp.data.api.ContextoPersonalDto
import mx.nexara.mobile.nativeapp.data.api.PersonaDeEquipoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/**
 * «Mi gente»: quien tiene personal a su cargo y permiso de darlo de alta (Antonio, Luis, David) crea la cuenta de los suyos
 * y corrige su nombre, teléfono y foto, como en `/erp/perfiles`. Se entra desde el Perfil.
 */
@Composable
fun MiGenteScreen() {
    val context = LocalContext.current
    val repo = remember(context) { PersonalRepository(context) }
    var contexto by remember { mutableStateOf<ContextoPersonalDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var hecho by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var cargando by remember { mutableStateOf(true) }
    var alta by rememberSaveable { mutableStateOf(false) }
    var editando by remember { mutableStateOf<PersonaDeEquipoDto?>(null) }

    LaunchedEffect(intento) {
        cargando = true
        error = null
        try {
            contexto = repo.api.contexto()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar a tu gente")
        }
        cargando = false
    }

    val c = contexto
    NxScreenScaffold(isRefreshing = cargando && c != null, onRefresh = { intento++ }) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { item(key = "error") { NxErrorBlock(it, onRetry = { intento++ }) } }
            if (c == null) {
                if (cargando) item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 64.dp) }
                return@LazyColumn
            }
            if (c.puede == true) item(key = "alta") { NxPrimaryButton(text = "Dar de alta", icon = Icons.Filled.Add, onClick = { alta = true }) }
            hecho?.let { item(key = "hecho") { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) } }
            val equipo = c.equipo.orEmpty()
            if (equipo.isEmpty()) {
                item(key = "vacio") {
                    NxEmptyState(title = "Nadie a tu cargo todavía", subtitle = "Las personas que des de alta aparecen aquí.", icon = IconosModulo.Usuarios)
                }
            } else {
                item(key = "equipo") {
                    NxGrupo {
                        equipo.forEachIndexed { i, p ->
                            NxFila(
                                principal = p.nombre.orEmpty(),
                                secundario = p.telefono?.ifBlank { null } ?: "Sin teléfono",
                                inicio = { NxAvatar(nombre = p.nombre, modifier = Modifier.abrePersona(p.id, p.nombre), fotoUrl = p.avatarUrl, lado = 40.dp) },
                                onClick = { editando = p },
                                separador = i < equipo.lastIndex,
                            )
                        }
                    }
                }
            }
        }
    }
    if (c != null && (alta || editando != null)) {
        val persona = editando
        HojaPersona(repo, c, persona, onCerrar = { alta = false; editando = null }) {
            alta = false
            editando = null
            hecho = if (persona == null) "Cuenta creada." else "Cambios guardados."
            intento++
        }
    }
}
