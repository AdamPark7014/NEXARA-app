package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.mapSaver

/**
 * Lo escrito en el alta de actividad sobrevive a que Android mate la app en segundo plano (el técnico contesta una llamada a la mitad del
 * formulario y al volver estaba vacío). El estado entero ([CoreActivityKinds.FormState]) se guarda campo por campo; sin esto quedaba solo
 * en memoria. Reglas puras, probadas en la JVM (`ActivityFormSaverTest`).
 */
object ActivityFormSaver {
    private const val TITULO = "titulo"
    private const val INDICACIONES = "indicaciones"
    private const val PRIORIDAD = "prioridad"
    private const val RESPONSABLE = "responsableId"
    private const val T_ESTIMADO = "tiempoEstimadoMin"
    private const val T_MAXIMO = "tiempoMaximoMin"
    private const val FECHA = "fecha"
    private const val HORA = "hora"
    private const val HORA_COMPROMISO = "horaCompromiso"
    private const val COMPLEJIDAD = "complejidad"
    private const val COMPLEJIDAD_SUGERIDA = "complejidadSugerida"
    private const val CLIENTE = "clientId"
    private const val PROYECTO = "projectId"
    private const val TICKET_TYPE = "ticketType"
    private const val TICKET_TYPE_CUSTOM = "ticketTypeCustom"
    private const val WORK_TYPE = "workType"
    private const val PROJECT_MODE = "projectMode"
    private const val FOTOS = "evidencePhotoRequired"
    private const val CORE_KIND = "coreKind"
    private const val CARGO = "assignmentCharge"
    private const val TIPO_CLAVE = "tipoClave"
    private const val SUC_NOMBRE = "branchName"
    private const val SUC_NUMERO = "branchNumber"
    private const val SUC_CIUDAD = "branchCity"
    private const val SUC_ESTADO = "branchState"
    private const val SUC_DIRECCION = "branchAddress"
    private const val COTIZACION = "cotizacionId"

    /** Cuántos campos guarda: la prueba lo compara con los del formulario para que uno nuevo no se quede fuera sin que nadie lo note. */
    const val CAMPOS_GUARDADOS = 27

    private fun Any?.texto(): String? = this as? String
    private fun Any?.largo(): Long? = (this as? Number)?.toLong()

    val saver: Saver<CoreActivityKinds.FormState, Any> = mapSaver(
        save = { f ->
            buildMap<String, Any?> {
                put(TITULO, f.titulo); put(INDICACIONES, f.indicaciones); put(PRIORIDAD, f.prioridad)
                put(RESPONSABLE, f.responsableId); put(T_ESTIMADO, f.tiempoEstimadoMin); put(T_MAXIMO, f.tiempoMaximoMin)
                put(FECHA, f.fecha); put(HORA, f.hora); put(HORA_COMPROMISO, f.horaCompromiso)
                put(COMPLEJIDAD, f.complejidad); put(COMPLEJIDAD_SUGERIDA, f.complejidadSugerida)
                put(CLIENTE, f.clientId); put(PROYECTO, f.projectId)
                put(TICKET_TYPE, f.ticketType); put(TICKET_TYPE_CUSTOM, f.ticketTypeCustom); put(WORK_TYPE, f.workType)
                put(PROJECT_MODE, f.projectMode); put(FOTOS, f.evidencePhotoRequired)
                put(CORE_KIND, f.coreKind); put(CARGO, f.assignmentCharge); put(TIPO_CLAVE, f.tipoClave)
                put(SUC_NOMBRE, f.branchName); put(SUC_NUMERO, f.branchNumber); put(SUC_CIUDAD, f.branchCity)
                put(SUC_ESTADO, f.branchState); put(SUC_DIRECCION, f.branchAddress); put(COTIZACION, f.cotizacionId)
            }
        },
        restore = { m ->
            val base = CoreActivityKinds.FormState()
            CoreActivityKinds.FormState(
                titulo = m[TITULO].texto() ?: base.titulo,
                indicaciones = m[INDICACIONES].texto() ?: base.indicaciones,
                prioridad = m[PRIORIDAD].texto() ?: base.prioridad,
                responsableId = m[RESPONSABLE].largo(),
                tiempoEstimadoMin = m[T_ESTIMADO].texto() ?: base.tiempoEstimadoMin,
                tiempoMaximoMin = m[T_MAXIMO].texto() ?: base.tiempoMaximoMin,
                fecha = m[FECHA].texto() ?: base.fecha,
                hora = m[HORA].texto() ?: base.hora,
                horaCompromiso = m[HORA_COMPROMISO].texto() ?: base.horaCompromiso,
                complejidad = m[COMPLEJIDAD].texto() ?: base.complejidad,
                complejidadSugerida = m[COMPLEJIDAD_SUGERIDA].texto() ?: base.complejidadSugerida,
                clientId = m[CLIENTE].largo(),
                projectId = m[PROYECTO].largo(),
                ticketType = m[TICKET_TYPE].texto() ?: base.ticketType,
                ticketTypeCustom = m[TICKET_TYPE_CUSTOM].texto() ?: base.ticketTypeCustom,
                workType = m[WORK_TYPE].texto() ?: base.workType,
                projectMode = m[PROJECT_MODE].texto() ?: base.projectMode,
                evidencePhotoRequired = (m[FOTOS] as? Number)?.toInt() ?: base.evidencePhotoRequired,
                coreKind = m[CORE_KIND].texto() ?: base.coreKind,
                assignmentCharge = m[CARGO].texto() ?: base.assignmentCharge,
                tipoClave = m[TIPO_CLAVE].texto() ?: base.tipoClave,
                branchName = m[SUC_NOMBRE].texto() ?: base.branchName,
                branchNumber = m[SUC_NUMERO].texto() ?: base.branchNumber,
                branchCity = m[SUC_CIUDAD].texto() ?: base.branchCity,
                branchState = m[SUC_ESTADO].texto() ?: base.branchState,
                branchAddress = m[SUC_DIRECCION].texto() ?: base.branchAddress,
                cotizacionId = m[COTIZACION].largo(),
            )
        },
    )

    /**
     * La llave del panel del formulario. Mientras el catálogo no llega tras una restauración, [tipo] aún es nulo: se usa la clave que se
     * guardó para que el panel caiga en el mismo lugar que tenía antes y recupere lo escrito (si la llave cambiara, empezaría de cero).
     */
    fun clavePanel(tipoClave: String?, tipoClaveGuardada: String?, kind: String?): String? =
        tipoClave ?: tipoClaveGuardada ?: kind
}
