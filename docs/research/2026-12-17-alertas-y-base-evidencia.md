# Umbrales de alerta de sequía y base de evidencia para Honduras (investigación)

Fecha: 2026-12-17. Documento de investigación, no normativo. No es una decisión ni un ADR. Todo lo que no tenga etiqueta [V] debe tratarse como no confirmado.

Etiquetas: **[V]** texto leído en un PDF o página obtenida en esta sesión (con URL y cita). **[U]** solo visto en resultados de búsqueda, o página que no se pudo leer. **[R]** recomendación mía.

Método: descargué y extraje el texto de los PDF con `pdftotext`. Las citas son literales del texto extraído. Donde el PDF mezcla columnas, lo indico. Las páginas de sag.gob.hn, upeg.sag.gob.hn, fao.org/honduras, fao.org/climate-smart-agriculture-sourcebook, catie.ac.cr, undp.org y la ficha ReliefWeb del marco de acción anticipatoria respondieron 404, 403 o 444 al descargarlas. Esas fuentes quedan [U].

## 1. Resumen

1. **IFRC EAP Honduras – Sequía (resumen de enero 2023).** El único texto literal sobre SPI dice: *"a severe precipitation deficit, which is associated with a standardized precipitation index (SPI) greater than -1.5"*. Leído literalmente, "mayor que −1.5" describe condiciones **más húmedas**, no un déficit severo. Es un error de redacción probable. El disparador 2 formal **no usa SPI**: usa lluvia acumulada a 3 meses entre los percentiles 10 y 20, con probabilidad "from greater to 60%". No encontré el EAP completo; solo el resumen. [V]
2. **El mismo "mayor a −1.5" aparece en la prensa para la alerta roja de COPECO** (El Heraldo, 19-ago-2026, atribuido al Plan Nacional de Reducción de Riesgos por Sequía). Verde: SPI "igual o menor a −0.99". Amarilla: "entre −1 a 1-49" (texto roto). No encontré el documento oficial de COPECO. [V] como nota de prensa, [U] como norma oficial.
3. **CENAOS/COPECO publica pronóstico estacional y SPEI-3** (boletín del 9-sep-2026). Dice que valores de SPEI-3 inferiores a −1.5 son "secas muy atípicas", comparables solo con la propia estación. Es SPEI de estación, no SPI de CHIRPS/ERA5. [V]
4. **Marco de acción anticipatoria de la ONU (2026-2027)** dispara con pronósticos estacionales ECMWF SEAS5, con periodo de retorno combinado de 1 en 3 años (1 en 2,92). Cubre El Paraíso y Francisco Morazán, **no Choluteca ni Valle**. Los umbrales numéricos no aparecen en la ficha que leí. [V]
5. **Base de evidencia:** 15 ítems con texto leído [V] y 8 ítems [U] (23 en total). Dos hallazgos para el propietario: (a) Reiber et al. es de **2013, vol. 1, n.º 2** (diciembre), no 2010; (b) la evidencia sobre Quesungual es de Lempira, no del sur, y la de silvopastoreo no tiene ningún [V].
6. **Asistente:** con esta base se pueden respaldar frases descriptivas y condicionadas (p. ej. fechas de postrera en oriente, ensilaje en Morolica). No alcanza para recomendaciones de siembra o de manejo específicas de Choluteca/Valle. Ver §5 y §6.

## 2. Umbrales y protocolos

