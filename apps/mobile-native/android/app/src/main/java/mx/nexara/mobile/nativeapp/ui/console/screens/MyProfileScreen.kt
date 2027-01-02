package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.material3.MaterialTheme
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Feedback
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
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.outlined.CloudSync
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.runtime.mutableLongStateOf
import mx.nexara.mobile.nativeapp.data.SessionRevision
import mx.nexara.mobile.nativeapp.ui.console.perfil.CargaPerfil
import mx.nexara.mobile.nativeapp.ui.console.perfil.FotoPerfilEstado
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilAccesosPremium
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilAvisosContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilAyudaContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilChipUi
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilContrasenaContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilDispositivosContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilHeroPremium
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilHoja
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilNumerosPremium
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPrefUi
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPremiumRules
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPremiumViewModel
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPreferenciasPremium
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPrivacidadContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilSeguridadContenido
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilSoporte
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilTileUi
import mx.nexara.mobile.nativeapp.ui.console.perfil.rememberPerfilFotoAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnlaceAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.theme.NxPreferencias

/**
 * Pantalla nativa para "Mi perfil" — sesión local + datos editables vía API.
 */
data class MyProfileUiState(
    val loading: Boolean = true,
    /** Los datos ya llegaron del servidor al menos una vez. Sin eso no se guarda (ver `PerfilPremiumRules.puedeGuardarDatos`). */
    val cargado: Boolean = false,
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
    /** Su puesto, el mismo que ven los demás; vacío = se usa el rol. */
    val puesto: String? = null,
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
        // Integra y el contraste híbrido son opcionales y a veces tardan: tus datos salen sin esperarlos.
        viewModelScope.launch {
            val hybrid = withContext(Dispatchers.IO) { identityRepo.hybridDayOrNull(CoreActivityKinds.todayInMexico()) }
            _state.update { it.copy(hybrid = hybrid?.items?.firstOrNull()) }
        }
        viewModelScope.launch {
            val identity = withContext(Dispatchers.IO) { identityRepo.myIdentityOrNull() }
            _state.update { it.copy(identity = identity) }
        }
        viewModelScope.launch {
            try {
                val me = withContext(Dispatchers.IO) { repo.myProfile() }
                val p = me.perfil
                _state.update {
                    it.copy(
                        loading = false,
                        cargado = true,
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
                        employeeNumber = me.employeeNumber,
                        roleName = me.role?.nombre,
                        puesto = me.puesto?.trim()?.ifEmpty { null },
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
        // Manda todos los campos: con el perfil sin leer irían vacíos y el servidor borraría lo que ya había.
        if (!PerfilPremiumRules.puedeGuardarDatos(s.cargado, s.loading, s.saving, s.error)) return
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
    /** «Mis recibos de nómina»: los recibos propios y su firma (todo el personal; null = no se ofrece). */
    onOpenRecibos: (() -> Unit)? = null,
    /** «Vacaciones y permisos»: pedir días y ver si ya se autorizaron (null = no se ofrece). */
    onOpenAusencias: (() -> Unit)? = null,
    /** «Mis incidencias»: lo registrado a tu nombre y tu versión. */
    onOpenIncidencias: (() -> Unit)? = null,
    /** «Mi gente»: dar de alta y corregir a quien le reporta. Solo sale si la API dice que puede y no tiene «Usuarios». */
    onOpenMiGente: (() -> Unit)? = null,
    /** «Organigrama»: quién reporta a quién (null = cuenta de cliente, o ya lo tiene en Usuarios). */
    onOpenOrganigrama: (() -> Unit)? = null,
    /** «Tu firma» (dirección): «Ver lo que espera tu firma» abre Aprobaciones (null = el rol no lo abre). */
    onOpenAprobaciones: (() -> Unit)? = null,
    /** «Lo tuyo hoy» (6.6): cada cifra abre su módulo. Vivía en Inicio; aquí va igual que en iOS (24-12-2026). */
    onAbrirLoTuyo: (String) -> Unit = {},
) {
    val context = LocalContext.current
    // Sube con el «Reintentar» del perfil: vuelve a pedir también lo que falla en silencio (lo tuyo de hoy y la semana).
    var intento by remember { androidx.compose.runtime.mutableIntStateOf(0) }
    // Solo quien es de campo; si falla o la API aún no lo tiene, el bloque no sale.
    val loTuyo by androidx.compose.runtime.produceState<mx.nexara.mobile.nativeapp.data.api.PerfilUnicoDto?>(null, context, intento) {
        value = try {
            mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(context.applicationContext).miPerfilUnico()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Al reintentar, lo que ya se había leído se queda si la red vuelve a fallar.
            value
        }
    }
    var lecturaIaPermitida by remember(context) { mutableStateOf(PermisoLecturaIa.estaConcedido(context)) }
    val authRepo = remember(context) { AuthRepository(context) }
    // La sesión se relee cuando cambia (foto nueva, módulos…): guardarla sube `SessionRevision`.
    val revisionSesion by SessionRevision.valor.collectAsState()
    val user = remember(revisionSesion) { authRepo.loadSession() }
    val vm: MyProfileViewModel = viewModel(
        factory = object : androidx.lifecycle.ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                MyProfileViewModel(context.applicationContext as android.app.Application) as T
        },
    )
    val profileState by vm.state.collectAsState()
    // Foto, números del mes, avisos, dispositivos y contraseña: sus llamadas viven en su propio ViewModel.
    val perfilVm: PerfilPremiumViewModel = viewModel(
        factory = object : androidx.lifecycle.ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                PerfilPremiumViewModel(context.applicationContext as android.app.Application) as T
        },
    )
    val perfil by perfilVm.estado.collectAsState()
    val fotoAcciones = rememberPerfilFotoAcciones(onFoto = perfilVm::subirFoto, onDenegado = perfilVm::fotoDenegada)
    val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
    val isSuperAdmin = user?.isSuperAdmin == true
    var appLockEnabled by remember { mutableStateOf(AppLock.isEnabled(context)) }
    var appLockTimeout by remember { mutableStateOf(AppLock.getTimeout(context)) }
    var confirmLogout by remember { mutableStateOf(false) }
    var confirmEliminarCuenta by remember { mutableStateOf(false) }
    var selectorFoto by remember { mutableStateOf(false) }
    // Las páginas de «Preferencias» son hojas a casi pantalla completa; Seguridad abre otras dos encima (contraseña, dispositivos).
    var pagina by rememberSaveable { mutableStateOf<String?>(null) }
    var subpagina by rememberSaveable { mutableStateOf<String?>(null) }
    var mensajeSoporte by remember { mutableStateOf<String?>(null) }
    val puedeDarDeAlta by androidx.compose.runtime.produceState(false, context, onOpenMiGente != null, intento) {
        value = onOpenMiGente != null && try {
            mx.nexara.mobile.nativeapp.data.console.PersonalRepository(context).api.contexto().puede == true
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
            // Al reintentar, lo que ya se había leído se queda si la red vuelve a fallar.
            value
        }
    }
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
    // Dirección (Christian, Claudia) y cuentas de sistema no llevan expediente de RH ni checador.
    val cuentaDireccion = user != null &&
        (PlatformAccounts.isCeoEquivalentEmail(user.email) || PlatformAccounts.isNonEmployeeEmail(user.email))
    // El rol de dirección (CEO) tampoco checa; ve «Tus aprobaciones». Quien puede decidir aprobaciones las ve y puede ofrecer «Cuando no esté».
    val sinChecador = cuentaDireccion || (user != null && PlatformAccounts.esDireccion(user.email, user.roleKey))
    // Dirección lo ve siempre; el resto, cuando el servidor ya contestó que su rol sí decide aprobaciones (mientras carga, no se pinta para que no parpadee).
    val puedeDelegar = delegacionesVm != null && delegacionesEstado != null && !delegacionesEstado.noAplica &&
        (sinChecador || !delegacionesEstado.cargando)
    val conFirma = sinChecador || puedeDelegar
    // «Tus aprobaciones»: lo decidido por semana lo cuenta el servidor (`workflow/mi-firma`; también entra lo aprobado en la
    // computadora). Su modelo vive en la pantalla y no dentro de su bloque: así el «Reintentar» del perfil también lo vuelve a pedir.
    val firmaVm: MiFirmaViewModel? = if (user != null && conFirma) {
        viewModel(
            key = "mi-firma-${user.id}",
            factory = object : androidx.lifecycle.ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                    MiFirmaViewModel(context.applicationContext as android.app.Application) as T
            },
        )
    } else null
    val firma = firmaVm?.state?.collectAsState()?.value
    // Sin señal fallan todas las lecturas a la vez: el perfil lo dice una vez y su «Reintentar» vuelve a pedir el perfil
    // y lo que tampoco llegó. Lo que sí cargó se queda como está (sin parpadeos).
    val volverAPedir: () -> Unit = {
        vm.load()
        if (perfil.numeros is CargaPerfil.Error) perfilVm.cargarNumeros()
        if (perfil.avisos is CargaPerfil.Error) perfilVm.cargarAvisos()
        if (perfil.dispositivos is CargaPerfil.Error) perfilVm.cargarDispositivos()
        if (delegacionesEstado?.error != null) delegacionesVm?.cargar()
        if (firma != null && !firma.cargando && (firma.vista == null || firma.error != null)) firmaVm?.cargar()
        recibosVm?.cargar()
        intento++
    }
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
    // Posición de cada bloque en la lista (se llena al armarla): «Completar mis datos» y el mosaico «Mis datos» llevan ahí.
    val indices = remember { HashMap<String, Int>() }
    // Cuenta bloqueada por demasiados intentos de contraseña: el botón se reactiva solo cuando pasa el tiempo.
    var ahoraMs by remember { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(perfil.contrasena.bloqueadaHastaMs) {
        val hasta = perfil.contrasena.bloqueadaHastaMs ?: return@LaunchedEffect
        while (NxReloj.ahoraMs() < hasta) {
            ahoraMs = NxReloj.ahoraMs()
            kotlinx.coroutines.delay(1_000)
        }
        ahoraMs = NxReloj.ahoraMs()
    }
    val oscuro = NxTheme.colors.isDark
    val hoyMx = remember { NxReloj.hoyEn(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO) }
    // Lo checado de lunes a domingo: lo dicen «Asistencia y horas» y «Tu semana». Quien no checa no lo pide.
    val diasDeLaSemana by androidx.compose.runtime.produceState<List<mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto>?>(initialValue = null, user?.id, intento) {
        val quien = user ?: return@produceState
        val checaSemana = !PlatformAccounts.isCeoEquivalentEmail(quien.email) && !PlatformAccounts.isNonEmployeeEmail(quien.email) &&
            !PlatformAccounts.esDireccion(quien.email, quien.roleKey) && !PlatformAccounts.esExterna(quien.email, quien.roleKey) &&
            !quien.isClient && !quien.isBranchUser
        if (!checaSemana) return@produceState
        value = try {
            val lunes = PerfilV2Rules.lunesDe(hoyMx)
            val rango = mx.nexara.mobile.nativeapp.data.console.ConsoleRepository(context).attendanceRange(lunes.toString(), lunes.plusDays(6).toString(), tryHierarchyFirst = false)
            (rango.users?.firstOrNull { it.userId == quien.id } ?: rango.users?.firstOrNull())?.days
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Al reintentar, la semana que ya se había leído se queda si la red vuelve a fallar.
            value
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().nxFondoProfundo().padding(contentPadding),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        if (user == null) {
            item { Text("No hay sesión activa.", color = Sub) }
            return@LazyColumn
        }
        var posicion = 0
        fun bloque(clave: String, contenido: @Composable androidx.compose.foundation.lazy.LazyItemScope.() -> Unit) {
            indices[clave] = posicion++
            item(key = clave, content = contenido)
        }

        // Con el aviso del perfil en pantalla (va en «Mis datos»), o mientras el perfil carga, lo que tampoco cargó no pinta el suyo.
        val unSoloAviso = PerfilPremiumRules.unSoloAviso(profileState.loading, profileState.error)
        // Las externas (Tere, Liz) tampoco checan (Adam, 17-12-2026): sin su semana de checadas.
        val conSemana = !sinChecador && !PlatformAccounts.esExterna(user.email, user.roleKey) && !user.isClient && !user.isBranchUser
        val conResumen = !profileState.loading && profileState.error == null && !cuentaDireccion
        val irADatos: () -> Unit = {
            datosAbiertos = true
            scope.launch { indices["datos"]?.let { listState.animateScrollToItem(it) } }
        }

        // ── Foto con su anillo de perfil completo, nombre, puesto, equipo y chips de jornada y número ──
        bloque("hero") {
            val (puesto, equipo) = PerfilV2Rules.puestoYEquipo(
                when {
                    user.isClient -> "Portal de clientes"
                    user.isBranchUser -> "Portal de sucursal"
                    else -> PerfilV2Rules.puestoLegible(profileState.puesto ?: user.role, isSuperAdmin)
                },
                user.department,
            )
            // Mientras carga no se enseña el rol de la sesión: la «Encargada comercial» salía un momento como «Administrativo».
            val puestoVisible = if (profileState.loading && profileState.puesto == null && !user.isClient && !user.isBranchUser) " " else puesto
            val checa = !sinChecador && !PlatformAccounts.esExterna(user.email, user.roleKey)
            val entrada = hhmmMexico(profileState.hybrid?.erp?.checkIn)
            val salida = hhmmMexico(profileState.hybrid?.erp?.checkOut)
            val jornada = if (checa) PerfilPremiumRules.chipJornada(entrada, salida) else null
            val chips = listOfNotNull(
                jornada?.let { PerfilChipUi(it, if (salida == null) NxTone.Success else NxTone.Neutral, punto = true) },
                if (cuentaDireccion) null else PerfilPremiumRules.chipNumeroEmpleado(profileState.acsEmployeeNumber)?.let { PerfilChipUi(it) },
            )
            PerfilHeroPremium(
                nombre = user.nombre,
                fotoUrl = user.avatarUrl?.let { toAbsoluteAssetUrl(it) },
                puesto = puestoVisible,
                equipo = equipo,
                fraccionPerfil = if (conResumen) PerfilPremiumRules.fraccionPerfil(profileState.completeness) else null,
                chips = chips,
                subiendoFoto = perfil.foto is FotoPerfilEstado.Subiendo,
                errorFoto = (perfil.foto as? FotoPerfilEstado.Error)?.mensaje,
                // El portal de clientes y de sucursal no abre «me/foto» (401): sin botón de cámara.
                onCambiarFoto = if (perfil.aplica) ({ selectorFoto = true }) else null,
                onDescartarErrorFoto = perfilVm::descartarErrorFoto,
            )
        }

        // ── Lo tuyo hoy: actividades, viáticos, vehículo, herramienta, kit y rendimiento de quien es de campo ──
        loTuyo?.takeIf { mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilUnicoRules.mostrar(it) }?.let { mio ->
            bloque("lo-tuyo") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSectionTitle(title = "Lo tuyo hoy")
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxMetricStrip(
                        items = mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilUnicoRules.visibles(mio),
                        onSelect = onAbrirLoTuyo,
                    )
                }
            }
        }

        // ── Mis números del mes (quien no se mide, no ve la tarjeta) ──
        if (perfil.numeros !is CargaPerfil.NoAplica && !(unSoloAviso && perfil.numeros is CargaPerfil.Error)) {
            bloque("numeros") {
                PerfilNumerosPremium(
                    etiquetaMes = PerfilPremiumRules.etiquetaMes(perfil.mes, perfil.hoy),
                    carga = perfil.numeros,
                    puedeAtras = PerfilPremiumRules.mesAnterior(perfil.mes) != null,
                    puedeAdelante = PerfilPremiumRules.mesSiguiente(perfil.mes, perfil.hoy) != null,
                    onAnterior = perfilVm::mesAnterior,
                    onSiguiente = perfilVm::mesSiguiente,
                    onReintentar = { perfilVm.cargarNumeros() },
                )
            }
        }

        // ── Mis accesos: asistencia y horas, viáticos, recibos de nómina y datos (cada uno con la tinta de su módulo) ──
        bloque("accesos") {
            PerfilAccesosPremium(
                listOfNotNull(
                    onOpenAsistencia?.let { PerfilTileUi("Asistencia y horas", diasDeLaSemana?.let { PerfilV2Rules.textoTotal(PerfilV2Rules.totalMinutos(PerfilV2Rules.semana(it, hoyMx))) } ?: "Entradas, salidas y comidas", Icons.Outlined.Schedule, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.KPIS_EQUIPO.key, oscuro), onClick = it) },
                    onOpenViaticos?.let { PerfilTileUi("Mis viáticos", "Pide y comprueba tus gastos", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Viaticos, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.VIATICOS.key, oscuro), onClick = it) },
                    // Lo propio: cada semana pagada deja un recibo que la persona revisa y firma desde aquí.
                    onOpenRecibos?.takeIf { !user.isClient && !user.isBranchUser }?.let {
                        PerfilTileUi(
                            "Mis recibos de nómina",
                            when (recibosEstado.pendientes) {
                                0 -> "Nada por firmar"
                                1 -> "1 recibo por firmar"
                                else -> "${recibosEstado.pendientes} recibos por firmar"
                            },
                            mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Nomina,
                            mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.PAGOS_EMPLEADOS.key, oscuro),
                            insignia = recibosEstado.pendientes,
                            onClick = it,
                        )
                    },
                    onOpenAusencias?.takeIf { !user.isClient && !user.isBranchUser }?.let {
                        PerfilTileUi("Vacaciones y permisos", "Pide días o salir antes", Icons.Outlined.CalendarMonth, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.REUNIONES.key, oscuro), onClick = it)
                    },
                    onOpenIncidencias?.takeIf { !user.isClient && !user.isBranchUser }?.let {
                        PerfilTileUi("Mis incidencias", "Lo registrado a tu nombre y tu versión", Icons.Outlined.Feedback, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.USUARIOS.key, oscuro), onClick = it)
                    },
                    onOpenMiGente?.takeIf { puedeDarDeAlta }?.let {
                        PerfilTileUi("Mi gente", "Da de alta y corrige a quien te reporta", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Usuarios, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.USUARIOS.key, oscuro), onClick = it)
                    },
                    onOpenOrganigrama?.let {
                        PerfilTileUi("Organigrama", "Quién reporta a quién", Icons.Outlined.AccountTree, mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.USUARIOS.key, oscuro), onClick = it)
                    },
                ),
            )
        }

        // ── Completitud, identidad ACS y asistencia de hoy ────────────────
        if (conResumen) {
            bloque("trabajo") {
                ProfileCoreSummary(
                    state = profileState,
                    checa = !PlatformAccounts.esExterna(user.email, user.roleKey),
                    brand = Brand,
                    sub = Sub,
                    slate = Slate,
                    conCabecera = false,
                    onCompletar = irADatos,
                )
            }
        }

        // ── Mis datos: una fila que despliega Contacto · Domicilio · Documentos (ya no un muro de campos) ──
        bloque("datos") {
            // El perfil no llegó: un aviso y su «Reintentar», que vuelve a pedir todo. Sin los datos en pantalla no se
            // ofrece «Guardar perfil»: con los campos vacíos borraba teléfono, CURP y domicilio.
            val errorDeCarga = profileState.error
            val abiertos = datosAbiertos
            if (errorDeCarga != null) {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock(message = errorDeCarga, onRetry = volverAPedir)
            } else {
                val faltan = profileState.camposQueFaltan
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    NxGrupo(vidrio = true) {
                        NxFila(
                            principal = "Mis datos",
                            secundario = when {
                                profileState.loading -> "Cargando…"
                                cuentaDireccion -> "Teléfono y contacto de emergencia"
                                faltan.isEmpty() -> "Perfil completo"
                                // Lo que falta ya lo dice la tarjeta de arriba, con sus nombres.
                                else -> "Contacto, domicilio y documentos"
                            },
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
        }

        bloque("departamento-correo") {
            NxCard(contentPadding = PaddingValues(0.dp)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (user.department.isNotBlank()) ProfileInfoRow("Departamento", user.department, Brand, Sub)
                    if (user.email.isNotBlank()) ProfileInfoRow("Correo", user.email, Brand, Sub)
                }
            }
        }

        // Capataz 13-12: el perfil abría con analítica. Primero lo tuyo (accesos, datos y ajustes); después la semana,
        // cómo apruebas y quién te cubre.
        // ── Tu semana (quien checa) · Tus aprobaciones y Cuando no esté (quien decide aprobaciones: lo cuenta el servidor) ──
        // Sin la semana (aún no llega, o no se pudo leer) el bloque no entra a la lista: vacío dejaba doble espacio.
        val diasLeidos = diasDeLaSemana
        if (conSemana && diasLeidos != null) {
            bloque("semana") {
                val semana = PerfilV2Rules.semana(diasLeidos, hoyMx)
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    PerfilCifras(PerfilV2Rules.cifrasDeSemana(semana))
                    PerfilSemana(semana)
                }
            }
        }
        val firmaFallo = firma != null && firma.vista == null && !firma.cargando
        if (conFirma && firmaVm != null && firma != null && !(unSoloAviso && firmaFallo)) {
            bloque("firma") {
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    PerfilCifras(firma.vista?.cifras.orEmpty(), titulo = "Esta semana")
                    PerfilFirma(
                        vista = firma.vista,
                        cargando = firma.cargando,
                        error = firma.error,
                        onReintentar = { firmaVm.cargar() },
                        onVerPendientes = onOpenAprobaciones,
                    )
                }
            }
        }
        val delegacionesFallo = delegacionesEstado != null && delegacionesEstado.error != null &&
            delegacionesEstado.dadas.isEmpty() && delegacionesEstado.recibidas.isEmpty()
        if (puedeDelegar && delegacionesVm != null && !(unSoloAviso && delegacionesFallo)) {
            bloque("cuando-no-este") { PerfilCuandoNoEsta(delegacionesVm) }
        }

        // ── Lo que puedes hacer (permisos traducidos) ────────────────────
        if (user.permissions.isNotEmpty()) {
            bloque("permisos") {
                PermisosAmigables(
                    permisos = user.permissions,
                    accesoTotal = user.isSuperAdmin || PlatformAccounts.isCeoEquivalentEmail(user.email),
                )
            }
        }

        // ── Preferencias: Avisos · Seguridad · Apariencia · Cambios pendientes · Ayuda · Privacidad ──
        bloque("preferencias") {
            val tema by NxPreferencias.tema.collectAsState()
            val escala by NxPreferencias.escala.collectAsState()
            fun tinta(f: NxFamiliaModulo, variacion: Double = 0.0) = NxTintas.deModulo(f, variacion, oscuro)
            val filas = buildList {
                if (perfil.aplica) {
                    add(PerfilPrefUi("Avisos", PerfilPremiumRules.resumenAvisos((perfil.avisos as? CargaPerfil.Listo)?.datos), Icons.Outlined.Notifications, tinta(NxFamiliaModulo.RECURSOS)) { pagina = "avisos" })
                }
                add(
                    PerfilPrefUi(
                        "Seguridad",
                        PerfilPremiumRules.resumenSeguridad(appLockEnabled && lockAvailable, lockAvailable, PerfilPremiumRules.cuandoPide(appLockTimeout.label)),
                        Icons.Outlined.Shield,
                        tinta(NxFamiliaModulo.EQUIPO),
                    ) { pagina = "seguridad" },
                )
                add(PerfilPrefUi("Apariencia", "${tema.etiqueta} · letra ${NxPreferencias.ETIQUETAS_ESCALA[PerfilV2Rules.pasoDeEscala(escala)].lowercase()}", Icons.Outlined.Palette, tinta(NxFamiliaModulo.DINERO)) { pagina = "apariencia" })
                if (onOpenOfflineQueue != null) {
                    add(PerfilPrefUi("Cambios pendientes", "Ver y sincronizar lo que falta por enviar", Icons.Outlined.CloudSync, tinta(NxFamiliaModulo.PLATAFORMA), onOpenOfflineQueue))
                }
                add(PerfilPrefUi("Ayuda y soporte", "Escríbenos si algo no funciona", Icons.AutoMirrored.Outlined.HelpOutline, tinta(NxFamiliaModulo.CLIENTES_OBRA)) { pagina = "ayuda" })
                add(PerfilPrefUi("Privacidad y datos", "Aviso de privacidad y lectura de fotos con IA", Icons.Outlined.PrivacyTip, tinta(NxFamiliaModulo.PLATAFORMA, 14.0)) { pagina = "privacidad" })
            }
            PerfilPreferenciasPremium(filas)
        }

        if (onLogout != null) {
            bloque("cerrar-sesion") {
                NxSecondaryButton(
                    text = "Cerrar sesión",
                    onClick = { confirmLogout = true },
                    contentColor = NxColors.DangerText,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // Apple lo exige (5.1.1(v)): la baja se pide desde la app y se gestiona en la web, porque las cuentas las crea la organización.
        bloque("eliminar-cuenta") {
            NxEnlaceAcceso(
                texto = "Eliminar mi cuenta",
                onClick = { confirmEliminarCuenta = true },
                color = NxTheme.colors.fg2,
            )
        }

        bloque("pie") {
            NxAppMetaFooter(
                onOpenPrivacy = { openExternalUrl(context, NexaraAppMeta.PRIVACY_URL) },
            )
        }

        item { Spacer(Modifier.height(24.dp)) }
    }

    // ── Elegir de dónde viene la foto ──
    if (selectorFoto) {
        NxSheet(onDismiss = { selectorFoto = false }, titulo = "Foto de perfil", subtitulo = "Se ve en tu perfil, en el chat y en tus actividades") {
            NxGrupo {
                NxFila(
                    principal = "Tomar una foto",
                    secundario = "Con la cámara del teléfono",
                    inicio = { NxMosaico(NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 0.0, oscuro), Icons.Outlined.PhotoCamera, lado = 40.dp) },
                    onClick = {
                        selectorFoto = false
                        fotoAcciones.tomarFoto()
                    },
                )
                NxFila(
                    principal = "Elegir de la galería",
                    secundario = "JPG, PNG o WebP; se ajusta sola",
                    inicio = { NxMosaico(NxTintas.deModulo(NxFamiliaModulo.CLIENTES_OBRA, 0.0, oscuro), Icons.Outlined.PhotoLibrary, lado = 40.dp) },
                    onClick = {
                        selectorFoto = false
                        fotoAcciones.elegirDeGaleria()
                    },
                    separador = false,
                )
            }
        }
    }

    // ── Páginas de Preferencias ──
    val ahora = remember(pagina, subpagina, perfil.dispositivos) { NxReloj.ahora() }
    when (pagina) {
        "avisos" -> PerfilHoja(onDismiss = { pagina = null }, titulo = "Avisos") {
            PerfilAvisosContenido(
                avisos = perfil.avisos,
                enVuelo = perfil.avisosEnVuelo,
                error = perfil.avisosError,
                onCategoria = perfilVm::cambiarAviso,
                onSilencioActivo = { perfilVm.cambiarNoMolestar(activo = it) },
                onDesde = { perfilVm.cambiarNoMolestar(desde = it) },
                onHasta = { perfilVm.cambiarNoMolestar(hasta = it) },
                onReintentar = perfilVm::cargarAvisos,
                onDescartarError = perfilVm::descartarErrorAvisos,
            )
        }
        "seguridad" -> PerfilHoja(onDismiss = { pagina = null }, titulo = "Seguridad") {
            PerfilSeguridadContenido(
                bloqueoActivo = appLockEnabled,
                disponible = lockAvailable,
                timeout = appLockTimeout,
                modelo = PerfilPremiumRules.nombreTelefono(android.os.Build.MANUFACTURER, android.os.Build.MODEL),
                conCuenta = perfil.aplica,
                resumenContrasena = "Al cambiarla se cierran tus otras sesiones",
                resumenDispositivos = PerfilPremiumRules.resumenDispositivos((perfil.dispositivos as? CargaPerfil.Listo)?.datos),
                onBloqueo = { on ->
                    appLockEnabled = on
                    AppLock.setEnabled(context, on)
                },
                onTimeout = { t ->
                    appLockTimeout = t
                    AppLock.setTimeout(context, t)
                },
                onContrasena = { subpagina = "contrasena" },
                onDispositivos = { subpagina = "dispositivos" },
                tintaContrasena = NxTintas.deModulo(NxFamiliaModulo.RECURSOS, 14.0, oscuro),
                tintaDispositivos = NxTintas.deModulo(NxFamiliaModulo.CLIENTES_OBRA, -8.0, oscuro),
            )
        }
        "apariencia" -> PerfilHoja(onDismiss = { pagina = null }, titulo = "Apariencia", subtitulo = "Se aplica a toda la aplicación.") {
            PerfilAjustes()
        }
        "ayuda" -> PerfilHoja(onDismiss = { pagina = null; mensajeSoporte = null }, titulo = "Ayuda y soporte") {
            val datos = PerfilPremiumRules.datosParaSoporte(
                NexaraAppMeta.versionLabel(),
                PerfilPremiumRules.nombreTelefono(android.os.Build.MANUFACTURER, android.os.Build.MODEL),
                android.os.Build.VERSION.RELEASE,
                user?.email,
            )
            PerfilAyudaContenido(
                correo = PerfilSoporte.CORREO,
                web = "nexara.com.mx/contacto",
                version = NexaraAppMeta.versionLabel(),
                mensaje = mensajeSoporte,
                onCorreo = {
                    if (!PerfilSoporte.abrirCorreo(context, datos)) {
                        clipboard.setText(androidx.compose.ui.text.AnnotatedString(PerfilSoporte.CORREO))
                        mensajeSoporte = "Este teléfono no tiene una app de correo. Copiamos la dirección: ${PerfilSoporte.CORREO}."
                    }
                },
                onWeb = { openExternalUrl(context, NexaraAppMeta.SUPPORT_URL) },
                onCopiarDatos = {
                    clipboard.setText(androidx.compose.ui.text.AnnotatedString(datos))
                    mensajeSoporte = "Copiado. Pégalo en tu mensaje a soporte."
                },
                tintaCorreo = NxTintas.deModulo(NxFamiliaModulo.CLIENTES_OBRA, 0.0, oscuro),
                tintaWeb = NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 0.0, oscuro),
                tintaCopiar = NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 0.0, oscuro),
            )
        }
        "privacidad" -> PerfilHoja(onDismiss = { pagina = null }, titulo = "Privacidad y datos") {
            PerfilPrivacidadContenido(
                lecturaIaPermitida = lecturaIaPermitida,
                onQuitarLecturaIa = {
                    PermisoLecturaIa.quitar(context)
                    lecturaIaPermitida = false
                },
                onAvisoPrivacidad = { openExternalUrl(context, NexaraAppMeta.PRIVACY_URL) },
                tintaAviso = NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 0.0, oscuro),
                tintaIa = NxTintas.deModulo(NxFamiliaModulo.DINERO, 0.0, oscuro),
            )
        }
    }
    when (subpagina) {
        "contrasena" -> PerfilHoja(
            onDismiss = {
                subpagina = null
                perfilVm.limpiarContrasena()
            },
            titulo = "Cambiar contraseña",
            padre = "Seguridad",
        ) {
            PerfilContrasenaContenido(
                ui = perfil.contrasena,
                ahoraMs = ahoraMs,
                onEnviar = perfilVm::cambiarContrasena,
                onListo = {
                    subpagina = null
                    perfilVm.limpiarContrasena()
                },
            )
        }
        "dispositivos" -> PerfilHoja(
            onDismiss = {
                subpagina = null
                perfilVm.descartarCierreMensaje()
            },
            titulo = "Dispositivos con sesión",
            padre = "Seguridad",
        ) {
            PerfilDispositivosContenido(
                dispositivos = perfil.dispositivos,
                cerrando = perfil.cerrando,
                avisosPendientes = perfil.avisosPendientes,
                mensaje = perfil.cierreMensaje,
                ahora = ahora,
                onCerrar = perfilVm::cerrarDispositivo,
                onReintentar = perfilVm::cargarDispositivos,
                onDescartarMensaje = perfilVm::descartarCierreMensaje,
            )
        }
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
    if (confirmEliminarCuenta) {
        AlertDialog(
            onDismissRequest = { confirmEliminarCuenta = false },
            title = { Text("¿Eliminar tu cuenta?") },
            text = {
                Text("La solicitud de eliminación de tu cuenta y tus datos se gestiona desde la web de NEXARA. Se abrirá en tu navegador para que la completes ahí.")
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmEliminarCuenta = false
                    openExternalUrl(context, PerfilSoporte.ELIMINAR_CUENTA_URL)
                }) { Text("Continuar en la web", color = NxColors.DangerText, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = {
                TextButton(onClick = { confirmEliminarCuenta = false }) { Text("Cancelar") }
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
    /** `false` cuando el anillo del perfil y el mosaico «Mis datos» ya dicen el porcentaje: aquí queda solo lo que falta. */
    conCabecera: Boolean = true,
    onCompletar: () -> Unit = {},
) {
    val pct = state.completeness
    val pctColor = when {
        pct >= 80 -> NxColors.SuccessText
        pct >= 50 -> NxColors.WarningText
        // Un perfil a medias no es una falla: «0 %» grande y en rojo era lo primero que se veía.
        else -> NxColors.Fg2
    }
    NxCard(contentPadding = PaddingValues(0.dp)) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (conCabecera) {
                Text(if (state.camposQueFaltan.isEmpty()) "Perfil completo" else "Completa tu perfil", style = MaterialTheme.typography.titleMedium, color = slate)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        NxFormatoCampo.porcentaje(pct),
                        style = MaterialTheme.typography.titleMedium,
                        color = pctColor,
                    )
                    LinearProgressIndicator(
                        progress = { pct / 100f },
                        modifier = Modifier.weight(1f).height(8.dp).clip(NxShapes.Pill),
                        color = pctColor,
                        trackColor = NxColors.Border,
                        drawStopIndicator = {},
                    )
                }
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
                // Sin respuesta del control de acceso no se dice nada: «—» parecía un pendiente tuyo.
                if (state.identity != null) ProfileInfoRow("Control de acceso", state.integraStatusLabel, brand, sub)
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
                } else if (state.identity != null) {
                    ProfileInfoRow("Pases en puertas", "Sin vincular", brand, sub)
                }
                Text(
                    "El checador de la app es el que cuenta para tu nómina.",
                    style = MaterialTheme.typography.bodySmall,
                    color = sub,
                )
                if (state.identity != null && state.identity.status != "linked") {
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

/**
 * «Lo que puedes hacer»: permisos por módulo en lenguaje llano. Va plegado, como «Mis datos»: a dirección le salían más de
 * veinte renglones entre su foto y sus ajustes. Lo heredado de otros paneles va al final, bajo «Solo en la web». Igual que iOS.
 */
@Composable
private fun PermisosAmigables(permisos: List<String>, accesoTotal: Boolean) {
    val grupos = remember(permisos) { PermissionLabels.agrupar(permisos) }
    val core = grupos.filter { it.modulo.core }
    val otros = grupos.filter { !it.modulo.core }
    var abiertos by rememberSaveable { mutableStateOf(false) }
    NxGrupo(vidrio = true) {
        NxFila(
            principal = "Lo que puedes hacer",
            secundario = if (accesoTotal) "Acceso completo de dirección" else "Según tu puesto en la empresa",
            fin = {
                Icon(
                    if (abiertos) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = if (abiertos) "Ocultar" else "Mostrar",
                    tint = NxColors.Muted,
                )
            },
            flecha = false,
            separador = false,
            onClick = { abiertos = !abiertos },
        )
        AnimatedVisibility(visible = abiertos) {
            Column {
                core.forEach { PermisoFila(it) }
                if (otros.isNotEmpty()) {
                    HorizontalDivider(color = NxColors.BorderSubtle, thickness = 0.5.dp)
                    Text(
                        "Solo en la web",
                        style = MaterialTheme.typography.labelLarge,
                        color = NxColors.Muted,
                        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp),
                    )
                    otros.forEach { PermisoFila(it) }
                }
            }
        }
    }
}

@Composable
private fun PermisoFila(grupo: PermissionLabels.Grupo) {
    HorizontalDivider(color = NxColors.BorderSubtle, thickness = 0.5.dp)
    NxFila(principal = grupo.modulo.nombre, secundario = PermissionLabels.unirAcciones(grupo.acciones), flecha = false, separador = false)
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
            unfocusedBorderColor = MaterialTheme.colorScheme.outline,
            focusedContainerColor = NxColors.Card,
            unfocusedContainerColor = NxColors.Card,
        ),
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
    )
}
