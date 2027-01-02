package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import mx.nexara.mobile.nativeapp.data.api.EnEsperaDto
import mx.nexara.mobile.nativeapp.data.api.FilaEnEsperaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * «Falta que te autoricen»: lo que la persona pidió y nadie ha decidido (vehículo, herramienta, material, viático), en un
 * renglón del Inicio. El Inicio decía qué actividad seguía y callaba que lo pedido para hacerla seguía sin autorizar.
 * Con una sola cosa lleva directo a su módulo, donde se ve a quién espera; con varias abre la lista y cada una lleva al suyo.
 * Los textos los arma la API (`me/en-espera.ts`). Espejo: `EnEsperaFila.swift`.
 */
@Composable
internal fun EnEsperaFila(espera: EnEsperaDto, modulos: List<CoreExtraModule>, onAbrirModulo: (CoreExtraModule) -> Unit) {
    var abierta by rememberSaveable { mutableStateOf(false) }
    val unica = espera.filas.singleOrNull()
    // Sin el módulo en su menú el renglón se lee, pero no promete abrir nada.
    fun alTocar(f: FilaEnEsperaDto): (() -> Unit)? = QueSigueRules.moduloDeEspera(f.href, modulos)?.let { modulo ->
        {
            abierta = false
            // La herramienta y el material viven en el mismo módulo: abre en la pestaña que dice su liga.
            if (modulo == CoreExtraModule.HERRAMIENTAS) QueSigueRules.pestanaDeEspera(f.href)?.let { HerramientasRules.vistaPedida.value = it }
            onAbrirModulo(modulo)
        }
    }
    NxGrupo(vidrio = true) {
        NxFila(
            principal = QueSigueRules.TITULO_EN_ESPERA,
            secundario = espera.resumen,
            inicio = { NxIconoTintado(QueSigueRules.dibujoDelRenglon(espera)) },
            onClick = if (unica != null) alTocar(unica) else ({ abierta = true }),
            separador = false,
        )
    }
    if (abierta && unica == null) {
        NxSheet(onDismiss = { abierta = false }, titulo = QueSigueRules.TITULO_EN_ESPERA) {
            NxGrupo {
                espera.filas.forEachIndexed { i, f ->
                    NxFila(
                        principal = f.titulo,
                        secundario = f.detalle,
                        inicio = { NxIconoTintado(QueSigueRules.dibujoDeEspera(f.tipo)) },
                        onClick = alTocar(f),
                        separador = i < espera.filas.lastIndex,
                    )
                }
            }
        }
    }
}
