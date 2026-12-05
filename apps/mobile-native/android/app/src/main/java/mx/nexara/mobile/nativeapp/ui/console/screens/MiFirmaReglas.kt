package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.MiFirmaDto
import mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo

/**
 * «Tus aprobaciones» del perfil de dirección, con lo que cuenta el SERVIDOR (`GET workflow/mi-firma`, API v2): la app no suma ni cuenta decisiones,
 * solo las lee por semana y las dice. Sustituye al registro local «desde este teléfono»: lo decidido en la computadora entra igual.
 *
 * Alcance declarado por la API (`fuentes: ["workflow"]`): únicamente el flujo de aprobaciones; lo aprobado por las rutas directas de gastos, viáticos,
 * vehículos y solicitudes de RH todavía no entra, y el pie de la tarjeta lo dice. Sin Android: `MiFirmaReglasTest`.
 */
object MiFirmaReglas {
    /** Cuántas semanas se piden y se dibujan (la actual y las cinco anteriores). */
    const val SEMANAS = 6

    /** Lunes de la semana de [hoy]. */
    fun lunesDe(hoy: LocalDate): LocalDate = hoy.minusDays((hoy.dayOfWeek.value - 1).toLong())

    /** `desde` y `hasta` de la consulta: seis semanas completas que terminan hoy (el servidor las redondea a lunes–domingo). */
    fun rango(hoy: LocalDate): Pair<String, String> = lunesDe(hoy).minusWeeks((SEMANAS - 1).toLong()).toString() to hoy.toString()

    /** Lo que pinta la tarjeta. */
    data class Vista(
        val titular: String,
        /** Renglones de apoyo, ya redactados; puede estar vacío. */
        val detalle: List<String>,
        /** Una barra por semana, de la más antigua a la actual (la actual lleva `esHoy`). */
        val barras: List<PerfilV2Rules.BarraDia>,
        val descripcionBarras: String,
        val pie: String,
        val sinDecisiones: Boolean,
        /** Las tres cifras bajo la foto del perfil (decisiones, respuesta promedio, monto autorizado); vacío si esta semana no decidió nada. */
        val cifras: List<PerfilV2Rules.Cifra> = emptyList(),
    )

    private fun n(v: Int?): Int = (v ?: 0).coerceAtLeast(0)

    private fun pesos(texto: String?): String? =
        NuevaCotizacionRules.centavosDe(texto)?.takeIf { it > 0L }?.let { Dinero.pesos(it) }

    private fun plural(cantidad: Int, uno: String, varios: String) = if (cantidad == 1) "$cantidad $uno" else "$cantidad $varios"

    /** «Esta semana destrabaste a 7 personas.» · «Esta semana aprobaste 4 solicitudes.» · «Esta semana rechazaste 1 solicitud.» · «Aún no decides nada esta semana.» */
    fun titular(s: MiFirmaSemanaDto?): String {
        val aprobadas = n(s?.aprobadas)
        val rechazadas = n(s?.rechazadas)
        val personas = n(s?.personasDestrabadas)
        return when {
            aprobadas > 0 && personas > 0 -> "Esta semana destrabaste a ${plural(personas, "persona", "personas")}."
            aprobadas > 0 -> "Esta semana aprobaste ${plural(aprobadas, "solicitud", "solicitudes")}."
            rechazadas > 0 -> "Esta semana rechazaste ${plural(rechazadas, "solicitud", "solicitudes")}."
            else -> "Aún no decides nada esta semana."
        }
    }

    /** Renglones de apoyo de la semana: cuántas, los montos (la moneda una sola vez), lo hecho en nombre de otra persona y cuánto tardas. */
    fun detalle(s: MiFirmaSemanaDto?): List<String> {
        s ?: return emptyList()
        val aprobadas = n(s.aprobadas)
        val rechazadas = n(s.rechazadas)
        if (aprobadas + rechazadas == 0) return emptyList()
        val cuentas = listOfNotNull(
            aprobadas.takeIf { it > 0 }?.let { "Aprobaste $it" },
            rechazadas.takeIf { it > 0 }?.let { "Rechazaste $it" },
        ).joinToString(" · ")
        val montos = listOfNotNull(
            pesos(s.montoAprobado)?.let { "$it aprobados" },
            pesos(s.montoRechazado)?.let { "$it rechazados" },
        ).joinToString(", ").takeIf { it.isNotEmpty() }?.let { "Montos en MXN: $it" }
        val otraMoneda = n(s.otraMoneda).takeIf { it > 0 }?.let { "${plural(it, "solicitud", "solicitudes")} en otra moneda, sin sumar" }
        val enNombre = n(s.enNombreDe).takeIf { it > 0 }?.let { "$it en nombre de quien delegó" }
        val espera = s.esperaPromedioHoras?.takeIf { it >= 0.0 && it.isFinite() }?.let { h ->
            "Respondes en ${NxFormatoCampo.duracion(Math.round(h * 60.0))}, en promedio"
        }
        return listOfNotNull(cuentas.takeIf { it.isNotEmpty() }, montos, otraMoneda, enNombre, espera)
    }

