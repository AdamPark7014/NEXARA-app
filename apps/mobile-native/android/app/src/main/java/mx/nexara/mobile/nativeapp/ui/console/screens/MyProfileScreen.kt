package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.runtime.saveable.rememberSaveable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import androidx.compose.material3.Icon
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.access.PermissionLabels
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.api.HybridItemDto
import mx.nexara.mobile.nativeapp.data.api.MyIdentityDto
import mx.nexara.mobile.nativeapp.data.api.UpdateUserProfileBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.profile.ProfileIdentityRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.PermisoLecturaIa
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Pantalla nativa para "Mi perfil" — sesión local + datos editables vía API.
 */
data class MyProfileUiState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val error: String? = null,
    val saveMessage: String? = null,
    /** Color del `saveMessage`: antes se adivinaba buscando «guardado» en el texto. */
    val saveSuccess: Boolean = false,
    val telefono: String = "",
    val fechaNacimiento: String = "",
    val direccion: String = "",
    val colonia: String = "",
    val ciudad: String = "",
    val estado: String = "",
    val codigoPostal: String = "",
    val pais: String = "",
    val curp: String = "",
    val rfc: String = "",
    val ineNumero: String = "",
    val nss: String = "",
    val contactoEmergenciaNombre: String = "",
    val contactoEmergenciaTelefono: String = "",
    val profileStatus: String? = null,
    /** Identidad ERP↔ACS (`integra/identity/me`); null si Integra no contestó. */
    val identity: MyIdentityDto? = null,
    /** Fila de hoy del contraste híbrido (`attendance/hybrid?date=`). */
    val hybrid: HybridItemDto? = null,
    val employeeNumber: String? = null,
    val roleName: String? = null,
    val departmentName: String? = null,
) {
    /** «Perfil completo»: los mismos 7 campos que cuenta la web. */
    val completeness: Int
        get() {
            val campos = listOf(telefono, curp, rfc, nss, fechaNacimiento, ciudad, estado)
            return Math.round(campos.count { it.isNotBlank() } * 100f / campos.size)
        }

    /** Qué campos faltan para el 100 %, con el nombre que ve la persona («CURP», «Fecha de nacimiento»). */
    val camposQueFaltan: List<String>
        get() = listOf(
            "Teléfono" to telefono,
            "CURP" to curp,
            "RFC" to rfc,
            "NSS" to nss,
            "Fecha de nacimiento" to fechaNacimiento,
            "Ciudad" to ciudad,
            "Estado" to estado,
        ).filter { it.second.isBlank() }.map { it.first }

    /** Nº de empleado con la misma cadena de respaldo que la web. */
    val acsEmployeeNumber: String
        get() = identity?.user?.employeeNumber
            ?: identity?.user?.companyEmployeeNumber
            ?: employeeNumber
            ?: "—"

    /** Texto de «Estado Integra». Si está vinculado, el nombre va en [integraLinkedName]. */
    val integraStatusLabel: String
        get() = when (identity?.status) {
            "linked" -> "Vinculado"
            "erp_only" -> "Tu número aún no está en control de acceso"
            "unlinked" -> "Sin número de empleado"
            else -> "—"
        }

    /**
     * Persona del control de acceso: el mismo nombre o id que antes iba
     * después de «Vinculado · ». Vacío si no está vinculada o no hay nombre.
     * Un `personName` vacío no cae al id: así lo armaba el renglón anterior.
     */
    val integraLinkedName: String
        get() {
            val id = identity
            if (id?.status != "linked") return ""
            return id.acsPerson?.personName ?: id.acsPerson?.personId ?: ""
        }
}

class MyProfileViewModel(app: android.app.Application) : AndroidViewModel(app) {
    private val repo = ConsoleRepository(app.applicationContext)
    private val identityRepo = ProfileIdentityRepository(app.applicationContext)
    private val _state = MutableStateFlow(MyProfileUiState())
    val state: StateFlow<MyProfileUiState> = _state

    init { load() }

