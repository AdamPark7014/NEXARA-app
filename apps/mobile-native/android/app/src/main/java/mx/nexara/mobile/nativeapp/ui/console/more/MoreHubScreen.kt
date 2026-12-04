package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import mx.nexara.mobile.nativeapp.data.SessionRevision
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes

/** Icono de cada módulo de «Más» (de línea; ver [IconosModulo]). */
fun CoreExtraModule.icon(): ImageVector = IconosModulo.de(this)

/**
 * «Más»: el resto de NEXARA Core que el rol puede abrir.
 *
 * Todos se abren dentro de la app: los que solo mandaban a la web se quitaron
 * (05-10-2026), así que aquí no hay ficha de «ábrelo en la web».
 *
 * Los grupos son por lo que la persona viene a hacer —clientes y obra, trabajo del equipo, recursos,
 * dinero— y cada renglón dice en UNA línea qué hace ahí ([MoreHubRules]). Cerrar sesión vive en
 * «Mi perfil» (la tarjeta de arriba), no aquí.
 */
@Composable
fun MoreHubScreen(
    modules: List<CoreExtraModule>,
    onOpen: (CoreExtraModule) -> Unit,
    onOpenProfile: () -> Unit = {},
    /** Clientes dejó de ser pestaña (v2: Inicio · Actividades · Chat · Asistencia · Más); vive aquí si el rol lo ve. */
    onOpenClientes: (() -> Unit)? = null,
) {
    val secciones = remember(modules, onOpenClientes != null) {
        val agrupadas = MoreHubRules.agrupar(modules)
        // Clientes abre el padrón y no es un [CoreExtraModule]: va en «Clientes y obra», primero.
        if (onOpenClientes != null && agrupadas.none { it.first == MoreHubRules.Seccion.CLIENTES_OBRA }) {
            listOf(MoreHubRules.Seccion.CLIENTES_OBRA to emptyList<CoreExtraModule>()) + agrupadas
        } else {
            agrupadas
        }
    }
    val context = LocalContext.current
    val revision by SessionRevision.valor.collectAsState()
    val user by produceState<SessionUser?>(initialValue = null, revision) {
        value = SessionStore(context).load()
    }
    val rol = remember(user) {
        MoreHubRules.Rol(
            direccion = PorRol.esDireccion(user),
            operaAlmacen = PorRol.operaAlmacen(user),
            administraHerramientas = PorRol.administraHerramientas(user),
            daDeAltaUnidades = PorRol.daDeAltaUnidades(user),
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(NxColors.Surface),
        contentPadding = PaddingValues(
            start = NxMedidas.MargenLateral,
            end = NxMedidas.MargenLateral,
            top = NxMedidas.EntreTarjetas,
            bottom = NxMedidas.EntreSecciones + 8.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        user?.let { sessionUser ->
            item(key = "profile-header", contentType = "profile") {
                ProfileHeaderCard(user = sessionUser, onClick = onOpenProfile)
            }
        }
        secciones.forEachIndexed { indice, (seccion, lista) ->
            item(key = "header-${seccion.name}", contentType = "header") {
                // 12 de la lista + 12 propios = 24 entre secciones; la primera va pegada a lo de arriba.
                NxSectionTitle(
                    title = seccion.titulo,
                    modifier = Modifier.padding(top = if (indice == 0 && user == null) 0.dp else NxMedidas.EntreTarjetas),
                )
            }
            if (seccion == MoreHubRules.Seccion.CLIENTES_OBRA && onOpenClientes != null) {
                item(key = "module-clientes", contentType = "module") {
                    HubCard(
                        icon = IconosModulo.Clientes,
                        label = "Clientes",
                        summary = MoreHubRules.RESUMEN_CLIENTES,
                        onClick = onOpenClientes,
                    )
                }
            }
            items(lista, key = { it.key }, contentType = { "module" }) { module ->
                HubCard(
                    icon = module.icon(),
                    label = module.label,
                    summary = MoreHubRules.resumen(module, rol),
                    onClick = { onOpen(module) },
                )
            }
        }
        item(key = "version", contentType = "footer") {
            NxAppMetaFooter(modifier = Modifier.padding(top = NxMedidas.EntreTarjetas))
        }
    }
}

/** Quién eres, arriba del todo: foto (o iniciales) y nombre — «Más» hace de menú de cuenta. */
@Composable
private fun ProfileHeaderCard(user: SessionUser, onClick: () -> Unit) {
    NxCard(
        onClick = onClick,
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val avatarUrl = user.avatarUrl
            if (!avatarUrl.isNullOrBlank()) {
                AsyncImage(
                    model = toAbsoluteAssetUrl(avatarUrl),
                    contentDescription = user.nombre,
                    modifier = Modifier.size(52.dp).clip(CircleShape).border(2.dp, NxColors.Brand, CircleShape),
                    contentScale = ContentScale.Crop,
                )
            } else {
                val initials = user.nombre.split(" ")
                    .take(2)
                    .mapNotNull { it.firstOrNull()?.uppercaseChar() }
                    .joinToString("")
                    .ifBlank { "?" }
                Box(
                    modifier = Modifier.size(52.dp).clip(CircleShape).background(NxColors.Brand),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(initials, style = MaterialTheme.typography.titleMedium.copy(color = Color.White))
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    user.nombre.ifBlank { "Tu cuenta" },
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    user.department.ifBlank { "Mi perfil" },
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = NxColors.Muted,
            )
        }
    }
}

/** Renglón del hub: icono de línea en baldosa suave, nombre, UNA línea y flecha; 64 dp de alto como mínimo. */
@Composable
private fun HubCard(
    icon: ImageVector,
    label: String,
    summary: String,
    onClick: () -> Unit,
) {
    NxCard(
        onClick = onClick,
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .background(NxColors.BrandSoft, NxShapes.Button),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    icon,
                    contentDescription = null,
                    tint = NxColors.BrandDark,
                    modifier = Modifier.size(22.dp),
                )
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    label,
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    summary,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = NxColors.Muted,
            )
        }
    }
}