| # | Indicador y umbral (literal) | Ventana | Emisor / oficial | Licencia o reutilización | URL | Etiqueta |
|---|---|---|---|---|---|---|
| T1 | Disparador 1 IFRC: *"When COPECO/CENAOS issues an alert warning of "El Niño" in area 3.4, for the next 3 months with a 60% probability based on the IRI forecast from the OND quarter (year -1) and except for AMJ and MJJ quarters (Predictability barrier)."* | 3 meses por delante | Cruz Roja Hondureña con IFRC y Centro del Clima; el disparador depende de COPECO/CENAOS. Protocolo oficial de la Cruz Roja, no de la Cruz Roja como autoridad meteorológica. | No vista en el PDF. Pie: `#Internal V2022.01 3/8/2023` | https://go-api.ifrc.org/api/DownloadFile/83851/EAP2023HN02_EAPSummary | [V] |
| T2 | Disparador 2 IFRC: *"When COPECO/CENAOS issues a climate outlook bulletin where a serious precipitation deficiency is forecast when the accumulated rainfall for the next 3 months is between the 10th and 20th percentile in the dry corridor starting in the (March-May) MAM quarter (year 1) with a probability from greater to 60%."* Para activar se exigen T1 y T2. | Lluvia acumulada a 3 meses, desde MAM del año 1 | Igual que T1 | Igual que T1 | Igual | [V] |
| T3 | Texto SPI IFRC (sección "Impact Level Definition"): *"the second trigger is a severe precipitation deficit, which is associated with a standardized precipitation index (SPI) greater than -1.5"*. Se usa para justificar T2 con la frecuencia de sequías severas (≈ una por década, estación de Choluteca; 1982-83, 1997-98, 2014-15). | No especifica acumulación para el SPI | Igual | Igual | Igual | [V] el texto. La dirección es ambigua; ver §3. |
| T4 | Activación IFRC 2023: COPECO declaró alerta verde (15-may), amarilla (5-jun, 85 municipios) y roja (15-jun, 145 municipios). El EAP se activó el 26-jun-2023. | — | COPECO | Documento IFRC (MDRHN018) | https://go-api.ifrc.org/api/DownloadFile/84832/MDRHN018ea | [V] solo el texto de fechas y conteos (un PDF Word de 5 págs.). No dice cuál criterio gatilló cada nivel. |
| T5 | Niveles de alerta COPECO por sequía, según prensa: *"En alerta verde, el SPI es igual o menor a -0.99."* Amarilla: *"el rango del SPI se sitúa entre -1 a 1-49"* (texto roto). Roja: *"El valor del SPI es mayor a -1.5."* Duración declarada: 120 días desde el 18-ago-2026 (otra nota de prensa dice "tiempo indefinido"). | Sin acumulación indicada | COPECO (oficial). La fuente que leí es prensa (El Heraldo, 19-ago-2026), que cita un plan nacional. | Prensa: sin reutilización. Documento oficial no localizado. | https://www.elheraldo.hn/ehambiente/significado-estado-alertas-sequia-honduras-GD31764570 | [V] la nota. [U] como umbral oficial. |
| T6 | Boletín de alerta COPECO n.º 028-2026 (18-ago-2026): roja en 75 municipios, amarilla en 71, verde en 88; los municipios en roja se concentran en Choluteca, Comayagua, El Paraíso, Francisco Morazán, La Paz y Valle. | Puntual | COPECO; citado por IFRC DREF MDRHN028. IFRC enlaza https://copeco.gob.hn/alertas | DREF IFRC: sin licencia vista | https://go-api.ifrc.org/api/DownloadFile/96492/MDRHN028do | [V] (cita de segunda mano; no abrí el boletín) |
| T7 | CENAOS, perspectiva SON 2026 (9-sep-2026): *"El pronóstico de lluvia indica condiciones debajo de lo normal sobre Choluteca, Copán, El Paraíso, Francisco Morazán y Valle."* Tabla por departamento con total del bimestre sep-oct y anomalía del trimestre (Choluteca 589.4 mm, 77 %; Valle 618.5 mm, 81 %; columnas del PDF algo mezcladas). Temperatura: *"hasta 2°C arriba de lo normal para la región Sur (Choluteca y Valle)"*. | Trimestre SON; bimestre sep-oct (noviembre excluido por incertidumbre) | CENAOS/COPECO (oficial) | Sin licencia visible | https://cenaos.copeco.gob.hn/productos/Pronostico_Estacional_Resumen/Pronostico_Estaciona_Resumen.pdf | [V] |
| T8 | CENAOS, SPEI-3 de estaciones: *"Los valores inferiores a –1.5 indica condiciones trimestrales (SPEI 3) secas muy atípicas para el momento y la región, comparables sí y solo sí con la propia localidad y registros de datos de la estación."* Días cálidos: los que superan el percentil 95 "por definición de olas de calor del CENAOS". | SPEI a 3 meses; mensual | CENAOS/COPECO | Igual que T7 | Igual | [V] |
| T9 | Marco de acción anticipatoria ONU Honduras 2026-2027: *"Los umbrales están calibrados a un período de retorno anual combinado de 1 en 3 años (1 en 2,92)."* Indicador: pronósticos de lluvia ECMWF SEAS5. Ventana A (Primera) y Ventana B (Postrera). Activación 5-mar-2026 con el pronóstico de mayo-agosto. OCHA CHD emite actualizaciones automáticas el día 5 de cada mes. | Estacional; valores en mm no legibles en la ficha | FAO, OPS, UNICEF, PMA con el Gobierno y OCHA; CERF US$4 M | Sin licencia vista | https://test-assets-opsaa.iica.int/storage/resources/resource_1785346174_es.pdf (el host se llama "test-assets"; no es la fuente canónica) | [V] el texto. [U] la tabla de umbrales (no vista) y el origen canónico. |
| T10 | PMA, activación regional 2026: *"Seasonal forecasts from the European Centre for Medium-Range Weather Forecasts (ECMWF), monitored through OCHA's Centre for Humanitarian Data (CHD), projected significant rainfall deficits for both agricultural seasons"*. Segunda activación para postrera en El Salvador, Guatemala y Honduras. | Primera y postrera | PMA | Sin licencia vista | https://docs.wfp.org/api/documents/WFP-0000172660/download | [V] |
| T11 | MTA (Mesas Técnicas Agroclimáticas): no definen umbrales numéricos. Producen un boletín por temporada (Primera, Postrera, Apante) con recomendaciones. *"En Honduras, la gobernanza de las MTA está a cargo de la SAG bajo una ley ministerial de conformación de las MTA en 2016, con el apoyo del SMHN–CENAOS/COPECO y el CIAT."* | Antes de cada siembra clave | SAG | Nota FAO/IICA: licencia no vista | https://www.fao.org/3/cd0364es/cd0364es.pdf | [V] |
| T12 | FEWS NET Honduras / Centroamérica: perspectivas de seguridad alimentaria (fases IPC). Páginas encontradas: junio 2026 (Crisis IPC 3 en Corredor Seco y Choluteca hasta septiembre). No leí las páginas ni verifiqué umbrales. | — | FEWS NET (USAID/socios) | No vista | https://fews.net/latin-america-and-caribbean/honduras | [U] |
| T13 | CRRH-SICA, Foro del Clima de América Central: el LXXXII Foro y el plan regional ENOS 2026-2027 existen. No leí escenarios por departamento ni umbrales del Foro. | Trimestral | CRRH-SICA | No vista | ver §7 (plan regional leído; foro no) | [U] el Foro. [V] el plan (T14). |
| T14 | Plan de Acción Regional ante ENOS 2026-2027 (SICA): dice que la acción anticipatoria *"requiere la disponibilidad de información oportuna, la definición de umbrales de activación y la articulación con sistemas de alerta temprana"*. La tabla de Honduras lista como respuestas "Cosecha y siembra de agua", "Mesas agroclimáticas", "Acciones anticipatorias (semillas, agua)". Columnas mezcladas en el PDF. | — | SICA / CEPREDENAC | Sin licencia vista | https://www.nrc.no/globalassets/pdf/tenders/norcap/consultancy-for-the-operational-strengthening-of-the-regional-enso-plan-20262027/annex-1---plan-regional-enos-2026---11062026.pdf | [V] |
| T15 | SAG/DICTA/INFOAGRO, reportes agrometeorológicos (XIV n.º 09, 11 y 12, 2026). Aparecen en búsquedas; las URL dieron 404 al descargar. No sé si traen umbrales. | Decenal/quincenal | SAG | No vista | https://sag.gob.hn/wp-content/uploads/2026/05/Reporte-Agro-Meteorologico-XIV-No-11.pdf | [U] |

