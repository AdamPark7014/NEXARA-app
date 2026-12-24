package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/**
 * Reglas de «Mis actividades» A1 «Obra» (Adam, 20-12-2026: «los módulos a la altura del Inicio nuevo»), sin pantalla y sin mapa: se prueban en
 * `ActividadesPremiumRulesTest`. Mismo contrato que iOS (`ActividadesPremiumReglas.swift`).
 *
 * Nada de negocio nuevo: filtrar, ordenar para el mapa y poner en palabras lo que `GET me/activities` y `GET activities/:id` ya traen. La lista
 * NO trae coordenadas; solo el detalle (`destino`), por eso la «Ruta del día» los pide al abrirse ([ActividadesDestinos]).
 */
object ActividadesPremiumRules {
    /**
     * El dibujo de color de una fila (maqueta 21-12, igual que iOS): traslado → operativo, con proyecto → barras,
     * con cliente → servicios; lo demás → actividades.
     */
    fun dibujo(a: mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto): String {
        val titulo = a.titulo.orEmpty().lowercase()
        return when {
            "traslado" in titulo -> "operativo"
            !a.proyecto.isNullOrBlank() -> "barras"
            !a.cliente.isNullOrBlank() -> "servicios"
            else -> "actividades"
        }
    }

    // ── Tarjeta «Ahora» compacta (maqueta v4, 21-12; igual que iOS) ──

    /** La línea verde arriba del título: «Ahora · 37 min · en tiempo», «En pausa · …», «Pendiente · 10:30». */
    fun lineaAhora(a: MyActivityItemDto, segundos: Long?): String {
        val partes = mutableListOf<String>()
        partes += when {
            a.enPausa == true -> "En pausa"
            a.enCurso == true -> "Ahora"
            else -> mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.estado(a).label
        }
        if (segundos != null) {
            partes += mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.tiempoCorrido(segundos)
        } else {
            mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.horaDe(a.fechaInicio)?.let { partes += it }
        }
        ActivitySemaforo.luz(a.semaforo)?.let { luz -> partes += luz.etiqueta.replaceFirstChar { it.lowercaseChar() } }
        return partes.joinToString(" · ")
    }

    /** «En cola · 3»: lo que sigue después de la protagonista. */
    fun tituloCola(cantidad: Int): String = "En cola · $cantidad"

    /** «Evidencia: 1 de 5 pasos»; null si todavía no hay pasos. */
    fun evidenciaLinea(a: MyActivityItemDto): String? =
        mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.avance(a)
            ?.takeIf { it.second > 0 }
            ?.let { (hechos, total) -> "Evidencia: ${hechos.coerceIn(0, total)} de $total pasos" }

    /** «Pausar» en la tarjeta: solo mi reloj corriendo, no el repartidor, no cerrada (igual que la ficha). */
    fun pausaEnTarjeta(a: MyActivityItemDto): Boolean =
        a.enCurso == true && a.enPausa != true && a.despachador != true && !SesionActividadRules.cerrada(a.estatus)


    // ── Filtros ─────────────────────────────────────────────────────────────

    /** Para cuándo es la actividad: «Hoy» incluye lo que venció y sigue abierto (es lo que la persona tiene que atender hoy). */
    enum class Cuando(val etiqueta: String) {
        TODAS("Todas"),
        HOY("Hoy"),
        SEMANA("Esta semana"),
    }

    data class Filtros(
        val urgentes: Boolean = false,
        val cuando: Cuando = Cuando.TODAS,
        /** Etiqueta del tipo («Tarea», «Mantenimiento»…), tal como la dice [CoreActivityRules.kindLabel]. */
        val tipo: String? = null,
        val cliente: String? = null,
    ) {
        /** Cuántos filtros hay puestos (la insignia del botón «Filtros»). */
        val cantidad: Int
            get() = listOf(urgentes, cuando != Cuando.TODAS, tipo != null, cliente != null).count { it }

        val vacio: Boolean get() = cantidad == 0
    }

    /** El día de la actividad en la zona de la operación: su inicio o, si no tiene, su fecha límite. `null` = sin fecha. */
    fun diaDe(a: MyActivityItemDto, zona: ZoneId = NxFormat.ZONA_MEXICO): LocalDate? {
        val iso = a.fechaInicio?.takeIf { it.isNotBlank() } ?: a.fechaMaxima
        return CoreActivityRules.parseInstant(iso, zona)?.atZone(zona)?.toLocalDate()
    }

    fun tipoDe(a: MyActivityItemDto): String = CoreActivityRules.kindLabel(a.coreKind, a.ticketTypeCustom)

    fun clienteDe(a: MyActivityItemDto): String? = a.cliente?.trim()?.takeIf { it.isNotEmpty() }

