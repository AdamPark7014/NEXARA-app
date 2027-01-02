package mx.nexara.mobile.nativeapp.ui.console.inicio

import java.time.Instant
import java.time.LocalTime
import kotlin.math.abs
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.activities.EnEsperaRevision
import mx.nexara.mobile.nativeapp.ui.console.activities.EquipoEstado
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.AprobacionesRules
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPresencia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Reglas de presentación del Inicio v2 (dirección v2, 04-12-2026). Sin Android: `InicioV2RulesTest`.
 * La regla de negocio vive en la API; aquí solo se decide qué se enseña y qué gesto se permite.
 */
object InicioV2Rules {

    /** Con menos medidas no se saca porcentaje («1 de 1» no es un «100 %»): el mismo mínimo que pide el ranking. */
    const val MEDIDAS_PARA_PORCENTAJE = 3

    /** Deslizar para aprobar solo bajo $5,000 (en centavos). Lo de dinero grande siempre pasa por la hoja. */
    const val UMBRAL_DESLIZAR_CENTAVOS = 5_000_00L

    /** El tiempo que se tiene para deshacer lo aprobado deslizando. */
    const val PLAZO_DESHACER_MS = 5_000L

    // ── Esperan tu aprobación ───────────────────────────────────────────────

    enum class Origen { WORKFLOW, EVIDENCIAS, PAGOS }

    data class Espera(
        val clave: String,
        val origen: Origen,
        val titulo: String,
        val detalle: String,
        val importeCentavos: Long?,
        /** Id de la aprobación del workflow (solo [Origen.WORKFLOW]). */
        val aprobacionId: Long? = null,
        val atrasada: Boolean = false,
        val pendiente: AprobacionesRules.Pendiente? = null,
        /** «Gasto», «Viático», «Orden de compra»…: decide el glifo y la tinta de la fila (solo workflow). */
        val tipo: String? = null,
        /** Quién lo pide («Joel Hernández»): va solo en la segunda línea para que no se corte. */
        val solicita: String? = null,
        /** Cuánto lleva esperando, corto («hace 5 días»): va a la derecha, bajo el importe. */
        val espera: String? = null,
        /** De quién cubres esto («Sofía»): la aprobación te llegó por «Cuando no esté» y la fila lo dice (API v2). */
        val cubresANombre: String? = null,
    ) {
        /**
         * Aprobar deslizando: solo workflow, con importe CONOCIDO y bajo el umbral. Sin importe, siempre la hoja. Lo que cubres por otra persona
         * tampoco se desliza: va por la hoja, donde se lee de quién es antes de firmarlo.
         */
        val sePuedeDeslizar: Boolean
            get() = origen == Origen.WORKFLOW && aprobacionId != null && importeCentavos != null && importeCentavos < UMBRAL_DESLIZAR_CENTAVOS && cubresANombre == null
    }

    /** Todo lo que espera la firma, lo más viejo primero dentro del workflow. */
    fun esperas(
        aprobaciones: List<AprobacionPendienteDto>?,
        revisiones: List<RevisionPendienteDto>?,
        pagos: List<PagoEmpleadoDto>?,
        ahora: Instant = NxReloj.ahora(),
    ): List<Espera> = buildList {
        AprobacionesRules.ordenadas(aprobaciones.orEmpty(), ahora).forEach { p ->
            add(
                Espera(
                    clave = "aprobacion-${p.aprobacionId}",
                    origen = Origen.WORKFLOW,
                    titulo = p.titulo,
                    detalle = (p.cubresANombre?.let { "Cubres a $it · " }.orEmpty()) + "${p.solicita} · ${p.esperaTexto}",
                    importeCentavos = p.importeCentavos,
                    aprobacionId = p.aprobacionId,
                    atrasada = p.atrasada,
                    pendiente = p,
                    tipo = p.tipo,
                    solicita = p.solicita.takeIf { it != "Sin solicitante" },
                    espera = esperaCorta(p.horasEsperando),
                    cubresANombre = p.cubresANombre,
                ),
            )
        }
        // Solo las evidencias que le tocan a quien mira: las demás las revisa su jefe directo.
        revisiones?.filter { it.paraTi != false }?.takeIf { it.isNotEmpty() }?.let { lista ->
            val vieja = EnEsperaRevision.ordenar(lista).firstOrNull()
            val espera = EnEsperaRevision.minutosEsperando(vieja?.enviadaAt, ahora)?.let { "La más vieja, de ${EnEsperaRevision.textoEspera(it)}" } ?: "Lo que tu equipo envió"
            add(Espera("evidencias", Origen.EVIDENCIAS, "Evidencias por aprobar · ${lista.size}", espera, null))
        }
        val borradores = pagos.orEmpty().filter { PagosRules.estadoDe(it) == PagosRules.Estado.BORRADOR }
        if (borradores.isNotEmpty()) {
            val total = borradores.sumOf { PagosRules.centavosDe(it) ?: 0L }
            add(Espera("pagos", Origen.PAGOS, "Pagos por aprobar · ${borradores.size}", "En borrador", total.takeIf { it > 0 }))
        }
    }

