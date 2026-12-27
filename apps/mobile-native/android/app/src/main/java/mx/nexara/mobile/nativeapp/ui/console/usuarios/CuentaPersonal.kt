package mx.nexara.mobile.nativeapp.ui.console.usuarios

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ContextoPersonalDto
import mx.nexara.mobile.nativeapp.data.api.EmpleadoRefDto
import mx.nexara.mobile.nativeapp.data.api.PerfilActualBody
import mx.nexara.mobile.nativeapp.data.api.PersonaCreadaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaDeEquipoDto
import mx.nexara.mobile.nativeapp.data.api.SolicitarBajaBody
import mx.nexara.mobile.nativeapp.data.api.TipoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFoto
import mx.nexara.mobile.nativeapp.ui.console.perfil.rememberPerfilFotoAcciones
import mx.nexara.mobile.nativeapp.ui.console.util.copiarAlPortapapeles
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaInterruptor

/** Lo que una hoja está guardando y por qué no se pudo; lo escrito se queda para reintentar. */
internal class Envio(private val alcance: CoroutineScope) {
    var ocupado by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)

    fun enviar(falla: String, bloque: suspend () -> Unit) {
        if (ocupado) return
        ocupado = true
        error = null
        alcance.launch {
            try {
                bloque()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage(falla)
            } finally {
                ocupado = false
            }
        }
    }
}

@Composable
internal fun recordarEnvio(): Envio {
    val alcance = rememberCoroutineScope()
    return remember { Envio(alcance) }
}

/**
 * Dar de alta a alguien, o editar a quien ya está (`persona`). El formulario completo (tipo, área, jefe y número) es de
 * dirección y RH; quien solo da de alta a su gente escribe lo básico y la persona queda a su cargo.
 */
