import SwiftUI

/// Corregir un viático propio (tanda 2 de «funciones que faltan», 20-12-2026). Quien lo pidió puede cambiar el concepto, el
/// importe, la categoría y —con una foto nueva— el comprobante, mientras siga Pendiente, sin firmas y sin póliza
/// (`PATCH viatics/:id`). El reparto entre actividades tiene su propia hoja («Cambiar el reparto»).
///
/// Las reglas son puras (se prueban en `ViaticoEdicionTests`); la hoja es una `NxSheet` como la de «Pedir viático».
enum ViaticoEdicionRules {

    /// Lo que se ve y se teclea. El importe va como texto crudo («1250.00»), igual que al pedirlo.
    struct Borrador: Equatable {
        var motivo: String
        var importe: String
        var categoria: String
    }

    /// Lo que de verdad cambió y por tanto viaja al API; `nil` = no se manda.
    struct Cambios: Equatable {
        var motivo: String?
        var centavos: Int?
        var categoria: String?

        var estaVacio: Bool { motivo == nil && centavos == nil && categoria == nil }
    }

    private static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// La categoría de la lista del servidor; lo que no reconozca cae en «Otro» (`OTROS`).
    static func categoriaVigente(_ valor: String?) -> String {
        let buscada = limpio(valor).uppercased()
        if let igual = Viatico.categorias.first(where: { $0.clave == buscada }) { return igual.clave }
        return "OTROS"
    }

    /// El viático tal como está guardado, listo para editarse.
    static func borrador(de viatico: Viatico) -> Borrador {
        let centavos = viatico.solicitadoCentavos
        return Borrador(
            motivo: limpio(viatico.motivo),
            importe: centavos > 0 ? Dinero.textoApi(centavos) : "",
            categoria: categoriaVigente(viatico.categoria)
        )
    }

    /// Un viático repartido entre actividades no cambia de importe aquí: el servidor exige que el reparto cuadre con el
    /// total en el mismo guardado. Se dice y se manda a «Cambiar el reparto» o a cancelarlo y pedirlo de nuevo.
    static func importeBloqueado(_ viatico: Viatico) -> Bool {
        !viatico.repartos.isEmpty
    }

    static func avisoImporteBloqueado(_ viatico: Viatico) -> String {
        let cuantas = viatico.repartos.count
        return "Está repartido entre \(cuantas) \(cuantas == 1 ? "actividad" : "actividades"): para cambiar el importe, "
            + "cancélalo y pídelo de nuevo."
    }

    /// Lo que cambió entre lo guardado y lo que hay en pantalla. El importe se compara en centavos («1250» = «1,250.00»).
    static func cambios(_ nuevo: Borrador, original: Borrador) -> Cambios {
        var resultado = Cambios()
        let motivo = limpio(nuevo.motivo)
        if motivo != limpio(original.motivo) { resultado.motivo = motivo }
        let centavos = Dinero.parsearCentavos(nuevo.importe)
        if centavos != Dinero.parsearCentavos(original.importe) { resultado.centavos = centavos }
        if nuevo.categoria != original.categoria { resultado.categoria = nuevo.categoria }
        return resultado
    }

    /// Lo que le falta a la hoja para guardar, en el orden del formulario; `nil` = lista.
    static func falta(_ nuevo: Borrador, original: Borrador, fotoNueva: Bool) -> String? {
        if nuevo.importe.trimmingCharacters(in: .whitespaces).isEmpty { return "Captura cuánto gastaste" }
        guard let centavos = Dinero.parsearCentavos(nuevo.importe) else { return "Ese importe no se entiende" }
        if centavos <= 0 { return "El importe tiene que ser mayor que cero" }
        if limpio(nuevo.motivo).isEmpty { return "Di en qué se gastó" }
        if cambios(nuevo, original: original).estaVacio && !fotoNueva { return "Cambia algún dato para guardar" }
        return nil
    }