    /** Lo que lleva esperando, en dos o tres palabras para la columna derecha: «ahora», «hace 5 h», «hace 3 días». */
    fun esperaCorta(horas: Long?): String? = when {
        horas == null -> null
        horas < 1L -> "ahora"
        horas < 24L -> "hace $horas h"
        horas < 48L -> "hace 1 día"
        else -> "hace ${horas / 24L} días"
    }

    /** Qué glifo y qué familia de tinta lleva una espera según lo que se autoriza. */
    enum class Clase { GASTO, VIATICO, COMPRA, COTIZACION, GENERAL }

    fun claseDe(tipo: String?): Clase = when (tipo?.trim()?.lowercase()) {
        "gasto" -> Clase.GASTO
        "viático", "viatico" -> Clase.VIATICO
        "orden de compra", "requisición", "requisicion" -> Clase.COMPRA
        "cotización", "cotizacion", "descuento" -> Clase.COTIZACION
        else -> Clase.GENERAL
    }

    /**
     * «5 aprobaciones esperan · $105,773.70», «1 aprobación espera» o «Nada espera tu aprobación».
     * Cuenta lo MISMO que el módulo Aprobaciones (las del flujo de aprobación): las evidencias por validar y los pagos en borrador
     * son otra cosa, tienen su propia fila en la lista y no se suman aquí (antes la frase decía 6 y el módulo 5).
     */
    fun resumenDelDia(esperas: List<Espera>): String {
        val aprobaciones = esperas.filter { it.origen == Origen.WORKFLOW }
        val n = aprobaciones.size
        if (n == 0) return if (esperas.isEmpty()) "Nada espera tu aprobación" else "Solo quedan evidencias y pagos por revisar"
        val verbo = if (n == 1) "aprobación espera" else "aprobaciones esperan"
        val conImporte = aprobaciones.mapNotNull { it.importeCentavos }
        // Solo se suma si TODAS traen importe: una suma parcial sería una cifra falsa.
        val total = if (conImporte.size == n) " · ${Dinero.pesos(conImporte.sum())}" else ""
        return "$n $verbo$total"
    }

    // ── Cifras con comparación ──────────────────────────────────────────────

    data class Comparacion(val texto: String, val sube: Boolean?)

    /** «▲ 4 vs semana pasada» / «▼ 2 vs semana pasada» / «= vs semana pasada»; sin dato anterior (o en cero: nadie midió), no hay comparación. */
    fun comparar(actual: Int?, anterior: Int?, contra: String = "semana pasada"): Comparacion? {
        if (actual == null || anterior == null || anterior == 0) return null
        val d = actual - anterior
        return when {
            d > 0 -> Comparacion("▲ $d vs $contra", true)
            d < 0 -> Comparacion("▼ ${abs(d)} vs $contra", false)
            else -> Comparacion("Igual que la $contra", null)
        }
    }

    fun compararPorcentaje(actual: Double?, anterior: Double?, contra: String = "semana pasada"): Comparacion? {
        if (actual == null || anterior == null || anterior == 0.0) return null
        val pct = ((actual - anterior) / anterior * 100).roundToInt()
        return when {
            pct > 0 -> Comparacion("▲ $pct % vs $contra", true)
            pct < 0 -> Comparacion("▼ ${abs(pct)} % vs $contra", false)
            else -> Comparacion("Igual que la $contra", null)
        }
    }

    // ── Equipo por excepción ────────────────────────────────────────────────

    enum class MotivoExcepcion(val etiqueta: String) {
        ATRASADA("Atrasada"),
        SIN_ACTIVIDAD("Sin actividad"),
        SIN_ENTRADA("Sin entrada"),
    }

