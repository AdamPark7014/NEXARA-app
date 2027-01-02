package mx.nexara.mobile.nativeapp.ui.console.modulos

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioVertientesRules
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxCifraVacia
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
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
    /** Con qué favoritos empieza quien nunca los ha tocado. */
    puesto: mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto.POR_MODULOS,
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

    val visibles = remember(extras, tieneClientes) {
        ModulosRules.visibles(extras, tieneClientes, soloMiPlan = AuthRepository(context).loadSession()?.navSoloMiPlan == true)
    }
    val favoritos = remember(guardados, visibles, puesto) { ModulosRules.favoritos(guardados, visibles, puesto) }
    val vertientes = remember(visibles) { ModulosRules.vertientes(visibles) }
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
        // Su ficha (qué puertas salen lo decide la API); «su día» solo existe para quien lo supervisa.
        onAbrirPersona = mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona.current ?: onAbrirPersona,
        onAbrirCliente = onAbrirCliente,
        vertientes = vertientes,
        onAbrirVertiente = { c ->
            haptics.tick()
            OperativoRules.areaPedida = OperativoRules.areaDeTarjeta(c.vertiente)
            c.modulo?.let(onAbrir) ?: onAbrirActividades()
        },
    )
}

/**
 * El contenido de la lanzadera, sin estado propio: se pinta igual en la app y en las capturas de la JVM.
 *
 * Ola 2 de UI/UX de teléfono (19-12-2026, punto 2): LA CUADRÍCULA PRIMERO y completa arriba del pliegue. Orden: búsqueda → las cuatro
 * áreas (Proyectos, Servicios, Comercial, Operativo) en una sola fila → todos los módulos en 4 columnas → los favoritos en UNA fila de
 * cifras. Todos los módulos están SIEMPRE en la cuadrícula (cambiar un favorito no mueve nada de lugar) y los favoritos son atajos con
 * su cifra del día; una cifra en cero no se pinta (dice lo que hace el módulo). Con letra grande la cuadrícula pasa a lista.
 */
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
    // Lo que ya abre un área no se repite en la cuadrícula (y al editar favoritos sí: ahí cada módulo se puede marcar).
    val abajo = remember(visibles, vertientes, editando) { if (editando) visibles else ModulosRules.sinVertientes(visibles, vertientes) }
    val familias = remember(abajo) { ModulosRules.porFamilia(abajo) }
    val tintas = remember(oscuro, visibles) { visibles.associate { it.clave to ModulosRules.tintaDe(it.clave, oscuro) } }
    val clavesFavoritas = remember(favoritos) { favoritos.map { it.clave }.toSet() }
    val abrir = onAbrir
    val alternar = onAlternar
    LazyColumn(
        modifier = Modifier.fillMaxSize().nxFondoDePantalla(),
        contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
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
            val hayVertientes = vertientes.isNotEmpty() && !editando
            if (lista) {
                // Letra grande: las áreas y los módulos en listas (los mosaicos de 4 columnas ya no caben).
                if (hayVertientes) {
                    item(key = "vertientes") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            vertientes.forEach { c ->
                                FilaVertiente(c, ModulosRules.tintaDeVertiente(c, oscuro), onClick = { onAbrirVertiente(c) })
                            }
                        }
                    }
                }
                if (favoritos.isNotEmpty() || editando || hayGuardados) {
                    item(key = "favoritos") {
                        BloqueDeFavoritos(favoritos, tintas, state, rol, editando, onEditando, hayGuardados, { m -> if (editando) alternar(m) else abrir(m) })
                    }
                }
                familias.forEach { (familia, modulos) ->
                    item(key = "familia-${familia.name}") {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 8.dp)) {
                            NxSectionTitle(title = familia.titulo)
                            NxGrupo {
                                modulos.forEachIndexed { i, m ->
                                    FilaModulo(m, tintas.getValue(m.clave), ModulosRules.resumen(m, rol), editando, m.clave in clavesFavoritas,
                                        separador = i < modulos.lastIndex, onClick = { if (editando) alternar(m) else abrir(m) })
                                }
                            }
                        }
                    }
                }
            } else {
                if (hayVertientes) {
                    item(key = "areas") {
                        // La cifra grande de cada área: las mismas llamadas que el Inicio; sin datos, su frase.
                        val datos = mx.nexara.mobile.nativeapp.ui.console.cifrasDeInicio(vertientes.map { it.vertiente }.toSet(), conDecidir = false)
                        val cifraDe = { c: ModulosRules.CuadroVertiente ->
                            mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules.principal(
                                mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules.cifrasDe(c.vertiente, datos.proyectos, datos.servicios, datos.operativo, datos.resumen),
                            )
                        }
                        // Maqueta v4 (21-12, igual que iOS): las áreas como tarjetas de vidrio con su dibujo, nombre y frase.
                        // Con cuatro en un teléfono, tarjetas angostas: Adam las quiere «en una sola fila y abajo todos los módulos».
                        if (vertientes.size > 3 && LocalConfiguration.current.screenWidthDp < 600) {
                            Row(Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                vertientes.forEach { c -> TarjetaAreaCorta(c, cifraDe(c), onClick = { onAbrirVertiente(c) }, modifier = Modifier.weight(1f).fillMaxHeight()) }
                            }
                        } else {
                            Row(Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                vertientes.forEach { c ->
                                    TarjetaArea(c, cifraDe(c), onClick = { onAbrirVertiente(c) }, modifier = Modifier.weight(1f).fillMaxHeight())
                                }
                            }
                        }
                    }
                }
                if (abajo.isNotEmpty()) {
                    // UNA cuadrícula de 4 columnas con todos los módulos (el color de cada mosaico ya dice la familia).
                    item(key = "todos") {
                        val planos = familias.flatMap { it.second }
                        Column {
                        // Editando favoritos las estrellas están en la cuadrícula: la instrucción va junto a ellas.
                        if (editando) {
                            Text(
                                ModulosRules.textoDeEdicion(clavesFavoritas.size),
                                fontSize = 13.sp, lineHeight = 17.sp, color = NxColors.Muted,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                        }
                        NxSectionTitle(title = "Todos", modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
                        Column(
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.clip(NxFormaGrupo).background(NxColors.Card).padding(horizontal = 6.dp, vertical = 12.dp),
                        ) {
                            planos.chunked(4).forEach { fila ->
                                Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) {
                                    fila.forEach { m ->
                                        CeldaMosaico(
                                            etiqueta = m.etiquetaCorta,
                                            tinta = tintas.getValue(m.clave),
                                            icono = m.icono(),
                                            descripcion = ModulosRules.descripcion(m, null, m.clave in clavesFavoritas),
                                            estrella = if (editando) m.clave in clavesFavoritas else null,
                                            onClick = { if (editando) alternar(m) else abrir(m) },
                                            modifier = Modifier.weight(1f),
                                            clave = m.extra?.name,
                                        )
                                    }
                                    repeat(4 - fila.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                        }
                        }
                    }
                }
                if (favoritos.isNotEmpty() || editando || hayGuardados) {
                    item(key = "favoritos") {
                        BloqueDeFavoritos(favoritos, tintas, state, rol, editando, onEditando, hayGuardados, { m -> if (editando) alternar(m) else abrir(m) })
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

/**
 * Los favoritos en UNA fila: tarjetas del mismo alto con el módulo, su cifra del día (los centavos más chicos) y lo que cuenta. Dos
 * caben a lo ancho; con tres o cuatro la fila se desliza. Una cifra en cero no se pinta: la tarjeta dice lo que se hace en el módulo.
 */
@Composable
private fun BloqueDeFavoritos(
    favoritos: List<ModulosRules.Modulo>,
    tintas: Map<String, NxTinta>,
    state: ModulosUiState,
    rol: MoreHubRules.Rol,
    editando: Boolean,
    onEditando: (Boolean) -> Unit,
    hayGuardados: Boolean,
    onClick: (ModulosRules.Modulo) -> Unit,
) {
    Column(Modifier.padding(top = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            NxSectionTitle(title = "Favoritos", modifier = Modifier.weight(1f))
            NxTextButton(text = if (editando) "Listo" else "Editar", onClick = { onEditando(!editando) })
        }
        if (favoritos.isEmpty()) {
            Text(
                if (editando) "Toca los módulos que más usas y aquí verás su cifra del día." else "Elige tus favoritos para ver aquí su cifra del día.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(bottom = 4.dp),
            )
            if (!editando && hayGuardados) NxTextButton(text = "Elegir favoritos", onClick = { onEditando(true) })
        } else {
            val ancho = LocalConfiguration.current.screenWidthDp.dp - NxMedidas.MargenLateral * 2
            // Uno o dos: media pantalla cada uno, como en iPhone (uno solo no se estira).
            // Tres o cuatro en el teléfono: de dos en dos, todos a la vista (en una fila el tercero quedaba cortado).
            val enTelefono = LocalConfiguration.current.screenWidthDp < 600
            val unidad = if (enTelefono || favoritos.size <= 2) ((ancho - 10.dp) / 2).coerceAtMost(260.dp) else 168.dp
            val filas = if (enTelefono) favoritos.chunked(2) else listOf(favoritos)
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                filas.forEach { fila ->
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        fila.forEach { m ->
                            FavoritoCompacto(
                                modulo = m,
                                tinta = tintas.getValue(m.clave),
                                cifra = state.cifras[m.clave]?.takeUnless { nxCifraVacia(it.valor) },
                                resumen = ModulosRules.resumen(m, rol),
                                editando = editando,
                                onClick = { onClick(m) },
                                modifier = Modifier.width(unidad),
                            )
                        }
                    }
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
        .sortedBy { ModulosRules.cercania(it, consulta) }
        .map { ModulosRules.Resultado(ModulosRules.TipoResultado.MODULO, 0L, it.clave, it.etiqueta, ModulosRules.resumen(it, rol)) }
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
                                NxAvatar(r.titulo, fotoUrl = r.foto, lado = 40.dp, semilla = r.id.toString())
                            } else if (r.tipo == ModulosRules.TipoResultado.MODULO) {
                                ModulosRules.porClave(r.clave)?.let { m ->
                                    NxMosaico(NxTintas.deModulo(m.familia, m.variacion, NxThemeOscuro()), m.icono(), lado = 40.dp, clave = m.clave)
                                }
                            } else {
                                // Cliente y cotización llevan el glifo y la tinta de SU módulo (los de la lanzadera), no una lupa gris.
                                val clave = if (r.tipo == ModulosRules.TipoResultado.COTIZACION) CoreExtraModule.COTIZACIONES.key else ModulosRules.CLAVE_CLIENTES
                                ModulosRules.porClave(clave)?.let { m ->
                                    NxMosaico(NxTintas.deModulo(m.familia, m.variacion, NxThemeOscuro()), m.icono(), lado = 40.dp, clave = m.clave)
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
        if (mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(cuadro.vertiente.name)) mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(cuadro.vertiente.name, lado = 52.dp) else NxMosaico(tinta, cuadro.icono(), lado = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(v.titulo, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(v.frase, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted)
    }
}

/** Alto fijo de todas las tarjetas de favorito: la fila nunca queda con tarjetas de alturas distintas. */
/** Con tres renglones de resumen cabe igual que con su cifra: todas las tarjetas salen del mismo alto. */
private val ALTO_FAVORITO = 88.dp

/**
 * Favorito compacto: mosaico de 36, el nombre y debajo su cifra del día (los centavos más chicos) con su pie en una línea o, sin
 * cifra viva (o en cero), lo que hace el módulo. Todas del mismo alto.
 */
@Composable
private fun FavoritoCompacto(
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
    Row(
        modifier
            .heightIn(min = ALTO_FAVORITO)
            .nxPresion(fuente)
            .clip(NxFormaGrupo)
            .background(NxColors.Card)
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = descripcion }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // La estrella va bajo el dibujo: junto al nombre se lo comía («Facturaci…»).
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            NxMosaico(tinta, modulo.icono(), lado = 36.dp, clave = modulo.clave)
            if (editando) Icon(Icons.Filled.Star, contentDescription = null, tint = NxColors.Warning, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(0.dp)) {
            Text(modulo.etiqueta, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (cifra != null) {
                // La cifra se achica hasta caber: un importe nunca pierde su último dígito (letra grande incluida).
                // Caja de alto fijo: el pie queda a la misma altura en todas las tarjetas aunque una cifra se achique.
                var tamano by remember(cifra.valor) { mutableStateOf(22f) }
                Box(Modifier.fillMaxWidth().height(30.dp), contentAlignment = Alignment.CenterStart) {
                    Text(
                        NxDinero.anotar(cifra.valor),
                        style = MaterialTheme.typography.titleLarge.copy(fontSize = tamano.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                        color = NxColors.Slate,
                        maxLines = 1,
                        softWrap = false,
                        onTextLayout = { if (it.hasVisualOverflow && tamano > 13f) tamano -= 1f },
                    )
                }
                Text(cifra.pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            } else {
                Text(resumen, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/**
 * Un cuadro de la cuadrícula (módulo o área): mosaico de 48 con glifo blanco y la etiqueta de 13 en UNA línea. [estrella] `null` = sin
 * estrella (fuera de edición); `true`/`false` = el módulo es favorito o no, mientras se eligen los favoritos.
 */
@Composable
private fun CeldaMosaico(
    etiqueta: String,
    tinta: NxTinta,
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    descripcion: String,
    estrella: Boolean?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    /** Clave del dibujo a color de la maqueta (`NxIconoColor`); sin dibujo, el mosaico de siempre. */
    clave: String? = null,
) {
    val fuente = remember { MutableInteractionSource() }
    Column(
        modifier
            .nxPresion(fuente)
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(16.dp))
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = descripcion }
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            if (clave != null && mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(clave)) {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(clave, lado = 56.dp)
            } else {
                NxMosaico(tinta, icono, lado = 48.dp)
            }
            if (estrella != null) {
                Box(
                    Modifier.offset(x = 8.dp, y = (-8).dp).size(24.dp).clip(CircleShape).background(NxColors.Card),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (estrella) Icons.Filled.Star else Icons.Outlined.StarBorder,
                        contentDescription = null,
                        tint = if (estrella) NxColors.Warning else NxColors.Muted,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
        Text(
            etiqueta,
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
        inicio = { NxMosaico(tinta, modulo.icono(), lado = 40.dp, clave = modulo.clave) },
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

/** El color de la cifra de cada área (el mismo del dibujo). */
private fun colorDeArea(v: ModulosRules.Vertiente): Color = when (v) {
    ModulosRules.Vertiente.PROYECTOS, ModulosRules.Vertiente.COMERCIAL -> Color(0xFF3B7DD8)
    ModulosRules.Vertiente.SERVICIOS -> Color(0xFF7C62C9)
    ModulosRules.Vertiente.OPERATIVO -> Color(0xFFE67828)
}

/** La tarjeta cuando son cuatro en una fila: dibujo, nombre y su cifra («1 en obra»). Su frase no cabe: la dice TalkBack. iOS: `tarjetaAreaCorta`. */
@Composable
private fun TarjetaAreaCorta(
    cuadro: ModulosRules.CuadroVertiente,
    cifra: mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules.Cifra?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val texto = cifra?.let { "${it.valor} ${it.etiqueta}" } ?: InicioVertientesRules.frase(cuadro.vertiente)
    Column(
        modifier
            .heightIn(min = 112.dp)
            .clip(NxFormaGrupo)
            .background(c.card)
            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "${cuadro.vertiente.titulo}, $texto" }
            .padding(horizontal = 4.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(cuadro.vertiente.name.lowercase(), lado = 40.dp)
        Text(cuadro.vertiente.titulo, fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1, softWrap = false)
        if (cifra != null) {
            Text(
                texto,
                fontSize = 12.sp,
                lineHeight = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = colorDeArea(cuadro.vertiente),
                textAlign = TextAlign.Center,
                maxLines = 2,
            )
        }
    }
}

/** Una tarjeta de área (maqueta v4): dibujo de color, nombre y lo que se hace ahí. */
@Composable
private fun TarjetaArea(
    cuadro: ModulosRules.CuadroVertiente,
    cifra: mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules.Cifra?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    Column(
        modifier
            .heightIn(min = 128.dp)
            .clip(NxFormaGrupo)
            .background(c.card)
            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = "${cuadro.vertiente.titulo}, " + (cifra?.let { "${it.valor} ${it.etiqueta}" } ?: InicioVertientesRules.frase(cuadro.vertiente))
            }
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(cuadro.vertiente.name.lowercase(), lado = 40.dp)
        Spacer(Modifier.height(4.dp))
        Text(cuadro.vertiente.titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1)
        if (cifra != null) {
            // Maqueta v4 (igual que iOS): la primera cifra que no vale cero, grande y en el color del dibujo del área.
            Text(cifra.valor.toString(), style = MaterialTheme.typography.titleLarge.copy(fontSize = 28.sp, lineHeight = 32.sp, fontFeatureSettings = "tnum"), color = colorDeArea(cuadro.vertiente), maxLines = 1)
            Text(cifra.etiqueta, fontSize = 13.sp, color = c.muted, maxLines = 1)
        } else {
            Text(InicioVertientesRules.frase(cuadro.vertiente), fontSize = 13.sp, lineHeight = 17.sp, color = c.muted, maxLines = 3)
        }
    }
}
