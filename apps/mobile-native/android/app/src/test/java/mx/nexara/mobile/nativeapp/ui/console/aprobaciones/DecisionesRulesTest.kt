package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.AprobacionesApi
import mx.nexara.mobile.nativeapp.data.api.DecisionesDto
import mx.nexara.mobile.nativeapp.data.api.ElementoDecisionDto
import mx.nexara.mobile.nativeapp.data.api.GrupoDecisionDto
import mx.nexara.mobile.nativeapp.data.api.WfInstanciaDto
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules.Botones
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules.Clave
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules.Destino
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST

/**
 * «Lo que me toca decidir» en Android: lo que dice la API, qué botón sale, a qué ruta va cada decisión y que sin señal no se
 * manda. Todo sin Android (JVM). Espejo de `apps/web/lib/decisiones.ts`.
 */
class DecisionesRulesTest {

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** Lo que de verdad contesta `GET me/decisiones` (`apps/api/src/me/decisiones.service.ts`), con importes como número JSON. */
    private val json = """
        {
          "grupos": [
            {
              "clave": "gastos", "titulo": "Gastos por autorizar", "cantidad": 2, "importe": 6250.5, "href": "/erp/finance/expenses",
              "elementos": [
                {"id": 41, "titulo": "Gasolina de la ruta", "detalle": "Combustible", "persona": "Ana López", "monto": 1250.5,
                 "fecha": "2026-12-19T15:00:00.000Z", "href": "/erp/finance/expenses", "aprobable": true, "motivoNo": null},
                {"id": 42, "titulo": "Compra de equipo", "detalle": "", "persona": "Beto Ruiz", "monto": 5000,
                 "fecha": null, "href": "/erp/finance/expenses", "aprobable": false,
                 "motivoNo": "Los gastos de más de ${'$'}5,000 los autoriza dirección."}
              ]
            },
            {
              "clave": "vehiculos", "titulo": "Préstamos de vehículo", "cantidad": 1, "importe": null, "href": "/erp/vehiculos/revision",
              "elementos": [
                {"id": 7, "titulo": "Hilux · ABC-123", "detalle": "Visita a obra", "persona": "Carlos Díaz", "monto": null,
                 "fecha": "2026-12-20T14:00:00.000Z", "href": "/erp/vehiculos/revision", "aprobable": true}
              ]
            },
            {
              "clave": "herramientas", "titulo": "Herramienta por aprobar", "cantidad": 1, "importe": null, "href": "/erp/almacen/herramientas",
              "elementos": [
                {"id": 9, "titulo": "Taladro Bosch", "detalle": "", "persona": "Dora Pérez", "monto": null,
                 "fecha": "2026-12-20T16:00:00.000Z", "href": "/erp/almacen/herramientas", "aprobable": true}
              ]
            },
            {
              "clave": "cotizaciones", "titulo": "Cotizaciones por revisar", "cantidad": 1, "importe": null, "href": "/erp/cotizaciones",
              "elementos": [
                {"id": 88, "titulo": "NEX-0010 · Acme", "detalle": "CCTV bodega", "persona": "Elena Mora", "monto": 98000,
                 "fecha": null, "href": "/erp/cotizaciones/88", "aprobable": false}
              ]
            }
          ],
          "total": 5
        }
    """.trimIndent()

    private fun dto(texto: String = json): DecisionesDto =
        moshi.adapter(DecisionesDto::class.java).fromJson(texto)!!

    private fun grupos() = DecisionesRules.grupos(dto())

    private fun elemento(clave: Clave, id: Long = 1, aprobable: Boolean = true, motivoNo: String? = null) = DecisionesRules.Elemento(
        clave = clave, id = id, titulo = "T", detalle = "", persona = null, montoCentavos = null, fecha = null, href = "",
        aprobable = aprobable, motivoNo = motivoNo,
    )

    // ── Mapeo del JSON ───────────────────────────────────────────────────────

    @Test
    fun `lee los cuatro grupos de la API en su orden, con importes que llegan como numero`() {
        val g = grupos()
        assertEquals(listOf(Clave.GASTOS, Clave.VEHICULOS, Clave.HERRAMIENTAS, Clave.COTIZACIONES), g.map { it.clave })
        assertEquals("Gastos por aprobar", g[0].titulo)
        assertEquals(625_050L, g[0].importeCentavos)
        assertNull(g[1].importeCentavos)
        assertEquals(2, g[0].cantidad)
        assertEquals(listOf(41L, 42L), g[0].elementos.map { it.id })
        assertEquals(125_050L, g[0].elementos[0].montoCentavos)
        assertEquals(5, DecisionesRules.total(g))
    }

