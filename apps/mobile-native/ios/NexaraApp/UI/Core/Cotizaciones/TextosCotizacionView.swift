import SwiftUI

// Los textos de la propuesta, las plantillas y las versiones de una cotización. Android: `TextosCotizacion.kt`.

private typealias T = TextosCotizacionRules

struct SeccionPlantilla: View {
    let borrador: NuevaCotizacionRules.Borrador
    let onElegir: () -> Void

    var body: some View {
        NxAgrupada(titulo: "Plantilla") {
            NxFila(
                titulo: borrador.plantilla?.nombre ?? "Empezar desde una plantilla",
                subtitulo: borrador.plantilla == nil ? "Textos y términos ya armados; tú pones el cliente" : "En uso. Toca para cambiarla",
                chevron: true,
                onClick: onElegir
            ) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "doc.on.doc")
            } trailing: { EmptyView() }
            .accessibilityIdentifier("nueva-cotizacion-plantilla")
        }
    }
}

struct SeccionTextos: View {
    let borrador: NuevaCotizacionRules.Borrador
    let onAbrir: () -> Void

    var body: some View {
        NxAgrupada(titulo: "Textos de la propuesta") {
            NxFila(
                titulo: T.sinTextos(borrador.textos) ? "Redactar con IA o escribirlos" : "Ver o cambiar los textos",
                subtitulo: T.resumen(borrador.textos),
                chevron: true,
                onClick: onAbrir
            ) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "text.alignleft")
            } trailing: { EmptyView() }
            .accessibilityIdentifier("nueva-cotizacion-textos")
        }
    }
}

/// «Empezar desde una plantilla». Reemplazar algo ya capturado se confirma; quitarla de la lista también, porque es de toda la empresa.
struct HojaPlantillas: View {
    @ObservedObject var m: NuevaCotizacionModelo
    let onCerrar: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var reemplaza: PlantillaCotizacionDto?
    @State private var quita: PlantillaCotizacionDto?

    var body: some View {
        NxSheet(title: "Empezar desde una plantilla", cancelLabel: "Cerrar", size: .alta, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if let e = envio.error { ErrorEnHoja(texto: e) }
                if m.plantillas.isEmpty {
                    Text("Ya no quedan plantillas. Guarda una desde la ficha de una cotización.")
                        .font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    NxAgrupada(pie: "El cliente y las fechas los pones tú.") {
                        ForEach(m.plantillas) { p in
                            if p.id != m.plantillas.first?.id { NxAgrupadaDivisor() }
                            fila(p)
                        }
                    }
                }
            }
            .disabled(envio.ocupado)
        }
        .alert("¿Usar «\(reemplaza?.nombre ?? "")»?", isPresented: Binding(get: { reemplaza != nil }, set: { if !$0 { reemplaza = nil } }), presenting: reemplaza) { p in
            Button("Cancelar", role: .cancel) {}
            Button("Usar plantilla") { usar(p) }
        } message: { p in
            Text(T.loQueReemplaza(m.borrador, conPartidas: p.conPartidas == true) ?? "")
        }
        .alert("¿Quitar «\(quita?.nombre ?? "")»?", isPresented: Binding(get: { quita != nil }, set: { if !$0 { quita = nil } }), presenting: quita) { p in
            Button("Cancelar", role: .cancel) {}
            Button("Quitar", role: .destructive) {
                envio.enviar("No se pudo quitar la plantilla") { try await m.quitarPlantilla(p.id) }
            }
        } message: { _ in
            Text("Deja de aparecer para toda la empresa. Las cotizaciones hechas con ella no cambian.")
        }
    }

    private func fila(_ p: PlantillaCotizacionDto) -> some View {
        HStack(spacing: 12) {
            Button {
                NxHaptics.tick()
                if T.loQueReemplaza(m.borrador, conPartidas: p.conPartidas == true) != nil { reemplaza = p } else { usar(p) }
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.nombre ?? "Plantilla").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                    Text(T.detalleDePlantilla(p)).font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            NxTextButton("Quitar", tint: NxColors.dangerText) { quita = p }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }

    private func usar(_ p: PlantillaCotizacionDto) {
        envio.enviar("No se pudo usar la plantilla") {
            try await m.usarPlantilla(p.id)
            onCerrar()
        }
    }
}

