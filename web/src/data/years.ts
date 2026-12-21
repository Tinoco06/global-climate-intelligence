import type { CompendiumFile, CompendiumProductRef, EnsoFile, EnsoSection, ManifestV2, ProductId, StatsFile, ValuesFile, YearData } from '../types';
import { PRODUCT_IDS } from '../types';
import { IntegrityError } from './integrity';
import { checkCompendiumFile, checkEnsoFile, checkStatsFile, checkValuesFile, loadVerified, statsPath, valuesPath, type FetchOpts } from './verified';

/** Statistics and values of one product for one year, as verified. */
export interface ProductYear {
  product: ProductId;
  year: number;
  stats: StatsFile;
  values: ValuesFile;
  /** path -> sha256 of the two files */
  verified: Record<string, string>;
}

export interface YearStoreOptions extends FetchOpts {
  /** years kept per product, least recently used first out (default 8) */
  maxYears?: number;
  /** cells of each product's grid (identical in every year): the values of a year must match it */
  cellCounts: Record<ProductId, number>;
}

export const DEFAULT_MAX_YEARS = 8;

/**
 * The per-year files of the package, on demand. Every file is fetched, checked against the manifest (size and
 * SHA-256) and only then parsed; a year already held is not fetched again, and two requests for the same year at
 * the same time share one fetch. A failure is an IntegrityError: the app stops on the error screen.
 */
export class YearStore {
  private readonly held = new Map<ProductId, Map<number, ProductYear>>();
  private readonly inflight = new Map<string, Promise<ProductYear>>();
  /** statistics of each year, apart from the LRU of full years: they are small and the history matrix needs them all */
  private readonly statsHeld = new Map<ProductId, Map<number, StatsEntry>>();
  private readonly statsInflight = new Map<string, Promise<StatsEntry>>();
  /** the compendium of each product (band of the reference years), one small file each */
  private readonly compendiumHeld = new Map<ProductId, CompendiumFile>();
  private readonly compendiumInflight = new Map<ProductId, Promise<CompendiumFile>>();
  /** the ENSO file (episodes and the windows of the analog years), one small file */
  private ensoHeld: EnsoFile | null = null;
  private ensoInflight: Promise<EnsoFile> | null = null;
  private readonly max: number;

  constructor(
    private readonly manifest: ManifestV2,
    private readonly opts: YearStoreOptions,
  ) {
    this.max = Math.max(1, opts.maxYears ?? DEFAULT_MAX_YEARS);
    for (const p of PRODUCT_IDS) {
      this.held.set(p, new Map());
      this.statsHeld.set(p, new Map());
    }
  }

  get years(): readonly number[] {
    return this.manifest.years;
  }

  /** Years held for a product, least recently used first. */
  heldYears(product: ProductId): number[] {
    return [...(this.held.get(product)?.keys() ?? [])];
  }

  /** Put a year that was loaded and verified elsewhere (the default year, at start) into the store. */
  seed(entry: ProductYear): void {
    this.remember(entry);
    this.statsHeld.get(entry.product)?.set(entry.year, { stats: entry.stats, sha256: entry.verified[statsPath(entry.product, entry.year)] as string });
  }

  /** The statistics of a year when they are already here, else null (no request). */
  peekStats(product: ProductId, year: number): StatsFile | null {
    return this.statsHeld.get(product)?.get(year)?.stats ?? null;
  }

  /** The compendium of a product when it is already here, else null (no request). */
  peekCompendium(product: ProductId): CompendiumFile | null {
    return this.compendiumHeld.get(product) ?? null;
  }

  /** Put a compendium that was verified elsewhere (tests) into the store. */
  seedCompendium(file: CompendiumFile): void {
    this.compendiumHeld.set(file.product, file);
  }

  /**
   * The compendium of one product: the file the catalog names, fetched, checked against the manifest (size and SHA-256)
   * and only then parsed. Kept after the first load; two requests at the same time share one fetch. A failure is an
   * IntegrityError, like every other file of the package.
   */
  async getCompendium(product: ProductId, ref: Pick<CompendiumProductRef, 'file'>, subjectYear?: number): Promise<CompendiumFile> {
    const held = this.compendiumHeld.get(product);
    if (held) return held;
    let pending = this.compendiumInflight.get(product);
    if (!pending) {
      pending = loadVerified<CompendiumFile>(this.manifest, ref.file, this.opts).then(
        ({ data }) => {
          this.compendiumInflight.delete(product);
          checkCompendiumFile(product, ref, subjectYear, data);
          this.compendiumHeld.set(product, data);
          return data;
        },
        (e: unknown) => {
          this.compendiumInflight.delete(product);
          throw e;
        },
      );
      this.compendiumInflight.set(product, pending);
    }
    return pending;
  }

  /** The ENSO file when it is already here, else null (no request). */
  peekEnso(): EnsoFile | null {
    return this.ensoHeld;
  }

  /** Put an ENSO file that was verified elsewhere (tests) into the store. */
  seedEnso(file: EnsoFile): void {
    this.ensoHeld = file;
  }

