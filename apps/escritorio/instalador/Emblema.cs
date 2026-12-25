using System;
using System.Collections.Generic;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;

namespace Nexara
{
    /// <summary>
    /// El emblema de NEXARA en vectores. En reposo está completo y flota; al instalar se desarma en sus 57 fragmentos,
    /// que giran alrededor y regresan a su lugar conforme avanza la instalación.
    /// </summary>
    sealed class Emblema
    {
        const double Ancho = 203.3, Alto = 225.8, Escala = 1.12;

        sealed class Fragmento
        {
            public Path Forma;
            public double Angulo, Lejos, Giro, Talla, Turno, Cx, Cy;
            public TranslateTransform Lugar = new TranslateTransform();
            public RotateTransform Vuelta = new RotateTransform();
            public ScaleTransform Tamano = new ScaleTransform();
        }

        readonly Canvas cuerpo = new Canvas { Width = Ancho, Height = Alto };
        readonly Canvas solido = new Canvas(), base_ = new Canvas();
        readonly List<Fragmento> fragmentos = new List<Fragmento>();
        readonly TranslateTransform flote = new TranslateTransform();
        readonly Ellipse luz, onda;
        readonly ScaleTransform ondaTalla = new ScaleTransform();
        readonly bool quieto = !SystemParameters.ClientAreaAnimation;

        public Emblema(Canvas escena, IEnumerable<string> datos)
        {
            double cx = escena.Width / 2, cy = escena.Height / 2;
            luz = new Ellipse
            {
                Width = 460, Height = 460,
                Fill = new RadialGradientBrush(new GradientStopCollection {
                    new GradientStop(Color.FromArgb(70, 60, 150, 160), 0), new GradientStop(Color.FromArgb(24, 40, 110, 130), .5), new GradientStop(Color.FromArgb(0, 20, 60, 80), 1) }),
            };
            Poner(escena, luz, cx - 230, cy - 230);
            onda = new Ellipse
            {
                Width = 300, Height = 300, StrokeThickness = 1.5, Opacity = 0, Stroke = new SolidColorBrush(Color.FromRgb(0x7F, 0xE0, 0xC8)),
                RenderTransformOrigin = new Point(.5, .5), RenderTransform = ondaTalla,
            };
            Poner(escena, onda, cx - 150, cy - 150);

            var grados = new Dictionary<string, Brush>();
            var r = new Random(20261225);
            foreach (var linea in datos)
            {
                var c = linea.Split('|');
                if (c[0] == "D")
                {
                    var g = new LinearGradientBrush { MappingMode = BrushMappingMode.Absolute, StartPoint = new Point(N(c[2]), N(c[3])), EndPoint = new Point(N(c[4]), N(c[5])) };
                    for (var i = 0; i < 3; i++) g.GradientStops.Add(new GradientStop(Tono(c[6 + i]), i / 2.0));
                    g.Freeze();
                    grados[c[1]] = g;
                }
                else if (c[0] == "P")
                {
                    var relleno = c[3] != "" ? grados[c[3]] : new SolidColorBrush(Tono(c[2]));
                    (c[1] == "oscuro" ? base_ : solido).Children.Add(new Path { Data = Geometry.Parse(c[4]), Fill = relleno });
                }
                else if (c[0] == "F")
                {
                    var f = new Fragmento { Cx = N(c[3]), Cy = N(c[4]) };
                    f.Angulo = Math.Atan2(f.Cy - Alto / 2, f.Cx - Ancho / 2) + (r.NextDouble() - .5) * .9;
                    f.Lejos = 105 + r.NextDouble() * 62;
                    f.Giro = (r.NextDouble() - .5) * 260;
                    f.Talla = .42 + r.NextDouble() * .3;
                    // El armado da la vuelta al hexágono, empezando arriba.
                    var vuelta = (Math.Atan2(f.Cy - Alto / 2, f.Cx - Ancho / 2) + Math.PI * 2.5) % (Math.PI * 2);
                    f.Turno = Math.Min(.86, vuelta / (Math.PI * 2) * .82 + r.NextDouble() * .06);
                    f.Vuelta.CenterX = f.Tamano.CenterX = f.Cx;
                    f.Vuelta.CenterY = f.Tamano.CenterY = f.Cy;
                    Brush color = c[2] != "" ? grados[c[2]] : new SolidColorBrush(Tono(c[1]));
                    f.Forma = new Path
                    {
                        // El filo del mismo color tapa la rendija entre dos fragmentos ya acomodados.
                        Data = Geometry.Parse(c[5]), Fill = color, Stroke = color, StrokeThickness = .5, StrokeLineJoin = PenLineJoin.Round, Opacity = 0,
                        RenderTransform = new TransformGroup { Children = { f.Tamano, f.Vuelta, f.Lugar } },
                    };
                    fragmentos.Add(f);
                }
            }
            cuerpo.Children.Add(base_);
            cuerpo.Children.Add(solido);
            foreach (var f in fragmentos) cuerpo.Children.Add(f.Forma);
            cuerpo.RenderTransform = new TransformGroup { Children = { new ScaleTransform(Escala, Escala), flote } };
            Poner(escena, cuerpo, cx - Ancho * Escala / 2, cy - Alto * Escala / 2);
        }

