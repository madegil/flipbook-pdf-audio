# Lector Interactivo PDF con Audio (Vista Usuario + Admin)

Aplicación web sin marca (*white-label*) con motor **HTML5 Canvas a 60 FPS**, detección automática de texto por página, narración por voz y panel de administración con registro completo de actividad y soporte para **Supabase**.

## Arquitectura del proyecto
```text
├── index.html                      # Estructura principal y carga de módulos ES
├── supabase/
│   └── schema.sql                  # Script SQL para crear tablas y políticas en Supabase
└── src/
    ├── app.js                      # Controlador de vistas Usuario y Admin
    ├── config/
    │   └── supabaseConfig.js       # Credenciales opcionales por defecto para Supabase
    ├── core/
    │   ├── storageService.js       # Adaptador dual: Supabase (nube) + IndexedDB/localStorage (modo local)
    │   ├── flipCanvas.js           # Motor HTML5 Canvas 60 FPS (arrastre de esquinas, zoom, sombras)
    │   ├── pdfEngine.js            # Renderizado High-DPI con PDF.js y extracción de texto
    │   └── audioEngine.js          # Motor de voz fragmentado, ecualizador y SFX de papel
    └── styles/
        ├── theme.css               # Sistema de diseño con 3 temas visuales
        └── layout.css              # Layout responsive, lector y panel de administración
```

## Conexión con Supabase
1. Ejecuta el contenido de `supabase/schema.sql` en el **SQL Editor** de tu proyecto Supabase.
2. En la web, cambia a la vista **Admin**, pulsa **Configurar Supabase** y pega tu `Project URL` y `Anon Public Key` (o colócalos en `src/config/supabaseConfig.js`).

## Demo en vivo
**https://madegil.github.io/flipbook-pdf-audio/**
