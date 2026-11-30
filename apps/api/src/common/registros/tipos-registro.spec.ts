import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { REGLAS_VIGILANTE } from '../vigilante/reglas-vigilante';
import { CLAVES_TIPO, TIPOS_REGISTRO, camposAnexosDe, rutaDeRegistro } from './tipos-registro';

/** Los campos escalares de cada modelo, leídos del esquema de verdad. */
function camposDelEsquema(): Map<string, Set<string>> {
  const esquema = readFileSync(join(__dirname, '..', '..', '..', 'prisma', 'schema.prisma'), 'utf8').replace(/\r\n/g, '\n');
  const mapa = new Map<string, Set<string>>();
  for (const m of esquema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const campos = new Set<string>();
    for (const linea of m[2]!.split('\n')) {
      const c = /^\s+([a-zA-Z_]\w*)\s+\w/.exec(linea);
      if (c) campos.add(c[1]!);
    }
    mapa.set(m[1]!, campos);
  }
  return mapa;
}

describe('catálogo de tipos de registro contra el esquema', () => {
  const esquema = camposDelEsquema();

  it('cada clave es un modelo que existe', () => {
    for (const clave of CLAVES_TIPO) expect(`${clave}: ${esquema.has(clave)}`).toBe(`${clave}: true`);
  });

  it('cada campo seguido y cada folio existen en su modelo (un campo inventado nunca registraría nada)', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      const campos = esquema.get(clave)!;
      // Un campo anexo vive en OTRO modelo (el que se edita en otra pantalla): se comprueba contra ese.
      const anexos: Readonly<Record<string, string>> = t.camposAnexos ?? {};
      const inventados = [...t.camposSeguidos, ...(t.campoFolio ? [t.campoFolio] : [])].filter(
        (c) => !(anexos[c] ? esquema.get(anexos[c]!)?.has(c) : campos.has(c)),
      );
      expect(`${clave}: ${inventados.join(', ')}`).toBe(`${clave}: `);
    }
  });

  it('los campos anexos son seguidos, vienen de un modelo que existe y no repiten una columna del propio', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      for (const [campo, modelo] of Object.entries(t.camposAnexos ?? {})) {
        expect(`${clave}.${campo} seguido: ${(t.camposSeguidos as readonly string[]).includes(campo)}`).toBe(`${clave}.${campo} seguido: true`);
        expect(`${clave}.${campo} en ${modelo}: ${esquema.get(modelo)?.has(campo) ?? false}`).toBe(`${clave}.${campo} en ${modelo}: true`);
        // Si el propio modelo también tuviera esa columna, la clave diría dos cosas distintas.
        expect(`${clave}.${campo} propio: ${esquema.get(clave)!.has(campo)}`).toBe(`${clave}.${campo} propio: false`);
      }
    }
  });

  it('el historial del cliente sigue los datos del padrón que se corrigen en «Editar datos», con etiquetas en español', () => {
    const c = TIPOS_REGISTRO.ServiceClient;
    // Los de operación de siempre no cambian.
    for (const campo of ['name', 'isActive', 'contactName', 'contactEmail', 'contactPhone', 'accountCode']) {
      expect(c.camposSeguidos).toContain(campo);
      expect(c.camposAnexos).not.toHaveProperty(campo);
    }
    const etiquetas = Object.fromEntries(Object.entries(c.campos).map(([campo, d]) => [campo, d.etiqueta]));
    expect(etiquetas).toMatchObject({
      name: 'Nombre',
      legalName: 'Razón social',
      taxId: 'RFC',
      fiscalAddress: 'Dirección fiscal',
      fiscalZipCode: 'Código postal fiscal',
      fiscalRegime: 'Régimen fiscal',
      billingEmail: 'Correo de facturación',
      billingPhone: 'Teléfono de facturación',
      industry: 'Giro',
      status: 'Estado en el padrón',
      ownerId: 'Encargado',
    });
    expect(c.campos['ownerId']!.clase).toBe('persona');
    // Texto libre y sitio web: no se siguen (no hay para qué guardar de más).
    expect(c.camposSeguidos).not.toContain('notes');
    expect(c.camposSeguidos).not.toContain('website');
  });

  it('los campos del padrón son los que quien ve el historial solo por la puerta del cliente de operación no recibe', () => {
    // Cualquier forma de escribir el tipo da lo mismo.
    expect([...camposAnexosDe('ServiceClient')].sort()).toEqual(
      ['billingEmail', 'billingPhone', 'fiscalAddress', 'fiscalRegime', 'fiscalZipCode', 'industry', 'legalName', 'ownerId', 'status', 'taxId'],
    );
    expect(camposAnexosDe('cliente')).toEqual(camposAnexosDe('ServiceClient'));
    // Nombre y contacto son del cliente de operación: los ve quien abre su detalle.
    for (const campo of ['name', 'isActive', 'contactName', 'contactEmail', 'contactPhone', 'accountCode']) {
      expect(camposAnexosDe('ServiceClient')).not.toContain(campo);
    }
    // Ningún otro tipo tiene campos anexos, y un tipo que no existe no tiene ninguno.
    for (const clave of CLAVES_TIPO.filter((c) => c !== 'ServiceClient')) expect(`${clave}: ${camposAnexosDe(clave).join(',')}`).toBe(`${clave}: `);
    expect(camposAnexosDe('no-existe')).toEqual([]);
  });

  it('cada campo seguido tiene su etiqueta en español, y no sobra ninguna', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      const sinEtiqueta = t.camposSeguidos.filter((c) => !t.campos[c]?.etiqueta?.trim());
      expect(`${clave}: ${sinEtiqueta.join(', ')}`).toBe(`${clave}: `);
      const sobran = Object.keys(t.campos).filter((c) => !t.camposSeguidos.includes(c));
      expect(`${clave}: ${sobran.join(', ')}`).toBe(`${clave}: `);
    }
  });

  it('cada campo declara artículo y clase de valor conocidos, y el tipo su género', () => {
    const articulos = ['el', 'la', 'los', 'las'];
    const clases = ['texto', 'numero', 'booleano', 'estado', 'opcion', 'instante', 'dia', 'minutos', 'dinero', 'persona', 'proyecto', 'cliente', 'clienteVentas', 'departamento'];
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      expect(['f', 'm']).toContain(t.genero);
      for (const [campo, def] of Object.entries(t.campos)) {
        expect(`${clave}.${campo}: ${articulos.includes(def.articulo)}`).toBe(`${clave}.${campo}: true`);
        expect(`${clave}.${campo}: ${clases.includes(def.clase)}`).toBe(`${clave}.${campo}: true`);
      }
    }
  });

  it('los campos de dinero están marcados como tales: sin eso quien no ve montos los vería', () => {
    const dinero = (clave: keyof typeof TIPOS_REGISTRO) =>
      Object.entries(TIPOS_REGISTRO[clave].campos).filter(([, d]) => d.clase === 'dinero').map(([c]) => c).sort();
    expect(dinero('Cotizacion')).toEqual(['subtotal', 'total']);
    expect(dinero('OperationalProject')).toEqual(['budgetAmount']);
    expect(dinero('Viatico')).toEqual(['montoAprobado', 'montoComprobado', 'montoSolicitado']);
    expect(dinero('Expense')).toEqual(['montoSolicitado']);
    expect(dinero('EmployeePayment')).toEqual(['amount']);
  });

  it('las etiquetas pedidas por el Historial', () => {
    const a = TIPOS_REGISTRO.Activity.campos;
    expect(a['estatus']!.etiqueta).toBe('Estado');
    expect(a['responsableId']!.etiqueta).toBe('La lleva');
    expect(a['fechaMaxima']!.etiqueta).toBe('Entrega');
    expect(a['fechaEntregaEsperada']!.etiqueta).toBe('Entrega');
    expect(a['periodoInicio']!.etiqueta).toBe('Día');
    expect(a['periodoFin']!.etiqueta).toBe('Día');
    expect(a['tiempoEstimadoMin']!.etiqueta).toBe('Tiempo');
    expect(a['complejidad']!.etiqueta).toBe('Complejidad');
    expect(a['prioridad']!.etiqueta).toBe('Prioridad');
    expect(a['titulo']!.etiqueta).toBe('Título');
    expect(a['projectId']!.etiqueta).toBe('Proyecto');
    expect(a['clientId']!.etiqueta).toBe('Cliente');
    expect(TIPOS_REGISTRO.Cotizacion.campos['total']!.etiqueta).toBe('Total');
    expect(TIPOS_REGISTRO.Cotizacion.campos['validUntil']!.etiqueta).toBe('Vigencia');
  });
});

