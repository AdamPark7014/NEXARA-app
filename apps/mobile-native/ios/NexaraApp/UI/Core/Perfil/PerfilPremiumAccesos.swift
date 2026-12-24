import SwiftUI

// MARK: - Perfil premium: «Mis accesos» y «Preferencias» (20-12-2026)
//
// «Mis accesos» son cuatro mosaicos de 2 × 2 (una columna con letra grande) hacia lo que la persona busca más: sus horas,
// sus viáticos, sus recibos de nómina y sus datos. «Preferencias» es una lista agrupada con ícono de color por renglón:
// Avisos, Seguridad, Apariencia, Ayuda y soporte, Privacidad y datos. Todo lo que ya había en el Perfil (bloqueo de app,
// cambios por enviar, lectura de fotos con IA, tema y tamaño de letra) sigue aquí, un toque más adentro.

// MARK: Ícono de color

/// El cuadrito redondeado con el glifo blanco encima (la misma receta que el mosaico de «Módulos»).
struct PerfilIconoTinta: View {
    let simbolo: String
    let tinta: NxTinta
    var lado: CGFloat = 34

    var body: some View {
        // Maqueta v4 (21-12): el glifo en su color sobre un cuadro tintado claro, como las filas de Módulos e Inicio.
        ZStack {
            RoundedRectangle(cornerRadius: lado * 0.3, style: .continuous).fill(tinta.relleno.opacity(0.13))
            Image(systemName: simbolo)
                .font(.system(size: lado * 0.46, weight: .semibold))
                .foregroundStyle(tinta.relleno)
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }
}

/// Las tintas del Perfil (colores fijos como los `--m-*` de la web; en oscuro, 12 % más negros).
enum PerfilTintas {
    static let asistencia = NxTintas.deWeb(0x168570)
    static let viaticos = NxTintas.deWeb(0xB45309)
    static let nomina = NxTintas.deWeb(0x15803D)
    static let ausencias = NxTintas.deWeb(0x0369A1)
    static let datos = NxTintas.deWeb(0x0E7490)
    static let avisos = NxTintas.deWeb(0xDC2626)
    static let seguridad = NxTintas.deWeb(0x15803D)
    static let apariencia = NxTintas.deWeb(0x7C3AED)
    static let ayuda = NxTintas.deWeb(0x2563EB)
    static let privacidad = NxTintas.deWeb(0x475569)
}

// MARK: Mis accesos

struct PerfilAccesoDato: Identifiable {
    enum Destino {
        case recibos
        case viaticos
        case ausencias
        case incidencias
        case miGente
        case organigrama
        case accion(() -> Void)
    }

    let id: String
    let titulo: String
    let subtitulo: String
    let simbolo: String
    let tinta: NxTinta
    var insignia: Int? = nil
    let destino: Destino
    /// Para las pruebas de interfaz.
    let identificador: String
}

/// Un mosaico de 76 pt como mínimo; crece con la letra.
struct PerfilAccesoTile: View {
    let dato: PerfilAccesoDato

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                PerfilIconoTinta(simbolo: dato.simbolo, tinta: dato.tinta, lado: 34)
                Spacer(minLength: 0)
                if let insignia = dato.insignia, insignia > 0 {
                    Text("\(insignia)")
                        .font(NxV2Type.notaFuerte)
                        .monospacedDigit()
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 7)
                        .frame(minWidth: 22, minHeight: 22)
                        .background(Capsule().fill(NxColors.danger))
                        .accessibilityHidden(true)
                }
            }
            Text(dato.titulo)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            Text(dato.subtitulo)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, minHeight: 76, alignment: .leading)
        .nxVidrio()
        .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(etiquetaDeVoz)
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier(dato.identificador)
    }

    private var etiquetaDeVoz: String {
        var partes = [dato.titulo, dato.subtitulo]
        if let n = dato.insignia, n > 0 { partes.append("\(n) pendientes") }
        return partes.joined(separator: ". ")
    }
}

/// «Lo mío» (maqueta v4, 21-12): una lista agrupada con el dibujo de color de cada cosa, título, una línea y la flecha.
struct PerfilPremiumAccesos: View {
    let accesos: [PerfilAccesoDato]

