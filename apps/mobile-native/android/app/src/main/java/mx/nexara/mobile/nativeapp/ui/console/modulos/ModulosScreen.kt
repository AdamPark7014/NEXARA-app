package mx.nexara.mobile.nativeapp.ui.console.modulos

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/** El ícono del mosaico de cada módulo (de línea, blanco sobre la tinta). */
internal fun ModulosRules.Modulo.icono() =
    extra?.let { IconosModulo.de(it) } ?: IconosModulo.Clientes

/**
 * «Módulos» (antes «Más»): la lanzadera. Búsqueda global arriba (módulo, cliente, folio o persona),
 * favoritos con su dato vivo y los doce módulos como mosaicos de color por familia. Con letra grande pasa a
 * lista. Solo salen los módulos que el rol puede abrir.
 */
@Composable
fun ModulosScreen(
    extras: List<CoreExtraModule>,
    tieneClientes: Boolean,
    onAbrir: (ModulosRules.Modulo) -> Unit,
    onAbrirCotizacion: (Long) -> Unit,
    onAbrirPersona: (Long) -> Unit,
    onAbrirCliente: (Long) -> Unit,
    /** La persona tiene la pestaña Actividades: la vertiente Operativo la abre. */
    tieneActividades: Boolean = false,
    onAbrirActividades: () -> Unit = {},
    vm: ModulosViewModel = viewModel(),
) {
    val context = LocalContext.current
    val state by vm.state.collectAsState()
    val guardados by vm.favoritosStore.favoritos.collectAsState()
    val oscuro = NxTheme.colors.isDark
    val haptics = rememberNxHaptics()
    val escala = LocalDensity.current.fontScale
    val lista = ModulosRules.usaLista(escala)

    val visibles = remember(extras, tieneClientes) { ModulosRules.visibles(extras, tieneClientes) }
    val favoritos = remember(guardados, visibles) { ModulosRules.favoritos(guardados, visibles) }
    val vertientes = remember(visibles, tieneActividades) { ModulosRules.vertientes(visibles, tieneActividades) }
    var editando by rememberSaveable { mutableStateOf(false) }
    var consulta by rememberSaveable { mutableStateOf("") }
    val rol = remember(context) {
        val u = AuthRepository(context).loadSession()
        MoreHubRules.Rol(
            direccion = PorRol.esDireccion(u),
            operaAlmacen = PorRol.operaAlmacen(u),
            administraHerramientas = PorRol.administraHerramientas(u),
            daDeAltaUnidades = PorRol.daDeAltaUnidades(u),
        )
    }

    LaunchedEffect(favoritos.map { it.clave }, extras) { vm.cargarCifras(favoritos.map { it.clave }, extras) }
    LaunchedEffect(consulta, tieneClientes) {
        vm.buscar(
            consulta = consulta,
            conClientes = tieneClientes,
            conCotizaciones = CoreExtraModule.COTIZACIONES in extras,
        )
    }

    val alternar: (ModulosRules.Modulo) -> Unit = { m ->
        val (nuevos, cupo) = ModulosRules.alternarFavorito(favoritos.map { it.clave }, m.clave)
        if (cupo) {
            haptics.tick()
            vm.favoritosStore.guardar(nuevos)
        } else {
            haptics.rechazo()
        }
    }
    val abrir: (ModulosRules.Modulo) -> Unit = { m ->
        haptics.tick()
        onAbrir(m)
    }

    ModulosContenido(
        visibles = visibles,
        favoritos = favoritos,
        state = state,
        rol = rol,
        lista = lista,
        consulta = consulta,
        onConsulta = { consulta = it },
        editando = editando,
        onEditando = { editando = it },
        hayGuardados = guardados != null,
        onAlternar = alternar,
        onAbrir = abrir,
        onAbrirCotizacion = onAbrirCotizacion,
        onAbrirPersona = onAbrirPersona,
        onAbrirCliente = onAbrirCliente,
        vertientes = vertientes,
        onAbrirVertiente = { c ->
            haptics.tick()
            OperativoRules.areaPedida = OperativoRules.areaDeTarjeta(c.vertiente)
            c.modulo?.let(onAbrir) ?: onAbrirActividades()
        },
    )
}