## 3. Dirección del umbral SPI −1.5: conclusión

- Texto literal IFRC (T3) y prensa sobre COPECO (T5): ambos dicen "mayor que −1.5" para el estado más grave. [V]
- Con la convención estándar del SPI (negativo = más seco), un déficit severo corresponde a **SPI ≤ −1.5**. La OMM y el propio CENAOS (T8) usan "inferiores a −1.5" para secas muy atípicas. Por eso la lectura literal parece un error de redacción en ambos documentos. [R]
- Referencia de cálculo propia, no de las fuentes: en una distribución normal estándar el percentil 10 equivale a z ≈ −1,28 y el 20 a z ≈ −0,84. El disparador T2 (percentil 10-20) no equivale, entonces, a SPI ≤ −1.5 (que es ≈ percentil 6,7). Los dos criterios del EAP no son equivalentes. [R]
- **No pude confirmar con el EAP completo ni con el plan oficial de COPECO cuál de las dos lecturas pretendían.** Hasta que el propietario o COPECO lo aclare, GCI no debe codificar "−1.5" como umbral del EAP ni de COPECO.

## 4. Propuesta de "señales" en la app (solo texto)

Principio: una señal es una **lectura etiquetada de un dato o de una fuente citada**, nunca una alerta propia ni un nivel de riesgo. Cada señal muestra fuente, fecha, unidad y qué NO significa.

