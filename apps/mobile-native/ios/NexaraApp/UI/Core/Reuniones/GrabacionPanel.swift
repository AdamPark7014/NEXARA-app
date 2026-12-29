import SwiftUI

// En qué va la grabación de la reunión, y cómo empezarla. Gemelo de `GrabacionPanel.kt`.

/// Lo que se toca en el panel de grabación.
struct AccionesGrabacion {
    var grabar: () -> Void
    var terminar: () -> Void
    var usarNotas: () -> Void
}

extension ReunionDetalleModelo {
    /// Lo que pasa en el micrófono de este teléfono con esta reunión; nada si no es ella o si el servidor ya lo resolvió.
    func faseAqui(_ local: GrabacionReunionActiva) -> MotorGrabacionReunion.Fase? {
        guard local.motor?.reunionId == id, let fase = local.fase else { return nil }
        switch fase {
        case .concluyendo, .concluida: return grabacion?.estado == "LISTA" || grabacion?.estado == "ERROR" ? nil : fase
        case .sinConcluir: return nil
        default: return fase
        }
    }

    /// Hay algo que decir de la grabación.
    func hayPanel(_ local: GrabacionReunionActiva) -> Bool {
        guard let r = reunion, conduce, !grabacionNegada else { return false }
        let momento = PanelReunionRules.momento(r, grabacion, partesEnTelefono: partesEnTelefono)
        return faseAqui(local) != nil || (momento != .nada && momento != .sinMinuta)
    }
}

/// Grabando (cronómetro, nivel, pausa y terminar), subiendo lo que falta (con o sin señal), escribiendo la minuta, o quedó a
/// medias. Junta lo que pasa en el micrófono del teléfono con lo que dice el servidor. La minuta ya escrita está en
/// `LoQueSeDijo`; empezar una grabación, en `SinMinuta`.
struct GrabacionPanel: View {
    @ObservedObject var modelo: ReunionDetalleModelo
    @ObservedObject var local: GrabacionReunionActiva
    let acciones: AccionesGrabacion