/** El contenido de la lanzadera, sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun ModulosContenido(
    visibles: List<ModulosRules.Modulo>,
    favoritos: List<ModulosRules.Modulo>,
    state: ModulosUiState,
    rol: MoreHubRules.Rol,
    lista: Boolean,
    consulta: String,
    onConsulta: (String) -> Unit,
    editando: Boolean,
    onEditando: (Boolean) -> Unit,
    hayGuardados: Boolean,
    onAlternar: (ModulosRules.Modulo) -> Unit,
    onAbrir: (ModulosRules.Modulo) -> Unit,
    onAbrirCotizacion: (Long) -> Unit,
    onAbrirPersona: (Long) -> Unit,
    onAbrirCliente: (Long) -> Unit,
    vertientes: List<ModulosRules.CuadroVertiente> = emptyList(),
    onAbrirVertiente: (ModulosRules.CuadroVertiente) -> Unit = {},
) {
    val oscuro = NxTheme.colors.isDark
    // Lo que ya abre un cuadro grande no se repite en la cuadrícula.
    val abajo = remember(visibles, vertientes) { ModulosRules.sinVertientes(visibles, vertientes) }
    val restantes = remember(abajo, favoritos, editando) { ModulosRules.restantes(abajo, favoritos, editando) }
    val familias = remember(restantes) { ModulosRules.porFamilia(restantes) }
    val tintas = remember(oscuro, visibles) { visibles.associate { it.clave to ModulosRules.tintaDe(it.clave, oscuro) } }
    val abrir = onAbrir
    val alternar = onAlternar
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(NxColors.Surface),
        contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        item(key = "buscar") {
            NxSearchField(
                value = consulta,
                onValueChange = onConsulta,
                placeholder = "Módulo, cliente, folio o persona",
            )
        }

        if (consulta.isNotBlank()) {
            resultados(consulta, visibles, rol, state, abrir, onAbrirCotizacion, onAbrirPersona, onAbrirCliente)
        } else {
            if (vertientes.isNotEmpty() && !editando) {
                item(key = "vertientes") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        vertientes.forEach { c ->
                            FilaVertiente(c, ModulosRules.tintaDeVertiente(c, oscuro), onClick = { onAbrirVertiente(c) })
                        }
                    }
                }
            }
            if (favoritos.isNotEmpty() || editando) {
                item(key = "favoritos") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NxSectionTitle(title = "Favoritos", modifier = Modifier.weight(1f))
                            TextButton(onClick = { onEditando(!editando) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                                Text(if (editando) "Listo" else "Editar", color = NxColors.BrandDark, style = MaterialTheme.typography.labelLarge)
                            }
                        }
                        if (favoritos.isEmpty()) {
                            Text(
                                "Marca con la estrella los módulos que más usas y aquí verás su cifra del día.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = NxColors.Muted,
                            )
                        }
                        favoritos.chunked(2).forEach { par ->
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                                par.forEach { m ->
                                    TileFavorito(
                                        modulo = m,
                                        tinta = tintas.getValue(m.clave),
                                        cifra = state.cifras[m.clave],
                                        resumen = ModulosRules.resumen(m, rol),
                                        editando = editando,
                                        onClick = { if (editando) alternar(m) else abrir(m) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                if (par.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
            if (favoritos.isEmpty() && !editando && hayGuardados) {
                item(key = "editar-vacio") {
                    TextButton(onClick = { onEditando(true) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                        Text("Elegir favoritos", color = NxColors.BrandDark, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            if (lista) {
                // Letra grande: una lista por familia (los mosaicos de 4 columnas ya no caben).
                familias.forEach { (familia, modulos) ->
                    item(key = "familia-${familia.name}") {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            NxSectionTitle(title = familia.titulo)
                            NxGrupo {
                                modulos.forEachIndexed { i, m ->
                                    FilaModulo(m, tintas.getValue(m.clave), ModulosRules.resumen(m, rol), editando, m.clave in favoritos.map { it.clave },
                                        separador = i < modulos.lastIndex, onClick = { if (editando) alternar(m) else abrir(m) })
                                }
                            }
                        }
                    }
                }
            } else if (restantes.isNotEmpty()) {
                // UNA cuadrícula de 4 columnas con todos los módulos (maqueta de la dirección v2, pantalla 3: «Todos los módulos · 12»): el color de
                // cada mosaico ya dice la familia, y partirla en rótulos por familia dejaba un mosaico solo en cada renglón. Los rótulos por familia
                // quedan para la lista de letra grande.
                item(key = "todos") {
                    val planos = familias.flatMap { it.second }
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        NxSectionTitle(title = (if (favoritos.isEmpty() && !editando) "Todos los módulos" else "Más módulos") + " · ${planos.size}")
                        planos.chunked(4).forEach { fila ->
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                fila.forEach { m ->
                                    CeldaMosaico(
                                        modulo = m,
                                        tinta = tintas.getValue(m.clave),
                                        esFavorito = m.clave in favoritos.map { it.clave },
                                        editando = editando,
                                        onClick = { if (editando) alternar(m) else abrir(m) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                repeat(4 - fila.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
            }
            if (visibles.isEmpty()) {
                item(key = "vacio") {
                    NxEmptyState(
                        title = "Sin módulos",
                        subtitle = "Tu cuenta todavía no tiene módulos. Pídele a dirección que te los active.",
                        icon = IconosModulo.Proyectos,
                    )
                }
            }
        }
    }
}

// ── Resultados de la búsqueda ───────────────────────────────────────────────

private fun androidx.compose.foundation.lazy.LazyListScope.resultados(
    consulta: String,
    visibles: List<ModulosRules.Modulo>,
    rol: MoreHubRules.Rol,
    state: ModulosUiState,
    abrir: (ModulosRules.Modulo) -> Unit,
    onCotizacion: (Long) -> Unit,
    onPersona: (Long) -> Unit,
    onCliente: (Long) -> Unit,
) {
    val locales = visibles.filter { ModulosRules.coincide(it, consulta, ModulosRules.resumen(it, rol)) }
        .map { ModulosRules.Resultado(ModulosRules.TipoResultado.MODULO, 0L, it.clave, it.etiqueta, it.familia.titulo) }
    val grupos = ModulosRules.agruparResultados(locales + state.remotos)
    if (grupos.isEmpty()) {
        item(key = "sin-resultados") {
            if (state.buscando) {
                Text("Buscando…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(top = 8.dp))
            } else {
                NxEmptyState(
                    title = "Sin resultados",
                    subtitle = "Nada coincide con «${consulta.trim()}». Prueba con el nombre de un módulo, un cliente, un folio o una persona.",
                    icon = Icons.Outlined.Search,
                )
            }
        }
        return
    }
    grupos.forEach { (tipo, lista) ->
        item(key = "grupo-${tipo.name}") {
            NxGrupo(titulo = tipo.titulo) {
                lista.forEachIndexed { i, r ->
                    NxFila(
                        principal = r.titulo,
                        secundario = r.detalle,
                        separador = i < lista.lastIndex,
                        onClick = {
                            when (r.tipo) {
                                ModulosRules.TipoResultado.MODULO -> ModulosRules.porClave(r.clave)?.let(abrir)
                                ModulosRules.TipoResultado.PERSONA -> onPersona(r.id)
                                ModulosRules.TipoResultado.CLIENTE -> onCliente(r.id)
                                ModulosRules.TipoResultado.COTIZACION -> onCotizacion(r.id)
                            }
                        },
                        inicio = {
                            if (r.tipo == ModulosRules.TipoResultado.PERSONA) {
                                NxAvatar(r.titulo, lado = 40.dp, semilla = r.id.toString())
                            } else if (r.tipo == ModulosRules.TipoResultado.MODULO) {
                                ModulosRules.porClave(r.clave)?.let { m ->
                                    NxMosaico(NxTintas.deModulo(m.familia, m.variacion, NxThemeOscuro()), m.icono(), lado = 40.dp)
                                }
                            } else {
                                // Cliente y cotización llevan el glifo y la tinta de SU módulo (los de la lanzadera), no una lupa gris.
                                val clave = if (r.tipo == ModulosRules.TipoResultado.COTIZACION) CoreExtraModule.COTIZACIONES.key else ModulosRules.CLAVE_CLIENTES
                                ModulosRules.porClave(clave)?.let { m ->
                                    NxMosaico(NxTintas.deModulo(m.familia, m.variacion, NxThemeOscuro()), m.icono(), lado = 40.dp)
                                } ?: Icon(Icons.Outlined.Search, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(24.dp))
                            }
                        },
                    )
                }
            }
        }
    }
    if (state.buscando) item(key = "buscando") { Text("Buscando más…", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
}

@Composable
private fun NxThemeOscuro(): Boolean = NxTheme.colors.isDark

// ── Piezas ──────────────────────────────────────────────────────────────────

/** El ícono del cuadro grande: el de su módulo y, para Operativo, la palomita de las tareas. */
internal fun ModulosRules.CuadroVertiente.icono() =
    if (vertiente == ModulosRules.Vertiente.COMERCIAL) Icons.Outlined.ShoppingCart else modulo?.icono() ?: Icons.Outlined.TaskAlt