| Señal | Qué muestra | Base citada | Condición para implementarla |
|---|---|---|---|
| S1. Pronóstico oficial vigente | Resumen y enlace del último pronóstico estacional de CENAOS (p. ej. "debajo de lo normal sobre Choluteca y Valle", fecha 9-sep-2026), tal como se publicó, sin reinterpretar | T7 | Texto citado entre comillas y con fecha. Sin scraping automático: actualización manual con revisión. |
| S2. Estado de alertas COPECO | Enlace a https://copeco.gob.hn/alertas con la leyenda "consulte el estado oficial; GCI no emite alertas" | T6 | Sin copiar listas de municipios si no hay licencia. |
| S3. SPI observado frente a un umbral citado | Marca en la serie del departamento cuando SPI-3 de CHIRPS/ERA5 está en una clase de la OMM (ya en la app). Texto: "Este valor está en la clase 'severamente seco' de la OMM. No equivale a una alerta de COPECO ni a un disparador del protocolo de la Cruz Roja." | WMO (ya en ADR del proyecto) | Usar solo las clases OMM. No usar T3/T5 hasta aclarar la dirección (§3). |
| S4. Contexto de protocolos | Ficha informativa (no señal) que explica qué dicen EAP, marco ONU y COPECO sobre sus disparadores, con citas | T1-T2, T9 | Sin calcular "estamos cerca del disparador". |
| S5. Perspectiva lado a lado | Ya existe (IRI y NMME por separado). Añadir el pronóstico CENAOS como tercera fuente, sin mezclar | T7 | Aclarar escala (CENAOS es nacional/departamental; NMME 1°). |

**Lo que no se debe hacer:**
1. Llamar "alerta" a algo que no emite COPECO/CENAOS, ni usar los colores verde/amarillo/rojo de COPECO.
2. Codificar el umbral "SPI > −1.5" tal como está escrito. Tampoco codificar −0.99/−1.49 de la prensa como si fueran norma.
3. Decir que se "activó" o "está cerca de activarse" un protocolo (EAP, marco ONU). Sus disparadores usan pronósticos (IRI, CENAOS, ECMWF SEAS5), no el SPI observado.
4. Comparar SPI de CHIRPS/ERA5 por departamento con SPEI de estación de CENAOS o con alertas municipales: escalas e índices distintos.
5. Afirmar pérdidas o impactos ("más de 60 % de la producción", "ganado muere") como pronóstico de GCI. Esas frases son descripciones del nivel rojo según la prensa, no mediciones.
6. Presentar IA como emisora de señales, o dar certeza que la fuente no da (p. ej. 60 % de probabilidad es una probabilidad, no un hecho).
7. Hacer scraping de sitios oficiales, enviar notificaciones push o mostrar alertas sin fecha y sin enlace a la fuente.

## 5. Base de evidencia para medidas preventivas

Etiquetas de condición: *Aplica a* indica dónde y cuándo. Ninguna cita es del propio GCI.

### 5.1 Ítems con texto leído [V]

