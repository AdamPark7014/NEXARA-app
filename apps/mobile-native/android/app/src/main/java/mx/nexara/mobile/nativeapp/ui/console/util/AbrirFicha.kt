package mx.nexara.mobile.nativeapp.ui.console.util

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.navigation.NavHostController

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
