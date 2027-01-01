import SwiftUI

/// Piezas compartidas de Viáticos (Android `ViaticosUi.kt`): el campo de
/// importe, los importes con su etiqueta y el vocabulario de estados. Viven
/// aparte porque las usan las cuatro pantallas del módulo.

/// Alto mínimo de cualquier cosa que se toque (Android `AlturaToque`): guantes
/// y sol de mediodía.
let viaticoAlturaToque: CGFloat = 48

/// Campo de importe (Android `CampoImporte`): `OutlinedTextField` con «$» a la
/// izquierda, cifra grande alineada a la derecha, 64 de alto y la ayuda o el
/// error debajo.
///
/// `crudo` guarda el texto **sin formato** —dígitos y a lo sumo un punto—, que
/// es lo que `Dinero.parsearCentavos` entiende. Las comas de millares solo se
/// pintan, a través de un `Binding` que formatea al leer y limpia al escribir:
/// así nunca acaba una coma dentro de la petición.
struct CampoImporte: View {
    let titulo: String
    @Binding var crudo: String
    var ayuda: String?
    var error: String?
    var habilitado: Bool = true
    /// Lo que rodea al campo (la etiqueta flotante «corta» el borde con este color).
    var fondo: Color = NxColors.surface
    /// El teclado sale al abrir: es lo primero que se captura.
    var enfocarAlAbrir = false

    @FocusState private var enfocado: Bool

    private var texto: Binding<String> {
        Binding(
            get: { Dinero.formatearEntrada(crudo) },
            set: { crudo = Dinero.sanitizarEntrada($0) }
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            MarcoDelineado(
                etiqueta: titulo,
                enfocado: enfocado,
                vacio: crudo.isEmpty,
                error: error != nil,
                fondo: fondo,
                inicioPista: 48,
                minAlto: 64
            ) {
                HStack(spacing: 12) {
                    Text("$")
                        .font(NxFont.fijo(size: 22, weight: .bold))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 20)
                        .accessibilityHidden(true)
                    TextField("", text: texto)
                        .keyboardType(.decimalPad)
                        .font(NxFont.fijo(size: 22, weight: .bold))
                        .foregroundStyle(NxColors.fg)
                        .tint(NxColors.brand)
                        .focused($enfocado)
                        .disabled(!habilitado)
                        .accessibilityLabel(titulo)
                        .accessibilityValue(
                            Dinero.parsearCentavos(crudo).map { Dinero.pesos($0) } ?? "sin capturar"
                        )
                }
            }
            .contentShape(Rectangle())
            .onTapGesture { if habilitado { enfocado = true } }
            .opacity(habilitado ? 1 : 0.6)

            if let error {
                Text(error).nxSeVe(error)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .padding(.horizontal, 16)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let ayuda, !ayuda.isEmpty {
                Text(ayuda)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, 16)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        // La hoja tiene que terminar de subir: antes, iOS ignora el foco.
        .task {
            guard enfocarAlAbrir, crudo.isEmpty else { return }
            try? await Task.sleep(nanoseconds: 450_000_000)
            guard !Task.isCancelled else { return }
            enfocado = true
        }
    }
}

/// Un importe con su etiqueta (Android `Importe`): etiqueta 12 gris y cifra 22
/// Bold. `nil` se lee «—»: no es cero, es que no lo hay.
struct ImporteLabel: View {
    let titulo: String
    let centavos: Int?
    var tono: NxTone = .neutral

    private var texto: String { centavos.map { Dinero.pesos($0) } ?? "—" }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(titulo)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            Text(texto)
                .font(NxFont.fijo(size: 22, weight: .bold))
                .foregroundStyle(tono == .neutral ? NxColors.fg : tono.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(titulo): \(centavos == nil ? "sin dato" : texto)")
    }
}

/// Dos importes lado a lado (Android `ParDeImportes`): cada uno con su etiqueta de 12 y su cifra de 22.
struct ParDeImportes: View {
    let izquierda: String
    let izquierdaCentavos: Int
    let derecha: String
    let derechaCentavos: Int?
    var derechaTono: NxTone = .neutral

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.screenH) {
            ImporteLabel(titulo: izquierda, centavos: izquierdaCentavos)
            ImporteLabel(titulo: derecha, centavos: derechaCentavos, tono: derechaTono)
        }
    }
}

/// El ÚNICO chip de estado de un viático (SISTEMA-APPS: una señal por tarjeta; antes eran hasta tres:
/// estado + «Cuadrado» + «Repartido en 2»). Reúne el estado y, ya autorizado, cómo va la comprobación.
struct ChipsDeViatico: View {
    let viatico: Viatico

