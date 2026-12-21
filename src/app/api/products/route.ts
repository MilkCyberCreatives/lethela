// src/app/api/products/route.ts
import { NextResponse } from "next/server";
import { getFallbackProducts } from "@/lib/catalog-fallback";
import {
  getCatalogMode,
  shouldFallbackWhenCatalogEmpty,
  shouldPreferCatalogFallback,
  shouldUseCatalogFallbackBeforeQuery,
} from "@/lib/catalog-runtime";
import { inferProductCategory } from "@/lib/categories";
import { isPublicCatalogProduct, isPublicMarketplaceVendor } from "@/lib/public-catalog";
import { runBoundedDbQuery } from "@/lib/query-timeout";
import { canReadSqliteCatalog, getSqliteCatalogProducts } from "@/lib/sqlite-catalog";
import type { Prisma } from "@prisma/client";
import { customerPriceCents } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const suburb = searchParams.get("suburb") || undefined;
  const alcoholParam = searchParams.get("alcohol");
  const alcohol = alcoholParam === "true" || alcoholParam === "false" ? alcoholParam : "false";
  const category = String(searchParams.get("category") || "").trim();
  const take = Math.min(60, Math.max(6, Number(searchParams.get("take") ?? 30)));

  const vendorWhere: Prisma.VendorWhereInput = {
    isActive: true,
    status: { in: ["ACTIVE", "APPROVED"] },
    ...(suburb ? { suburb: { contains: suburb } } : {}),
  };
  if (alcohol === "true") {
    vendorWhere.liquorVerificationStatus = "APPROVED";
    vendorWhere.liquorLicenceUrl = { not: null };
    vendorWhere.liquorLicenceExpiry = { gt: new Date() };
  }
  const where: Prisma.ProductWhereInput = {
    inStock: true,
    status: "APPROVED",
    isAlcohol: alcohol === "true",
    vendor: vendorWhere,
  };

  const sqliteItems =
    alcohol === "false" && canReadSqliteCatalog()
      ? await getSqliteCatalogProducts({ suburb, category, alcohol, take })
      : null;

  const dbItems = sqliteItems
    ? []
    : shouldUseCatalogFallbackBeforeQuery()
      ? []
      : await runBoundedDbQuery((db) =>
          db.product.findMany({
            where,
            select: {
              id: true,
              name: true,
              description: true,
              priceCents: true,
              image: true,
              isAlcohol: true,
              vendor: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  deliveryFee: true,
                  status: true,
                  isActive: true,
                  phone: true,
                  address: true,
                  suburb: true,
                  city: true,
                  province: true,
                  municipality: true,
                  township: true,
                  sectionArea: true,
                  storeType: true,
                  cuisine: true,
                  etaMins: true,
                  kycIdUrl: true,
                  kycProofUrl: true,
                  bankName: true,
                  bankAccountName: true,
                  bankAccountNumber: true,
                  bankBranchCode: true,
                  liquorLicenceUrl: true,
                  liquorLicenceExpiry: true,
                  liquorVerificationStatus: true,
                  _count: { select: { products: true, items: true, hours: true } },
                },
              },
            },
            take,
            orderBy: { updatedAt: "desc" },
          }),
        ).catch(() => []);

  const items = sqliteItems
    ? sqliteItems
    : dbItems.length > 0
      ? dbItems
          .filter((item) => isPublicCatalogProduct(item) && isPublicMarketplaceVendor(item.vendor))
          .map(({ vendor, ...item }) => ({
            ...item,
            // The store's private fields (bank, KYC documents, licence file, phone) are read only
            // to decide whether it may be listed; the public response carries just what the
            // storefront shows.
            vendor: publicVendorFields(vendor),
            // Customers see Lethela's price: the store's price plus the markup.
            priceCents: customerPriceCents(item.priceCents),
            category: inferProductCategory({
              name: item.name,
              description: item.description,
              isAlcohol: item.isAlcohol,
            }),
          }))
      : shouldPreferCatalogFallback()
        ? getFallbackProducts()
        : shouldFallbackWhenCatalogEmpty()
          ? getFallbackProducts()
          : [];

  const filtered = category
    ? items.filter((item) => item.category?.toLowerCase() === category.toLowerCase())
    : items;

  const alcoholFiltered = filtered.filter((item) =>
    alcohol === "true" ? item.isAlcohol : !item.isAlcohol,
  );

  return NextResponse.json(
    {
      ok: true,
      catalogMode: getCatalogMode(),
      items: alcoholFiltered.slice(0, take),
      suburb,
      total: alcoholFiltered.length,
    },
    {
      headers: {
        "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}

type ProductVendorRow = {
  id: string;
  name: string | null;
  slug: string | null;
  deliveryFee: number | null;
  suburb: string | null;
  city: string | null;
  township: string | null;
  storeType: string | null;
  etaMins: number | null;
};

function publicVendorFields(vendor: ProductVendorRow) {
  return {
    id: vendor.id,
    name: vendor.name,
    slug: vendor.slug,
    deliveryFee: vendor.deliveryFee,
    suburb: vendor.suburb,
    city: vendor.city,
    township: vendor.township,
    storeType: vendor.storeType,
    etaMins: vendor.etaMins,
  };
}
