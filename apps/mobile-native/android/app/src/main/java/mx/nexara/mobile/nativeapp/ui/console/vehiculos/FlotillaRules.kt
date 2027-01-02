package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.GasolinaContraOficialDto
import java.time.Instant
import java.time.LocalDate
import java.util.Locale
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.data.api.ProximoServicioDto
import mx.nexara.mobile.nativeapp.data.api.RepartoMesDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Reglas de la vista de dirección de Vehículos — Kotlin puro. Espejo de `apps/web/lib/vehiculos-ficha.ts`
 * (`repartoDelMes`, `textoServicio`, `fechaCorta`).
 *
 * El CEO no pide vehículos: en vez de «Solicitar» y «Salida» ve quién trae cada uno y lo que cuesta.
 */
object FlotillaRules {

    fun esDireccion(
        email: String?,
        roleKey: String?,
        orgRoleKey: String?,
        role: String?,
        isSuperAdmin: Boolean,
    ): Boolean =
        isSuperAdmin ||
            PlatformAccounts.esDireccion(email, roleKey) ||
            RoleKeys.canonicalRoleKey(roleKey, orgRoleKey, role) == RoleKeys.CEO

    // ── Solicitudes por aprobar ─────────────────────────────────────────────

    private fun estatus(valor: String?): String = valor?.trim()?.lowercase(Locale.ROOT).orEmpty()

    /** Lo cerrado es `Aprobado` o `Rechazado`; `GET vehicles` también trae lo cerrado. */
    fun porAprobar(solicitudes: List<SolicitudVehiculoDto>): List<SolicitudVehiculoDto> =
        solicitudes.filter { it.id != null && estatus(it.estatusAprobacion) == "pendiente" }

    fun nombreSolicitud(s: SolicitudVehiculoDto): String =
        listOfNotNull(
            (s.nombreVehiculo ?: s.vehiculo?.nombre)?.takeIf { it.isNotBlank() },
            (s.placasVehiculo ?: s.vehiculo?.placas)?.takeIf { it.isNotBlank() },
        ).joinToString(" · ").ifBlank { "Vehículo sin nombre" }

    /** El mismo aviso de Aprobaciones (API `salidaVencida`): aprobar una salida que ya pasó deja un préstamo que nadie recoge a tiempo. */
    fun fechasVencidas(inicio: String?, fin: String?, ahora: Instant): String? = when {
        PrestamosRules.instante(fin)?.let { it < ahora } == true -> "Las fechas que pide ya pasaron"
        PrestamosRules.instante(inicio)?.let { it < ahora } == true -> "La hora de salida que pide ya pasó"
        else -> null
    }

    /**
     * El botón que aprueba una solicitud. Con la hora de salida vencida el servidor empieza el préstamo al aprobarlo, y se dice;
     * `null` si ya pasó hasta el regreso: no hay nada que prestar, solo queda rechazarla.
     */
    fun textoAprobar(inicio: String?, fin: String?, ahora: Instant, faltaLaFinal: Boolean): String? = when {
        PrestamosRules.instante(fin)?.let { it < ahora } == true -> null
        faltaLaFinal -> "Dar firma final"
        fechasVencidas(inicio, fin, ahora) != null -> "Aprobar desde ahora"
        else -> "Aprobar"
    }

    fun quienPide(s: SolicitudVehiculoDto): String =
        s.solicitante?.nombre?.trim()?.ifEmpty { null } ?: "Sin persona registrada"

    /**
     * La cadena de vehículos tiene varios pasos (`approval-policy.ts`) y el servidor avanza uno por
     * aprobación: si sigue `Pendiente`, le falta el siguiente. Decir «aprobada» sería mentira.
     */
    fun avisoDecision(aprobar: Boolean, estatusFinal: String?): String = when {
        !aprobar -> "Solicitud rechazada."
        estatus(estatusFinal) == "aprobado" -> "Solicitud aprobada."
        else -> "Paso aprobado: le falta el siguiente visto bueno."
    }

    /** El chip de la tarjeta del vehículo que traes: en qué está, no de dónde salió. */
    fun estadoDeAsignacion(pideSalida: Boolean, pideDevolucion: Boolean, sinRecoger: Boolean = false): String = when {
        pideDevolucion -> "En uso"
        pideSalida && sinRecoger -> "Sin recoger"
        pideSalida -> "Por recoger"
        else -> "Asignado"
    }

    /** Ya pasó la hora de salida (con 15 minutos de gracia) y nadie ha registrado que salió. */
    fun sinRecoger(inicio: java.time.Instant?, ahora: java.time.Instant): Boolean =
        inicio != null && inicio.plusSeconds(15 * 60L) < ahora

    /** Nivel de combustible para el medidor: rojo con ¼ o menos (hay que cargar), ámbar hasta ½, verde arriba. */
    enum class NivelCombustible { BAJO, MEDIO, BIEN }

    fun nivelCombustible(pct: Int): NivelCombustible = when {
        pct <= 25 -> NivelCombustible.BAJO
        pct <= 50 -> NivelCombustible.MEDIO
        else -> NivelCombustible.BIEN
    }

