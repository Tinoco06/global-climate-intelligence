# Investigación — Fuentes para "exposición agrícola" (cultivos y ganadería), Honduras

**Estado:** borrador de investigación para decisión del propietario. **Ninguna fuente aquí está aprobada.**
**Fecha:** 2026-12-17 · **Alcance:** solo Honduras; caso demostrativo Choluteca y Valle.
**Base:** `AGENTS.md`, ADR-0011 (propósito), ADR-0012 (estadísticas solo a nivel departamento; celdas ERA5 0,25°, CHIRPS 0,05°), `05_NON_GOALS.md` (sin rendimiento/pérdida/finca), `06_DATA_SOURCES.md` (formato).

**Etiquetas:** **[V]** leído en página/API oficial (URL + cita). **[T]** probado (código HTTP). **[U]** no verificado (snippet de búsqueda o página ilegible). **[R]** recomendación mía.
**Límites:** WebFetch devuelve resúmenes automáticos de página, no texto crudo: la redacción de licencias debe re-copiarse de la página oficial antes de publicarla. No se descargó ningún conjunto de datos (>20 MB; solo cabeceras HTTP). Las páginas de ASAP (HTTP 503 [T]), JRC Data Catalogue ("Request Rejected") y GAEZ "terms-of-use" (sin texto) no se pudieron leer.

## 1. Resumen

1. **Mejor candidato para "dónde hay cultivo": ESA WorldCover 2021 (clase Cropland, 10 m)** — CC BY 4.0 [V], acceso anónimo por AWS S3 [V,T]. Es mapa de cobertura, no de cultivos concretos.
2. **Mejor candidato para ganadería: FAO GLW4 bovinos** — licencia **CC0 1.0** [V vía API Dataverse], ~10 km (5 arcmin), sin cuenta [T: 303 de descarga]. **Año de referencia en conflicto:** Dataverse publica GLW4 **2015** (publicado 2022-12) [V]; la página FAO dice que en 2024 se liberó un GLW "alineado con FAOSTAT 2020" [V]; no encontré dónde se descarga la versión 2020 [U].
3. **Cultivos concretos (maíz, frijol, café…): MapSPAM 2020 v2r2** — CC BY 4.0 según términos IFPRI [V], 5 arcmin (~10 km), pero es **modelo de asignación**, no observación, y los ZIP globales pesan 66–109 MB (no descargados).
4. **Estadística oficial complementaria:** Censo Agropecuario Nacional (CAN) 2024, datos **preliminares**, INE/SAG; trae tablas **por departamento** (existencias bovinas, productores, área sembrada nacional por cultivo) [V]. **Licencia/reutilización: no declarada en lo leído [U].** Es la única fuente nacional con unidad departamental real.
5. GAEZ, WorldCereal, ASAP, GEOGLAM, FEWS NET: no recomendados para el MVP (ver §3).
6. Cualquier estadística derivada (p. ej. "% de cultivo en SPI-3 ≤ −1") **requiere aprobación del propietario** (AGENTS §2–3, ADR-0012). Ver §5.

## 2. Tabla comparativa

