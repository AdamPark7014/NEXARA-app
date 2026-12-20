import SwiftUI

// MARK: - Perfil premium: Avisos y «No molestar» (20-12-2026)
//
// `GET/PATCH me/avisos`. Cada interruptor manda un PATCH PARCIAL con solo lo que cambió (repetirlo no hace daño: es
// idempotente) y se ve al instante; si el servidor lo rechaza o no hay señal, ESE interruptor vuelve a como estaba y se dice
// por qué (los demás no se tocan). Un interruptor con petición en vuelo no acepta otro toque. «No molestar» es un horario
// (`HH:MM`, hora de México): puede cruzar la medianoche, pero el inicio y el fin no pueden ser iguales. Lo que siempre suena
// (llamadas, alertas de seguridad) lo dice el servidor y se muestra tal cual, sin prometer más.

private struct PerfilHoraEditable: Identifiable {
    let esDesde: Bool
    var id: String { esDesde ? "desde" : "hasta" }
}

struct PerfilAvisosView: View {
    private enum Estado {
        case cargando
        case listo
        case noDisponible
        case error(String)
    }

    @State private var estado: Estado = .cargando
    @State private var avisos: MiAvisos?
    @State private var enVuelo: Set<String> = []
    @State private var problema: String?
    @State private var hora: PerfilHoraEditable?

