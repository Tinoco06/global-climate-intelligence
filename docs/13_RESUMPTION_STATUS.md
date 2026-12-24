# 13 — Estado de retomada del trabajo (2026-12-16)

Documento operativo, no normativo. Resume dónde se detuvo la sesión anterior y qué falta para continuar sin releer todo `docs/`. Si contradice un ADR o un documento numerado, manda el ADR o el documento; este archivo solo registra el estado.

Fechas: la sesión anterior trabajó el 2026-12-16 hora local (2026-12-17 UTC). Los documentos llevan fecha UTC.

## 0. Estado de implementación (actualizado 2026-12-16, segunda sesión)

El propietario autorizó WP1, WP2, WP3, la base web con datos sintéticos y la descarga de SPI-3 2026, condicionada a verificar antes los archivos. Resultado:

| Pieza | Estado | Verificación ejecutada |
|---|---|---|
| WP1: entorno y estructura | Hecho. `engine/` con uv, Python 3.12.16 y dependencias fijadas (`uv.lock`). `web/` con Vite 8.4.4, React 19.3.1, MapLibre 6.22.0, TypeScript 7.0.2 y Vitest 5.1.2. `.gitignore` para `data/`, `web/public/data/`, venv y `node_modules`. | `uv sync`, `npm install` |
| WP2: evidencia | Hecho. `reference/` contiene los scripts verbatim (SHA-256 iguales a doc 10 §3.1), goldens solo SPI y manifiestos de fuente. No incluye humedad del suelo. | `reference/SHA256SUMS`; grep sin coincidencias de `smang` |
| WP3: motor | Hecho. Módulos `config`, `rangeio`, `sources`, `extract`, `boundaries`, `zonal` (M3), `validate` (allow-list, guard de humedad del suelo, dekads, checksums, goldens), `package`, `synthetic` y `cli`. | `uv run pytest`: 26 pasan |
| Verificación previa y descarga | Hecho. `gci-engine plan` comprobó listado, HEAD, `Accept-Ranges`, versiones 3.0.0 y 2.0.0, malla y dekads. Los ETag son idénticos a los de la auditoría. La licencia CC BY 4.0 figura en los atributos `09_LICENSE` y `10_CITATION_STATEMENT` de los archivos. Se transfirieron 219.3 MB (ERA5 114.2 y CHIRPS 105.1). Las extracciones verbatim, con su SHA-256, están en `data/original/gdo/` y `fetch_log.jsonl`. | `reference/source-manifests/` |
| Paquete real `hnd-2026-241729fafc` | Hecho. Goldens del 2026-10-21: CHIRPS −1.085426 y ERA5 −0.653922, con \|diff\| ≤ 2.2·10⁻⁷. Las áreas de Honduras, Choluteca y Valle y los equivalentes de celda coinciden con ADR-0012 y doc 10. | `gci-engine build`, `gci-engine verify` |
| Base web | Hecha. Mapa, explorador, territorio (Choluteca y Valle), comparación lado a lado, evidencia del asistente (8 herramientas con ids de evidencia), perspectivas (no disponible), fuentes y limitaciones. Verificación SHA-256 en el navegador. Muestra un banner si el paquete es sintético. | `npm test`: 34 pasan. `npm run build` sin errores. Revisión en navegador con el paquete real: cero peticiones fuera del origen, consola sin errores. |

Ejecución local: ver `README.md`. El servidor de desarrollo usa el puerto **5180**, porque el 5173 está ocupado por otro proyecto del propietario.

Limitaciones conocidas de esta entrega:
- La IA del asistente no está conectada. Falta el proxy de desarrollo de ADR-0016 y las decisiones DEC-10 y DEC-17.
- No hay base de evidencia curada, así que el asistente no emite recomendaciones.
- No hay fuente de perspectivas estacionales (falta ADR-0017).
- El mapa colorea valores redondeados a 0.001 y las estadísticas usan valores sin redondear. En un borde exacto de clase puede haber una diferencia de una clase entre ambos.
- No se probó la reproducción en una máquina limpia.
- La revisión visual móvil la hizo el subagente con el paquete sintético.

Registro de asignación de modelos (regla D10 del propietario):

| Tarea | Modelo |
|---|---|
| Lectura de docs, rescate de transcripts e inventario de `/tmp` (primera sesión de retomada) | `claude-sonnet-5-5` ×3 y `claude-haiku-5-5` ×3 (verificado en los metadatos de los subagentes) |
| Motor, contrato de datos, verificación de fuentes, descarga, tests científicos y revisión | `claude-opus-5-5` |
| Base web (React/MapLibre, pruebas Vitest) | `claude-sonnet-5-5`, revisada por `claude-opus-5-5` |

### Rediseño de interfaz (2026-12-16, tercera entrega)

- **Navegación:** Explorar, Riesgos climáticos, Territorio, Comparar, Perspectivas e Inteligencia. "Fuentes y método" queda aparte, en la barra superior.
- **Jerarquía:**
  1. Titular con lo que ocurre, calculado del paquete (p. ej. "51 % del área de Honduras está más seca de lo normal"), y estado de los datos.
  2. Mapa y selección.
  3. Indicadores de la región.
  4. Evolución, departamentos a vigilar y fuentes.
- **Mapa:**
  - Límites departamentales en blanco y el país en azul marino.
  - Tooltip con departamento, valor y clase.
  - Contorno al pasar el cursor y en la selección.
  - Celda fijada.
  - Leyenda divergente compacta en una esquina sin datos (Nicaragua).
- **Riesgos climáticos:** ranking por departamento. La evaluación de impactos productivos se identifica como "en preparación", sin simular resultados.
- **Identidad:** azul marino institucional sobre blancos rotos fríos. El color saturado se reserva para los datos.
- **Tipografía:** Public Sans, autoalojada (OFL, `@fontsource-variable/public-sans` 5.3.1), con cifras tabulares.
- **Paleta SPI ajustada:** se validó con el script de la skill `dataviz`. Separación entre clases adyacentes: ΔE ≥ 15.8 con visión normal y ≥ 14.1 con daltonismo.
- **Corrección científica:** el mapa ya no clasifica valores redondeados. Usa las clases calculadas por el motor (esquema 1.1, enmienda de ADR-0015).
- **Responsive:** diseño apilado por debajo de 1180 px y barra de navegación en dos filas por debajo de 900 px.
- **Skills usadas:**
  - `frontend-design` (plugin oficial instalado): dirección visual y tipografía.
  - `dataviz`: leyenda divergente, marcas y validación de paleta.
  - No se instalaron skills nuevas.
- **Three.js:** evaluado y descartado. El paquete no tiene relieve, el SPI es un índice 2D, y una superficie 3D añadiría peso (~600 KB) y distorsión perceptiva sin valor analítico.
- **Pruebas:**
  - Motor: 27 pytest.
  - Web: 37 Vitest y `npm run build` sin errores.
  - Revisión con datos reales a 1440×900, 1024×768 y 768×1024: sin errores de consola y sin peticiones fuera del origen.

### Lenguaje sencillo y perspectivas estacionales (2026-12-17, cuarta entrega)

