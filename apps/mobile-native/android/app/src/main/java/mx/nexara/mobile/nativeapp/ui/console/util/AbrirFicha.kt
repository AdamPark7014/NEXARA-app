package mx.nexara.mobile.nativeapp.ui.console.util

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * Abrir la ficha de lo que se nombra en otra pantalla (Adam, 28-12-2026: «la gente está acostumbrada a que intuitivamente le picas a
 * ciertas cosas y abre cierta información a detalle»). Cada una viene `null` si la cuenta no abre ese módulo: entonces el nombre se
 * lee igual, sin flecha ni toque.
 *
 * Ojo con los clientes: el de un proyecto o una actividad, el de Servicios y el comercial son tres registros distintos con ids
 * distintos. [clienteComercial] solo recibe el comercial (`salesClientId`).
 */
data class AbrirFicha(
    val proyecto: ((Long) -> Unit)? = null,
    val cotizacion: ((Long) -> Unit)? = null,
    val factura: ((Long) -> Unit)? = null,
    val viatico: ((Long) -> Unit)? = null,
    val clienteComercial: ((Long) -> Unit)? = null,
    val actividad: ((Long) -> Unit)? = null,
)

/** Abre en la navegación donde está la pantalla: la de la app o, en tableta acostada, la del panel derecho. */
val LocalAbrirFicha = staticCompositionLocalOf { AbrirFicha() }

/** De una navegación, sus fichas: el panel derecho pide las suyas para no taparse a sí mismo. */
val LocalFichasDe = staticCompositionLocalOf<(NavHostController) -> AbrirFicha> { { AbrirFicha() } }

/** El toque ya listo, o `null` si falta el id o el permiso. */
fun ((Long) -> Unit)?.con(id: Long?): (() -> Unit)? {
    val abrir = this ?: return null
    val cual = id?.takeIf { it > 0L } ?: return null
    return { abrir(cual) }
}

/** «Actividad — Instalar cámaras ›»: el renglón que abre la ficha de lo que nombra. Sin [onClick] se lee igual, sin flecha. */
@Composable
fun NxRenglonFicha(etiqueta: String, valor: String, modifier: Modifier = Modifier, onClick: (() -> Unit)?) {
    val c = NxTheme.colors
    Row(
        modifier = if (onClick != null) {
            modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button, onClickLabel = "Abrir $etiqueta", onClick = onClick)
        } else {
            modifier.fillMaxWidth()
        },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = c.muted)
            Text(valor, style = MaterialTheme.typography.bodyMedium, color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (onClick != null) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
        }
    }
}