    static let pieFoto = "Opcional: toma otra foto solo si la que subiste está mal."
    static let avisoSenal = "Corregir necesita señal: el servidor revisa que nadie lo haya firmado todavía."
}

/// La hoja «Editar viático». Recibe lo que hay que hacer al guardar (que lanza el API) y cómo cerrarse; el éxito lo cuenta
/// la pantalla del detalle (cinta y relectura) y el fallo, esta hoja con las palabras del servidor.
struct HojaEditarViatico: View {
    let viatico: Viatico
    let onGuardar: (ViaticoEdicionRules.Cambios, CapturedGeoPhoto?) async throws -> Void
    /// Ya se guardó: la pantalla suelta la hoja, avisa y relee.
    let onListo: () -> Void
    let onCerrar: () -> Void

    private let original: ViaticoEdicionRules.Borrador

    @State private var motivo: String
    @State private var importe: String
    @State private var categoria: String
    @State private var ticket: CapturedGeoPhoto?
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?

    init(
        viatico: Viatico,
        onGuardar: @escaping (ViaticoEdicionRules.Cambios, CapturedGeoPhoto?) async throws -> Void,
        onListo: @escaping () -> Void,
        onCerrar: @escaping () -> Void
    ) {
        let inicial = ViaticoEdicionRules.borrador(de: viatico)
        self.viatico = viatico
        self.original = inicial
        self.onGuardar = onGuardar
        self.onListo = onListo
        self.onCerrar = onCerrar
        _motivo = State(initialValue: inicial.motivo)
        _importe = State(initialValue: inicial.importe)
        _categoria = State(initialValue: inicial.categoria)
    }

    private var actual: ViaticoEdicionRules.Borrador {
        ViaticoEdicionRules.Borrador(motivo: motivo, importe: importe, categoria: categoria)
    }

    private var falta: String? {
        ViaticoEdicionRules.falta(actual, original: original, fotoNueva: ticket != nil)
    }

    private var importeBloqueado: Bool { ViaticoEdicionRules.importeBloqueado(viatico) }

    var body: some View {
        NxSheet(
            title: "Editar viático",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoImporte(
                        titulo: "¿Cuánto?",
                        crudo: $importe,
                        ayuda: importeBloqueado
                            ? ViaticoEdicionRules.avisoImporteBloqueado(viatico)
                            : "Lo que pusiste de tu bolsa, con centavos.",
                        error: nil,
                        habilitado: !enviando && !importeBloqueado
                    )
                    CampoDelineado(
                        etiqueta: "Concepto",
                        texto: $motivo,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando
                    )
                }

                NxFormGroup(header: "¿En qué?") {
                    NxChoiceList(
                        opciones: Viatico.categorias.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                        seleccion: categoria,
                        habilitado: !enviando
                    ) { categoria = $0 }
                }

                GrupoDeFotoViatico(
                    titulo: "Foto del ticket",
                    pie: ViaticoEdicionRules.pieFoto,
                    foto: ticket,
                    textoTomar: "Cambiar la foto del ticket",
                    habilitado: !enviando,
                    onTomar: { camara = true }
                )

                if let error {
                    NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }

                Text(ViaticoEdicionRules.avisoSenal)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Foto del ticket",
                confirmLabel: "Usar esta foto",
                // Un ticket se fotografía donde caiga: la ubicación viaja si la hay, pero no bloquea el cambio.
                requireLocation: false,
                onConfirm: { foto in
                    ticket = foto
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
        .accessibilityIdentifier("hoja-editar-viatico")
    }

    private func guardar() {
        guard falta == nil, !enviando else { return }
        enviando = true
        error = nil
        let cambios = ViaticoEdicionRules.cambios(actual, original: original)
        let foto = ticket
        Task {
            do {
                try await onGuardar(cambios, foto)
                enviando = false
                onListo()
            } catch {
                enviando = false
                self.error = SolicitudPropiaRules.mensajeDeError(error, fallback: "No se pudo guardar el viático")
            }
        }
    }
}
