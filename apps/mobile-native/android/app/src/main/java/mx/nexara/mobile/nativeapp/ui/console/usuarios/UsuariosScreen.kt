package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraTitulo
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.activity.compose.BackHandler
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSangrado
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

/**
 * El personal en el teléfono (24-12-2026): las cuentas (altas, cambios, bajas y accesos, como `/erp/users` y
 * `/erp/perfiles`) y, en sus pestañas, incidencias, medidas, cargos por pérdida y evaluaciones. Lo abren dirección y RH.
 */
@Composable
fun UsuariosScreen(vm: UsuariosViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) {
        vm.arrancar()
        UsuariosRules.abrirAlEntrar?.let { id ->
            UsuariosRules.abrirAlEntrar = null
            vm.abrir(id)
        }
    }

    val ahora = remember(state.usuarios) { NxReloj.ahora() }
    val todos = state.usuarios.orEmpty()
    val conteos = remember(todos, ahora) { UsuariosRules.conteos(todos, ahora) }
    val visibles = remember(todos, state.foco, state.consulta, ahora) {
        UsuariosRules.aplicar(todos, state.foco, state.consulta, ahora)
    }

    val contexto = LocalContext.current
    val sesion = remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession() }
    val direccion = PorRol.esDireccion(sesion)
    val esRh = sesion?.let { CoreMenu.canonicalRole(it) } == RoleKeys.RH
    val abiertaAlta = rememberSaveable { mutableStateOf(false) }

    val abierta = todos.firstOrNull { it.id == state.abierta }
    // La cuenta se abre como pantalla dentro del módulo, igual que en iPhone; al volver, la lista sigue donde estaba.
    val pantallas = rememberSaveableStateHolder()
    val muelle = LocalNxMuelle.current
    // Las demás pestañas (organigrama, incidencias…) no abren cuentas: en tableta usan todo el ancho.
    NxSoloLista(state.pestana != PersonalRules.Pestana.CUENTAS)
    val ficha: @Composable (UsuarioCuentaDto) -> Unit = { u ->
        FichaDeCuenta(u, ahora) {
            val completo = state.contexto?.formulario == "completo"
            val editable = state.contexto?.equipo.orEmpty().firstOrNull { it.id == u.id }
            AccionesDeCuenta(
                repo = vm.personal,
                contexto = state.contexto,
                userId = u.id,
                nombre = u.nombre?.trim().orEmpty().ifEmpty { "esta persona" },
                activa = UsuariosRules.activa(u),
                bloqueada = UsuariosRules.bloqueada(u, ahora),
                dosPasos = u.mfaEnabled == true,
                sesiones = u.activeSessions ?: 0,
                permisos = PermisosDeCuenta(
                    editar = editable?.takeIf { UsuariosRules.activa(u) },
                    activar = completo && editable != null,
                    baja = esRh && editable != null,
                    bajaPendiente = u.id in state.bajasPendientes,
                    seguridad = !esRh && u.id != sesion?.id,
                    expediente = direccion || esRh,
                ),
                onCambio = { texto ->
                    vm.abrir(null)
                    vm.cambio(texto)
                },
            )
        }
    }
    if (abierta != null && muelle != null) {
        NxEnMuelle(muelle, abierta.id, onCerrar = { vm.abrir(null) }, titulo = "Cuenta") { ficha(abierta) }
    } else if (abierta != null) {
        BackHandler { vm.abrir(null) }
        ficha(abierta)
    }
    if (abierta == null || muelle != null) {
        pantallas.SaveableStateProvider("lista") {
            NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item(key = "pestanas") {
                        NxTabs(
                            options = PersonalRules.Pestana.entries.map { it.etiqueta },
                            selectedIndex = state.pestana.ordinal,
                            onSelect = { vm.cambiarPestana(PersonalRules.Pestana.entries[it]) },
                            modifier = Modifier.nxSangrado(16.dp),
                        )
                    }
                    when (state.pestana) {
                        PersonalRules.Pestana.CUENTAS -> Unit
                        PersonalRules.Pestana.ORGANIGRAMA -> item(key = "organigrama") { Organigrama(vm.personal, editable = direccion) }
                        PersonalRules.Pestana.INCIDENCIAS -> item(key = "incidencias") { mx.nexara.mobile.nativeapp.ui.console.incidencias.TableroDeIncidencias(vm.personal, puedeEscribir = direccion || esRh, puedeAplicar = direccion) }
                        PersonalRules.Pestana.MEDIDAS -> item(key = "medidas") { MedidasPersonal(vm.personal) }
                        PersonalRules.Pestana.CARGOS -> item(key = "cargos") { CargosPersonal(vm.personal, decide = !esRh) }
                        PersonalRules.Pestana.EVALUACIONES -> item(key = "evaluaciones") { EvaluacionesPersonal(vm.personal) }
                    }
                    if (state.pestana != PersonalRules.Pestana.CUENTAS) return@LazyColumn

                    state.hecho?.let { item(key = "hecho") { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) } }

                    // Ola 2 (punto 6): los focos en la fila compacta de filtros y la búsqueda detrás de la lupa (solo con más de seis cuentas).
                    item(key = "focos") {
                        NxEncabezadoDeModulo(
                            pastillas = UsuariosRules.Foco.entries.map { f ->
                                NxPastilla(
                                    etiqueta = f.etiqueta,
                                    conteo = conteos[f]?.takeIf { it > 0 },
                                    seleccionada = f == state.foco,
                                    onClick = { vm.cambiarFoco(f) },
                                )
                            },
                            consulta = state.consulta.takeIf { todos.size > 6 },
                            onConsulta = vm::buscar,
                            placeholderBusqueda = "Nombre, correo, puesto o área",
                            comoMenu = true,
                        )
                    }

                    state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

                    if (state.cargando && state.usuarios == null) {
                        item(key = "esqueleto") { NxSkeletonList(itemCount = 6, itemHeight = 76.dp) }
                    } else if (state.error != null && state.usuarios == null) {
                        item(key = "error") {
                            NxEmptyState(
                                title = nxFriendlyError(state.error),
                                subtitle = "",
                                actionLabel = "Reintentar",
                                onAction = vm::refrescar,
                                icon = IconosModulo.Usuarios,
                            )
                        }
                    } else {
                        if (visibles.isEmpty()) {
                            item(key = "vacio") {
                                when {
                                    todos.isEmpty() -> NxEmptyState(
                                        title = "Sin cuentas",
                                        subtitle = "",
                                        icon = IconosModulo.Usuarios,
                                    )
                                    state.consulta.isNotBlank() -> NxEmptyState(
                                        title = "Sin coincidencias",
                                        subtitle = "",
                                        actionLabel = "Limpiar búsqueda",
                                        onAction = { vm.buscar("") },
                                        icon = IconosModulo.Usuarios,
                                    )
                                    else -> NxEmptyState(
                                        title = "Nadie en «${state.foco.etiqueta.lowercase()}»",
                                        subtitle = "",
                                        actionLabel = "Ver todas",
                                        onAction = { vm.cambiarFoco(UsuariosRules.Foco.TODAS) },
                                        icon = IconosModulo.Usuarios,
                                    )
                                }
                            }
                        } else {
                            item(key = "cuentas") {
                                // Sin título: la pestaña y el filtro de arriba ya dicen qué lista es.
                                NxGrupo(vidrio = true) {
                                    mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(visibles.firstOrNull()?.id) { vm.abrir(it) }
                                    visibles.forEachIndexed { i, u -> FilaDeCuenta(u, ahora, separador = i < visibles.lastIndex, onOpen = { vm.abrir(u.id) }) }
                                }
                            }
                        }
                    }
                }
                // «Dar de alta» es el «+» de la barra, como en los demás módulos.
                if (state.pestana == PersonalRules.Pestana.CUENTAS && state.contexto?.puede == true) {
                    MoreFab(text = "Dar de alta", onClick = { abiertaAlta.value = true })
                }
            }
        }
    }
    val alta = state.contexto
    if (abiertaAlta.value && alta != null) {
        HojaPersona(vm.personal, alta, persona = null, onCerrar = { abiertaAlta.value = false }) {
            abiertaAlta.value = false
            vm.cambio("Cuenta creada.")
        }
    }
}

