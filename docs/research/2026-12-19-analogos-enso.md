# Años análogos de ENSO: evidencia para una propuesta (investigación)

**Fecha:** 2026-12-19 · **Estado:** borrador de investigación para decisión del propietario. No hay nada implementado ni aprobado. **No crea ningún ADR.**
**Alcance:** ¿Puede GCI mostrar cómo se comportó su propio historial SPI-3 (CHIRPS `spc03`, ERA5 `spa03`, 1991–2026, media regional por dekad y departamento) en años pasados con un estado ENSO parecido al actual, sin producir un pronóstico propio?
**Etiquetas:** **[V]** leído en una fuente (URL o ruta:línea) · **[T]** probado en esta sesión · **[U]** sin verificar (incluye lo que solo vi en un extracto de búsqueda) · **[R]** recomendación o inferencia mía.

**Fuentes consultadas:** CPC/NOAA (tablas ONI y RONI, discusión ENSO, outlooks de diciembre 2026, aviso NWS PNS 26-05), aviso legal de NWS, CENAOS-COPECO (perspectiva SON 2026), CRRH-SICA (LXXVIII Foro, jul 2025), Kowal et al. 2022, Maldonado et al. 2018, FAO GIEWS 2019, y del repositorio `AGENTS.md`, docs 04 y 05, ADR-0015 (enmienda 2.0.0), ADR-0017, `docs/13_RESUMPTION_STATUS.md` y `web/public/data/stats/`. Lista completa de URLs en §10.

**Ejecutado:** solo lectura. Descargué con `curl` tres tablas de texto de CPC (≈ 23 KB, 15 KB y 17 KB) y dos PDF públicos a una carpeta temporal **fuera del repositorio**. Leí `web/public/data/stats/*.json` sin modificarlo. No edité código, no hice commit, no guardé datos en el repositorio.

## 1. Resumen

1. **El índice oficial cambió en 2026 [V].** Desde el 2026-02-01 CPC usa el **RONI** (ONI relativo) para monitorear y pronosticar ENSO. El ONI sigue publicándose, pero ya no es el oficial.
2. **`oni.ascii.txt` ya no es el ONI de ERSSTv5 [T].** Sus valores coinciden con la tabla ERSSTv6. El archivo v5 pasó a `oni.v5.ascii.txt` y está congelado desde 2026-07-28. Un consumidor automático puede cambiar de serie sin aviso.
3. **El conjunto de años análogos depende del índice [T].** Con umbral de pico ≥ 1.5 entre 1991 y 2025, el ONI v6 da 1991–92, 1997–98, 2009–10 (justo 1.50), 2015–16 y 2023–24. Con el RONI, 2023–24 baja de 1.99 a 1.42 y queda fuera. En SON, 2026 es el primero del registro en el ONI v6 (2.73) y el segundo en el RONI (2.15, tras 1997).
4. **Muestra mínima [T].** n = 4–5 años con pico ≥ 1.5 (según el índice), y solo 1997 y 2015 se acercan a la intensidad de 2026. 1982–83 queda fuera del historial (empieza en 1991).
5. **Precedente real [V].** CENAOS usó años análogos (1982, 1997, 2015, 2023) en su perspectiva del 2026-09-09. El Foro del Clima de América Central (FCAC) lista años análogos por país. Ninguno documenta el criterio de selección [U].
6. **Ciencia [V].** ENSO es el modulador interanual principal, pero explica una parte moderada de la varianza (R² 0.09–0.27 según la ventana). El efecto es más robusto de julio a octubre (canícula y Postrera) que en mayo–junio. Los años con El Niño fuerte no son homogéneos.
7. **Los meses siguientes al pico actual son ene–jun 2027 [R]:** estación seca y arranque de Primera, donde la evidencia es más débil. Una prueba con datos de GCI muestra dispersión grande y desacuerdo entre CHIRPS y ERA5 (§7).
8. **Licencia [V/U].** Contenido de NWS: dominio público salvo aviso en contrario. Ninguna página de CPC que leí lo repite para el archivo ONI [U].
9. **Estado actual [V].** Aviso de El Niño vigente (discusión del 2026-12-10). Probable evento fuerte a muy fuerte hasta ene–mar 2027 (>81 %). Próxima discusión: 2027-01-14.
10. **Recomendación [R]:** mostrar los años como líneas individuales, mismo producto y misma dekad, sin promedio y sin conteos propios de los análogos. Cualquier agregado de los análogos exige una decisión nueva.

