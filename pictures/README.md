# Archivo mensual de fotos

Sube las fotos reales directamente a este directorio usando una carpeta por mes:

```text
pictures/
└── 2026/
    └── 12/
        ├── 2026-12-03_primera-noche.jpg
        ├── 2026-12-03_primera-noche.json   # opcional
        └── concierto.webp
```

También se acepta el formato corto `pictures/2026-12/`.

Formatos admitidos: JPG, JPEG, PNG, WebP, AVIF y GIF.

La fecha sale del JSON opcional. Si no existe, se usa un prefijo
`YYYY-MM-DD_` del nombre; como último recurso se usa el día 1 del mes de la
carpeta. El título se genera a partir del nombre del archivo.

Para personalizar una foto, crea un JSON con el mismo nombre:

```json
{
  "title": "Primera noche",
  "date": "2026-12-03",
  "caption": "La canción equivoca, la compañía correcta.",
  "location": "San Salvador",
  "chapter": "hogar",
  "alt": "Alv y Sofía abrazados bajo luces rojas"
}
```

Capítulos válidos: `inicio`, `carreteras`, `hogar`, `después`.

Cada push que agregue fotos activa un nuevo build y publica el archivo. Hasta
que exista la primera foto válida, la web muestra contenido de demostración.
Después, reemplaza automáticamente los demos por las fotos del repositorio.

Usa copias optimizadas cuando sea posible. Evita subir originales gigantes;
objetivo recomendado: menos de 5 MB por imagen.