  /**
   * The ENSO file the catalog names (`enso/roni.json`): fetched, checked against the manifest (size and SHA-256) and
   * only then parsed. Kept after the first load; two requests at the same time share one fetch. A file the manifest
   * does not list is never requested. A failure is an IntegrityError, like every other file of the package.
   */
  async getEnso(ref: Pick<EnsoSection, 'file' | 'analogs'>): Promise<EnsoFile> {
    if (this.ensoHeld) return this.ensoHeld;
    if (!ref.file) throw new IntegrityError('schema', 'catalog.json', 'El catálogo no nombra el archivo del RONI.');
    if (!this.ensoInflight) {
      this.ensoInflight = loadVerified<EnsoFile>(this.manifest, ref.file, this.opts).then(
        ({ data }) => {
          this.ensoInflight = null;
          checkEnsoFile(ref, data);
          this.ensoHeld = data;
          return data;
        },
        (e: unknown) => {
          this.ensoInflight = null;
          throw e;
        },
      );
    }
    return this.ensoInflight;
  }

  /** True when the statistics of that year are already here (no request needed). */
  hasStats(product: ProductId, year: number): boolean {
    return this.statsHeld.get(product)?.has(year) ?? false;
  }

  /**
   * The statistics of one product and year, without its values file (which is far larger). Verified against the
   * manifest before parsing, like everything else; shared with `get`, so neither path downloads them twice.
   */
  async getStats(product: ProductId, year: number): Promise<StatsFile> {
    return (await this.statsEntry(product, year)).stats;
  }

  private statsEntry(product: ProductId, year: number): Promise<StatsEntry> {
    const sp = statsPath(product, year);
    if (!this.manifest.years.includes(year)) {
      return Promise.reject(new IntegrityError('schema', sp, `El año ${year} no está en el paquete de datos (años: ${this.manifest.years.join(', ')}).`));
    }
    const held = this.statsHeld.get(product)?.get(year);
    if (held) return Promise.resolve(held);
    const key = `${product}_${year}`;
    let pending = this.statsInflight.get(key);
    if (!pending) {
      pending = loadVerified<StatsFile>(this.manifest, sp, this.opts).then(
        ({ data, sha256 }) => {
          this.statsInflight.delete(key);
          checkStatsFile(product, year, data);
          const entry = { stats: data, sha256 };
          this.statsHeld.get(product)?.set(year, entry);
          return entry;
        },
        (e: unknown) => {
          this.statsInflight.delete(key);
          throw e;
        },
      );
      this.statsInflight.set(key, pending);
    }
    return pending;
  }

  async get(product: ProductId, year: number): Promise<ProductYear> {
    if (!this.manifest.years.includes(year)) {
      throw new IntegrityError('schema', statsPath(product, year), `El año ${year} no está en el paquete de datos (años: ${this.manifest.years.join(', ')}).`);
    }
    const held = this.held.get(product)?.get(year);
    if (held) {
      this.remember(held); // most recently used
      return held;
    }
    const key = `${product}_${year}`;
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.fetchYear(product, year).then(
        (entry) => {
          this.inflight.delete(key);
          this.remember(entry);
          return entry;
        },
        (e: unknown) => {
          this.inflight.delete(key);
          throw e;
        },
      );
      this.inflight.set(key, pending);
    }
    return pending;
  }

  /** Both products of a year. */
  async getYear(year: number): Promise<YearData> {
    const entries = await Promise.all(PRODUCT_IDS.map((p) => this.get(p, year)));
    const out: YearData = { year, stats: {} as YearData['stats'], values: {} as YearData['values'], verified: {} };
    for (const e of entries) {
      out.stats[e.product] = e.stats;
      out.values[e.product] = e.values;
      Object.assign(out.verified, e.verified);
    }
    return out;
  }

  private remember(entry: ProductYear): void {
    const m = this.held.get(entry.product) as Map<number, ProductYear>;
    m.delete(entry.year);
    m.set(entry.year, entry);
    while (m.size > this.max) {
      const oldest = m.keys().next().value as number;
      m.delete(oldest);
    }
  }

  private async fetchYear(product: ProductId, year: number): Promise<ProductYear> {
    const sp = statsPath(product, year);
    const vp = valuesPath(product, year);
    const [s, v] = await Promise.all([this.statsEntry(product, year), loadVerified<ValuesFile>(this.manifest, vp, this.opts)]);
    checkValuesFile(product, year, v.data, this.opts.cellCounts[product]);
    return { product, year, stats: s.stats, values: v.data, verified: { [sp]: s.sha256, [vp]: v.sha256 } };
  }
}

interface StatsEntry {
  stats: StatsFile;
  sha256: string;
}

export interface ProgressiveOptions {
  /** requests in flight at once (default 4) */
  concurrency?: number;
  signal?: AbortSignal;
}

/**
 * Brings the statistics of many years one after another, newest first, a few at a time, calling `onYear` as each
 * arrives so that the matrix can draw that row at once. The first failure rejects (the app stops on the error
 * screen); a cancelled load delivers nothing more.
 */
export async function loadStatsProgressively(
  store: { getStats: (product: ProductId, year: number) => Promise<StatsFile> },
  product: ProductId,
  years: readonly number[],
  onYear: (year: number, stats: StatsFile) => void,
  options: ProgressiveOptions = {},
): Promise<void> {
  const queue = [...years].sort((a, b) => b - a);
  const worker = async (): Promise<void> => {
    for (let y = queue.shift(); y !== undefined; y = queue.shift()) {
      if (options.signal?.aborted) return;
      const stats = await store.getStats(product, y);
      if (options.signal?.aborted) return;
      onYear(y, stats);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 4, queue.length)) }, worker));
}