    /** Lo que lee TalkBack del medidor: el número y, si toca, qué hacer. */
    fun descripcionCombustible(pct: Int): String {
        val p = pct.coerceIn(0, 100)
        return if (nivelCombustible(p) == NivelCombustible.BAJO) "Combustible $p %, bajo: carga antes de salir" else "Combustible $p %"
    }

    // ── Alta de unidad ──────────────────────────────────────────────────────

    fun avisoUnidadCreada(nombre: String): String = "${nombre.trim()} dada de alta: ya la puede sacar cualquiera."

    fun vacioVehiculos(daDeAlta: Boolean): String =
        if (daDeAlta) {
            "No traes asignación y no hay unidades libres. Da de alta la primera: con su nombre basta."
        } else {
            "No traes asignación y no hay unidades libres. Cuando den de alta una, aquí la puedes sacar."
        }

    // ── Mes ─────────────────────────────────────────────────────────────────

    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    private fun partes(mes: String): Pair<Int, Int>? {
        val m = Regex("""^(\d{4})-(\d{2})$""").find(mes) ?: return null
        val numero = m.groupValues[2].toInt()
        return if (numero in 1..12) m.groupValues[1].toInt() to numero else null
    }

    /** `2026-11` → «Noviembre 2026». */
    fun nombreMes(mes: String): String {
        val (anio, numero) = partes(mes) ?: return mes
        return "${MESES[numero - 1].replaceFirstChar { it.uppercase() }} $anio"
    }

    fun mesAnterior(mes: String): String {
        val (anio, numero) = partes(mes) ?: return mes
        return if (numero == 1) "%04d-12".format(anio - 1) else "%04d-%02d".format(anio, numero - 1)
    }

    fun mesSiguiente(mes: String): String {
        val (anio, numero) = partes(mes) ?: return mes
        return if (numero == 12) "%04d-01".format(anio + 1) else "%04d-%02d".format(anio, numero + 1)
    }

    // ── Textos ──────────────────────────────────────────────────────────────

    private fun numero(valor: Double, decimales: Int): String =
        String.format(Locale.US, "%,.${decimales}f", valor)

    /** Sin dato es «—», no cero. */
    fun pesos(valor: Double?): String = pesos2(valor)

    /** Pesos sin centavos, como `pesos` de la web: la comparación de gasolina se lee de un vistazo. */
    fun pesos0(valor: Double): String = "$${numero(valor, 0)}"

    /**
     * La línea de la web (`gastoContraOficial`, 7.5): «En los últimos 3 tanques (1,290 km) gastó $3,675 de gasolina; al
     * rendimiento oficial habrían sido $2,654: $1,021 de más.». `null` sin datos completos.
     */
    fun gastoContraOficial(g: GasolinaContraOficialDto?): String? {
        if (g == null) return null
        val tanques = g.tanques ?: return null
        val recorrido = g.km ?: return null
        val real = g.gastoReal ?: return null
        val esperado = g.gastoEsperado ?: return null
        val diferencia = g.diferencia ?: (real - esperado)
        val tramo = if (tanques == 1) "En el último tanque" else "En los últimos $tanques tanques"
        val cierre = if (diferencia > 0) "${pesos0(diferencia)} de más" else "rinde igual o mejor que el oficial"
        return "$tramo (${km(recorrido)}) gastó ${pesos0(real)} de gasolina; al rendimiento oficial habrían sido ${pesos0(esperado)}: $cierre."
    }

    fun pesos2(valor: Double?): String = if (valor == null) "—" else "$${numero(valor, 2)}"

    fun km(valor: Double?): String = if (valor == null) "—" else "${numero(valor, 0)} km"

    fun kmPorLitro(valor: Double?): String = if (valor == null) "—" else "${numero(valor, 1)} km/L"

    fun litros(valor: Double?): String = if (valor == null) "—" else "${GasolinaRules.textoCrudo(valor)} L"

    /**
     * `2026-10-28…` → «28 oct»; con año solo si no es el actual («28 oct 2025»), como el resto de la app.
     * No pasa por zona horaria: un día sin hora se correría en México.
     */
    fun fechaCorta(iso: String?, hoy: LocalDate = NxFormat.hoyMexico()): String {
        val m = Regex("""^(\d{4})-(\d{2})-(\d{2})""").find(iso.orEmpty()) ?: return "—"
        val dia = runCatching {
            LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
        }.getOrNull() ?: return "—"
        return NxFormat.fechaCorta(dia, hoy)
    }

    /** «En 7,540 km», «Vencido por 320 km» o la fecha, si solo va por tiempo. */
    fun textoServicio(p: ProximoServicioDto?, hoy: LocalDate = NxFormat.hoyMexico()): String {
        if (p == null) return "Sin programa"
        val faltan = p.faltanKm
        if (faltan != null) {
            return if (faltan < 0) "Vencido por ${km(-faltan)}" else "En ${km(faltan)}"
        }
        if (p.fecha != null) return "${if (p.estado == "VENCIDO") "Venció" else "El"} ${fechaCorta(p.fecha, hoy)}"
        return "Sin programa"
    }