    data class Excepcion(val persona: TeamBoardUserDto, val motivo: MotivoExcepcion, val detalle: String?)

    data class EquipoExcepcion(val excepciones: List<Excepcion>, val vanBien: List<TeamBoardUserDto>, val total: Int)

    /**
     * Solo quien necesita algo (atrasada, sin actividad, sin entrada); el resto se cuenta aparte con caras. Quien ya salió no pide nada.
     * En día de descanso (domingo en México) nadie checa: «Sin entrada» no es una excepción ni se cuenta entre los que van bien. Igual que iOS.
     */
    fun equipoPorExcepcion(
        users: List<TeamBoardUserDto>,
        ahora: Instant = NxReloj.ahora(),
        descanso: Boolean = esDiaDeDescanso(ahora),
    ): EquipoExcepcion {
        val a = EquipoEstado.atencionEquipo(users, ahora)
        val excepciones = buildList {
            a.atrasados.forEach { add(Excepcion(it.persona, MotivoExcepcion.ATRASADA, it.detalle)) }
            a.sinNada.forEach { add(Excepcion(it.persona, MotivoExcepcion.SIN_ACTIVIDAD, detalleSinNada(it.minutosSinNada, it.entrada))) }
            if (!descanso) a.sinEntrada.forEach { add(Excepcion(it.persona, MotivoExcepcion.SIN_ENTRADA, null)) }
        }
        val fuera = excepciones.map { it.persona.id }.toSet() + a.sinEntrada.map { it.persona.id }
        val vanBien = users.filter { it.id !in fuera && EquipoEstado.motivoSinActividad(it) != EquipoEstado.MotivoSinActividad.YA_SALIO }
        return EquipoExcepcion(excepciones, vanBien, users.size)
    }

    /** Domingo en la Ciudad de México. */
    fun esDiaDeDescanso(ahora: Instant): Boolean =
        ahora.atZone(NxFormat.ZONA_MEXICO).dayOfWeek == java.time.DayOfWeek.SUNDAY

    /** Las filas de una por persona: atrasadas y sin actividad. Quien no ha checado va junto en una fila de caras. */
    fun filasIndividuales(e: EquipoExcepcion): List<Excepcion> = e.excepciones.filter { it.motivo != MotivoExcepcion.SIN_ENTRADA }

    fun sinEntrada(e: EquipoExcepcion): List<TeamBoardUserDto> =
        e.excepciones.filter { it.motivo == MotivoExcepcion.SIN_ENTRADA }.map { it.persona }

    /** «3 sin entrada» / «1 sin entrada». */
    fun textoSinEntrada(cuantos: Int): String = "$cuantos sin entrada"

    /** «6 sin actividades atrasadas»: solo mira actividades. «Van bien» se contradecía con los retardos de Nómina. */
    fun textoVanBien(cuantos: Int): String = "$cuantos sin actividades atrasadas"

    /** Lo que cuenta de alguien sin actividad: cuánto lleva así («1 h 20 min») o, sin ese dato, su entrada. */
    fun detalleSinNada(minutos: Long?, entrada: String?): String? =
        if (minutos != null && minutos >= 1) NxFormatoCampo.duracion(minutos) else entrada

    /**
     * La segunda línea de una excepción del equipo: el motivo una sola vez y lo que cuenta («Atrasada · 45 min»).
     * La API a veces ya trae el motivo dentro del detalle: se quita para no leer «Atrasada · Atrasada · 45 min».
     */
    fun detalleExcepcion(motivo: MotivoExcepcion, detalle: String?): String {
        val etiqueta = motivo.etiqueta
        // Solo se quita la etiqueta si es una palabra completa: «Sin actividad» no se come «Sin actividades terminadas».
        val prefijo = Regex("^" + Regex.escape(etiqueta) + "(?![\\p{L}])", RegexOption.IGNORE_CASE)
        val limpio = detalle.orEmpty().trim()
            .replace(prefijo, "")
            .trimStart(' ', '·', '-', ':', '—')
            .trim()
        return if (limpio.isBlank()) etiqueta else "$etiqueta · $limpio"
    }

    /** Solo habla de hoy: «Todo el equipo va bien» salía en domingo, con nadie en jornada y el índice en 49 (27-12). */
    fun encabezadoEquipo(e: EquipoExcepcion): String = when (e.excepciones.size) {
        0 -> if (e.vanBien.isEmpty()) "Nadie en jornada ahora" else "Nadie atrasado ni sin actividad"
        1 -> "1 necesita atención"
        else -> "${e.excepciones.size} necesitan atención"
    }