> **Nota posterior (2026-12-19, Opus).** Mientras se escribía esta nota, el propietario aprobó ADR-0024 (compendio entre años): la banda 1991–2025 y la posición del último año, como conteos y sin «récord». Por eso el ADR de años análogos sería el **ADR-0025**, no el 0024. La banda de ADR-0024 puede servir de fondo a las líneas de los análogos. Un conteo o un promedio *de los análogos* sigue siendo una estadística nueva, fuera de ADR-0024. Lo que abajo se atribuye a DEC-31 corresponde en realidad a ADR-0024 y a §4.5 del diseño del historial: DEC-31 trata del acuerdo entre productos, no de agregados entre años.

## 2. El índice

### 2.1 Archivos de CPC (leídos en esta sesión) [T]

| Archivo | Contenido | Formato | Última modificación |
|---|---|---|---|
| `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt` | ONI, hoy con ERSSTv6 | Texto, 923 líneas. Columnas `SEAS YR TOTAL ANOM`. De DJF 1950 a SON 2026 | 2026-12-03 19:31 GMT |
| `https://www.cpc.ncep.noaa.gov/data/indices/oni.v5.ascii.txt` | ONI con ERSSTv5 (heredado) | Igual. Termina en AMJ 2026 | 2026-07-28 |
| `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt` | RONI (ERSSTv6) | Texto, 923 líneas. Columnas `SEAS YR ANOM` | 2026-12-03 19:31 GMT |

- **Evidencia de que `oni.ascii.txt` es v6 [T]:** DJF 1950 vale −1.32 en `oni.ascii.txt`, −1.53 en `oni.v5.ascii.txt` y −1.3 en la tabla v6 de la página. El pico NDJ 2015 vale 2.59 en `oni.ascii.txt` y 2.75 en `oni.v5.ascii.txt`.
- **El aviso PNS 26-05 prometía que los archivos heredados no cambiarían al implementar [V]**, pero hoy la página v5 del ONI dice que «se movió» a la versión 6 [V].
- El índice de archivos de CPC (`https://www.cpc.ncep.noaa.gov/data/indices/`) lista también `Rnino34.ascii.txt`, el Niño 3.4 relativo [T]. No lo leí [U].
- **Cadencia [V]:** las páginas se actualizan hacia el día 5 de cada mes. Los valores recientes pueden cambiar hasta dos meses después de su primera publicación, por el filtro de alta frecuencia de ERSSTv6.
- **Convención de año [U]:** `YR` parece ser el año del mes central (DJF 1950 incluye dic 1949). No lo verifiqué contra CPC.

### 2.2 Definición, umbrales y bases

| Tema | ONI | RONI |
|---|---|---|
| Definición | Media móvil de 3 meses de la anomalía de TSM en Niño 3.4 (5N–5S, 120–170W) [V] | Lo anterior menos la anomalía media de los trópicos (20N–20S), reescalado para igualar la varianza del Niño 3.4 [V] |
| Base | Períodos base de 30 años **centrados y actualizados cada 5 años** [V] | 1991–2020 [V] |
| Umbral | ±0.5 °C [V] | ±0.5 °C [V] |
| Regla de episodio | ≥ 5 estaciones consecutivas traslapadas [V] | Igual [V] |
| Estatus | Se sigue actualizando, ya no es oficial [V] | Oficial desde 2026-02-01 [V] |

- Motivo del cambio según CPC: el RONI es menos sensible al período base y se alinea mejor con la lluvia y la circulación [V].
- **Consecuencia práctica [T]:** la base móvil del ONI y el salto v5→v6 hacen que los valores históricos **no sean estables**. El RONI tampoco lo es del todo (versión ERSSTv6). Cualquier uso exige guardar el archivo tal cual, con SHA-256 y fecha (ADR-0006).
- **Reclasificación [T]:** con el RONI hay La Niña continua de AMJ 2020 a FMA 2023 (35 estaciones) y episodios nuevos en JAS 2024–MAM 2025 y JAS 2025–JFM 2026. Con el ONI v6 hay dos episodios cortos en 2020–23 y ninguno en 2024–26.

## 3. Licencia y redistribución