    /** Aplica los filtros a la cola sin cambiar su orden (el orden lo manda el API). */
    fun aplicar(
        lista: List<MyActivityItemDto>,
        filtros: Filtros,
        hoy: LocalDate,
        zona: ZoneId = NxFormat.ZONA_MEXICO,
    ): List<MyActivityItemDto> {
        if (filtros.vacio) return lista
        return lista.filter { a ->
            (!filtros.urgentes || CoreActivityRules.isUrgent(a.prioridad)) &&
                cumpleCuando(a, filtros.cuando, hoy, zona) &&
                (filtros.tipo == null || tipoDe(a) == filtros.tipo) &&
                (filtros.cliente == null || clienteDe(a).equals(filtros.cliente, ignoreCase = true))
        }
    }

    private fun cumpleCuando(a: MyActivityItemDto, cuando: Cuando, hoy: LocalDate, zona: ZoneId): Boolean {
        if (cuando == Cuando.TODAS) return true
        val dia = diaDe(a, zona) ?: return false
        return when (cuando) {
            Cuando.TODAS -> true
            Cuando.HOY -> !dia.isAfter(hoy)
            Cuando.SEMANA -> !dia.isAfter(hoy.plusDays(6))
        }
    }

    /** Los tipos que hay en la cola, del más repetido al menos (para la hoja de filtros). Con uno solo no hay nada que elegir. */
    fun tiposDe(lista: List<MyActivityItemDto>): List<String> =
        lista.groupingBy(::tipoDe).eachCount().entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
            .map { it.key }

    /** Los clientes que hay en la cola, del más repetido al menos. */
    fun clientesDe(lista: List<MyActivityItemDto>): List<String> =
        lista.mapNotNull(::clienteDe).groupingBy { it }.eachCount().entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
            .map { it.key }

    /** Lo que dice el botón de la hoja de filtros: «Ver 3 actividades». */
    fun textoVer(cantidad: Int): String = when (cantidad) {
        0 -> "Sin actividades"
        1 -> "Ver 1 actividad"
        else -> "Ver $cantidad actividades"
    }

    /** Los filtros puestos, uno por chip (cada uno se quita con su cruz). */
    fun etiquetas(filtros: Filtros): List<Pair<String, String>> = buildList {
        if (filtros.urgentes) add("urgentes" to "Urgentes")
        if (filtros.cuando != Cuando.TODAS) add("cuando" to filtros.cuando.etiqueta)
        filtros.tipo?.let { add("tipo" to it) }
        filtros.cliente?.let { add("cliente" to it) }
    }

    fun quitar(filtros: Filtros, clave: String): Filtros = when (clave) {
        "urgentes" -> filtros.copy(urgentes = false)
        "cuando" -> filtros.copy(cuando = Cuando.TODAS)
        "tipo" -> filtros.copy(tipo = null)
        "cliente" -> filtros.copy(cliente = null)
        else -> filtros
    }

    // ── Ruta del día ────────────────────────────────────────────────────────

    /** Cuántas paradas lleva la ruta: las primeras de la cola (más que eso no se recorre en un día ni cabe en el mapa). */
    const val RUTA_MAX = 8

    /** Una parada con coordenadas. [numero] es su lugar en la cola: el mismo que lleva su tarjeta en la lista. */
    data class Parada(
        val numero: Int,
        val actividad: MyActivityItemDto,
        val punto: NxPuntoMapa,
        val direccion: String?,
    )

    /** Las actividades de la ruta, en el orden de trabajo (el de la cola). */
    fun candidatas(open: List<MyActivityItemDto>): List<MyActivityItemDto> = open.take(RUTA_MAX)

    /** Las que ya se sabe dónde son, con el número que tienen en la cola. */
    fun paradas(open: List<MyActivityItemDto>, destino: (Long) -> InicioMapaRules.Destino?): List<Parada> =
        candidatas(open).mapIndexedNotNull { i, a ->
            destino(a.id)?.let { d -> Parada(numero = i + 1, actividad = a, punto = d.punto, direccion = d.direccion) }
        }

    /** Las de la ruta de las que no hay coordenadas (sin dirección en el sistema o sin señal al preguntar): se listan aparte, no desaparecen. */
    fun sinUbicacion(open: List<MyActivityItemDto>, destino: (Long) -> InicioMapaRules.Destino?): List<MyActivityItemDto> =
        candidatas(open).filter { destino(it.id) == null }

    /** Metros en línea recta sumando tramo a tramo: sirve para decir «recorrido ~12 km», no para navegar. */
    fun recorridoM(puntos: List<NxPuntoMapa>): Double =
        puntos.zipWithNext().sumOf { (a, b) -> InicioMapaRules.distanciaM(a, b) }

    /** «850 m» o «2.3 km» (con punto decimal, como se escribe en México). */
    fun distanciaTexto(metros: Double): String = when {
        metros.isNaN() || metros < 0 -> "—"
        metros < 100 -> "${(Math.round(metros / 10.0) * 10).toInt().coerceAtLeast(10)} m"
        metros < 1000 -> "${(Math.round(metros / 50.0) * 50).toInt()} m"
        metros < 10_000 -> String.format(Locale.US, "%.1f km", metros / 1000.0)
        else -> "${Math.round(metros / 1000.0)} km"
    }