| ID | Cita completa y URL | Licencia | Cita corta (literal) | Condiciones y momento | Etiqueta |
|---|---|---|---|---|---|
| E01 | Calvo-Solano, O. D., Quesada-Hernández, L. E., Hidalgo, H. y Gotlieb, Y. (2018). *Impacts of drought in the primary sector of the Central American Dry Corridor*. Agronomía Mesoamericana 29(3): 695-709. DOI 10.15517/ma.v29i3.30828. https://archivo.revistas.ucr.ac.cr//index.php/agromeso/article/view/30828 | CC BY-NC-ND 4.0 (en la página) | *"The most recurrent impacts are at the level of basic grains and cattle"* (resumen en inglés) | Describe impactos, no medidas. La página no menciona cosecha de agua; la nota anterior del repositorio decía que sí. Cuerpo del artículo no leído. | [V] solo el resumen |
| E02 | Reiber, C., Schultze-Kraft, R., Peters, M. y Hoffmann, V. (2013). *Lessons from silage adoption studies in Honduras*. Tropical Grasslands-Forrajes Tropicales 1(2): 235-239. DOI 10.17138/tgft(1)235-239. http://www.tropicalgrasslands.info/index.php/tgft/article/view/96 | La página no declara licencia; dice que la revista es de acceso abierto (CIAT) | *"Smallholders successfully ensiled maize, sorghum and/or Pennisetum spp., mainly in heap and earth silos"* | Zonas con restricción por sequía en Honduras. Los pequeños productores ensilaron en silos de montón y de tierra. **Conciliación:** la página dice vol. 1, n.º 2, diciembre 2013. El "(1)" del DOI es el volumen, no el número. El 2010 de la nota anterior no se confirma. | [V] |
| E03 | Castro, A., Menjívar, J. C., Barrios, E., Asakawa, N., Borrero, G., García, E. y Rao, I. (2010). *Dinámica del nitrógeno y el fósforo del suelo bajo tres sistemas de uso de la tierra en laderas de Honduras*. Acta Agronómica 59(4): 410-419. https://revistas.unal.edu.co/index.php/acta_agronomica/article/view/20123/21201 | No vista (DOI no visible) | *"la productividad del SAQ fue significativamente mayor a la del sistema TQ"* | Sistema Quesungual vs tala y quema. Candelaria, Lempira, 450-850 m, 1400 mm anuales bimodal. No mide sequía. No es Choluteca/Valle. (Cita obtenida por WebFetch, que resume la página.) | [V] |
| E04 | Rivera, M. *et al.* *Descubriendo los Misterios del Sistema Quesungual* (póster CIAT/CPWF). https://cgspace.cgiar.org/bitstream/10568/21845/1/22706.pdf | No vista | *"Los productores que practican el SAQ reportaron menores pérdidas de suelo, agua y cultivos como consecuencia de la sequía provocada por el 'El Niño' en 1997"* | Lempira. Dato reportado por productores, no medición. Año de publicación no visible en el extracto. Texto con columnas mezcladas. | [V] |
| E05 | FAO (2023). *Dry Corridor: Canada's contribution through SFERA – Anticipatory Action window*. Roma. DOI 10.4060/cc6962en. https://www.fao.org/3/cc6962en/cc6962en.pdf | CC BY-NC-SA 3.0 IGO | *"FAO will also set up rainwater harvesting and water recycling systems for home-gardening using drip irrigation"*; *"providing training and tools for soil conservation to promote water conservation and infiltration"* | Acción anticipatoria antes de El Niño 2023, para 3 560 hogares en 4 países. Dice que la sequía afectará la postrera (sep-nov) con caída de frijol. Es descripción de un proyecto, no evaluación. | [V] |
| E06 | Naciones Unidas Honduras (FAO, OPS, UNICEF, PMA) (2026). *Acción anticipatoria – Activación Honduras 2026*. https://test-assets-opsaa.iica.int/storage/resources/resource_1785346174_es.pdf | No vista | *"Semillas, sistemas de riego y salud animal"*; *"Mejora de sistemas de agua, tratamiento del agua y almacenamiento seguro"* (lista de intervenciones) | Marzo-mayo 2026, El Paraíso y Francisco Morazán (no sur). Entrega de vales, semillas, fertilizantes, alimento para ganado e insumos veterinarios en el periodo crítico. Host "test-assets": confirmar fuente canónica. | [V] |
| E07 | PMA (2026). *Anticipatory Action Activation – El Salvador, Honduras, Guatemala and Nicaragua*. https://docs.wfp.org/api/documents/WFP-0000172660/download | No vista | *"The Postrera activation is therefore not an extension of the same assistance to the same beneficiary group."* | Efectivo anticipatorio para hogares expuestos a déficit de lluvia en postrera 2026. Describe qué hizo el PMA, no qué hacer en finca. | [V] |
| E08 | IFRC (2023). *Early Action Protocol Summary – Honduras Drought* (EAP2023HN02). https://go-api.ifrc.org/api/DownloadFile/83851/EAP2023HN02_EAPSummary | No vista | Impactos priorizados: *"Substantial loss of crops and livestock in vulnerable families that are dependent on subsistence agriculture"* | Incluye acciones: efectivo multipropósito, WASH (kits de tratamiento de agua), sensibilización de uso eficiente del agua. Define disparadores (T1-T3). Visitas a comunidades de La Paz y Valle. | [V] |
| E09 | IFRC (2026). *DREF Honduras Drought Assessment 2026*, MDRHN028. https://go-api.ifrc.org/api/DownloadFile/96492/MDRHN028do | No vista | *"Targeted Regions: Comayagua, Choluteca, El Paraiso, Francisco Morazan, La Paz, Valle"* | Evaluación de necesidades; no recomienda prácticas agronómicas. Útil como contexto 2026 y para citar el boletín 028-2026. | [V] |
| E10 | CENAOS/COPECO (2026-09-09). *Perspectiva climática SON 2026 y registros*. https://cenaos.copeco.gob.hn/productos/Pronostico_Estacional_Resumen/Pronostico_Estaciona_Resumen.pdf | Sin licencia visible | *"Choluteca muestra déficits importantes, pero sin superar los valores alcanzados en el acumulado para el mismo periodo para 2015"*; calor: *"acelerar la pérdida de humedad en cultivos por transpiración de las plantas y evaporación del suelo que lleva a un estrés hídrico"* | Contexto de condición 2026 (canícula persistente, El Niño). Es diagnóstico, no recomendación. Valores válidos solo para el trimestre indicado. | [V] |
| E11 | SICA/CEPREDENAC-CRRH (2026). *Plan de Acción Regional ante el Fenómeno ENOS 2026-2027*. https://www.nrc.no/globalassets/pdf/tenders/norcap/consultancy-for-the-operational-strengthening-of-the-regional-enso-plan-20262027/annex-1---plan-regional-enos-2026---11062026.pdf | No vista | Respuestas listadas para Honduras: *"Cosecha y siembra de agua"*, *"Mesas agroclimáticas"*, *"Acciones anticipatorias (semillas, agua)"* | Lista de acciones, sin umbrales ni condiciones. Columnas mezcladas; confirmar contra el original antes de citar en la app. | [V] con reserva |
| E12 | FAO / PESA / Embajada de España (s. f.). *Buenas prácticas: uso del ensilaje. Comportamiento productivo de ganado alimentado con ensilaje bajo condiciones de trópico seco*. https://www.fao.org/3/a-at786s.pdf | No vista | *"el proyecto PESA propone prácticas como el ensilaje como una alternativa rentable para la alimentación de ganado en la época seca"* | Municipio de Morolica (*"una de las regiones más secas del país, con un período de sequía que a veces es mayor a los seis meses"*). El texto no nombra el departamento; Morolica pertenece a Choluteca [R, conocimiento propio sin verificar en línea]. Ensilaje de sorgo a los 65 días. Resultado económico: casi 30 lempiras diarios de aumento de rentabilidad (según el análisis del propio documento, con su hato de prueba). Sin año visible. | [V] |
| E13 | Espinoza Ayala, A., Colbert, R. W., Rodríguez, I. Y. y Rosas Sotomayor, J. C. (2021). *Caracterización fenotípica de accesiones de sorgo para la adaptación a condiciones de sequía del Corredor Seco Centroamericano*. Ceiba (Zamorano Investiga) 22-35. https://revistas.zamorano.edu/CEIBA/article/download/1266/1202/3407 | No vista | *"Las accesiones PCR 3-22, Blanco Tortillero, DICTA 29, PCR 1-16, CENTA RCY, Sureño y Sureño II presentaron los mayores rendimientos y la mejor tolerancia a la sequía."* | Ensayo con riego por goteo en Zamorano (800 m, 1 100 mm anuales, no es zona sur). *"Se sugiere continuar con la validación en finca"*. Apoya sorgo como cultivo tolerante, no una recomendación de variedad para Choluteca. | [V] |
| E14 | Guillén, J. F. (2024). *Guía de buenas prácticas para el manejo del cultivo de frijol (Phaseolus vulgaris) en Honduras*. AgriLAC Resiliente / CGIAR. https://cgspace.cgiar.org/server/api/core/bitstreams/89f3571d-01c3-431d-9f78-9ca6ecd0f7f8/content | CC BY-NC 4.0 | *"Período de siembra comprendido a finales de agosto a principios de septiembre, representa el 70-80 % del área total sembrada por año agrícola"* (Postrera). *"En la región oriente del país ... la mejor época para sembrar frijol es durante la postrera, es decir a finales de agosto y principios de septiembre"* | La guía habla de oriente (El Paraíso, Olancho). No da fechas para el sur. Apante: mediados de noviembre a enero con riego o humedad residual. Tabla de variedades DICTA con días a floración y madurez, sin tolerancia a sequía. | [V] |
| E15 | FAO/IICA (2023). *Mesas Técnicas Agroclimáticas (MTAs)*. Nota de buenas prácticas 01. https://www.fao.org/3/cd0364es/cd0364es.pdf | No vista | *"las reuniones de las MTA tienen lugar antes del inicio de las fechas de siembra clave ... se crean tres boletines agroclimáticos al año para abordar las siembras de Primera, Postrera y Apante"* | Describe el proceso institucional de las MTA en Honduras bajo la SAG. No da recomendaciones de campo. | [V] |