- **Aviso general de NWS [V]:** el contenido y los datos de NWS son de dominio público salvo que la página diga otra cosa y se pueden usar gratis para cualquier fin lícito. No se puede reclamar copyright ni sugerir aval de NOAA/NWS. No se debe presentar contenido modificado como oficial. Una obra de terceros hecha en su mayoría con material NWS debe indicar qué material usó y que no tiene copyright. Página: `https://www.weather.gov/disclaimer`.
- **Archivos de CPC [T/U]:** los `.txt` solo traen la tabla, sin texto de licencia. El pie de las páginas de CPC enlaza a «Disclaimer» e «Information Quality». No abrí esos enlaces ni verifiqué que apunten al aviso de NWS [U]. ADR-0017 ya aplicó el mismo aviso general al NMME de CPC.
- **Citación [R]:** citar «NOAA Climate Prediction Center», archivo y fecha de descarga. Citar también Huang et al. 2025 (J. Climate), que CPC menciona como base de ERSSTv6 [V]. CPC no pide una fórmula de citación en las páginas leídas [U].
- **Veredicto:** redistribuir la tabla (o valores derivados) es plausible bajo el aviso de NWS [R], pero la licencia específica del archivo es **[U]**. Pasaría por el mismo trámite que ADR-0017 para IRI.

## 4. Precedente: años análogos en Honduras y Centroamérica

| Documento | Años análogos | Cómo se eligen |
|---|---|---|
| CENAOS-COPECO, perspectiva SON 2026, 2026-09-09 | 1982, 1997, 2015, 2023 (mapas de anomalía de lluvia «con años análogos», Fig. 3) [V] | **No se documenta [U].** Los cuatro son años de El Niño fuerte (inferencia mía [R]). La Fig. 1 usa el ONI y las tablas por departamento salen de ahí |
| FCAC LXXVIII (CRRH-SICA), 21–23 jul 2025, ASO 2025 | Honduras: 1989, 1996, 2001, 2012. Guatemala: 2013, 2017, 2021, 2023. Nicaragua: 1985, 2001, 2008, 2012. El Salvador: siete años. Costa Rica: «no se utiliza esta metodología» [V] | **No se documenta [U].** ENSO estaba neutro [V], así que los años no son solo de ENSO. El documento dice que AMO y otros indicadores sirven como predictores en el análisis contingente y de años análogos [V] |

- **Cuántos [V]:** 4 años en la mayoría de países, 7 en El Salvador. El Salvador declara usar tres métodos a la vez (años análogos, CPT y WRF-Clima).
- **Caveat de CENAOS [V]:** excluyó noviembre del pronóstico por la incertidumbre del método con años análogos ante un Niño extraordinario. Es un reconocimiento oficial del límite que planteamos en §5.
- **Rol [V]:** los años análogos son un insumo entre varios (modelos NMME/IRI/C3S, CPT, juicio experto). Ningún documento los presenta como pronóstico por sí solos.
- **LXXXII Foro (nov 2026) [U]:** una nota de prensa del 2026-11-28 lo menciona. No encontré el documento oficial ni su lista de años análogos, y la nota no habla de Honduras.

## 5. Ciencia: ENSO y lluvia en Honduras y el Corredor Seco

**Dirección y estaciones [V]**
- Maldonado et al. 2018 (revisión, *Rev. Biol. Trop.* 66 S1): ENSO es el modulador interanual principal en Centroamérica. Fases cálidas se asocian a menos lluvia, sobre todo en la vertiente del Pacífico. La precipitación en gran parte de la región (más en el Pacífico) se correlaciona fuerte con ENSO y con el Chorro de Bajo Nivel del Caribe.
- FAO GIEWS (2019-04-30): El Niño alarga la canícula (normalmente julio–agosto). La reducción de lluvia suele ser más marcada en el Corredor Seco, donde está el Pacífico de Honduras.
- Kowal et al. 2022 (*Int. J. Climatol.* 42, 4953), promedio espacial del Corredor Seco, 1982–2016, índice MEI. Correlación con la lluvia bimensual (R² entre paréntesis):

| Ventana | r (MEI) | R² |
|---|---|---|
| Ene–feb | −0.32 | 0.12 |
| Mar–abr | +0.30 | 0.10 |
| May–jun | −0.30 | 0.09 |
| Jul–ago | −0.49 | 0.27 |
| Sep–oct | −0.41 | 0.19 |

  El texto de la tabla extraída da r = −0.38 y R² = 0.02 para nov–dic, que no cuadran entre sí. No uso esa fila [U].

- Kowal et al. también reportan que la relación ENSO–lluvia es **más débil en mayo–junio** y que la calidad de los pronósticos estacionales empeora durante El Niño fuerte en esas fechas.