    fun presenciaDe(m: MotivoExcepcion): NxPresencia = when (m) {
        MotivoExcepcion.ATRASADA -> NxPresencia.Atrasada
        MotivoExcepcion.SIN_ACTIVIDAD -> NxPresencia.SinActividad
        MotivoExcepcion.SIN_ENTRADA -> NxPresencia.SinEntrada
    }

    fun nombreCorto(nombre: String?): String =
        nombre?.trim()?.split(Regex("\\s+"))?.take(2)?.joinToString(" ").orEmpty().ifBlank { "Sin nombre" }

    // ── Accesos rápidos del técnico ─────────────────────────────────────────

    /** Verbos, no sustantivos: lo que la persona viene a HACER. */
    enum class Acceso(val clave: String, val etiqueta: String, val modulo: CoreExtraModule) {
        PEDIR_MATERIAL("pedir-material", "Pedir material", CoreExtraModule.ALMACEN),
        PEDIR_HERRAMIENTA("pedir-herramienta", "Pedir herramienta", CoreExtraModule.HERRAMIENTAS),
        REGISTRAR_VIATICO("registrar-viatico", "Pedir viático", CoreExtraModule.VIATICOS),
        // Pedir antes que cargar: sin una unidad fuera, «Cargar gasolina» no lleva a nada.
        SACAR_VEHICULO("sacar-vehiculo", "Pedir vehículo", CoreExtraModule.VEHICULOS),
        CARGAR_GASOLINA("cargar-gasolina", "Cargar gasolina", CoreExtraModule.VEHICULOS),
        REGISTRAR_GASTO("registrar-gasto", "Registrar gasto", CoreExtraModule.GASTOS),
        COTIZAR("cotizar", "Cotizar", CoreExtraModule.COTIZACIONES),
        FACTURAR("facturar", "Facturar", CoreExtraModule.FACTURAS),
        REVISAR_NOMINA("revisar-nomina", "Revisar nómina", CoreExtraModule.PAGOS_EMPLEADOS),
        DEPOSITAR_VIATICOS("depositar-viaticos", "Revisar viáticos", CoreExtraModule.VIATICOS),
        VER_VEHICULOS("ver-vehiculos", "Ver vehículos", CoreExtraModule.VEHICULOS),
        VER_PERSONAL("ver-personal", "Ver al personal", CoreExtraModule.USUARIOS),
        VER_TICKETS("ver-tickets", "Ver tickets", CoreExtraModule.SERVICIOS),
        VER_PROYECTOS("ver-proyectos", "Ver proyectos", CoreExtraModule.PROYECTOS),
        VER_ALMACEN("ver-almacen", "Ver almacén", CoreExtraModule.ALMACEN),
        VER_DOCUMENTOS("ver-documentos", "Ver documentos", CoreExtraModule.DOCUMENTOS),
        VER_REUNIONES("ver-reuniones", "Ver reuniones", CoreExtraModule.REUNIONES),
        VER_INCIDENCIAS("ver-incidencias", "Ver incidencias", CoreExtraModule.USUARIOS),
        VER_ASISTENCIA("ver-asistencia", "Ver asistencia", CoreExtraModule.USUARIOS),
    }

    /** Lo que solo le sale a su puesto: a los demás les ocuparía un lugar de lo suyo. */
    private val DE_SU_PUESTO = mapOf(
        Acceso.DEPOSITAR_VIATICOS to setOf(Puesto.GESTORA, Puesto.CONTADORA),
        Acceso.VER_VEHICULOS to setOf(Puesto.GESTORA),
        Acceso.VER_TICKETS to setOf(Puesto.SOPORTE),
        Acceso.VER_PROYECTOS to setOf(Puesto.DISENO),
        Acceso.VER_ALMACEN to setOf(Puesto.ALMACEN),
        Acceso.VER_DOCUMENTOS to setOf(Puesto.DISENO),
        Acceso.VER_REUNIONES to setOf(Puesto.DISENO),
        Acceso.VER_INCIDENCIAS to setOf(Puesto.RH),
        Acceso.VER_ASISTENCIA to setOf(Puesto.RH),
    )