/** Las pantallas de la web (`apps/web/app/(panels)`): en un checkout solo de la API no están y estas pruebas se omiten. */
const PANTALLAS = join(__dirname, '..', '..', '..', '..', 'web', 'app', '(panels)');
const conWeb = existsSync(PANTALLAS) ? it : it.skip;

describe('catálogo de tipos de registro: a dónde se abre cada uno', () => {
  it('sustituye el id y deja la dirección con su parámetro', () => {
    expect(rutaDeRegistro('Activity', 407)).toBe('/erp/actividades/407');
    expect(rutaDeRegistro('viaticos', 12)).toBe('/erp/finance/viatics?id=12');
    expect(rutaDeRegistro('Expense', 9)).toBe('/erp/finance/expenses?highlight=9');
    expect(rutaDeRegistro('User', 3)).toBe('/erp/hr/3');
    expect(rutaDeRegistro('EmployeePayment', 1)).toBeNull();
    expect(rutaDeRegistro('Viatico', 0)).toBeNull();
  });

  it('un tipo cuyo id no abre ninguna pantalla no da enlace, escrito como se escriba (el cliente de operación)', () => {
    // `/erp/clientes/{id}` abre un cliente del PADRÓN; el id de `ServiceClient` es el de OPERACIÓN. Un enlace con ese id
    // abriría otro cliente o daría 404, así que no hay enlace.
    expect(TIPOS_REGISTRO.ServiceClient.ruta).toBeNull();
    for (const forma of ['ServiceClient', 'service-client', 'cliente', 'clientes', 'client', 'CLIENT']) {
      expect(`${forma}: ${rutaDeRegistro(forma, 5)}`).toBe(`${forma}: null`);
    }
    // Ninguna dirección del catálogo apunta a la ficha del padrón (ningún tipo del catálogo lleva el id del padrón).
    const haciaElPadron = CLAVES_TIPO.filter((c) => TIPOS_REGISTRO[c].ruta?.startsWith('/erp/clientes'));
    expect(haciaElPadron).toEqual([]);
  });

  it('el vigilante: lo roto de R34 (clientes repetidos, con el id del cliente de operación) no trae enlace', () => {
    const r34 = REGLAS_VIGILANTE.find((r) => r.id === 'R34')!;
    expect(r34.tipo).toBe('ServiceClient');
    expect(r34.sql).toContain('FROM service_clients');
    expect(rutaDeRegistro(r34.tipo, 31)).toBeNull();
    // Las demás reglas con tipo siguen con su enlace de siempre: el cambio es solo de este tipo.
    expect(rutaDeRegistro(REGLAS_VIGILANTE.find((r) => r.id === 'R6')!.tipo, 407)).toBe('/erp/actividades/407');
  });

  conWeb('cada dirección del catálogo abre una pantalla que existe en la web (un viático y un gasto no tienen pantalla propia)', () => {
    const faltan: string[] = [];
    for (const clave of CLAVES_TIPO) {
      const ruta = TIPOS_REGISTRO[clave].ruta;
      if (!ruta) continue;
      const sinConsulta = ruta.split('?')[0]!.replace(/\{id\}/g, '[id]');
      const pantalla = join(PANTALLAS, ...sinConsulta.split('/').filter(Boolean), 'page.tsx');
      if (!existsSync(pantalla)) faltan.push(`${clave}: ${ruta}`);
    }
    expect(faltan).toEqual([]);
  });

  conWeb('la ficha /erp/clientes/[id] sigue abriendo un cliente del padrón: mientras sea así, el cliente de operación no la usa', () => {
    const ficha = readFileSync(join(PANTALLAS, 'erp', 'clientes', '[id]', 'page.tsx'), 'utf8');
    // La pantalla pide `ventas/clientes/{id}` (SalesClient) y el historial lo pide con el id del cliente de operación
    // (`serviceClientId`) que trae esa ficha. Si algún día la ficha se abre por el id de operación, este renglón y el
    // `ruta` de `ServiceClient` se cambian juntos.
    expect(ficha).toMatch(/getSalesClient\(token, id\)/);
    expect(ficha).toMatch(/useHistorialPermitido\(token, "ServiceClient", idClienteDeOperacion\)/);
    expect(TIPOS_REGISTRO.ServiceClient.ruta).toBeNull();
  });

  conWeb('la lista de viáticos y la de gastos leen el parámetro con que el catálogo los enlaza', () => {
    const lee = (pantalla: string, parametro: string) =>
      readFileSync(join(PANTALLAS, 'erp', 'finance', pantalla, 'page.tsx'), 'utf8').includes(`get("${parametro}")`);
    expect(TIPOS_REGISTRO.Viatico.ruta).toContain('?id={id}');
    expect(lee('viatics', 'id')).toBe(true);
    expect(TIPOS_REGISTRO.Expense.ruta).toContain('?highlight={id}');
    expect(lee('expenses', 'highlight')).toBe(true);
  });
});