- **Lenguaje:**
  - Todas las vistas muestran primero el lenguaje sencillo.
  - Cada métrica tiene un InfoTip con «Qué significa», «Qué nos dice», «Limitaciones» y el término técnico (`web/src/i18n/glossary.ts`).
  - La escala de clases del SPI usa los nombres de la guía de la OMM.
  - Un test impide afirmar que el indicador mide humedad del suelo, agua, cultivos o pérdidas.
- **Perspectivas:**
  - Pronóstico real para enero–marzo de 2027 de dos fuentes, mostradas por separado: IRI (calibrada) y NMME (sin calibrar), para lluvia y temperatura (ADR-0017).
  - Capa en el mapa con el escenario más probable.
  - Comparación entre fuentes con la diferencia de seguridad entre ambas.
  - Avisos de escala de 110 km.
  - Al lado, sin combinarlo, «lo que ya pasó» según el indicador de sequía.
  - El Foro del Clima de América Central y C3S figuran como evaluados y no integrados.
- **Riesgos:**
  - Mapa de factores con lo que hay y lo que falta.
  - Lectura regional con los datos uno al lado del otro.
  - Sin índice de riesgo y sin recomendaciones.
- **Pruebas:**
  - Motor: 32 pytest, incluido un lector NetCDF-3 propio probado con archivos construidos a mano.
  - Web: 53 Vitest y build sin errores.
  - Revisión en navegador con datos reales, sin errores de consola.
- **Asignación de modelos:**
  - Lenguaje sencillo e InfoTips: `claude-sonnet-5-5`, con el glosario redactado por `claude-opus-5-5`.
  - Evaluación de fuentes, motor, vista de perspectivas y riesgos: `claude-opus-5-5`.

### Observatorio con el mapa a pantalla completa (2026-12-17, quinta entrega)

- **Interfaz (ADR-0018):**
  - El mapa ocupa toda la ventana.
  - Encima flotan la barra superior, el riel de vistas, la leyenda, las herramientas del mapa y la línea de tiempo.
  - El panel es plegable en escritorio. En teléfono y tableta es una hoja inferior.
  - Hay tres alcances:
    - Honduras.
    - Uno de los 18 departamentos.
    - Corredor Seco: Choluteca y Valle lado a lado, sin límite dibujado ni estadística combinada.
  - La línea de tiempo avanza por dekad, con reproducción y sin interpolación. La ventana del pronóstico se marca aparte de las observaciones.
  - CHIRPS y ERA5 se ven lado a lado y con una cortinilla sobre el mapa. Nunca se combinan.
  - El tema oscuro es el predeterminado y hay un tema claro. El inglés está en beta.
  - La vista de inteligencia usa las herramientas de evidencia. La IA figura como no conectada.
- **Motor:** esquema 1.2 con `context.geojson`: países vecinos de Natural Earth, solo geometría, sin datos ni análisis.
- **Pruebas:**
  - Motor: 33 pytest.
  - Web: 151 Vitest y build sin errores.
  - Capturas en navegador de todas las vistas en escritorio, y de los estados principales en tableta, teléfono y tema claro. Consola sin errores.
- **Pendiente:** ver la sección «Open» de ADR-0018:
  - relieve 3D;
  - delimitación del Corredor Seco;
  - revisión del inglés;
  - 60 FPS en hardware real;
  - auditoría completa de accesibilidad;
  - encuadre en teléfonos.
- **Asignación de modelos:** `claude-opus-5-5`.

### Render del mapa y relieve (2026-12-17, sexta entrega)

- **Render (ADR-0019):**
  - Una capa WebGL 2 propia dentro de MapLibre dibuja los campos, recortada al polígono de Honduras.
  - Dos vistas de los mismos valores publicados:
    - «Suavizado» (predeterminada): interpola valores entre celdas vecinas y los colorea con una rampa continua.
    - «Celdas originales»: cada celda en la clase publicada, sin suavizar.
  - Los campos que solo traen clases nunca se interpolan. Tooltips, lectura y estadísticas leen siempre el valor publicado de la celda.
  - Paleta G de las siete clases SPI-3, con los mismos umbrales. Hace falta reconstruir el paquete para llevarla.
  - CHIRPS y ERA5 nunca están juntos en pantalla: uno sale por completo antes de que entre el otro.
  - Etiquetas de los 18 departamentos con control de colisiones, búsqueda en el mapa y calidad adaptativa.
  - Sin WebGL 2, un mapa estático de departamentos con la clase de su media publicada, marcado como resumen.
  - La ventana del contexto pasa a (−97, 6.5, −75.5, 23). Hace falta reconstruir `context.geojson`.
- **Relieve (ADR-0020, decisión del propietario):**
  - Elevación de dominio público (SRTM, GMTED2010 y ETOPO1) de los Terrain Tiles de AWS, descargada una sola vez.
  - Se sirve desde `web/public/terrain/`. El navegador verifica el SHA-256 de cada tesela.
  - Primera versión `hnd-dem-7854f43f1f`: 295 teselas, 12.10 MB publicados; 28.86 MB descargados.
  - Comandos: `python -m gci_engine.terrain plan | fetch | build | publish | verify`.
- **Rendimiento** (build de producción, navegador sin pantalla, CPU 6× más lenta, densidad 2; mediana de 3 corridas, antes → después; tiempo de cuadro p50 / p95 en ms):
  - Desplazar: 16.6 / 38.9 → 13.9 / 44.5.
  - Zoom: 16.7 / 44.5 → 36.1 / 64. Es el caso más débil, por el relieve.
  - Pasar el puntero: 30.6 / 66.7 → 24.9 / 64.
  - Reproducción: 2.8 / 11 → 2.8 / 19.5.
  - La variación entre corridas es grande. «Antes» no tenía relieve. Hay que medir en hardware real.
- **Pruebas:**
  - Motor: 129 pytest (96 del relieve).
  - Web: 224 Vitest y `tsc` sin errores.
- **Pendiente:** secciones «Open» de ADR-0019 y ADR-0020:
  - aprobar earcut como dependencia directa;
  - confirmar el suavizado y el relieve como predeterminados;
  - confirmar la convención en los bordes de clase;
  - máscara de tierra para el relieve en el mar;
  - 60 FPS en hardware real.
- **Asignación de modelos:** `claude-opus-5-5`.

### Diseño de interfaz, vidrio y movimiento (2026-12-17, séptima entrega)

- **Vidrio (ADR-0021):**
  - Dos densidades, según cuánto texto lleva la superficie.
  - Texto AA en el peor caso, en los dos temas.
  - Se vuelve sólido con calidad baja, sin `backdrop-filter`, con transparencia o contraste reducidos, y en la hoja del teléfono a pantalla completa.
- **Movimiento:**
  - Animaciones siempre activas, sin botón y sin seguir `prefers-reduced-motion`. Es decisión del propietario: «eliminame ese boton, esas animaciones siempre tienen que estar».
  - Riesgo aceptado: quien sea sensible al movimiento no puede apagarlas. La entrada dura unos 2,6 s.
  - Entrada: la cámara llega inclinada y se asienta sobre Honduras, y los datos aparecen desde el centro del país.
  - Una sombra suave levanta a Honduras del mapa. La cuadrícula está apagada por defecto.