    /** En oficina se viene a vender, cobrar y pagar; la gasolina y el material van al final. */
    private val ORDEN_OFICINA = listOf(
        Acceso.COTIZAR, Acceso.FACTURAR, Acceso.REVISAR_NOMINA, Acceso.REGISTRAR_GASTO, Acceso.REGISTRAR_VIATICO,
        Acceso.VER_PERSONAL, Acceso.PEDIR_HERRAMIENTA, Acceso.PEDIR_MATERIAL, Acceso.SACAR_VEHICULO, Acceso.CARGAR_GASOLINA,
    )

    /** Según a qué viene cada quien: con los módulos solos, la contadora y ventas traían los mismos cuatro. */
    enum class Puesto { POR_MODULOS, GESTORA, CONTADORA, OBRA, SOPORTE, DISENO, ALMACEN, RH }

    /** La contadora factura, deposita y registra; cotizar es de ventas. */
    private val ORDEN_CONTADORA = listOf(Acceso.FACTURAR, Acceso.DEPOSITAR_VIATICOS, Acceso.REGISTRAR_GASTO, Acceso.REVISAR_NOMINA) +
        ORDEN_OFICINA.filter { it !in listOf(Acceso.FACTURAR, Acceso.REGISTRAR_GASTO, Acceso.REVISAR_NOMINA, Acceso.COTIZAR) } + Acceso.COTIZAR

    /** El arquitecto de obra: lo que se pide para trabajar en sitio, y cotizar al final. */
    private val ORDEN_OBRA = listOf(
        Acceso.PEDIR_MATERIAL, Acceso.PEDIR_HERRAMIENTA, Acceso.REGISTRAR_VIATICO, Acceso.SACAR_VEHICULO, Acceso.CARGAR_GASOLINA,
        Acceso.REGISTRAR_GASTO, Acceso.COTIZAR, Acceso.FACTURAR, Acceso.REVISAR_NOMINA, Acceso.VER_PERSONAL,
    )

    /** Quien lleva viáticos y vehículos: primero lo que atiende y al final lo que pide para sí. */
    private val ORDEN_GESTORA = listOf(Acceso.DEPOSITAR_VIATICOS, Acceso.VER_VEHICULOS, Acceso.PEDIR_MATERIAL) +
        ORDEN_OFICINA.filter { it != Acceso.PEDIR_MATERIAL }

    /** Soporte, diseño y almacén: primero lo que atienden y luego lo de todos. Quien lleva el almacén no se pide material a sí mismo. */
    private val ORDEN_SOPORTE = listOf(
        Acceso.VER_TICKETS, Acceso.PEDIR_HERRAMIENTA, Acceso.SACAR_VEHICULO, Acceso.REGISTRAR_VIATICO, Acceso.CARGAR_GASOLINA,
        Acceso.PEDIR_MATERIAL, Acceso.REGISTRAR_GASTO, Acceso.COTIZAR, Acceso.FACTURAR,
    )
    private val ORDEN_DISENO = listOf(
        Acceso.VER_PROYECTOS, Acceso.VER_DOCUMENTOS, Acceso.VER_REUNIONES, Acceso.COTIZAR, Acceso.PEDIR_HERRAMIENTA, Acceso.REGISTRAR_VIATICO, Acceso.SACAR_VEHICULO,
        Acceso.PEDIR_MATERIAL, Acceso.REGISTRAR_GASTO, Acceso.CARGAR_GASOLINA, Acceso.FACTURAR,
    )
    private val ORDEN_ALMACEN = listOf(
        Acceso.VER_ALMACEN, Acceso.PEDIR_HERRAMIENTA, Acceso.REGISTRAR_VIATICO, Acceso.SACAR_VEHICULO, Acceso.CARGAR_GASOLINA,
        Acceso.PEDIR_MATERIAL, Acceso.REGISTRAR_GASTO, Acceso.COTIZAR, Acceso.FACTURAR,
    )

    /** Recursos Humanos: lo que revisa cada mañana, y luego la nómina y su gente. */
    private val ORDEN_RH = listOf(Acceso.VER_ASISTENCIA, Acceso.VER_INCIDENCIAS, Acceso.REVISAR_NOMINA, Acceso.VER_PERSONAL) +
        ORDEN_OFICINA.filter { it != Acceso.REVISAR_NOMINA && it != Acceso.VER_PERSONAL }

    const val MAX_ACCESOS = 4