    @Test
    fun `una API vieja o sin grupos no es un error, solo no hay nada`() {
        assertTrue(DecisionesRules.grupos(null).isEmpty())
        assertTrue(DecisionesRules.grupos(DecisionesDto()).isEmpty())
        assertTrue(DecisionesRules.grupos(dto("""{"grupos": [], "total": 0}""")).isEmpty())
        assertEquals(0, DecisionesRules.total(emptyList()))
    }

    @Test
    fun `un 404 de API vieja y un 403 de quien no decide son sin grupos, lo demas si es error`() {
        assertTrue(DecisionesRules.sinDecisiones(404))
        assertTrue(DecisionesRules.sinDecisiones(403))
        assertFalse(DecisionesRules.sinDecisiones(500))
        assertFalse(DecisionesRules.sinDecisiones(401))
        assertFalse(DecisionesRules.sinDecisiones(400))
    }

    @Test
    fun `ignora claves nuevas que no dicen como se deciden, grupos vacios y filas sin id`() {
        val texto = """
            {"grupos": [
              {"clave": "nominas", "titulo": "Otra cosa", "cantidad": 3, "elementos": [{"id": 1, "aprobable": true}]},
              {"clave": "gastos", "titulo": "Vacio", "cantidad": 0, "elementos": []},
              {"clave": "herramientas", "titulo": "Herramienta por aprobar", "cantidad": 2,
               "elementos": [{"titulo": "sin id", "aprobable": true}, {"id": 3, "titulo": "Sierra", "aprobable": true}]}
            ]}
        """.trimIndent()
        val g = DecisionesRules.grupos(dto(texto))
        assertEquals(1, g.size)
        assertEquals(Clave.HERRAMIENTAS, g[0].clave)
        assertEquals(listOf(3L), g[0].elementos.map { it.id })
        // La API puede tener más de los que manda (los 20 más viejos): se respeta su cantidad.
        assertEquals(2, g[0].cantidad)
    }

    @Test
    fun `un campo que falta no tumba la fila y el titulo cae a uno por omision`() {
        val g = DecisionesRules.grupos(dto("""{"grupos": [{"clave": "vehiculos", "cantidad": 1, "elementos": [{"id": 5}]}]}"""))
        assertEquals("Préstamos de vehículo", g[0].titulo)
        assertEquals("Solicitud 5", g[0].elementos[0].titulo)
        // Sin `aprobable` no se ofrece aprobar: lo conservador.
        assertFalse(g[0].elementos[0].aprobable)
    }

    @Test
    fun `solo es aprobable lo que la API dijo y se decide aqui, nunca una cotizacion`() {
        val g = grupos()
        assertTrue(g[0].elementos[0].aprobable)
        assertFalse(g[0].elementos[1].aprobable)
        assertTrue(g[1].elementos[0].aprobable)
        assertTrue(g[2].elementos[0].aprobable)
        val cotizacionAprobable = DecisionesRules.grupos(
            DecisionesDto(
                grupos = listOf(
                    GrupoDecisionDto(
                        clave = "cotizaciones", cantidad = 1,
                        elementos = listOf(ElementoDecisionDto(id = 1, aprobable = true)),
                    ),
                ),
            ),
        )
        assertFalse(cotizacionAprobable[0].elementos[0].aprobable)
    }

    // ── Qué se enseña y qué botón sale ───────────────────────────────────────

    @Test
    fun `la linea dice persona, monto y detalle, solo lo que hay`() {
        val g = grupos()
        assertEquals("Ana López · $1,250.50 · Combustible", DecisionesRules.linea(g[0].elementos[0]))
        assertEquals("Beto Ruiz · $5,000.00", DecisionesRules.linea(g[0].elementos[1]))
        assertEquals("Carlos Díaz · Visita a obra", DecisionesRules.linea(g[1].elementos[0]))
        assertEquals("Dora Pérez", DecisionesRules.linea(g[2].elementos[0]))
        assertEquals("Elena Mora · $98,000.00 · CCTV bodega", DecisionesRules.linea(g[3].elementos[0]))
    }

