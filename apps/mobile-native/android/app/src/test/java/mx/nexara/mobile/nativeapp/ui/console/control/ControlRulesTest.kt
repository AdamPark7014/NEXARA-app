package mx.nexara.mobile.nativeapp.ui.console.control

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.Instant
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.ConsoleRoutes
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mismas frases que `apps/web/lib/control-api.spec.ts`; zona fija para que no dependa de la máquina. */
class ControlRulesTest {

    private val zona = ZoneId.of("GMT-06:00")
    private val ahora = Instant.parse("2026-11-30T15:00:00Z") // 30 nov, 9:00 a. m. en México
    private val adapter = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(ResumenControlDto::class.java)

    private val json = """
    {
      "generadoAt": "2026-11-30T15:00:00Z",
      "hallazgos": {"ok": true, "datos": {"modo": "activo", "revisadoAt": "2026-11-30T13:40:00Z", "sinDato": 1, "reglas": [
        {"id": "R12", "area": "asistencia", "debe": "Toda jornada cerrada tiene salida", "pasa": "3 jornadas no coinciden con sus checadas", "importante": false, "estado": "rota", "rotos": 3, "hayMas": false, "abiertos": 3, "desde": "2026-11-29T13:40:00Z"},
        {"id": "R2", "area": "dinero", "debe": "Todo pago tiene comprobante", "importante": true, "estado": "rota", "rotos": 50, "hayMas": true, "desde": null, "muestra": [{"id": 41, "ruta": "/erp/finance/expenses?highlight=41"}, {"id": 7, "ruta": "/erp/hr/7"}, {"id": 5, "ruta": null}]},
        {"id": "R3", "area": "ventas", "debe": "Toda cotización tiene cliente", "importante": true, "estado": "ok", "rotos": 0}
      ]}},
      "reglas": {"ok": true, "datos": {"todasApagadas": false, "reglas": [
        {"clave": "idempotencia_checada", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-29", "listoParaDecidir": false, "total": {"evaluadas": 0, "choques": 0, "aplicadas": 0}},
        {"clave": "edicion_simultanea", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-01", "listoParaDecidir": true, "total": {"evaluadas": 1200, "choques": 4, "aplicadas": 0}},
        {"clave": "otra", "descripcion": "Regla futura", "modo": "activa", "total": {"evaluadas": 9, "choques": 0, "aplicadas": 1}}
      ]}},
      "escalacion": {"ok": true, "datos": {"modo": "observar", "config": {"horasAviso": 8, "horasSuperior": 24},
        "fuentes": [{"fuente": "evidencia", "avisa": true}, {"fuente": "pago", "avisa": false}],
        "atoradas": [
          {"fuente": "evidencia", "id": 1, "titulo": "Evidencia de la actividad #812", "ruta": "/erp/pizarra?vista=revision", "horasHabiles": 30.04, "alertas": ["sin_aprobador"]},
          {"fuente": "evidencia", "id": 2, "horasHabiles": 3},
          {"fuente": "pago", "id": 9, "titulo": "Pago #9", "ruta": "/erp/finance/employee-payments", "horasHabiles": 12}
        ]}},
      "salud": {"ok": true, "datos": {"ia": {"estado": "rojo", "detalle": "la llave da 401"}, "disco": {"estado": "ok", "detalle": "81 % usado"}, "nuevo": {"estado": "aviso"}}},
      "funciones": {"ok": true, "datos": {"botonRojo": false, "funciones": [{"clave": "piloto.reglas_conteos", "titulo": "Contar reglas", "posicion": "activo"}]}},
      "pendientes": {"ok": false, "error": "Se tardó demasiado"}
    }
    """.trimIndent()

    private val r = adapter.fromJson(json)!!

    @Test
    fun unBloqueCaidoNoTumbaALosDemas() {
        val p = ControlRules.bloque(r.pendientes)
        assertTrue(p is ControlRules.Bloque.Caido)
        assertEquals("Se tardó demasiado", (p as ControlRules.Bloque.Caido).error)
        assertTrue(ControlRules.bloque(r.hallazgos) is ControlRules.Bloque.Listo)
        assertEquals(ControlRules.BLOQUE_ILEGIBLE, (ControlRules.bloque<Any>(null) as ControlRules.Bloque.Caido).error)
    }

    @Test
    fun hallazgosVanImportantesPrimeroYConSuFecha() {
        val h = ControlRules.hallazgos((ControlRules.bloque(r.hallazgos) as ControlRules.Bloque.Listo).datos, ahora, zona)
        assertEquals(listOf("R2", "R12"), h.filas.map { it.id })
        assertEquals("50+", h.filas[0].registros)
        assertEquals("Dinero", h.filas[0].area)
        assertEquals("", h.filas[0].hace)
        assertEquals("Todo pago tiene comprobante", h.filas[0].titulo)
        // Lo que pasa, no lo que debería pasar; el número va en la frase.
        assertEquals("3 jornadas no coinciden con sus checadas", h.filas[1].titulo)
        assertEquals("", h.filas[1].registros)
        assertEquals("", h.filas[0].desde)
        assertEquals("29 nov", h.filas[1].desde)
        // «rota» era jerga: ahora «sin corregir» (sistema de apps 03-12-2026).
        assertEquals("sin corregir desde ayer", h.filas[1].hace)
        assertEquals("R12", h.filas[1].regla)
        assertEquals(3, h.reglas)
        assertEquals(1, h.importantes)
    }

