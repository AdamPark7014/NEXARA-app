package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto

/**
 * Dock inferior y lista de pasos del detalle de actividad (rediseño v2).
 *
 * Decide QUÉ dice el botón grande al alcance del pulgar y cómo va cada paso de
 * evidencia (hecho · actual · pendiente). No captura nada: la cámara, el PDF y
 * el formulario siguen viviendo en `EvidenceCaptureFlow`; el dock solo lleva ahí
 * o, cuando ese flujo está en pantalla, repite su botón.
 *
 * Sin Android: se prueba en la JVM (`ActivityDockRulesTest`).
 */
object ActivityDockRules {

    enum class Kind {
        /** `me/activities/:id/iniciar`: marca la hora real y abre Evidencias. */
        INICIAR,

        /** `me/activities/:id/reanudar`. */
        REANUDAR,

        /** Abre la pestaña Evidencias en el paso actual. */
        EVIDENCIAS,

        /** Enviada o aprobada: solo consultar. */
        VER,
    }

    data class Dock(
        val kind: Kind,
        val label: String,
        /** Una línea bajo el dock: qué falta o qué pasa al tocar. */
        val hint: String?,
        /** Se ofrece «Pausar» como secundaria. */
        val pausable: Boolean,
    )

    enum class PasoEstado { HECHO, ACTUAL, PENDIENTE }

    data class Paso(
        val step: String,
        val label: String,
        val estado: PasoEstado,
        val detalle: String,
    )

    /**
     * Acción principal del dock en las pestañas Detalle e Historial. En Evidencias
     * la manda el propio flujo de captura. `null` = sin dock (cerrada, o quien
     * mira no ejecuta ni puede iniciar).
     */
    fun principal(
        puedeIniciar: Boolean,
        sesion: SesionActividad?,
        despachador: Boolean,
        estatus: String?,
        captura: Boolean,
        flow: EvidenceFlowDto?,
        coreKind: String?,
        fotosRequeridas: Int,
    ): Dock? {
        if (SesionActividadRules.cerrada(estatus)) return null
        if (puedeIniciar) {
            return Dock(Kind.INICIAR, ActivitySemaforo.ACCION_INICIAR, "Queda registrada tu hora real de inicio.", pausable = false)
        }
        if (sesion != null && SesionActividadRules.puedeReanudar(sesion, despachador, estatus)) {
            return Dock(
                Kind.REANUDAR,
                "Reanudar actividad",
                SesionActividadRules.textoPausa(sesion, propia = true) ?: "Tu reloj vuelve a correr.",
                pausable = false,
            )
        }
        if (!captura) return null
        val pausable = sesion != null && !despachador && SesionActividadRules.puedePausar(sesion, estatus)
        val step = flow?.status ?: CoreActivityRules.STEP_ENTRY
        val reviewStatus = flow?.reviewStatus
        // Sin el avance a la mano manda el estatus: «En revisión» con «Tomar foto de entrada» pedía rehacer lo entregado.
        if (CoreActivityRules.isEvidenceLocked(step, reviewStatus) || (flow == null && enRevision(estatus))) {
            return Dock(
                Kind.VER,
                "Ver evidencias",
                if (reviewStatus == "APPROVED") "Tu evidencia fue aprobada." else "Enviada: tu superior la aprueba o te la devuelve.",
                pausable = false,
            )
        }
        val correccion = reviewStatus == "REJECTED"
        val steps = CoreActivityRules.evidenceStepsForKind(coreKind)
        val campos = CoreActivityRules.camposOrdenados(flow?.campos)
        val porCampos = campos.isNotEmpty()
        val fotos = flow?.evidencePhotos.orEmpty().size
        val faltan = (fotosRequeridas - fotos).coerceAtLeast(0)
        val comercial = CoreActivityRules.esComercial(coreKind)
        // De escritorio no se pide foto de entrada ni de salida, y la evidencia puede ser un archivo.
        val escritorio = flow?.deEscritorio == true && !porCampos
        val conEvidencia = fotos + (flow?.archivos ?: 0) > 0
        val label = when (step) {
            CoreActivityRules.STEP_ENTRY -> if (escritorio && !correccion) "Continuar" else if (comercial) "Tomar foto de inicio" else "Tomar foto de entrada"
            CoreActivityRules.STEP_PHOTOS -> when {
                porCampos -> "Fotos por campo"
                escritorio -> if (conEvidencia) "Continuar" else "Adjuntar evidencia"
                faltan > 0 -> "Tomar fotos\n$fotos de $fotosRequeridas"
                else -> "Enviar fotos\n$fotos de $fotosRequeridas"
            }
            CoreActivityRules.STEP_PDF -> "Cargar hoja de servicio"
            CoreActivityRules.STEP_DATA -> "Llenar formulario"
            CoreActivityRules.STEP_EXIT -> if (escritorio && !correccion) "Terminar" else if (comercial) "Tomar foto de conclusión" else "Tomar foto de salida"
            else -> "Continuar evidencias"
        }
        val numero = steps.indexOf(step) + 1
        val hint = when (step) {
            CoreActivityRules.STEP_PHOTOS -> when {
                porCampos -> CoreActivityRules.camposBloqueoSalida(campos)
                    ?: "Ya documentaste todos los campos: sigue al siguiente paso."
                escritorio -> if (conEvidencia) "Ya está tu evidencia: sigue al siguiente paso." else "Un archivo de lo que hiciste o una foto."
                faltan > 0 -> if (faltan == 1) "Falta 1 foto para seguir." else "Faltan $faltan fotos para seguir."
                else -> "Ya tienes las fotos: envíalas para seguir."
            }
            CoreActivityRules.STEP_EXIT ->
                if (escritorio && !correccion) "Con esto mandas la actividad a revisión. No hace falta foto."
                else "Con la foto de salida mandas la actividad a revisión."
            else -> if (numero > 0) "Paso $numero de ${steps.size}" else null
        }
        return Dock(Kind.EVIDENCIAS, if (correccion) "Corregir · $label" else label, hint, pausable)
    }