### 5.2 Ítems [U] (solo búsquedas o páginas no leídas; no usar como base del asistente)

| ID | Referencia | Qué se sabe | Qué falta |
|---|---|---|---|
| E16 | SAG-UPEG, *Boletín de postrera 2021 – Choluteca*. https://www.upeg.sag.gob.hn/wp-content/uploads/2022/07/Boletin-de-postrera-2021-Choluteca.pdf | Según un resumen de búsqueda: camas altas de 20 cm en valles, variedades criollas y DICTA. URL dio 404. | Leer el PDF original (es el documento más específico para el sur). |
| E17 | SAG/DICTA/INFOAGRO, *Reporte Agrometeorológico* XIV n.º 09, 11, 12 (2026). | Resumen previo del repositorio las cataloga como [V] (n.º 09). Las URL de n.º 11 y 12 dieron 404 en esta sesión. | Reverificar. Licencia no vista. |
| E18 | UNDP/GEF, proyecto de ganadería sostenible (semillas de pasto Mulato y Mombasa, cercas vivas, 650 fincas en Yoro, Olancho, Choluteca y Valle). https://www.undp.org/es/node/287496 | Solo resumen de búsqueda. Página dio 403. | Resultados medidos. Es la única referencia a silvopastoreo en Choluteca/Valle. |
| E19 | FAO Honduras, proyecto TCP/HON/3504 (4 000 familias, 83 comunidades, 6 municipios de Choluteca, canícula 2014). https://www.fao.org/honduras/programas-y-proyectos/historias-de-exito/es/ | Solo búsqueda; página dio 404. | Texto y lista de medidas. |
| E20 | CATIE-ESCALAR (2024), cosecha de agua de lluvia en el Corredor Seco. https://catie.ac.cr/2024/07/23/familias-del-corredor-seco-centroamericano-gestionaran-mas-de-10-millones-de-litros-de-agua-de-lluvia-para-la-epoca-de-sequia | Solo búsqueda; 403. | Diseños, volúmenes y resultados. |
| E21 | GWP Centroamérica, guía de cosecha de aguas lluvias. https://gwp.org/globalassets/global/gwp-cam_files/ea_cosecha-aguas-lluvias_fin.pdf | Solo búsqueda; 404 tras redirección. | Contenido y año. |
| E22 | GWP/COSUDE (2014), uso del SPI para sistemas de alerta temprana. Velásquez López (2019), *Agua, Saneamiento & Ambiente* 14(1). | Rescatados de la sesión anterior como [V]; no los reverifiqué. | Reverificar antes de usar. El texto sobre SPI−umbrales por actividad sigue siendo aspiracional. |
| E23 | Schoonhoven et al.; ILRI-DICTA (2005) sobre escasez de forraje; FEWS NET (jun-2026). | Solo resultados de búsqueda. | Leer originales. |