| # | Fuente | Variable / clase | Año ref. | Resolución | Cobertura | Formato | Tamaño p/ Honduras | Licencia (como leída) | ¿Cuenta? | Documentación de método |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **ESA WorldCover v200** | Cobertura del suelo, 11 clases (incl. cropland) | 2021 (también 2020 v100) | 10 m | Global | COG GeoTIFF, teselas 3°×3°, EPSG:4326 | Honduras ≈ 6 teselas (N12/N15 × W090/W087/W084) [R]; **una tesela, N12W090 = 80,96 MB [T]** | CC BY 4.0 [V] | **No** (S3 `--no-sign-request`; visor/Terrascope sí piden registro [V]) | Informe de validación (no leído) |
| 2 | **FAO GLW4 bovinos** (Dataverse) | Cabezas por píxel (Da), densidad, etc. | **2015** (Dataverse) · "2020" (página FAO) | 5 arcmin ≈ 10 km (procesado a ~1 km y agregado) | Global | GeoTIFF + metadatos HTML | `5_Ct_2015_Da.tif` = **10,2 MB global** [V]; otros ~6 y ~1 MB | **CC0 1.0** [V] | **No** (303 a la descarga [T]) | Metadatos HTML en el dataset; paper ESSD 2025 en revisión [U] |
| 3 | **MapSPAM 2020 v2r2** (IFPRI) | Área cosechada/física, producción, rendimiento por cultivo (~42 cultivos [U]) | 2020 (año exacto [U]) | 5 arcmin | Global | CSV y GeoTIFF en ZIP | Global: 66–109 MB por ZIP GeoTIFF [V]; recorte a Honduras requiere bajar el ZIP | CC BY 4.0 + frase obligatoria en adaptaciones [V] | No (Dataverse público) | Readme_SPAM2020V2r2.txt (5 KB, no leído) |
| 3b | MapSPAM 2010 v2.0 | idem | 2010 | 5 arcmin | Global | idem | 143–204 MB por ZIP [V] | CC BY 4.0 [V] | No | ReadMe_v2r0_Global.txt |
| 4 | **WorldCereal 2021 v100** | Cultivos temporales, maíz, irrigación, cereales de invierno/primavera (+ confianza) | 2021 | 10 m | Global por AEZ (106 AEZ) | GeoTIFF en ZIP por producto | **236,9 GB total; ZIP individuales 3,8–25 GB** [V] | CC BY 4.0 (API Zenodo: `cc-by-4.0` [T]) | No | Paper ESSD 15, 5491 (2023) [U: no leído]; exactitud global temp. crops UA 88,5 %/PA 92,1 % [U] |
| 5 | Copernicus Global Land Cover CGLS-LC100 v3.0.1 | 23 clases + fracción de cultivo | 2015–2019 (aquí 2019-nrt) | 100 m | Global | GeoTIFF | Crops-CoverFraction **3,0 GB** global; clasificación discreta 1,7 GB [V] | CC BY 4.0 [V] (Zenodo) | No | Documentación CLMS (no leída) |
| 6 | **FAO GAEZ v4** | Aptitud/rendimiento potencial, uso de suelo 2010 | clima 1961–2010 | 5 arcmin | Global | Portal | n/d | Docs: CC BY-**NC-SA** 3.0 IGO [U: snippet]; **portal sin licencia clara** [V: sin texto] | n/d (el portal enlaza `gaez-v4-data.fao.org/data/`: HTTP 200 [T]) | Documentación de modelo (OpenKnowledge) |
| 7 | JRC ASAP | Máscaras cultivo/pastizal (fracción) + alertas CSV a nivel subnacional desde 2001 | máscaras v04 (2023-12) | ~0,5–1 km (**fuentes discrepan** [U]) | Global | GeoTIFF, CSV, shapefile | n/d | **No leída** (sitio 503 [T]); piden citar [U] | n/d | JRC137153 [U] |
| 8 | GEOGLAM Crop Monitor | Boletines mensuales; capas EO | — | — | Cobertura Honduras no verificada | PDF/web | — | **No leída** | — | — |
| 9 | FEWS NET zonas de medios de vida Honduras | Polígonos de zonas (HN_LHZ_2014) | dic. 2014 (también `fsc units` feb. 2026 [U]) | Polígonos (no raster) | Honduras | .zip, .geojson, .kml [V] | n/d | **Ninguna licencia nombrada**; aviso "not official U.S. Government information"; política "Data Attribution" enlazada, no leída [V] | No indicado | Talleres de expertos [U] |
| 10 | **INE/SAG CAN 2024** | Productores, explotaciones, existencias (bovinos…), área sembrada/cosechada por cultivo (nacional y ciclo) | Año agrícola 2023–2024; existencias al 1-sep-2024 [V] | **Departamento** (tablas/gráficos) | Honduras | PDF (52 pp.) | PDF 1,3 MB [V] | **No declarada** [U] | No | Metodología en el propio PDF; "Datos preliminares" [V] |
| 11 | FAO/GIEWS ficha país y calendario | Primera ~70 % del maíz anual; Postrera ~20–30 % (menor) [V] | 2026 | País | Honduras | Web/PDF | — | "© FAO, 2026"; sin licencia de datos [V] | No | Texto narrativo |