- **Interfaz (4 agentes en paralelo):**
  - Leyenda más compacta, con marcas que no chocan. El cambio «Suavizado / Celdas originales» pasó al menú de capas, a pedido del propietario.
  - Tooltip más corto, que ya no queda debajo de la leyenda ni de las herramientas.
  - Tarjeta de lectura y línea de tiempo más bajas.
  - Riel y barra superior más limpios.
  - Panel sin tarjetas anidadas ni bordes de color. Gráficas con trazos finos.
- **En la máquina del propietario,** Windows tiene apagados los efectos de transparencia y de animación. Las animaciones se ven igual. El vidrio se ve sólido hasta activar los efectos de transparencia de Windows.
- **Pruebas:** 250 Vitest, `tsc` sin errores y build de producción (1,564 kB; sigue el aviso de tamaño). En el navegador, la entrada se reproduce con el sistema en «reducir movimiento».
- **Pendiente:**
  - medir el costo del vidrio por cuadro;
  - decidir si el vidrio también debe ignorar la transparencia reducida del sistema;
  - auditoría manual de accesibilidad.

### 3D como maqueta de Honduras (2026-12-18, novena entrega)

- **Mapa (ADR-0023, decisión 13):**
  - En 3D, Honduras es una maqueta: el relieve se exagera ×5 sobre una base de 2000 m, con un tablero plano alrededor. Los vecinos quedan en el tablero con su relieve impreso. El 2D no cambia.
  - El navegador genera el suelo 3D (`gci-block://`) a partir de los mosaicos publicados y verificados.
  - Paredes lisas en WebGL a lo largo del contorno exacto (`BlockWalls.ts`) tapan el escalonado de la malla de MapLibre. Llevan capas cada 500 m y, encima, el perfil del terreno en la frontera.
  - Las curvas de nivel se desvanecen entre el zoom 9.6 y el 10.4.
  - El chip «Relieve ×5 (exagerado)» ya no se despliega. El menú de capas conserva solo la línea de créditos de elevación (pedido del propietario).
- **Revisión:** la salida a 2D funciona aunque la cámara no se mueva; la apertura ya no salta. También se corrigieron el imán sobre las ventanas del mapa y el indicador del control segmentado.
- **Pruebas:** 344 Vitest y `tsc` sin errores. Capturas en tema oscuro y claro, de país y de departamento, sin errores de consola ni peticiones externas.
- **Pendiente:**
  - en el Golfo de Fonseca, el canal entre la Isla Zacate Grande y tierra firme muestra una franja rayada en la vista de Choluteca (ADR-0023, «Open»);
  - decidir si el crédito de elevación se queda en el menú de capas;
  - commit y push, con la aprobación del propietario.

### Rediseño cinematográfico: 3D, vidrio y cuatro secciones (2026-12-17, octava entrega)

- **Mapa (ADR-0023):**
  - Abre en «3D Terreno» y recuerda la elección. «2D Científico» muestra los mismos datos, plano y con el norte arriba.
  - Cámara inclinada a 55° sobre el país y a 60° sobre un departamento o el Corredor Seco. Encuadre propio (`tiltedFit.ts`), porque `fitBounds` de MapLibre ignora la inclinación.
  - Luz: sombra neutra sobre Honduras, para no alterar el color del dato. Alrededor, tres luces que marcan las crestas. Cielo y bruma por tema.
  - Curvas de nivel cada 250 m, con 1000 y 2000 m resaltadas. Las genera el motor desde los mosaicos publicados y se verifican con SHA-256. Solo se ven en 3D.
  - Se queda en 2D sin paquete de relieve, al comparar fuentes y en calidad baja, y dice por qué.
- **Interfaz (5 agentes en paralelo):**
  - Paleta obsidiana del brief. El texto secundario sube a `#ADBCC6`: el `#8D9DA8` del brief no llega a AA sobre vidrio.
  - Vidrio siempre, también con la transparencia del sistema reducida (decisión del propietario).
  - Botones redondos de vidrio con brillo turquesa, control segmentado con píldora deslizante y un leve imán hacia el ratón.
  - Cuatro secciones: Panorama, Monitoreo (Riesgos climáticos, Corredor Seco, Comparar fuentes), Perspectivas, Inteligencia. Fuentes y método queda al pie del riel.
  - Sin la etiqueta «beta» en la barra superior. El menú de idioma sigue diciendo «English (beta)».
  - Cifras que cuentan hasta su valor (el lector de pantalla oye solo el valor final), líneas que se dibujan y barras que crecen.
- **Pruebas:**
  - 328 Vitest y 195 pytest del motor.
  - `tsc` sin errores y build de producción (1,587 kB; sigue el aviso de tamaño).
  - Capturas en escritorio (tema oscuro y claro) y en teléfono, sin errores de consola ni peticiones externas.
- **Pendiente:**
  - sincronizar la entrada de la interfaz con el mapa listo;
  - «Departamento» no cabe en teléfonos de 375 px;
  - en inglés, las etiquetas de la tarjeta de lectura saltan a dos filas;
  - volver a ejecutar `python -m gci_engine.terrain contours` después de cada publicación del relieve.

### Logo GCI de isohietas (2026-12-17, ADR-0022)

- **Marca:** tres isohietas abiertas forman una «G» alrededor de una barra y del punto de hoy. Es un SVG en línea con los colores del tema, así que funciona en los dos temas. El propietario la eligió entre tres conceptos («este es»).
- **Pantalla de carga:**
  - La marca se dibuja en unos 1,4 s: los arcos, la barra, el punto y una onda. La palabra GCI entra al lado.
  - Si el paquete llega antes, el espacio de trabajo espera el dibujo, como mucho 1,5 s desde que aparece la pantalla.
- **Vuelo:** con el paquete listo, la marca vuela a la barra superior en 600 ms con la API View Transitions. Un navegador sin esa API muestra el espacio de trabajo sin el vuelo.
- **Barra superior:**
  - Los primeros 5 s la marca está viva: un flujo recorre el arco exterior y el punto late. Después queda quieta.
  - Mientras el mapa se prepara, los arcos giran. Cuando está listo, cada arco termina su vuelta y frena en 1,2 s como mucho, sin saltos.
  - Al cambiar la fuente o la fecha, la marca da un pulso de 1,2 s. La reproducción de la línea de tiempo no pulsa en cada paso.
  - Con el puntero encima, los arcos se abren un poco y vuelven con un rebote.
- **Pestaña:** favicon SVG que sigue el tema claro u oscuro del sistema.
- **Movimiento:**
  - Como en ADR-0021, siempre activo, sin rama de movimiento reducido.
  - El movimiento automático de la barra, vuelo incluido, dura como mucho 5 s (WCAG 2.2.2).
  - El giro de carga dura lo que tarde el mapa en prepararse, más el frenado.
