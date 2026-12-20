package mx.nexara.mobile.nativeapp.ui.tickets.screens

import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.tickets.PortalProfile
import mx.nexara.mobile.nativeapp.data.tickets.TicketsRepository
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

data class TicketsProfileUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val saving: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    val profile: PortalProfile? = null,
    val contactName: String = "",
    val contactEmail: String = "",
    val contactPhone: String = "",
    val address: String = "",
    val city: String = "",
    val state: String = "",
    val country: String = "",
)

class TicketsProfileViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = TicketsRepository(app.applicationContext)

    private val _state = MutableStateFlow(TicketsProfileUiState())
    val state: StateFlow<TicketsProfileUiState> = _state

    init {
        refresh(initial = true)
    }

    fun setContactName(v: String) = _state.update { it.copy(contactName = v) }
    fun setContactEmail(v: String) = _state.update { it.copy(contactEmail = v) }
    fun setContactPhone(v: String) = _state.update { it.copy(contactPhone = v) }
    fun setAddress(v: String) = _state.update { it.copy(address = v) }
    fun setCity(v: String) = _state.update { it.copy(city = v) }
    fun setState(v: String) = _state.update { it.copy(state = v) }
    fun setCountry(v: String) = _state.update { it.copy(country = v) }

    fun dismissMessage() = _state.update { it.copy(message = null) }

    fun refresh(initial: Boolean = false) {
        _state.update {
            if (initial) it.copy(isLoading = true, error = null, message = null)
            else it.copy(isRefreshing = true, error = null, message = null)
        }
        viewModelScope.launch {
            try {
                val profile = withContext(Dispatchers.IO) { repo.profile() }
                _state.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        profile = profile,
                        contactName = profile?.contactName.orEmpty(),
                        contactEmail = profile?.contactEmail.orEmpty(),
                        contactPhone = profile?.contactPhone.orEmpty(),
                        address = profile?.address.orEmpty(),
                        city = profile?.city.orEmpty(),
                        state = profile?.state.orEmpty(),
                        country = profile?.country.orEmpty(),
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        error = e.toUserMessage("No se pudo cargar el perfil"),
                    )
                }
            }
        }
    }

    fun save() {
        val s = _state.value
        if (s.profile?.kind == PortalProfile.Kind.BRANCH) {
            _state.update { it.copy(message = "Perfil de sucursal: solo lectura") }
            return
        }
        _state.update { it.copy(saving = true, error = null, message = null) }
        viewModelScope.launch {
            try {
                val updated = withContext(Dispatchers.IO) {
                    repo.updateProfile(
                        contactName = s.contactName,
                        contactEmail = s.contactEmail,
                        contactPhone = s.contactPhone,
                        address = s.address,
                        city = s.city,
                        state = s.state,
                        country = s.country,
                    )
                }
                val mapped = PortalProfile(
                    kind = PortalProfile.Kind.CLIENT,
                    id = updated.id,
                    name = updated.name ?: "",
                    logoUrl = updated.logoUrl,
                    contactName = updated.contactName,
                    contactEmail = updated.contactEmail,
                    contactPhone = updated.contactPhone,
                    address = updated.address,
                    city = updated.city,
                    state = updated.state,
                    country = updated.country,
                    branchNumber = null,
                )
                _state.update {
                    it.copy(
                        saving = false,
                        profile = mapped,
                        message = "Perfil actualizado",
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        saving = false,
                        error = e.toUserMessage("No se pudo guardar"),
                    )
                }
            }
        }
    }
}

@Suppress("UNUSED_PARAMETER")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TicketsProfileScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val vm: TicketsProfileViewModel = viewModel()
    val state by vm.state.collectAsState()
    val editable = state.profile?.kind == PortalProfile.Kind.CLIENT

    if (state.isLoading) {
        NxSkeletonList(itemCount = 3, itemHeight = 160.dp, modifier = modifier.fillMaxWidth().padding(16.dp))
        return
    }

    Column(modifier = modifier.fillMaxSize()) {
        NxPullToRefreshBox(
            isRefreshing = state.isRefreshing,
            onRefresh = { vm.refresh(initial = false) },
            modifier = Modifier.fillMaxSize(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(NxColors.Surface)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.Top,
            ) {
                Text("Perfil del portal", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(
                    if (editable) "Actualiza datos de contacto y dirección" else "Perfil de sucursal (solo lectura)",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))

                if (!state.error.isNullOrBlank()) {
                    if (state.profile == null) {
                        NxErrorBlock(state.error!!) { vm.refresh(initial = true) }
                    } else {
                        NxRefreshErrorBanner(message = state.error, onRetry = { vm.refresh(initial = false) })
                    }
                    Spacer(Modifier.height(10.dp))
                }

                if (!state.message.isNullOrBlank()) {
                    NxAlertBanner(
                        NxAlert(
                            id = "message",
                            title = state.message!!,
                            tone = NxTone.Success,
                            actionLabel = "Cerrar",
                            onAction = vm::dismissMessage,
                        ),
                    )
                    Spacer(Modifier.height(10.dp))
                }

                NxPanelShell(contentPadding = PaddingValues(14.dp)) {
                    Text("Contacto", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.contactName,
                        onValueChange = vm::setContactName,
                        label = { Text("Nombre de contacto") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.contactEmail,
                        onValueChange = vm::setContactEmail,
                        label = { Text("Correo electrónico") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.contactPhone,
                        onValueChange = vm::setContactPhone,
                        label = { Text("Teléfono") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Next),
                    )
                }

                Spacer(Modifier.height(12.dp))

                NxPanelShell(contentPadding = PaddingValues(14.dp)) {
                    Text("Dirección", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.address,
                        onValueChange = vm::setAddress,
                        label = { Text("Dirección") },
                        modifier = Modifier.fillMaxWidth(),
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.city,
                        onValueChange = vm::setCity,
                        label = { Text("Ciudad") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.state,
                        onValueChange = vm::setState,
                        label = { Text("Estado") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = state.country,
                        onValueChange = vm::setCountry,
                        label = { Text("País") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = editable,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                    )
                }

                Spacer(Modifier.height(14.dp))
                if (editable) {
                    NxPrimaryButton(
                        text = if (state.saving) "Guardando…" else "Guardar cambios",
                        onClick = { vm.save() },
                        enabled = !state.saving,
                        loading = state.saving,
                    )
                }

                Spacer(Modifier.height(16.dp))
            }
        }
    }
}