### 5.3 Qué respalda cada línea de medida

| Línea | Ítems [V] que la respaldan | Alcance real de la evidencia |
|---|---|---|
| Granos básicos (calendario) | E14, E15 | Fechas de postrera para oriente. Las fechas de Choluteca/Valle no están respaldadas. |
| Granos básicos (variedades) | E13, E14 | Sorgo con tolerancia en ensayo con riego, no en finca. Frijol: solo ciclo en días, sin tolerancia a sequía. Maíz: sin ítem. |
| Conservación de suelo y agua | E03, E04, E05 | Quesungual en Lempira; FAO 2023 solo describe lo que se financió. |
| Ganado y pasto | E02, E12 | Ensilaje en Morolica y en estudios de adopción. Silvopastoreo: sin ítem [V]. Pastos/ forrajes por zona: sin ítem [V]. |
| Agua | E05, E06, E08, E11 | Se cita lo que hacen proyectos y protocolos. Diseños y volúmenes: sin ítem [V]. |
| Alerta temprana y contexto | E06, E07, E08, E09, E10, E15 | Suficiente para explicar los mecanismos; no para recomendar acciones por parte de GCI. |

## 6. Vacíos y riesgos

1. **Sin ítem [V] para:** silvopastoreo, variedades de maíz tolerantes (DICTA), variedades de frijol tolerantes a sequía, calendario de postrera para Choluteca/Valle, diseño de cosecha de agua, y umbrales oficiales de COPECO (documento primario).
2. **Calidad:** 7 de 15 ítems [V] describen proyectos o contexto, no medidas con efecto medido. Solo E03 y E13 son estudios con datos, y ninguno es del sur.
3. **Licencias:** conocidas solo en E01 (CC BY-NC-ND 4.0), E05 (CC BY-NC-SA 3.0 IGO) y E14 (CC BY-NC 4.0). Todas son **NC**: citar con enlace y cita corta es lo prudente; no copiar tablas ni figuras. Las demás: no vistas (IFRC, FAO/IICA, PMA, CENAOS, SICA, SAG). Hay que preguntar o aceptar solo cita breve con atribución.
4. **El PDF del marco ONU está en un host `test-assets-*`**; falta la fuente canónica (ReliefWeb o FAO/OCHA).
5. **Reiber et al.:** conciliado a 2013, vol. 1, n.º 2. La nota anterior (2010, "1(1)") queda descartada con esta lectura de la página de la revista.
6. **Los textos de IFRC y de la prensa sobre SPI tienen la misma ambigüedad** (§3). No hay evidencia suficiente para fijar el umbral.
7. **Las citas de E03 se obtuvieron resumidas por la herramienta de lectura de páginas.** Verificar con el PDF si se publican en la app.
8. **Nada de este informe prueba que una medida reduzca pérdidas en Choluteca/Valle.** Los ítems solo respaldan frases condicionales y atribuidas.