Citas clave: WorldCover "provided free of charge, without restriction of use" (página data-access, resumen WebFetch) [V]; AWS: licencia "CC-BY 4.0", "(No AWS account required)", `aws s3 ls --no-sign-request s3://esa-worldcover/` [V] https://registry.opendata.aws/esa-worldcover-vito/. IFPRI: "materials will be made available under the Creative Commons Attribution 4.0 International (CC-BY-4.0). This license contains permission to reuse, distribute, and reproduce content even for commercial purposes" y, para adaptaciones, añadir "This data was provided by the International Food Policy Research Institute (IFPRI). IFPRI bears no responsibility for the analyses or interpretations of the data presented here." [V, términos en la API Dataverse de doi:10.7910/DVN/SWPENT]. GLW4: campo `license` = CC0 1.0 [V, API doi:10.7910/DVN/LHBICE].

## 3. Evaluación por fuente (solo lo no obvio en la tabla)

**WorldCover cropland.** Clase de cobertura, no de cultivo: no distingue maíz de caña ni cultivo de barbecho; el año es 2021 (año de El Niño/variabilidad; la página advierte que cambios 2020→2021 mezclan cambio real y diferencias de algoritmo [V]). Si los cultivos permanentes (café, palma) están o no en "Cropland" **no se verificó** [U]; es crítico en Honduras (el café es ~32 % de la superficie agrícola según una ficha MAPA [U]). Agregada a la rejilla CHIRPS (0,05° ≈ 5,5 km) se obtendría una *fracción de cultivo por celda* (conteo de píxeles, método simple y reproducible [R]). A nivel departamento: Choluteca ≈ 150 celdas CHIRPS, Valle ≈ 53 (ADR-0012) → suficiente para fracciones; ERA5 (≈6 y ≈2 celdas) mantiene la advertencia de pocas celdas.

**GLW4.** Resolución ~9,3 km: Choluteca ≈ 52 celdas, Valle ≈ 19 celdas [R, cálculo propio de área/86 km²]. Modela **distribución** de censo sub-nacional, no ganado real por píxel; está desagregado con Random Forest a partir de datos de censo [U: snippet PMC]. Los conteos por píxel **no se deben presentar como ganado observado**. Compáralo con CAN 2024: bovinos Choluteca **141.081** cabezas / 2.715 explotaciones; total nacional 2.252.573 [V]; Valle ≈ 54.214 (leído de un gráfico ordenado; confirmar en la tabla 7 completa) [V parcial].

**MapSPAM 2020.** Único gridded con cultivos individuales y área/producción, con ventaja de cubrir frijol y maíz (base del Corredor Seco). Es un modelo de entropía cruzada que reasigna estadísticas subnacionales; la calidad en Honduras depende de qué estadísticas subnacionales entraron (no verificado [U]). Resolución 10 km ≈ 1 celda ERA5/4. Estadísticamente no se puede decir nada municipal (ADR-0012). Ojo: bajar el ZIP global (≥66 MB) excede mi límite de 20 MB; hacerlo exige aprobación.

**CAN 2024 (preliminar).** Cubre estructura (productores, explotaciones, existencias, área por cultivo/ciclo). Lo que vi por departamento: productores, explotaciones de granos básicos (% por depto.: El Paraíso 13,0 %, F. Morazán 9,4 %, Lempira 9,2 %, **Choluteca 8,4 %**, Olancho 8,3 %), existencias bovinas/porcinas/aves. No encontré **área sembrada por departamento** (solo nacional y por ciclo) [U: no leí las 52 páginas completas]. Conversión declarada en el informe: "Manzanas a hectáreas se dividió entre 1.43; Quintales a toneladas métricas se dividió entre 22" [V]. Estado preliminar → citar como tal; permiso de reutilización y modo de acceso a microdatos/tablas **por consultar al INE**.