- **En la máquina del propietario,** a su pedido, se activaron los efectos de animación y de transparencia de Windows, que estaban apagados (ver la entrega anterior).
- **Pruebas:**
  - 283 Vitest, `tsc` sin errores y build de producción.
  - En el navegador (Playwright), con carga rápida, la transición empieza a los 1475 ms (tope de 1,5 s) y el vuelo dura 600 ms.
  - Los estados de la barra van en orden: gira, viva, y quieta a los 5 s. La flecha de la línea de tiempo dispara el pulso.
  - El frenado no salta: el ángulo sigue la curva prevista, con 1,5° de error como máximo.
  - Se comprobaron el tema claro y la pantalla de 390 px sin desbordes. La consola no muestra errores.
- **Revisión (typescript-reviewer):**
  - Aprobada, sin hallazgos críticos ni altos.
  - Se corrigieron cuatro puntos: el giro de carga paraba de golpe; el observador del mapa releía la página en cada cambio; el pulso dejaba un punto suelto; y el pulso saltaba en cada paso de la reproducción.
- **Integración con el rediseño cinematográfico (2026-12-18):** la marca entra en la barra nueva, se quitaron de `shell.css` las reglas de la marca anterior y la caída de entrada afecta solo al texto de la marca, para no mover la marca durante su vuelo. Después de integrar: 377 Vitest, `tsc` y build sin errores, y en el navegador la marca nueva en la barra, sus estados en orden y la consola sin errores.
- **Pendiente:** sigue abierto dónde se usa la marca fuera de la app: README, imagen para redes, informes impresos (ADR-0022).

### Integración, relieve local e historial (2026-12-19, décima entrega)

- **Integración (sin commit, por indicación del propietario):**
  - `feat/map-gpu-terrain-glass` (que incluye `feat/brand-logo`) y `feat/fetch-hardening` se fusionaron en `main` sin conflictos, con `git merge --no-commit`. La fusión sigue abierta.
  - Corrección en «Comparar fuentes»: el tirador del divisor se ubica en la zona del mapa que deja libre la interfaz (`MapEngine.clearArea`) y no puede quedar bajo los paneles.
- **Relieve:** se descargó y publicó en esta máquina con `python -m gci_engine.terrain plan|fetch|build|publish|contours|verify`.
  - Originales: 334 mosaicos, 28.86 MB. Solo fuentes SRTM, GMTED y ETOPO1.
  - Publicado: `hnd-dem-7854f43f1f`, idéntico al de la primera construcción.
  - La vista 3D funciona en el navegador sin peticiones externas.
- **Historial (decisiones del propietario del 2026-12-19, doc 04 §10.3 y enmienda 2.0.0 de ADR-0015):**
  - Piloto 2025: 201.5 MB y 83 peticiones en 7 min. Coherente con 2026 (malla, versión, licencia, fracción válida).
  - `crosscheck`: 24/24 medias de 2025 coinciden con el script verbatim `gci_zonal.py`, |Δ| ≤ 5·10⁻⁷.
  - Descarga 1991–2024 terminada el 2026-12-19 a las 23:46 UTC:
    - 68/68 archivos, 0 fallos, 0 revisados en el servidor, en 4 tramos de 2 GB.
    - Entre 18:48 y 21:32 UTC el servidor de Copernicus estuvo lento (tiempos agotados, conexiones cortadas). Los reintentos lo resolvieron sin perder datos.
    - Registro en `data/original/gdo/runs/`.
  - Paquete `hnd-1991-2026-0c74e8b858` (esquema 2.1.0, 58 MB):
    - 1991–2025 completos (36 dekads por fuente); 2026 hasta la última dekad del proveedor.
    - `verify` OK y goldens OK.
    - `crosscheck --n 36`: 72/72 dentro de 10⁻⁶, en 35 años y las dos fuentes, |Δ| máx 4.9·10⁻⁷.
    - Publicado en `web/public/data`.
  - El atributo `29_SW_VERSION` de ERA5 1991–2022 trae literalmente el texto «None». La limitación lo cita «tal como figura en el archivo»; hay prueba.
  - En el navegador:
    - Al abrir se cargan 36 archivos (≈ 3 MB).
    - Historial carga 35 `stats` más por fuente (≈ 5.3 MB; 0.1–0.2 s en local).
    - La matriz muestra 36 años, y las curvas, hasta 4 años con colores fijos. «Misma fecha» funciona con 2015 y 1997.
    - En el teléfono, la matriz se desplaza de lado dentro de su caja.
  - Motor (F3): paquete con esquema 2.0.0, `build --years`, `crosscheck`, limitaciones generadas (`baseline_in_sample`, `software_versions_differ`, `no_cross_year_statistics`). 369 pytest.
  - Web (F4–F5): carga por año verificada (`YearStore`), `yearView`, selector de año junto a la línea de tiempo, procedencia por año en Fuentes y pestaña «Historial» en Monitoreo:
    - matriz año × dekad (% del territorio con SPI-3 ≤ −1);
    - curvas anuales, cada año con un color fijo;
    - «Misma fecha en otros años».
  - Sin estadísticas entre años: una prueba bloquea textos de ranking o récord. 487 Vitest, `tsc` y build OK. Probado en el navegador con el paquete real 2025–2026.
- **Pendiente:**
  - serie larga 1991–2026 (opcional, no construida);
  - medir la carga de Historial en una red real (en local, 0.1–0.2 s);
  - revisión de redacción (DEC-42);
  - commit y push con la aprobación del propietario.
- **Asignación de modelos:** Opus 5.5 para la arquitectura, la enmienda y la verificación; Sonnet 5.5 para F3 (motor) y F4–F5 (web).

### Perspectivas por trimestre (2026-12-19, undécima entrega)

- **Pedido del propietario:** que la app diga más sobre 2027 para los productores. Se explicó por qué GCI no puede predecir 2027 con sus datos: el SPI-3 tiene poca memoria, no hay datos del océano, 36 temporadas son pocas y `05_NON_GOALS.md` excluye los pronósticos propios. El propietario aprobó la opción 1, mostrar todos los trimestres ya descargados («Sí, empieza»).
- **Motor (enmienda de ADR-0017 y esquema 2.1.0, enmienda de ADR-0015):**
  - `outlook.build` arma cada trimestre de los archivos de diciembre de 2026 con plazo ≥ 1. IRI cubre de enero–marzo a abril–junio de 2027; NMME, de enero–marzo a junio–agosto.
  - Se comprueba la emisión de cada archivo (IRI `F`, NMME `initial_time`).
  - Enero–marzo queda idéntico al paquete anterior.
  - Un archivo por fuente, variable y trimestre: 20 en total, unos 124 KiB.
  - Nota de plazo: los archivos no traen el acierto por plazo, y se dice así. Los trimestres que empiezan en abril y mayo llevan una nota de contexto citada (disparador de El Niño de Cruz Roja/IFRC, T1).
  - Sin nombres de temporada agrícola, porque las fechas de Choluteca y Valle no están respaldadas.
  - 374 pytest.
  - Paquete `hnd-2025-2026-4a751369c8` verificado (golden OK) y publicado.