    /** «3 paradas · ~12 km en línea recta»; con una sola parada no hay recorrido que contar. */
    fun resumenRuta(paradas: List<Parada>): String {
        val n = paradas.size
        val paradasTexto = if (n == 1) "1 parada" else "$n paradas"
        if (n < 2) return paradasTexto
        return "$paradasTexto · ~${distanciaTexto(recorridoM(paradas.map { it.punto }))} en línea recta"
    }

    /** TalkBack del mapa de la ruta. */
    fun etiquetaMapaRuta(paradas: List<Parada>): String = "Mapa de la ruta del día: ${resumenRuta(paradas)}"

    /** «A 1.8 km de ti» entre la persona y una parada, solo si hay posición reciente. */
    fun distanciaDeTi(propia: NxPuntoMapa?, lugar: NxPuntoMapa?): String? {
        if (propia == null || lugar == null) return null
        val m = InicioMapaRules.distanciaM(propia, lugar)
        return if (InicioMapaRules.enElSitio(lugar, propia)) "Ya estás en el sitio" else "A ${distanciaTexto(m)} de ti"
    }

    /** La parada que sigue a [actual] en el carrusel (o la misma si es la última); índice dentro de [paradas]. */
    fun indiceSeguro(paradas: List<Parada>, indice: Int?): Int? =
        if (paradas.isEmpty()) null else (indice ?: 0).coerceIn(0, paradas.lastIndex)

    // ── Textos de la lista ──────────────────────────────────────────────────

    /** El encabezado de la cola cuando hay filtros: «3 de 7 actividades». */
    fun resumenFiltrado(visibles: Int, total: Int): String =
        if (visibles == total) (if (total == 1) "1 actividad" else "$total actividades") else "$visibles de $total actividades"

    /** Con filtros y sin coincidencias: lo que se le dice a la persona. */
    const val TITULO_SIN_COINCIDENCIAS = "Nada con estos filtros"
}

/**
 * Los destinos (`destino {direccion, lat, lng}`) de las actividades, pedidos de uno en uno al detalle: `GET me/activities` no trae coordenadas.
 *
 * Con coordenadas válidas no se vuelve a pedir; sin ellas, hasta pasados [REINTENTO_SIN_COORDENADAS_MS] (por si las agregan); si la consulta
 * falla (sin señal) se reintenta en la siguiente petición y, tras [FALLOS_MAXIMOS], se da por perdida y la actividad queda «sin ubicación».
 * La consulta real se inyecta: devuelve el destino o `null` si la actividad no tiene coordenadas, y lanza si no pudo preguntar.
 */
class ActividadesDestinos(
    private val reloj: () -> Long = { System.currentTimeMillis() },
    private val consulta: suspend (Long) -> InicioMapaRules.Destino?,
) {
    private class Entrada(val destino: InicioMapaRules.Destino?, val alMs: Long)

    private val consultados = HashMap<Long, Entrada>()
    private val fallos = HashMap<Long, Int>()

    /** Lo que ya se sabe de [id] (null = sin coordenadas o aún no consultada). */
    fun destino(id: Long): InicioMapaRules.Destino? = consultados[id]?.destino

    /** ¿Ya hay respuesta (con o sin coordenadas) para [id]? */
    fun consultada(id: Long): Boolean = consultados.containsKey(id)

    /** ¿Se rindió con [id] por falta de señal? */
    fun perdida(id: Long): Boolean = (fallos[id] ?: 0) >= FALLOS_MAXIMOS && !consultados.containsKey(id)

    /** ¿Alguna de [ids] falló y se puede reintentar? (la pantalla ofrece «Reintentar»). */
    fun hayFallos(ids: List<Long>): Boolean = ids.any { (fallos[it] ?: 0) > 0 && !consultados.containsKey(it) }

    /** Deja otra vez a [ids] en 0 fallos (el «Reintentar» que toca la persona). */
    fun reintentar(ids: List<Long>) {
        ids.forEach { fallos.remove(it) }
    }

    /**
     * Pregunta por las que faltan. Devuelve `true` si algo cambió (la pantalla vuelve a pintar). Una falla no corta a las demás.
     */
    suspend fun asegurar(ids: List<Long>): Boolean {
        var cambio = false
        for (id in ids.distinct()) {
            val previo = consultados[id]
            val ahora = reloj()
            if (previo != null && (previo.destino != null || ahora - previo.alMs < REINTENTO_SIN_COORDENADAS_MS)) continue
            if ((fallos[id] ?: 0) >= FALLOS_MAXIMOS) continue
            try {
                val destino = consulta(id)
                consultados[id] = Entrada(destino, reloj())
                fallos.remove(id)
                cambio = true
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                fallos[id] = (fallos[id] ?: 0) + 1
                cambio = true
            }
        }
        return cambio
    }

    companion object {
        const val FALLOS_MAXIMOS = 3
        const val REINTENTO_SIN_COORDENADAS_MS = 10 * 60_000L
    }
}
