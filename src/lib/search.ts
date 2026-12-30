import { isOrderingPaused } from "@/lib/ordering";
import { OWN_SHOP } from "@/lib/own-shop";
import type { Prisma } from "@prisma/client";
import { prisma, prismaRuntimeInfo } from "@/lib/db";
import { getFallbackSearchSources } from "@/lib/catalog-fallback";
import {
  shouldFallbackWhenCatalogEmpty,
  shouldPreferCatalogFallback,
  shouldUseCatalogFallbackBeforeQuery,
} from "@/lib/catalog-runtime";
import {
  getPublicVendorImage,
  isPublicCatalogProduct,
  isPublicCatalogVendor,
  isPublicMarketplaceVendor,
} from "@/lib/public-catalog";
import { runBoundedDbQuery, withQueryTimeout } from "@/lib/query-timeout";
import { TOWNSHIP_CATEGORIES, categoryToSlug } from "@/lib/categories";
import { customerPriceCents } from "@/lib/pricing";
import { productFacts } from "@/lib/product-facts";
import { getHomeVendors } from "@/lib/home-data";
import {
  buildVocabulary,
  correctTokens,
  expandToken,
  lexicalScore,
  synonymWords,
  tokenize,
} from "@/lib/search-match";

export type SearchHit = {
  id: string;
  kind: "vendor" | "product" | "category";
  title: string;
  image: string | null;
  slug: string | null;
  vendorName: string | null;
  score: number;
  subtitle: string | null;
  priceCents: number | null;
  isAlcohol: boolean;
  href?: string;
};

type SearchOptions = {
  limit?: number;
};

export type SearchResult = {
  hits: SearchHit[];
  /** The search that was run instead, when the customer's words matched nothing ("cok"). */
  correctedQuery: string | null;
};

const CACHE_TTL_MS = 60_000;
const searchCache = new Map<string, { ts: number; hits: SearchHit[] }>();
function searchWhereClauses(query: string, tokens: string[]) {
  const terms = Array.from(
    new Set([query, ...tokens.flatMap(expandToken)].map((value) => value.trim()).filter(Boolean)),
  );
  return terms;
}

function expandedQuery(tokens: string[]) {
  const terms = Array.from(new Set(tokens.flatMap(expandToken)));
  return terms.length > 0 ? terms.join(" OR ") : "";
}