- **Web (subagente Sonnet, revisado y probado en el navegador por Opus):**
  - Selector de trimestre en Perspectivas, cada uno con su plazo.
  - El título, el mapa, la tarjeta del mapa, la línea de tiempo, Riesgos y Fuentes siguen al trimestre elegido.
  - Si una fuente no pronostica el trimestre (IRI en mayo–julio y junio–agosto), su opción queda desactivada, el mapa muestra NMME y se dice que no está calibrado. La fuente que eligió el lector vuelve cuando el trimestre la tiene.
  - La tarjeta del mapa dice si la fuente está calibrada o no.
  - Un paquete 2.0 se lee como un solo trimestre.
  - `Segmented` admite opciones desactivadas.
  - 526 Vitest, `tsc` y build OK. Probado en escritorio y en teléfono (375 px), sin peticiones externas.
- **Opciones conversadas y no construidas:** años análogos por fase de ENSO (índice ONI de NOAA, necesita aprobación), enlace a la perspectiva oficial del Foro del Clima y de CENAOS, y un modelo estadístico experimental validado (iría contra `05_NON_GOALS.md` y necesitaría un ADR).

### Compendio entre años (2026-12-19, duodécima entrega, ADR-0024)

- **Pedido del propietario:** un compendio para comparar los años sin ir uno por uno, sin dejar de lado lo predictivo.
- **Decisiones:**
  - Se construyen la banda histórica y la posición de 2026.
  - El orden se expresa solo con conteos, sin «récord».
  - No se construyen la tabla resumen por año ni el mapa de frecuencia.
  - De lo predictivo, solo se investigan los años análogos ENSO, sin construir nada.
- **Motor (esquema 2.2.0, enmienda de ADR-0015):**
  - `compendium.py` calcula, por producto, región y dekad, desde las medias publicadas, dos cosas:
    - la banda de los años completos anteriores al último: mínimo, máximo y cuantiles 0.25 y 0.75 lineales;
    - el conteo y la lista, por año, de los años con media igual o más baja que 2026.
  - El compendio solo se calcula si hay al menos 30 años de referencia.
  - En los archivos se escriben `compendium/<producto>.json` (≈ 0.3 MB en total) y la sección `compendium` del catálogo.
  - La limitación `cross_year_scope` reemplaza a `no_cross_year_statistics`.
  - `verify` recalcula el compendio y falla si no coincide.
  - 385 pytest (10 nuevos).
  - Paquete `hnd-1991-2026-1896cea26b`: verify OK, goldens OK, publicado.
- **Web (subagente Sonnet, revisado y probado en el navegador por Opus):**
  - Historial dibuja la banda detrás de las curvas, con su casilla, su leyenda y columnas en la tabla.
  - La sección «2026 frente a 1991–2025» da el conteo de la región, el producto y la dekad elegidos. Los años listados son botones que los añaden a las curvas.
  - La guarda de textos sigue prohibiendo «récord», «más seco desde», «peor año», «ranking» y «percentil».
  - 567 Vitest, `tsc` y build OK.
  - En el navegador, la app coincide con el motor:
    - Honduras, CHIRPS, 21 de octubre: 2 de 35 años (2009 y 2019).
    - Choluteca, ERA5: −1.91 y ninguno de los 35 años.
    - Choluteca, CHIRPS: 1 de 35 años (2009).
  - Sin peticiones externas. En teléfono (375 px) no hay desborde nuevo; queda el de 7 px de `.view`, que ya existía.
- **Investigación de años análogos ENSO:** `docs/research/2026-12-19-analogos-enso.md`.
  - Desde 2026-02 el índice oficial de CPC es el RONI.
  - Según la discusión del 2026-12-10, El Niño es fuerte.
  - CENAOS usó como años análogos 1982, 1997, 2015 y 2023.
  - En 1991–2025 hay de 2 a 5 años análogos y su dispersión es grande.
  - Hay 7 preguntas abiertas para el propietario. Si se aprueba, el ADR sería el 0025.

### Años análogos ENSO (2026-12-19, decimotercera entrega, ADR-0025)

- **Decisión:** el propietario aprobó el ADR-0025 tal como estaba («si»). Se enmendaron los docs 04, 05 §1–§2, 06 §10.3 y ADR-0015 (esquema 2.3.0).
- **Motor:**
  - `enso.py` lee la tabla RONI de forma estricta: cabecera exacta, trimestres en orden y año que cambia en DJF.
  - Calcula los episodios con la regla de CPC (≥ +0.5 durante 5 trimestres o más), el episodio en curso y los análogos (pico ≥ 1.5, ventana de julio a junio dentro del historial).
  - `gci-engine enso-fetch` es manual: guarda el archivo sin cambios, con SHA-256, y cada contenido nuevo es un archivo nuevo.
  - El build solo lee lo guardado. `verify` recalcula los episodios y los análogos.
  - Las pruebas nunca leen el archivo real: una fixture autouse en `conftest.py` lo impide.
  - 402 pytest (17 nuevos).
- **Datos:**
  - Archivo RONI del 2026-12-03, SHA-256 `76abd371…769de61c`, en `data/original/enso/` (ignorado por Git).
  - Análogos: 1991–92 (2.12), 1997–98 (2.28), 2009–10 (1.50) y 2015–16 (2.25). Episodio actual: 2026–27, 2.15 en SON.
  - Paquete `hnd-1991-2026-5a3a5bd22c`: verify OK, goldens OK, publicado.
- **Web (subagente Sonnet, revisado y probado en el navegador por Opus):**
  - Sección «Años con un Niño parecido» al final de Perspectivas, con la etiqueta visible «Historia, no pronóstico».
  - Una línea por episodio, de julio a junio, sobre la banda de ADR-0024, y la línea 2026–27 hasta el último dato de cada producto.
  - Muestra la regla, las limitaciones del motor, CENAOS con enlace, y la fuente y la licencia con enlace.
  - Sin promedio, sin conteos y sin mezclar productos. El asistente no tiene herramienta de análogos.
  - Un segundo bloque de la guarda de textos prohíbe el futuro y los promedios.
  - Opus cambió el texto para evitar paréntesis anidados.
  - 619 Vitest, `tsc` y build OK.
  - Revisado en el navegador:
    - Los valores de la tabla coinciden con `stats/` y con el compendio.
    - Choluteca ERA5 llega hasta el 1 de diciembre.
    - Sin peticiones externas.
    - En teléfono, solo el desborde de 7 px de `.view`, que ya existía.

### Mapa e interfaz más fluidos (2026-12-23, decimoquinta entrega, ADR-0027 propuesto)

- **Pedido:** que el proyecto y todas sus texturas rindan bien y se vean fluidos siempre. Solo cambia la web; el motor queda igual. Los datos, los colores, las clases y el aspecto son los mismos.
- **Qué cambia para quien lo usa:**
  - Arrastrar, acercar, girar, volar a un departamento, señalar, elegir y reproducir fechas es más fluido, sobre todo en 3D y en equipos lentos.
  - El mapa se prepara antes de mostrarse, 4 s como máximo, y el vuelo inicial ya no se traba. Hasta entonces, ni el mapa ni sus nombres reciben el foco del teclado.
  - Un equipo que no alcanza pierde primero nitidez y detalle del relieve. Solo en el último nivel el mapa queda plano, con el aviso «3D en pausa en este equipo».
  - Los datos aparecen desde el centro del país en todos los niveles. Antes, en 3D, solo en el mejor.
