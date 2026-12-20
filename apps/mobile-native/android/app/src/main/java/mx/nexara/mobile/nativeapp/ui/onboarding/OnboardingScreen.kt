package mx.nexara.mobile.nativeapp.ui.onboarding

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAdaptable
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTopeLegible
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

private data class OnboardingSlide(
    val icon: ImageVector,
    val title: String,
    val subtitle: String,
    val accent: Color,
    val accentSoft: Color,
)

/** Las tres hojas de bienvenida; los colores salen del tema (claro u oscuro). */
@Composable
private fun slidesDeBienvenida(): List<OnboardingSlide> = listOf(
    OnboardingSlide(
        icon = NxGlyph.WORKSITE.icon,
        title = "Tus actividades",
        subtitle = "Recibe tus servicios y proyectos, registra entrada y salida con ubicación, y sube evidencias con foto y PDF.",
        accent = NxColors.BrandDark,
        accentSoft = NxColors.BrandSoft,
    ),
    OnboardingSlide(
        icon = NxGlyph.ATTENDANCE.icon,
        title = "Asistencia y comida",
        subtitle = "Registra tu jornada con GPS y registra tu hora de comida; fuera del horario de 15:00 a 16:00, tu jefe revisa la justificación.",
        accent = NxColors.InfoText,
        accentSoft = NxColors.InfoSoft,
    ),
    OnboardingSlide(
        icon = NxGlyph.CHAT.icon,
        title = "Equipo conectado",
        subtitle = "Chat en tiempo real, avisos al instante y la revisión de tus evidencias por tus superiores.",
        accent = NxColors.CategoryMagenta,
        accentSoft = NxColors.CategoryMagenta.copy(alpha = 0.14f),
    ),
)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun OnboardingScreen(
    onFinish: () -> Unit,
) {
    val slides = slidesDeBienvenida()
    val pagerState = rememberPagerState(pageCount = { slides.size })
    val scope = rememberCoroutineScope()
    val isLastPage = pagerState.currentPage == slides.lastIndex

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(NxColors.BrandSoft, NxColors.Surface, NxColors.Card),
                ),
            )
            // Borde a borde: «Omitir» y «Siguiente» no deben quedar bajo la barra de estado ni la de gestos.
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        TextButton(
            onClick = onFinish,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 8.dp, end = 4.dp)
                .heightIn(min = 48.dp),
        ) {
            Text(
                "Omitir",
                color = NxColors.Fg2,
                style = MaterialTheme.typography.labelLarge,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .nxTopeLegible(NxAdaptable.TOPE_BIENVENIDA)
                .padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(72.dp))

            HorizontalPager(
                state = pagerState,
                modifier = Modifier.weight(1f),
            ) { page ->
                OnboardingSlideContent(slide = slides[page])
            }

            Row(
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(bottom = 24.dp),
            ) {
                slides.forEachIndexed { index, slide ->
                    val selected = pagerState.currentPage == index
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 4.dp)
                            .height(if (selected) 8.dp else 6.dp)
                            .width(if (selected) 24.dp else 8.dp)
                            .clip(CircleShape)
                            .background(
                                if (selected) slide.accent else NxColors.Muted.copy(alpha = 0.3f),
                            ),
                    )
                }
            }

            Button(
                onClick = {
                    if (isLastPage) {
                        onFinish()
                    } else {
                        scope.launch {
                            pagerState.animateScrollToPage(pagerState.currentPage + 1)
                        }
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = NxColors.Brand,
                    contentColor = Color.White,
                ),
            ) {
                Text(
                    if (isLastPage) "Comenzar" else "Siguiente",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                )
            }

            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun OnboardingSlideContent(slide: OnboardingSlide) {
    Column(
        modifier = Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(140.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(
                    Brush.linearGradient(
                        colors = listOf(slide.accentSoft, NxColors.Card),
                    ),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = slide.icon,
                contentDescription = null,
                tint = slide.accent,
                modifier = Modifier.size(64.dp),
            )
        }

        Spacer(Modifier.height(40.dp))

        Text(
            text = slide.title,
            style = MaterialTheme.typography.headlineSmall,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
        )

        Spacer(Modifier.height(12.dp))

        Text(
            text = slide.subtitle,
            style = MaterialTheme.typography.bodyLarge,
            color = NxColors.Fg2,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
    }
}