**No recomendadas ahora:**
- **GAEZ v4:** mide *aptitud/rendimiento potencial* bajo supuestos, no exposición; la documentación citada es **no comercial + share-alike** [U], lo que chocaría con la política de datos redistribuibles; hay GAEZ v5 (2025) [U].
- **WorldCereal:** 237 GB, ZIP de 4–25 GB por producto globales (no hay descarga por país en Zenodo [V]); cobertura/exactitud en tierras tropicales de pequeños productores no verificada; "temporary crops" excluye perennes.
- **CGLS-LC100:** CC BY y 100 m, pero 2019 y 3 GB; WorldCover es más reciente y fino.
- **ASAP / GEOGLAM / GIEWS:** son *monitoreo de condición actual y alertas* (productos de terceros). Si se publicara su "warning" junto a nuestro SPI se mezclaría análisis ajeno con el nuestro, y no pude leer sus licencias. Útiles solo como contexto narrativo (cita), no como dato derivado.
- **FEWS NET zonas de medios de vida:** polígonos expertos (2014), sin licencia nombrada; **no usar sin su política de atribución** [U]. Podría servir para describir "qué se cultiva/cría" en cada zona, pero no para cifras.

## 4. Ranking [R]

| Pos. | Fuente | Por qué |
|---|---|---|
| 1 | **WorldCover 2021 cropland** | Licencia clara (CC BY 4.0), acceso anónimo [T], 10 m permite fracción por celda de cualquiera de nuestras rejillas; método simple y auditable. Verificar antes la definición exacta de la clase. |
| 2 | **GLW4 bovinos** | CC0, 10 MB, sin cuenta; única capa de ganado espacial; contraste posible con CAN 2024 por departamento. Pendiente: confirmar año (2015 vs 2020). |
| 3 | **MapSPAM 2020 v2r2** | Único con cultivos individuales (maíz/frijol/café); CC BY 4.0 con frase obligatoria; pero modelada y de ~10 km. Solo si el propietario quiere cultivos específicos. |
| + | **CAN 2024** como referencia *estadística departamental* (no raster) | Fuente oficial; falta licencia/permiso. |

## 5. Propuesta de visualización sin inventar impactos (solo texto)

Principio: mostrar **coincidencia espacial entre un indicador observado y un activo expuesto**, nunca pérdida, rendimiento ni causalidad (05_NON_GOALS; AGENTS §6).

1. **Capa de contexto ("qué hay aquí")**, sin cruce: fracción de cultivo (WorldCover) y densidad de bovinos (GLW4) como capas de fondo conmutables, con leyenda "distribución estimada, año X, resolución Y", etiquetadas como *no observación del año actual*.
2. **Exposición como coincidencia**, por departamento: "En {dpto.}, **N %** del área de cultivo estimada (WorldCover 2021, celdas CHIRPS de 0,05°) está en celdas con SPI-3 CHIRPS ≤ −1 en la década {fecha}". Redacción fija: "Esto indica coincidencia entre sequía observada y tierra cultivada; **no** indica daño, pérdida ni rendimiento". Igual para bovinos: "N % de la distribución estimada de bovinos (GLW4 {año}) en celdas con SPI-3 ≤ −1".
3. **Una fuente de SPI a la vez** (ADR-0002): una estadística para CHIRPS y otra para ERA5, **nunca combinadas**. ERA5: mostrar "celdas equivalentes" y la advertencia ADR-0012 (<3). Valle y Islas de la Bahía quedarán advertidos.
4. **Incertidumbre visible**: año de la capa de exposición ≠ año del SPI; cobertura de ponderación (cuántas celdas CHIRPS caen dentro del departamento); umbral ≤ −1 mostrado como parámetro, no como "sequía".
5. **Serie temporal** de esa coincidencia por década (mismo método) con la comparación contra el historial **solo si** ya se publica el historial de SPI.
6. **Comparación con CAN 2024**: tabla departamental de existencias/explotaciones como referencia, junto a la estimación GLW4 sumada al departamento, mostrando la **diferencia** (no ocultarla).
7. **Calendario Primera/Postrera** (GIEWS, narrativo): usarlo solo como texto/chip estacional ("Primera ≈ 70 % del maíz anual"), con cita; no calcular fenología propia.

**Cálculo (batch offline):** agregar WorldCover a la rejilla CHIRPS (fracción de píxeles cropland por celda), ponderar por área de celda; intersectar con Natural Earth admin-1; guardar fracciones por celda y totales por departamento en el paquete de datos (ADR-0015). Todo esto **requiere aprobación** (estadística nueva, ADR nuevo).

## 6. Preguntas para el propietario