**Robustez y límites [V]**
- ENSO por sí solo no explica las sequías regionales. La severidad no es homogénea entre eventos de El Niño fuertes, y hubo sequías en La Niña (2010, pérdidas > 85 millones de USD en El Salvador) y en neutral (2001). Otros factores: Atlántico Tropical Norte y variabilidad cuasi-decadal (Kowal et al.).
- La AMO modula el efecto de ENSO sobre las sequías (Maldonado et al. 2018). Si Pacífico y Atlántico tienen señal opuesta, la respuesta es mayor; si coinciden, menor (Enfield y Alfaro 1999, según un extracto de búsqueda [U]).
- La revisión cita trabajos sobre cambios interdecadales de la teleconexión ENSO–Caribe (Giannini, Cane y Kushnir 2001) [V como referencia, contenido [U]]. Por no estacionariedad, un año de 1997 no es un «experimento repetido» de 2026 [R].
- CPC advierte que un El Niño más fuerte hace los impactos más probables, no seguros [V].
- Análogos y muestra pequeña: van den Dool 1994 (*Tellus A*) sobre cuánto hay que esperar para un análogo cercano, y Capotondi et al. 2015 (*BAMS*) sobre la diversidad entre eventos de El Niño. Los vi solo en extractos de búsqueda [U]. Los uso como contexto, no como cita de respaldo.
- La vertiente caribeña y el norte de Honduras no quedaron caracterizados en las fuentes que leí [U].

**Qué significa para GCI [R].** El efecto más robusto (jul–oct: canícula y Postrera) está a 7–10 meses. Los meses «siguientes» al pico actual (ene–jun 2027) son estación seca y arranque de Primera: justo donde la señal de lluvia es más débil. Con el SPI-3, una dekad de abril o mayo sobre acumulados de lluvia pequeños puede moverse mucho con poca lluvia absoluta.

## 6. Estado actual (2026-12-19)

- **Estatus oficial [V]:** *El Niño Advisory*, discusión ENSO de CPC del 2026-12-10. Un El Niño de fuerte a muy fuerte es probable hasta ene–mar 2027 (más de 81 %) y se debilita en la primavera boreal. Niño-3.4 de noviembre: +2.3 °C. Probabilidad de un evento histórico (≥ +2.5 °C en RONI, NDJ): 1 de 4, baja respecto del mes anterior. Próxima discusión: 2027-01-14.
- **Observado, archivo de CPC [T]:** SON 2026 = **2.73** en el ONI v6 y **2.15** en el RONI.
- **Probabilidades oficiales de CPC, emisión de diciembre 2026 [V]** (La Niña / Neutral / El Niño, %):

| NDJ | DJF | JFM | FMA | MAM | AMJ | MJJ | JJA | JAS |
|---|---|---|---|---|---|---|---|---|
| 0/0/100 | 0/0/100 | 0/0/100 | 0/1/99 | 0/15/85 | 1/58/41 | 12/72/16 | 35/58/7 | 51/44/5 |

- **Mediana del outlook RONI, diciembre [V]:** NDJ 2.31, DJF 2.20, JFM 1.77, FMA 1.23, MAM 0.79, AMJ 0.36, MJJ 0.03.
- **Pronóstico conjunto CPC/IRI [U]:** hoy CPC publica el outlook oficial por su cuenta. La página de IRI que leí tiene un gráfico con fecha 2026-10-19, no el de diciembre. No pude leer la versión de IRI de diciembre.
- **Honduras [V]:** CENAOS (2026-09-09) reportó Niño-3.4 de +2.4 °C y esperaba el pico entre octubre y enero. Su tabla de anomalía trimestral da 77 % (Choluteca) y 81 % (Valle) de lo normal, es decir, lluvias por debajo de lo normal. Es la autoridad nacional (`05_NON_GOALS.md` §1).

## 7. Prueba de factibilidad con datos de GCI [T]

Con `web/public/data/stats/` (media regional del SPI-3 por dekad), tomé los años posteriores al pico NDJ de los cinco eventos con pico ≥ 1.5 en el ONI v6: **1992, 1998, 2010, 2016 y 2024** (con el RONI, 2024 queda fuera por 1.42). Orden de las columnas: 1992 · 1998 · 2010 · 2016 · 2024. Dekad fechada el día 21. Script en una carpeta temporal, no conservado.