@Composable
internal fun HojaPersona(
    repo: PersonalRepository,
    contexto: ContextoPersonalDto,
    persona: PersonaDeEquipoDto?,
    onCerrar: () -> Unit,
    onGuardada: () -> Unit,
) {
    val context = LocalContext.current
    val alcance = rememberCoroutineScope()
    val envio = recordarEnvio()
    val alta = persona == null
    val completo = contexto.formulario == "completo"
    val tipos = contexto.tipos.orEmpty()
    val clave = persona?.id ?: 0L
    var nombre by rememberSaveable(clave) { mutableStateOf(persona?.nombre.orEmpty()) }
    var correo by rememberSaveable(clave) { mutableStateOf("") }
    var telefono by rememberSaveable(clave) { mutableStateOf(persona?.telefono.orEmpty()) }
    var rol by rememberSaveable(clave) { mutableStateOf(persona?.roleKey ?: tipos.singleOrNull()?.roleKey) }
    var area by rememberSaveable(clave) { mutableStateOf(persona?.departmentId) }
    var jefe by rememberSaveable(clave) { mutableStateOf(persona?.managerId) }
    var puesto by rememberSaveable(clave) { mutableStateOf("") }
    var ocultas by rememberSaveable(clave) { mutableStateOf(persona?.ocultas.orEmpty()) }
    var numero by rememberSaveable(clave) { mutableStateOf(persona?.employeeNumber.orEmpty()) }
    // La contraseña no se guarda con el estado de la pantalla: si Android la recrea, se propone otra.
    var contrasena by remember(clave) { mutableStateOf(PersonalRules.generarContrasena()) }
    var foto by remember(clave) { mutableStateOf<ByteArray?>(null) }
    var creada by remember(clave) { mutableStateOf<PersonaCreadaDto?>(null) }

    val fotos = rememberPerfilFotoAcciones(
        onFoto = { uri ->
            alcance.launch {
                envio.error = null
                runCatching { withContext(Dispatchers.IO) { PerfilFoto.prepararJpeg(context, uri) } }
                    .onSuccess { foto = it }
                    .onFailure { envio.error = (it as? PerfilFoto.FotoIlegible)?.message ?: "No se pudo leer esa foto." }
            }
        },
        onDenegado = { envio.error = "Sin permiso de cámara. Actívalo en Ajustes o elige una foto." },
    )

    val partes = contexto.partes.orEmpty()
    val ia = if (alta && completo && partes.isNotEmpty()) recordarPerfilConIa() else null

    creada?.let { lista ->
        val cerrar = { creada = null; onGuardada() }
        NxSheet(
            onDismiss = cerrar,
            titulo = "Cuenta creada",
            // La contraseña no se vuelve a ver: solo se cierra con «Listo».
            protegida = true,
            etiquetaAccion = "Copiar correo y contraseña",
            onAccion = { copiarAlPortapapeles(context, "Acceso", "Usuario: ${lista.email.orEmpty()}\nContraseña: $contrasena") },
            etiquetaCancelar = "Listo",
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("${lista.nombre.orEmpty()} ya puede entrar.", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                SelectionContainer {
                    Column {
                        Text(lista.email.orEmpty(), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                        Text(
                            contrasena,
                            style = MaterialTheme.typography.titleLarge.copy(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                    }
                }
                Text(
                    "Entrégasela en privado. Es la única vez que se muestra: no se puede volver a ver.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
        }
        return
    }

    val falta = PersonalRules.faltaPersona(
        nombre = nombre,
        correo = if (alta) correo else null,
        telefono = telefono,
        telefonoObligatorio = alta && contexto.telefonoObligatorio == true,
        rol = rol,
        contrasena = if (alta) contrasena else null,
    )
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (alta) "Dar de alta" else "Editar a ${persona?.nombre.orEmpty()}",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = if (alta) "Crear cuenta" else "Guardar",
        accionHabilitada = falta == null && ia?.ocupada != true,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (ia?.ocupada == true) "Espera a que se llene el formulario" else falta,
        onAccion = {
            envio.enviar(if (alta) "No se pudo dar de alta" else "No se pudo guardar") {
                val datos = mapOf(
                    "nombre" to nombre,
                    "telefono" to telefono,
                    "email" to correo.takeIf { alta },
                    "roleKey" to rol.takeIf { alta || completo },
                    "departmentId" to area?.toString().takeIf { completo },
                    "managerId" to jefe?.toString().takeIf { completo },
                    "employeeNumber" to numero.takeIf { completo },
                    "puesto" to puesto.takeIf { alta && completo },
                    "ocultas" to PersonalRules.ocultasParaApi(PersonalRules.soloDelTipo(tipos, rol, ocultas))
                        .takeIf { completo && partes.isNotEmpty() && (alta || ocultas.toSet() != persona?.ocultas.orEmpty().toSet()) },
                )
                if (persona == null) {
                    creada = repo.alta(datos, contrasena, foto)
                } else {
                    repo.editar(persona.id, datos, foto)
                    onGuardada()
                }
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            if (ia != null) {
                PerfilConIa(
                    ia = ia,
                    actual = rol?.let { PerfilActualBody(it, puesto.trim(), area, jefe, PersonalRules.soloDelTipo(tipos, it, ocultas)) },
                    onPerfil = { p ->
                        // Lo ya escrito a mano (nombre, correo, teléfono) solo cambia si la frase lo dice.
                        rol = p.roleKey
                        puesto = p.puesto.orEmpty()
                        ocultas = PersonalRules.soloDelTipo(tipos, p.roleKey, p.ocultas.orEmpty())
                        area = p.departmentId
                        jefe = p.managerId
                        p.nombre?.let { nombre = it }
                        p.email?.let { correo = it }
                        p.telefono?.let { telefono = it }
                    },
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                val elegida = remember(foto) { foto?.let { runCatching { android.graphics.BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() } }
                if (elegida != null) {
                    androidx.compose.foundation.Image(
                        bitmap = elegida.asImageBitmap(),
                        contentDescription = "Foto elegida",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(64.dp).clip(CircleShape),
                    )
                } else {
                    NxAvatar(nombre = nombre.ifBlank { null }, fotoUrl = persona?.avatarUrl, lado = 64.dp)
                }
                Column {
                    TextButton(onClick = fotos.tomarFoto) { Text("Tomar foto") }
                    TextButton(onClick = fotos.elegirDeGaleria) { Text("Elegir foto") }
                }
            }
            NxFormTextField(value = nombre, onValueChange = { nombre = it }, label = "Nombre completo")
            if (alta) NxFormTextField(value = correo, onValueChange = { correo = it }, label = "Correo", keyboardType = KeyboardType.Email)
            NxFormTextField(value = telefono, onValueChange = { telefono = it }, label = "Teléfono", keyboardType = KeyboardType.Phone)
            if (completo || (alta && tipos.size > 1)) {
                PickerField<TipoPersonaDto>(
                    label = "Tipo de usuario",
                    value = tipos.firstOrNull { it.roleKey == rol }?.etiqueta,
                    placeholder = if (alta) "Elige el tipo" else "Sin cambio",
                    options = tipos,
                    optionText = { it.etiqueta },
                    onPick = {
                        it?.let { t ->
                            rol = t.roleKey
                            ocultas = PersonalRules.soloDelTipo(tipos, t.roleKey, ocultas)
                        }
                    },
                    allowClear = false,
                )
            }
            if (completo) {
                if (alta) NxFormTextField(value = puesto, onValueChange = { puesto = it.take(120) }, label = "Puesto (opcional)")
                QueVe(partes, PersonalRules.partesDe(tipos, rol), ocultas) { ocultas = it }
                ElegirRef("Área", contexto.departamentos.orEmpty(), area, if (alta) "La del tipo de usuario" else "Sin cambio") { area = it }
                ElegirRef("Jefe directo", contexto.jefes.orEmpty().filter { it.id != persona?.id }, jefe, if (alta) "Tú" else "Sin cambio") { jefe = it }
                NxFormTextField(value = numero, onValueChange = { numero = it }, label = "Número de empleado (opcional)")
            }
            if (alta) {
                NxFormTextField(value = contrasena, onValueChange = { contrasena = it.trim() }, label = "Contraseña", keyboardType = KeyboardType.Password)
                TextButton(onClick = { contrasena = PersonalRules.generarContrasena() }) { Text("Generar otra") }
                if (!completo) Text("La persona queda a tu cargo.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
    }
}

@Composable
private fun ElegirRef(etiqueta: String, opciones: List<EmpleadoRefDto>, elegida: Long?, vacio: String, onElegir: (Long) -> Unit) = PickerField(
    label = etiqueta,
    value = opciones.firstOrNull { it.id == elegida }?.nombre,
    placeholder = vacio,
    options = opciones,
    optionText = { it.nombre.orEmpty() },
    onPick = { it?.let { o -> onElegir(o.id) } },
    allowClear = false,
)

/** RH pide la baja y dirección la aprueba en Aprobaciones; si ya la autorizó, se aplica al momento y queda por confirmar. */
@Composable
internal fun HojaBaja(repo: PersonalRepository, userId: Long, nombre: String, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var motivo by rememberSaveable { mutableStateOf("RENUNCIA") }
    var fecha by rememberSaveable { mutableStateOf(NxFormat.hoyMexico().toString()) }
    var comentario by rememberSaveable { mutableStateOf("") }
    var autorizada by rememberSaveable { mutableStateOf(false) }
    var justificacion by rememberSaveable { mutableStateOf("") }
    val falta = PersonalRules.faltaBaja(autorizada, justificacion)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Dar de baja a $nombre",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = if (autorizada) "Aplicar la baja" else "Enviar a dirección",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo solicitar la baja") {
                repo.api.solicitarBaja(
                    SolicitarBajaBody(
                        userId = userId,
                        motivo = motivo,
                        fechaBaja = fecha,
                        comentario = comentario.trim().ifEmpty { null },
                        yaAutorizadoPorDireccion = true.takeIf { autorizada },
                        justificacion = justificacion.trim().takeIf { autorizada },
                    ),
                ).close()
                onHecho(if (autorizada) "Baja aplicada. Dirección la confirma." else "Baja enviada a dirección.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            Text(
                if (autorizada) "La cuenta se cierra al momento." else "La cuenta sigue activa hasta que dirección la apruebe.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            PickerField(
                label = "Motivo",
                value = PersonalRules.etiqueta(PersonalRules.BAJAS, motivo),
                placeholder = "Elige",
                options = PersonalRules.BAJAS,
                optionText = { it.second },
                onPick = { it?.let { m -> motivo = m.first } },
                allowClear = false,
            )
            DatePickerField(label = "Fecha de baja", value = fecha, onValueChange = { fecha = it })
            NxFormTextField(value = comentario, onValueChange = { comentario = it }, label = "Comentario (opcional)", singleLine = false, minLines = 2)
            NxFilaInterruptor("Dirección ya la autorizó", autorizada, { autorizada = it })
            if (autorizada) {
                NxFormTextField(value = justificacion, onValueChange = { justificacion = it }, label = "Quién la autorizó y cuándo", singleLine = false, minLines = 2)
            }
        }
    }
}

/** Qué puede hacer quien mira la ficha de esta cuenta. */
internal data class PermisosDeCuenta(
    val editar: PersonaDeEquipoDto? = null,
    /** Activar o desactivar al momento: dirección. */
    val activar: Boolean = false,
    /** Pedir la baja: RH. */
    val baja: Boolean = false,
    val bajaPendiente: Boolean = false,
    /** Desbloquear, cerrar sesiones y quitar dos pasos: dirección. */
    val seguridad: Boolean = false,
    /** Abrir el expediente laboral: RH y dirección. */
    val expediente: Boolean = false,
)

private enum class Pregunta { DESACTIVAR, SESIONES, DOS_PASOS }

/** Los botones de la ficha. Cada cambio delicado pregunta antes y dice qué pasa después. */
@Composable
internal fun AccionesDeCuenta(
    repo: PersonalRepository,
    contexto: ContextoPersonalDto?,
    userId: Long,
    nombre: String,
    activa: Boolean,
    bloqueada: Boolean,
    dosPasos: Boolean,
    sesiones: Int,
    permisos: PermisosDeCuenta,
    onCambio: (String) -> Unit,
) {
    val envio = recordarEnvio()
    var pregunta by remember { mutableStateOf<Pregunta?>(null) }
    var editando by remember { mutableStateOf(false) }
    var baja by remember { mutableStateOf(false) }
    var expediente by rememberSaveable { mutableStateOf(false) }
    // Cotizaciones abiertas de quien se va: se elige a quién pasan antes de cerrar la cuenta.
    var abiertas by remember { mutableStateOf(0) }
    var heredero by remember { mutableStateOf<EmpleadoRefDto?>(null) }
    val ancho = Modifier.fillMaxWidth()

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        envio.error?.let { NxErrorBlock(it) }
        if (permisos.seguridad && bloqueada) {
            NxSecondaryButton(text = "Desbloquear la cuenta", loading = envio.ocupado, modifier = ancho, onClick = {
                envio.enviar("No se pudo desbloquear") {
                    repo.api.desbloquear(userId).close()
                    onCambio("Cuenta desbloqueada.")
                }
            })
        }
        if (permisos.expediente) NxSecondaryButton(text = "Expediente laboral", enabled = !envio.ocupado, modifier = ancho, onClick = { expediente = true })
        if (permisos.editar != null) NxSecondaryButton(text = "Editar", enabled = !envio.ocupado, modifier = ancho, onClick = { editando = true })
        if (permisos.seguridad && sesiones > 0) {
            NxSecondaryButton(text = "Cerrar sus sesiones", enabled = !envio.ocupado, modifier = ancho, onClick = { pregunta = Pregunta.SESIONES })
        }
        if (permisos.seguridad && dosPasos) {
            NxSecondaryButton(text = "Quitar la verificación en dos pasos", enabled = !envio.ocupado, modifier = ancho, onClick = { pregunta = Pregunta.DOS_PASOS })
        }
        if (permisos.bajaPendiente) {
            Text("Baja pendiente de que dirección la apruebe.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        } else if (permisos.baja && activa) {
            NxSecondaryButton(text = "Solicitar baja", enabled = !envio.ocupado, contentColor = NxColors.DangerText, modifier = ancho, onClick = { baja = true })
        }
        if (permisos.activar && !activa) {
            NxSecondaryButton(text = "Reactivar la cuenta", loading = envio.ocupado, modifier = ancho, onClick = {
                envio.enviar("No se pudo reactivar") {
                    repo.activo(userId, true)
                    onCambio("Cuenta reactivada.")
                }
            })
        } else if (permisos.activar) {
            NxSecondaryButton(text = "Desactivar la cuenta", enabled = !envio.ocupado, contentColor = NxColors.DangerText, modifier = ancho, onClick = {
                envio.enviar("No se pudo abrir") {
                    abiertas = repo.cotizacionesAbiertas(userId)
                    heredero = null
                    pregunta = Pregunta.DESACTIVAR
                }
            })
        }
    }

    pregunta?.let { que ->
        val conCotizaciones = que == Pregunta.DESACTIVAR && abiertas > 0
        AlertDialog(
            onDismissRequest = { pregunta = null },
            title = {
                Text(
                    when (que) {
                        Pregunta.DESACTIVAR -> "¿Desactivar a $nombre?"
                        Pregunta.SESIONES -> "¿Cerrar sus sesiones?"
                        Pregunta.DOS_PASOS -> "¿Quitar los dos pasos?"
                    },
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        when (que) {
                            Pregunta.DESACTIVAR -> "Ya no podrá entrar ni recibir trabajo. Su historial se conserva y la puedes reactivar."
                            Pregunta.SESIONES -> "$nombre tendrá que volver a entrar en todos sus dispositivos."
                            Pregunta.DOS_PASOS -> "$nombre entrará solo con su contraseña y se cierran sus sesiones. Úsalo si perdió o cambió su celular."
                        },
                    )
                    if (conCotizaciones) {
                        Text(if (abiertas == 1) "Tiene 1 cotización abierta. ¿A quién pasa?" else "Tiene $abiertas cotizaciones abiertas. ¿A quién pasan?")
                        ElegirRef("Persona", contexto?.jefes.orEmpty().filter { it.id != userId }, heredero?.id, "Elige a la persona") { id ->
                            heredero = contexto?.jefes.orEmpty().firstOrNull { it.id == id }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !conCotizaciones || heredero != null,
                    onClick = {
                        pregunta = null
                        envio.enviar("No se pudo completar") {
                            when (que) {
                                Pregunta.DESACTIVAR -> {
                                    heredero?.takeIf { conCotizaciones }?.let { repo.pasarCotizaciones(userId, it.id) }
                                    repo.activo(userId, false)
                                    onCambio("Cuenta desactivada.")
                                }
                                Pregunta.SESIONES -> {
                                    repo.api.cerrarSesiones(userId).close()
                                    onCambio("Se cerraron sus sesiones.")
                                }
                                Pregunta.DOS_PASOS -> {
                                    repo.api.quitarDosPasos(userId).close()
                                    onCambio("Se quitó la verificación en dos pasos.")
                                }
                            }
                        }
                    },
                ) {
                    Text(
                        when (que) {
                            Pregunta.DESACTIVAR -> "Desactivar"
                            Pregunta.SESIONES -> "Cerrar sesiones"
                            Pregunta.DOS_PASOS -> "Quitar"
                        },
                        color = NxColors.DangerText,
                    )
                }
            },
            dismissButton = { TextButton(onClick = { pregunta = null }) { Text("Volver") } },
        )
    }
    if (editando && contexto != null) {
        HojaPersona(repo, contexto, permisos.editar, onCerrar = { editando = false }) {
            editando = false
            onCambio("Cambios guardados.")
        }
    }
    if (expediente) HojaExpediente(repo, userId, nombre, onCerrar = { expediente = false })
    if (baja) {
        HojaBaja(repo, userId, nombre, onCerrar = { baja = false }) {
            baja = false
            onCambio(it)
        }
    }
}