/// Los textos de la propuesta: la IA los escribe con las partidas y aquí se corrigen. Lo escrito queda en el borrador al momento
/// (cerrar no pierde nada) y viaja al guardar.
struct HojaTextos: View {
    @ObservedObject var m: NuevaCotizacionModelo
    let onCerrar: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var indicacion = ""
    @State private var aviso: String?
    @State private var antes: NuevaCotizacionRules.Borrador?

    var body: some View {
        NxSheet(title: "Textos de la propuesta", cancelLabel: "Cerrar", size: .alta, dismissDisabled: envio.ocupado, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                redaccion
                Group {
                    titulo("Alcance ejecutivo")
                    CampoDelineado(etiqueta: "Introducción", texto: $m.borrador.textos.intro, multilinea: true, minLineas: 3)
                    CampoDelineado(etiqueta: "Beneficios, uno por renglón", texto: $m.borrador.textos.beneficios, multilinea: true, minLineas: 3)
                    CampoDelineado(etiqueta: "Resultado esperado", texto: $m.borrador.textos.cierre, multilinea: true, minLineas: 2)
                    ForEach(Array(m.borrador.textos.bloques.enumerated()), id: \.element.id) { i, b in
                        apartado(i, b)
                    }
                    NxTextButton("Agregar un apartado") {
                        NxHaptics.tick()
                        m.borrador.textos = T.conBloqueNuevo(m.borrador.textos)
                    }
                }
                .disabled(envio.ocupado)
                Text("Lo que dejes vacío lo completa el PDF con el texto general.")
                    .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder private var redaccion: some View {
        if m.borrador.partidas.isEmpty {
            Text("Agrega partidas y la IA escribe los textos con ellas.")
                .font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            CampoDelineado(etiqueta: "Algo que deba decir (opcional)", texto: $indicacion, multilinea: true, maxLargo: T.maxIndicacion)
            NxPrimaryButton(
                T.sinTextos(m.borrador.textos) ? "Redactar con IA" : "Redactar de nuevo",
                systemImage: "sparkles", loading: envio.ocupado, enabled: !envio.ocupado
            ) { redactar() }
            .accessibilityIdentifier("textos-redactar")
        }
        if let e = envio.error { ErrorEnHoja(texto: e) }
        if let aviso {
            HStack(alignment: .center, spacing: 12) {
                Text(aviso).font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let previo = antes {
                    NxTextButton("Deshacer") {
                        m.deshacerRedaccion(previo)
                        antes = nil
                        self.aviso = nil
                    }
                }
            }
        }
    }

    private func titulo(_ s: String) -> some View {
        Text(s).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
    }

    @ViewBuilder private func apartado(_ i: Int, _ b: TextosCotizacionRules.Bloque) -> some View {
        HStack {
            titulo("Apartado \(i + 1)")
            Spacer(minLength: 8)
            NxTextButton("Quitar", tint: NxColors.dangerText) {
                NxHaptics.tick()
                m.borrador.textos = T.sinBloque(m.borrador.textos, b.clave)
            }
        }
        CampoDelineado(etiqueta: "Título", texto: campo(b, \.titulo), multilinea: true)
        CampoDelineado(etiqueta: "Texto", texto: campo(b, \.texto), multilinea: true, minLineas: 3)
        CampoDelineado(etiqueta: "Puntos, uno por renglón", texto: campo(b, \.vinetas), multilinea: true, minLineas: 2)
    }

    /// Lee y escribe por clave, no por posición: al quitar un apartado el teclado puede escribir una vez más en el que ya no está.
    private func campo(_ b: TextosCotizacionRules.Bloque, _ parte: WritableKeyPath<TextosCotizacionRules.Bloque, String>) -> Binding<String> {
        Binding(
            get: { (m.borrador.textos.bloques.first { $0.clave == b.clave } ?? b)[keyPath: parte] },
            set: { nuevo in
                guard var actual = m.borrador.textos.bloques.first(where: { $0.clave == b.clave }) else { return }
                actual[keyPath: parte] = nuevo
                m.borrador.textos = T.conBloque(m.borrador.textos, actual)
            }
        )
    }

    private func redactar() {
        NxHaptics.tick()
        let previo = m.borrador
        aviso = nil
        envio.enviar("No se pudo redactar") {
            let via = try await m.redactar(indicacion)
            antes = previo
            aviso = T.avisoDeRedaccion(via, partidas: previo.partidas.count)
        }
    }
}

/// «Guardar como plantilla» y, si las hay, las versiones que ya vio el cliente. Sin respuesta, las versiones no se enseñan (como la web).
struct PlantillaYVersiones: View {
    let cotizacionId: Int
    /// Cambia cuando la cotización se guardó: entonces puede haber una versión más.
    let cambio: String?
    let onAviso: (String) -> Void

    @State private var versiones: [CotizacionVersionDto] = []
    @State private var abierta = false

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if !versiones.isEmpty {
                NxAgrupada(titulo: "Versiones anteriores") {
                    ForEach(Array(versiones.enumerated()), id: \.offset) { i, v in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(
                            titulo: T.tituloDeVersion(v),
                            subtitulo: T.detalleDeVersion(v, fecha: CotizacionesRules.fechaCorta(v.at)).nilSiVacio
                        ) {
                            NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "clock.arrow.circlepath")
                        } trailing: { EmptyView() }
                    }
                }
            }
            NxAgrupada {
                NxFila(titulo: "Guardar como plantilla", subtitulo: "Para empezar otras con sus textos y términos", onClick: { abierta = true }) {
                    NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "doc.on.doc")
                } trailing: { EmptyView() }
                .accessibilityIdentifier("cotizacion-guardar-plantilla")
            }
        }
        .task(id: cambio) {
            if let l = try? await CotizacionesRepository.shared.versiones(id: cotizacionId) { versiones = l }
        }
        .sheet(isPresented: $abierta) {
            HojaGuardarPlantilla(cotizacionId: cotizacionId, onCerrar: { abierta = false }) {
                abierta = false
                onAviso("Plantilla guardada. Aparece al empezar una cotización nueva.")
            }
        }
    }
}

