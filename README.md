# App Web con IA - UNETI

Interfaz web desarrollada con HTML, CSS y JavaScript puro para el PNF en Ingeniería en Informática de la Universidad Experimental de las Telecomunicaciones e Informática (UNETI), conectada a la API de Google Gemini mediante una función serverless en Netlify.

## Características

- **Asistente contextualizado:** Configurado con rol académico orientado a la UNETI y al PNF en Ingeniería en Informática.
- **Memoria conversacional:** Mantiene los últimos 10 mensajes en memoria durante la sesión para dar continuidad a la charla.
- **Rotación automática de modelos:** Intenta en orden con una lista de modelos configurada si alguno presenta fallos o saturación.
- **Formato enriquecido:** Renderiza encabezados, listas, negritas, cursivas y tablas Markdown escapando HTML para evitar inyección de código.
- **API Key protegida:** Las peticiones pasan por `/.netlify/functions/chat`, donde se lee `GEMINI_API_KEY` desde las variables de entorno del servidor.

## Estructura del proyecto

```text
├── index.html
├── styles.css
├── netlify.toml
├── package.json
├── js/
│   └── app.js
└── netlify/
    └── functions/
        └── chat.js
```

## Elaborado por

- **Ana Contreras** - CI 17205680
- **Diana Sierra** - CI 30730461