    fun setField(field: String, value: String) {
        _state.update {
            when (field) {
                "telefono" -> it.copy(telefono = value)
                "fechaNacimiento" -> it.copy(fechaNacimiento = value)
                "direccion" -> it.copy(direccion = value)
                "colonia" -> it.copy(colonia = value)
                "ciudad" -> it.copy(ciudad = value)
                "estado" -> it.copy(estado = value)
                "codigoPostal" -> it.copy(codigoPostal = value)
                "pais" -> it.copy(pais = value)
                "curp" -> it.copy(curp = value)
                "rfc" -> it.copy(rfc = value)
                "ineNumero" -> it.copy(ineNumero = value)
                "nss" -> it.copy(nss = value)
                "contactoEmergenciaNombre" -> it.copy(contactoEmergenciaNombre = value)
                "contactoEmergenciaTelefono" -> it.copy(contactoEmergenciaTelefono = value)
                else -> it
            }
        }
    }

    fun load() {
        _state.update { it.copy(loading = true, error = null, saveMessage = null) }
        viewModelScope.launch {
            try {
                val me = withContext(Dispatchers.IO) { repo.myProfile() }
                // Integra y el contraste híbrido son opcionales: si no contestan,
                // el perfil se muestra igual (como en la web, con `.catch`).
                val hoy = CoreActivityKinds.todayInMexico()
                val identity = withContext(Dispatchers.IO) { identityRepo.myIdentityOrNull() }
                val hybrid = withContext(Dispatchers.IO) { identityRepo.hybridDayOrNull(hoy) }
                val p = me.perfil
                _state.update {
                    it.copy(
                        loading = false,
                        telefono = p?.telefono.orEmpty(),
                        fechaNacimiento = p?.fechaNacimiento.orEmpty().take(10),
                        direccion = p?.direccion.orEmpty(),
                        colonia = p?.colonia.orEmpty(),
                        ciudad = p?.ciudad.orEmpty(),
                        estado = p?.estado.orEmpty(),
                        codigoPostal = p?.codigoPostal.orEmpty(),
                        pais = p?.pais.orEmpty(),
                        curp = p?.curp.orEmpty(),
                        rfc = p?.rfc.orEmpty(),
                        ineNumero = p?.ineNumero.orEmpty(),
                        nss = p?.nss.orEmpty(),
                        contactoEmergenciaNombre = p?.contactoEmergenciaNombre.orEmpty(),
                        contactoEmergenciaTelefono = p?.contactoEmergenciaTelefono.orEmpty(),
                        profileStatus = p?.estatus,
                        identity = identity,
                        hybrid = hybrid?.items?.firstOrNull(),
                        employeeNumber = me.employeeNumber,
                        roleName = me.role?.nombre,
                        departmentName = me.department?.nombre,
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.toUserMessage("No se pudo cargar el perfil"))
                }
            }
        }
    }

    fun save() {
        val s = _state.value
        _state.update { it.copy(saving = true, saveMessage = null, error = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    repo.updateMyProfile(
                        UpdateUserProfileBody(
                            telefono = s.telefono.trim().ifBlank { null },
                            fechaNacimiento = s.fechaNacimiento.trim().ifBlank { null },
                            direccion = s.direccion.trim().ifBlank { null },
                            colonia = s.colonia.trim().ifBlank { null },
                            ciudad = s.ciudad.trim().ifBlank { null },
                            estado = s.estado.trim().ifBlank { null },
                            codigoPostal = s.codigoPostal.trim().ifBlank { null },
                            pais = s.pais.trim().ifBlank { null },
                            curp = s.curp.trim().ifBlank { null },
                            rfc = s.rfc.trim().ifBlank { null },
                            ineNumero = s.ineNumero.trim().ifBlank { null },
                            nss = s.nss.trim().ifBlank { null },
                            contactoEmergenciaNombre = s.contactoEmergenciaNombre.trim().ifBlank { null },
                            contactoEmergenciaTelefono = s.contactoEmergenciaTelefono.trim().ifBlank { null },
                        ),
                    )
                }
                _state.update { it.copy(saving = false, saveMessage = "Perfil guardado", saveSuccess = true) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        saving = false,
                        saveMessage = e.toUserMessage("No se pudo guardar"),
                        saveSuccess = false,
                    )
                }
            }
        }
    }
}