private fun tono(estado: UsuariosRules.Estado): NxTone = when (estado) {
    UsuariosRules.Estado.BLOQUEADA -> NxTone.Danger
    UsuariosRules.Estado.ACTIVA -> NxTone.Success
    UsuariosRules.Estado.INACTIVA -> NxTone.Neutral
}

/** Una cuenta en su renglón: foto, nombre, puesto y último acceso. */
@Composable
private fun FilaDeCuenta(u: UsuarioCuentaDto, ahora: java.time.Instant, separador: Boolean, onOpen: () -> Unit) {
    val estado = UsuariosRules.estado(u, ahora)
    // Activa es lo normal: solo se marca lo que pide atención (bloqueada, inactiva, riesgo alto).
    val marca = when {
        estado != UsuariosRules.Estado.ACTIVA -> estado.etiqueta to tono(estado)
        u.riskLevel == "high" -> "Riesgo alto" to NxTone.Danger
        else -> null
    }
    NxFila(
        principal = u.nombre?.trim().orEmpty().ifEmpty { "Sin nombre" },
        // «Entró hoy» es lo normal y se repetía en cada renglón: solo se dice cuando alguien lleva días sin entrar.
        secundario = listOf(UsuariosRules.subtitulo(u), UsuariosRules.ultimoAcceso(u, ahora)).filter { it.isNotBlank() && it != "Entró hoy" }.joinToString("\n"),
        inicio = { NxAvatar(u.nombre, fotoUrl = u.avatarUrl, lado = 40.dp, semilla = u.id.toString()) },
        fin = marca?.let { (texto, tono) -> { NxStatusChip(texto, tono) } },
        onClick = onOpen,
        separador = separador,
        modifier = Modifier.nxRenglonAbierto(u.id),
    )
}