/** Vertiente: un renglón grande de lado a lado con su mosaico de 48, el nombre y qué hay dentro. */
@Composable
private fun FilaVertiente(cuadro: ModulosRules.CuadroVertiente, tinta: NxTinta, onClick: () -> Unit) {
    val fuente = remember { MutableInteractionSource() }
    val v = cuadro.vertiente
    Row(
        Modifier
            .fillMaxWidth()
            .nxPresion(fuente)
            .clip(NxFormaGrupo)
            .background(NxColors.Card)
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "${v.titulo}, ${v.frase}" }
            .heightIn(min = 80.dp)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        NxMosaico(tinta, cuadro.icono(), lado = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(v.titulo, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(v.frase, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted)
    }
}

/** Favorito: mosaico de 40, el nombre y su cifra del día (22 en negrita) o, sin dato vivo, lo que hace el módulo. */
@Composable
private fun TileFavorito(
    modulo: ModulosRules.Modulo,
    tinta: NxTinta,
    cifra: ModulosRules.Cifra?,
    resumen: String,
    editando: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val fuente = remember { MutableInteractionSource() }
    val descripcion = ModulosRules.descripcion(modulo, cifra, favorito = true)
    Column(
        modifier
            .fillMaxHeight()
            .nxPresion(fuente)
            .clip(NxFormaGrupo)
            .background(NxColors.Card)
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = descripcion }
            .heightIn(min = 120.dp)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            NxMosaico(tinta, modulo.icono(), lado = 40.dp)
            Spacer(Modifier.weight(1f))
            if (editando) Icon(Icons.Filled.Star, contentDescription = null, tint = NxColors.Warning, modifier = Modifier.size(24.dp))
        }
        Text(modulo.etiqueta, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (cifra != null) {
            // La cifra y su pie en dos líneas fijas: los mosaicos de una fila quedan del mismo alto.
            Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
                // La cifra se achica hasta caber: un importe nunca pierde su último dígito (letra grande incluida).
                var tamano by remember(cifra.valor) { mutableStateOf(22f) }
                Text(
                    cifra.valor,
                    style = MaterialTheme.typography.titleLarge.copy(fontSize = tamano.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                    color = NxColors.Slate,
                    maxLines = 1,
                    softWrap = false,
                    onTextLayout = { if (it.hasVisualOverflow && tamano > 13f) tamano -= 1f },
                )
                Text(cifra.pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        } else {
            Text(resumen, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Un módulo de la cuadrícula: mosaico de 56 con glifo blanco y la etiqueta de 13 en una línea. */
@Composable
private fun CeldaMosaico(
    modulo: ModulosRules.Modulo,
    tinta: NxTinta,
    esFavorito: Boolean,
    editando: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val fuente = remember { MutableInteractionSource() }
    Column(
        modifier
            .nxPresion(fuente)
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(16.dp))
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = ModulosRules.descripcion(modulo, null, esFavorito) }
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            NxMosaico(tinta, modulo.icono(), lado = 56.dp)
            if (editando) {
                Box(
                    Modifier.offset(x = 8.dp, y = (-8).dp).size(24.dp).clip(CircleShape).background(NxColors.Card),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (esFavorito) Icons.Filled.Star else Icons.Outlined.StarBorder,
                        contentDescription = null,
                        tint = if (esFavorito) NxColors.Warning else NxColors.Muted,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
        Text(
            modulo.etiquetaCorta,
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Slate,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
    }
}

/** El mismo módulo en la lista de letra grande. */
@Composable
private fun FilaModulo(
    modulo: ModulosRules.Modulo,
    tinta: NxTinta,
    resumen: String,
    editando: Boolean,
    esFavorito: Boolean,
    separador: Boolean,
    onClick: () -> Unit,
) {
    NxFila(
        principal = modulo.etiqueta,
        secundario = resumen,
        inicio = { NxMosaico(tinta, modulo.icono(), lado = 40.dp) },
        fin = if (editando) ({
            Icon(
                if (esFavorito) Icons.Filled.Star else Icons.Outlined.StarBorder,
                contentDescription = if (esFavorito) "Quitar de favoritos" else "Añadir a favoritos",
                tint = if (esFavorito) NxColors.Warning else NxColors.Muted,
            )
        }) else null,
        separador = separador,
        onClick = onClick,
    )
}