@Composable
fun MyProfileScreen(
    contentPadding: PaddingValues = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    onOpenOfflineQueue: (() -> Unit)? = null,
    /** Cierre de sesión: vive aquí, al final y con confirmación (ya no en la barra superior). */
    onLogout: (() -> Unit)? = null,
    /** «Mis accesos»: lo que el rol abre de sí mismo (`null` = no lo tiene, la fila no sale). */
    onOpenAsistencia: (() -> Unit)? = null,
    onOpenViaticos: (() -> Unit)? = null,
    onOpenNomina: (() -> Unit)? = null,
    /** «Mis recibos de nómina»: los recibos propios y su firma (todo el personal; null = no se ofrece). */
    onOpenRecibos: (() -> Unit)? = null,
    /** «Tu firma» (dirección): «Ver lo que espera tu firma» abre Aprobaciones (null = el rol no lo abre). */
    onOpenAprobaciones: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    var lecturaIaPermitida by remember(context) { mutableStateOf(PermisoLecturaIa.estaConcedido(context)) }
    val authRepo = remember(context) { AuthRepository(context) }
    val user = authRepo.loadSession()
    val vm: MyProfileViewModel = viewModel(
        factory = object : androidx.lifecycle.ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                MyProfileViewModel(context.applicationContext as android.app.Application) as T
        },
    )
    val profileState by vm.state.collectAsState()
    val isSuperAdmin = user?.isSuperAdmin == true
    var appLockEnabled by remember { mutableStateOf(AppLock.isEnabled(context)) }
    var confirmLogout by remember { mutableStateOf(false) }
    val lockAvailable = remember(context) { AppLock.canAuthenticate(context) }
    val Brand = NxColors.Brand
    val Slate = NxColors.Slate
    val Sub = NxColors.Muted

    // «Cuando no esté»: el servidor decide qué roles deciden aprobaciones (matriz de roles). Quien no, recibe 403 y no ve ni «Tus aprobaciones» ni «Cuando no esté».
    val delegacionesVm: DelegacionesViewModel? = if (DelegacionesRules.puedeDelegar(user)) {
        viewModel(
            key = "delegaciones-${user?.id}",
            factory = object : androidx.lifecycle.ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                    DelegacionesViewModel(context.applicationContext as android.app.Application) as T
            },
        )
    } else null
    val delegacionesEstado = delegacionesVm?.state?.collectAsState()?.value
    // Contador de recibos por firmar: se relee cada vez que Perfil vuelve a verse (al regresar de firmar ya no debe decir «1»).
    val recibosVm: mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosNominaListaViewModel? =
        if (onOpenRecibos != null) viewModel(key = "recibos-perfil") else null
    val recibosEstado = recibosVm?.state?.collectAsState()?.value ?: mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosListaUi()
    val ciclo = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(ciclo, recibosVm) {
        val observador = androidx.lifecycle.LifecycleEventObserver { _, evento ->
            if (evento == androidx.lifecycle.Lifecycle.Event.ON_RESUME) recibosVm?.cargar()
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    // «Mis datos» vive plegado: un muro de campos entre la foto y los ajustes era la pantalla de escritorio apilada.
    var datosAbiertos by rememberSaveable { mutableStateOf(false) }
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().padding(contentPadding),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        if (user == null) {
            item { Text("No hay sesión activa.", color = Sub) }
            return@LazyColumn
        }

        // ── Foto grande, nombre, puesto y equipo (dirección v2): sin tarjeta, sin banda ni insignias ──
        item {
            val (puesto, equipo) = PerfilV2Rules.puestoYEquipo(
                when {
                    isSuperAdmin -> "Administrador"
                    user.isClient -> "Portal de clientes"
                    user.isBranchUser -> "Portal de sucursal"
                    else -> user.role
                },
                user.department,
            )
            PerfilHero(nombre = user.nombre, fotoUrl = user.avatarUrl?.let { toAbsoluteAssetUrl(it) }, puesto = puesto, equipo = equipo)
        }

        // Dirección (Christian, Claudia) y cuentas de sistema no llevan expediente de RH ni checador.
        val cuentaDireccion = PlatformAccounts.isCeoEquivalentEmail(user.email) ||
            PlatformAccounts.isNonEmployeeEmail(user.email)
        // El rol de dirección (CEO) tampoco checa; ve «Tus aprobaciones». Quien puede decidir aprobaciones las ve y puede ofrecer «Cuando no esté».
        val sinChecador = cuentaDireccion || PlatformAccounts.esDireccion(user.email, user.roleKey)
        // Dirección lo ve siempre; el resto, cuando el servidor ya contestó que su rol sí decide aprobaciones (mientras carga, no se pinta para que no parpadee).
        val puedeDelegar = delegacionesVm != null && delegacionesEstado != null && !delegacionesEstado.noAplica &&
            (sinChecador || !delegacionesEstado.cargando)
        val conFirma = sinChecador || puedeDelegar
        // Posición del bloque «Mis datos» (hero + accesos + resumen; la semana y la firma van después), para llevar ahí a «Completar».
        // Las externas (Tere, Liz) tampoco checan (Adam, 17-12-2026): sin su semana de checadas.
        val conSemana = !sinChecador && !PlatformAccounts.esExterna(user.email, user.roleKey) && !user.isClient && !user.isBranchUser
        val conResumen = !profileState.loading && profileState.error == null && !cuentaDireccion
        val indiceDatos = 2 + (if (conResumen) 1 else 0)

        // ── Mis accesos: asistencia y horas, viáticos y gastos, recibos de nómina (cada uno con la tinta de su módulo) ──
        item(key = "accesos") {
            val oscuro = NxTheme.colors.isDark
            PerfilAccesos(
                listOfNotNull(
                    onOpenAsistencia?.let { PerfilAcceso("Mi asistencia y horas", "Entradas, salidas y comidas", Icons.Outlined.Schedule, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.KPIS_EQUIPO.key, oscuro), onClick = it) },
                    onOpenViaticos?.let { PerfilAcceso("Mis viáticos", "Lo que pediste y su estado", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Viaticos, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.VIATICOS.key, oscuro), onClick = it) },
                    // Lo propio: cada semana pagada deja un recibo que la persona revisa y firma desde aquí.
                    onOpenRecibos?.takeIf { !user.isClient && !user.isBranchUser }?.let { PerfilAcceso("Mis recibos de nómina", "Revisa y firma tu pago de cada semana", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Nomina, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.PAGOS_EMPLEADOS.key, oscuro), insignia = recibosEstado.pendientes, onClick = it) },
                    // Lo del equipo (dirección y contabilidad): la semana por pagar y los recibos que se emiten.
                    onOpenNomina?.let { PerfilAcceso("Nómina del equipo", "Pagos de la semana y recibos", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Nomina, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.PAGOS_EMPLEADOS.key, oscuro), onClick = it) },
                ),
            )
        }

        // ── Completitud, identidad ACS y asistencia de hoy ────────────────
        if (!profileState.loading && profileState.error == null && !cuentaDireccion) {
            item {
                ProfileCoreSummary(
                    state = profileState,
                    checa = !PlatformAccounts.esExterna(user.email, user.roleKey),
                    brand = Brand,
                    sub = Sub,
                    slate = Slate,
                    onCompletar = {
                        datosAbiertos = true
                        scope.launch { listState.animateScrollToItem(indiceDatos) }
                    },
                )
            }
        }

        // ── Mis datos: una fila que despliega Contacto · Domicilio · Documentos (ya no un muro de campos) ──
        item(key = "datos") {
            val abiertos = datosAbiertos || profileState.error != null
            val faltan = profileState.camposQueFaltan
            Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                NxGrupo {
                    NxFila(
                        principal = if (cuentaDireccion) "Contacto" else "Mis datos personales",
                        secundario = when {
                            profileState.loading -> "Cargando…"
                            cuentaDireccion -> "Teléfono y contacto de emergencia"
                            faltan.isEmpty() -> "Perfil completo"
                            else -> "Faltan ${faltan.size}: " + faltan.take(3).joinToString(", ").lowercase().replaceFirstChar { it.uppercase() }
                        },
                        inicio = { NxMosaico(mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.KPIS_EQUIPO.key, NxTheme.colors.isDark), Icons.Outlined.Badge, lado = 40.dp) },
                        fin = {
                            Icon(
                                if (abiertos) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                contentDescription = if (abiertos) "Ocultar" else "Mostrar",
                                tint = NxColors.Muted,
                            )
                        },
                        flecha = false,
                        separador = false,
                        onClick = { datosAbiertos = !datosAbiertos },
                    )
                }
                AnimatedVisibility(visible = abiertos) {
            NxCard {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    NxSectionTitle(
                        title = if (cuentaDireccion) "Contacto" else "Datos personales",
                        subtitle = if (cuentaDireccion) null else "Tus datos de contacto, domicilio y documentos.",
                    )
                    if (profileState.loading) {
                        CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally), color = NxColors.Brand)
                    } else {
                        profileState.error?.let { err ->
                            Text(err, color = NxColors.DangerText, style = MaterialTheme.typography.bodySmall)
                            TextButton(onClick = { vm.load() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                        }
                        ProfileField("Teléfono", profileState.telefono) { vm.setField("telefono", it) }
                        ProfileField("Contacto de emergencia", profileState.contactoEmergenciaNombre) {
                            vm.setField("contactoEmergenciaNombre", it)
                        }
                        ProfileField("Teléfono de emergencia", profileState.contactoEmergenciaTelefono) {
                            vm.setField("contactoEmergenciaTelefono", it)
                        }
                        if (!cuentaDireccion) {
                            NxSectionTitle(title = "Domicilio", modifier = Modifier.padding(top = 8.dp))
                            ProfileField("Dirección", profileState.direccion) { vm.setField("direccion", it) }
                            ProfileField("Colonia", profileState.colonia) { vm.setField("colonia", it) }
                            ProfileField("Ciudad", profileState.ciudad) { vm.setField("ciudad", it) }
                            ProfileField("Estado", profileState.estado) { vm.setField("estado", it) }
                            ProfileField("Código postal", profileState.codigoPostal) { vm.setField("codigoPostal", it) }
                            ProfileField("País", profileState.pais) { vm.setField("pais", it) }

                            NxSectionTitle(title = "Documentos", modifier = Modifier.padding(top = 8.dp))
                            DatePickerField(
                                label = "Fecha de nacimiento",
                                value = profileState.fechaNacimiento,
                                onValueChange = { vm.setField("fechaNacimiento", it) },
                            )
                            ProfileField("CURP", profileState.curp) { vm.setField("curp", it) }
                            ProfileField("RFC", profileState.rfc) { vm.setField("rfc", it) }
                            ProfileField("Número de INE", profileState.ineNumero) { vm.setField("ineNumero", it) }
                            ProfileField("NSS", profileState.nss) { vm.setField("nss", it) }
                        }
                        profileState.profileStatus?.takeIf { it.isNotBlank() }?.let { st ->
                            ProfileInfoRow("Estatus del perfil", NxStatusLabels.label(st), Brand, Sub)
                        }
                        if (!profileState.saveMessage.isNullOrBlank()) {
                            Text(
                                profileState.saveMessage!!,
                                color = if (profileState.saveSuccess) NxColors.SuccessText else NxColors.DangerText,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        NxPrimaryButton(
                            text = "Guardar perfil",
                            onClick = { vm.save() },
                            enabled = !profileState.loading,
                            loading = profileState.saving,
                        )
                    }
                }
            }
        
                }
            }
        }

        item {
            NxCard(contentPadding = PaddingValues(0.dp)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (user.department.isNotBlank()) ProfileInfoRow("Departamento", user.department, Brand, Sub)
                    if (user.email.isNotBlank()) ProfileInfoRow("Correo", user.email, Brand, Sub)
                }
            }
        }

        item(key = "ajustes") { PerfilAjustes() }

        // Capataz 13-12: el perfil abría con analítica. Primero lo tuyo (accesos, datos y ajustes); después la semana,
        // cómo apruebas y quién te cubre.
        // ── Tu semana (quien checa) · Tus aprobaciones y Cuando no esté (quien decide aprobaciones: lo cuenta el servidor) ──
        if (conSemana) {
            item(key = "semana") {
                val hoy = remember { NxReloj.hoyEn(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO) }
                val dias by androidx.compose.runtime.produceState<List<mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto>?>(initialValue = null, user.id) {
                    value = runCatching {
                        val lunes = PerfilV2Rules.lunesDe(hoy)
                        val rango = mx.nexara.mobile.nativeapp.data.console.ConsoleRepository(context).attendanceRange(lunes.toString(), lunes.plusDays(4).toString(), tryHierarchyFirst = false)
                        (rango.users?.firstOrNull { it.userId == user.id } ?: rango.users?.firstOrNull())?.days
                    }.getOrNull()
                }
                if (dias != null) {
                    val semana = PerfilV2Rules.semana(dias, hoy)
                    Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                        PerfilCifras(PerfilV2Rules.cifrasDeSemana(semana))
                        PerfilSemana(semana)
                    }
                }
            }
        }
        if (conFirma) {
            item(key = "firma") {
                // Lo decidido por semana lo cuenta el servidor (`workflow/mi-firma`): también entra lo aprobado en la computadora.
                val firmaVm: MiFirmaViewModel = viewModel(
                    key = "mi-firma-${user.id}",
                    factory = object : androidx.lifecycle.ViewModelProvider.Factory {
                        @Suppress("UNCHECKED_CAST")
                        override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                            MiFirmaViewModel(context.applicationContext as android.app.Application) as T
                    },
                )
                val firma by firmaVm.state.collectAsState()
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    PerfilCifras(firma.vista?.cifras.orEmpty(), titulo = "Esta semana")
                    PerfilFirma(
                        vista = firma.vista,
                        cargando = firma.cargando,
                        error = firma.error,
                        onReintentar = firmaVm::cargar,
                        onVerPendientes = onOpenAprobaciones,
                    )
                }
            }
        }
        if (puedeDelegar && delegacionesVm != null) {
            item(key = "cuando-no-este") { PerfilCuandoNoEsta(delegacionesVm) }
        }


        item {
            NxCard(contentPadding = PaddingValues(0.dp)) {
                Row(
                    Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(Modifier.weight(1f).padding(end = 12.dp)) {
                        Text("Bloqueo de app", fontWeight = FontWeight.SemiBold, color = Slate)
                        Text(
                            if (lockAvailable) {
                                "Biometría o PIN al volver a la app"
                            } else {
                                "No disponible en este dispositivo"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = Sub,
                        )
                    }
                    Switch(
                        checked = appLockEnabled,
                        enabled = lockAvailable,
                        onCheckedChange = { on ->
                            appLockEnabled = on
                            AppLock.setEnabled(context, on)
                        },
                    )
                }
            }
        }

        if (onOpenOfflineQueue != null) {
            item {
                NxCard(onClick = onOpenOfflineQueue, contentPadding = PaddingValues(16.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Cambios pendientes", style = MaterialTheme.typography.titleSmall, color = Slate)
                            Text(
                                "Ver y sincronizar lo que falta por enviar",
                                style = MaterialTheme.typography.bodySmall,
                                color = Sub,
                            )
                        }
                        Icon(
                            Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                            contentDescription = null,
                            tint = NxColors.Muted,
                        )
                    }
                }
            }
        }

        // ── Lo que puedes hacer (permisos traducidos) ────────────────────
        if (user.permissions.isNotEmpty()) {
            item {
                PermisosAmigables(
                    permisos = user.permissions,
                    accesoTotal = user.isSuperAdmin || PlatformAccounts.isCeoEquivalentEmail(user.email),
                    slate = Slate,
                    sub = Sub,
                    brand = Brand,
                )
            }
        }

        if (lecturaIaPermitida) {
            item {
                NxSecondaryButton(
                    text = "Dejar de leer mis fotos con IA",
                    onClick = {
                        PermisoLecturaIa.quitar(context)
                        lecturaIaPermitida = false
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        if (onLogout != null) {
            item {
                NxSecondaryButton(
                    text = "Cerrar sesión",
                    onClick = { confirmLogout = true },
                    contentColor = NxColors.DangerText,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        item {
            NxAppMetaFooter(
                onOpenPrivacy = { openExternalUrl(context, NexaraAppMeta.PRIVACY_URL) },
            )
        }

        item { Spacer(Modifier.height(24.dp)) }
    }

    if (confirmLogout && onLogout != null) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text("¿Cerrar sesión?") },
            text = { Text("Tendrás que volver a entrar con tu correo y contraseña.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmLogout = false
                    onLogout()
                }) { Text("Cerrar sesión", color = NxColors.DangerText, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = {
                TextButton(onClick = { confirmLogout = false }) { Text("Cancelar") }
            },
        )
    }
}

/** «hh:mm» en hora de México a partir de un instante ISO del servidor. */
private fun hhmmMexico(iso: String?): String? = iso?.takeIf { it.isNotBlank() }?.let { raw ->
    runCatching {
        java.time.Instant.parse(raw)
            .atZone(CoreActivityKinds.MEXICO)
            .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
    }.getOrNull()
}

/**
 * Espejo de las tarjetas de `/erp/my-profile`: KPI de perfil completo, ficha de
 * identidad ACS y el contraste de asistencia de hoy (checador ERP vs puertas).
 */
@Composable
private fun ProfileCoreSummary(
    state: MyProfileUiState,
    /** Las externas (Tere, Liz) no checan: sin control de acceso ni asistencia de hoy. */
    checa: Boolean = true,
    brand: Color,
    sub: Color,
    slate: Color,
    onCompletar: () -> Unit = {},
) {
    val pct = state.completeness
    val pctColor = when {
        pct >= 80 -> NxColors.SuccessText
        pct >= 50 -> NxColors.WarningText
        else -> NxColors.DangerText
    }
    NxCard(contentPadding = PaddingValues(0.dp)) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Perfil completo", style = MaterialTheme.typography.titleMedium, color = slate)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    NxFormatoCampo.porcentaje(pct),
                    style = MaterialTheme.typography.headlineSmall,
                    color = pctColor,
                )
                LinearProgressIndicator(
                    progress = { pct / 100f },
                    modifier = Modifier.weight(1f).height(8.dp).clip(NxShapes.Pill),
                    color = pctColor,
                    trackColor = NxColors.Border,
                )
            }
            // Qué falta y cómo completarlo: el porcentaje solo no dice qué hacer.
            val faltan = state.camposQueFaltan
            if (faltan.isEmpty()) {
                Text("Tienes todos tus datos al día.", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            } else {
                Text(
                    "Te falta: ${faltan.joinToString(", ")}.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
                NxSecondaryButton(text = "Completar mis datos", onClick = onCompletar, modifier = Modifier.fillMaxWidth())
            }

            HorizontalDivider()

            ProfileInfoRow("Departamento", state.departmentName ?: "—", brand, sub)
            ProfileInfoRow("Rol", state.roleName ?: "—", brand, sub)
            ProfileInfoRow("Nº de empleado", state.acsEmployeeNumber, brand, sub)
            if (checa) {
                ProfileInfoRow("Control de acceso", state.integraStatusLabel, brand, sub)
                if (state.identity?.status == "linked" && state.integraLinkedName.isNotEmpty()) {
                    ProfileInfoRow("Nombre", state.integraLinkedName, brand, sub)
                }

                HorizontalDivider()

                Text("Acceso y asistencia (hoy)", fontWeight = FontWeight.SemiBold, color = slate)
                val erp = state.hybrid?.erp
                val acs = state.hybrid?.acs
                if (erp?.checkIn != null) {
                    ProfileInfoRow("Entrada", hhmmMexico(erp.checkIn) ?: "—", brand, sub)
                    hhmmMexico(erp.checkOut)?.let { ProfileInfoRow("Salida", it, brand, sub) }
                } else {
                    ProfileInfoRow("Checador de la app", "Sin entrada", brand, sub)
                }
                if (acs?.firstAt != null) {
                    ProfileInfoRow("Pases en puertas", "${acs.passes ?: 0} pases", brand, sub)
                    ProfileInfoRow("Puerta", acs.firstDoor ?: "puerta", brand, sub)
                    ProfileInfoRow("Hora", hhmmMexico(acs.firstAt) ?: "—", brand, sub)
                } else if (state.identity?.status == "linked") {
                    ProfileInfoRow("Pases en puertas", "Sin pases hoy", brand, sub)
                } else {
                    ProfileInfoRow("Pases en puertas", "Sin vincular", brand, sub)
                }
                Text(
                    "El checador de la app es el que cuenta para tu nómina.",
                    style = MaterialTheme.typography.bodySmall,
                    color = sub,
                )
                if (state.identity?.status != "linked") {
                    Text(
                        // El texto de la API es para administradores (Integra, employeeNo); aquí va el del empleado.
                        "Pide a RH que vincule tu número de empleado con el control de acceso.",
                        style = MaterialTheme.typography.bodySmall,
                        color = sub,
                    )
                }
            }
        }
    }
}

/** «Lo que puedes hacer»: permisos por módulo en lenguaje llano; lo heredado de otros paneles, plegado. */
@Composable
private fun PermisosAmigables(
    permisos: List<String>,
    accesoTotal: Boolean,
    slate: Color,
    sub: Color,
    brand: Color,
) {
    val grupos = remember(permisos) { PermissionLabels.agrupar(permisos) }
    val core = grupos.filter { it.modulo.core }
    val otros = grupos.filter { !it.modulo.core }
    var verOtros by remember { mutableStateOf(false) }
    NxCard(contentPadding = PaddingValues(0.dp)) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Lo que puedes hacer", fontWeight = FontWeight.SemiBold, color = slate)
            Text(
                if (accesoTotal) "Tienes acceso completo de dirección a NEXARA." else "Según tu puesto en la empresa.",
                style = MaterialTheme.typography.bodySmall,
                color = sub,
            )
            core.forEach { g -> PermisoFila(g, slate, sub, brand) }
            if (otros.isNotEmpty()) {
                TextButton(onClick = { verOtros = !verOtros }) {
                    Text(
                        if (verOtros) "Ocultar módulos fuera de la app" else "Ver módulos fuera de la app (${otros.size})",
                        color = brand,
                    )
                }
                if (verOtros) otros.forEach { g -> PermisoFila(g, slate, sub, brand) }
            }
        }
    }
}

@Composable
private fun PermisoFila(grupo: PermissionLabels.Grupo, slate: Color, sub: Color, brand: Color) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(NxColors.Sunken)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(if (grupo.modulo.core) brand else sub),
        )
        Column(Modifier.weight(1f)) {
            Text(grupo.modulo.nombre, fontWeight = FontWeight.SemiBold, color = slate, fontSize = 15.sp)
            Text(PermissionLabels.unirAcciones(grupo.acciones), style = MaterialTheme.typography.bodySmall, color = sub)
        }
    }
}

@Composable
private fun ProfileInfoRow(label: String, value: String, brand: Color, sub: Color) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = sub)
        Text(value, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
    }
}

@Composable
private fun ProfileField(label: String, value: String, onValueChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = label != "Dirección",
        textStyle = MaterialTheme.typography.bodyMedium,
        shape = NxShapes.Field,
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = NxColors.Brand,
            unfocusedBorderColor = NxColors.BorderStrong,
            focusedContainerColor = NxColors.Card,
            unfocusedContainerColor = NxColors.Card,
        ),
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
    )
}
