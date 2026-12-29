# Diseño de Libro Search

Un estante, no un panel: la portada identifica el libro y la interfaz se corre.

## Jerarquía
1. Buscador. Al entrar ocupa la pantalla; con resultados pasa a una fila.
2. Portadas con título, autor y dónde se puede leer.
3. Filtros y orden, al costado en PC y plegados en teléfono, para que la primera pantalla muestre libros.
4. Buscadores de cada sitio, al final. El estado de un catálogo aparece solo si falla.

## Decisiones
- **Color:** neutros y verde de Web-scrapping (sección Compras), para que las apps se sientan de la misma familia. El verde marca acción y filtro activo; el resto del color lo ponen las portadas. Claro u oscuro según el sistema.
- **Letra:** Bricolage Grotesque en títulos y Onest en texto, también de Web-scrapping.
- **Radios:** 4 px en portadas (son objetos), 8 en chips, 12 en controles, 16 en el buscador.
- **Sombra:** solo en portadas. Una portada levantada al pasar el mouse es el único movimiento de la grilla.
- **Título en español primero** cuando el catálogo tiene esa edición, con el original debajo.
- **Sin portada:** el título escrito sobre gris y "Sin portada". Nunca una portada inventada.
- **Portadas:** se piden al servicio de cada catálogo; no se copian al repo.
- **Número de serie** sobre la portada solo al agrupar por serie, donde el orden importa.
- **Ficha en panel lateral:** deja ver el listado y se cierra con Escape o atrás.

## Reglas de datos
- Se unen registros por identificador, o por título y apellido del primer autor. Sin autor no se une nada.
- Nada de años, géneros ni series deducidos: si el catálogo no lo tiene, no se muestra.

## Antes de dar por lista una pantalla
Revisarla a 390 y 1440 px, en claro y oscuro, con teclado, sin red y con un catálogo caído.