    private var g: GrabacionEstado? { modelo.grabacion }
    private var ocupado: Bool { modelo.ocupado != nil }
    private var partes: String { GrabacionReglas.textoPendientes(modelo.partesEnTelefono) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let fase = modelo.faseAqui(local), let motor = local.motor {
                aqui(fase, motor)
            } else if let r = modelo.reunion {
                deLejos(PanelReunionRules.momento(r, g, partesEnTelefono: modelo.partesEnTelefono))
            }
            // Mientras se graba o se escribe la minuta, lo que NEXARA va entendiendo (sin esperar al final).
            if g?.estado != "LISTA" { notasEnVivo }
        }
    }

    @ViewBuilder
    private func aqui(_ fase: MotorGrabacionReunion.Fase, _ motor: MotorGrabacionReunion) -> some View {
        switch fase {
        case .fallo(let texto): fallaLocal(texto)
        case .concluyendo, .concluida: EscribiendoMinuta(g: g, motor: motor)
        case .subiendo: SubiendoAudio(motor: motor, cola: motor.cola)
        default: Grabando(motor: motor, cola: motor.cola, onTerminar: acciones.terminar)
        }
    }

    @ViewBuilder
    private func deLejos(_ momento: PanelReunionRules.Momento) -> some View {
        switch momento {
        case .enOtroLado: NotaDeReunion(texto: "Se está grabando ahora. Las notas aparecen conforme hablan y la minuta se escribe al concluir.")
        case .retomar: retomar
        case .escribiendo: EscribiendoMinuta(g: g, motor: nil)
        case .falla: fallaServidor
        case .faltaSubir: faltaSubir
        case .sinMinuta, .nada: EmptyView()
        }
    }

    private func fallaLocal(_ texto: String) -> some View {
        TarjetaDeGrabacion(tono: .danger) {
            titulo("No se pudo grabar", NxColors.dangerText)
            cuerpo(texto, NxColors.fg)
            if modelo.partesEnTelefono > 0 { chico("Lo grabado antes (\(partes)) sigue en tu teléfono.", NxColors.fg2) }
            NxPrimaryButton("Intentar de nuevo", systemImage: "mic.fill", enabled: !ocupado, action: acciones.grabar)
        }
    }

    private var fallaServidor: some View {
        TarjetaDeGrabacion(tono: .danger) {
            Text(g?.error?.nilSiVacio ?? "No se pudo escribir la minuta.").font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
            NxPrimaryButton("Volver a intentar", loading: modelo.ocupado == .regenerar, enabled: !ocupado) { Task { await modelo.regenerar() } }
        }
    }

    /// La grabación quedó abierta: escribir la minuta con lo que hay o seguir donde se quedó.
    private var retomar: some View {
        let grabado = g?.duracionMs ?? 0
        return TarjetaDeGrabacion {
            titulo("La grabación quedó sin concluir")
            cuerpo(
                (grabado > 0 ? "Hay \(MinutaReglas.duracionLegible(ms: grabado)) grabados. " : "")
                    + "Puedes seguir donde se quedó o escribir la minuta con lo que hay."
            )
            if modelo.partesEnTelefono > 0 {
                chico(modelo.subiendoPartes ? "Subiendo lo guardado en tu teléfono (\(partes))." : "En tu teléfono quedó audio sin subir (\(partes)).", NxColors.warningText)
            }
            NxPrimaryButton("Concluir y escribir la minuta", systemImage: "checkmark", loading: modelo.ocupado == .concluir, enabled: !ocupado) {
                Task { await modelo.concluirConLoGrabado() }
            }
            NxSecondaryButton("Seguir grabando", systemImage: "mic.fill", enabled: !ocupado, fullWidth: true, action: acciones.grabar)
            if modelo.ocupado == .concluir || modelo.subiendoPartes {
                NxTextButton("Dejar para después") { modelo.dejarSubidaParaDespues() }.frame(maxWidth: .infinity)
            }
        }
    }

    /// Con la minuta lista, si aún quedó audio en el teléfono se avisa y se sube.
    private var faltaSubir: some View {
        TarjetaDeGrabacion(tono: .warning) {
            cuerpo("En tu teléfono quedó audio sin subir (\(partes)).", NxColors.fg)
            NxSecondaryButton(modelo.subiendoPartes ? "Subiendo…" : "Subir lo que falta", loading: modelo.subiendoPartes, enabled: !modelo.subiendoPartes, fullWidth: true) {
                modelo.subirPendientes()
            }
        }
    }

    /// Lo que la IA lleva entendido de la junta: decisiones, acuerdos, temas… lo más reciente arriba.
    @ViewBuilder
    private var notasEnVivo: some View {
        let renglones = GrabacionReglas.renglonesEnVivo(modelo.notas)
        if !renglones.isEmpty {
            TarjetaDeGrabacion {
                Text("Notas en vivo").font(NxType.labelLarge).foregroundStyle(NxColors.muted)
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(renglones.enumerated()), id: \.offset) { _, r in cuerpo(r, NxColors.fg) }
                }
            }
        }
    }

    private func titulo(_ texto: String, _ color: Color = NxColors.fg) -> some View {
        Text(texto).font(NxType.titleMedium).foregroundStyle(color).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
    }

    private func cuerpo(_ texto: String, _ color: Color = NxColors.fg2) -> some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(color).fixedSize(horizontal: false, vertical: true)
    }

    private func chico(_ texto: String, _ color: Color) -> some View {
        Text(texto).font(NxType.bodySmall).foregroundStyle(color).fixedSize(horizontal: false, vertical: true)
    }
}

/// La tarjeta de la grabación, del color de lo que pasa.
struct TarjetaDeGrabacion<Contenido: View>: View {
    var tono: NxTone = .neutral
    /// Solo el marco, sin teñir el fondo.
    var soloMarco = false
    @ViewBuilder let contenido: () -> Contenido

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
        VStack(alignment: .leading, spacing: 12) { contenido() }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tono == .neutral || soloMarco ? NxColors.card : tono.bg, in: forma)
            .overlay(forma.strokeBorder(tono == .neutral ? NxColors.border : tono.fg.opacity(0.35), lineWidth: 1))
    }
}