function scoreAndLimitRows(
  rows: Array<Omit<SearchHit, "score"> & { searchText: string; dbScore?: number }>,
  tokens: string[],
  limit: number,
) {
  return rows
    .map((row) => {
      const lexical = lexicalScore(tokens, row.searchText);
      const dbScore = Number(row.dbScore || 0);
      return {
        id: row.id,
        kind: row.kind,
        title: row.title,
        image: row.image,
        slug: row.slug,
        vendorName: row.vendorName,
        subtitle: row.subtitle,
        // Search shows the customer price: the store's price plus Lethela's markup.
        priceCents: row.priceCents == null ? null : customerPriceCents(row.priceCents),
        isAlcohol: row.isAlcohol,
        score:
          (dbScore > 0 ? dbScore * 0.7 + lexical * 0.3 : lexical) +
          (row.kind === "product" && lexical > 0 ? 0.05 : 0) -
          // On a tie, everyday items come before liquor ("cola" shows Coca-Cola first).
          (row.isAlcohol ? 0.03 : 0),
      } satisfies SearchHit;
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

async function searchPostgres(
  query: string,
  tokens: string[],
  limit: number,
): Promise<SearchHit[]> {
  const candidateLimit = Math.max(24, Math.min(120, limit * 6));
  const tsQuery = expandedQuery(tokens) || query;

  type VendorRow = {
    id: string;
    slug: string;
    name: string;
    suburb: string | null;
    city: string | null;
    image: string | null;
    score: number;
  };

  type ProductRow = {
    id: string;
    name: string;
    description: string | null;
    image: string | null;
    priceCents: number;
    isAlcohol: boolean;
    vendorName: string;
    vendorSlug: string;
    score: number;
  };

  const [vendors, products] = await runBoundedDbQuery(async (db) => {
    const [vendorRows, productRows] = await Promise.all([
      db.$queryRaw<Array<VendorRow>>`
        SELECT
          v.id,
          v.slug,
          v.name,
          v.suburb,
          v.city,
          v.image,
          ts_rank(
            to_tsvector('simple', coalesce(v.name, '') || ' ' || coalesce(v.suburb, '') || ' ' || coalesce(v.city, '') || ' ' || coalesce(v.cuisine, '')),
            websearch_to_tsquery('simple', ${tsQuery})
          ) AS score
        FROM "Vendor" AS v
        WHERE v."isActive" = true
          AND v.status IN ('ACTIVE', 'APPROVED')
          AND v.phone IS NOT NULL
          AND v.address IS NOT NULL
          AND v.city IS NOT NULL
          AND v.province IS NOT NULL
          AND v.cuisine IS NOT NULL
          AND EXISTS (SELECT 1 FROM "OperatingHour" oh WHERE oh."vendorId" = v.id AND oh.closed = false)
          AND (
            EXISTS (SELECT 1 FROM "Product" vp WHERE vp."vendorId" = v.id AND vp."inStock" = true AND vp."isAlcohol" = false AND vp.status = 'APPROVED')
            OR EXISTS (SELECT 1 FROM "Item" vi WHERE vi."vendorId" = v.id AND vi.draft = false AND vi."isAlcohol" = false)
          )
          AND to_tsvector('simple', coalesce(v.name, '') || ' ' || coalesce(v.suburb, '') || ' ' || coalesce(v.city, '') || ' ' || coalesce(v.cuisine, ''))
              @@ websearch_to_tsquery('simple', ${tsQuery})
        ORDER BY score DESC, v."updatedAt" DESC
        LIMIT ${candidateLimit}
      `,
      db.$queryRaw<Array<ProductRow>>`
        SELECT
          p.id,
          p.name,
          p.description,
          p.image,
          p."priceCents" AS "priceCents",
          p."isAlcohol" AS "isAlcohol",
          v.name AS "vendorName",
          v.slug AS "vendorSlug",
          ts_rank(
            to_tsvector('simple', coalesce(p.name, '') || ' ' || coalesce(p.description, '') || ' ' || coalesce(v.name, '')),
            websearch_to_tsquery('simple', ${tsQuery})
          ) AS score
        FROM "Product" AS p
        INNER JOIN "Vendor" AS v ON v.id = p."vendorId"
        WHERE v."isActive" = true
          AND v.status IN ('ACTIVE', 'APPROVED')
          AND p."isAlcohol" = false
          AND p.status = 'APPROVED'
          AND p."inStock" = true
          AND v.phone IS NOT NULL
          AND v.address IS NOT NULL
          AND v.city IS NOT NULL
          AND v.province IS NOT NULL
          AND v.cuisine IS NOT NULL
          AND EXISTS (SELECT 1 FROM "OperatingHour" oh WHERE oh."vendorId" = v.id AND oh.closed = false)
          AND to_tsvector('simple', coalesce(p.name, '') || ' ' || coalesce(p.description, '') || ' ' || coalesce(v.name, ''))
              @@ websearch_to_tsquery('simple', ${tsQuery})
        ORDER BY score DESC, p."updatedAt" DESC
        LIMIT ${candidateLimit}
      `,
    ]);

    return [vendorRows, productRows] as const;
  }).catch(() => [[], []] as const);

  const rows = [
    ...vendors
      .filter((vendor) => isPublicCatalogVendor(vendor))
      .map((vendor) => ({
        id: vendor.id,
        kind: "vendor" as const,
        title: vendor.name,
        searchText: [vendor.name, vendor.suburb ?? "", vendor.city ?? ""].join(" "),
        image: getPublicVendorImage(vendor.image ?? null, false),
        slug: vendor.slug,
        vendorName: vendor.name,
        subtitle: [vendor.suburb, vendor.city].filter(Boolean).join(", ") || "Vendor",
        priceCents: null,
        isAlcohol: false,
        dbScore: vendor.score,
      })),
    ...products
      .filter((product) =>
        isPublicCatalogProduct({
          id: product.id,
          name: product.name,
          vendorName: product.vendorName,
          vendorSlug: product.vendorSlug,
        }),
      )
      .map((product) => ({
        id: product.id,
        kind: "product" as const,
        title: product.name,
        searchText: [product.name, product.description ?? "", product.vendorName].join(" "),
        image: product.image ?? null,
        slug: product.vendorSlug,
        vendorName: product.vendorName,
        subtitle: product.vendorName,
        priceCents: product.priceCents,
        isAlcohol: Boolean(product.isAlcohol),
        dbScore: product.score,
      })),
  ];

  const ranked = scoreAndLimitRows(rows, tokens, limit);
  if (ranked.length > 0) return ranked;

  const loose = await searchPostgresLoose(query, tokens, limit);
  // Production never shows the built-in demo catalog: those stores do not exist.
  if (loose.length > 0 || !shouldFallbackWhenCatalogEmpty()) return loose;
  return searchStaticFallback(tokens, limit);
}

async function searchPostgresLoose(query: string, tokens: string[], limit: number) {
  const candidateLimit = Math.max(24, Math.min(120, limit * 6));
  const terms = searchWhereClauses(query, tokens)
    .filter((term) => term.length >= 2)
    .slice(0, 16);
  if (terms.length === 0) return [] as SearchHit[];

  const patterns = terms.map((term) => `%${term.replaceAll("%", "").replaceAll("_", "")}%`);

  type LooseVendorRow = {
    id: string;
    slug: string;
    name: string;
    suburb: string | null;
    city: string | null;
    image: string | null;
  };

  type LooseProductRow = {
    id: string;
    name: string;
    description: string | null;
    image: string | null;
    priceCents: number;
    isAlcohol: boolean;
    vendorName: string;
    vendorSlug: string;
  };

  const [vendors, products] = await runBoundedDbQuery(async (db) => {
    const [vendorRows, productRows] = await Promise.all([
      db.$queryRaw<Array<LooseVendorRow>>`
        SELECT v.id, v.slug, v.name, v.suburb, v.city, v.image
        FROM "Vendor" AS v
        WHERE v."isActive" = true
          AND v.status IN ('ACTIVE', 'APPROVED')
          AND v.phone IS NOT NULL
          AND v.address IS NOT NULL
          AND v.city IS NOT NULL
          AND v.province IS NOT NULL
          AND v.cuisine IS NOT NULL
          AND EXISTS (SELECT 1 FROM "OperatingHour" oh WHERE oh."vendorId" = v.id AND oh.closed = false)
          AND (
            EXISTS (SELECT 1 FROM "Product" vp WHERE vp."vendorId" = v.id AND vp."inStock" = true AND vp."isAlcohol" = false AND vp.status = 'APPROVED')
            OR EXISTS (SELECT 1 FROM "Item" vi WHERE vi."vendorId" = v.id AND vi.draft = false AND vi."isAlcohol" = false)
          )
          AND (
            v.name ILIKE ANY(${patterns})
            OR coalesce(v.suburb, '') ILIKE ANY(${patterns})
            OR coalesce(v.city, '') ILIKE ANY(${patterns})
            OR coalesce(v.cuisine, '') ILIKE ANY(${patterns})
          )
        ORDER BY v."updatedAt" DESC
        LIMIT ${candidateLimit}
      `,
      db.$queryRaw<Array<LooseProductRow>>`
        SELECT
          p.id,
          p.name,
          p.description,
          p.image,
          p."priceCents" AS "priceCents",
          p."isAlcohol" AS "isAlcohol",
          v.name AS "vendorName",
          v.slug AS "vendorSlug"
        FROM "Product" AS p
        INNER JOIN "Vendor" AS v ON v.id = p."vendorId"
        WHERE v."isActive" = true
          AND v.status IN ('ACTIVE', 'APPROVED')
          AND p."isAlcohol" = false
          AND p.status = 'APPROVED'
          AND p."inStock" = true
          AND v.phone IS NOT NULL
          AND v.address IS NOT NULL
          AND v.city IS NOT NULL
          AND v.province IS NOT NULL
          AND v.cuisine IS NOT NULL
          AND EXISTS (SELECT 1 FROM "OperatingHour" oh WHERE oh."vendorId" = v.id AND oh.closed = false)
          AND (
            p.name ILIKE ANY(${patterns})
            OR coalesce(p.description, '') ILIKE ANY(${patterns})
            OR v.name ILIKE ANY(${patterns})
          )
        ORDER BY p."updatedAt" DESC
        LIMIT ${candidateLimit}
      `,
    ]);
    return [vendorRows, productRows] as const;
  }).catch(() => [[], []] as const);

  const rows = [
    ...vendors
      .filter((vendor) => isPublicCatalogVendor(vendor))
      .map((vendor) => ({
        id: vendor.id,
        kind: "vendor" as const,
        title: vendor.name,
        searchText: [vendor.name, vendor.suburb ?? "", vendor.city ?? ""].join(" "),
        image: getPublicVendorImage(vendor.image ?? null, false),
        slug: vendor.slug,
        vendorName: vendor.name,
        subtitle: [vendor.suburb, vendor.city].filter(Boolean).join(", ") || "Vendor",
        priceCents: null,
        isAlcohol: false,
      })),
    ...products
      .filter((product) =>
        isPublicCatalogProduct({
          id: product.id,
          name: product.name,
          vendorName: product.vendorName,
          vendorSlug: product.vendorSlug,
        }),
      )
      .map((product) => ({
        id: product.id,
        kind: "product" as const,
        title: product.name,
        searchText: [product.name, product.description ?? "", product.vendorName].join(" "),
        image: product.image ?? null,
        slug: product.vendorSlug,
        vendorName: product.vendorName,
        subtitle: product.vendorName,
        priceCents: product.priceCents,
        isAlcohol: Boolean(product.isAlcohol),
      })),
  ];

  return scoreAndLimitRows(rows, tokens, limit);
}

async function searchFallback(
  query: string,
  tokens: string[],
  limit: number,
): Promise<SearchHit[]> {
  const allowFallback = shouldUseCatalogFallbackBeforeQuery();

  if (allowFallback) {
    return searchStaticFallback(tokens, limit);
  }

  const candidateLimit = Math.max(24, Math.min(160, limit * 8));
  const terms = searchWhereClauses(query, tokens);
  const vendorOr = terms.flatMap((term) => [
    { name: { contains: term } },
    { suburb: { contains: term } },
    { city: { contains: term } },
    { cuisine: { contains: term } },
  ]);
  const productOr = terms.flatMap((term) => [
    { name: { contains: term } },
    { description: { contains: term } },
    { vendor: { is: { name: { contains: term } } } },
  ]);

  const [vendors, products] = await withQueryTimeout(
    Promise.all([
      prisma.vendor.findMany({
        where: {
          isActive: true,
          status: { in: ["ACTIVE", "APPROVED"] },
          phone: { not: null },
          address: { not: null },
          city: { not: null },
          province: { not: null },
          hours: { some: { closed: false } },
          products: { some: { inStock: true, isAlcohol: false, status: "APPROVED" } },
          OR: vendorOr,
        },
        take: candidateLimit,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          slug: true,
          name: true,
          suburb: true,
          city: true,
          image: true,
          status: true,
          isActive: true,
          phone: true,
          address: true,
          province: true,
          cuisine: true,
          storeType: true,
          deliveryFee: true,
          etaMins: true,
          _count: { select: { products: true, hours: true } },
        },
      }),
      prisma.product.findMany({
        where: {
          inStock: true,
          status: "APPROVED",
          isAlcohol: false,
          vendor: {
            isActive: true,
            status: { in: ["ACTIVE", "APPROVED"] },
            phone: { not: null },
            address: { not: null },
            city: { not: null },
            province: { not: null },
            hours: { some: { closed: false } },
          },
          OR: productOr,
        },
        take: candidateLimit,
        orderBy: { updatedAt: "desc" },
        include: {
          vendor: {
            select: {
              name: true,
              slug: true,
              status: true,
              isActive: true,
              phone: true,
              address: true,
              city: true,
              province: true,
              cuisine: true,
              storeType: true,
              deliveryFee: true,
              etaMins: true,
              _count: { select: { products: true, hours: true } },
            },
          },
        },
      }),
    ]),
    [[], []],
  );

  const rows = [
    ...vendors
      .filter((vendor: any) => isPublicMarketplaceVendor(vendor))
      .map((vendor: any) => ({
        id: vendor.id,
        kind: "vendor" as const,
        title: vendor.name,
        searchText: [vendor.name, vendor.suburb ?? "", vendor.city ?? ""].join(" "),
        image: getPublicVendorImage(vendor.image ?? null, false),
        slug: vendor.slug,
        vendorName: vendor.name,
        subtitle: [vendor.suburb, vendor.city].filter(Boolean).join(", ") || "Vendor",
        priceCents: null,
        isAlcohol: false,
      })),
    ...products
      .filter(
        (product: any) =>
          isPublicCatalogProduct(product) && isPublicMarketplaceVendor(product.vendor),
      )
      .map((product: any) => ({
        id: product.id,
        kind: "product" as const,
        title: product.name,
        searchText: [product.name, product.description ?? "", product.vendor?.name ?? ""].join(" "),
        image: product.image ?? null,
        slug: product.vendor?.slug ?? null,
        vendorName: product.vendor?.name ?? null,
        subtitle: product.vendor?.name ?? "Product",
        priceCents: product.priceCents,
        isAlcohol: Boolean(product.isAlcohol),
      })),
  ];

  return scoreAndLimitRows(rows, tokens, limit);
}

function searchStaticFallback(tokens: string[], limit: number) {
  const fallbackSources = getFallbackSearchSources();
  const fallbackVendorRows = fallbackSources.vendors as any;
  const fallbackProductRows = fallbackSources.products as any;
  const rows = [
    ...fallbackVendorRows
      .filter((vendor: any) => isPublicCatalogVendor(vendor))
      .map((vendor: any) => ({
        id: vendor.id,
        kind: "vendor" as const,
        title: vendor.name,
        searchText: [
          vendor.name,
          vendor.suburb ?? "",
          vendor.city ?? "",
          ...(vendor.cuisine ?? []),
        ].join(" "),
        image: getPublicVendorImage(vendor.image ?? null, false),
        slug: vendor.slug,
        vendorName: vendor.name,
        subtitle: [vendor.suburb, vendor.city].filter(Boolean).join(", ") || "Vendor",
        priceCents: null,
        isAlcohol: false,
      })),
    ...fallbackProductRows
      .filter(
        (product: any) =>
          !product.isAlcohol &&
          isPublicCatalogProduct({
            id: product.id,
            name: product.name,
            vendorName: product.vendor?.name ?? product.vendorName ?? "",
            vendorSlug: product.vendor?.slug ?? product.vendorSlug ?? "",
          }),
      )
      .map((product: any) => ({
        id: product.id,
        kind: "product" as const,
        title: product.name,
        searchText: [
          product.name,
          product.description ?? "",
          product.vendor?.name ?? product.vendorName ?? "",
        ].join(" "),
        image: product.image ?? null,
        slug: product.vendor?.slug ?? product.vendorSlug ?? null,
        vendorName: product.vendor?.name ?? product.vendorName ?? null,
        subtitle: product.vendor?.name ?? product.vendorName ?? "Product",
        priceCents: product.priceCents ?? null,
        isAlcohol: Boolean(product.isAlcohol),
      })),
  ];
  return scoreAndLimitRows(rows, tokens, limit);
}

export async function searchCatalog(q: string, opts: SearchOptions = {}) {
  return (await searchCatalogDetailed(q, opts)).hits;
}

const detailedCache = new Map<string, { ts: number; result: SearchResult }>();

/** Search, correcting the spelling when the words as typed find nothing in the catalogue. */
export async function searchCatalogDetailed(
  q: string,
  opts: SearchOptions = {},
): Promise<SearchResult> {
  const query = q.trim().slice(0, 180);
  if (!query) return { hits: [], correctedQuery: null };
  const limit = Math.min(24, Math.max(1, opts.limit ?? 12));

  const cacheKey = `${query.toLowerCase()}::${limit}`;
  const cached = detailedCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.result;

  const tokens = tokenize(query);
  let result: SearchResult = {
    hits: await runCatalogSearch(query, tokens, limit),
    correctedQuery: null,
  };
  const foundSomething = result.hits.some((hit) => hit.kind !== "category");
  if (!foundSomething && tokens.length > 0 && !shouldPreferCatalogFallback()) {
    const corrected = correctTokens(tokens, await searchVocabulary());
    if (corrected) {
      const correctedQuery = corrected.join(" ");
      const hits = await runCatalogSearch(correctedQuery, corrected, limit);
      if (hits.length > 0) result = { hits, correctedQuery };
    }
  }

  detailedCache.set(cacheKey, { ts: Date.now(), result });
  if (detailedCache.size > 500) detailedCache.delete(detailedCache.keys().next().value as string);
  return result;
}

async function runCatalogSearch(query: string, tokens: string[], limit: number) {
  const cacheKey = `${query.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.hits;
  }

  const [storeHits, productHits, shopHits] = await Promise.all([
    shouldPreferCatalogFallback()
      ? searchFallback(query, tokens, limit)
      : prismaRuntimeInfo.provider === "postgresql"
        ? searchPostgres(query, tokens, limit)
        : searchFallback(query, tokens, limit),
    shouldPreferCatalogFallback() ? Promise.resolve([]) : searchProductSnapshot(tokens, limit),
    shouldPreferCatalogFallback() ? Promise.resolve([]) : searchStoreSnapshot(tokens, limit),
  ]);
  const seen = new Set<string>();
  const catalogHits = [...shopHits, ...productHits, ...storeHits].filter((hit) => {
    const key = `${hit.kind}:${hit.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const categoryNames = Array.from(
    new Set([...TOWNSHIP_CATEGORIES, "Groceries", "Liquor", "Restaurants"]),
  );
  const categoryHits: SearchHit[] = categoryNames
    .map((name) => ({ name, score: lexicalScore(tokens, name) }))
    .filter((item) => item.score > 0)
    .map((item) => ({
      id: `category-${categoryToSlug(item.name)}`,
      kind: "category",
      title: item.name,
      image: null,
      slug: null,
      vendorName: null,
      subtitle: "Browse category",
      priceCents: null,
      isAlcohol: item.name.toLowerCase() === "liquor",
      score: item.score,
      href:
        item.name.toLowerCase() === "restaurants"
          ? "/restaurants"
          : `/categories/${categoryToSlug(item.name)}`,
    }));
  const hits = [...catalogHits, ...categoryHits]
    .sort((left, right) => rankGroup(left) - rankGroup(right) || right.score - left.score)
    .slice(0, limit);

  searchCache.set(cacheKey, { ts: Date.now(), hits });
  if (searchCache.size > 500) searchCache.delete(searchCache.keys().next().value as string);
  return hits;
}

// A store whose name matches comes first ("corner" opens Lethela Corner), then products,
// then stores that only matched on area, then categories.
function rankGroup(hit: SearchHit) {
  if (hit.kind === "vendor") return hit.score >= STORE_NAME_MATCH ? 0 : 2;
  if (hit.kind === "product") return 1;
  return 3;
}

const STORE_NAME_MATCH = 0.75;

let storeSnapshot: { ts: number; rows: SnapshotRow[] } | null = null;

// The same stores the home page lists, so search never finds a store the feed hides.
async function loadStoreSnapshot(): Promise<SnapshotRow[]> {
  if (storeSnapshot && Date.now() - storeSnapshot.ts < CACHE_TTL_MS) return storeSnapshot.rows;
  const vendors = await getHomeVendors(null, 60).catch(() => []);
  const rows: SnapshotRow[] = vendors.map((vendor) => ({
    id: vendor.id,
    kind: "vendor" as const,
    title: vendor.name,
    searchText: vendor.name,
    image: vendor.logo || vendor.cover || null,
    slug: vendor.slug,
    vendorName: vendor.name,
    subtitle:
      [vendor.storeType === "Other" ? null : vendor.storeType, vendor.area]
        .filter(Boolean)
        .join(" · ") || "Store",
    priceCents: null,
    isAlcohol: false,
  }));
  // Lethela's own shop has no store record, because it has no address or stock of its own.
  if (!isOrderingPaused()) {
    rows.push({
      id: OWN_SHOP.slug,
      kind: "vendor",
      title: OWN_SHOP.name,
      searchText: `${OWN_SHOP.name} Buy for me`,
      image: null,
      slug: OWN_SHOP.slug,
      vendorName: OWN_SHOP.name,
      subtitle: "We buy it for you",
      priceCents: null,
      isAlcohol: false,
    });
  }
  if (vendors.length > 0) storeSnapshot = { ts: Date.now(), rows };
  return rows;
}

async function searchStoreSnapshot(tokens: string[], limit: number): Promise<SearchHit[]> {
  if (!tokens.length) return [];
  const rows = await loadStoreSnapshot();
  return scoreAndLimitRows(rows, tokens, rows.length)
    .filter((hit) => hit.score >= 0.3)
    .slice(0, limit);
}

let vocabularyCache: { ts: number; words: Map<string, number> } | null = null;

async function searchVocabulary() {
  if (vocabularyCache && Date.now() - vocabularyCache.ts < CACHE_TTL_MS) {
    return vocabularyCache.words;
  }
  const [products, stores] = await Promise.all([loadProductSnapshot(), loadStoreSnapshot()]);
  const words = buildVocabulary([
    ...products.map((row) => row.searchText),
    ...stores.map((row) => row.searchText),
    ...synonymWords(),
    ...TOWNSHIP_CATEGORIES,
  ]);
  vocabularyCache = { ts: Date.now(), words };
  return words;
}

type SnapshotRow = Omit<SearchHit, "score"> & { searchText: string };
let productSnapshot: { ts: number; rows: SnapshotRow[] } | null = null;

// Every product a customer can buy right now, read once a minute. Small catalogues make this
// cheap, and matching in code allows typo tolerance and the drink words shoppers use. Liquor
// only comes from stores with a verified, unexpired licence.
async function loadProductSnapshot(): Promise<SnapshotRow[]> {
  if (productSnapshot && Date.now() - productSnapshot.ts < CACHE_TTL_MS)
    return productSnapshot.rows;
  const openVendor: Prisma.VendorWhereInput = {
    isActive: true,
    status: { in: ["ACTIVE", "APPROVED"] },
    temporaryClosed: false,
    phone: { not: null },
    address: { not: null },
    city: { not: null },
    province: { not: null },
    hours: { some: { closed: false } },
  };
  const products = await withQueryTimeout(
    prisma.product.findMany({
      where: {
        inStock: true,
        status: "APPROVED",
        OR: [
          { isAlcohol: false, vendor: openVendor },
          {
            isAlcohol: true,
            vendor: {
              ...openVendor,
              liquorVerificationStatus: "APPROVED",
              liquorLicenceUrl: { not: null },
              liquorLicenceExpiry: { gt: new Date() },
            },
          },
        ],
      },
      take: 3000,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        description: true,
        image: true,
        priceCents: true,
        isAlcohol: true,
        status: true,
        vendor: { select: { name: true, slug: true } },
      },
    }),
    [],
  );
  const rows = products
    .filter((product) => isPublicCatalogProduct(product))
    .map((product) => {
      const kind = productFacts(product).kind;
      return {
        id: product.id,
        kind: "product" as const,
        title: product.name,
        // The type ("Beer", "Whisky", "Energy drink") lets "beer" find Castle Lite.
        searchText: [
          product.name,
          kind ?? "",
          product.isAlcohol ? "liquor alcohol" : "",
          product.vendor.name,
        ].join(" "),
        image: product.image,
        slug: product.vendor.slug,
        vendorName: product.vendor.name,
        subtitle: product.isAlcohol ? `${product.vendor.name} · Liquor 18+` : product.vendor.name,
        priceCents: product.priceCents,
        isAlcohol: Boolean(product.isAlcohol),
      };
    });
  if (rows.length > 0) productSnapshot = { ts: Date.now(), rows };
  return rows;
}

async function searchProductSnapshot(tokens: string[], limit: number): Promise<SearchHit[]> {
  if (!tokens.length) return [];
  const rows = await loadProductSnapshot();
  return scoreAndLimitRows(rows, tokens, rows.length)
    .filter((hit) => hit.score >= 0.15)
    .slice(0, limit);
}