private struct HojaGuardarPlantilla: View {
    let cotizacionId: Int
    let onCerrar: () -> Void
    let onHecha: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var nombre = ""
    @State private var conPartidas = true

    var body: some View {
        let limpio = T.nombreDePlantilla(nombre)
        NxSheet(
            title: "Guardar como plantilla",
            actionLabel: "Guardar",
            actionEnabled: limpio != nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: limpio == nil ? "Ponle nombre a la plantilla" : nil,
            dismissDisabled: envio.ocupado,
            onCancel: onCerrar,
            onAction: {
                guard let limpio else { return }
                envio.enviar("No se pudo guardar la plantilla") {
                    try await CotizacionesRepository.shared.guardarPlantilla(nombre: limpio, cotizacionId: cotizacionId, conPartidas: conPartidas)
                    onHecha()
                }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                CampoDelineado(etiqueta: "Nombre", texto: $nombre, habilitado: !envio.ocupado, maxLargo: T.maxNombrePlantilla)
                Toggle(isOn: $conPartidas) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Con partidas y precios").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                        Text("Apagado, solo textos y términos").font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                    }
                }
                .tint(NxColors.brand)
                .disabled(envio.ocupado)
                Text("No se lleva al cliente, el folio ni las fechas. La ve toda la empresa.")
                    .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let e = envio.error { ErrorEnHoja(texto: e) }
            }
        }
    }
}