1. ¿Aprueba la exposición **solo como coincidencia** (SPI ≤ umbral × capa de activo) y la redacción "no indica pérdida"? ¿Qué umbral por defecto (−1)? ¿Se prefiere reportar "% del área de cultivo" o "N celdas"? (Estadística derivada nueva → ADR.)
2. **Café y cultivos permanentes:** ¿se incluyen? WorldCover puede excluirlos [U]; decide si la exposición se limita a anuales/granos básicos.
3. **Ganado:** ¿GLW4 (2015, CC0) es aceptable como contexto aunque el año difiera del SPI, o espera la versión 2020 de FAO (ubicación no hallada)?
4. **MapSPAM 2020:** ¿vale descargar un ZIP global de ≥66 MB para obtener maíz/frijol? ¿O bastan WorldCover + CAN?
5. **CAN 2024:** ¿quiere contactar INE/SAG para confirmar licencia y acceso a tablas departamentales (incluida **superficie sembrada por departamento**), dado que es preliminar?
6. ¿Autoriza descargar ~6 teselas WorldCover (≈0,5 GB, mi estimación [R]) o lectura por rangos de COG? El motor offline actual solo usa fuentes sin cuenta; WorldCover y GLW4 cumplen.
7. ¿Se incluyen las zonas de medios de vida de FEWS NET como texto de contexto? Falta confirmar su política de atribución.

## 7. Pruebas realizadas

| Prueba | Resultado |
|---|---|
| HEAD teselas WorldCover v200 N12W090 | **HTTP 200, 80.955.299 bytes** [T] |
| HEAD Dataverse GLW4 cattle 2015 (`5_Ct_2015_Da.tif`) | **HTTP 303** (redirección a almacenamiento) [T] |
| API Dataverse licencias (cattle LHBICE, SPAM 2010 PRFF8V, SPAM 2020 SWPENT) | CC0 1.0; CC BY 4.0 vía términos; términos IFPRI CC-BY-4.0 [V] |
| API Zenodo 7875105 | `license: cc-by-4.0` [T] |
| ASAP `download.php`, home | **HTTP 503** [T] |
| `gaez-v4-data.fao.org/data/`, fews.net, cropmonitor.org, ine.gob.hn, FAO GIEWS | HTTP 200 [T] |
| Zenodo 3939050 (CGLS) con curl | HTTP 403 (curl); WebFetch sí leyó el registro |

## 8. Fuentes

- WorldCover: https://worldcover2021.esa.int/ (timeout), https://esa-worldcover.org/en/data-access , https://registry.opendata.aws/esa-worldcover-vito/ , https://zenodo.org/records/7254221 (124 GB en 18 ZIP macro-teselas)
- GLW4: https://www.fao.org/livestock-systems/global-distributions/en/ ; https://dataverse.harvard.edu/ doi:10.7910/DVN/LHBICE ; ESSD preprint https://essd.copernicus.org/preprints/essd-2025-175 [U]
- MapSPAM: doi:10.7910/DVN/SWPENT (2020 v2r2), doi:10.7910/DVN/PRFF8V (2010 v2.0); mapspam.info devolvió HTTP 403
- WorldCereal: https://zenodo.org/records/7875105 ; https://essd.copernicus.org/articles/15/5491/2023/
- CGLS-LC100: https://zenodo.org/records/3939050 ; https://land.copernicus.eu/en/products/global-dynamic-land-cover
- GAEZ: https://www.fao.org/gaez/gaezv4/en ; licencia NC-SA solo por snippet (openknowledge.fao.org, IPUMS)
- ASAP: https://agricultural-production-hotspots.ec.europa.eu/ (503); snippets JRC data.jrc.ec.europa.eu/dataset/jrc-10112-10005, publications.jrc.ec.europa.eu JRC137153 [U]
- FEWS NET: https://fews.net/honduras-fews-net-lhz-units-december-2014
- GEOGLAM: https://cropmonitor.org/
- INE CAN 2024: https://ine.gob.hn/wp-content/uploads/2026/01/Informe-resultados-preliminares-CAN-2024-1.pdf (texto extraído localmente)
- FAO GIEWS Honduras: https://www.fao.org/giews/countrybrief/country.jsp?code=HND ; calendario FAO https://cropcalendar.apps.fao.org/ (sin texto leído)