    @Test
    fun reglasDicenLoQueHabrianHecho() {
        val g = ControlRules.reglas((ControlRules.bloque(r.reglas) as ControlRules.Bloque.Listo).datos, ahora, zona)
        assertEquals("todavía no hay nada contado", g.filas[0].cuenta)
        assertEquals("1 de 14 días", g.filas[0].avance)
        assertEquals("habría actuado 4 veces", g.filas[1].cuenta)
        assertEquals("14 días cumplidos", g.filas[1].avance)
        assertTrue(g.filas[1].lista)
        assertEquals("actuó 1 vez", g.filas[2].cuenta)
        assertEquals("Regla futura", g.filas[2].titulo)
        assertEquals(2, g.aprendiendo)
        assertEquals(1, g.listas)
    }

    @Test
    fun atoradasSeAgrupanYLaMasViejaVaPrimero() {
        val a = ControlRules.atoradas((ControlRules.bloque(r.escalacion) as ControlRules.Bloque.Listo).datos)
        assertEquals(listOf("evidencia", "pago"), a.grupos.map { it.fuente })
        assertEquals("2 evidencias esperan revisión", a.grupos[0].titulo)
        // 30.04 h de trabajo = «30 h 2 min»: duración legible, no decimales («27.9 h de jornada»).
        assertEquals("La más vieja lleva más de 1 día · nadie tiene asignado aprobarla", a.grupos[0].nota)
        assertEquals(listOf(3.0, 30.0), a.grupos[0].horas)
        assertTrue(a.grupos[1].soloSeCuenta)
        assertEquals("Un pago sigue sin aprobar", a.grupos[1].titulo)
        assertEquals("menos de 1 h", ControlRules.llevaTexto(0.4))
        assertEquals("12 h", ControlRules.llevaTexto(12.46))
        assertEquals("más de 1 día", ControlRules.llevaTexto(27.9))
        assertEquals("más de 3 días", ControlRules.llevaTexto(75.0))
        assertFalse(a.avisa)
        assertEquals(3, a.total)
        assertEquals("12 h 28 min", ControlRules.horasTexto(12.46))
        assertEquals("27 h 54 min", ControlRules.horasTexto(27.9))
        assertEquals("8 h", ControlRules.horasTexto(8.0))
    }

    @Test
    fun cadaFilaEnsenaSusCasosYSoloAbreLoQueLaAppTiene() {
        val a = ControlRules.atoradas((ControlRules.bloque(r.escalacion) as ControlRules.Bloque.Listo).datos)
        // La evidencia 2 no trae título (API anterior): no se inventa.
        assertEquals(listOf("Evidencia de la actividad #812"), a.grupos[0].casos.map { it.titulo })
        assertEquals("Lleva más de 1 día", a.grupos[0].casos[0].detalle)
        assertEquals("/erp/actividades/812/evidencias", a.grupos[0].casos[0].ruta)
        assertEquals("/erp/finance/employee-payments", a.grupos[1].casos[0].ruta)
        val h = ControlRules.hallazgos((ControlRules.bloque(r.hallazgos) as ControlRules.Bloque.Listo).datos, ahora, zona)
        assertEquals(listOf("Gasto #41", "Persona #7", "Registro #5"), h.filas[0].casos.map { it.titulo })
        assertEquals(listOf("/erp/finance/expenses?highlight=41", null, null), h.filas[0].casos.map { it.ruta })
        assertTrue(h.filas[1].casos.isEmpty())
        val salud = ControlRules.salud((ControlRules.bloque(r.salud) as ControlRules.Bloque.Listo).datos)
        assertEquals("1 con falla" to true, ControlRules.resumenSalud(salud))
        val auto = ControlRules.automaticas(r, ahora, zona)
        assertEquals("Contar reglas", auto[0].titulo)
        assertEquals("Activo", auto[0].detalle)
        assertEquals("En prueba · 1 de 14 días · todavía no hay nada contado", auto[1].detalle)
    }

    @Test
    fun saludPoneLoMaloArribaYSoloLoConocido() {
        val s = ControlRules.salud((ControlRules.bloque(r.salud) as ControlRules.Bloque.Listo).datos)
        assertEquals(listOf("ia", "disco"), s.map { it.id })
        assertEquals("Mal", s[0].palabra)
        assertEquals("La llave da 401.", s[0].detalle)
        assertEquals("Bien", s[1].palabra)
    }