    @Test
    fun `aprobable lleva Autorizar o Aprobar y Rechazar, la cotizacion Revisar, lo demas nada`() {
        val g = grupos()
        assertEquals(Botones.DECIDIR, DecisionesRules.botones(g[0].elementos[0], puedeAbrirCotizacion = true))
        assertEquals(Botones.NINGUNO, DecisionesRules.botones(g[0].elementos[1], puedeAbrirCotizacion = true))
        assertEquals(Botones.DECIDIR, DecisionesRules.botones(g[1].elementos[0], puedeAbrirCotizacion = false))
        assertEquals(Botones.DECIDIR, DecisionesRules.botones(g[2].elementos[0], puedeAbrirCotizacion = false))
        assertEquals(Botones.REVISAR, DecisionesRules.botones(g[3].elementos[0], puedeAbrirCotizacion = true))
        // Sin la pantalla de cotizaciones en la app, no se muestra un botón que no lleva a ningún lado.
        assertEquals(Botones.NINGUNO, DecisionesRules.botones(g[3].elementos[0], puedeAbrirCotizacion = false))
    }

    @Test
    fun `el texto del boton principal es Autorizar en gastos, Aprobar en vehiculos y herramientas, Revisar en cotizaciones`() {
        assertEquals("Aprobar", DecisionesRules.textoAccion(Clave.GASTOS))
        assertEquals("Aprobar", DecisionesRules.textoAccion(Clave.VEHICULOS))
        assertEquals("Aprobar", DecisionesRules.textoAccion(Clave.HERRAMIENTAS))
        assertEquals("Revisar", DecisionesRules.textoAccion(Clave.COTIZACIONES))
    }

    @Test
    fun `lo que no se aprueba aqui dice por que, y las cotizaciones y lo aprobable no dicen nada`() {
        val g = grupos()
        assertEquals("Los gastos de más de $5,000 los autoriza dirección.", DecisionesRules.motivoNoSeDecide(g[0].elementos[1]))
        assertNull(DecisionesRules.motivoNoSeDecide(g[0].elementos[0]))
        assertNull(DecisionesRules.motivoNoSeDecide(g[3].elementos[0]))
        // Sin motivo de la API, no se deja un renglón mudo.
        assertEquals(
            DecisionesRules.NO_SE_DECIDE_AQUI,
            DecisionesRules.motivoNoSeDecide(elemento(Clave.GASTOS, aprobable = false, motivoNo = null)),
        )
    }

    @Test
    fun `el encabezado del grupo dice cuantos y solo lo que no dicen sus renglones`() {
        val g = grupos()
        assertEquals("${g[0].titulo} · 2", DecisionesRules.tituloDeGrupo(g[0]))
        assertEquals("Suman $6,250.50 MXN", DecisionesRules.resumen(g[0]))
        assertEquals(null, DecisionesRules.resumen(g[1]))
        assertEquals("Te pidieron revisarla antes de enviarla", DecisionesRules.resumen(g[3]))
        assertEquals("Te pidieron revisarlas antes de enviarlas", DecisionesRules.resumen(g[3].copy(cantidad = 3)))
        // Sin importe, el gasto no inventa una suma; con uno solo, ya va en su renglón.
        assertEquals(null, DecisionesRules.resumen(g[0].copy(importeCentavos = null)))
        assertEquals(null, DecisionesRules.resumen(g[0].copy(cantidad = 1)))
    }

    // ── Decidir: ruta y cuerpo de cada decision ──────────────────────────────

    @Test
    fun `en gastos la ruta es PATCH expenses approve con action y la nota solo al rechazar`() {
        assertEquals(
            DecisionesRules.Peticion("PATCH", "expenses/41/approve", mapOf("action" to "approve")),
            DecisionesRules.peticion(Clave.GASTOS, 41, aprobar = true),
        )
        assertEquals(
            DecisionesRules.Peticion("PATCH", "expenses/41/approve", mapOf("action" to "reject", "note" to "Falta la factura")),
            DecisionesRules.peticion(Clave.GASTOS, 41, aprobar = false, motivo = "  Falta la factura  "),
        )
    }

    @Test
    fun `en vehiculos la ruta es PATCH vehicles approve con action y la nota solo al rechazar`() {
        assertEquals(
            DecisionesRules.Peticion("PATCH", "vehicles/7/approve", mapOf("action" to "approve")),
            DecisionesRules.peticion(Clave.VEHICULOS, 7, aprobar = true),
        )
        assertEquals(
            DecisionesRules.Peticion("PATCH", "vehicles/7/approve", mapOf("action" to "reject", "note" to "No hay unidad")),
            DecisionesRules.peticion(Clave.VEHICULOS, 7, aprobar = false, motivo = "No hay unidad"),
        )
    }

