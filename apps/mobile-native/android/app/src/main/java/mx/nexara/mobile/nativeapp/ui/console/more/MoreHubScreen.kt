package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.ui.graphics.vector.ImageVector
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule

/**
 * Icono de cada módulo (de línea; ver [IconosModulo]).
 *
 * «Más» pasó a ser la lanzadera «Módulos» (dirección v2, 04-12-2026): su pantalla vive ahora en
 * `ui/console/modulos/ModulosScreen.kt`. Las reglas de los textos de una línea siguen en [MoreHubRules].
 */
fun CoreExtraModule.icon(): ImageVector = IconosModulo.de(this)