    private let claveSilencio = "no-molestar"

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                switch estado {
                case .cargando:
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                case .noDisponible:
                    NxEmptyState(
                        title: "Tus avisos no están disponibles",
                        subtitle: "Por ahora no se pueden configurar desde aquí. Vuelve a intentarlo más tarde.",
                        systemImage: "bell.slash"
                    )
                case .error(let mensaje):
                    NxErrorState(
                        title: NxEstadoDeRed.esSinConexion(mensaje) ? "Sin conexión" : "No se pudieron cargar tus avisos",
                        message: mensaje,
                        systemImage: NxEstadoDeRed.esSinConexion(mensaje) ? "wifi.slash" : "icloud.slash",
                        retry: { Task { await cargar() } }
                    )
                case .listo:
                    if let avisos { contenido(avisos) }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .refreshable { await cargar() }
        .nxScreenBackground()
        .task { await cargar() }
        .sheet(item: $hora) { editable in
            PerfilHoraSheet(
                titulo: editable.esDesde ? "Silenciar desde" : "Silenciar hasta",
                inicial: editable.esDesde ? (avisos?.noMolestar.desde ?? "21:00") : (avisos?.noMolestar.hasta ?? "07:00"),
                otra: editable.esDesde ? (avisos?.noMolestar.hasta ?? "07:00") : (avisos?.noMolestar.desde ?? "21:00"),
                esDesde: editable.esDesde,
                onCancelar: { hora = nil },
                onGuardar: { nueva in
                    hora = nil
                    let parche = editable.esDesde
                        ? PerfilPremiumRules.parcheNoMolestar(desde: nueva)
                        : PerfilPremiumRules.parcheNoMolestar(hasta: nueva)
                    Task { await guardar(parche, clave: claveSilencio) }
                }
            )
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ avisos: MiAvisos) -> some View {
        if let problema {
            NxStaleBanner(message: problema)
        }
        ForEach(PerfilPremiumRules.agrupar(avisos)) { grupo in
            NxAgrupada(titulo: grupo.titulo) {
                ForEach(Array(grupo.filas.enumerated()), id: \.element.clave) { indice, fila in
                    if indice > 0 { NxAgrupadaDivisor() }
                    filaAviso(fila)
                }
            }
        }
        silencio(avisos)
    }

    private func filaAviso(_ fila: PerfilPremiumRules.AvisoFila) -> some View {
        NxFila(
            titulo: fila.titulo,
            subtitulo: fila.descripcion,
            trailing: {
                Toggle(
                    fila.titulo,
                    isOn: Binding(
                        get: { fila.activo },
                        set: { nuevo in
                            NxHaptics.tick()
                            Task { await guardar(PerfilPremiumRules.parcheCategoria(fila.clave, activo: nuevo), clave: fila.clave) }
                        }
                    )
                )
                .labelsHidden()
                .tint(NxColors.brand)
                .disabled(enVuelo.contains(fila.clave))
                .accessibilityHint(fila.descripcion ?? "")
                .accessibilityIdentifier("perfil-aviso-\(fila.clave)")
            }
        )
    }

    private func silencio(_ avisos: MiAvisos) -> some View {
        let nm = avisos.noMolestar
        return NxAgrupada(titulo: "No molestar", pie: pieDeSilencio(avisos)) {
            NxFila(
                titulo: "Silenciar avisos",
                subtitulo: nm.activo ? "De \(PerfilPremiumRules.rangoSilencio(nm))" : "Apagado",
                trailing: {
                    Toggle(
                        "Silenciar avisos",
                        isOn: Binding(
                            get: { nm.activo },
                            set: { nuevo in
                                NxHaptics.tick()
                                Task { await guardar(PerfilPremiumRules.parcheNoMolestar(activo: nuevo), clave: claveSilencio) }
                            }
                        )
                    )
                    .labelsHidden()
                    .tint(NxColors.brand)
                    .disabled(enVuelo.contains(claveSilencio))
                    .accessibilityHint(nm.activo ? "De \(PerfilPremiumRules.rangoSilencio(nm))" : "Apagado")
                    .accessibilityIdentifier("perfil-no-molestar")
                }
            )
            NxAgrupadaDivisor()
            filaHora(titulo: "Desde", valor: nm.desde, esDesde: true)
            NxAgrupadaDivisor()
            filaHora(titulo: "Hasta", valor: nm.hasta, esDesde: false)
        }
    }

    private func filaHora(titulo: String, valor: String, esDesde: Bool) -> some View {
        NxFila(
            titulo: titulo,
            chevron: true,
            onClick: {
                guard !enVuelo.contains(claveSilencio) else { return }
                hora = PerfilHoraEditable(esDesde: esDesde)
            },
            trailing: {
                Text(valor)
                    .font(NxV2Type.cuerpoFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg2)
            }
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(titulo): \(valor)")
        .accessibilityHint("Cambia la hora")
        .accessibilityIdentifier("perfil-no-molestar-\(esDesde ? "desde" : "hasta")")
    }

    private func pieDeSilencio(_ avisos: MiAvisos) -> String {
        var partes: [String] = []
        if PerfilPremiumRules.cruzaMedianoche(desde: avisos.noMolestar.desde, hasta: avisos.noMolestar.hasta) {
            partes.append("El silencio cruza la medianoche: empieza hoy y termina mañana. Hora de México.")
        } else {
            partes.append("Hora de México.")
        }
        if avisos.noMolestar.activo && avisos.noMolestar.ahoraActivo {
            partes.append("Ahora mismo estás en silencio.")
        }
        partes.append(PerfilPremiumRules.notaSiempreSuena(avisos))
        return partes.joined(separator: " ")
    }

    // MARK: Datos

    @MainActor
    private func cargar() async {
        do {
            let recibidos = try await MiPerfilRepository.shared.avisos()
            if let recibidos {
                avisos = recibidos
                estado = .listo
            } else if avisos == nil {
                estado = .noDisponible
            }
        } catch is CancellationError {
            return
        } catch {
            // Con la lista ya en pantalla, un refresco fallido avisa y no la borra.
            let mensaje = PerfilPremiumRules.errorDeLectura(error, quePedia: "tus avisos")
            if avisos == nil { estado = .error(mensaje) } else { problema = mensaje }
        }
    }

    /// Un cambio a la vez por interruptor. Se ve al instante; si falla, vuelve ESE cambio a como estaba y se dice por qué.
    @MainActor
    private func guardar(_ parche: MiAvisosParche, clave: String) async {
        guard let antes = avisos, !enVuelo.contains(clave), !parche.vacio else { return }
        let deshacer = PerfilPremiumRules.inversa(de: parche, en: antes)
        avisos = PerfilPremiumRules.aplicarParche(antes, parche)
        enVuelo.insert(clave)
        problema = nil
        do {
            let delServidor = try await MiPerfilRepository.shared.cambiarAvisos(parche)
            // Con otro cambio todavía en vuelo no se pisa la vista con el estado del servidor: se pondría al día en el último.
            if let delServidor, enVuelo.count <= 1 { avisos = delServidor }
        } catch {
            if let actual = avisos { avisos = PerfilPremiumRules.aplicarParche(actual, deshacer) }
            problema = PerfilPremiumRules.errorDeGuardado(error, queHacia: "guardar tus avisos")
            NxHaptics.rechazo()
        }
        enVuelo.remove(clave)
    }
}

// MARK: - Hoja para elegir la hora

struct PerfilHoraSheet: View {
    let titulo: String
    let inicial: String
    /// La otra hora del horario (para no dejar inicio = fin).
    let otra: String
    let esDesde: Bool
    let onCancelar: () -> Void
    let onGuardar: (String) -> Void

    @State private var fecha: Date

    init(
        titulo: String,
        inicial: String,
        otra: String,
        esDesde: Bool,
        onCancelar: @escaping () -> Void,
        onGuardar: @escaping (String) -> Void
    ) {
        self.titulo = titulo
        self.inicial = inicial
        self.otra = otra
        self.esDesde = esDesde
        self.onCancelar = onCancelar
        self.onGuardar = onGuardar
        let base = Calendar.current.date(
            bySettingHour: PerfilPremiumRules.horaDe(inicial),
            minute: PerfilPremiumRules.minutoDe(inicial),
            second: 0,
            of: Date()
        )
        _fecha = State(initialValue: base ?? Date())
    }

    private var elegida: String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: fecha)
        return PerfilPremiumRules.hhmm(hora: c.hour ?? 0, minuto: c.minute ?? 0)
    }

    private var error: String? {
        esDesde
            ? PerfilPremiumRules.errorHorario(desde: elegida, hasta: otra)
            : PerfilPremiumRules.errorHorario(desde: otra, hasta: elegida)
    }

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: "Guardar",
            actionEnabled: error == nil,
            disabledReason: error,
            size: .corta,
            onCancel: onCancelar,
            onAction: { onGuardar(elegida) }
        ) {
            DatePicker("Hora", selection: $fecha, displayedComponents: .hourAndMinute)
                .datePickerStyle(.wheel)
                .labelsHidden()
                .frame(maxWidth: .infinity)
                .accessibilityIdentifier("perfil-hora-selector")
        }
    }
}