## 7. Preguntas para el propietario

1. ¿Puede conseguir o pedir a COPECO/CENAOS el **Plan Nacional de Reducción de Riesgos por Sequía** o el boletín de alertas con los criterios de SPI? Sin eso, ¿acepta que GCI no muestre ningún umbral de COPECO ni del EAP?
2. ¿Contacto con la Cruz Roja Hondureña/IFRC para aclarar el sentido de "SPI > −1.5" y obtener el EAP completo (no solo el resumen)?
3. ¿Se autoriza la señal S1 (resumen citado del pronóstico CENAOS, con revisión manual) y el enlace S2 a copeco.gob.hn/alertas? ¿Quién revisa el texto científico en español (DEC-42)?
4. ¿Se acepta que las licencias NC (E01, E05, E14) limiten el uso a cita breve con atribución? ¿Se aceptan fuentes sin licencia visible con solo cita corta y enlace?
5. ¿Quién valida con la SAG/DICTA regional (zona sur) las fechas de postrera y las variedades? ¿Se puede obtener el boletín de postrera de Choluteca (E16) por un canal oficial?
6. ¿Los 15 ítems [V] bastan para que el asistente emita recomendaciones **condicionadas y atribuidas**, o prefiere que no emita ninguna hasta cubrir los vacíos de §6?
7. ¿Se autoriza ampliar la investigación a silvopastoreo, maíz y cosecha de agua con fuentes de Zamorano, CATIE y DICTA?

## 8. Fuentes consultadas

Leídas [V] (texto extraído):
- IFRC EAP resumen: https://go-api.ifrc.org/api/DownloadFile/83851/EAP2023HN02_EAPSummary
- IFRC activación 2023: https://go-api.ifrc.org/api/DownloadFile/84832/MDRHN018ea
- IFRC DREF 2026: https://go-api.ifrc.org/api/DownloadFile/96492/MDRHN028do
- CENAOS SON 2026: https://cenaos.copeco.gob.hn/productos/Pronostico_Estacional_Resumen/Pronostico_Estaciona_Resumen.pdf
- Plan regional ENOS (SICA): https://www.nrc.no/globalassets/pdf/tenders/norcap/consultancy-for-the-operational-strengthening-of-the-regional-enso-plan-20262027/annex-1---plan-regional-enos-2026---11062026.pdf
- Acción anticipatoria Honduras 2026: https://test-assets-opsaa.iica.int/storage/resources/resource_1785346174_es.pdf
- PMA: https://docs.wfp.org/api/documents/WFP-0000172660/download
- FAO 2023: https://www.fao.org/3/cc6962en/cc6962en.pdf
- FAO/IICA MTA: https://www.fao.org/3/cd0364es/cd0364es.pdf
- FAO ensilaje: https://www.fao.org/3/a-at786s.pdf
- Guía de frijol AgriLAC: https://cgspace.cgiar.org/server/api/core/bitstreams/89f3571d-01c3-431d-9f78-9ca6ecd0f7f8/content
- Zamorano sorgo: https://revistas.zamorano.edu/CEIBA/article/download/1266/1202/3407
- Quesungual CIAT: https://cgspace.cgiar.org/bitstream/10568/21845/1/22706.pdf
- Acta Agronómica: https://revistas.unal.edu.co/index.php/acta_agronomica/article/view/20123/21201
- Reiber et al.: http://www.tropicalgrasslands.info/index.php/tgft/article/view/96
- Calvo-Solano et al.: https://archivo.revistas.ucr.ac.cr//index.php/agromeso/article/view/30828
- Prensa (alertas COPECO): https://www.elheraldo.hn/ehambiente/significado-estado-alertas-sequia-honduras-GD31764570

No leídas [U] (resultados de búsqueda o error al descargar): ver T12, T15 y §5.2.