- **Errores corregidos, presentes también en `main`:**
  - La línea de tiempo dejaba de seguir el puntero desde el segundo arrastre.
  - Si el navegador perdía el contexto gráfico en 3D, el mapa quedaba roto. Ahora se recupera.
  - Al cambiar de tema en 3D, el mar y los países vecinos quedaban con los colores anteriores.
  - La tira de fechas cambiaba de ancho con algunas fechas, como el 11 y el 21 de mayo.
- **Cómo funciona ahora:**
  - En 3D, el suelo de Honduras se dibuja en una sola pasada con los datos, el velo y lo impreso encima (`ClimateLayer.ts`, `ground.ts`). Mover el puntero o cambiar la fecha, la opacidad o la selección ya no repinta las texturas del terreno.
  - Los contornos del puntero y de la selección son una capa propia (`OutlineLayer.ts`), que reemplaza a `SelectionOutline.ts`.
  - La malla del suelo pasa por las muestras de elevación y usa menos de un tercio de los triángulos (`groundMesh.ts`).
  - Un Web Worker propio prepara los mosaicos de elevación, comprueba su SHA-256 y cancela los que el mapa ya no necesita (`dem.worker.ts`).
  - Las cifras y gráficas que no están a la vista toman su valor nuevo sin animarse (`unseen.ts`).
  - Parte del código depende del interior de MapLibre 6.22.0. `maplibre.test.ts` falla si cambia la versión.
- **Niveles de calidad (`quality.ts`):** pasan de tres a cuatro. El nuevo, `modest`, sigue en 3D con menos nitidez. Solo `low` deja el mapa plano, sin sombreado del relieve y con vidrio sólido. El mapa mide sus cuadros antes del vuelo inicial y en cada movimiento, baja de nivel si el equipo no alcanza y no vuelve a subir en la misma visita.
- **Rendimiento** (`main` → esta rama; builds de producción en el mismo equipo, en Chrome sin pantalla y sin límite de 60 cuadros por segundo, en una ventana de unos 1440×900, con el paquete de 2026; corridas sueltas durante el trabajo, con 10–20 % de ruido):
  - Vuelo inicial, cuadro más largo: de 479 ms en la primera visita y 78 ms en la segunda a 12–27 ms; una corrida dio 115 ms. Los cuadros de más de 33 ms pasan de 8 a 0, salvo en esa corrida.
  - Señalar y reproducir en 3D: las texturas del terreno repintadas por cuadro pasan de 18 a 0. El cuadro mediano baja de 10 a 4.8 ms y de 9.5 a 6.1 ms.
  - Arrastrar en 3D: de 2.8 a 0.2 millones de triángulos por cuadro. Divisor de la comparación: el cuadro más largo baja de 344 a 8 ms.
  - Con el procesador frenado 4 veces, en cuadros por segundo: vuelo inicial, 11.6 → 50–58; opacidad, 48 → 91; primer arrastre de la línea de tiempo, 17 → 32; desplazar el panel, 160 → 283. El caso más débil es volar a un departamento: 19 → 27–30.
  - Con una tarjeta gráfica muy débil, imitada por software (WARP), en cuadros por segundo: vuelo inicial, 2.5 → 65–77; arrastrar, 11.7 → 48–53; volar a un departamento, 2.3 → 45–47. Termina con el mapa plano (`low`). En una ventana de 640×420 se queda en 3D (`modest`): 59, 44 y 31.
  - Repetido con un build casi final y el equipo de pruebas muy ocupado. Las cifras absolutas no se comparan con las anteriores, pero la mejora se mantiene:
    - vuelo inicial, cuadro más largo de los primeros 3 s: 521 → 72 ms en la primera visita y 151 → 19 ms en la segunda;
    - volar a un departamento, en cuadros por segundo: 43–61 → 68–120; con el procesador frenado 4 veces, 3–6 → 10–19.
- **Pruebas:**
  - 805 Vitest en 96 archivos, `tsc` y build de producción sin errores (1,704 kB; sigue el aviso de tamaño).
  - De 28 fallos puestos a propósito en el código del mapa, las pruebas detectaron 26. Se ajustaron dos pruebas para detectar los otros.
  - En el navegador, con guiones que no están en el repositorio: 17 vistas comparadas píxel a píxel con `main` (diferencia media de 0 a 1.3 sobre 255), pérdida del contexto gráfico y foco del teclado. Sin errores de consola ni peticiones externas.
  - Revisiones de código sin hallazgos críticos ni altos. Los dos medios se corrigieron.
- **Pendiente** (más en la sección «Open» de ADR-0027):
  - aprobar ADR-0027: los cuatro niveles de calidad y, sobre todo, no animar lo que no está a la vista, que acota la decisión «esas animaciones siempre tienen que estar» (ADR-0021);
  - decidir si se acepta la espera antes del vuelo inicial, que ahora es algo más larga: 3.3 → 4.1–4.7 s en la primera visita, 2.1 → 2.4–2.5 s en la segunda y 2.9 → 5.2 s con la tarjeta imitada por software. REQ-NFR-004 propone un LCP de 2.5 s como máximo; aquí no se midió;
  - repetir las medidas con el build que se integre, con el equipo en calma, y medir en equipos débiles reales; el perfil de referencia sigue abierto (DEC-21);
  - el repositorio no tiene una prueba de navegador para la pérdida del contexto gráfico;
  - integrar la rama `perf/fluid-map` en `main` por medio de un PR, que todavía no existe;
  - al integrar la rama `docs/readme-open-source` (decimocuarta entrega, ADR-0026), su sección va en este mismo lugar del documento: conservar las dos.
- **Asignación de modelos:** `claude-opus-5-6`.

## 1. Dónde se detuvo

La sesión anterior ejecutaba el brief "GCI — Reorientación del producto e inicio de implementación" (fases 1 a 6). Se detuvo por el límite de uso de la API del workspace. Según el mensaje de error, el acceso vuelve el 2027-01-01 00:00 UTC.

| Fase | Estado | Detalle |
|---|---|---|
| 1. Preparación | Hecha | Se leyeron AGENTS/CLAUDE y se inspeccionó git. Se instaló el plugin `frontend-design` (marketplace oficial `claude-plugins-official`). Se instaló uv y CPython 3.12.16 en `~/.local/share/gci/uv-venv` y `~/.local/share/uv/python/`. Las 13 estadísticas se reprodujeron byte a byte con Python 3.12 (ADR-0013). Se descargó Natural Earth admin-1. Graphify no está instalado. Caveman no se verificó en esta revisión. |
| 2. Documentación | Casi hecha | Se escribieron ADR-0011 a ADR-0016 y se crearon los docs 05 y 08. Se parchearon 04, 06, 07, 10, 11 y 12, y se actualizó el estado de ADR-0002. Lo pendiente está en §3. |
| 3. Fundaciones técnicas | No iniciada | No existen `engine/`, `web/`, `reference/` ni `data/`. |
| 4. Producto funcional | No iniciada | |
| 5. Inteligencia | No iniciada | Dos subagentes de investigación (perspectivas estacionales y base de evidencia de guías) murieron a mitad. Sus hallazgos se rescataron en §4 y §5. |
| 6. Validación | No iniciada | |

