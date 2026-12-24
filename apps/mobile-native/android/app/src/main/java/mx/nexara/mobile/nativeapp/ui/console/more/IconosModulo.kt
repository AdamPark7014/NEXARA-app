package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FactCheck
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Build
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Handshake
import androidx.compose.material.icons.outlined.Insights
import androidx.compose.material.icons.outlined.ManageAccounts
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.Receipt
import androidx.compose.material.icons.outlined.RequestQuote
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.ui.graphics.vector.ImageVector
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule

/**
 * Un ícono de línea PROPIO por módulo (Material Symbols de contorno). Sirve al hub «Más» y a los
 * estados vacíos: cada módulo se reconoce por su ícono, no por la misma bandeja de entrada.
 */
object IconosModulo {
    val Clientes: ImageVector get() = Icons.Outlined.Handshake
    val Cotizaciones: ImageVector get() = Icons.Outlined.RequestQuote
    val Proyectos: ImageVector get() = Icons.Outlined.Folder
    val Desempeno: ImageVector get() = Icons.Outlined.Insights
    val Aprobaciones: ImageVector get() = Icons.AutoMirrored.Outlined.FactCheck
    val Supervision: ImageVector get() = Icons.Outlined.EventAvailable
    val Almacen: ImageVector get() = Icons.Outlined.Inventory2
    val Herramientas: ImageVector get() = Icons.Outlined.Build
    val Vehiculos: ImageVector get() = Icons.Outlined.DirectionsCar
    val Gastos: ImageVector get() = Icons.AutoMirrored.Outlined.ReceiptLong
    val Nomina: ImageVector get() = Icons.Outlined.AccountBalanceWallet
    val Viaticos: ImageVector get() = Icons.Outlined.Payments
    val Control: ImageVector get() = Icons.Outlined.Tune
    val Reuniones: ImageVector get() = Icons.Outlined.Groups
    val Usuarios: ImageVector get() = Icons.Outlined.ManageAccounts
    val Servicios: ImageVector get() = Icons.Outlined.SupportAgent
    val Operativo: ImageVector get() = Icons.Outlined.TaskAlt
    val Ventas: ImageVector get() = Icons.AutoMirrored.Outlined.TrendingUp
    val Facturas: ImageVector get() = Icons.Outlined.Receipt
    val Documentos: ImageVector get() = Icons.Outlined.Description

    fun de(modulo: CoreExtraModule): ImageVector = when (modulo) {
        CoreExtraModule.COTIZACIONES -> Cotizaciones
        CoreExtraModule.PROYECTOS -> Proyectos
        CoreExtraModule.KPIS_EQUIPO -> Desempeno
        CoreExtraModule.ALMACEN -> Almacen
        CoreExtraModule.HERRAMIENTAS -> Herramientas
        CoreExtraModule.VEHICULOS -> Vehiculos
        CoreExtraModule.VIATICOS -> Viaticos
        CoreExtraModule.GASTOS -> Gastos
        CoreExtraModule.APROBACIONES -> Aprobaciones
        CoreExtraModule.SUPERVISION -> Supervision
        CoreExtraModule.FACTURAS -> Facturas
        CoreExtraModule.PAGOS_EMPLEADOS -> Nomina
        CoreExtraModule.CONTROL -> Control
        CoreExtraModule.REUNIONES -> Reuniones
        CoreExtraModule.USUARIOS -> Usuarios
        CoreExtraModule.SERVICIOS -> Servicios
        CoreExtraModule.OPERATIVO -> Operativo
        CoreExtraModule.VENTAS -> Ventas
        CoreExtraModule.DOCUMENTOS -> Documentos
    }
}