| Región · producto · dekad | Cinco años | Los 35 años (1991–2025): mín / mediana / máx |
|---|---|---|
| Choluteca · CHIRPS · 21-may | 0.19 · −0.85 · **1.94** · −0.33 · −0.24 | −2.58 / −0.06 / 2.20 |
| Choluteca · ERA5 · 21-may | −0.83 · −0.30 · **2.03** · −0.17 · −1.72 | −2.68 / −0.16 / 2.59 |
| Choluteca · CHIRPS · 21-jun | 0.32 · −0.89 · **1.77** · −0.25 · 1.14 | −1.58 / −0.02 / 2.03 |
| Choluteca · ERA5 · 21-jun | 0.11 · −0.48 · **2.10** · 0.05 · 0.79 | −1.69 / 0.03 / 2.60 |
| Valle · CHIRPS · 21-may | −0.23 · −1.08 · **2.28** · −0.32 · −0.28 | −2.45 / −0.22 / 2.28 |

Lectura:
- **La dispersión es casi la de todos los años.** 2010 fue muy húmedo en todas las filas. El índice ya había pasado a La Niña (JJA 2010 = −0.98 en el ONI v6 [T]), así que un «análogo por pico» no garantiza lo mismo en los meses siguientes.
- **Los productos discrepan.** En abril de 2024, CHIRPS da +1.09 y ERA5 −0.29 para Choluteca. Mezclarlos o promediarlos violaría ADR-0002.
- **Un promedio de los cinco años (entre −0.2 y +0.5 en estas filas) parecería «neutral» y ocultaría lo anterior [R].**
- Esto no es un resultado científico: n = 5, una región y fechas elegidas por mí. Solo muestra que la visualización es factible y lo que podría malinterpretarse.

## 8. Implicaciones de diseño [R]

**Encuadre.** «Qué pasó después en años con un Niño comparable». Es contexto histórico, no pronóstico. Clase de dato: SPI-3 de CHIRPS/ERA5 (observación estimada/reanálisis) más un índice de TSM observado (análisis de CPC). Ningún texto en futuro. El pronóstico oficial se enlaza (CENAOS) y las perspectivas IRI/NMME siguen separadas (ADR-0017).

**Selección.**
1. Regla fija y publicada antes de ver los datos: episodio según la regla de CPC (≥ 5 estaciones), pico NDJ ≥ umbral en el índice elegido. Mostrar **todos** los años que cumplen, no los «k más parecidos».
2. Índice primario: **RONI** (oficial desde 2026-02). Mostrar el ONI v6 como contraste donde cambie la pertenencia (2023–24 entra con el ONI v6 y sale con el RONI). CENAOS usa el ONI, así que conviene decirlo.
3. Umbral 1.5 (n = 4–5) frente a 2.0 (n = 2 con el ONI v6: 1997 y 2015; n = 3 con el RONI: 1991–92, 1997 y 2015 [T]): mostrar ambos o dejar elegir, con el n visible. Que el conjunto cambie con la regla es parte de la honestidad.
4. 1982–83 no se puede mostrar (el historial empieza en 1991). Decirlo, ya que CENAOS sí la usa.

**Presentación.**
- Líneas por año, **mismo producto, misma dekad**, ene–jun del año posterior al pico, con el año actual como referencia. Es la misma mecánica de «Misma fecha en otros años», que ya existe.
- **Sin** media, mediana, banda, ranking ni conteos («en k de n años…»). ADR-0015 (enmienda 2.0.0) prohíbe rangos, récords, diferencias, medias de período y percentiles entre años. Un solo producto a la vez, con CHIRPS y ERA5 en pestañas separadas.
- Mostrar siempre: n, el índice y el umbral, la fecha de descarga del archivo, y el texto «ENSO explica una parte moderada de la lluvia; otros factores (Atlántico) pesan». Heredar la limitación `baseline_in_sample`: la base 1991–2020 incluye a los propios análogos.
- Resolución: Choluteca y Valle por separado, sin etiquetar «años secos».
- El asistente (ADR-0016) no debe responder «qué pasará» con esta función.

**Datos e ingeniería (esfuerzo orientativo: 1–2 sesiones).** Descargar `RONI.ascii.txt` y `oni.ascii.txt` a `data/original/` con SHA-256, fecha y URL (ADR-0006). Un paso del motor, con un archivo derivado (por ejemplo `context/enso.json`) listado en el manifiesto. Si se añade al paquete, subir la versión menor del esquema.

**Aprobaciones.**
- **ADR nuevo (ADR-0025; el 0024 ya es el compendio, ver la nota del §1):** «Índice ENSO y años análogos». Debe fijar el índice, la regla de selección, la redistribución del archivo y lo que se muestra.
- El ONI/RONI es un **indicador adicional a los dos SPI-3**, que `05_NON_GOALS.md` §1 deja fuera hasta aprobarlo. Hay que actualizar docs 04 y 06.
- Si el propietario quiere cualquier agregado, necesita una enmienda de ADR-0015 / DEC-31 aparte. Mi recomendación es **no** pedirla.