Git: no hay commits. Todo está staged o sin rastrear. `docs/10_HONDURAS_EXPLORER_PLAN.md` aparece como `AD` (está en el índice y ya no está en disco) porque se renombró a `11_HONDURAS_EXPLORER_PLAN.md`.

## 2. Evidencia técnica preservada

Toda la evidencia de la validación y de la auditoría estaba solo en `/tmp`, que se borra al reiniciar. El 2026-12-16 se copió, sin mover ni modificar nada, a:

`~/.local/share/gci/evidence-2026-12-16/` (53 archivos, 3.1 MB, con `SHA256SUMS`)

| Carpeta | Contenido | Uso |
|---|---|---|
| `results/` | 13 JSON de estadísticas zonales (spc03, spa03, smang × gbfull/gbsimp/ne/cmp) | Goldens de la auditoría (doc 10 §5) |
| `samples/` | 5 extractos `.npz` float32 verbatim con metadatos | Reproducción offline |
| `gci-scripts/` | `gci_inspect.py`, `gci_extract.py`, `gci_zonal.py`, `gci_synthetic_test.py` | Los SHA-256 coinciden con doc 10 §3.1 |
| `gci-test/` | Entradas y salida de la prueba sintética | Regenerable |
| `plan/yearly_survey.json` | Censo de los 72 archivos anuales (1,290/1,294 dekads) | Doc 10 |
| `boundaries/` | `gb_meta.json` y los GeoJSON de Honduras de geoBoundaries (completo y simplificado) | Sensibilidad de límites |
| `val/` | `productCfg_download.json`, `cfg_download.json`, capturas WMS/WCS (`*.xml`) y TIFF de prueba | Doc 09 |
| `misc/` | `pdftxt.py`, `mod13.txt`, `gci-index-before.txt` | No están citados; el propietario decide si se conservan |

Avisos:
- La copia contiene archivos de humedad del suelo (`smang_*`). Según ADR-0008, nunca deben entrar en Git ni en el producto. Al pasar la evidencia a `reference/` (WP2), copiar solo `spc03` y `spa03`.
- `gci_extract.py` y `gci_synthetic_test.py` usan rutas fijas `/tmp/gci-scripts/...`. Hay que ajustarlas al moverlos.
- Los entornos virtuales de `/tmp/gci-venv` (Python 3.9.6) y `/tmp/gci-py312` no se copiaron. Se regeneran con uv.
- Doc 10 §3.2 indica que varios scripts se ejecutaron en línea y no se guardaron (los 76 chequeos, la medición de chunks, el parser TIFF y el listado ZIP). Solo existen en la documentación.

## 3. Documentación pendiente (resto de la Fase 2)

Inconsistencias detectadas. No se corrigieron en esta revisión.

1. ADR-0017 (perspectivas climáticas) se cita en ADR-0011, 01, 03, 04, 07, 08 y 12, pero no existe ni está en `decisions/README.md`.
2. `get_guidance` aparece en 07 §0.2, pero no está entre las 8 herramientas de ADR-0016.
3. 07 dice "no model, provider ... selected", mientras que ADR-0016 fija `claude-opus-5-5` como adaptador de referencia. La cabecera de 07 también está obsoleta.
4. Quedan restos de alcance global en el cuerpo de 00 (líneas ~11, 13, 23, 61, 77), 01 (~15, 70), 02 (~16, 26), 03 (REQ-UX-001, GEO-001, UX-007) y 04 (G1, UJ-1, AC-01, §7). Las notas de revisión al inicio de cada documento ya dicen que el MVP es solo Honduras.
5. Municipios: 02 (~línea 10) admite estadísticas municipales "donde los datos lo permitan", mientras que ADR-0012, REQ-TER-001 y 05 las excluyen.
6. 03: REQ-NFR-006 dice que no hay credenciales en servidor y REQ-NFR-014 habla de "no runtime services", pero ADR-0016 introduce un proxy de desarrollo con API key. Además, §2.2 aparece antes que §2.1.
7. 08 dice "architecture implemented in the repository", pero no hay código. 12 (línea 7) remite a un §14 que no existe, y su línea 3 dice "nothing has been started".
8. 12 §9 dice "Candidate decisions for tooling (not chosen)", pero ADR-0014 ya las decidió. 12 (línea 11) cita ADR-0001 a 0010.
9. "Honduras Climate Explorer" aparece como nombre en 10, 11 y 12 sin la salvedad "nombre de trabajo" de ADR-0011.
10. Falta actualizar README y AGENTS para reflejar el propósito reorientado. La cabecera de `.gitignore` sigue diciendo "no stack approved" y faltan reglas para `data/`, `web/node_modules`, builds y caches.

## 4. Investigación rescatada: perspectivas estacionales para Honduras

Fuente: transcript del subagente que murió. Solo es VERIFICADO lo que aparece en una página obtenida; el resto se marca. Nada de esto está aprobado. Requiere ADR-0017 y la decisión del propietario.

Restricciones del encargo original: sin cuenta ni API key, con licencia que permita redistribuir derivados con atribución y con metodología documentada. CDS/C3S (requiere cuenta) e IRI/CCSR se excluyeron en el propio encargo.

| Fuente | Hallazgo | Estado |
|---|---|---|
| NOAA CPC NMME, probabilidades: `https://ftp.cpc.ncep.noaa.gov/NMME/prob/netcdf/` | Acceso anónimo por HTTP. NetCDF `prate/tmp2m/... .YYYYMM.prob[.adj].[seas\|mon].nc` de ~5 MB. Malla 360×181 (1°) y 7 targets. Probabilidades en terciles (encima/normal/debajo). 79 miembros, hindcast 1982–2010. Emisión antes del día 8 y publicación web el día 9 (`NMME_PROB_descr.html`, `users_guide.html`). | VERIFICADO. Es el candidato principal. |
| NMME, significado de `.adj` | Una búsqueda sugiere que es calibración. No está confirmado en una página oficial. | NO VERIFICADO |
| NMME, licencia | La página NMME no tiene licencia propia. El disclaimer general de NWS (`weather.gov/disclaimer`) indica dominio público. | VERIFICADO solo el disclaimer genérico |
| NMME, valores para Choluteca | El agente leyó un punto, pero el mapeo de índices lat/lon fue supuesto. | NO USAR |
| CPC Centroamérica: `nmme_fig/CAmer/` y `carib_lrf.shtml` | Solo PNG y PDF, sin datos numéricos. Hay producto de precipitación probabilística "3catprb" para Centroamérica. | VERIFICADO; sirve solo como referencia visual |
| ECMWF Open Data | CC BY 4.0, horizonte de hasta 15 días. No tiene producto estacional. | VERIFICADO. Descartado para estacional (corresponde a la categoría de pronóstico de corto plazo). |
| WMO LC-LRFMME | Requiere login y formulario; la política está dirigida a GPC/RCC/NMHS. | VERIFICADO. No viable. |
| C3S charts (`charts.ecmwf.int`) | Solo se comprobó HTTP 200. | Pendiente |
| CRRH / Foro del Clima de América Central, COPECO/CENAOS, SEAS5, CHC CHIRPS-GEFS | No se investigaron. | Pendiente |