    @Test
    fun tresPreguntasConUnBloqueCaido() {
        val t = ControlRules.tres(r, ahora, zona)
        assertEquals("2", t.encontro!!.cifra)
        assertEquals("datos por corregir", t.encontro!!.unidad)
        assertEquals("1 importante", t.encontro!!.detalle)
        assertTrue(t.encontro!!.alerta)
        assertEquals("1", t.hizo!!.cifra)
        assertEquals("1 lista para activar", t.hizo!!.detalle)
        // Solo se cuentan las firmas detenidas (lo que se decide desde el teléfono); los pendientes de
        // ingeniería del API no entran en la cifra.
        assertEquals("3", t.espera!!.cifra)
        assertEquals("3 detenidas", t.espera!!.detalle)
        assertTrue(t.espera!!.alerta)
    }

    @Test
    fun fechasYPalabras() {
        // 24 h y hora de México: nunca «9:00 a. m.» ni «10:53 p. m.».
        assertEquals("09:00", ControlRules.horaCorta(ahora, ZoneId.of("America/Mexico_City")))
        assertEquals("12:05", ControlRules.horaCorta(Instant.parse("2026-11-30T18:05:00Z"), ZoneId.of("America/Mexico_City")))
        assertEquals("22:53", ControlRules.horaCorta(Instant.parse("2026-12-04T04:53:00Z"), ZoneId.of("America/Mexico_City")))
        assertEquals(
            "Actualizado 3 dic, 22:53",
            ControlRules.actualizadoTexto(Instant.parse("2026-12-04T04:53:00Z"), Instant.parse("2026-12-04T04:53:00Z")),
        )
        assertEquals("30 nov", ControlRules.diaCorto(ahora, ahora, zona))
        assertEquals("3 ene 2027", ControlRules.diaCorto(Instant.parse("2027-01-03T18:00:00Z"), ahora, zona))
        assertEquals("Observar", ControlRules.palabraPosicion("observar"))
        assertEquals("Apagado", ControlRules.palabraPosicion("raro"))
        assertEquals("desde el 29 nov", ControlRules.desdeDia("2026-11-29", java.time.LocalDate.of(2026, 12, 3)))
        assertEquals("", ControlRules.desdeDia(null))
        assertFalse(ControlRules.botonRojo(r))
        assertNull(ControlRules.instante("no es fecha"))
    }

    @Test
    fun elPlazoDeLoDetenidoSeDiceConPalabras() {
        assertEquals(ControlRules.NivelPlazo.EN_TIEMPO, ControlRules.plazo(3.0, 8.0, 24.0).nivel)
        assertEquals("Pasó 8 h", ControlRules.plazo(12.0, 8.0, 24.0).texto)
        assertEquals(ControlRules.NivelPlazo.AVISO, ControlRules.plazo(12.0, 8.0, 24.0).nivel)
        val vencido = ControlRules.plazo(27.9, 8.0, 24.0)
        assertEquals(ControlRules.NivelPlazo.VENCIDO, vencido.nivel)
        assertEquals("Pasó el plazo de 24 h", vencido.texto)
    }

    @Test
    fun laExplicacionDeAvisosNoHablaDeEscalacion() {
        val a = ControlRules.atoradas((ControlRules.bloque(r.escalacion) as ControlRules.Bloque.Listo).datos)
        val texto = ControlRules.explicacionAvisos(a)
        assertTrue(texto.contains("apagados"))
        assertFalse(texto.lowercase().contains("escalaci"))
        assertFalse(texto.lowercase().contains("atorad"))
        assertTrue(ControlRules.explicacionAvisos(a.copy(avisa = true)).contains("se avisa a quien aprueba"))
    }

    @Test
    fun ningunaFraseDeLasTresTieneJergaDeIngenieria() {
        val t = ControlRules.tres(r, ahora, zona)
        val todo = listOf(t.encontro, t.hizo, t.espera).joinToString(" ") { "${it!!.unidad} ${it.detalle}" }.lowercase()
        listOf("reglas rotas", "regla rota", "atorada", "escalaci", "pide tu sí", "pizarra").forEach {
            assertFalse("sobra «$it» en: $todo", todo.contains(it))
        }
    }

    @Test
    fun unaApiViejaSinCamposNoTumbaLaPantalla() {
        val vacio = adapter.fromJson("{}")!!
        val t = ControlRules.tres(vacio, ahora, zona)
        assertNull(t.encontro)
        assertNull(t.hizo)
        assertNull(t.espera)
    }

    @Test
    fun elCentroDeControlTieneSuPantalla() {
        assertEquals(ConsoleRoutes.Control, ConsoleRoutes.forExtra(CoreExtraModule.CONTROL))
        assertEquals("/erp/control", CoreExtraModule.CONTROL.webPath)
    }
}
