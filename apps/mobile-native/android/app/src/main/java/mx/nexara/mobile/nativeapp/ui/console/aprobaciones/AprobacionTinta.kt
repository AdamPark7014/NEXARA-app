package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FactCheck
import androidx.compose.ui.graphics.vector.ImageVector
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta

/**
 * El glifo y la tinta de lo que se autoriza (Gasto y Viático = Dinero; compra = Recursos; cotización = Clientes y obra), la MISMA
 * en «Esperan tu aprobación» del Inicio y en el módulo Aprobaciones: una cosa, un color, en toda la app.
 */
internal fun dibujoDe(clase: InicioV2Rules.Clase): String = when (clase) {
    InicioV2Rules.Clase.GASTO -> "gastos"
    InicioV2Rules.Clase.VIATICO -> "viaticos"
    InicioV2Rules.Clase.COMPRA -> "almacen"
    InicioV2Rules.Clase.COTIZACION -> "cotizaciones"
    InicioV2Rules.Clase.GENERAL -> "aprobaciones"
}

internal fun tintaEIconoDe(clase: InicioV2Rules.Clase, oscuro: Boolean): Pair<NxTinta, ImageVector> = when (clase) {
    InicioV2Rules.Clase.GASTO -> ModulosRules.tintaDe(CoreExtraModule.GASTOS.key, oscuro) to IconosModulo.Gastos
    InicioV2Rules.Clase.VIATICO -> ModulosRules.tintaDe(CoreExtraModule.VIATICOS.key, oscuro) to IconosModulo.Viaticos
    InicioV2Rules.Clase.COMPRA -> ModulosRules.tintaDe(CoreExtraModule.ALMACEN.key, oscuro) to IconosModulo.Almacen
    InicioV2Rules.Clase.COTIZACION -> ModulosRules.tintaDe(CoreExtraModule.COTIZACIONES.key, oscuro) to IconosModulo.Cotizaciones
    InicioV2Rules.Clase.GENERAL -> ModulosRules.tintaDe(CoreExtraModule.APROBACIONES.key, oscuro) to Icons.AutoMirrored.Outlined.FactCheck
}
