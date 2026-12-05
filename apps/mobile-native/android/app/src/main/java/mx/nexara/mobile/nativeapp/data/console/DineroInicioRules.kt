package mx.nexara.mobile.nativeapp.data.console

import java.math.BigDecimal
import java.math.RoundingMode
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.DineroDto

/**
 * La fila de dinero del Inicio del director (FIN-11): quién la ve, cómo se leen los importes del servidor y
 * qué parte de `GET accounting/dinero` se pinta. Sin Android: `DineroInicioRulesTest`.
 *
 * La app **no calcula** caja, por cobrar ni por pagar: eso lo hace `armarDinero` en el servidor, igual que para
 * la web, el tablero ejecutivo y el resumen de las 8:00. Aquí solo se leen centavos y se arma el texto.
 */
object DineroInicioRules {
    /** Los tres permisos que abren `GET accounting/dinero` (`DineroController`): basta uno. */
    val PERMISOS: Set<String> = setOf("contabilidad.view", "contabilidad.manage", "accounting.view")

    /** Superadmin pasa el `RbacGuard`; el resto necesita uno de [PERMISOS]. Sin permiso la fila no sale. */
    fun puedeVer(user: SessionUser?): Boolean {
        if (user == null || user.isClient || user.isBranchUser) return false
        if (user.isSuperAdmin) return true
        return user.permissions.any { permiso -> PERMISOS.any { it.equals(permiso.trim(), ignoreCase = true) } }
    }

    /**
     * Importe del servidor → centavos, sin pasar por `Double`. El servidor manda número JSON (Moshi lo entrega como
     * texto: `"297134.5"`, `"-1200"`); `null` si no es un número, para no pintar un cero que nadie contó.
     */
    fun centavos(texto: String?): Long? {
        val limpio = texto?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { BigDecimal(limpio).movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact() }.getOrNull()
    }

    /** Lo que se pinta: tres cifras en centavos, cuántas cuentas hay en caja y de qué se compone lo por pagar. */
    data class Resumen(
        val cajaCentavos: Long,
        val porCobrarCentavos: Long,
        val porPagarCentavos: Long,
        val cuentas: Int,
        /** «La caja no alcanza la semana del 2026-12-14», tal cual la manda el servidor. */
        val alerta: String?,
        /** Lo que suma el por pagar, de mayor a menor: «Proveedores», «Nómina», «Gastos», «Viáticos». */
        val componentesPorPagar: List<String>,
    )

    /** `null` cuando el servidor no mandó ninguna de las tres cifras: sin dato no se inventa una fila. */
    fun resumen(dto: DineroDto?): Resumen? {
        dto ?: return null
        val caja = centavos(dto.caja?.total)
        val cobrar = centavos(dto.porCobrar)
        val pagar = centavos(dto.porPagar?.total)
        if (caja == null && cobrar == null && pagar == null) return null
        val partes = listOf(
            "Proveedores" to centavos(dto.porPagar?.proveedores),
            "Nómina" to centavos(dto.porPagar?.nomina),
            "Gastos" to centavos(dto.porPagar?.gastos),
            "Viáticos" to centavos(dto.porPagar?.viaticos),
        ).filter { (_, c) -> (c ?: 0L) > 0L }.sortedByDescending { it.second }.map { it.first }
        return Resumen(
            cajaCentavos = caja ?: 0L,
            porCobrarCentavos = cobrar ?: 0L,
            porPagarCentavos = pagar ?: 0L,
            cuentas = dto.caja?.cuentas?.size ?: 0,
            alerta = dto.alerta?.trim()?.takeIf { it.isNotEmpty() },
            componentesPorPagar = partes,
        )
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
    private val FECHA = Regex("""(\d{4})-(\d{2})-(\d{2})""")

    /**
     * «La caja no alcanza la semana del 2026-12-14» → «La caja no alcanza la semana del 14 dic». Un texto que no trae
     * fecha (o una fecha imposible) se deja como lo escribió el servidor.
     */
    fun alertaLegible(alerta: String?): String? {
        val texto = alerta?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return FECHA.replace(texto) { m ->
            val mes = m.groupValues[2].toIntOrNull()?.takeIf { it in 1..12 } ?: return@replace m.value
            val dia = m.groupValues[3].toIntOrNull()?.takeIf { it in 1..31 } ?: return@replace m.value
            "$dia ${MESES[mes - 1]}"
        }
    }

    /** «1 cuenta» · «3 cuentas» · «sin cuentas». */
    fun textoCuentas(n: Int): String = when (n) {
        0 -> "sin cuentas"
        1 -> "1 cuenta"
        else -> "$n cuentas"
    }

    /** De qué está hecho lo por pagar, para el pie: «proveedores y nómina», «nómina, gastos y 1 más»; vacío si no hay nada. */
    fun textoPorPagar(componentes: List<String>): String = when (componentes.size) {
        0 -> "nada pendiente"
        1 -> componentes[0].lowercase()
        2 -> "${componentes[0].lowercase()} y ${componentes[1].lowercase()}"
        else -> "${componentes[0].lowercase()}, ${componentes[1].lowercase()} y ${componentes.size - 2} más"
    }

    /**
     * Pesos para una celda angosta: `$297,134` hasta antes del millón y `$1.25 M` desde ahí (sin centavos: es un
     * resumen, el detalle está en la web). Negativos con el signo antes del `$`: `-$12,300`.
     */
    fun compacto(centavos: Long): String {
        val signo = if (centavos < 0) "-" else ""
        val pesos = Math.abs(centavos) / 100L
        if (pesos < 1_000_000L) return "$signo\$${agrupar(pesos)}"
        val millones = BigDecimal(pesos).divide(BigDecimal(1_000_000), 2, RoundingMode.HALF_UP).stripTrailingZeros()
        return "$signo\$${millones.toPlainString()} M"
    }

    private fun agrupar(n: Long): String = n.toString().reversed().chunked(3).joinToString(",").reversed()
}
