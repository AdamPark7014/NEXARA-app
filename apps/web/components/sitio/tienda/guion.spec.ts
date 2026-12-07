import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APILADO,
  PASOS,
  PASO_DE_ROTULO,
  acomodoDeRotulo,
  anclasDeTira,
  avanceVertical,
  capas,
  cicloSoporte,
  empujeDeTarjetas,
  juzgarRitmo,
  notas,
  pasoDesde,
  resolucion,
  rotuloALaIzquierda,
  suave,
  tarjetaEnTira,
  textoDePortada,
  vigilante,
  type Rotulo,
} from "./guion";

describe("guion de la tienda por capas", () => {
  it("suave va de 0 a 1 entre sus dos orillas y no se sale", () => {
    expect(suave(1, 2, 0.5)).toBe(0);
    expect(suave(1, 2, 1.5)).toBeCloseTo(0.5, 6);
    expect(suave(1, 2, 3)).toBe(1);
  });

  it("en la portada solo está el emblema, armado y cerrado", () => {
    const c = capas(0);
    expect(c).toMatchObject({ emblema: true, despiece: 0, plano: 0, alzado: 0, camaras: 0, red: 0, rack: 0, soporte: 0, tablero: 0 });
  });

  it("en el paso 1 el emblema está abierto en sus cinco piezas y la tienda todavía no se dibuja", () => {
    const c = capas(1);
    expect(c.emblema).toBe(true);
    expect(c.despiece).toBe(1);
    expect(c.plano).toBe(0);
  });

  it("cada paso de servicio llega con su capa completa y sin las que siguen", () => {
    expect(capas(2)).toMatchObject({ emblema: true, plano: 1, alzado: 1, camaras: 1, red: 0, rack: 0, soporte: 0, tablero: 0 });
    expect(capas(3)).toMatchObject({ emblema: false, camaras: 1, red: 1, rack: 0, soporte: 0, tablero: 0 });
    expect(capas(4)).toMatchObject({ red: 1, rack: 1, soporte: 0, tablero: 0 });
    expect(capas(5)).toMatchObject({ rack: 1, soporte: 1, tablero: 0 });
    expect(capas(PASOS)).toMatchObject({ rack: 1, soporte: 0, tablero: 1 });
  });

  it("cada rótulo se lee completo en su paso y ya no está en el siguiente", () => {
    expect(notas(2)).toMatchObject({ sitio: 0.9, cam1: 1, cam4: 1, ap1: 0, rack: 0, aviso: 0 });
    expect(notas(3)).toMatchObject({ cam1: 0, cam4: 0, ap1: 1, rack: 0 });
    expect(notas(4)).toMatchObject({ ap1: 0, rack: 1, sitio: 0 });
    expect(notas(5)).toMatchObject({ rack: 0, aviso: 1 });
    expect(notas(6)).toMatchObject({ aviso: 0 });
    expect(notas(0)).toMatchObject({ sitio: 0, cam1: 0, cam4: 0, ap1: 0, rack: 0, aviso: 0 });
  });

  it("cada rótulo que señala un punto tiene su paso: ahí se lee completo, y ni antes ni después se ve", () => {
    // El rótulo del local va fijo en la esquina del plano y no señala nada: no tiene lado que decidir.
    expect(Object.keys(PASO_DE_ROTULO).sort()).toEqual(["ap1", "aviso", "cam1", "cam4", "rack"]);
    for (const [id, paso] of Object.entries(PASO_DE_ROTULO) as [Rotulo, number][]) {
      expect(notas(paso)[id], id).toBe(1);
      expect(notas(paso - 1)[id], id).toBe(0);
      expect(notas(paso + 1)[id], id).toBe(0);
    }
  });

  it("un rótulo va a la izquierda de su punto solo cuando a la derecha ya no le queda lugar", () => {
    // Teléfono (lienzo de menos de 700 px): los rótulos son más angostos y les bastan 215 px.
    expect(rotuloALaIzquierda(175, 390)).toBe(false);
    expect(rotuloALaIzquierda(176, 390)).toBe(true);
    expect(rotuloALaIzquierda(40, 390)).toBe(false);
    // Escritorio: necesitan 250 px.
    expect(rotuloALaIzquierda(1190, 1440)).toBe(false);
    expect(rotuloALaIzquierda(1191, 1440)).toBe(true);
    // La orilla entre uno y otro: un lienzo de 700 px ya cuenta como ancho.
    expect(rotuloALaIzquierda(470, 699)).toBe(false);
    expect(rotuloALaIzquierda(470, 700)).toBe(true);
  });

  it("el texto de un rótulo que cabe junto a su punto no se recorre y se ve completo", () => {
    // Teléfono de 390 px: «Rack principal» (102 px) a la derecha de un punto en x=140 ocupa de 169 a 271.
    expect(acomodoDeRotulo(140, 102, false, 390)).toEqual({ corre: 0, vista: 1 });
    // Escritorio: «CAM 04» (154 px) a la izquierda de un punto en x=1349 ocupa de 1166 a 1320.
    expect(acomodoDeRotulo(1349, 154, true, 1440)).toEqual({ corre: 0, vista: 1 });
  });

  it("el texto que se saldría del lienzo se recorre hasta dejar 12 px de aire, sin mover su punto", () => {
    // Teléfono de 360 px: el aviso de soporte (198 px) a la izquierda de un punto en x=220 empezaría en −7.
    expect(acomodoDeRotulo(220, 198, true, 360)).toEqual({ corre: 19, vista: 1 });
    // Y a la derecha de un punto en x=1200, en un lienzo de 1440, un texto de 258 px terminaría en 1487.
    expect(acomodoDeRotulo(1200, 258, false, 1440)).toEqual({ corre: -59, vista: 1 });
    // Un texto más ancho que el lienzo se queda pegado a la izquierda, que es por donde se empieza a leer.
    expect(acomodoDeRotulo(100, 400, false, 360).corre).toBe(12 - 129);
  });

  it("el rótulo se apaga cuando su punto se acerca a la orilla del lienzo, y ya no se ve si el punto salió", () => {
    expect(acomodoDeRotulo(40, 102, false, 390).vista).toBe(1);
    expect(acomodoDeRotulo(20, 102, false, 390).vista).toBeCloseTo(0.5, 6);
    expect(acomodoDeRotulo(0, 102, false, 390).vista).toBe(0);
    expect(acomodoDeRotulo(-52, 102, false, 820).vista).toBe(0);
    // Lo mismo por la derecha.
    expect(acomodoDeRotulo(370, 142, true, 390).vista).toBeCloseTo(0.5, 6);
    expect(acomodoDeRotulo(430, 142, true, 390).vista).toBe(0);
  });

  it("el soporte hace un ciclo de 6 s: alerta, el pulso que viaja y resuelto; en pausa se queda en resuelto", () => {
    expect(cicloSoporte(0.5, false)).toEqual({ alerta: true, resuelto: false, viaje: -1 });
    const medio = cicloSoporte(2.4, false);
    expect(medio.alerta).toBe(true);
    expect(medio.viaje).toBeCloseTo(0.5, 6);
    expect(cicloSoporte(4, false)).toEqual({ alerta: false, resuelto: true, viaje: -1 });
    expect(cicloSoporte(6.5, false).alerta).toBe(true);
    expect(cicloSoporte(0.5, true)).toEqual({ alerta: false, resuelto: true, viaje: -1 });
  });

  it("el paso sale del avance vertical; con la tira horizontal (teléfono) se le suma lo que se deslizó", () => {
    expect(pasoDesde(0, 0, 6)).toBe(0);
    expect(pasoDesde(2.5, 0, 6)).toBe(2.5);
    expect(pasoDesde(9, 0, 6)).toBe(PASOS);
    expect(pasoDesde(-1, 0, 6)).toBe(0);
    // Apilado: el escenario mide dos pantallas (tope vertical 1) y la tira lleva del paso 1 al 6.
    expect(pasoDesde(0.5, 0, 1)).toBe(0.5);
    expect(pasoDesde(1, 2.5, 1)).toBe(3.5);
    expect(pasoDesde(0.4, 3, 1)).toBeCloseTo(0.4, 6);
    expect(pasoDesde(1, 9, 1)).toBe(PASOS);
  });

  it("lo bajado se cuenta en pasos: con pasos de una pantalla es lo mismo que contar pantallas", () => {
    expect(avanceVertical(0, 1000, 1000)).toBe(0);
    expect(avanceVertical(2500, 1000, 1000)).toBe(2.5);
    // Sin medir todavía (paso 0) cuenta pantallas, y sin pantalla no divide entre cero.
    expect(avanceVertical(500, 1000, 0)).toBe(0.5);
    expect(avanceVertical(500, 0, 0)).toBe(0);
  });

  it("con pasos más bajos que la pantalla, cada paso llega justo cuando su texto queda a media pantalla", () => {
    // Pantalla de 1000 px y pasos de 880: la portada mide una pantalla y el texto del paso k va centrado en su sección,
    // así que su centro está en 1000 + (k − 0.5) × 880 y queda a media pantalla al bajar 500 px menos.
    const alCentro = (k: number) => 1000 + (k - 0.5) * 880 - 500;
    expect(avanceVertical(alCentro(1), 1000, 880)).toBeCloseTo(1, 6);
    expect(avanceVertical(alCentro(2), 1000, 880)).toBeCloseTo(2, 6);
    expect(avanceVertical(alCentro(PASOS), 1000, 880)).toBeCloseTo(PASOS, 6);
    // Arriba de todo queda un poco antes del 0: el recorrido lo deja en la portada.
    expect(avanceVertical(0, 1000, 880)).toBeLessThan(0);
    expect(pasoDesde(avanceVertical(0, 1000, 880), 0, 6)).toBe(0);
  });

  it("apilado: el texto de la portada se apaga mientras llegan las tarjetas y ya no se ve cuando lo empujan", () => {
    // Con las tarjetas lejos (les faltan 96 px o más para llegar al pie de la portada) se ve entero, se haya bajado lo
    // que se haya bajado: sus botones siguen a la mano.
    expect(textoDePortada(-600)).toBe(1);
    expect(textoDePortada(-96)).toBe(1);
    const medio = textoDePortada(-32);
    expect(medio).toBeGreaterThan(0.3);
    expect(medio).toBeLessThan(0.7);
    // Cuando las tarjetas lo tocan ya casi no se ve, y con 32 px de empujón desaparece: en un teléfono chico el emblema
    // queda a menos de 20 px del titular, y un texto que sube todavía visible le pasa por encima.
    const alTocar = textoDePortada(0);
    expect(alTocar).toBeGreaterThan(0);
    expect(alTocar).toBeLessThan(0.25);
    expect(textoDePortada(32)).toBe(0);
    expect(textoDePortada(600)).toBe(0);
  });

  it("apilado: el empuje sale de dónde están la portada y la tira: lo que les falta a las tarjetas para llegar o lo que ya la subieron", () => {
    // Teléfono de 844 px: la portada fija ocupa la pantalla y la tira viene 300 px por debajo de su pie.
    expect(empujeDeTarjetas(0, 844, 1144)).toBe(-300);
    // Justo al tocarla.
    expect(empujeDeTarjetas(0, 844, 844)).toBe(0);
    // Ya la subieron 64 px: su caja asoma eso por encima de la pantalla y la tira va pegada a su pie.
    expect(empujeDeTarjetas(-64, 780, 780)).toBe(64);
    // El rebote de iOS al tope de la página baja todo un poco: sigue contando lo que falta, no un empujón.
    expect(empujeDeTarjetas(30, 874, 1401)).toBe(-527);
    // Con la barra del navegador escondida la pantalla mide más que la portada: las tarjetas ya se ven y aún no la tocan.
    expect(empujeDeTarjetas(0, 780, 800)).toBe(-20);
    // Las medidas llegan con decimales: una tira que por redondeo asoma un pelo sobre el pie no cuenta como empujón.
    expect(empujeDeTarjetas(0, 844, 843.6)).toBe(0);
  });

  it("apilado: el texto de la portada se apaga sin regresos y en pasos de 1/25, para no escribir un estilo en cada cuadro", () => {
    const vistos = new Set<number>();
    let antes = 1;
    for (let v = -140; v <= 60; v += 0.25) {
      const op = textoDePortada(v);
      expect(Math.abs(op * 25 - Math.round(op * 25))).toBeLessThan(1e-9);
      expect(op).toBeLessThanOrEqual(antes);
      antes = op;
      vistos.add(op);
    }
    expect(vistos.size).toBeLessThanOrEqual(26);
    expect(vistos.size).toBeGreaterThan(10);
  });

  it("apilado: a la portada la empujan las tarjetas: va pegada dentro de una antesala que mide lo que la tira deja libre", () => {
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");
    const desde = hoja.indexOf(`@media ${APILADO} {`);
    expect(desde).toBeGreaterThan(-1);
    const apilado = hoja.slice(desde);
    const regla = (clase: string) => new RegExp(`html\\[data-tienda="3d"\\]\\) \\.${clase} \\{([^}]*)\\}`).exec(apilado)?.[1] ?? "";
    // La antesala se queda con todo lo que la tira no ocupa: su orilla de abajo es la orilla de arriba de las tarjetas.
    expect(regla("antesala")).toMatch(/\bflex: 1 1 0;/);
    // La portada va pegada dentro de ella y sin margen propio: se suelta cuando las tarjetas llegan a su pie, mida lo
    // que mida la tira. Con un margen fijo, en un teléfono bajito las tarjetas llegaban antes y se encimaban.
    expect(regla("portada")).toMatch(/\bposition: sticky;/);
    expect(regla("portada")).not.toMatch(/margin-bottom/);
  });

  it("en la tira cada tarjeta cuenta un paso entero, aunque la última no alcance a pegarse a la orilla", () => {
    // Seis tarjetas cada 326 px en una tira que solo puede deslizarse 1586 px: la última se queda 44 px antes.
    const anclas = [0, 326, 652, 978, 1304, 1586];
    expect(tarjetaEnTira(0, anclas)).toBe(0);
    expect(tarjetaEnTira(326, anclas)).toBe(1);
    expect(tarjetaEnTira(489, anclas)).toBeCloseTo(1.5, 6);
    expect(tarjetaEnTira(1304, anclas)).toBe(4);
    expect(tarjetaEnTira(1445, anclas)).toBeCloseTo(4.5, 6);
    expect(tarjetaEnTira(1586, anclas)).toBe(5);
    // El rebote del scroll se sale de las orillas.
    expect(tarjetaEnTira(-30, anclas)).toBe(0);
    expect(tarjetaEnTira(1700, anclas)).toBe(5);
  });

  it("las anclas de la tira salen de dónde empieza cada tarjeta, y la última no pide más de lo que la tira da", () => {
    // Teléfono de 390 px: tarjetas de 314 px cada 326, con 16 px de margen; la tira se desliza 1586 px como mucho.
    expect(anclasDeTira([16, 342, 668, 994, 1320, 1646], 1586)).toEqual([0, 326, 652, 978, 1304, 1586]);
    // Escritorio: la tira no se desliza y todas las tarjetas comparten el ancla 0.
    expect(anclasDeTira([40, 280, 520], 0)).toEqual([0, 0, 0]);
    expect(anclasDeTira([], 300)).toEqual([]);
  });

  it("una tira que no se desliza (escritorio) o sin medir siempre está en su primera tarjeta", () => {
    expect(tarjetaEnTira(0, [0, 0, 0, 0, 0, 0])).toBe(0);
    expect(tarjetaEnTira(120, [])).toBe(0);
    expect(tarjetaEnTira(120, [0])).toBe(0);
  });

  it("dos tarjetas que caben juntas al final comparten ancla y no dividen entre cero", () => {
    expect(tarjetaEnTira(250, [0, 500, 500])).toBeCloseTo(0.5, 6);
    expect(tarjetaEnTira(500, [0, 500, 500])).toBe(2);
  });

  it("una pantalla que pinta a 30 cuadros por segundo no es un equipo lento: no se le baja la resolución", () => {
    // Un iPhone en ahorro de batería o un monitor de 30 Hz entregan un cuadro cada 33.3 ms aunque les sobre equipo;
    // con menos resolución seguirían en 30 cuadros y la escena solo quedaría borrosa.
    expect(juzgarRitmo(1 / 30, 2)).toBe("bien");
    expect(juzgarRitmo(1 / 30, 1.5)).toBe("bien");
    expect(juzgarRitmo(1 / 60, 2)).toBe("bien");
  });

  it("al equipo que de verdad no puede primero se le baja la resolución; ya en el mínimo, la escena se da por lenta", () => {
    expect(juzgarRitmo(0.045, 2)).toBe("bajar");
    expect(juzgarRitmo(0.045, 1.5)).toBe("bajar");
    expect(juzgarRitmo(0.09, 2)).toBe("bajar");
    // En el mínimo ya no hay qué bajar: un ritmo regular se tolera y uno muy malo cuenta para pasar al plano.
    expect(juzgarRitmo(0.045, 1)).toBe("bien");
    expect(juzgarRitmo(0.09, 1)).toBe("mala");
  });

  it("la escena se pinta a la densidad de la pantalla, con tope en 2, menos lo que el vigilante le haya quitado", () => {
    expect(resolucion(1, 0)).toBe(1);
    expect(resolucion(1.5, 0)).toBe(1.5);
    expect(resolucion(3, 0)).toBe(2);
    expect(resolucion(3, 0.5)).toBe(1.5);
    expect(resolucion(3, 1)).toBe(1);
    // Nunca por debajo de 1, y un navegador que no dice su densidad cuenta como 1.
    expect(resolucion(1.25, 0.5)).toBe(1);
    expect(resolucion(2, 5)).toBe(1);
    expect(resolucion(0, 0)).toBe(1);
  });

  /** Le pasa al vigilante cuadros de `ms` hasta que da su juicio: cuál fue, en cuántos cuadros y en cuántos segundos. */
  function hastaJuzgar(juzgar: ReturnType<typeof vigilante>, ms: number, razon: number) {
    for (let cuadros = 1; cuadros <= 2000; cuadros++) {
      const juicio = juzgar(ms / 1000, razon);
      if (juicio) return { juicio, cuadros, segundos: (cuadros * ms) / 1000 };
    }
    return { juicio: null, cuadros: 2000, segundos: 2 * ms };
  }

  it("el vigilante juzga cada 90 cuadros a un equipo que va a buen paso: segundo y medio a 60 por segundo, tres a 30", () => {
    expect(hastaJuzgar(vigilante(), 1000 / 60, 2)).toMatchObject({ juicio: "bien", cuadros: 90 });
    expect(hastaJuzgar(vigilante(), 1000 / 30, 2)).toMatchObject({ juicio: "bien", cuadros: 90 });
  });

  it("al equipo que va a tirones lo juzga por tiempo: a 6 cuadros por segundo decide a los 3 s y no a los 15", () => {
    // Dibujo por software en una pantalla de densidad 2 (escritorio remoto, aceleración apagada): 90 cuadros serían
    // un cuarto de minuto viendo la escena a tirones antes de bajarle la resolución.
    const lento = hastaJuzgar(vigilante(), 166, 2);
    expect(lento.juicio).toBe("bajar");
    expect(lento.segundos).toBeLessThanOrEqual(3.2);
    // Ya en el mínimo, dos juicios malos seguidos pasan al plano en vectores: son 6 s, no 18.
    const minimo = hastaJuzgar(vigilante(), 100, 1);
    expect(minimo.juicio).toBe("mala");
    expect(minimo.segundos).toBeLessThanOrEqual(3.2);
  });

  it("cuadros larguísimos seguidos son el ritmo del equipo y también cuentan: no se queda sin juzgar", () => {
    // Antes, un cuadro de un cuarto de segundo o más se tomaba siempre por un tirón suelto y no entraba en la cuenta:
    // el equipo al que TODOS los cuadros le tardan así nunca recibía juicio.
    const pesado = hastaJuzgar(vigilante(), 300, 2);
    expect(pesado.juicio).toBe("bajar");
    expect(pesado.segundos).toBeLessThanOrEqual(5);
    expect(hastaJuzgar(vigilante(), 300, 1).juicio).toBe("mala");
  });

  it("un tirón suelto, de cuando otra tarea ocupó al navegador un momento, no entra en la cuenta", () => {
    const juzgar = vigilante();
    let juicio: ReturnType<typeof juzgar> = null;
    let cuadros = 0;
    // Cinco tirones de casi un segundo, sueltos entre cuadros de 33 ms: si contaran, el promedio pasaría de 40 ms y
    // a una pantalla de 30 cuadros por segundo se le bajaría la resolución sin motivo. Sueltos no se suman entre sí
    // por muchos que sean: solo cuentan los que vienen uno tras otro.
    while (!juicio && cuadros < 200) juicio = juzgar(cuadros++ % 18 === 5 ? 0.9 : 1 / 30, 2);
    expect(juicio).toBe("bien");
    expect(cuadros).toBe(95);
  });

  it("cada juicio abre un tramo nuevo: los cuadros lentos de antes no pesan en el siguiente", () => {
    const juzgar = vigilante();
    expect(hastaJuzgar(juzgar, 166, 2).juicio).toBe("bajar");
    // Con menos resolución el equipo ya alcanza.
    expect(hastaJuzgar(juzgar, 1000 / 60, 1.5)).toMatchObject({ juicio: "bien", cuadros: 90 });
  });

  it("la escena decide con estas reglas y no lleva umbrales ni cuentas propias", () => {
    // La escena necesita WebGL y no corre aquí: lo que se puede cuidar es que siga decidiendo con lo ya probado.
    const fuente = readFileSync(join(__dirname, "escena.ts"), "utf8");
    expect(fuente).toMatch(/= vigilante\(\)/);
    expect(fuente).toMatch(/juzgar\(real, razon\)/);
    // La densidad se vuelve a leer al encuadrar: acercar con el zoom la cambia a media visita.
    expect(fuente.match(/resolucion\(window\.devicePixelRatio, rebaja\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(fuente).not.toMatch(/medio > 0\.\d/);
    // Cuántos cuadros junta y qué cuenta como tirón lo sabe el vigilante, no la escena.
    expect(fuente).not.toMatch(/real < 0\.\d/);
    expect(fuente).not.toMatch(/\.n < \d/);
  });
});
