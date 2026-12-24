import { clasificarMinutosLaborados, instanteEnFechaLocal, resumenJornada } from './resumen-jornada';

describe('resumenJornada', () => {
  const tz = 'America/Mexico_City';

  it('10-18 puntual', () => {
    const fecha = '2026-11-20';
    const entrada = instanteEnFechaLocal(fecha, '10:00', tz);
    const salida = instanteEnFechaLocal(fecha, '18:00', tz);
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '18:00', graciaMin: 15 },
      entradaReal: entrada,
      salidaReal: salida,
      tz,
    });
    expect(r.retardoMin).toBe(0);
    expect(r.minutosLaborados).toBe(480);
    expect(r.minutosOrdinarios).toBe(480);
    expect(r.minutosExtra).toBe(0);
    expect(r.abierta).toBe(false);
  });

  it('10:20-18 retardo 20', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '18:00', graciaMin: 15 },
      entradaReal: instanteEnFechaLocal(fecha, '10:20', tz),
      salidaReal: instanteEnFechaLocal(fecha, '18:00', tz),
      tz,
    });
    expect(r.retardoMin).toBe(20);
    expect(r.minutosLaborados).toBe(460);
  });

  it('citado 6-12 llego 6:20: retardo 20, ~3h40 extra, 2h ordinarias', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '06:00', horaSalida: '12:00', graciaMin: 0 },
      entradaReal: instanteEnFechaLocal(fecha, '06:20', tz),
      salidaReal: instanteEnFechaLocal(fecha, '12:00', tz),
      tz,
    });
    expect(r.retardoMin).toBe(20);
    expect(r.minutosLaborados).toBe(340);
    expect(r.minutosOrdinarios).toBe(120); // 10-12
    expect(r.minutosExtra).toBe(220); // 6:20-10:00
  });

  it('nocturno 22:00-06:00 cruzando medianoche', () => {
    const fecha = '2026-11-20';
    const entrada = instanteEnFechaLocal(fecha, '22:00', tz);
    const salida = instanteEnFechaLocal('2026-11-21', '06:00', tz);
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '22:00', horaSalida: '06:00', graciaMin: 15 },
      entradaReal: entrada,
      salidaReal: salida,
      tz,
    });
    expect(r.minutosLaborados).toBe(480);
    expect(r.minutosOrdinarios).toBe(0);
    expect(r.minutosExtra).toBe(480);
    expect(r.minutosNocturnos).toBeGreaterThan(0);
  });

  it('extendido a las 20:00', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '20:00', graciaMin: 15 },
      entradaReal: instanteEnFechaLocal(fecha, '10:00', tz),
      salidaReal: instanteEnFechaLocal(fecha, '20:00', tz),
      tz,
    });
    expect(r.minutosLaborados).toBe(600);
    expect(r.minutosOrdinarios).toBe(480);
    expect(r.minutosExtra).toBe(120);
  });

  it('recortado a las 15:00 con salida anticipada', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '15:00', graciaMin: 15 },
      entradaReal: instanteEnFechaLocal(fecha, '10:00', tz),
      salidaReal: instanteEnFechaLocal(fecha, '15:00', tz),
      tz,
    });
    expect(r.minutosLaborados).toBe(300);
    expect(r.minutosOrdinarios).toBe(300);
    expect(r.salidaAnticipadaMin).toBe(0); // salio a la citada recortada
  });

  it('no checo salida: abierta y sin minutos pagables', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '18:00', graciaMin: 15 },
      entradaReal: instanteEnFechaLocal(fecha, '10:00', tz),
      salidaReal: null,
      tz,
    });
    expect(r.abierta).toBe(true);
    expect(r.minutosLaborados).toBe(0);
  });

  it('capas planeado/real/pagable presentes', () => {
    const fecha = '2026-11-20';
    const r = resumenJornada({
      horario: { fecha, horaEntrada: '10:00', horaSalida: '18:00' },
      entradaReal: instanteEnFechaLocal(fecha, '10:00', tz),
      salidaReal: instanteEnFechaLocal(fecha, '18:00', tz),
      tz,
    });
    expect(r.capas.planeado.entrada).toBe('10:00');
    expect(r.capas.real.entrada).toBeTruthy();
    expect(r.capas.pagable.laborados).toBe(480);
  });

  it('la cuenta por cuartos de hora da lo mismo que minuto por minuto, con segundos, medianoche y cambio de horario', () => {
    const casos: Array<[string, string, string]> = [
      ['America/Mexico_City', '2026-12-21T13:07:42.350Z', '2026-12-22T09:31:05.000Z'],
      // Tijuana adelanta el reloj el 8 de marzo de 2026 a las 2:00.
      ['America/Tijuana', '2026-03-08T04:12:33.000Z', '2026-03-08T17:44:10.000Z'],
    ];
    for (const [zona, desde, hasta] of casos) {
      const inicio = Date.parse(desde);
      const fin = Date.parse(hasta);
      let ordinarios = 0;
      let nocturnos = 0;
      let total = 0;
      for (let ms = inicio; ms < fin; ms += 60_000) {
        const [h, m] = new Date(ms).toLocaleTimeString('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
        const min = h * 60 + m;
        total += 1;
        if (min >= 600 && min < 1080) ordinarios += 1;
        if (min >= 1320 || min < 360) nocturnos += 1;
      }
      const r = clasificarMinutosLaborados([{ inicio, fin }], {
        rangoNormal: { inicio: '10:00', fin: '18:00' },
        franjaNocturna: { inicio: '22:00', fin: '06:00' },
        esFestivo: false,
        esDiaDescanso: false,
        tz: zona,
      });
      expect(r).toMatchObject({ minutosOrdinarios: ordinarios, minutosExtra: total - ordinarios, minutosNocturnos: nocturnos });
    }
  });
});