    var body: some View {
        if !accesos.isEmpty {
            NxSeccionMaqueta("Lo mío", identificador: "perfil-lo-mio") {
                NxAgrupada(vidrio: true) {
                    ForEach(Array(accesos.enumerated()), id: \.element.id) { i, acceso in
                        if i > 0 { NxAgrupadaDivisor() }
                        fila(acceso)
                    }
                }
            }
        }
    }

    /// El dibujo de color de cada acceso (el mismo juego que Módulos).
    static func dibujo(_ id: String) -> String {
        switch id {
        case "asistencia": return "asistencia"
        case "viaticos": return "maleta"
        case "recibos": return "pagos"
        case "ausencias": return "reuniones"
        default: return "usuarios"
        }
    }

    private func renglon(_ acceso: PerfilAccesoDato) -> some View {
        NxFilaMaqueta(.dibujo(Self.dibujo(acceso.id)), titulo: acceso.titulo, subtitulo: acceso.subtitulo) {
            HStack(spacing: 8) {
                if let n = acceso.insignia, n > 0 {
                    Text("\(n)")
                        .font(NxV2Type.notaFuerte)
                        .monospacedDigit()
                        .foregroundStyle(Color.white)
                        .frame(minWidth: 22, minHeight: 22)
                        .background(Circle().fill(NxColors.danger))
                }
                NxChevronMaqueta()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([acceso.titulo, acceso.subtitulo, acceso.insignia.flatMap { $0 > 0 ? "\($0) pendientes" : nil }]
            .compactMap { $0 }.joined(separator: ". "))
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier(acceso.identificador)
    }

    @ViewBuilder
    private func fila(_ acceso: PerfilAccesoDato) -> some View {
        switch acceso.destino {
        case .recibos:
            NavigationLink {
                RecibosNominaView().nxBrandNavBar(title: "Mis recibos de nómina")
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .viaticos:
            NavigationLink {
                ViaticosView().nxBrandNavBar(title: CoreExtraModule.viaticos.title, modulo: CoreExtraModule.viaticos.rawValue)
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .ausencias:
            NavigationLink {
                AusenciasView().nxBrandNavBar(title: "Vacaciones y permisos")
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .incidencias:
            NavigationLink {
                MisIncidenciasView().nxBrandNavBar(title: "Mis incidencias")
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .miGente:
            NavigationLink {
                MiGenteView().nxBrandNavBar(title: "Mi gente")
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .organigrama:
            NavigationLink {
                OrganigramaPantalla().nxBrandNavBar(title: "Organigrama")
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        case .accion(let hacer):
            Button {
                NxHaptics.tick()
                hacer()
            } label: {
                renglon(acceso)
            }
            .buttonStyle(NxPressableStyle())
        }
    }
}

// MARK: Preferencias

/// Un renglón de «Preferencias»: ícono de color, título, una línea de estado y la flecha.
struct PerfilFilaPreferencia: View {
    let titulo: String
    let subtitulo: String
    let simbolo: String
    let tinta: NxTinta

    var body: some View {
        NxFila(
            titulo: titulo,
            subtitulo: subtitulo,
            chevron: true,
            leading: { PerfilIconoTinta(simbolo: simbolo, tinta: tinta, lado: 32) },
            trailing: { EmptyView() }
        )
        .accessibilityElement(children: .combine)
    }
}

struct PerfilPremiumPreferencias: View {
    /// Las cuentas de portal (cliente, sucursal) no tienen avisos propios ni equipos con sesión.
    var cuentaDePersonal: Bool = true
    var pendientesPorEnviar: Int = 0

    @State private var avisos: MiAvisos?
    @State private var bloqueoActivo = AppLock.isEnabled

    var body: some View {
        NxAgrupada(titulo: "Preferencias") {
            if cuentaDePersonal {
                NavigationLink {
                    PerfilAvisosView()
                        .nxBrandNavBar(title: "Avisos")
                } label: {
                    PerfilFilaPreferencia(
                        titulo: "Avisos",
                        subtitulo: PerfilPremiumRules.resumenAvisos(avisos),
                        simbolo: "bell.fill",
                        tinta: PerfilTintas.avisos
                    )
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityIdentifier("perfil-pref-avisos")
                NxAgrupadaDivisor()
            }
            NavigationLink {
                PerfilSeguridadView(cuentaDePersonal: cuentaDePersonal)
                    .nxBrandNavBar(title: "Seguridad")
            } label: {
                PerfilFilaPreferencia(
                    titulo: "Seguridad",
                    subtitulo: textoSeguridad,
                    simbolo: "lock.shield.fill",
                    tinta: PerfilTintas.seguridad
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("perfil-pref-seguridad")
            NxAgrupadaDivisor()
            NavigationLink {
                PerfilAparienciaView()
                    .nxBrandNavBar(title: "Apariencia")
            } label: {
                PerfilFilaPreferencia(
                    titulo: "Apariencia",
                    subtitulo: "Tema y tamaño de letra",
                    simbolo: "circle.lefthalf.filled",
                    tinta: PerfilTintas.apariencia
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("perfil-pref-apariencia")
            NxAgrupadaDivisor()
            NavigationLink {
                PerfilAyudaView()
                    .nxBrandNavBar(title: "Ayuda y soporte")
            } label: {
                PerfilFilaPreferencia(
                    titulo: "Ayuda y soporte",
                    subtitulo: "Contactar a soporte y reportar un problema",
                    simbolo: "questionmark.circle.fill",
                    tinta: PerfilTintas.ayuda
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("perfil-pref-ayuda")
            NxAgrupadaDivisor()
            NavigationLink {
                PerfilPrivacidadView()
                    .nxBrandNavBar(title: "Privacidad y datos")
            } label: {
                PerfilFilaPreferencia(
                    titulo: "Privacidad y datos",
                    subtitulo: pendientesPorEnviar > 0
                        ? PerfilV2Rules.textoCola(pendientes: pendientesPorEnviar)
                        : "Cambios por enviar y lectura de fotos con IA",
                    simbolo: "hand.raised.fill",
                    tinta: PerfilTintas.privacidad
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("perfil-pref-privacidad")
        }
        .onAppear {
            bloqueoActivo = AppLock.isEnabled
            if cuentaDePersonal { Task { await cargarAvisos() } }
        }
    }

    private var textoSeguridad: String {
        let metodo = AppLock.metodo.disponible ? AppLock.nombreDelMetodo : "Bloqueo de app"
        return PerfilPremiumRules.resumenSeguridad(
            bloqueoActivo: bloqueoActivo,
            disponible: AppLock.isAvailable,
            metodo: metodo,
            graciaMinutos: Int(AppLock.gracia / 60)
        )
    }

    /// El estado de los avisos para el subtítulo. Si falla se queda el texto genérico: aquí no se muestra un error.
    @MainActor
    private func cargarAvisos() async {
        if let nuevos = try? await MiPerfilRepository.shared.avisos() {
            avisos = nuevos
        }
    }
}

#Preview("Perfil · Mis accesos") {
    ScrollView {
        PerfilPremiumAccesos(
            accesos: [
                PerfilAccesoDato(
                    id: "asistencia", titulo: "Asistencia y horas", subtitulo: "32 h esta semana", simbolo: "clock.fill",
                    tinta: PerfilTintas.asistencia, destino: .accion({}), identificador: "preview-asistencia"
                ),
                PerfilAccesoDato(
                    id: "viaticos", titulo: "Mis viáticos", subtitulo: "Pide y comprueba tus gastos", simbolo: "creditcard.fill",
                    tinta: PerfilTintas.viaticos, destino: .accion({}), identificador: "preview-viaticos"
                ),
                PerfilAccesoDato(
                    id: "recibos", titulo: "Mis recibos de nómina", subtitulo: "1 recibo por firmar", simbolo: "doc.text.fill",
                    tinta: PerfilTintas.nomina, insignia: 1, destino: .accion({}), identificador: "preview-recibos"
                ),
                PerfilAccesoDato(
                    id: "datos", titulo: "Mis datos", subtitulo: "Te faltan 2 datos", simbolo: "person.text.rectangle.fill",
                    tinta: PerfilTintas.datos, destino: .accion({}), identificador: "preview-datos"
                ),
            ]
        )
        .padding(NxSpacing.screenH)
    }
    .nxScreenBackground()
}
