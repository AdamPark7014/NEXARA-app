import Foundation

/// Abrir un documento de un proyecto dentro de la app (tanda 1 de «funciones que faltan», 20-12-2026). Antes cada
/// renglón decía «Se abre desde la computadora»; ahora se toca y se abre en el visor de la app (PDF) o en Vista Rápida
/// (imágenes y demás), con la sesión. Reglas puras, se prueban en `ProyectoDocumentoRulesTests`.
enum ProyectoDocumentoRules {

    /// De dónde se baja: `fileUrl` del API (ruta relativa o absoluta). nil si no trae ninguna.
    static func ruta(_ documento: ProyectoDocumento) -> String? {
        ActividadesTexto.limpio(documento.fileUrl)
    }

    static func sePuedeAbrir(_ documento: ProyectoDocumento) -> Bool {
        ruta(documento) != nil
    }

    /// El nombre que ve quien lo abre (barra del visor y archivo temporal): el del documento o, sin él, su tipo.
    static func nombre(_ documento: ProyectoDocumento) -> String {
        ActividadesTexto.limpio(documento.nombre) ?? tipo(documento.kind) ?? "Documento"
    }

    /// «Plano», «Acta», «Contrato»… `OTRO` y lo desconocido no dicen nada.
    static func tipo(_ kind: String?) -> String? {
        switch (kind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased() {
        case "PLANO": return "Plano"
        case "ACTA": return "Acta"
        case "CONTRATO": return "Contrato"
        case "COTIZACION": return "Cotización"
        case "MINUTA": return "Minuta"
        case "REPORTE": return "Reporte"
        default: return nil
        }
    }

    /// La línea bajo el nombre: el tipo y, si falta el archivo, por qué no abre.
    static func detalle(_ documento: ProyectoDocumento) -> String {
        if !sePuedeAbrir(documento) { return "Sin archivo para abrir" }
        return tipo(documento.kind) ?? "Toca para abrir"
    }
}