/// Un aviso corto con su ícono, dentro de la tarjeta de la grabación.
private struct AvisoDeGrabacion: View {
    let icono: String
    let texto: String

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: icono).font(.system(size: 16, weight: .medium)).accessibilityHidden(true)
            Text(texto).font(NxType.bodySmall).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(NxColors.warningText)
    }
}

private struct Grabando: View {
    @ObservedObject var motor: MotorGrabacionReunion
    @ObservedObject var cola: ColaDePartes
    let onTerminar: () -> Void

    /// En pausa, o porque una llamada tomó el micrófono.
    private var pausada: Bool { motor.fase != .grabando }

    var body: some View {
        TarjetaDeGrabacion(tono: pausada ? .warning : .danger, soloMarco: !pausada) {
            HStack(spacing: 8) {
                NxStatusChip(text: pausada ? "En pausa" : "Grabando", tone: pausada ? .warning : .danger)
                Text("Se sigue grabando con la pantalla apagada")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Text(GrabacionReglas.reloj(ms: motor.transcurridoMs))
                .font(NxFont.texto(34, weight: .semibold, relativeTo: .largeTitle))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .accessibilityLabel("Llevas \(MinutaReglas.duracionLegible(ms: motor.transcurridoMs)) grabando")
            NxProgressBar(valor: pausada ? 0 : motor.nivel, tint: pausada ? NxColors.warning : NxColors.brand, mostrarNumero: false)
                .accessibilityHidden(true)
            if motor.sinSonido, !pausada {
                AvisoDeGrabacion(icono: "mic.slash", texto: "No se oye nada desde hace unos segundos. Revisa que el micrófono no esté tapado ni lo use otra app (una llamada, por ejemplo).")
            }
            if let tope = GrabacionReglas.avisoDeTope(ms: motor.transcurridoMs) { AvisoDeGrabacion(icono: "exclamationmark.circle", texto: tope) }
            if let aviso = motor.aviso { AvisoDeGrabacion(icono: "exclamationmark.circle", texto: aviso) }
            subida
            NxSecondaryButton(pausada ? "Reanudar" : "Pausar", systemImage: pausada ? "play.fill" : "pause.fill", fullWidth: true) {
                NxHaptics.tick()
                if pausada { motor.reanudar() } else { motor.pausar() }
            }
            NxPrimaryButton("Concluir y escribir la minuta", systemImage: "stop.fill", action: onTerminar)
                .accessibilityIdentifier("reunion-concluir")
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("reunion-grabando")
    }

    /// En qué va lo que se sube y, sin señal, que se guarda en el teléfono y se sube al volver.
    @ViewBuilder
    private var subida: some View {
        let faltan = GrabacionReglas.textoPendientes(cola.porSubir)
        if cola.sinRed {
            AvisoDeGrabacion(icono: "icloud.slash", texto: "Sin señal: el audio se guarda en tu teléfono (\(faltan)) y se sube solo al volver. No pierdes nada.")
        } else if let aviso = cola.aviso {
            AvisoDeGrabacion(icono: "exclamationmark.circle", texto: aviso)
        } else if cola.porSubir > 0 {
            Text("Subiendo el audio… \(faltan)").font(NxType.labelMedium).foregroundStyle(NxColors.muted)
        }
    }
}

private struct SubiendoAudio: View {
    @ObservedObject var motor: MotorGrabacionReunion
    @ObservedObject var cola: ColaDePartes

    var body: some View {
        let grabaste = "Grabaste \(MinutaReglas.duracionLegible(ms: motor.transcurridoMs))."
        let faltan = GrabacionReglas.textoPendientes(cola.porSubir)
        TarjetaDeGrabacion(tono: cola.sinRed ? .warning : .neutral) {
            HStack(spacing: 10) {
                if !cola.sinRed { ProgressView().controlSize(.small) }
                Text(cola.sinRed ? "Esperando señal para subir el audio" : "Subiendo el audio…").font(NxType.titleMedium).foregroundStyle(NxColors.fg)
            }
            Text(
                cola.sinRed
                    ? "\(grabaste) Está a salvo en tu teléfono (\(faltan)). Al volver la señal se sube y se escribe la minuta. Puedes salir y retomarlo desde aquí."
                    : "\(grabaste) Falta poco: \(faltan)."
            )
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Salir y subir después", fullWidth: true) { motor.dejarParaDespues() }
        }
    }
}

private struct EscribiendoMinuta: View {
    let g: GrabacionEstado?
    /// El de este teléfono, si la grabó: sabe si se quedó sin señal.
    let motor: MotorGrabacionReunion?

    var body: some View {
        TarjetaDeGrabacion {
            HStack(spacing: 12) {
                PresenciaAsistente(estado: .pensando, talla: 32)
                Text("Escribiendo la minuta").font(NxType.titleMedium).foregroundStyle(NxColors.fg).accessibilityAddTraits(.isHeader)
            }
            if let motor { TextoDeEspera(motor: motor, g: g) } else { TextoDeEspera.texto(PanelReunionRules.textoEscribiendo(g)) }
            NxProgressBar(valor: g.map(PanelReunionRules.avance) ?? 0, tint: NxColors.brand, mostrarNumero: false)
        }
    }

    private struct TextoDeEspera: View {
        @ObservedObject var motor: MotorGrabacionReunion
        let g: GrabacionEstado?

        var body: some View {
            Self.texto(motor.sinRed ? "No hay señal en este momento. Se reintenta solo." : PanelReunionRules.textoEscribiendo(g))
        }

        static func texto(_ t: String) -> some View {
            Text(t).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Una reunión sin minuta: grabarla o usar las notas. Las dos siguen el mismo camino.
struct SinMinuta: View {
    let puedeGrabar: Bool
    let yaPaso: Bool
    let principal: Bool
    let ocupado: Bool
    let acciones: AccionesGrabacion

    var body: some View {
        NxAgrupada(titulo: yaPaso ? "Sin minuta" : "La minuta") {
            VStack(alignment: .leading, spacing: 12) {
                Text(
                    puedeGrabar
                        ? "Graba la reunión y al concluir NEXARA escribe la minuta con sus acuerdos. También sirve pegar o dictar tus notas."
                        : "Pega o dicta tus notas y NEXARA escribe la minuta con sus acuerdos. Grabar no está disponible por ahora."
                )
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
                if puedeGrabar {
                    grabar
                    NxTextButton("Usar mis notas", action: acciones.usarNotas).disabled(ocupado).frame(maxWidth: .infinity)
                } else {
                    NxSecondaryButton("Usar mis notas", enabled: !ocupado, fullWidth: true, action: acciones.usarNotas)
                }
            }
            .padding(NxSpacing.screenH)
        }
    }

    @ViewBuilder
    private var grabar: some View {
        if principal {
            NxPrimaryButton("Comenzar a grabar", systemImage: "mic.fill", enabled: !ocupado, action: acciones.grabar).accessibilityIdentifier("reunion-grabar")
        } else {
            NxSecondaryButton("Comenzar a grabar", systemImage: "mic.fill", enabled: !ocupado, fullWidth: true, action: acciones.grabar).accessibilityIdentifier("reunion-grabar")
        }
    }
}

/// Se explica antes del aviso del sistema y, si se niega, se manda a Ajustes.
struct PermisoMicrofonoTarjeta: View {
    let negado: Bool
    let onPermitir: () -> Void
    let onAhoraNo: () -> Void

    var body: some View {
        TarjetaDeGrabacion(tono: negado ? .warning : .info) {
            Text(negado ? "El micrófono está bloqueado para NEXARA" : "NEXARA necesita tu micrófono para grabar la reunión")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text(
                negado
                    ? "Para grabar, permítelo en Ajustes › NEXARA › Micrófono. Luego vuelve aquí y toca «Comenzar a grabar»."
                    : "Sirve para tomar la minuta. El audio se pasa a texto en nuestro servidor y se borra en cuanto se transcribe. Después sale el aviso del iPhone: solo se pide una vez."
            )
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                NxPrimaryButton(negado ? "Abrir ajustes" : "Permitir micrófono", action: onPermitir)
                NxSecondaryButton("Ahora no", fullWidth: false, action: onAhoraNo)
            }
        }
    }
}