    /** «Nissan Frontier · TXA-12-34». */
    fun nombre(v: VehiculoFlotaDto): String =
        listOfNotNull(v.nombre?.takeIf { it.isNotBlank() }, v.placas?.takeIf { it.isNotBlank() })
            .joinToString(" · ")
            .ifBlank { "Vehículo" }

    /** Quién lo trae, y si no, en qué está. */
    fun quienLoTrae(v: VehiculoFlotaDto, ahora: java.time.Instant = NxReloj.ahora()): String {
        val conductor = v.conductor?.nombre?.takeIf { it.isNotBlank() }
        return when {
            conductor != null -> "Lo trae $conductor" + PrestamosRules.instante(v.proximaDevolucion)?.let {
                " · ${if (it.isBefore(ahora)) "debía regresar" else "regresa"} ${PrestamosRules.momento(it, ahora)}"
            }.orEmpty()
            !v.apartadaPara.isNullOrBlank() -> "Apartada para ${v.apartadaPara}" + (
                PrestamosRules.instante(v.apartadaDesde)?.takeIf { !it.isBefore(ahora) || sinRecoger(it, ahora) }?.let { " · ${if (it.isBefore(ahora)) "debía salir" else "sale"} ${PrestamosRules.momento(it, ahora)}" }
                    ?: PrestamosRules.instante(v.apartadaHasta)?.let { " · hasta ${PrestamosRules.momento(it, ahora)}" }
                ).orEmpty()
            !v.pedidaPor.isNullOrBlank() -> "La pidió ${v.pedidaPor}" + periodoPedido(v, ahora)?.let { " · $it" }.orEmpty()
            v.disponible == true -> "Libre"
            else -> v.estatus?.takeIf { it.isNotBlank() } ?: "Sin asignar"
        }
    }

    /** Aviso de la unidad que se atrasó: la trae alguien que ya debía regresarla, o quien la apartó no ha pasado por ella. */
    fun atraso(v: VehiculoFlotaDto, ahora: java.time.Instant = NxReloj.ahora()): String? = when {
        !v.conductor?.nombre.isNullOrBlank() -> "Sin regresar".takeIf { PrestamosRules.instante(v.proximaDevolucion)?.isBefore(ahora) == true }
        !v.apartadaPara.isNullOrBlank() -> "Sin recoger".takeIf { sinRecoger(PrestamosRules.instante(v.apartadaDesde), ahora) }
        else -> null
    }

    /** Para cuándo la pidieron: «hoy, de 19:34 a 23:28». Null si no llegan las fechas (un servidor anterior no las manda en la flotilla). */
    private fun periodoPedido(v: VehiculoFlotaDto, ahora: java.time.Instant): String? =
        if (PrestamosRules.instante(v.pedidaDesde) == null && PrestamosRules.instante(v.pedidaHasta) == null) {
            null
        } else {
            PrestamosRules.periodo(v.pedidaDesde, v.pedidaHasta, ahora)
        }

    /** La unidad pedida y sin decidir cuya hora ya pasó: el mismo aviso de su solicitud. Null si alguien la trae o está apartada: eso manda. */
    fun avisoDePedida(v: VehiculoFlotaDto, ahora: java.time.Instant = NxReloj.ahora()): String? =
        if (!v.conductor?.nombre.isNullOrBlank() || !v.apartadaPara.isNullOrBlank() || v.pedidaPor.isNullOrBlank()) {
            null
        } else {
            fechasVencidas(v.pedidaDesde, v.pedidaHasta, ahora)
        }

    // ── A dónde se fue el dinero ────────────────────────────────────────────

    data class RenglonGasto(
        val nombre: String,
        val nota: String,
        val km: Double?,
        val importe: Double,
        val pct: Int,
    )

    /** Lo que vale cero no se pinta. */
    fun repartoDelMes(r: RepartoMesDto?): List<RenglonGasto> {
        if (r == null) return emptyList()
        val crudos = listOf(
            Triple("A proyectos", "Costo directo del proyecto", r.proyectos),
            Triple("A cotizaciones sin proyecto", "Pasa al proyecto si se gana; si no, es costo de venta", r.cotizaciones),
            Triple("Oficina", "Trámites y compras: indirecto", r.oficina),
            Triple("Sin ligar", "Falta decir a qué trabajo fue", r.sinLigar),
        ).map { (nombre, nota, renglon) -> RenglonGasto(nombre, nota, renglon?.km, renglon?.importe ?: 0.0, 0) } +
            RenglonGasto("Parado", "Seguro y dinero invertido aunque no salga: indirecto", null, r.parado ?: 0.0, 0)
        val total = crudos.sumOf { it.importe }
        if (total <= 0) return emptyList()
        return crudos
            .filter { it.importe > 0 }
            .map { it.copy(pct = Math.round(it.importe / total * 100).toInt()) }
    }
}