    /** «$184 mil», «$1.2 M», «$850»: el monto en pocas letras para una cifra grande (se trunca, nunca se redondea hacia arriba). */
    fun montoCorto(texto: String?): String? {
        val centavos = NuevaCotizacionRules.centavosDe(texto)?.takeIf { it > 0L } ?: return null
        val pesos = centavos / 100.0
        return when {
            pesos >= 1_000_000.0 -> "$" + (Math.floor(pesos / 100_000.0) / 10.0).toString().removeSuffix(".0") + " M"
            pesos >= 1_000.0 -> "$" + Math.floor(pesos / 1_000.0).toLong() + " mil"
            else -> "$" + Math.floor(pesos).toLong()
        }
    }

    /** Las tres cifras del perfil de quien decide: cuántas decisiones esta semana, en cuánto responde y cuánto autorizó. */
    fun cifras(s: MiFirmaSemanaDto?): List<PerfilV2Rules.Cifra> {
        val decisiones = n(s?.aprobadas) + n(s?.rechazadas)
        if (decisiones == 0) return emptyList()
        val espera = s?.esperaPromedioHoras?.takeIf { it >= 0.0 && it.isFinite() }?.let { NxFormatoCampo.duracion(Math.round(it * 60.0)) } ?: "—"
        return listOf(
            PerfilV2Rules.Cifra(decisiones.toString(), if (decisiones == 1) "decisión esta semana" else "decisiones esta semana"),
            PerfilV2Rules.Cifra(espera, "respuesta promedio"),
            PerfilV2Rules.Cifra(montoCorto(s?.montoAprobado) ?: "—", "monto autorizado"),
        )
    }

    private val ETIQUETA_SEMANA = NxFormat.patron("d MMM")

    /** Las barras: una por semana (decisiones = aprobadas + rechazadas), rotuladas con el lunes («30 nov»); «—» si no hubo ninguna. */
    fun barras(dto: MiFirmaDto, hoy: LocalDate): List<PerfilV2Rules.BarraDia> {
        val lunesActual = lunesDe(hoy)
        return dto.semanas.orEmpty()
            .mapNotNull { s -> s.semana?.trim()?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.let { it to s } }
            .sortedBy { it.first }
            .takeLast(SEMANAS)
            .map { (lunes, s) ->
                val total = n(s.aprobadas) + n(s.rechazadas)
                PerfilV2Rules.BarraDia(
                    letra = lunes.format(ETIQUETA_SEMANA),
                    valor = total,
                    etiqueta = if (total <= 0) "—" else total.toString(),
                    esHoy = lunes == lunesActual,
                )
            }
    }

    /** La semana que cuenta el titular: la que empieza este lunes o, si el servidor no la mandó, la más reciente. */
    fun semanaActual(dto: MiFirmaDto, hoy: LocalDate): MiFirmaSemanaDto? {
        val lunes = lunesDe(hoy).toString()
        val lista = dto.semanas.orEmpty()
        return lista.firstOrNull { it.semana?.trim()?.take(10) == lunes } ?: lista.maxByOrNull { it.semana.orEmpty() }
    }

    fun pie(dto: MiFirmaDto): String =
        "Solo cuenta lo que decides en el flujo de aprobaciones." + if (dto.truncado == true) " Se muestran las decisiones más recientes." else ""

    fun vista(dto: MiFirmaDto?, hoy: LocalDate): Vista? {
        dto ?: return null
        val actual = semanaActual(dto, hoy)
        val barras = barras(dto, hoy)
        val sin = barras.all { it.valor == 0 }
        return Vista(
            titular = titular(actual),
            detalle = detalle(actual),
            barras = barras,
            descripcionBarras = "Decisiones por semana: " + barras.joinToString(", ") { "${it.letra} ${if (it.valor == 0) "ninguna" else it.valor.toString()}" },
            pie = pie(dto),
            sinDecisiones = sin,
            cifras = cifras(actual),
        )
    }
}