    private fun enRevision(estatus: String?): Boolean = estatus.orEmpty().contains("validar", ignoreCase = true)

    /**
     * Pasos de evidencia para la lista del detalle. `null` flujo = nada
     * empezado: todo pendiente salvo el primero, que es el actual.
     */
    fun pasos(
        flow: EvidenceFlowDto?,
        coreKind: String?,
        fotosRequeridas: Int,
        /** Lo que ya dice el detalle: antes de iniciar no hay flujo y se prometían «Fotos en sitio» a trabajo de oficina. */
        deEscritorio: Boolean = false,
        estatus: String? = null,
    ): List<Paso> {
        val steps = CoreActivityRules.evidenceStepsForKind(coreKind)
        val current = flow?.status ?: CoreActivityRules.STEP_ENTRY
        val locked = CoreActivityRules.isEvidenceLocked(current, flow?.reviewStatus) || (flow == null && enRevision(estatus))
        val rejected = CoreActivityRules.rejectedStepsList(flow?.rejectedSteps, flow?.rejectedStep)
        val campos = CoreActivityRules.camposOrdenados(flow?.campos)
        val fotos = flow?.evidencePhotos.orEmpty().size
        val escritorio = (flow?.deEscritorio ?: deEscritorio) && campos.isEmpty()
        return steps.map { s ->
            val done = when (s) {
                CoreActivityRules.STEP_ENTRY -> CoreActivityRules.pasoDeFotoHecho(flow?.entryPhotoUrl, flow?.entryPhotoUploadedAt)
                CoreActivityRules.STEP_PHOTOS -> !flow?.evidencePhotos.isNullOrEmpty() || (campos.isNotEmpty() && CoreActivityRules.camposListos(campos))
                CoreActivityRules.STEP_PDF -> !flow?.serviceSheetPdfUrl.isNullOrBlank()
                CoreActivityRules.STEP_DATA -> flow?.serviceSheetData != null
                else -> CoreActivityRules.pasoDeFotoHecho(flow?.exitPhotoUrl, flow?.exitPhotoUploadedAt)
            }
            val estado = when {
                locked -> PasoEstado.HECHO
                s in rejected && flow?.reviewStatus == "REJECTED" && s == current -> PasoEstado.ACTUAL
                s == current -> PasoEstado.ACTUAL
                done -> PasoEstado.HECHO
                else -> PasoEstado.PENDIENTE
            }
            val detalle = when {
                locked && s == CoreActivityRules.STEP_EXIT -> "Enviada a revisión"
                estado == PasoEstado.HECHO && s == CoreActivityRules.STEP_PHOTOS ->
                    if (campos.isNotEmpty()) "Campos completos" else if (escritorio || flow == null) "Listo" else "$fotos foto${if (fotos == 1) "" else "s"}"
                estado == PasoEstado.HECHO -> "Listo"
                s in rejected && flow?.reviewStatus == "REJECTED" -> "Por corregir"
                estado == PasoEstado.ACTUAL && s == CoreActivityRules.STEP_PHOTOS ->
                    if (campos.isNotEmpty()) CoreActivityRules.camposResumen(campos)
                    else if (escritorio) "Sigue"
                    else "$fotos de $fotosRequeridas fotos"
                estado == PasoEstado.ACTUAL -> "Sigue"
                else -> "Pendiente"
            }
            Paso(step = s, label = CoreActivityRules.stepLabel(s, coreKind, escritorio), estado = estado, detalle = detalle)
        }
    }

    /**
     * La hace una sola persona, es quien mira y sigue abierta: «Evidencias del equipo» repetiría sus propios pasos.
     * Al mandarla a revisión sí sale, con lo que entregó y lo que le contesten.
     */
    fun laHaceSolo(activity: ActivityDto, miId: Long?): Boolean {
        val activos = activity.assignees.orEmpty().filter { it.retiradoAt.isNullOrBlank() }
        return miId != null && activos.size == 1 && activos.first().user?.id == miId &&
            Regex("^(pendiente|en proceso)", RegexOption.IGNORE_CASE).containsMatchIn(activity.estatus.trim())
    }

    /** «3 de 5» para el encabezado de la lista de pasos. */
    fun hechos(pasos: List<Paso>): Int = pasos.count { it.estado == PasoEstado.HECHO }

    /** Fotos de campo pendientes, para el aviso del dock. */
    fun camposFaltantes(campos: List<EvidenceCampoDto>?): Int = CoreActivityRules.camposFaltantes(campos)
}