    /**
     * Los accesos que el rol puede abrir (su módulo está en «Módulos»). «Pedir material» además pide que el servidor lo deje pedir
     * ([puedePedirMaterial]) y «Facturar», que su puesto facture ([puedeFacturar]): ver el módulo no es poder hacerlo.
     * [puesto]: los de atender a los demás solo le salen a quien lleva viáticos y vehículos; a la contadora, los viáticos.
     * El orden es el del trabajo de cada quien: campo primero lo de la obra; oficina, lo de oficina.
     */
    fun accesosDisponibles(
        extras: List<CoreExtraModule>,
        puedePedirMaterial: Boolean = true,
        puedeFacturar: Boolean = true,
        puesto: Puesto = Puesto.POR_MODULOS,
    ): List<Acceso> {
        val oficina = Acceso.entries.any { it.modulo in extras && it in listOf(Acceso.COTIZAR, Acceso.FACTURAR, Acceso.REVISAR_NOMINA) }
        val orden = when (puesto) {
            Puesto.GESTORA -> ORDEN_GESTORA
            Puesto.CONTADORA -> ORDEN_CONTADORA
            Puesto.OBRA -> ORDEN_OBRA
            Puesto.SOPORTE -> ORDEN_SOPORTE
            Puesto.DISENO -> ORDEN_DISENO
            Puesto.ALMACEN -> ORDEN_ALMACEN
            Puesto.RH -> ORDEN_RH
            Puesto.POR_MODULOS -> if (oficina) ORDEN_OFICINA else Acceso.entries.toList()
        }
        return orden.filter {
            it.modulo in extras && when (it) {
                Acceso.PEDIR_MATERIAL -> puedePedirMaterial
                Acceso.FACTURAR -> puedeFacturar
                else -> DE_SU_PUESTO[it]?.contains(puesto) ?: true
            }
        }
    }

    /** Los elegidos (o los de omisión: los cuatro primeros) que siguen disponibles. */
    fun accesosEfectivos(
        guardados: List<String>?,
        extras: List<CoreExtraModule>,
        puedePedirMaterial: Boolean = true,
        puedeFacturar: Boolean = true,
        puesto: Puesto = Puesto.POR_MODULOS,
    ): List<Acceso> {
        val disp = accesosDisponibles(extras, puedePedirMaterial, puedeFacturar, puesto)
        val base = guardados?.mapNotNull { c -> disp.firstOrNull { it.clave == c } } ?: disp
        return base.distinct().take(MAX_ACCESOS)
    }

    // ── Jornada en una fila ────────────────────────────────────────────────

    /**
     * La fila de la jornada en «Tu día» (igual que iOS): «En jornada desde 08:52» y «GPS activo» (o «GPS apagado»: sin recorrido la
     * jornada no cuenta bien); cerrada, «Jornada completada» y «08:52 a 17:30». Lo trabajado va a la derecha.
     */
    fun filaJornada(abierta: Boolean, entrada: String?, salida: String?, gpsActivo: Boolean): Pair<String, String> {
        val desde = horaUtil(entrada)
        if (abierta) return (desde?.let { "En jornada desde $it" } ?: "En jornada") to (if (gpsActivo) "GPS activo" else "GPS apagado")
        val hasta = horaUtil(salida)
        return "Jornada completada" to (if (desde != null && hasta != null) "$desde a $hasta" else "Entrada y salida registradas")
    }

    /** Una hora «08:52»; null si viene vacía o es el guion de «sin dato». */
    private fun horaUtil(hora: String?): String? = hora?.trim()?.takeIf { it.isNotEmpty() && it != "—" }

    // ── Mini-reproductor ────────────────────────────────────────────────────

    /**
     * Visible mientras haya una actividad con el reloj corriendo, fuera de Inicio y de [rutasSinReloj]. Capataz 13-12:
     * en Actividades, Asistencia y Chat ocupaba ~14 % de la pantalla sin aportar (ahí ya se ve la actividad o no
     * hace falta); queda en Módulos y en las pantallas de cada módulo.
     */
    fun mostrarMiniReproductor(
        ruta: String?,
        rutaInicio: String,
        hayEnCurso: Boolean,
        enDetalle: Boolean,
        rutasSinReloj: Set<String> = emptySet(),
    ): Boolean =
        hayEnCurso && !enDetalle && ruta != null && ruta != rutaInicio && ruta !in rutasSinReloj

    @Suppress("unused")
    private val HORA: LocalTime = LocalTime.MIDNIGHT
}
