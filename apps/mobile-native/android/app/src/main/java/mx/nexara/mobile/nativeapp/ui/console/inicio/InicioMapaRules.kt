package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.ActivityDestinoDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.attendanceCoord
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.util.DeviceCoords
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Reglas del mapa de Inicio (A1 «Obra», que Adam eligió el 20-12-2026: «me gusta mucho por el tema de la geolocalización del
 * mapa embebido»), sin pantalla y sin Google Maps: se prueban en `InicioMapaRulesTest`. Mismo contrato que iOS
 * (`InicioMapaReglas.swift`).
 *
 * Dos mapas:
 *  · «Ahora» del técnico: el lugar de la actividad y, si la app ya tiene permiso de ubicación, la posición propia. El lugar sale de
 *    `Activity.destino {direccion, lat, lng}`, que viaja en el DETALLE (`GET activities/:id`): `GET me/activities` no trae
 *    coordenadas. Sin coordenadas válidas no hay mapa y la tarjeta queda como siempre.
 *  · Dirección: el equipo en campo (`GET gps/team`, solo dirección; el API contesta 403 a los demás).
 *
 * La regla de negocio vive en el API; aquí solo se decide qué punto es válido y cómo se encuadra.
 */
object InicioMapaRules {
    /** Una posición propia más vieja que esto ya no dice dónde está la persona. */
    const val EDAD_MAXIMA_POSICION_MS = 15 * 60 * 1000L

    /** Más cerca que esto (metros) la persona «ya está en el sitio»: los dos puntos se encimarían y el encuadre se iría a zoom 21. */
    const val EN_EL_SITIO_M = 80.0

    /** Zoom de calle con un solo punto (o con la persona en el sitio): ~700 m de ancho en un teléfono. */
    const val ZOOM_UN_PUNTO = 16f

    /** Con varios puntos muy cercanos el encuadre nunca pasa de aquí. */
    const val ZOOM_MAXIMO = 17f

    /** Punto válido = lat y lng finitos, |lat| ≤ 90, |lng| ≤ 180 y no el (0, 0) (el «no hay dato» de un GPS vacío). */
    fun punto(lat: Any?, lng: Any?): NxPuntoMapa? {
        val la = attendanceCoord(lat) ?: return null
        val ln = attendanceCoord(lng) ?: return null
        if (kotlin.math.abs(la) > 90.0 || kotlin.math.abs(ln) > 180.0) return null
        if (la == 0.0 && ln == 0.0) return null
        return NxPuntoMapa(la, ln)
    }

    /** `destino` de la actividad: dónde es y, si el API la trae, la dirección. */
    data class Destino(val punto: NxPuntoMapa, val direccion: String?)

    fun destino(d: ActivityDestinoDto?): Destino? {
        val p = punto(d?.lat, d?.lng) ?: return null
        return Destino(p, d?.direccion?.trim()?.takeIf { it.isNotEmpty() })
    }

    /**
     * El lugar de la actividad del detalle: su `destino` y, si algún día el API manda las coordenadas de la sucursal
     * (`branchLatitude/branchLongitude`, hoy no salen en el detalle), esas. `null` = sin mapa.
     */
    fun destinoDe(a: ActivityDto?): Destino? {
        if (a == null) return null
        destino(a.destino)?.let { return it }
        val p = punto(a.branchLatitude, a.branchLongitude) ?: return null
        return Destino(p, listOfNotNull(a.branchAddress, a.branchCity).joinToString(", ").takeIf { it.isNotBlank() })
    }

    /** La posición propia que se puede enseñar: válida, real (no simulada) y no más vieja que [EDAD_MAXIMA_POSICION_MS]. */
    fun posicionPropia(c: DeviceCoords?, edadMaximaMs: Long = EDAD_MAXIMA_POSICION_MS): NxPuntoMapa? {
        if (c == null || c.mock) return null
        if (c.fixAgeMs != null && c.fixAgeMs > edadMaximaMs) return null
        return punto(c.lat, c.lng)
    }