## 9. Preguntas abiertas para el propietario

1. ¿Índice primario: RONI (oficial) o ONI v6 (el que usa CENAOS), y cuál se enseña como contraste?
2. ¿Umbral de selección (1.5, 2.0, o ambos)? ¿Se acepta que n sea 2–5?
3. ¿Solo líneas individuales (mi recomendación) o también un agregado? Un agregado exigiría reabrir DEC-31.
4. ¿Horizonte: solo los seis meses siguientes (ene–jun 2027) o también jul–oct, donde la señal es más robusta pero está más lejos?
5. ¿Se pregunta a CENAOS/CRRH cómo eligen sus años análogos, para alinearse o diferenciarse?
6. ¿Se aprueba descargar y redistribuir el archivo de CPC bajo el aviso general de NWS, o se prefiere pedir confirmación a CPC?
7. ¿Se fija la versión del archivo (por ejemplo, ONI v6 a una fecha) o se refresca cada mes con un diff visible?

## 10. URLs consultadas

- Tablas de CPC: `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt`, `.../oni.v5.ascii.txt`, `.../RONI.ascii.txt`, `https://www.cpc.ncep.noaa.gov/data/indices/` (índice de archivos).
- Páginas ONI/RONI de CPC: `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/oni/v6/`, `.../enso/oni/v5/`, `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/ensostuff/ONI_v5.php`, `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/`, `.../enso/roni/announcement.php`, `.../enso/roni/outlook/`, `.../enso/roni/probabilities/`, `.../enso/roni/strengths/`.
- Aviso NWS PNS 26-05: `https://weather.gov/media/notification/pdf_2026/pns26-05_Relative_ONI.pdf`. Aviso legal: `https://www.weather.gov/disclaimer`.
- Discusión ENSO: `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml`. IRI: `https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/?enso_tab=enso-cpc_plume`.
- CENAOS: `https://cenaos.copeco.gob.hn/productos/Pronostico_Estacional_Resumen/Pronostico_Estaciona_Resumen.pdf`. FCAC LXXVIII: `https://www.imhpa.gob.pa/uploads/documentos/lxxviii_perspectiva_del_clima_aso2025_2123_de_julio_.pdf`. Nota LXXXII: `https://diario.elmundo.sv/nacionales/el-nino-afectara-el-arranque-de-la-epoca-lluviosa-en-2027-y-podria-dar-paso-a-la-nina-segun-foro-del-clima`.
- Ciencia: `https://research.vu.nl/ws/files/170377772/SEAS5_skilfully_predicts_late_wet_season_precipitation_in_Central_American_Dry.pdf` (Kowal et al. 2022, doi 10.1002/joc.7514), `https://revistas.ucr.ac.cr/index.php/rbt/article/download/33294/32769` (Maldonado et al. 2018), `https://www.fao.org/3/ca4434EN/ca4434en.pdf` (FAO GIEWS 2019), `https://hess.copernicus.org/articles/26/1425/2022/hess-26-1425-2022.pdf` (Maurer et al. 2022, sin uso sustantivo).
- Solo extractos de búsqueda [U]: Giannini, Kushnir y Cane 2000 (`https://iri.columbia.edu/~alesall/pubslist/jclim2000_GKC_interanncarib.pdf`), Capotondi et al. 2015 (`https://www.ess.uci.edu/~yu/PDF/Capotondi_et_al.BAMS.2015.pdf`), van den Dool 1994 (`https://informahealthcare.com/doi/permissions/10.3402/tellusa.v46i3.15481`), drought.gov (`https://www.drought.gov/news/new-noaa-el-nino-southern-oscillation-index-supports-drought-early-warning-2026-03-11`).
- Repositorio: `AGENTS.md`; `docs/04_MVP_SCOPE.md` §10.3 (línea 331); `docs/05_NON_GOALS.md` §1–2; `docs/decisions/ADR-0015-data-package-format.md` (enmienda 2.0.0, línea 36); `docs/decisions/ADR-0017-seasonal-outlook-sources.md`; `docs/13_RESUMPTION_STATUS.md` (líneas 251–292); `docs/research/2026-12-17-historial-1991-2025-diseno.md`; `web/public/data/stats/`.