    var body: some View {
        let estado = ViaticoTextos.estado(viatico)
        // «Por comprobar» arriba y «Falta comprobar» abajo era lo mismo dos veces.
        // Por autorizar, «a quién le toca» ya lo señala la cadena de aprobación, justo abajo (igual que Android).
        if !viatico.estaPendiente, !PasosViaticosRules.yaLoDiceElPaso.contains(estado.texto) {
            NxStatusChip(text: estado.texto, tone: estado.tono)
        }
    }
}

/// «A0145 · Mantenimiento» de una actividad abierta, como la nombra Android.
enum ViaticoTextos {
    /// El nombre de quien lo pidió, sin espacios sobrantes (vacío si no se sabe).
    static func persona(_ viatico: Viatico) -> String {
        (viatico.usuario?.nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// «2 dic» (y, solo si no es el año en curso, «12 abr 2025») a partir del texto del API, en la hora
    /// de México (`NxFormat.day`). `nil` si viene vacío; si no se entiende, el texto tal cual.
    static func fecha(iso: String?, ahora: Date? = nil) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty, texto != "null" else { return nil }
        guard let leida = FechaMexico.leer(texto) else { return texto }
        return NxFormat.day(leida.fecha, now: ahora ?? NxClock.now)
    }

    /// El estado del viático en UNA frase corta y su tono: «Por aprobar» (en vez de «Pendiente»: mismo
    /// vocabulario que Gastos y Aprobaciones) y, ya aprobado o pagado, cómo va la comprobación («Falta
    /// comprobar», «Comprobado», «Por devolver $120.00», «Por reembolsar $80.00»). Esto reemplaza el texto
    /// suelto del API («Cuadrado»).
    static func estado(_ viatico: Viatico) -> (texto: String, tono: NxTone) {
        if viatico.estaRechazado { return ("Rechazado", .danger) }
        if viatico.estaPendiente { return (ViaticoCadena.conQuienElMio(viatico), .warning) }
        guard viatico.estaAprobado || viatico.estaPagado else {
            return (NxStatusText.label(viatico.estatus), viatico.tonoEstatus)
        }
        let base = viatico.estaPagado ? "Pagado" : "Aprobado"
        guard let liquidacion = viatico.liquidacion, let estado = liquidacion.estado else {
            return (base, viatico.estaPagado ? .brand : .success)
        }
        let saldo = Dinero.pesos(abs(liquidacion.saldoCentavos ?? 0))
        // Ya subió todo: no le falta comprobar, falta que administración lo revise (22-12-2026).
        if liquidacion.comprobacion == "EN_REVISION" { return ("\(base) · en revisión", .info) }
        switch estado {
        case .sinComprobar:
            // Sin depositar todavía no hay nada que comprobar.
            if !viatico.estaPagado { return ("\(base) · por depositar", .info) }
            return ("\(base) · falta comprobar", .warning)
        case .cuadrado: return ("Comprobado", .success)
        case .porDevolver: return ("Falta comprobar \(saldo)", .warning)
        case .porReembolsar: return ("Por reembolsar \(saldo)", .brand)
        }
    }

    /// La línea de contexto de la tarjeta: «Javier Morales Ortega · Hospedaje · 2 dic · AN-0145». La
    /// persona solo se nombra cuando la lista es de otros (la del equipo).
    static func meta(_ viatico: Viatico, mostrarPersona: Bool, ahora: Date? = nil) -> String {
        [
            mostrarPersona ? persona(viatico) : "",
            PasosViaticosRules.cargo(viatico),
            Viatico.etiquetaCategoria(viatico.categoria),
            fecha(iso: viatico.fechaSolicitud, ahora: ahora) ?? "",
        ]
        .filter { !$0.isEmpty }
        .joined(separator: " · ")
    }

    /// «AN-0145 · Cableado»: el folio solo no dice qué se hizo; si no hay nada, «Actividad #id».
    static func etiqueta(_ item: MyActivityItem) -> String { etiqueta(folio: item.anNumber, titulo: item.titulo, id: item.id) }

    static func etiqueta(folio: String?, titulo: String?, id: Int) -> String {
        let partes: [String] = [folio, titulo]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Actividad #\(id)" : partes.joined(separator: " · ")
    }

    /// «AN-0145 · Hotel Casa Azul» para la segunda línea de la hoja.
    static func detalle(_ item: MyActivityItem) -> String {
        [item.anNumber, item.cliente]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    /// Título de la opción en la hoja: el título o «Actividad #id».
    static func tituloOpcion(_ item: MyActivityItem) -> String {
        let titulo = (item.titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return titulo.isEmpty ? "Actividad #\(item.id)" : titulo
    }
}

/// Hoja para elegir una actividad abierta («¿A qué actividad se carga?», «¿Qué actividad cubrió el
/// viaje?»). Es una `NxSheet`: «Cerrar» arriba a la izquierda, sin acción (elegir una fila ya la cierra) y
/// la lista como `NxChoiceList` (filas con separador), no renglones de texto sueltos.
struct HojaElegirActividadViatico: View {
    let titulo: String
    var pista: String? = nil
    let actividades: [MyActivityItem]
    /// Lo que se dice cuando no hay ninguna que elegir.
    let textoVacio: String
    let onElegir: (MyActivityItem) -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NxSheet(title: "Elegir actividad", cancelLabel: "Cerrar", onCancel: { dismiss() }) {
            if actividades.isEmpty {
                NxFormGroup(header: titulo) {
                    Text(textoVacio)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(NxSpacing.screenH)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                NxFormGroup(header: titulo, footer: pista) {
                    NxChoiceList(
                        opciones: actividades.map {
                            NxOpcion(id: $0.id, titulo: ViaticoTextos.tituloOpcion($0), detalle: ViaticoTextos.detalle($0))
                        },
                        seleccion: nil as Int?
                    ) { id in
                        if let item = actividades.first(where: { $0.id == id }) { onElegir(item) }
                    }
                }
            }
        }
    }
}

/// Un grupo con la foto de un ticket o comprobante: la miniatura si ya hay y la fila que abre la cámara en
/// vivo de las evidencias (no hay galería: el servidor exige comprobante). Dentro de una `NxSheet`.
struct GrupoDeFotoViatico: View {
    let titulo: String
    var pie: String? = nil
    let foto: CapturedGeoPhoto?
    let textoTomar: String
    var habilitado: Bool = true
    let onTomar: () -> Void

    var body: some View {
        NxFormGroup(header: titulo, footer: pie) {
            if let foto {
                Image(uiImage: foto.image)
                    .resizable()
                    .scaledToFill()
                    .frame(maxWidth: .infinity)
                    .frame(height: 160)
                    .clipped()
                    .accessibilityLabel("Foto tomada: \(titulo)")
                NxInsetDivider()
            }
            NxFormRow(foto == nil ? textoTomar : "Tomar otra", onClick: onTomar) {
                Image(systemName: "camera")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
            }
            .disabled(!habilitado)
        }
    }
}

/// Chip de estado que sí parte en renglones (Android `NxStatusChip` no corta
/// el texto): para los avisos largos del detalle.
struct ChipLargoViatico: View {
    let texto: String
    var tono: NxTone = .neutral

    var body: some View {
        Text(texto)
            .font(NxFont.fijo(size: 12, weight: .semibold))
            .foregroundStyle(tono.fg)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(tono.bg, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }
}

/// Quién soy y si administro viáticos (Android `ViaticosRepository.miUsuarioId`
/// / `administraViaticos`).
enum ViaticoSesion {
    /// Dirección no pide viáticos: los asigna o los autoriza. El servidor tampoco la deja pedir.
    static var pide: Bool {
        guard let user = SessionStore.shared.currentUser else { return true }
        return !user.isSuperAdmin && !CoreOrg.esDireccion(email: user.email, roleKey: user.roleKey)
    }

    static var miId: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }

    /// `viatics.manage` / super admin: quien puede autorizar, pagar y ver a su gente.
    static var administra: Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        if user.isSuperAdmin { return true }
        return user.permissions.contains { $0 == "viatics.manage" || $0 == "CONSOLE_ADMIN" }
    }

    /// Quién aprueba los tickets: la gestora y dirección. La contadora ve la mesa, pero no los aprueba.
    static var revisaTickets: Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        return user.isSuperAdmin || ["coord_admin", "ceo", "super_admin"].contains(user.roleKey ?? "")
    }

    /// Quien mira: decide qué pasos le tocan.
    static var quien: PasosViaticosRules.Quien {
        PasosViaticosRules.Quien(
            id: miId, puedeAutorizar: administra, puedeDepositar: administraContabilidad, revisaTickets: revisaTickets
        )
    }

    /// Los tickets de la mesa y el reporte: la gestora, dirección y la contadora, como la web.
    /// Es una pista: si el servidor contesta 403, se esconden.
    static var veMesa: Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        if user.isSuperAdmin { return true }
        return ["coord_admin", "ceo", "super_admin", "contabilidad", "administrativo"].contains(user.roleKey ?? "")
    }
}