    @Test
    fun `en herramientas aprobar es POST approve con cuerpo vacio y rechazar es POST reject con adminNotes`() {
        assertEquals(
            DecisionesRules.Peticion("POST", "tool-requests/9/approve", emptyMap()),
            DecisionesRules.peticion(Clave.HERRAMIENTAS, 9, aprobar = true),
        )
        assertEquals(
            DecisionesRules.Peticion("POST", "tool-requests/9/reject", mapOf("adminNotes" to "Está en reparación")),
            DecisionesRules.peticion(Clave.HERRAMIENTAS, 9, aprobar = false, motivo = "Está en reparación"),
        )
    }

    @Test
    fun `las cotizaciones no se deciden aqui, no hay peticion`() {
        assertNull(DecisionesRules.peticion(Clave.COTIZACIONES, 88, aprobar = true))
        assertNull(DecisionesRules.peticion(Clave.COTIZACIONES, 88, aprobar = false, motivo = "No"))
    }

    @Test
    fun `el cuerpo viaja como JSON exacto, con Moshi como en la app`() {
        val adaptador = moshi.adapter<Map<String, Any>>(Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java))
        assertEquals(
            """{"action":"reject","note":"Falta la factura"}""",
            adaptador.toJson(DecisionesRules.peticion(Clave.GASTOS, 1, false, "Falta la factura")!!.cuerpo),
        )
        assertEquals("""{"action":"approve"}""", adaptador.toJson(DecisionesRules.peticion(Clave.VEHICULOS, 1, true)!!.cuerpo))
        assertEquals("{}", adaptador.toJson(DecisionesRules.peticion(Clave.HERRAMIENTAS, 1, true)!!.cuerpo))
        assertEquals(
            """{"adminNotes":"Sin stock"}""",
            adaptador.toJson(DecisionesRules.peticion(Clave.HERRAMIENTAS, 1, false, "Sin stock")!!.cuerpo),
        )
    }

    @Test
    fun `las rutas de AprobacionesApi dicen lo mismo que las reglas, para que no se separen`() {
        val metodos = AprobacionesApi::class.java.declaredMethods
        val patch = metodos.first { it.name == "decidirConPatch" }.getAnnotation(PATCH::class.java)
        val post = metodos.first { it.name == "decidirConPost" }.getAnnotation(POST::class.java)
        assertNotNull(patch)
        assertNotNull(post)
        // Las dos son «la ruta entera»: el texto lo pone `DecisionesRules.peticion` y el verbo, la anotación.
        assertEquals("{ruta}", patch.value)
        assertEquals("{ruta}", post.value)
        assertEquals("me/decisiones", metodos.first { it.name == "decisiones" }.getAnnotation(GET::class.java).value)
        // Y el verbo de cada decisión es el de la anotación que la manda.
        assertEquals("PATCH", DecisionesRules.peticion(Clave.GASTOS, 1, true)!!.metodo)
        assertEquals("PATCH", DecisionesRules.peticion(Clave.VEHICULOS, 1, true)!!.metodo)
        assertEquals("POST", DecisionesRules.peticion(Clave.HERRAMIENTAS, 1, true)!!.metodo)
        assertEquals("POST", DecisionesRules.peticion(Clave.HERRAMIENTAS, 1, false, "No")!!.metodo)
    }

    // ── Motivo, sin conexion, doble toque ────────────────────────────────────

    @Test
    fun `el motivo del rechazo pide cinco letras sin contar espacios`() {
        assertFalse(DecisionesRules.motivoValido(null))
        assertFalse(DecisionesRules.motivoValido(""))
        assertFalse(DecisionesRules.motivoValido("    "))
        assertFalse(DecisionesRules.motivoValido("  no  "))
        assertFalse(DecisionesRules.motivoValido("cuat"))
        assertTrue(DecisionesRules.motivoValido("cinco"))
        assertTrue(DecisionesRules.motivoValido("  cinco  "))
        assertEquals(5, DecisionesRules.MINIMO_MOTIVO)
    }

    @Test
    fun `sin senal o con otra decision en camino los botones se apagan`() {
        assertTrue(DecisionesRules.puedeDecidir(enLinea = true, hayDecisionEnCamino = false))
        assertFalse(DecisionesRules.puedeDecidir(enLinea = false, hayDecisionEnCamino = false))
        assertFalse(DecisionesRules.puedeDecidir(enLinea = true, hayDecisionEnCamino = true))
        assertFalse(DecisionesRules.puedeDecidir(enLinea = false, hayDecisionEnCamino = true))
        assertTrue(DecisionesRules.SIN_CONEXION.contains("solo con señal"))
    }

    @Test
    fun `cuando el servidor confirma el aviso dice que paso`() {
        assertEquals("Gasto aprobado.", DecisionesRules.mensajeDecidido(Clave.GASTOS, true))
        assertEquals("Gasto rechazado. Se le avisa con tu motivo.", DecisionesRules.mensajeDecidido(Clave.GASTOS, false))
        assertEquals("Préstamo de vehículo aprobado.", DecisionesRules.mensajeDecidido(Clave.VEHICULOS, true))
        assertEquals("Herramienta aprobada.", DecisionesRules.mensajeDecidido(Clave.HERRAMIENTAS, true))
        assertEquals("Herramienta rechazada. Se le avisa con tu motivo.", DecisionesRules.mensajeDecidido(Clave.HERRAMIENTAS, false))
    }

    @Test
    fun `lo decidido sale de la lista y el grupo se va si se queda sin nada`() {
        val g = grupos()
        val sinGasto = DecisionesRules.sinElemento(g, "gastos:41")
        assertEquals(listOf(42L), sinGasto[0].elementos.map { it.id })
        assertEquals(1, sinGasto[0].cantidad)
        assertNull(sinGasto[0].importeCentavos) // la suma ya no es cierta: no se inventa
        val sinVehiculos = DecisionesRules.sinElemento(g, "vehiculos:7")
        assertEquals(listOf(Clave.GASTOS, Clave.HERRAMIENTAS, Clave.COTIZACIONES), sinVehiculos.map { it.clave })
        // El mismo id en otro módulo no se lleva por delante a otro grupo.
        assertEquals(4, DecisionesRules.sinElemento(g, "vehiculos:41").size)
        assertEquals(g, DecisionesRules.sinElemento(g, "gastos:999"))
    }

    @Test
    fun `la llave distingue el mismo id entre grupos`() {
        assertEquals("gastos:7", elemento(Clave.GASTOS, 7).llave)
        assertEquals("vehiculos:7", elemento(Clave.VEHICULOS, 7).llave)
    }

    // ── Todo lo que se aprueba (21-12-2026): la API dice con qué ruta ─────────

    /** Lo que contesta la API desde el 21-12-2026: cada grupo trae su verbo y sus rutas. */
    private val jsonNuevo = """
        {
          "cubre": ["gastos", "viaticos", "firmas"],
          "grupos": [
            {
              "clave": "viaticos", "titulo": "Viáticos por autorizar", "cantidad": 1, "importe": 1800, "accion": "Autorizar",
              "decision": {
                "aprobar": {"metodo": "PATCH", "ruta": "viatics/{id}/approve", "cuerpo": {"action": "approve"}},
                "rechazar": {"metodo": "PATCH", "ruta": "viatics/{id}/approve", "cuerpo": {"action": "reject"}, "campoMotivo": "note"}
              },
              "elementos": [{"id": 5, "titulo": "Casetas", "detalle": "Transporte", "persona": "Persona Uno", "monto": 1800, "aprobable": true}]
            },
            {
              "clave": "rhSolicitudes", "titulo": "Permisos y cambios de personal", "cantidad": 1, "accion": "Aprobar",
              "decision": {
                "aprobar": {"metodo": "POST", "ruta": "hr/expediente/solicitudes/{id}/decidir", "cuerpo": {"aprobar": true}},
                "rechazar": {"metodo": "POST", "ruta": "hr/expediente/solicitudes/{id}/decidir", "cuerpo": {"aprobar": false}, "campoMotivo": "motivo"}
              },
              "elementos": [{"id": 5, "titulo": "Vacaciones", "aprobable": true}]
            },
            {
              "clave": "bajas", "titulo": "Bajas por aprobar", "cantidad": 1, "accion": "Aprobar",
              "decision": {
                "aprobar": {"metodo": "POST", "ruta": "users/bajas/{id}/aprobar", "cuerpo": {}},
                "rechazar": {"metodo": "POST", "ruta": "users/bajas/{id}/rechazar", "cuerpo": {}, "campoMotivo": "motivo"}
              },
              "elementos": [{"id": 6, "titulo": "Baja", "aprobable": true, "confirmar": "Ya no podrá entrar a la app."}]
            },
            {
              "clave": "algoNuevo", "titulo": "Algo nuevo", "cantidad": 1, "accion": "Aceptar",
              "decision": {
                "aprobar": {"metodo": "POST", "ruta": "algo/nuevo/{id}/si", "cuerpo": {}},
                "rechazar": {"metodo": "POST", "ruta": "algo/nuevo/{id}/no", "cuerpo": {}, "campoMotivo": "motivo"}
              },
              "elementos": [{"id": 7, "titulo": "Lo nuevo", "aprobable": true}]
            },
            {
              "clave": "firmas", "titulo": "Firmas pendientes", "cantidad": 1, "accion": "Aprobar",
              "elementos": [{"id": 8, "titulo": "Cierre", "aprobable": false, "motivoNo": "Se aprueba viendo sus fotos."}]
            },
            {
              "clave": "evidencias", "titulo": "Evidencias por revisar", "cantidad": 30,
              "elementos": [{"id": 9, "titulo": "Actividad", "aprobable": false, "motivoNo": "Se aprueba viendo sus fotos."}]
            }
          ]
        }
    """.trimIndent()

    private fun nuevos() = DecisionesRules.grupos(dto(jsonNuevo))

    @Test
    fun `el viatico se autoriza y se rechaza con la ruta que manda la API`() {
        val e = nuevos()[0].elementos[0]
        assertEquals("Aprobar", DecisionesRules.textoAccion(e))
        assertEquals(DecisionesRules.Peticion("PATCH", "viatics/5/approve", mapOf("action" to "approve")), DecisionesRules.peticion(e, true))
        assertEquals(
            DecisionesRules.Peticion("PATCH", "viatics/5/approve", mapOf("action" to "reject", "note" to "Falta el destino")),
            DecisionesRules.peticion(e, false, " Falta el destino "),
        )
        assertEquals(null, DecisionesRules.resumen(nuevos()[0]))
        assertEquals("Viáticos por aprobar · Persona Uno · $1,800.00 · Transporte", DecisionesRules.lineaEnInicio(e))
        // Tres datos o más: uno por renglón.
        assertEquals(
            "Viáticos por aprobar · Persona Uno · $1,800.00\nDel 19 al 22 ene\nNadie más falta\nLe tocan 14 días",
            DecisionesRules.lineaEnInicio(e.copy(detalle = "Del 19 al 22 ene · Nadie más falta · Le tocan 14 días")),
        )
        // Con el nombre de cada dato, aunque sean dos; en la bandeja no se repite el grupo.
        val conNombre = e.copy(datos = listOf("Cuándo" to "Del 19 al 22 ene", "Motivo" to "Viaje"))
        assertEquals("Persona Uno · $1,800.00\nCuándo: Del 19 al 22 ene\nMotivo: Viaje", DecisionesRules.lineaEnInicio(conNombre, conGrupo = false))
        // Cerrada, la bandeja dice quién, cuánto y dos datos.
        val corta = DecisionesRules.lineaDeBandeja(e.copy(detalle = "Del 19 al 22 ene · Viaje · Nadie más falta"))
        assertEquals("Persona Uno · $1,800.00 · Del 19 al 22 ene · Viaje", corta)
        assertEquals("$1,800.00", corta.substring(DecisionesRules.rangoDelMonto(corta, e.montoCentavos)!!))
        // Cerrada, la fila dice el asunto en corto: el título entero se cortaba.
        assertEquals("Persona Uno · $1,800.00 · Viáticos", DecisionesRules.lineaCorta(e))
        // Sin importe, los dos primeros datos: cuándo sale y a dónde. Con uno solo no se podía decidir.
        val vehiculo = e.copy(montoCentavos = null, detalle = "27 dic 09:00 a 18:00 · Plantel Norte · Entregar equipo")
        assertEquals("Persona Uno · 27 dic 09:00 a 18:00 · Plantel Norte", DecisionesRules.lineaCorta(vehiculo))
        assertEquals("Persona Uno · Viáticos", DecisionesRules.lineaCorta(vehiculo.copy(detalle = "")))
        // La alerta va aparte y no se repite en el detalle.
        assertEquals("27 dic", DecisionesRules.sinAlerta("Ocupado: lo tiene Ana · 27 dic", "Ocupado: lo tiene Ana"))
        assertEquals("10 ene · Cita", DecisionesRules.sinAlerta("10 ene · Sin turno · Cita", "Sin turno"))
        assertEquals("", DecisionesRules.sinAlerta("Sin turno", "Sin turno"))
        assertEquals("27 dic", DecisionesRules.sinAlerta("27 dic", null))
        assertEquals("Solicitudes de RH", DecisionesRules.grupoCorto("Solicitudes de RH"))
        assertEquals("Aprobaste «Casetas».", DecisionesRules.mensajeDecidido(e, true))
        assertEquals("Rechazaste «Casetas».", DecisionesRules.mensajeDecidido(e, false))
        // El aviso dice cuál fue, también en gastos y material.
        assertEquals("Aprobaste «Casetas».", DecisionesRules.mensajeDecidido(e.copy(clave = Clave.GASTOS), true))
        assertEquals("Aprobaste «Casetas». Quedó apartado.", DecisionesRules.mensajeDecidido(e.copy(clave = Clave.MATERIALES), true))
    }

    @Test
    fun `el segundo golpe de un doble toque no deshace`() {
        assertEquals(false, DecisionesRules.yaSePuedeDeshacer(0L))
        assertEquals(false, DecisionesRules.yaSePuedeDeshacer(599L))
        assertEquals(true, DecisionesRules.yaSePuedeDeshacer(600L))
    }

    @Test
    fun `el cuerpo conserva los booleanos y la baja trae lo que hay que confirmar`() {
        val rh = nuevos()[1].elementos[0]
        assertEquals(mapOf("aprobar" to true), DecisionesRules.peticion(rh, true)!!.cuerpo)
        assertEquals(mapOf("aprobar" to false, "motivo" to "No alcanza"), DecisionesRules.peticion(rh, false, "No alcanza")!!.cuerpo)
        assertEquals("Ya no podrá entrar a la app.", nuevos()[2].elementos[0].confirmar)
        assertNull(rh.confirmar)
        // Mismo id en dos grupos: no se confunden.
        assertEquals(listOf("viaticos:5", "rhSolicitudes:5"), listOf(nuevos()[0].elementos[0].llave, rh.llave))
    }

    @Test
    fun `un tipo que esta version no conoce aparece y se decide si la API dice como`() {
        val e = nuevos()[3].elementos[0]
        assertEquals(Clave.OTRA, e.clave)
        assertEquals("algoNuevo:7", e.llave)
        assertEquals("Aceptar", DecisionesRules.textoAccion(e))
        assertEquals(Botones.DECIDIR, DecisionesRules.botones(e, emptySet()))
        assertEquals(DecisionesRules.Peticion("POST", "algo/nuevo/7/si", emptyMap()), DecisionesRules.peticion(e, true))
        assertEquals("Aceptaste «Lo nuevo».", DecisionesRules.mensajeDecidido(e, true))
    }

    @Test
    fun `una ruta que se sale de la API no se usa`() {
        for (mala in listOf("https://otro.sitio/{id}", "/viatics/{id}", "../viatics/{id}", "viatics/5/approve", "viatics/{id}?x=1", "viatics//{id}")) {
            val g = DecisionesRules.grupos(dto(jsonNuevo.replace("viatics/{id}/approve", mala)))
            assertFalse(mala, g[0].elementos[0].aprobable)
            assertNull(mala, DecisionesRules.peticion(g[0].elementos[0], true))
        }
        val otroVerbo = DecisionesRules.grupos(dto(jsonNuevo.replace("\"PATCH\"", "\"DELETE\"")))
        assertFalse(otroVerbo[0].elementos[0].aprobable)
    }

    @Test
    fun `lo que hay que ver antes se abre, y solo si la app tiene donde`() {
        val firma = nuevos()[4].elementos[0]
        val evidencia = nuevos()[5].elementos[0]
        assertEquals(Botones.REVISAR, DecisionesRules.botones(firma, setOf(Destino.FIRMAS)))
        assertEquals(Botones.NINGUNO, DecisionesRules.botones(firma, setOf(Destino.EVIDENCIA)))
        assertEquals(Botones.REVISAR, DecisionesRules.botones(evidencia, setOf(Destino.EVIDENCIA)))
        assertEquals("Revisar", DecisionesRules.textoAccion(evidencia))
        assertEquals("Se aprueba viendo sus fotos.", DecisionesRules.motivoNoSeDecide(evidencia))
        val cargo = elemento(Clave.CARGOS, aprobable = false, motivoNo = "Lee el documento.")
        assertEquals("Lee el documento.", DecisionesRules.motivoNoSeDecide(cargo))
        assertEquals(Botones.REVISAR, DecisionesRules.botones(cargo, setOf(Destino.INCIDENCIA)))
    }

    @Test
    fun `en Inicio va primero lo que se decide ahi y lo de mas dinero, y la cuenta es la de la API`() {
        assertEquals(
            listOf("viaticos:5", "rhSolicitudes:5", "bajas:6", "algoNuevo:7", "firmas:8", "evidencias:9"),
            DecisionesRules.paraInicio(nuevos()).map { it.llave },
        )
        assertEquals(35, DecisionesRules.cuantas(nuevos()))
        // El tablero de dirección ya enseña firmas y evidencias.
        val sin = setOf(Clave.FIRMAS, Clave.EVIDENCIAS)
        assertEquals(4, DecisionesRules.cuantas(nuevos(), sin))
        assertEquals(4, DecisionesRules.paraInicio(nuevos(), sin).size)
        val dinero = DecisionesRules.paraInicio(DecisionesRules.grupos(dto()))
        assertEquals(listOf("gastos:41", "vehiculos:7", "herramientas:9", "cotizaciones:88", "gastos:42"), dinero.map { it.llave })
    }

    @Test
    fun `el numero del modulo y el del Inicio es el de la API y no repite las firmas`() {
        assertEquals(35, DecisionesRules.cuenta(dto(jsonNuevo).copy(cubre = listOf("firmas", "evidencias")), firmas = 4))
        // Una API anterior no junta las firmas: se suman aparte.
        assertEquals(DecisionesRules.total(DecisionesRules.paraBandeja(nuevos())) + 4, DecisionesRules.cuenta(dto(jsonNuevo).copy(cubre = null), firmas = 4))
        assertEquals(4, DecisionesRules.cuenta(null, firmas = 4))
        assertNull(DecisionesRules.cuenta(null, firmas = null))
    }

    @Test
    fun `la bandeja no repite lo que ya tiene su seccion ni cuenta dos veces los viaticos`() {
        assertEquals(listOf(Clave.VIATICOS, Clave.RH_SOLICITUDES, Clave.BAJAS, Clave.OTRA), DecisionesRules.paraBandeja(nuevos()).map { it.clave })
        assertTrue(DecisionesRules.cubreViaticos(dto(jsonNuevo)))
        assertFalse(DecisionesRules.cubreViaticos(dto()))
        assertFalse(DecisionesRules.cubreViaticos(null))
    }

    @Test
    fun `la firma de un gasto que ya sale en Gastos no se repite`() {
        fun firma(id: Long, tipo: String, entidad: Long) =
            AprobacionPendienteDto(id = id, instance = WfInstanciaDto(id = id, entityType = tipo, entityId = entidad))
        val firmas = listOf(firma(1, "EXPENSE", 41), firma(2, "EXPENSE", 99), firma(3, "PURCHASE_ORDER", 41))
        assertEquals(listOf(2L, 3L), DecisionesRules.sinRepetir(firmas, grupos()).map { it.id })
        assertEquals(3, DecisionesRules.sinRepetir(firmas, emptyList()).size)
    }

    @Test
    fun `lo que ya estaba decidido se dice con las palabras del servidor`() {
        assertEquals("Ya lo había autorizado Luis.", DecisionesRules.avisoDelServidor("""{"id":8,"avisoDecision":"Ya lo había autorizado Luis."}"""))
        listOf("""{"id":8}""", """{"avisoDecision":""}""", "[]", "", "<html>").forEach { assertEquals(null, DecisionesRules.avisoDelServidor(it)) }
    }

    @Test
    fun `una fecha no se parte en dos renglones`() {
        val pegado = "\u00A0"
        assertEquals("dom${pegado}27${pegado}dic, de 09:00 a 18:30", DecisionesRules.sinPartirFechas("dom 27 dic, de 09:00 a 18:30"))
        assertEquals("28${pegado}dic${pegado}22:42 · Llevar cable", DecisionesRules.sinPartirFechas("28 dic 22:42 · Llevar cable"))
        assertEquals("hoy, de 09:00 a 18:30", DecisionesRules.sinPartirFechas("hoy, de 09:00 a 18:30"))
    }

    @Test
    fun `en el panel ancho la foto va junto a los datos y cabe entera`() {
        assertTrue(DecisionesRules.fotoAlLado(conComprobante = true, enPanel = true, anchoDp = 851))
        assertFalse(DecisionesRules.fotoAlLado(conComprobante = true, enPanel = false, anchoDp = 851))
        assertFalse(DecisionesRules.fotoAlLado(conComprobante = true, enPanel = true, anchoDp = 420))
        assertFalse(DecisionesRules.fotoAlLado(conComprobante = false, enPanel = true, anchoDp = 851))
        assertEquals(370, DecisionesRules.altoDeFotoAlLado(800))
        assertEquals(200, DecisionesRules.altoDeFotoAlLado(600))
        assertEquals(440, DecisionesRules.altoDeFotoAlLado(1200))
    }
}
