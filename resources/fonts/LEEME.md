# Fuentes

Las tres familias del sitio (Sora, Manrope y JetBrains Mono, todas con licencia SIL OFL)
se cargan ahora desde Google Fonts con el `<link>` de la cabecera de cada página.

Para servirlas desde aquí:

1. Descarga los `.woff2` y déjalos en esta carpeta.
2. Declara cada familia con `@font-face` al principio de `css/style.css`, por ejemplo:

   ```css
   @font-face {
     font-family: "Sora";
     src: url("../resources/fonts/Sora-Variable.woff2") format("woff2");
     font-weight: 200 700;
     font-display: swap;
   }
   ```

3. Elimina el `<link>` a `fonts.googleapis.com` de los cuatro HTML.

Para cambiar de tipografía basta con tocar `--f-display`, `--f-body` y `--f-mono` en `:root`.
