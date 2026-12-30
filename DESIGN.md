# Diseño de Libro Search

Un estante, no un panel: la portada identifica el libro y la interfaz se corre.

## Jerarquía
1. Buscador. Al entrar ocupa la pantalla; con resultados pasa a una fila.
2. Portadas con título, autor y dónde se puede leer.
3. Filtros y orden, al costado en PC y plegados en teléfono, para que la primera pantalla muestre libros.
4. Sitios: en la portada, en la pestaña "Enlaces por sitio" (un toque desde los resultados) y al pie, agrupados por estado como en Web-scrapping: con resultados, sin coincidencias, sin respuesta automática. Son parte central de la app: no se pliegan ni se esconden.

## Decisiones
- **Identidad propia:** logo de libro abierto, fondo blanco y azul `#1a73e8`, como venía la web. De Web-scrapping se toman las funciones (chips con cantidad, Afinar, rango doble, orden, "Ver más", buscadores por sitio), no los colores ni la letra.
- **Color:** el azul marca acción y filtro activo; el resto lo ponen las portadas.
- **Letra:** Arial en peso normal y medio. Sin fuentes externas: carga antes y no compite con las portadas.
- **Radios:** 4 px en portadas (son objetos), 8 en campos, píldora en botones, chips y buscador.
- **Sombra:** en portadas y en el buscador, que es la acción principal. Una portada levantada al pasar el mouse es el único movimiento de la grilla.
- **Título en español primero** cuando el catálogo tiene esa edición, con el original debajo.
- **Sin portada:** el título escrito sobre gris y "Sin portada". Nunca una portada inventada.
- **Portadas:** se piden al servicio de cada catálogo; no se copian al repo.
- **Número de serie** sobre la portada solo al agrupar por serie, donde el orden importa.
- **Acordeones:** el mismo chevron de los desplegables, a la derecha, en vez del triángulo del navegador, que cambia según el equipo.
- **Ficha en panel lateral:** deja ver el listado y se cierra con Escape o atrás.

## Reglas de datos
- Se unen registros por identificador, o por título y apellido del primer autor. Sin autor no se une nada.
- Nada de años, géneros ni series deducidos: si el catálogo no lo tiene, no se muestra.

## Antes de dar por lista una pantalla
Revisarla a 390 y 1440 px, con teclado, sin red y con un catálogo caído.