    /** Metros entre dos puntos (haversine). */
    fun distanciaM(a: NxPuntoMapa, b: NxPuntoMapa): Double {
        val r = 6_371_000.0
        val dLat = Math.toRadians(b.lat - a.lat)
        val dLng = Math.toRadians(b.lng - a.lng)
        val h = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(a.lat)) * cos(Math.toRadians(b.lat)) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * r * atan2(sqrt(h), sqrt(1 - h))
    }

    /** ¿Ya está en el sitio? (a menos de [EN_EL_SITIO_M]). */
    fun enElSitio(lugar: NxPuntoMapa, propia: NxPuntoMapa?): Boolean =
        propia != null && distanciaM(lugar, propia) <= EN_EL_SITIO_M

    /**
     * Qué puntos encuadra el mapa de «Ahora»: el lugar y, si hay y no está encima, la posición propia. Si la persona ya está en el
     * sitio, solo el lugar (un solo pin a zoom de calle).
     */
    fun puntosAhora(lugar: NxPuntoMapa, propia: NxPuntoMapa?): List<NxPuntoMapa> =
        if (propia == null || enElSitio(lugar, propia)) listOf(lugar) else listOf(lugar, propia)

    // ── Cómo llegar ─────────────────────────────────────────────────────────

    /** Navegación por voz en la app de mapas (en coche), con el punto exacto. */
    fun uriNavegacion(p: NxPuntoMapa): String = "google.navigation:q=${coord(p.lat)},${coord(p.lng)}&mode=d"

    /** Respaldo si no hay app de navegación: cualquier app de mapas con el pin y su nombre. */
    fun uriGeo(p: NxPuntoMapa, nombre: String?): String {
        val etiqueta = nombre?.trim()?.takeIf { it.isNotEmpty() }?.let { "(${java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20")})" }.orEmpty()
        return "geo:${coord(p.lat)},${coord(p.lng)}?q=${coord(p.lat)},${coord(p.lng)}$etiqueta"
    }

    /** Último respaldo: el navegador con las indicaciones de Google Maps. */
    fun uriWeb(p: NxPuntoMapa): String = "https://www.google.com/maps/dir/?api=1&destination=${coord(p.lat)},${coord(p.lng)}"

    /** Seis decimales (~10 cm) y siempre con punto, sin importar el idioma del teléfono. */
    private fun coord(v: Double): String = String.format(java.util.Locale.US, "%.6f", v)

    // ── Equipo en campo (dirección) ─────────────────────────────────────────

    /** Lo que pide atención en un pin: solo se pinta rojo o ámbar si el dato de atraso ya está a mano. */
    enum class Atencion { NORMAL, ATRASADA, SIN_ACTIVIDAD }

    data class Persona(
        val id: Long,
        val nombre: String,
        val punto: NxPuntoMapa,
        val avatarUrl: String? = null,
        /** Cuándo se supo su posición por última vez (ISO de la API). */
        val actualizado: String? = null,
    )

    /**
     * Las personas del equipo con punto válido (una vez cada una: el API ya trae la última posición de cada quien), sin quien
     * consulta. El API solo manda a quien tiene la jornada abierta y dio su consentimiento de ubicación.
     */
    fun equipoEnCampo(filas: List<GpsLocationDto>?, excluyendo: Long?): List<Persona> {
        val vistos = HashSet<Long>()
        val salida = ArrayList<Persona>()
        for (f in filas.orEmpty()) {
            val id = f.usuarioId
            if (id <= 0 || id == excluyendo || id in vistos) continue
            val p = punto(f.latitud, f.longitud) ?: continue
            vistos += id
            salida += Persona(id, f.usuario?.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Usuario #$id", p, f.usuario?.avatarUrl?.trim()?.takeIf { it.isNotEmpty() }, f.ultimaActualizacion)
        }
        return salida
    }

    /**
     * Qué pin lleva punto de color: la excepción que el Inicio de dirección YA calculó (`equipoPorExcepcion`): atrasada → rojo, sin
     * actividad → ámbar. «Sin entrada» y los demás, sin color. No se recalcula nada aquí.
     */
    fun atencion(excepciones: List<InicioV2Rules.Excepcion>): Map<Long, Atencion> {
        val salida = HashMap<Long, Atencion>()
        for (e in excepciones) {
            when (e.motivo) {
                InicioV2Rules.MotivoExcepcion.ATRASADA -> salida[e.persona.id] = Atencion.ATRASADA
                InicioV2Rules.MotivoExcepcion.SIN_ACTIVIDAD -> salida[e.persona.id] = Atencion.SIN_ACTIVIDAD
                InicioV2Rules.MotivoExcepcion.SIN_ENTRADA -> Unit
            }
        }
        return salida
    }

    /** Varias personas en el mismo lugar: un solo pin con cuántas son, en [punto]. */
    data class Grupo(val personas: List<Persona>, val punto: NxPuntoMapa)

    /**
     * Junta a quienes quedarían encimados en el mapa chico: nueve personas en la oficina se veían como una sola cara. Cerca es ~60 m
     * o el 12 % de lo que abarca el mapa, lo que sea mayor. Mismo orden de siempre; quien está solo es un grupo de uno.
     */
    fun grupos(personas: List<Persona>): List<Grupo> {
        if (personas.isEmpty()) return emptyList()
        val abarca = maxOf(
            personas.maxOf { it.punto.lat } - personas.minOf { it.punto.lat },
            personas.maxOf { it.punto.lng } - personas.minOf { it.punto.lng },
        )
        val cerca = maxOf(0.0006, abarca * 0.12)
        val salida = ArrayList<MutableList<Persona>>()
        for (p in personas) {
            val junto = salida.firstOrNull { g ->
                Math.abs(g.first().punto.lat - p.punto.lat) <= cerca && Math.abs(g.first().punto.lng - p.punto.lng) <= cerca
            }
            if (junto != null) junto += p else salida += mutableListOf(p)
        }
        return salida.map { Grupo(it, it.first().punto) }
    }

    /** Lo más urgente del grupo manda en su pin. */
    fun atencionDe(grupo: Grupo, atencion: Map<Long, Atencion>): Atencion {
        val todas = grupo.personas.map { atencion[it.id] }
        return when {
            Atencion.ATRASADA in todas -> Atencion.ATRASADA
            Atencion.SIN_ACTIVIDAD in todas -> Atencion.SIN_ACTIVIDAD
            else -> Atencion.NORMAL
        }
    }

    // ── Textos ──────────────────────────────────────────────────────────────

    /** Hasta dos iniciales del nombre («Diego Pérez» → «DP»); «?» si no hay nombre. */
    fun iniciales(nombre: String?): String {
        val partes = nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (partes.isEmpty()) return "?"
        return partes.take(2).joinToString("") { it.first().uppercaseChar().toString() }
    }

    /** «6 en campo» y, si hay, « · 1 atrasada» / « · 2 atrasadas» (lo que dirección debe mirar primero). */
    fun resumenEquipo(enCampo: Int, atrasadas: Int): String {
        val base = enCampoTexto(enCampo)
        return when {
            atrasadas <= 0 -> base
            atrasadas == 1 -> "$base · 1 atrasada"
            else -> "$base · $atrasadas atrasadas"
        }
    }

    const val TITULO_COMO_LLEGAR = "Cómo llegar"

    /** «3 en jornada»: el servidor manda a quien tiene la jornada abierta, también a los de oficina. */
    fun enCampoTexto(cantidad: Int) = "$cantidad en jornada"

    /** El chip del mapa: «13 en campo · todos», «8 en campo · tu equipo» o «Nadie en campo ahora» (igual que iOS). */
    fun chipMapa(cantidad: Int, alcance: String?): String {
        if (cantidad <= 0) return "Nadie en jornada ahora"
        if (alcance.isNullOrBlank()) return enCampoTexto(cantidad)
        return "${enCampoTexto(cantidad)} · $alcance"
    }

    data class Leyenda(val clave: String, val cantidad: Int, val texto: String)

    /** La leyenda de abajo del mapa: cuántos van bien, atrasados y sin actividad (solo lo que hay). */
    fun leyenda(personas: List<Persona>, atencion: Map<Long, Atencion>): List<Leyenda> {
        var bien = 0
        var tarde = 0
        var sin = 0
        for (p in personas) when (atencion[p.id]) {
            Atencion.ATRASADA -> tarde++
            Atencion.SIN_ACTIVIDAD -> sin++
            else -> bien++
        }
        return buildList {
            if (bien > 0) add(Leyenda("bien", bien, "sin atrasos"))
            if (tarde > 0) add(Leyenda("tarde", tarde, if (tarde == 1) "atrasado" else "atrasados"))
            if (sin > 0) add(Leyenda("sin", sin, "sin actividad"))
        }
    }

    fun etiquetaMapaEquipo(cantidad: Int) = "Mapa del equipo: ${enCampoTexto(cantidad)}. Toca para abrir el mapa."

    /** TalkBack de «Cómo llegar»: con el nombre del lugar si lo hay. */
    fun etiquetaComoLlegar(lugar: String?): String {
        val nombre = lugar?.trim().orEmpty()
        return if (nombre.isEmpty()) TITULO_COMO_LLEGAR else "$TITULO_COMO_LLEGAR a $nombre"
    }
}