Ruta sugerida, que debe validar el propietario: NMME prob netcdf como primera capa probabilística (terciles, 1°, escala regional, nunca municipal), comunicada como "perspectiva estacional probabilística". Antes de integrarla hay que confirmar `.adj`, la licencia de los datos, la malla en tiempo real y la cobertura de Honduras, y registrar todo en ADR-0017.

## 5. Investigación rescatada: base de evidencia para recomendaciones

Objetivo original: de 15 a 25 ítems citados que respalden recomendaciones preventivas (cultivos, ganado y pastos, agua, alerta temprana) para Choluteca, Valle y el Corredor Seco. El subagente obtuvo texto de unas 10 fuentes. No produjo tabla final.

[V] = texto leído en una página o PDF obtenido. [R] = solo hay un resumen del modelo, sin cita literal. [U] = solo aparece en resultados de búsqueda.

- [V] FAO/WFP, *Dry Corridor Central America, Situation Report*, junio 2016. Pérdidas de cosecha del 50–90 %. Licencia no vista.
- [V] Calvo-Solano et al., *Agronomía Mesoamericana* 29(3), 2018, DOI 10.15517/ma.v29i3.30828, CC BY-NC-ND 4.0. Recoge impactos en granos básicos y ganado y recomienda cosecha de agua de lluvia. No indica momento ni condiciones.
- [V] GWP Centroamérica/COSUDE, *Patrones de sequía en Centroamérica… uso del SPI para SAT*, 2014. Reproducción solo con permiso y atribución. Presenta el vínculo entre SPI y umbrales por actividad como aspiración, no como práctica.
- [V] Velásquez López, *Agua, Saneamiento & Ambiente* 14(1), 2019. Categorías SPI usadas para el corredor seco hondureño: 0 a −0.99 leve, −1 a −1.49 moderada, −1.5 a −1.99 severa, menos de −2 extrema. Licencia no vista.
- [V] IFRC, *Early Action Protocol Honduras – Drought*, 2023. Es el único vínculo verificado entre SPI, disparador y acción. Los disparadores son una alerta COPECO/CENAOS de El Niño con 60 % de probabilidad y un déficit de lluvia severo asociado a SPI −1.5. Hay que revisar en el documento original el sentido exacto del umbral, porque el resumen del subagente dice "greater than −1.5". Licencia no vista.
- [V] SAG-INFOAGRO/DICTA, *Reporte Agrometeorológico* XIV n.º 09 (21–31 mar 2026). Recomendaciones para ganadería en la zona sur (agua, sombra, sales minerales, rotación de potreros, descarte) y para granos básicos (esperar el inicio de las lluvias, ajustar calendarios de siembra). Licencia no vista.
- [V] Reiber et al., *Tropical Grasslands* 1(1), DOI 10.17138/tgft(1)235-239. Adopción de ensilaje (maíz, sorgo, Pennisetum) en zonas secas de Honduras. El año figura como 2010 en un registro y 2013 en otro; hay que conciliarlo.
- [R] FAO/WFP, comunicado de 2019 (sorgo y tubérculos, ciclo corto). [R] Proyecto FAO 2020–2021 (cosecha de agua en Choluteca). [R] FAO Américas, mayo 2026 (acción anticipada). [R] El Heraldo, 13 abr 2026 (no es fuente oficial).
- [U] Alerta roja de COPECO del 18 ago 2026, marco de acción anticipada de la ONU 2026, WFP 2015 y GIEWS 2018.
- Faltan: Quesungual/CATIE, variedades tolerantes de DICTA, umbrales oficiales de COPECO/CENAOS, sistemas silvopastoriles, siembra de postrera y las licencias de FAO y SAG.

Sin esta base curada, el asistente no debe emitir recomendaciones (07 §0.3 y ADR-0016). Se pueden implementar el bloque "Datos" y la interpretación etiquetada mientras se completa la base.

## 6. Decisiones del propietario

Bloquean el siguiente paso:
- **Autorizar la descarga de datos 2026** (unos 180–260 MB de SPI-3 CHIRPS y ERA5 desde Copernicus GDO, DEC-29 etapa 1). Es necesaria para la primera corrida real (WP4). WP1 a WP3 y la base web con fixtures sintéticos no la necesitan.

Se puede avanzar con el valor provisional documentado:
- DEC-05 (método M3), DEC-06 (umbral de menos de 3 celdas), DEC-39 (sin percentiles) y ADR-0012 (escala departamental).

Bloquean partes concretas:
- DEC-10 y DEC-17: proveedor de IA y si se aceptan llamadas en tiempo de ejecución. El proxy de desarrollo y la capa de evidencia se pueden construir; activar la IA requiere una key local del propietario.
- ADR-0017: fuente de perspectivas estacionales (ver §4).
- DEC-42: quién revisa la redacción científica en español.

Antes de publicar: DEC-12 (licencia del proyecto), DEC-33 (hosting), DEC-34 (riesgo de licencia SPI), DEC-35 (cadencia), DEC-40 (contenido de humedad del suelo en los docs) y DEC-41 (fixtures reales).

## 7. Orden de trabajo recomendado (doc 12 §5 y 08)

1. **WP1**: crear `engine/` (`pyproject.toml` con pins y `uv.lock`, paquete `gci_engine` y CLI `gci-engine`), `web/` (Vite + React + TS + MapLibre + Vitest) y las reglas de `.gitignore`.
2. **WP2**: llevar la evidencia SPI (scripts verbatim, goldens SPI y metadatos) a `reference/`, sin archivos `smang`.
3. **WP3**: núcleo del motor con tests primero (casos sintéticos de `gci_synthetic_test.py` más bordes) y el guard de humedad del suelo.
4. **WP5**: base web contra un paquete sintético que cumpla ADR-0015 y esté rotulado como sintético.
5. **WP4**: primera corrida real 2026 tras la autorización. Comparar con el golden 2026-10-21 (Natural Earth: CHIRPS −1.085 y ERA5 −0.654, ±0.0005) solo si el ETag no cambió.
6. **WP6**: vistas (explorador, territorio Choluteca/Valle, comparación lado a lado, procedencia) y capa de evidencia del asistente (tarjetas "Datos" sin IA). La vista de perspectivas debe indicar que no hay una fuente validada hasta que exista ADR-0017.
7. **WP7 y WP8**: calidad, accesibilidad, reproducción limpia y documentación.

## 8. Cómo continuar con menor costo

- Para retomar, leer este archivo, ADR-0011 a 0016, 08 y 12 §5. No hace falta releer los ~370 KB de `docs/`.
- Haiku sirve para inventarios, extracción de transcripts, chequeos de consistencia con grep y escaneo de strings i18n.
- Sonnet sirve para implementar módulos del motor y componentes React a partir de la especificación de 08 y ADR-0015, escribir tests y limpiar documentación.
- Conviene reservar el modelo más caro para decisiones científicas o de arquitectura y para revisar las reglas de fundamentación del asistente.
