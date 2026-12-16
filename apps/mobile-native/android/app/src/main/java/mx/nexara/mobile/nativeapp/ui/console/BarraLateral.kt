package mx.nexara.mobile.nativeapp.ui.console

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAdaptable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.theme.InterTight

/**
 * Qué lleva la barra lateral de pantalla ancha, sin Android (`BarraLateralRulesTest`): primero las pestañas de la
 * barra inferior (Inicio, Actividades, Chat, Asistencia, Módulos) y luego cada módulo que la persona abre, en los
 * grupos del hub de Módulos. Es lo mismo que la barra lateral de la web, con las mismas palabras.
 */
object BarraLateralRules {
    const val GRUPO_PRINCIPAL = "Principal"

    sealed interface Destino {
        val etiqueta: String
        data class Pestana(val ruta: String, override val etiqueta: String) : Destino
        data class Modulo(val modulo: CoreExtraModule) : Destino {
            override val etiqueta: String get() = modulo.label
        }
    }

    data class Grupo(val titulo: String, val destinos: List<Destino>)

    fun grupos(pestanas: List<Pair<String, String>>, extras: List<CoreExtraModule>): List<Grupo> = buildList {
        if (pestanas.isNotEmpty()) add(Grupo(GRUPO_PRINCIPAL, pestanas.map { (ruta, etiqueta) -> Destino.Pestana(ruta, etiqueta) }))
        MoreHubRules.agrupar(extras).forEach { (seccion, modulos) ->
            add(Grupo(seccion.titulo, modulos.map { Destino.Modulo(it) }))
        }
    }

    /**
     * Cuál se marca: el módulo cuya pantalla raíz está abierta; si no hay, la pestaña de la ruta actual. Así un módulo
     * abierto no enciende también «Módulos», como en la web, donde se marca un solo renglón.
     */
    fun marcado(d: Destino, pestanaActual: String?, rutaActual: String?, extras: List<CoreExtraModule>): Boolean {
        val moduloAbierto = rutaActual?.let { r -> extras.firstOrNull { ConsoleRoutes.forExtra(it) == r } }
        return when (d) {
            is Destino.Modulo -> d.modulo == moduloAbierto
            is Destino.Pestana -> moduloAbierto == null && d.ruta == pestanaActual
        }
    }
}

/** La barra lateral fija de pantalla ancha (desde 900 dp, como la web): logo, grupos y cada destino con su nombre. */
@Composable
internal fun NxBarraLateral(
    pestanas: List<NxBottomTab>,
    extras: List<CoreExtraModule>,
    pestanaActual: String?,
    rutaActual: String?,
    onPestana: (String) -> Unit,
    onModulo: (CoreExtraModule) -> Unit,
) {
    val c = NxTheme.colors
    val grupos = BarraLateralRules.grupos(pestanas.map { it.route to it.label }, extras)
    Row(Modifier.fillMaxHeight()) {
        Column(
            Modifier
                .width(NxAdaptable.BARRA_LATERAL_DP.dp)
                .fillMaxHeight()
                .background(c.card)
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Row(
                Modifier.padding(start = 8.dp, top = 4.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    Modifier.size(32.dp).clip(RoundedCornerShape(8.dp)).background(NxTokens.Dark.Bg),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(painterResource(R.drawable.logo_nexara), contentDescription = null, modifier = Modifier.size(28.dp), contentScale = ContentScale.Fit)
                }
                Text("NEXARA", fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = c.fg, letterSpacing = 0.6.sp)
            }
            grupos.forEachIndexed { i, g ->
                if (i > 0) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        g.titulo.uppercase(),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.8.sp,
                        color = c.muted,
                        modifier = Modifier.padding(start = 12.dp, bottom = 4.dp).semantics { heading() },
                    )
                }
                g.destinos.forEach { d ->
                    val marcado = BarraLateralRules.marcado(d, pestanaActual, rutaActual, extras)
                    when (d) {
                        is BarraLateralRules.Destino.Pestana -> {
                            val tab = pestanas.first { it.route == d.ruta }
                            FilaDeBarra(
                                etiqueta = d.etiqueta,
                                marcado = marcado,
                                insignia = tab.badge?.takeIf { it > 0 },
                                insigniaNeutra = tab.badgeNeutro,
                                icono = {
                                    Icon(
                                        if (marcado) (tab.selectedIcon ?: tab.icon) else tab.icon,
                                        contentDescription = null,
                                        tint = if (marcado) c.brandText else c.fg2,
                                        modifier = Modifier.size(22.dp),
                                    )
                                },
                                onClick = { if (!marcado) onPestana(d.ruta) },
                            )
                        }
                        is BarraLateralRules.Destino.Modulo -> {
                            val tinta = ModulosRules.tintaDe(d.modulo.key, c.isDark)
                            FilaDeBarra(
                                etiqueta = d.etiqueta,
                                marcado = marcado,
                                icono = { CuadroDeModulo(IconosModulo.de(d.modulo), tinta.relleno) },
                                onClick = { if (!marcado) onModulo(d.modulo) },
                            )
                        }
                    }
                }
            }
        }
        VerticalDivider(color = c.border, thickness = 1.dp)
    }
}

@Composable
private fun CuadroDeModulo(icono: ImageVector, color: Color) {
    Box(Modifier.size(24.dp).clip(RoundedCornerShape(6.dp)).background(color), contentAlignment = Alignment.Center) {
        Icon(icono, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
    }
}

@Composable
private fun FilaDeBarra(
    etiqueta: String,
    marcado: Boolean,
    icono: @Composable () -> Unit,
    onClick: () -> Unit,
    insignia: Int? = null,
    insigniaNeutra: Boolean = false,
) {
    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (marcado) c.brandSoft else Color.Transparent)
            .clickable(role = Role.Tab, onClick = onClick)
            .semantics { selected = marcado }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) { icono() }
        Text(
            etiqueta,
            fontSize = 14.sp,
            fontWeight = if (marcado) FontWeight.SemiBold else FontWeight.Medium,
            color = if (marcado) c.brandText else c.fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (insignia != null) {
            Box(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (insigniaNeutra) c.fg2 else c.danger)
                    .padding(horizontal = 7.dp, vertical = 1.dp),
            ) {
                Text(if (insignia > 99) "99+" else insignia.toString(), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = if (insigniaNeutra) c.card else Color.White)
            }
        }
    }
}
