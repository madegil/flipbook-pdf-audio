# VoxFolio — Flipping Book PDF con Audio Automático

Aplicación web interactiva que convierte cualquier archivo PDF en un libro digital con animación 3D de paso de página, detección automática de texto por página y narración por voz automática en el navegador.

## Características
- **Carga de cualquier PDF** mediante selector de archivo o arrastrar y soltar (*drag & drop*) usando PDF.js.
- **Detección automática de texto** página por página en orden de lectura, con panel lateral editable y exportación a `.txt`.
- **Generación automática de audio** mediante Web Speech API (`speechSynthesis`), con selector de voz, control de velocidad, reproducción automática al cambiar de página y avance automático al terminar.
- **Efecto de giro de página 3D** en vista de 1 o 2 páginas, atajos de teclado (`←`, `→`, `Espacio`) y sonido sutil de papel con Web Audio API.

## Uso
Abre `index.html` directamente en cualquier navegador moderno o sírvelo desde un servidor estático (por ejemplo, GitHub Pages).
