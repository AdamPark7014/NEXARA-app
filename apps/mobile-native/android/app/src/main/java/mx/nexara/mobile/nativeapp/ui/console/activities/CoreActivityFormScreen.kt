package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.ui.semantics.Role
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import androidx.compose.runtime.ReadOnlyComposable
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.access.OrgEmails
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.CreateActivityRequest
import mx.nexara.mobile.nativeapp.data.api.OperationalProjectDto
import mx.nexara.mobile.nativeapp.data.api.SugerenciaComplejidadDto
import mx.nexara.mobile.nativeapp.data.api.ProcesoTiempoRequest
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds.FormState
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectoRapido
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconBadge
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

private val BorderGray: Color
    @Composable @ReadOnlyComposable get() = NxColors.Border
private val WarningText: Color
    @Composable @ReadOnlyComposable get() = NxColors.WarningText

/**
 * Alta de actividad Core, igual que la web:
 * - [selfAssign] = /erp/mis-actividades/nueva → `POST me/activities` (ejecución directa, a tu nombre).
 * - [targetUserId] = /erp/pizarra/:userId/asignar → `POST activities` y luego `POST activities/:id/team`.
 *
 * [onCreated] recibe el id creado (null si quedó en la cola sin conexión).
 */
@Composable
fun CoreActivityFormScreen(
    selfAssign: Boolean,
    targetUserId: Long?,
    onCancel: () -> Unit,
    onCreated: (Long?) -> Unit,
    onAssignOther: (Long) -> Unit,
    /** Alta desde la ficha de un proyecto: el proyecto ya va elegido. */
    proyectoId: Long? = null,
) {
    val context = LocalContext.current
    val user = remember(context) { AuthRepository(context).loadSession() }
    val repo = remember(context) { CoreActivitiesRepository(context) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(NxColors.Surface)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        when {
            user == null -> NxSkeletonList(itemCount = 3, itemHeight = 72.dp)
            !selfAssign && (targetUserId == null || targetUserId <= 0L) ->
                Text("Persona no válida.", color = NxColors.DangerText, fontSize = 15.sp)
            else -> AssignFlow(
                user = user,
                repo = repo,
                selfAssign = selfAssign,
                targetUserId = if (selfAssign) user.id else targetUserId!!,
                onCancel = onCancel,
                onCreated = onCreated,
                onAssignOther = onAssignOther,
                proyectoId = proyectoId,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AssignFlow(
    user: SessionUser,
    repo: CoreActivitiesRepository,
    selfAssign: Boolean,
    targetUserId: Long,
    onCancel: () -> Unit,
    onCreated: (Long?) -> Unit,
    onAssignOther: (Long) -> Unit,
    proyectoId: Long? = null,
) {
    val k = CoreActivityKinds
    val roleKey = remember(user) { CoreMenu.canonicalRole(user) }

    val inicioFormularioMs = remember { System.currentTimeMillis() }
    var person by remember(targetUserId) { mutableStateOf<TeamBoardUserDto?>(null) }
    var boardUsers by remember(targetUserId) { mutableStateOf<List<TeamBoardUserDto>>(emptyList()) }
    var loadingPerson by remember(targetUserId) { mutableStateOf(!selfAssign) }
    var loadError by remember(targetUserId) { mutableStateOf<String?>(null) }

    // La hora de inicio por omisión es la entrada de quien ejecuta (también al asignarse a sí mismo).
    var horaEntrada by remember(targetUserId) { mutableStateOf<String?>(null) }
    LaunchedEffect(targetUserId) {
        horaEntrada = withContext(Dispatchers.IO) { runCatching { repo.horaEntrada(targetUserId) }.getOrNull() }
    }

    LaunchedEffect(targetUserId, selfAssign) {
        if (selfAssign) return@LaunchedEffect
        try {
            val (p, board) = withContext(Dispatchers.IO) {
                repo.boardUser(targetUserId) to runCatching { repo.board() }.getOrNull()
            }
            person = p
            boardUsers = board?.users.orEmpty()
            loadError = null
        } catch (e: Exception) {
            loadError = e.toUserMessage("No se pudo cargar a la persona")
        } finally {
            loadingPerson = false
        }
    }

    val targetEmail = if (selfAssign) user.email else person?.email
    val displayName = if (selfAssign) {
        user.nombre
    } else {
        person?.nombre?.takeIf { it.isNotBlank() } ?: "Persona #$targetUserId"
    }
    val short = k.firstTwoWords(displayName)

    val allowedKinds = remember(user.email, targetEmail, roleKey, user.isSuperAdmin) {
        k.kindsForAssignment(user.email, targetEmail, roleKey, user.isSuperAdmin)
    }

    // Lo elegido y escrito sobrevive a que Android mate la app en segundo plano (rememberSaveable); lo que no cabe en un Bundle
    // (listas de personas, el catálogo) se vuelve a cargar o se vuelve a elegir.
    var kind by rememberSaveable(targetUserId) { mutableStateOf<String?>(null) }
    var charge by rememberSaveable(targetUserId) { mutableStateOf<String?>(null) }
    var headcount by rememberSaveable(targetUserId) { mutableIntStateOf(1) }
    var extraIds by remember(targetUserId) { mutableStateOf<List<Long>>(emptyList()) }
    var extraNotes by remember(targetUserId) { mutableStateOf<Map<Long, String>>(emptyMap()) }
    var leadNotes by rememberSaveable(targetUserId) { mutableStateOf("") }
    var teamError by remember(targetUserId) { mutableStateOf<String?>(null) }
    var exitReady by remember(targetUserId) { mutableStateOf(false) }
    var exitId by remember(targetUserId) { mutableStateOf<Long?>(null) }

    fun changeKind(next: String?) {
        if (next == kind) return
        kind = next
        charge = null
        headcount = 1
        extraIds = emptyList()
    }

    // Modelo único (18-12-2026): Área → Tipo. Sin catálogo (API vieja o caída) queda la rejilla de tipos de antes.
    var catalogo by remember { mutableStateOf<CatalogoTiposDto?>(null) }
    LaunchedEffect(Unit) { catalogo = runCatching { repo.tiposActividad() }.getOrNull() }
    var area by rememberSaveable(targetUserId) { mutableStateOf<String?>(null) }
    var tipo by remember(targetUserId) { mutableStateOf<TipoActividadDto?>(null) }
    // El tipo no cabe en un Bundle: se guarda su clave y, al llegar el catálogo tras una restauración, se vuelve a elegir.
    var tipoClaveGuardada by rememberSaveable(targetUserId) { mutableStateOf<String?>(null) }
    var tipoRestaurado by remember(targetUserId) { mutableStateOf(false) }
    LaunchedEffect(tipo) { if (tipo != null || tipoRestaurado) tipoClaveGuardada = tipo?.clave }
    // Con el tipo elegido, área y tipo se recogen en una línea; «Cambiar» los vuelve a abrir (20-12: más directo, como la web).
    var cambiandoTipo by remember(targetUserId) { mutableStateOf(false) }
    // «Sistema» del trabajo (20-12-2026): uno de la lista u «Otro: texto». Opcional; solo lo preguntan algunos tipos.
    var sistema by rememberSaveable(targetUserId) { mutableStateOf("") }
    var sistemaIntentado by remember(targetUserId) { mutableStateOf(false) }
    // Equipos del tipo (b0a9aa3a7): cada unidad suma un punto con fotos.
    var equipos by remember(targetUserId) { mutableStateOf<List<EquipoElegido>>(emptyList()) }
    // Al autoasignarse también elige sus equipos (6d3c11ee0, igual que la web); los puntos con fotos solo quien asigna.
    val pideEquipos = tipo?.pide?.contains("equipos") == true
    val permitidos = remember(catalogo, allowedKinds) { TiposActividadRules.permitidos(catalogo, allowedKinds) }
    val conTipos = permitidos.tipos.isNotEmpty()

    LaunchedEffect(allowedKinds, conTipos) {
        if (conTipos) return@LaunchedEffect
        if (allowedKinds.size == 1) {
            changeKind(allowedKinds[0])
        } else if (kind != null && kind !in allowedKinds) {
            changeKind(null)
        }
    }
    LaunchedEffect(permitidos) {
        if (!conTipos) return@LaunchedEffect
        // Tras una restauración (la app murió en segundo plano) se recupera el tipo que estaba elegido, una sola vez.
        if (!tipoRestaurado) {
            tipoRestaurado = true
            if (tipo == null) {
                tipoClaveGuardada?.let { clave -> permitidos.tipos.firstOrNull { it.clave == clave } }?.let { t ->
                    area = t.area
                    tipo = t
                }
            }
        }
        // Una sola área o un solo tipo se eligen solos; un tipo que ya no se puede asignar se quita.
        if (tipo != null && permitidos.tipos.none { it.clave == tipo?.clave }) tipo = null
        if (area == null && permitidos.areas.size == 1) area = permitidos.areas[0].clave
        if (tipo == null && permitidos.tipos.size == 1) {
            area = permitidos.tipos[0].area
            tipo = permitidos.tipos[0]
        }
    }
    // Con el modelo único el tipo manda: el tipo Core sale de él.
    LaunchedEffect(conTipos, tipo) { if (conTipos) changeKind(tipo?.coreKind) }

    // Luis o Antonio + servicio: despacho, sin elegir al ingeniero.
    val despachoOnly = !selfAssign && k.forcesDespachoOnly(targetEmail, kind)
    val ejecucionOnly = !selfAssign && k.forcesEjecucionOnly(targetEmail, kind)
    val offerCharge = !selfAssign && k.canOfferAssignmentCharge(targetEmail) && !despachoOnly && !ejecucionOnly
    val chargeReady = selfAssign || despachoOnly || ejecucionOnly ||
        !k.canOfferAssignmentCharge(targetEmail) || charge != null
    val effectiveCharge: String? = when {
        selfAssign -> k.EJECUCION
        despachoOnly -> k.DESPACHO
        ejecucionOnly -> k.EJECUCION
        offerCharge -> charge
        else -> null
    }
    val bridgeNeeded = !selfAssign && kind == k.SERVICIO && k.servicioShouldGoToBridge(
        creatorEmail = user.email,
        targetEmail = targetEmail,
        isSuperAdmin = user.isSuperAdmin,
        isCeo = roleKey == RoleKeys.CEO,
    )
    val antonioOnBoard = boardUsers.firstOrNull { OrgEmails.norm(it.email) == OrgEmails.ANTONIO }

    val roster = boardUsers.filter { it.id != targetUserId }
    val teamForExtras = if (kind == k.SERVICIO && k.isServicioBridgeEmail(targetEmail)) {
        val allow = k.servicioDelegateEmails().toSet()
        roster.filter { OrgEmails.norm(it.email) in allow }
    } else {
        val pool = k.teamPoolEmailsForAssignment(targetEmail, kind, effectiveCharge).toSet()
        if (pool.isNotEmpty()) roster.filter { OrgEmails.norm(it.email) in pool } else roster
    }
    val selectedExtras = extraIds.filter { id -> teamForExtras.any { it.id == id } }
    val autoPeers = k.peerCoordinatorEmails(
        primaryEmail = targetEmail,
        memberEmails = selectedExtras.mapNotNull { id ->
            (teamForExtras.firstOrNull { it.id == id } ?: boardUsers.firstOrNull { it.id == id })
                ?.email?.let(OrgEmails::norm)?.takeIf { it.isNotEmpty() }
        },
    ).mapNotNull { email -> boardUsers.firstOrNull { OrgEmails.norm(it.email) == email } }

    // ── Encabezado ──────────────────────────────────────────────────────────
    TextButton(onClick = onCancel, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
        Text(
            if (selfAssign) "Volver a Mis actividades" else "Volver al perfil",
            color = NxColors.BrandDark,
            style = MaterialTheme.typography.labelLarge,
        )
    }
    if (selfAssign) {
        NxPanelShell {
            NxIconText(
                text = "Asignarme una actividad",
                icon = NxGlyph.PERSON.icon,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = NxColors.Slate,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                "Queda solo a tu nombre, como ejecución directa. Ponle día, hora y cuánto te va a tomar; " +
                    "después la acomodas en tu cola.",
                fontSize = 13.sp,
                color = NxColors.Muted,
                lineHeight = 18.sp,
            )
        }
    } else {
        NxPanelShell {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PersonAvatar(displayName, person?.avatarUrl, 64.dp)
                Spacer(Modifier.width(14.dp))
                Column {
                    Text("Responsable", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Fg2)
                    Text(displayName, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                    Text(
                        person?.puesto?.takeIf { it.isNotBlank() }
                            ?: person?.email?.takeIf { it.isNotBlank() }
                            ?: "Elige el tipo y completa los datos",
                        fontSize = 13.sp,
                        color = NxColors.Muted,
                    )
                }
            }
        }
    }
    loadError?.let { Text(it, color = NxColors.DangerText, fontSize = 13.sp) }
    teamError?.let { Text(it, color = WarningText, fontSize = 13.sp) }
    if (exitReady) {
        NxPrimaryButton(text = "Volver al perfil", onClick = { onCreated(exitId) })
    }

    if (loadingPerson) {
        NxSkeletonList(itemCount = 3, itemHeight = 72.dp)
        return
    }

    // ── 1 · Tipo ────────────────────────────────────────────────────────────
    // «Sistema» (20-12-2026) es un paso más solo si el tipo lo pregunta; los pasos que siguen se recorren uno.
    val verSistema = kind != null && SistemaActividadRules.pide(tipo)
    val desfase = if (verSistema) 1 else 0
    fun paso(n: Int): String = "${n + desfase}"
    val tipoElegido = tipo
    if (conTipos && tipoElegido != null && !cambiandoTipo) {
        StepLabel("1 · Tipo")
        TipoElegidoResumen(
            area = permitidos.areas.firstOrNull { it.clave == tipoElegido.area }?.nombre.orEmpty(),
            tipo = tipoElegido,
            puedeCambiar = permitidos.tipos.size > 1,
            onCambiar = { cambiandoTipo = true },
        )
    } else if (conTipos) {
        StepLabel(if (selfAssign) "1 · ¿De qué área es?" else "1 · Área")
        AreaTipoGrid(
            permitidos = permitidos,
            area = area,
            tipo = tipo,
            onArea = { a ->
                area = a
                if (tipo?.area != a) {
                    tipo = null
                    sistema = ""
                }
            },
            onTipo = { elegido ->
                tipo = elegido
                cambiandoTipo = false
                // Un tipo que no pregunta el sistema no arrastra el que se eligió con otro.
                if (!SistemaActividadRules.pide(elegido)) sistema = ""
            },
        )
    } else {
        StepLabel(if (selfAssign) "1 · ¿Qué tipo de actividad es?" else "1 · Tipo de actividad")
        KindGrid(kinds = allowedKinds, selected = kind, onPick = { changeKind(it) })
    }
    if (!selfAssign) {
        Text(
            "Solo se muestran los tipos de actividad que puede recibir $displayName.",
            fontSize = 12.sp,
            color = NxColors.Muted,
            lineHeight = 16.sp,
        )
    }

    // ── 2 · Sistema ─────────────────────────────────────────────────────────
    if (verSistema) {
        NxPanelShell {
            StepLabel("${paso(1)} · Sistema (opcional)")
            Spacer(Modifier.height(6.dp))
            Text(
                "¿De qué sistema es el trabajo? Si no está en la lista, elige «Otro…» y escríbelo.",
                fontSize = 12.sp,
                color = NxColors.Muted,
                lineHeight = 16.sp,
            )
            Spacer(Modifier.height(10.dp))
            SistemaCampo(
                value = sistema,
                onChange = { sistema = it },
                sistemas = catalogo?.sistemas,
                intentado = sistemaIntentado,
            )
        }
    }

    // ── 2 · Encargo ─────────────────────────────────────────────────────────
    if (kind != null && despachoOnly && !bridgeNeeded) {
        NxPanelShell {
            StepLabel("${paso(2)} · Encargo a $short")
            Spacer(Modifier.height(6.dp))
            Text("Despacho a equipo", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            Text(
                if (k.isServicioBridgeEmail(targetEmail)) {
                    "Se la dejas a $short, que elige a quién de su equipo la ejecuta. Tú no eliges quién la hace."
                } else {
                    "Solo en servicios: le dejas la actividad y cuántas personas ocupas; quien coordina " +
                        "soporte elige quién la ejecuta."
                },
                fontSize = 12.sp,
                color = NxColors.Muted,
            )
            Spacer(Modifier.height(10.dp))
            Text("Personas que se ocupan *", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
            Stepper(
                value = headcount,
                onMinus = { headcount = k.clampHeadcount(headcount - 1) },
                onPlus = { headcount = k.clampHeadcount(headcount + 1) },
            )
            OutlinedTextField(
                value = leadNotes,
                onValueChange = { leadNotes = it },
                label = { Text("Indicaciones para $short (opcional)") },
                placeholder = { Text("Qué debe coordinar / contexto…") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
    if (kind != null && ejecucionOnly && !bridgeNeeded) {
        NxPanelShell {
            StepLabel("${paso(2)} · Encargo a $short")
            Spacer(Modifier.height(6.dp))
            Text("Ejecución directa", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            Text("Actividad personal suya: la hace él, sin despacho a equipo.", fontSize = 12.sp, color = NxColors.Muted)
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = leadNotes,
                onValueChange = { leadNotes = it },
                label = { Text("Indicaciones (opcional)") },
                placeholder = { Text("Qué debe hacer…") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
    if (kind != null && offerCharge && !bridgeNeeded) {
        StepLabel("${paso(2)} · Encargo a $short")
        k.CHARGES.forEach { c ->
            ChoiceCard(
                title = c.title,
                help = c.help,
                selected = charge == c.id,
                onClick = { charge = c.id },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
    if (bridgeNeeded) {
        SoftNote(
            title = "Los servicios pasan primero por soporte",
            text = "Quien coordina soporte agenda el día y la hora y elige a quién la ejecuta.",
            color = CoreActivityRules.NARANJA,
        )
        if (antonioOnBoard != null) {
            NxPrimaryButton(
                text = "Asignar a ${k.firstTwoWords(antonioOnBoard.nombre)}",
                onClick = { onAssignOther(antonioOnBoard.id) },
            )
        } else {
            Text("No se encontró a quien coordina soporte. Avisa a tu administrador.", fontSize = 12.sp, color = NxColors.Fg2)
        }
    }

    val meta = k.meta(kind)?.let { TiposActividadRules.metaDelTipo(it, tipo) }
    if (meta != null && !bridgeNeeded && chargeReady) {
        // ── 3 · Equipo extra ────────────────────────────────────────────────
        val despachoAMando = effectiveCharge == k.DESPACHO && k.canOfferAssignmentCharge(targetEmail)
        if (!selfAssign && !despachoOnly && !ejecucionOnly && !despachoAMando) {
            NxPanelShell {
                StepLabel(
                    "${paso(if (offerCharge) 3 else 2)} · Equipo " +
                        if (effectiveCharge == k.DESPACHO) "(ejecutor / apoyo)" else "extra (opcional)",
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    k.extrasHelp(kind, effectiveCharge, targetEmail, displayName),
                    fontSize = 12.sp,
                    color = NxColors.Muted,
                    lineHeight = 16.sp,
                )
                Spacer(Modifier.height(10.dp))
                if (autoPeers.isNotEmpty()) {
                    SoftNote(
                        title = "Se suman solos",
                        text = "Además del responsable, se suma como coordinador a " +
                            autoPeers.joinToString(", ") { k.firstTwoWords(it.nombre) } +
                            " (por el equipo mixto de instaladores y soporte).",
                        color = CoreActivityRules.VERDE,
                    )
                    Spacer(Modifier.height(10.dp))
                }
                if (teamForExtras.isEmpty()) {
                    Text("No hay más personas en el tablero para sumar ahora.", fontSize = 12.sp, color = NxColors.Muted)
                } else {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        teamForExtras.forEach { u ->
                            PersonPill(
                                person = u,
                                selected = u.id in selectedExtras,
                                onClick = {
                                    extraIds = if (u.id in extraIds) extraIds - u.id else extraIds + u.id
                                },
                            )
                        }
                    }
                    if (selectedExtras.isNotEmpty()) {
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = leadNotes,
                            onValueChange = { leadNotes = it },
                            label = { Text("Indicaciones para $short (responsable, opcional)") },
                            placeholder = { Text("Qué debe hacer $short…") },
                            minLines = 2,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        selectedExtras.forEach { id ->
                            val u = teamForExtras.firstOrNull { it.id == id } ?: return@forEach
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = extraNotes[id].orEmpty(),
                                onValueChange = { extraNotes = extraNotes + (id to it) },
                                label = { Text("Indicaciones para ${k.firstTwoWords(u.nombre)} (opcional)") },
                                placeholder = { Text("Qué debe hacer esta persona…") },
                                minLines = 2,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
            }
        }

        // ── Datos de la actividad ───────────────────────────────────────────
        val step = when {
            selfAssign -> paso(2)
            despachoOnly || ejecucionOnly -> paso(3)
            offerCharge -> paso(4)
            else -> paso(3)
        }
        val title = buildString {
            append("$step · ${meta.title}")
            if (selfAssign) {
                append(" · para ti")
            } else {
                k.chargeMeta(effectiveCharge)?.let { append(" · ${it.badge}") }
                if (despachoOnly) append(" · $headcount persona${if (headcount == 1) "" else "s"}")
            }
        }
        val submit: suspend (AltaCore) -> Unit = { alta ->
            // Con equipos, sus puntos de foto mandan (la API reemplaza la lista): la evidencia de la IA no viaja.
            val body: CreateActivityRequest = if (!selfAssign && pideEquipos && equipos.isNotEmpty()) alta.body.copy(camposEvidencia = null) else alta.body
            val id = withContext(Dispatchers.IO) {
                if (selfAssign) repo.selfAssign(body) else repo.createActivity(body, alta.estandar)
            }
            var equiposError: String? = null
            if (id != null && pideEquipos && equipos.isNotEmpty()) {
                equiposError = try {
                    withContext(Dispatchers.IO) { repo.ponerEquiposYPuntos(id, equipos, tipo?.clave, conPuntos = !selfAssign) }
                    null
                } catch (e: Exception) {
                    e.toUserMessage("Actividad creada, pero no se guardaron los equipos")
                }
            }
            if (id != null) {
                val proceso = if (selfAssign) "autoasignar" else "asignar"
                val ms = System.currentTimeMillis() - inicioFormularioMs
                withContext(Dispatchers.IO) {
                    repo.registrarTiempo(ProcesoTiempoRequest(proceso, ms, entidadId = id, detalle = "app"))
                }
            }
            if (selfAssign) {
                id?.let { Deshacer.ofrecer("Actividad creada", Deshacer.TIPO_ACTIVIDAD, listOf(it)) }
                onCreated(id)
            } else {
                teamError = null
                val plan = k.teamPlan(
                    targetUserId = targetUserId,
                    despachoOnly = despachoOnly,
                    ejecucionOnly = ejecucionOnly,
                    effectiveCharge = effectiveCharge,
                    headcount = headcount,
                    leadNotes = leadNotes,
                    extraIds = if (despachoAMando) emptyList() else selectedExtras,
                    extraNotes = extraNotes,
                    peerCoordinatorIds = if (despachoAMando) emptyList() else autoPeers.map { it.id },
                )
                if (id == null) {
                    if (plan.isEmpty()) {
                        onCreated(null)
                    } else {
                        teamError = "La actividad quedó en la cola sin conexión; suma al equipo cuando se envíe."
                        exitReady = true
                    }
                } else {
                    val failure = try {
                        // Contrato B: el «tiempo estimado» que pidió el formulario viaja como horasPlan.
                        val horasPlan = ActivityPlanTime.horasDesdeMinutos(body.tiempoEstimadoMin)
                        withContext(Dispatchers.IO) {
                            plan.forEach {
                                repo.addTeamMember(
                                    activityId = id,
                                    userId = it.userId,
                                    rol = it.rol,
                                    indicaciones = it.indicaciones,
                                    horasPlan = horasPlan,
                                )
                            }
                        }
                        null
                    } catch (e: Exception) {
                        e.toUserMessage("Actividad creada, pero falló al sumar el equipo")
                    }
                    if (failure == null && equiposError != null) {
                        teamError = equiposError
                        exitId = id
                        exitReady = true
                    } else if (failure == null) {
                        // «Deshacer» 5 s: a quien la recibe le avisamos hasta que pasa el plazo.
                        Deshacer.ofrecer(
                            "Actividad asignada",
                            Deshacer.TIPO_ACTIVIDAD,
                            listOf(id),
                            detalle = "Le avisamos en unos segundos",
                        )
                        onCreated(id)
                    } else {
                        teamError = failure
                        exitId = id
                        exitReady = true
                    }
                }
            }
        }
        if (pideEquipos) {
            SeccionEquipos(repo = repo, value = equipos, onChange = { equipos = it })
        }
        key(ActivityFormSaver.clavePanel(tipo?.clave, tipoClaveGuardada, kind), effectiveCharge) {
            ActivityFormPanel(
                stepTitle = title,
                stepIcon = meta.glyph.icon,
                meta = meta,
                initial = TiposActividadRules.formInicial(
                    k.initialForm(meta.id, targetUserId, effectiveCharge).let { f -> if (proyectoId != null) f.copy(projectId = proyectoId) else f },
                    tipo,
                ).let { f -> if (tipo != null) f.copy(projectMode = meta.projectMode, ticketType = meta.ticketType ?: f.ticketType, ticketTypeCustom = meta.ticketTypeCustom.orEmpty()) else f },
                creatorEmail = user.email,
                creadoPorId = user.id,
                repo = repo,
                onCancel = onCancel,
                onSubmit = submit,
                // A sí mismo (desde «Auto-asignarme» o desde su propia ficha): lo fija el sistema.
                autoasignacion = selfAssign || targetUserId == user.id,
                horaEntrada = horaEntrada,
                lugarTipo = tipo?.lugar,
                sistema = if (verSistema) sistema else null,
                onSistemaIncompleto = { sistemaIntentado = true },
            )
        }
    } else if (meta != null && !bridgeNeeded && offerCharge && charge == null) {
        Text(
            "Elige el encargo (ejecución directa o despacho a equipo) para continuar.",
            fontSize = 13.sp,
            color = NxColors.Muted,
        )
    } else if (!bridgeNeeded) {
        Text("Elige un tipo para continuar.", fontSize = 13.sp, color = NxColors.Muted)
    }
    Spacer(Modifier.height(24.dp))
}

/** OpsActivityForm (tone core): título, proyecto/cliente, subtipo, prioridad, agenda, tiempos, fotos. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ActivityFormPanel(
    stepTitle: String,
    stepIcon: ImageVector? = null,
    meta: CoreActivityKinds.KindMeta,
    initial: FormState,
    creatorEmail: String?,
    creadoPorId: Long,
    repo: CoreActivitiesRepository,
    onCancel: () -> Unit,
    /** El cuerpo del alta y, al asignar a otro, el tiempo estándar que se calculó (`AltaCore`). */
    onSubmit: suspend (AltaCore) -> Unit,
    /**
     * Autoasignación (regla de Adam, 29-10): tiempo, tope, complejidad y entrega los calcula la API
     * del título y el tipo; aquí no se capturan y se enseñan en solo lectura.
     */
    autoasignacion: Boolean = false,
    /** Entrada de quien ejecuta: la hora de inicio por omisión mientras nadie la mueva a mano. */
    horaEntrada: String? = null,
    /** Dónde se hace el tipo: de escritorio no se piden 2–8 fotos (basta un archivo o una foto), igual que la web. */
    lugarTipo: String? = null,
    /**
     * «Sistema» que se eligió en su paso (20-12-2026): null = el tipo no lo pregunta. Aquí solo se valida («Otro…» sin
     * texto no se guarda) y viaja en el alta.
     */
    sistema: String? = null,
    /** El sistema «Otro…» quedó sin escribir al guardar: el paso de arriba lo marca. */
    onSistemaIncompleto: () -> Unit = {},
) {
    val k = CoreActivityKinds
    val scope = rememberCoroutineScope()
    // Todo lo escrito se guarda (rememberSaveable + ActivityFormSaver): contestar una llamada a la mitad ya no vacía el formulario.
    var form by rememberSaveable(stateSaver = ActivityFormSaver.saver) { mutableStateOf(initial) }
    var horaTocada by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(horaEntrada) {
        if (!horaTocada && horaEntrada != null) form = form.copy(hora = k.horaDeEntrada(horaEntrada))
    }
    var projects by remember { mutableStateOf<List<OperationalProjectDto>>(emptyList()) }
    var sectorClients by remember { mutableStateOf<List<ClienteActividadRules.Opcion>>(emptyList()) }
    var clientesError by remember { mutableStateOf<String?>(null) }
    var clientesLeidos by remember { mutableStateOf(false) }
    var clientesIntento by remember { mutableIntStateOf(0) }
    var clienteClave by rememberSaveable { mutableStateOf<String?>(null) }
    var nextAn by remember { mutableStateOf("") }
    var nextAnLoaded by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    /** «¿Quisiste decir p. m.?»: (inicio corregido, entrega corregida), y si ya dijo que es de madrugada. */
    var preguntaPm by remember { mutableStateOf<Pair<String?, String?>?>(null) }
    var madrugadaConfirmada by rememberSaveable { mutableStateOf(false) }
    var success by remember { mutableStateOf<String?>(null) }
    var showOtroDialog by remember { mutableStateOf(false) }
    var otroInput by rememberSaveable { mutableStateOf("") }
    /** Lo que la IA leyó del título (cantidad y destino) para el tiempo estándar. */
    var sugerenciaIA by remember { mutableStateOf<SugerenciaComplejidadDto?>(null) }
    /** El tiempo estándar que se manda al asignar a otro; null = nada que mandar. */
    var estandar by remember { mutableStateOf<TiempoEstandar.Envio?>(null) }
    /** Lo fija el estándar mientras nadie lo cambie con motivo; null = «¿Cuánto tiempo toma?» libre. */
    val estandarFijo = if (autoasignacion) null else TiempoEstandar.minutosFijos(estandar)

    LaunchedEffect(meta.id) {
        val (projs, an) = withContext(Dispatchers.IO) {
            val p = runCatching { repo.operationalProjects() }.getOrDefault(emptyList())
            val n = runCatching { repo.nextAnNumber() }.getOrDefault("")
            p to n
        }
        projects = projs
        nextAn = an
        nextAnLoaded = true
    }
    LaunchedEffect(meta.id, clientesIntento) {
        clientesError = null
        clientesLeidos = false
        val leidos = mutableListOf<ClienteActividadRules.Opcion>()
        for (sector in k.clientSectorsForActivityKind(meta.id, creatorEmail)) {
            try {
                leidos += withContext(Dispatchers.IO) { repo.clientesDeActividad(sector.name) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                clientesError = e.toUserMessage("No se pudieron cargar los clientes")
            }
        }
        sectorClients = ClienteActividadRules.ordenar(leidos)
        clientesLeidos = true
    }

    // Sucursal y cotización (ff58df40a, igual que la web): la sucursal en trabajos de campo sin proyecto; la cotización se liga si hay dónde.
    val pideSucursal = k.pideSucursal(lugarTipo, form)
    val context = LocalContext.current
    var cotizacionesLigables by remember { mutableStateOf<List<mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto>?>(null) }
    LaunchedEffect(Unit) {
        // Sin permiso de cotizaciones la lista llega vacía y el campo no se enseña.
        cotizacionesLigables = withContext(Dispatchers.IO) {
            runCatching { mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository(context.applicationContext).lista() }.getOrDefault(emptyList())
        }
    }

    val isTarea = meta.id == k.TAREA
    // Área Operativo = interno, sin cliente (Adam, 18-12-2026), igual que la web.
    val needsClientPicker = !form.tipoClave.startsWith("operativo.") && (meta.id == k.SERVICIO || meta.id == k.COMERCIAL)
    val filtersProjectsBySector = meta.id == k.PROYECTO || meta.id == k.OBRA
    val clienteElegido = ClienteActividadRules.elegida(sectorClients, clienteClave, form.clientId)
    val tareaTipo = k.tareaTipo(form)
    val activeProjects = projects.filter { it.status != "COMPLETED" && it.status != "CANCELLED" }.let { active ->
        if (!filtersProjectsBySector || sectorClients.isEmpty()) {
            active
        } else {
            val ok = sectorClients.mapNotNull { it.servicioId }.toSet()
            active.filter { it.client?.id in ok }
        }
    }
    val selectedProject = activeProjects.firstOrNull { it.id == form.projectId }
    var sinProyectoExplicito by rememberSaveable { mutableStateOf(false) }
    // Cliente de servicio u oficina (Adam, 17-12-2026); null = lo que diga el proyecto del formulario.
    var trasladoEleccion by remember { mutableStateOf<TrasladoDestinoRules.Eleccion?>(null) }
    val proyectosCliente = activeProjects.filter { form.clientId != null && it.client?.id == form.clientId }
    LaunchedEffect(form.clientId) { sinProyectoExplicito = false }
    LaunchedEffect(form.clientId, projects, sinProyectoExplicito, trasladoEleccion) {
        if (!sinProyectoExplicito && trasladoEleccion == null && form.projectId == null && proyectosCliente.size == 1 && meta.id == k.SERVICIO) {
            form = form.copy(projectId = proyectosCliente.first().id)
        }
    }

    // Traslado (Adam, 16-12-2026): de qué proyecto es. La API lo propone del título; aquí se enseña y se cambia.
    var trasladoRespuesta by remember { mutableStateOf<mx.nexara.mobile.nativeapp.data.api.PropuestaDeTrasladoDto?>(null) }
    var trasladoTocado by remember { mutableStateOf(false) }
    // Evidencia a la medida con IA (Adam, 21-12-2026): la descripción es obligatoria y la IA nombra cada foto.
    var evidenciaIA by remember { mutableStateOf<mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto?>(null) }
    var revisandoIA by remember { mutableStateOf(false) }
    LaunchedEffect(form.titulo, form.indicaciones, form.tipoClave) {
        val titulo = form.titulo.trim()
        val descripcion = form.indicaciones.trim()
        if (titulo.length < 4 || EvidenciaIARules.descripcionCorta(descripcion)) {
            evidenciaIA = null
            return@LaunchedEffect
        }
        kotlinx.coroutines.delay(EvidenciaIARules.ESPERA_MS)
        revisandoIA = true
        val r = withContext(Dispatchers.IO) {
            runCatching {
                repo.sugerirEvidencia(
                    mx.nexara.mobile.nativeapp.data.api.SugerirEvidenciaRequest(form.tipoClave.takeIf { it.isNotBlank() }, titulo, descripcion),
                )
            }.getOrNull()
        }
        evidenciaIA = r
        revisandoIA = false
    }
    var trasladoTodos by remember { mutableStateOf(false) }
    var trasladoServicios by remember { mutableStateOf<List<TrasladoDestinoRules.ClienteServicio>?>(null) }
    val esTraslado = TrasladoDestinoRules.pareceTraslado(form.titulo)
    LaunchedEffect(esTraslado) {
        if (!esTraslado || trasladoServicios != null) return@LaunchedEffect
        trasladoServicios = withContext(Dispatchers.IO) {
            runCatching { repo.salesClients("CORPORATIVO") }.getOrDefault(emptyList())
                .mapNotNull { c ->
                    val id = c.serviceClientId?.takeIf { it > 0 } ?: return@mapNotNull null
                    TrasladoDestinoRules.ClienteServicio(id, c.legalName?.takeIf { it.isNotBlank() } ?: c.name.orEmpty())
                }
        }
    }
    LaunchedEffect(esTraslado, form.titulo, form.indicaciones, projects) {
        if (!esTraslado) {
            trasladoRespuesta = null
            return@LaunchedEffect
        }
        kotlinx.coroutines.delay(TrasladoDestinoRules.ESPERA_MS)
        val r = withContext(Dispatchers.IO) { runCatching { repo.propuestaDeTraslado(form.titulo.trim(), form.indicaciones) }.getOrNull() }
        trasladoRespuesta = r
        TrasladoDestinoRules.preelegido(r, trasladoTocado)
            ?.let { id -> activeProjects.firstOrNull { it.id == id } }
            ?.let { p -> form = form.copy(projectId = p.id, clientId = p.client?.id) }
    }

    fun submit() {
        error = null
        success = null
        val current = form
        k.validationError(current, meta.requiresSchedule)?.let {
            error = it
            return
        }
        SistemaActividadRules.validar(sistema)?.let {
            error = it
            onSistemaIncompleto()
            return
        }
        EvidenciaIARules.motivoDeBloqueo(current.indicaciones, evidenciaIA)?.let {
            error = it
            return
        }
        if (!madrugadaConfirmada) {
            val inicioPm = k.horaQuizaPm(current.hora, current.fecha)
            val entregaPm = k.horaQuizaPm(current.horaCompromiso, current.fecha)
            if (inicioPm != null || entregaPm != null) {
                preguntaPm = inicioPm to entregaPm
                return
            }
        }
        val project = activeProjects.firstOrNull { it.id == current.projectId }
        val trasladoDeServicio = esTraslado && trasladoEleccion is TrasladoDestinoRules.Eleccion.DeServicio
        if (!trasladoDeServicio && proyectosCliente.isNotEmpty() && current.projectId == null && (!sinProyectoExplicito || current.ticketType == "INSTALACION")) {
            error = "Elige de qué proyecto es. Una instalación no puede quedar sin proyecto."
            return
        }
        ClienteActividadRules.falta(needsClientPicker, current.projectMode == k.WITH_PROJECT || project != null, esTraslado, clienteElegido, sectorClients.isNotEmpty())?.let {
            error = it
            return
        }
        val base: CreateActivityRequest = k.buildRequest(current, project?.client?.id, creadoPorId, autoasignacion = autoasignacion, sistema = sistema).let { body ->
            body.copy(camposEvidencia = evidenciaIA?.campos?.takeIf { it.isNotEmpty() })
        }.let { body ->
            if (project != null) body.copy(projectId = project.id, clientId = project.client?.id) else body
        }.let { body ->
            // Traslado de oficina: sin proyecto ni cliente; la API lo rechaza si vienen juntos.
            val deOficina = esTraslado && current.projectMode != k.WITH_PROJECT && trasladoEleccion == TrasladoDestinoRules.Eleccion.DeOficina
            if (deOficina) body.copy(trasladoDe = TrasladoDestinoRules.INTERNO, projectId = null, clientId = null) else body
        }
        // Al asignar a otro, el tiempo estándar viaja aparte; sin motivo, el estimado es el estándar.
        val envio = if (autoasignacion || !Complejidad.visible(meta.id, current)) null else estandar
        val alta = AltaCore(TiempoEstandar.ajustar(base, envio), envio)
        saving = true
        scope.launch {
            try {
                val pedido = alta.body
                val cliente = clienteElegido?.takeIf { needsClientPicker && pedido.projectId == null && pedido.clientId == null && pedido.trasladoDe == null }
                val final = when {
                    cliente?.finalId != null -> alta.copy(body = pedido.copy(clienteFinalId = cliente.finalId))
                    cliente?.hayQueActivar == true -> {
                        val servicioId = withContext(Dispatchers.IO) { repo.provisionServiceClient(cliente.padronId!!) }
                            ?: throw IllegalStateException("No se pudo activar a ${cliente.nombre}. Pídele a tu encargado que lo revise en Clientes.")
                        alta.copy(body = pedido.copy(clientId = servicioId))
                    }
                    else -> alta
                }
                onSubmit(final)
                success = "Actividad asignada"
                done = true
            } catch (e: Exception) {
                error = e.toUserMessage("Error al guardar")
            } finally {
                saving = false
            }
        }
    }

    preguntaPm?.let { (inicioPm, entregaPm) ->
        val partes = listOfNotNull(inicioPm, entregaPm?.let { "entrega $it" })
        AlertDialog(
            onDismissRequest = { preguntaPm = null },
            title = { Text("¿Quisiste decir ${partes.joinToString(" y ")}?") },
            text = { Text("La hora quedó de madrugada para hoy. Si es de la tarde, la corrijo.") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    form = form.copy(hora = inicioPm ?: form.hora, horaCompromiso = entregaPm ?: form.horaCompromiso)
                    preguntaPm = null
                    success = "Hora corregida a la tarde. Revisa y guarda."
                }) { Text("Sí, corregir") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    madrugadaConfirmada = true
                    preguntaPm = null
                    submit()
                }) { Text("No, es de madrugada") }
            },
        )
    }

    NxPanelShell {
        StepLabel(stepTitle, stepIcon)
        Spacer(Modifier.height(8.dp))
        NxSectionHeader(
            title = "Datos de la actividad",
            subtitle = if (form.projectMode == k.WITH_PROJECT) {
                "Elige proyecto, prioridad y agenda. El cliente sale del proyecto."
            } else {
                "Título, prioridad semáforo y lo esencial — sin jerga técnica."
            },
        )
        Text(
            "AN sugerido: ${nextAn.ifBlank { if (nextAnLoaded) "No disponible" else "Calculando…" }}",
            fontSize = 12.sp,
            color = NxColors.Muted,
        )
        Spacer(Modifier.height(10.dp))

        OutlinedTextField(
            value = form.titulo,
            onValueChange = { form = form.copy(titulo = it) },
            label = { Text("Título de la actividad") },
            modifier = Modifier.fillMaxWidth(),
        )
        Gap()

        val respuestaTraslado = trasladoRespuesta
        if (esTraslado && respuestaTraslado?.esTraslado == true && form.projectMode != k.WITH_PROJECT) {
            val candidatos = activeProjects.map { TrasladoDestinoRules.Proyecto(it.id, it.title, it.client?.id) }
            val elegido = candidatos.firstOrNull { it.id == form.projectId }
            val eleccion = trasladoEleccion
            val clienteDe = { id: Long -> activeProjects.firstOrNull { it.id == id }?.client?.let { it.name ?: it.nombre ?: it.razonSocial } }
            PickerField(
                label = if (respuestaTraslado.exigir) "¿De qué es este traslado? *" else "¿De qué es este traslado?",
                value = when {
                    eleccion != null -> TrasladoDestinoRules.texto(eleccion, clienteDe)
                    else -> elegido?.titulo
                },
                placeholder = "Elige de qué es",
                options = TrasladoDestinoRules.elecciones(respuestaTraslado, candidatos, trasladoServicios.orEmpty(), trasladoTodos),
                optionText = { e -> TrasladoDestinoRules.texto(e, clienteDe) },
                onPick = { e ->
                    trasladoTocado = true
                    when (e) {
                        is TrasladoDestinoRules.Eleccion.DeProyecto -> {
                            trasladoEleccion = null
                            val dto = activeProjects.firstOrNull { it.id == e.proyecto.id }
                            form = form.copy(projectId = dto?.id, clientId = dto?.client?.id ?: form.clientId)
                        }
                        is TrasladoDestinoRules.Eleccion.DeServicio -> {
                            trasladoEleccion = e
                            sinProyectoExplicito = true
                            clienteClave = null
                            form = form.copy(projectId = null, clientId = e.cliente.id)
                        }
                        TrasladoDestinoRules.Eleccion.DeOficina -> {
                            trasladoEleccion = e
                            form = form.copy(projectId = null, clientId = null)
                        }
                        null -> {
                            trasladoEleccion = null
                            form = form.copy(projectId = null)
                        }
                    }
                },
            )
            Spacer(Modifier.height(4.dp))
            Text(TrasladoDestinoRules.nota(respuestaTraslado, elegido, trasladoTocado, eleccion), fontSize = 12.sp, color = NxColors.Muted)
            if (TrasladoDestinoRules.ofreceOtroCliente(respuestaTraslado, trasladoTodos)) {
                TextButton(onClick = { trasladoTodos = true }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Otro cliente…") }
            }
            Gap()
        }

        if (form.projectMode == k.WITH_PROJECT) {
            PickerField(
                label = "¿De qué proyecto es?",
                value = selectedProject?.let { ProyectoEtiquetaRules.etiqueta(it.title, it.client?.let { c -> c.name ?: c.nombre ?: c.razonSocial }) },
                placeholder = "Seleccionar proyecto…",
                // El cliente sale del proyecto: filtrar por él dejaba solo los del ya elegido (Adam, 18-12-2026).
                options = ProyectoEtiquetaRules.ordenar(activeProjects, if (form.projectId == null) form.clientId else null) { it.client?.id },
                optionText = { ProyectoEtiquetaRules.etiqueta(it.title, it.client?.let { c -> c.name ?: c.nombre ?: c.razonSocial }) },
                onPick = { p -> form = form.copy(projectId = p?.id, clientId = p?.client?.id) },
            )
            Gap()
            OutlinedTextField(
                value = selectedProject?.client?.let { it.name ?: it.nombre ?: it.razonSocial }.orEmpty(),
                onValueChange = {},
                enabled = false,
                label = { Text("Cliente (automático)") },
                modifier = Modifier.fillMaxWidth(),
            )
            ProyectoRapido(
                onCreado = { p ->
                    projects = projects.filter { it.id != p.id } + p
                    // Lista vacía = sin filtro de sector: meter uno aquí escondería los demás proyectos.
                    val cliente = p.client
                    if (cliente != null && sectorClients.isNotEmpty() && sectorClients.none { it.servicioId == cliente.id }) {
                        sectorClients = sectorClients + ClienteActividadRules.Opcion(cliente.name.orEmpty(), servicioId = cliente.id)
                    }
                    form = form.copy(projectId = p.id, clientId = cliente?.id)
                },
            )
        } else {
            Text(
                if (needsClientPicker) "Elige el cliente de este padrón." else "Trabajo del día sin proyecto.",
                fontSize = 12.sp,
                color = NxColors.Muted,
            )
            if (isTarea && form.tipoClave.isEmpty()) {
                Spacer(Modifier.height(8.dp))
                Text("Tipo de tarea *", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                // Catálogo por familia + «Otro…» con nombre libre (18-11).
                k.FAMILIAS_TAREA.forEach { familia ->
                    Spacer(Modifier.height(8.dp))
                    Text(familia.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
                    Spacer(Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        k.tiposDeFamilia(familia.id).forEach { t ->
                            Pill(
                                text = t.label,
                                icon = t.glyph.icon,
                                selected = tareaTipo == t.id,
                                onClick = { form = k.pickTareaTipo(form, t.id) },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Pill(
                        text = k.TAREA_OTRO_CHIP,
                        selected = tareaTipo == k.TAREA_OTRO,
                        onClick = { form = k.pickTareaOtro(form) },
                    )
                }
                if (tareaTipo == k.TAREA_OTRO) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = k.nombreOtroLibreCrudo(form.ticketTypeCustom),
                        onValueChange = { form = k.setNombreOtro(form, it.take(k.TAREA_OTRO_NOMBRE_MAX)) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .semantics { contentDescription = "¿Qué tarea es?" },
                        label = { Text("¿Qué tarea es?") },
                        placeholder = { Text("Ej. Pintar rack") },
                        singleLine = true,
                        isError = k.validarNombreOtro(k.nombreOtroLibre(form.ticketTypeCustom)) != null ||
                            k.subtipoExistentePorNombre(k.nombreOtroLibre(form.ticketTypeCustom)) != null,
                    )
                    k.subtipoExistentePorNombre(k.nombreOtroLibre(form.ticketTypeCustom))?.let { existe ->
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Ya existe \"${existe.label}\": elígela de la lista",
                            fontSize = 12.sp,
                            color = NxColors.DangerText,
                        )
                        TextButton(onClick = { form = k.pickTareaTipo(form, existe.id) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                            Text("Usar ${existe.label}")
                        }
                    }
                }
            }
            if (needsClientPicker) {
                Gap()
                PickerField(
                    label = "Cliente",
                    value = clienteElegido?.nombre,
                    placeholder = "Seleccionar cliente…",
                    options = sectorClients,
                    optionText = { it.nombre },
                    onPick = { c ->
                        clienteClave = c?.clave
                        form = form.copy(clientId = c?.servicioId)
                    },
                )
                if (clientesLeidos && sectorClients.isEmpty()) {
                    Text(
                        ClienteActividadRules.sinOpciones(clientesError),
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                    if (clientesError != null) {
                        TextButton(onClick = { clientesIntento++ }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Reintentar") }
                    }
                }
            }
        }

        val inicioProyecto = selectedProject?.startDate?.take(10)
        val finProyecto = selectedProject?.endDate?.take(10)
        if (form.fecha.isNotBlank() && ((inicioProyecto != null && form.fecha < inicioProyecto) || (finProyecto != null && form.fecha > finProyecto))) {
            Text("La actividad queda fuera de las fechas planeadas del proyecto. Puedes continuar.", color = WarningText)
        }
        if (meta.id == k.SERVICIO && proyectosCliente.isNotEmpty()) {
            Gap()
            PickerField(
                label = "¿De qué proyecto es?",
                value = selectedProject?.title,
                placeholder = "Seleccionar proyecto…",
                options = proyectosCliente,
                optionText = { it.title },
                onPick = { p -> sinProyectoExplicito = false; form = form.copy(projectId = p?.id) },
            )
            if (form.ticketType in listOf("CORRECTIVO", "PREVENTIVO", "GARANTIA", "SERVICIO")) {
                TextButton(onClick = { sinProyectoExplicito = true; form = form.copy(projectId = null) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("No es de un proyecto") }
            }
        }

        val nombreCliente = selectedProject?.client?.let { it.name ?: it.nombre ?: it.razonSocial }
            ?: clienteElegido?.nombre
        val opcionesCotizacion = CotizacionLigaRules.opciones(cotizacionesLigables.orEmpty(), nombreCliente, form.cotizacionId)
        val hayDonde = form.projectMode == k.WITH_PROJECT || needsClientPicker || pideSucursal
        if (hayDonde && opcionesCotizacion.isNotEmpty()) {
            Gap()
            PickerField(
                label = "Cotización (opcional)",
                value = opcionesCotizacion.firstOrNull { it.id == form.cotizacionId }?.let(CotizacionLigaRules::etiqueta),
                placeholder = "Sin cotización",
                options = opcionesCotizacion,
                optionText = CotizacionLigaRules::etiquetaLarga,
                onPick = { c -> form = form.copy(cotizacionId = c?.id) },
            )
            opcionesCotizacion.firstOrNull { it.id == form.cotizacionId }?.let { elegida ->
                Spacer(Modifier.height(6.dp))
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    for ((etiqueta, valor) in CotizacionLigaRules.detalle(elegida)) {
                        Row(Modifier.fillMaxWidth()) {
                            Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(104.dp))
                            Text(valor, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                        }
                    }
                }
            }
        }
        if (pideSucursal) {
            Gap()
            Text("¿A qué sucursal va?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            OutlinedTextField(value = form.branchName, onValueChange = { form = form.copy(branchName = it.take(160)) }, label = { Text("Sucursal") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = form.branchNumber, onValueChange = { form = form.copy(branchNumber = it.take(60)) }, label = { Text("Número") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(value = form.branchCity, onValueChange = { form = form.copy(branchCity = it.take(120)) }, label = { Text("Ciudad") }, singleLine = true, modifier = Modifier.weight(1.4f))
            }
            OutlinedTextField(value = form.branchState, onValueChange = { form = form.copy(branchState = it.take(120)) }, label = { Text("Estado") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = form.branchAddress, onValueChange = { form = form.copy(branchAddress = it.take(220)) }, label = { Text("Dirección") }, singleLine = false, modifier = Modifier.fillMaxWidth())
        }

        if (meta.ticketType == null) {
            Gap()
            val typeLabel = k.TICKET_TYPES.firstOrNull { it.first == form.ticketType }?.second ?: "Tipo"
            PickerField(
                label = "Tipo",
                value = if (form.ticketType == "OTRO" && k.nombreOtroLibre(form.ticketTypeCustom).isNotEmpty()) {
                    "$typeLabel · ${k.nombreOtroLibre(form.ticketTypeCustom)}"
                } else if (form.ticketType == "OTRO" && form.ticketTypeCustom.isNotBlank() && !k.esOtroLibre(form.ticketTypeCustom)) {
                    "$typeLabel · ${form.ticketTypeCustom}"
                } else {
                    typeLabel
                },
                placeholder = "Tipo",
                options = k.TICKET_TYPES,
                optionText = { it.second },
                allowClear = false,
                onPick = { opt ->
                    opt?.let {
                        form = k.pickTicketType(form, it.first)
                        if (it.first == "OTRO") {
                            otroInput = if (k.esOtroLibre(form.ticketTypeCustom)) k.nombreOtroLibre(form.ticketTypeCustom) else form.ticketTypeCustom
                            showOtroDialog = true
                        }
                    }
                },
            )
        }

        if (!autoasignacion && Complejidad.visible(meta.id, form)) {
            Gap()
            ComplejidadCampo(
                repo = repo,
                kind = meta.id,
                form = form,
                onForm = { form = it(form) },
                onSugerencia = { sugerenciaIA = it },
                estandarActivo = estandarFijo != null,
            )
            Gap()
            TiempoEstandarCampo(
                repo = repo,
                kind = meta.id,
                form = form,
                sugerencia = sugerenciaIA,
                onCambio = { envio ->
                    estandar = envio
                    // El total llena «¿Cuánto tiempo toma?» mientras nadie lo cambie con motivo.
                    TiempoEstandar.minutosFijos(envio)?.let { form = form.copy(tiempoEstimadoMin = it.toString()) }
                },
            )
        }

        Gap()
        Text("Prioridad", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
        Spacer(Modifier.height(6.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            k.PRIORIDADES.forEach { p ->
                Pill(
                    text = p.label,
                    hint = p.hint,
                    dotColor = nxTinta(p.color),
                    selected = form.prioridad == p.value,
                    onClick = { form = form.copy(prioridad = p.value) },
                )
            }
        }

        Gap()
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            DayField(
                label = if (meta.requiresSchedule) "Día *" else "Día",
                value = form.fecha,
                onChange = { form = form.copy(fecha = it) },
                modifier = Modifier.weight(1f),
            )
            HourField(
                label = if (meta.requiresSchedule) "Hora *" else "Hora",
                value = form.hora,
                onChange = {
                    horaTocada = true
                    form = form.copy(hora = it)
                },
                modifier = Modifier.weight(1f),
            )
        }
        Text(
            "Las actividades son de un solo día. Si el trabajo toma varios días, crea una actividad por día.",
            fontSize = 12.sp,
            color = NxColors.Muted,
            modifier = Modifier.padding(top = 6.dp),
        )
        if (autoasignacion) {
            Gap()
            TiempoCalculadoCard(repo = repo, form = form)
        } else {
            Gap()
            CompromisoField(
                value = form.horaCompromiso,
                inicio = form.hora,
                onChange = { form = form.copy(horaCompromiso = it) },
                modifier = Modifier.fillMaxWidth(),
            )
            Gap()
            if (estandarFijo != null) {
                // Lo da el tiempo estándar: para otro tiempo, «Cambiar el tiempo» pide el motivo.
                EstandarFijoField(minutos = estandarFijo, modifier = Modifier.fillMaxWidth())
            } else {
                DurationField(
                    label = "¿Cuánto tiempo toma?",
                    minutesText = form.tiempoEstimadoMin,
                    onMinutesText = { form = form.copy(tiempoEstimadoMin = it) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Gap()
            DurationField(
                label = "Tope máximo",
                minutesText = form.tiempoMaximoMin,
                onMinutesText = { form = form.copy(tiempoMaximoMin = it) },
                modifier = Modifier.fillMaxWidth(),
                optional = true,
            )
        }
        Gap()
        OutlinedTextField(
            value = form.indicaciones,
            onValueChange = { form = form.copy(indicaciones = it) },
            label = { Text("Descripción") },
            placeholder = { Text("Qué se va a hacer, dónde y cuánto. Ej.: «Curso de Hikvision de 5 horas para 6 técnicos en la oficina»") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
        )
        Gap()
        EvidenciaIAPanel(form.indicaciones, evidenciaIA, revisandoIA)
        Gap()
        val evidenciaFija = when {
            lugarTipo == "escritorio" -> "Evidencia: basta el archivo de lo que hizo (PDF, Excel, Word) o una foto."
            form.tipoClave.endsWith(".traslado") -> "Evidencia: foto de salida y de llegada."
            else -> null
        }
        if (evidenciaFija != null) {
            Text(evidenciaFija, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
        } else Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            Text(
                if (autoasignacion) "Fotos de evidencia (2–8)" else "Fotos de evidencia por persona (2–8)",
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Muted,
                modifier = Modifier.weight(1f),
            )
            Stepper(
                value = form.evidencePhotoRequired,
                onMinus = { form = form.copy(evidencePhotoRequired = k.clampEvidencePhotos(form.evidencePhotoRequired - 1)) },
                onPlus = { form = form.copy(evidencePhotoRequired = k.clampEvidencePhotos(form.evidencePhotoRequired + 1)) },
            )
        }

        Spacer(Modifier.height(12.dp))
        error?.let { Text(it, color = NxColors.DangerText, fontSize = 13.sp) }
        success?.let { Text(it, color = NxColors.SuccessText, fontSize = 13.sp) }
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            NxSecondaryButton(text = "Cancelar", onClick = onCancel, modifier = Modifier.weight(1f))
            NxPrimaryButton(
                text = if (saving) "Guardando…" else if (autoasignacion) "Crear mi actividad" else "Asignar actividad",
                onClick = { submit() },
                enabled = !saving && !done,
                modifier = Modifier.weight(1f),
            )
        }
    }

    if (showOtroDialog) {
        // «Otro…» de «Tipo» (20-12-2026): el mismo patrón que «¿Qué tarea es?» y «Sistema»: se guarda `Otro: <texto>`, de 3 a 60 caracteres.
        val errorOtro = k.validarNombreOtro(otroInput)
        AlertDialog(
            onDismissRequest = { showOtroDialog = false },
            title = { Text("Otro tipo") },
            text = {
                OutlinedTextField(
                    value = otroInput,
                    onValueChange = { otroInput = it.take(k.TAREA_OTRO_NOMBRE_MAX) },
                    label = { Text("¿Qué tipo es?") },
                    placeholder = { Text("Ej: Auditoría de red…") },
                    singleLine = true,
                    isError = otroInput.isNotBlank() && errorOtro != null,
                    supportingText = { if (otroInput.isNotBlank() && errorOtro != null) Text(errorOtro) },
                )
            },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    enabled = errorOtro == null,
                    onClick = {
                        form = form.copy(ticketType = "OTRO", ticketTypeCustom = k.ticketTypeCustomDeOtro(otroInput))
                        showOtroDialog = false
                    },
                ) { Text("Confirmar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { showOtroDialog = false }) { Text("Cancelar") }
            },
        )
    }
}

// ── Piezas ──────────────────────────────────────────────────────────────────

/** Lo que la IA leyó en la descripción: qué falta o cada foto con su nombre (igual que la web, `EvidenciaConIA`). */
@Composable
private fun EvidenciaIAPanel(
    descripcion: String,
    sugerida: mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto?,
    revisando: Boolean,
) {
    val c = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors
    when {
        EvidenciaIARules.descripcionCorta(descripcion) ->
            Text("Escribe la descripción (qué, dónde y cuánto) y la IA arma las fotos que se pedirán.", fontSize = 13.sp, color = c.muted)
        sugerida == null ->
            if (revisando) Text("Leyendo la descripción…", fontSize = 13.sp, color = c.muted)
        else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!sugerida.suficiente && sugerida.faltan.isNotEmpty()) {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.warning.copy(alpha = 0.12f)).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("Falta detalle para armar la evidencia", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
                    sugerida.faltan.forEach { Text("• $it", fontSize = 13.sp, color = c.fg) }
                    Text("Agrégalo a la descripción y se vuelve a revisar sola.", fontSize = 12.sp, color = c.muted)
                }
            } else {
                Text(
                    (if (sugerida.origen == "ia") "La IA armó la evidencia a la medida" else "Evidencia según el tipo de actividad") + if (revisando) " · revisando…" else "",
                    fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.brand,
                )
            }
            if (sugerida.campos.isNotEmpty()) {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.card)) {
                    sugerida.campos.forEachIndexed { i, campo ->
                        if (i > 0) androidx.compose.material3.HorizontalDivider(color = c.border)
                        Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)) {
                            Text(campo.nombre, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
                            val detalle = listOfNotNull(
                                campo.momentos.joinToString(" · ") { EvidenciaIARules.etiquetaMomento(it) }.takeIf { it.isNotBlank() },
                                campo.notas?.takeIf { it.isNotBlank() },
                            ).joinToString(" — ")
                            if (detalle.isNotBlank()) Text(detalle, fontSize = 12.sp, color = c.muted)
                        }
                    }
                }
            }
            sugerida.archivo?.takeIf { it.isNotBlank() }?.let { Text("Adjuntar: $it", fontSize = 13.sp, color = c.muted) }
        }
    }
}

@Composable
private fun Gap() {
    Spacer(Modifier.height(10.dp))
}

@Composable
private fun StepLabel(text: String, icon: ImageVector? = null) {
    NxIconText(
        text = text,
        icon = icon,
        fontSize = 13.sp,
        fontWeight = FontWeight.Bold,
        color = NxColors.Muted,
    )
}

@Composable
private fun KindGrid(kinds: List<String>, selected: String?, onPick: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        kinds.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                row.forEach { id ->
                    val m = CoreActivityKinds.meta(id)
                    if (m != null) {
                        ChoiceCard(
                            icon = m.glyph.icon,
                            title = m.title,
                            help = m.help,
                            selected = selected == id,
                            onClick = { onPick(id) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

/** Área y luego su tipo, con la ayuda y con qué se da por terminada (igual que la web). */
@Composable
private fun AreaTipoGrid(
    permitidos: TiposActividadRules.Permitidos,
    area: String?,
    tipo: TipoActividadDto?,
    onArea: (String) -> Unit,
    onTipo: (TipoActividadDto) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        permitidos.areas.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                row.forEach { a ->
                    ChoiceCard(
                        icon = CoreActivityKinds.meta(iconoDeArea(a.clave))?.glyph?.icon,
                        title = a.nombre,
                        help = a.ayuda,
                        selected = area == a.clave,
                        onClick = { onArea(a.clave) },
                        modifier = Modifier.weight(1f),
                    )
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
        if (area != null) {
            Text("¿Qué tipo?", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            permitidos.tipos.filter { it.area == area }.chunked(2).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    row.forEach { t ->
                        ChoiceCard(
                            icon = CoreActivityKinds.meta(t.coreKind)?.glyph?.icon,
                            title = t.nombre,
                            help = t.ayuda,
                            selected = tipo?.clave == t.clave,
                            onClick = { onTipo(t) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
            tipo?.let { t ->
                // Con qué se cierra y qué va a pedir el formulario: el siguiente paso claro (maqueta 18-12-2026).
                NxCard(
                    modifier = Modifier.fillMaxWidth(),
                    color = NxColors.SuccessSoft,
                    borderColor = NxColors.SuccessSoft,
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp),
                ) {
                    Text(TiposActividadRules.cierreTexto(t), fontSize = 13.sp, color = NxColors.SuccessText, lineHeight = 18.sp)
                    TiposActividadRules.pideTexto(t)?.let {
                        Spacer(Modifier.height(4.dp))
                        Text(it, fontSize = 13.sp, color = NxColors.Fg2, lineHeight = 18.sp)
                    }
                }
            }
        }
    }
}

/**
 * Con el tipo elegido, área y tipo caben en una tarjeta (20-12-2026: «campos de asignación más directos», como la web):
 * qué es, con qué se da por terminada y lo que va a pedir el formulario. «Cambiar» vuelve a abrir la rejilla.
 */
@Composable
private fun TipoElegidoResumen(
    area: String,
    tipo: TipoActividadDto,
    puedeCambiar: Boolean,
    onCambiar: () -> Unit,
) {
    NxCard(
        modifier = Modifier.fillMaxWidth(),
        color = NxColors.BrandSoft,
        borderColor = NxColors.Brand,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    if (area.isBlank()) tipo.nombre else "$area · ${tipo.nombre}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = NxColors.Slate,
                )
                Spacer(Modifier.height(4.dp))
                Text(TiposActividadRules.cierreTexto(tipo), fontSize = 12.sp, color = NxColors.Fg2, lineHeight = 16.sp)
                TiposActividadRules.pideTexto(tipo)?.let {
                    Text(it, fontSize = 12.sp, color = NxColors.Fg2, lineHeight = 16.sp)
                }
            }
            if (puedeCambiar) {
                TextButton(onClick = onCambiar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Cambiar", color = NxColors.BrandDark)
                }
            }
        }
    }
}

private fun iconoDeArea(area: String): String = when (area) {
    "proyectos" -> CoreActivityKinds.PROYECTO
    "servicios" -> CoreActivityKinds.SERVICIO
    "comercial" -> CoreActivityKinds.COMERCIAL
    else -> CoreActivityKinds.TAREA
}

@Composable
private fun ChoiceCard(
    title: String,
    help: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
) {
    // La tarjeta única del sistema; elegida = relleno suave y borde de marca.
    NxCard(
        modifier = modifier.heightIn(min = 88.dp),
        onClick = onClick,
        color = if (selected) NxColors.BrandSoft else NxColors.Card,
        borderColor = if (selected) NxColors.Brand else NxColors.Border,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp),
    ) {
        if (icon != null) {
            NxIconBadge(icon = icon, size = 32.dp)
            Spacer(Modifier.height(6.dp))
        }
        Text(title, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NxColors.Slate)
        Spacer(Modifier.height(4.dp))
        Text(help, fontSize = 12.sp, color = NxColors.Fg2)
    }
}

@Composable
private fun Pill(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    dotColor: Color? = null,
    hint: String? = null,
    icon: ImageVector? = null,
) {
    NxFilterChip(
        selected = selected,
        onClick = onClick,
        leadingIcon = when {
            dotColor != null -> ({ Box(Modifier.size(8.dp).clip(CircleShape).background(dotColor)) })
            icon != null -> ({ Icon(imageVector = icon, contentDescription = null, modifier = Modifier.size(16.dp)) })
            else -> null
        },
        label = {
            Text(text, maxLines = 1)
            if (hint != null) {
                Text(hint, style = MaterialTheme.typography.labelSmall, color = NxColors.Fg2)
            }
        },
    )
}

@Composable
private fun PersonPill(person: TeamBoardUserDto, selected: Boolean, onClick: () -> Unit) {
    NxFilterChip(
        selected = selected,
        onClick = onClick,
        leadingIcon = { PersonAvatar(person.nombre, person.avatarUrl, 24.dp) },
        label = {
            // Su carga de hoy (web `cargaDelDia`): elegir a quien está libre sin abrir su perfil.
            val carga = remember(person) { CargaDelDiaRules.carga(person, System.currentTimeMillis()) }
            Column {
                Text(CoreActivityKinds.firstTwoWords(person.nombre), maxLines = 1)
                if (carga != null) {
                    Text(
                        carga.texto,
                        fontSize = 11.sp,
                        maxLines = 1,
                        color = if (carga.tono == CargaDelDiaRules.Tono.LIBRE) NxColors.Success else NxColors.Muted,
                    )
                }
            }
        },
    )
}

@Composable
private fun Stepper(value: Int, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSecondaryButton(text = "−", onClick = onMinus, modifier = Modifier.widthIn(min = NxMedidas.Tactil))
        Text("$value", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
        NxSecondaryButton(text = "+", onClick = onPlus, modifier = Modifier.widthIn(min = NxMedidas.Tactil))
    }
}

@Composable
internal fun <T> PickerField(
    label: String,
    value: String?,
    placeholder: String,
    options: List<T>,
    optionText: (T) -> String,
    onPick: (T?) -> Unit,
    allowClear: Boolean = true,
) {
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = value.orEmpty(),
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text(placeholder) },
            trailingIcon = { Icon(Icons.Default.ArrowDropDown, contentDescription = null) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        // El campo de solo lectura se come el toque: una capa encima abre el menú.
        // Lleva el nombre del campo: sin él, el lector de pantalla solo anunciaba un hueco que se puede tocar.
        Box(Modifier.matchParentSize().clickable(role = Role.DropdownList) { expanded = true }.semantics { contentDescription = "$label: ${value?.ifBlank { null } ?: placeholder}" })
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            if (allowClear) {
                DropdownMenuItem(
                    text = { Text(placeholder, color = NxColors.Muted) },
                    onClick = {
                        onPick(null)
                        expanded = false
                    },
                )
            }
            if (options.isEmpty()) {
                DropdownMenuItem(
                    text = { Text("Sin opciones disponibles", color = NxColors.Muted) },
                    onClick = { expanded = false },
                    enabled = false,
                )
            }
            options.forEach { opt ->
                DropdownMenuItem(
                    text = { Text(optionText(opt)) },
                    onClick = {
                        onPick(opt)
                        expanded = false
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DayField(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedTextField(
            value = value,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text("Elegir día") },
            trailingIcon = { Icon(Icons.Default.DateRange, contentDescription = null) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Box(Modifier.matchParentSize().clickable(role = Role.Button) { open = true }.semantics { contentDescription = "$label: ${value.ifBlank { "Elegir día" }}" })
    }
    if (open) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = CoreActivityKinds.dateToPickerMillis(
                value.ifBlank { CoreActivityKinds.todayInMexico() },
            ),
        )
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        state.selectedDateMillis?.let { onChange(CoreActivityKinds.pickerMillisToDate(it)) }
                        open = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                Row {
                    if (value.isNotBlank()) {
                        TextButton(
                            modifier = Modifier.heightIn(min = 48.dp),
                            onClick = {
                                onChange("")
                                open = false
                            },
                        ) { Text("Quitar") }
                    }
                    TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { open = false }) { Text("Cancelar") }
                }
            },
        ) {
            DatePicker(state = state)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HourField(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedTextField(
            value = value,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { Icon(Icons.Default.Schedule, contentDescription = null) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Box(Modifier.matchParentSize().clickable(role = Role.Button) { open = true }.semantics { contentDescription = "$label: ${value.ifBlank { "Elegir hora" }}" })
    }
    if (open) {
        val (h, m) = CoreActivityKinds.parseHora(value)
        val state = rememberTimePickerState(initialHour = h, initialMinute = m, is24Hour = true)
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text("Hora") },
            text = { TimeInput(state = state) },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        onChange(CoreActivityKinds.formatHora(state.hour, state.minute))
                        open = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { open = false }) { Text("Cancelar") }
            },
        )
    }
}

/**
 * «Entregar a más tardar» (OpsActivityForm, 28-10): opcional, mismo día. Sin hora el límite es el
 * fin del día; con hora, la entrega cuenta a tiempo solo si llega antes.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CompromisoField(value: String, inicio: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    val invalido = value.isNotEmpty() && !CoreActivityKinds.compromisoValido(inicio, value)
    Box(modifier) {
        OutlinedTextField(
            value = value,
            onValueChange = {},
            readOnly = true,
            label = { Text("Entregar a más tardar (opcional)") },
            placeholder = { Text("Fin del día") },
            trailingIcon = { Icon(Icons.Default.Schedule, contentDescription = null) },
            singleLine = true,
            isError = invalido,
            supportingText = {
                Text(
                    if (invalido) {
                        "Tiene que ser después de la hora de inicio."
                    } else {
                        "Sin hora, el límite es el fin del día. Con hora, la entrega cuenta a tiempo solo si llega antes."
                    },
                )
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(Modifier.matchParentSize().clickable(role = Role.Button) { open = true }.semantics { contentDescription = "Entregar a más tardar: ${value.ifBlank { "Fin del día" }}" })
    }
    if (open) {
        // Sin valor, la rueda abre una hora después del inicio.
        val (h0, m0) = CoreActivityKinds.parseHora(value.ifEmpty { inicio })
        val state = rememberTimePickerState(
            initialHour = if (value.isEmpty()) (h0 + 1).coerceAtMost(23) else h0,
            initialMinute = m0,
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text("Entregar a más tardar") },
            text = { TimeInput(state = state) },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        onChange(CoreActivityKinds.formatHora(state.hour, state.minute))
                        open = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                Row {
                    if (value.isNotEmpty()) {
                        TextButton(
                            modifier = Modifier.heightIn(min = 48.dp),
                            onClick = {
                                onChange("")
                                open = false
                            },
                        ) { Text("Quitar") }
                    }
                    TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { open = false }) { Text("Cancelar") }
                }
            },
        )
    }
}

/** «¿Cuánto tiempo toma?» cuando lo da el tiempo estándar: solo lectura (cambiarlo pide motivo). */
@Composable
private fun EstandarFijoField(minutos: Int, modifier: Modifier = Modifier) {
    val parts = DurationParts.fromMinutes(minutos)
    OutlinedTextField(
        value = DurationParts.label(parts.horas, parts.minutos),
        onValueChange = {},
        readOnly = true,
        label = { Text("¿Cuánto tiempo toma?") },
        trailingIcon = { Icon(Icons.Default.Schedule, contentDescription = null) },
        singleLine = true,
        supportingText = {
            Text("Lo da el tiempo estándar. Para poner otro, usa «Cambiar el tiempo» arriba (pide motivo).")
        },
        modifier = modifier,
    )
}

/**
 * Duración con el mismo TimePicker de Material (ruedas de hora y minuto).
 * Se guarda como minutos totales en el texto del formulario.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DurationField(
    label: String,
    minutesText: String,
    onMinutesText: (String) -> Unit,
    modifier: Modifier = Modifier,
    optional: Boolean = false,
) {
    var open by remember { mutableStateOf(false) }
    val total = minutesText.toIntOrNull() ?: 0
    val parts = DurationParts.fromMinutes(total)
    val shown = if (total <= 0 && optional) "" else DurationParts.label(parts.horas, parts.minutos)
    Box(modifier) {
        OutlinedTextField(
            value = shown,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { Icon(Icons.Default.Schedule, contentDescription = null) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            supportingText = {
                Text("Gira horas y minutos; no hace falta contar solo en minutos.")
            },
        )
        Box(Modifier.matchParentSize().clickable(role = Role.Button) { open = true }.semantics { contentDescription = "$label: ${shown.ifBlank { "Sin definir" }}" })
    }
    if (open) {
        val state = rememberTimePickerState(
            initialHour = parts.horas.coerceIn(0, 23),
            initialMinute = parts.minutos.coerceIn(0, 59),
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text(label) },
            text = {
                Column {
                    Text(
                        "Horas · Minutos",
                        color = NxColors.Muted,
                        fontSize = 13.sp,
                    )
                    Spacer(Modifier.height(8.dp))
                    TimePicker(state = state)
                }
            },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        val mins = DurationParts.toMinutes(state.hour, state.minute)
                        onMinutesText(if (mins <= 0) "" else mins.toString())
                        open = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                Row {
                    if (optional || total > 0) {
                        TextButton(
                            modifier = Modifier.heightIn(min = 48.dp),
                            onClick = {
                                onMinutesText("")
                                open = false
                            },
                        ) { Text("Quitar") }
                    }
                    TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { open = false }) { Text("Cancelar") }
                }
            },
        )
    }
}