@Composable
private fun FichaDeCuenta(u: UsuarioCuentaDto, ahora: java.time.Instant, acciones: @Composable () -> Unit) {
    val contexto = LocalContext.current
    val yoId = remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession()?.id }
    val estado = UsuariosRules.estado(u, ahora)
    NxCabeceraTitulo("Cuenta")
    NxScreenScaffold {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(u.nombre?.trim().orEmpty().ifEmpty { "Sin nombre" }, style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
                UsuariosRules.subtitulo(u).takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxStatusChip(estado.etiqueta, tono(estado))
                    if (u.riskLevel == "high" || u.riskLevel == "medium") {
                        NxStatusChip("Riesgo ${UsuariosRules.riesgo(u.riskLevel).lowercase()}", if (u.riskLevel == "high") NxTone.Danger else NxTone.Warning)
                    }
                }
                UsuariosRules.bloqueadaHasta(u, ahora)?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                }
            }
            // Escribirle sin salir a Chat y buscarla: abre su mensaje directo (sin Chat en la cuenta o siendo uno mismo, no se pinta).
            NxPersonaAcciones(personaId = u.id, yoId = yoId, nombre = u.nombre, telefono = u.telefono)
            NxGrupo(titulo = "Datos") {
                u.email?.takeIf { it.isNotBlank() }?.let { correo ->
                    NxFila(
                        principal = correo,
                        secundario = "Correo",
                        negrita = false,
                        onClick = {
                            runCatching { contexto.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$correo"))) }
                        },
                    )
                }
                u.employeeNumber?.takeIf { it.isNotBlank() }?.let { NxFila(principal = it, secundario = "Número de empleado", negrita = false) }
                u.manager?.nombre?.takeIf { it.isNotBlank() }?.let { NxFila(principal = it, secundario = "Jefe directo", negrita = false, separador = false) }
            }
            NxGrupo(titulo = "Acceso") {
                NxFila(principal = UsuariosRules.ultimoAcceso(u, ahora), secundario = u.lastLoginDevice?.takeIf { it.isNotBlank() }, negrita = false)
                NxFila(principal = if (u.mfaEnabled == true) "Con verificación en dos pasos" else "Sin verificación en dos pasos", negrita = false)
                NxFila(
                    principal = when (val n = u.activeSessions ?: 0) {
                        0 -> "Sin sesiones abiertas"
                        1 -> "1 sesión abierta"
                        else -> "$n sesiones abiertas"
                    },
                    negrita = false,
                    separador = false,
                )
            }
            acciones()
        }
    }
}