        /// <param name="t">Segundos desde que abrió la ventana.</param>
        /// <param name="abierto">0 = logotipo entero; 1 = desarmado.</param>
        /// <param name="avance">Avance de la instalación, de 0 a 1: cuánto se ha vuelto a armar.</param>
        /// <param name="fiesta">Segundos desde que terminó, o negativo si no ha terminado.</param>
        public void Pintar(double t, double abierto, double avance, double fiesta)
        {
            if (quieto) t = 0;
            flote.Y = Math.Sin(t * 1.1) * 5;
            luz.Opacity = .85 + Math.Sin(t * .9) * .15;
            var entero = abierto <= 0 || fiesta >= 0;
            solido.Opacity = entero ? 1 : 0;
            base_.Opacity = entero ? 1 : 1 - .55 * Suave(abierto) * (1 - avance);
            foreach (var f in fragmentos)
            {
                if (entero) { f.Forma.Opacity = 0; continue; }
                var llego = Suave((avance - f.Turno) / .14);
                var fuera = Suave(abierto) * (1 - llego);
                var a = f.Angulo + t * .16 * (1 - llego);
                // Órbita alrededor del centro del emblema: el fragmento va de su lugar a ella.
                f.Lugar.X = (Ancho / 2 + Math.Cos(a) * f.Lejos - f.Cx) * fuera;
                f.Lugar.Y = (Alto / 2 + Math.Sin(a) * f.Lejos * 1.05 - f.Cy) * fuera;
                f.Vuelta.Angle = (f.Giro + t * 14) * fuera;
                f.Tamano.ScaleX = f.Tamano.ScaleY = 1 - (1 - f.Talla) * fuera;
                f.Forma.Opacity = 1 - .45 * fuera;
            }
            var o = fiesta >= 0 && !quieto ? Math.Min(1, fiesta / 1.1) : 1;
            onda.Opacity = (1 - o) * .8;
            ondaTalla.ScaleX = ondaTalla.ScaleY = .7 + Suave(o) * .75;
        }

        public static double Suave(double x)
        {
            x = Math.Max(0, Math.Min(1, x));
            return 1 - Math.Pow(1 - x, 3);
        }

        static void Poner(Canvas en, UIElement que, double x, double y)
        {
            Canvas.SetLeft(que, x);
            Canvas.SetTop(que, y);
            en.Children.Add(que);
        }
        static double N(string s) => double.Parse(s, CultureInfo.InvariantCulture);
        static Color Tono(string s) => (Color)ColorConverter.ConvertFromString(s);
    }
}
