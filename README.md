# VoxFolio Studio — Flipping Book Canvas PDF + Audio

Aplicación web modular con motor **HTML5 Canvas a 60 FPS** que transforma cualquier PDF en un libro interactivo con física de doblez de página, detección automática de texto y narración por voz.

## Arquitectura del proyecto
```text
├── index.html                  # Estructura principal y carga de módulos ES
└── src/
    ├── app.js                  # Controlador principal, temas, atajos y estado
    ├── core/
    │   ├── flipCanvas.js       # Motor HTML5 Canvas 60 FPS (arrastre de esquinas, sombras, zoom y adaptación exacta de PDFs)
    │   ├── pdfEngine.js        # Renderizado High-DPI con PDF.js, miniaturas y extracción de texto en orden de lectura
    │   └── audioEngine.js      # Motor de voz fragmentado (Web Speech API), ecualizador Canvas y SFX de papel
    └── styles/
        ├── theme.css           # Sistema de diseño con 3 temas (Studio Oscuro, Papel Cálido y Aurora Nocturna)
        └── layout.css          # Layout responsive, glassmorphism, riel de miniaturas y cajón lateral móvil
```

## Demo en vivo
Disponible en GitHub Pages: **https://madegil.github.io/flipbook-pdf-audio/**
