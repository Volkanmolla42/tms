import { v } from "convex/values";
import { mutation, query, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { paginationOptsValidator } from "convex/server";

// Batched helper to resolve product image URLs and deduplicate category lookups
async function resolveProductsBatch(
  ctx: QueryCtx,
  products: Doc<"products">[],
  isPublic: boolean
) {
  if (products.length === 0) return [];

  // Deduplicate category lookups (1-10 reads instead of N reads per page)
  const uniqueCategoryIds = Array.from(
    new Set(
      products
        .map((p) => p.categoryId)
        .filter((id): id is Id<"categories"> => Boolean(id))
    )
  );
  const categoryEntries = await Promise.all(
    uniqueCategoryIds.map(async (id) => [id, await ctx.db.get(id)] as const)
  );
  const categoryMap = new Map<Id<"categories">, Doc<"categories"> | null>(
    categoryEntries
  );

  return await Promise.all(
    products.map(async (p) => {
      let images = p.images || [];

      if (p.imageStorageIds && p.imageStorageIds.length > 0) {
        const resolvedUrls = await Promise.all(
          p.imageStorageIds.map(async (storageId) => await ctx.storage.getUrl(storageId))
        );
        const validUrls = resolvedUrls.filter((url): url is string => Boolean(url));
        if (validUrls.length > 0) {
          images = validUrls;
        }
      }

      const cat = p.categoryId ? categoryMap.get(p.categoryId) ?? null : null;

      const resolved = {
        ...p,
        images,
        categoryName: cat?.name || "Oto Elektronik",
        categorySlug: cat?.slug || "diger",
        category: cat ? { _id: cat._id, name: cat.name, slug: cat.slug } : null,
      };

      if (!isPublic) {
        return resolved;
      }

      // Raf ve inceleme alanları depo/admin metadatasıdır; public API'den çıkarılır.
      const publicProduct = { ...resolved };
      delete publicProduct.shelfCode;
      delete publicProduct.needsReview;
      delete publicProduct.reviewReason;
      delete publicProduct.oemSource;
      delete publicProduct.visibleOemNumber;
      delete publicProduct.reviewCodes;

      if (publicProduct.tags && p.shelfCode) {
        const shelfToken = p.shelfCode.replace(/[^a-z0-9]/gi, "").toLowerCase();
        publicProduct.tags = publicProduct.tags.filter(
          (tag) => tag.replace(/[^a-z0-9]/gi, "").toLowerCase() !== shelfToken
        );
      }

      return publicProduct;
    })
  );
}

async function resolvePublicProductImages(ctx: QueryCtx, p: Doc<"products">) {
  const [resolved] = await resolveProductsBatch(ctx, [p], true);
  return resolved;
}

export const listPaginated = query({
  args: {
    paginationOpts: paginationOptsValidator,
    categorySlug: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
    brand: v.optional(v.string()),
    condition: v.optional(v.string()),
    inStockOnly: v.optional(v.boolean()),
    searchTerm: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let paginated;

    if (args.categoryId) {
      paginated = await ctx.db
        .query("products")
        .withIndex("by_categoryId", (idx) => idx.eq("categoryId", args.categoryId!))
        .order("desc")
        .paginate(args.paginationOpts);
    } else if (args.categorySlug) {
      const category = await ctx.db
        .query("categories")
        .withIndex("by_slug", (idx) => idx.eq("slug", args.categorySlug!))
        .first();

      if (category) {
        paginated = await ctx.db
          .query("products")
          .withIndex("by_categoryId", (idx) => idx.eq("categoryId", category._id))
          .order("desc")
          .paginate(args.paginationOpts);
      } else {
        paginated = await ctx.db
          .query("products")
          .order("desc")
          .paginate(args.paginationOpts);
      }
    } else if (args.brand && args.brand !== "Tümü") {
      paginated = await ctx.db
        .query("products")
        .withIndex("by_brand", (idx) => idx.eq("brand", args.brand!))
        .order("desc")
        .paginate(args.paginationOpts);
    } else {
      paginated = await ctx.db
        .query("products")
        .withIndex("by_needsReview", (idx) => idx.eq("needsReview", false))
        .order("desc")
        .paginate(args.paginationOpts);
    }

    const resolvedPage = await resolveProductsBatch(ctx, paginated.page, true);

    return {
      ...paginated,
      page: resolvedPage,
    };
  },
});

export const getProductsPage = query({
  args: {
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    categorySlug: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
    brand: v.optional(v.string()),
    condition: v.optional(v.string()),
    inStockOnly: v.optional(v.boolean()),
    searchTerm: v.optional(v.string()),
    sortBy: v.optional(v.string()),
    includeReview: v.optional(v.boolean()),
    onlyReview: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const page = Math.max(1, args.page || 1);
    const pageSize = Math.min(100, Math.max(1, args.pageSize || 24));
    const isPublic = !args.includeReview && !args.onlyReview;
    const targetBrand =
      args.brand && args.brand !== "Tümü" ? args.brand : undefined;
    const targetCondition =
      args.condition && args.condition !== "Tümü" ? args.condition : undefined;

    // Resolve categoryId once
    let targetCategoryId: Id<"categories"> | undefined = args.categoryId;
    if (!targetCategoryId && args.categorySlug) {
      const category = await ctx.db
        .query("categories")
        .withIndex("by_slug", (idx) => idx.eq("slug", args.categorySlug!))
        .first();
      if (!category) {
        return {
          items: [],
          totalItems: 0,
          totalPages: 1,
          currentPage: page,
          pageSize,
          continueCursor: null,
          isDone: true,
          hasMore: false,
          isExactTotal: true,
        };
      }
      targetCategoryId = category._id;
    }

    const trimmedSearch = args.searchTerm?.trim() || "";

    // 1. SEARCH PATH: Use Convex search indexes (zero full-table scan)
    if (trimmedSearch !== "") {
      const upperTerm = trimmedSearch.toUpperCase();
      const searchLimit = 60;

      const applySearchFilters = (q: any) => {
        let filtered = q;
        if (targetCategoryId) filtered = filtered.eq("categoryId", targetCategoryId);
        if (targetBrand) filtered = filtered.eq("brand", targetBrand);
        if (targetCondition) filtered = filtered.eq("condition", targetCondition);
        if (args.inStockOnly) filtered = filtered.eq("inStock", true);
        if (args.onlyReview) filtered = filtered.eq("needsReview", true);
        return filtered;
      };

      const queriesToRun: Promise<Doc<"products">[]>[] = [
        ctx.db
          .query("products")
          .withIndex("by_oemNumber", (idx) => idx.eq("oemNumber", upperTerm))
          .take(15),
        ctx.db
          .query("products")
          .withSearchIndex("search_oem", (q) =>
            applySearchFilters(q.search("oemNumber", trimmedSearch))
          )
          .take(searchLimit),
        ctx.db
          .query("products")
          .withSearchIndex("search_title", (q) =>
            applySearchFilters(q.search("title", trimmedSearch))
          )
          .take(searchLimit),
      ];

      if (!isPublic) {
        queriesToRun.push(
          ctx.db
            .query("products")
            .withIndex("by_shelfCode", (idx) => idx.eq("shelfCode", upperTerm))
            .take(25)
        );
      }

      const batches = await Promise.all(queriesToRun);
      const deduped = new Map<Id<"products">, Doc<"products">>();
      for (const batch of batches) {
        for (const doc of batch) {
          if (!deduped.has(doc._id)) {
            deduped.set(doc._id, doc);
          }
        }
      }

      let filtered = Array.from(deduped.values());
      if (targetCategoryId) {
        filtered = filtered.filter((p) => p.categoryId === targetCategoryId);
      }
      if (targetBrand) {
        filtered = filtered.filter((p) => p.brand === targetBrand);
      }
      if (targetCondition) {
        filtered = filtered.filter((p) => p.condition === targetCondition);
      }
      if (args.inStockOnly) {
        filtered = filtered.filter((p) => p.inStock);
      }
      if (args.onlyReview) {
        filtered = filtered.filter((p) => p.needsReview === true);
      } else if (!args.includeReview) {
        filtered = filtered.filter((p) => p.needsReview !== true);
      }

      switch (args.sortBy) {
        case "oem-asc":
          filtered.sort((a, b) => (a.oemNumber || "").localeCompare(b.oemNumber || ""));
          break;
        case "title-asc":
          filtered.sort((a, b) => a.title.localeCompare(b.title, "tr"));
          break;
        case "title-desc":
          filtered.sort((a, b) => b.title.localeCompare(a.title, "tr"));
          break;
        case "date-desc":
        default:
          filtered.sort(
            (a, b) =>
              (b.createdAt || b._creationTime || 0) -
              (a.createdAt || a._creationTime || 0)
          );
          break;
      }

      const totalItems = filtered.length;
      const totalPages = Math.ceil(totalItems / pageSize) || 1;
      const startIndex = (page - 1) * pageSize;
      const pageItems = filtered.slice(startIndex, startIndex + pageSize);
      const resolvedItems = await resolveProductsBatch(ctx, pageItems, isPublic);

      return {
        items: resolvedItems,
        totalItems,
        totalPages,
        currentPage: page,
        pageSize,
        continueCursor: null,
        isDone: page >= totalPages,
        hasMore: page < totalPages,
        isExactTotal: true,
      };
    }

    // 2. BROWSE PATH (No searchTerm): Indexed query + bounded pagination (ZERO .collect())
    let usedCategoryIndex = false;
    let usedBrandIndex = false;
    let usedOnlyReviewIndex = false;
    let usedInStockIndex = false;

    let baseQuery;
    if (targetCategoryId && targetBrand) {
      usedCategoryIndex = true;
      usedBrandIndex = true;
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_categoryId_and_brand", (idx) =>
          idx.eq("categoryId", targetCategoryId!).eq("brand", targetBrand)
        )
        .order("desc");
    } else if (targetCategoryId) {
      usedCategoryIndex = true;
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_categoryId", (idx) => idx.eq("categoryId", targetCategoryId!))
        .order("desc");
    } else if (targetBrand) {
      usedBrandIndex = true;
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_brand", (idx) => idx.eq("brand", targetBrand))
        .order("desc");
    } else if (args.onlyReview) {
      usedOnlyReviewIndex = true;
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_needsReview", (idx) => idx.eq("needsReview", true))
        .order("desc");
    } else if (args.sortBy === "oem-asc") {
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_oemNumber")
        .order("asc");
    } else if (args.sortBy === "title-asc") {
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_title")
        .order("asc");
    } else if (args.sortBy === "title-desc") {
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_title")
        .order("desc");
    } else if (args.inStockOnly) {
      usedInStockIndex = true;
      baseQuery = ctx.db
        .query("products")
        .withIndex("by_inStock", (idx) => idx.eq("inStock", true))
        .order("desc");
    } else {
      baseQuery = ctx.db.query("products").order("desc");
    }

    let filteredQuery = baseQuery;
    if (targetCategoryId && !usedCategoryIndex) {
      filteredQuery = filteredQuery.filter((q) =>
        q.eq(q.field("categoryId"), targetCategoryId)
      );
    }
    if (targetBrand && !usedBrandIndex) {
      filteredQuery = filteredQuery.filter((q) =>
        q.eq(q.field("brand"), targetBrand)
      );
    }
    if (targetCondition) {
      filteredQuery = filteredQuery.filter((q) =>
        q.eq(q.field("condition"), targetCondition)
      );
    }
    if (args.inStockOnly && !usedInStockIndex) {
      filteredQuery = filteredQuery.filter((q) =>
        q.eq(q.field("inStock"), true)
      );
    }
    if (args.onlyReview && !usedOnlyReviewIndex) {
      filteredQuery = filteredQuery.filter((q) =>
        q.eq(q.field("needsReview"), true)
      );
    } else if (!args.includeReview && !args.onlyReview) {
      filteredQuery = filteredQuery.filter((q) =>
        q.neq(q.field("needsReview"), true)
      );
    }

    // 2a. Cursor-based pagination (reads ONLY ~pageSize docs!)
    if (args.cursor !== undefined) {
      const paginated = await filteredQuery.paginate({
        numItems: pageSize,
        cursor: args.cursor,
        maximumRowsRead: Math.max(pageSize * 20, 1500),
      });

      const resolvedItems = await resolveProductsBatch(ctx, paginated.page, isPublic);

      return {
        items: resolvedItems,
        totalItems: null,
        totalPages: null,
        currentPage: page,
        pageSize,
        continueCursor: paginated.continueCursor,
        isDone: paginated.isDone,
        hasMore: !paginated.isDone,
        isExactTotal: false,
      };
    }

    // 2b. Legacy fallback (no cursor passed): bounded .take() instead of .collect()
    const startIndex = (page - 1) * pageSize;
    const maxTake = Math.min(startIndex + pageSize + 1, 250);
    const boundedItems = await filteredQuery.take(maxTake);
    const hasMore = boundedItems.length > startIndex + pageSize;
    const pageItems = boundedItems.slice(startIndex, startIndex + pageSize);
    const resolvedItems = await resolveProductsBatch(ctx, pageItems, isPublic);

    return {
      items: resolvedItems,
      totalItems: boundedItems.length,
      totalPages: hasMore ? page + 1 : page,
      currentPage: page,
      pageSize,
      continueCursor: null,
      isDone: !hasMore,
      hasMore,
      isExactTotal: false,
    };
  },
});

export const getTotalCount = query({
  args: {},
  handler: async (ctx) => {
    // Bounded to prevent unbounded full-table scans
    const sample = await ctx.db
      .query("products")
      .filter((q) => q.neq(q.field("needsReview"), true))
      .take(1000);
    return sample.length;
  },
});

export const list = query({
  args: {
    categorySlug: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
    brand: v.optional(v.string()),
    condition: v.optional(v.string()),
    inStockOnly: v.optional(v.boolean()),
    searchTerm: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const safeLimit = Math.min(Math.max(1, args.limit ?? 24), 100);
    let items: Doc<"products">[] = [];

    if (args.categoryId) {
      items = await ctx.db
        .query("products")
        .withIndex("by_categoryId", (q) => q.eq("categoryId", args.categoryId!))
        .order("desc")
        .take(safeLimit);
    } else if (args.categorySlug) {
      const category = await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", args.categorySlug!))
        .first();

      if (category) {
        items = await ctx.db
          .query("products")
          .withIndex("by_categoryId", (q) => q.eq("categoryId", category._id))
          .order("desc")
          .take(safeLimit);
      } else {
        items = [];
      }
    } else if (args.brand) {
      items = await ctx.db
        .query("products")
        .withIndex("by_brand", (q) => q.eq("brand", args.brand!))
        .order("desc")
        .take(safeLimit);
    } else {
      items = await ctx.db.query("products").order("desc").take(safeLimit);
    }

    let filtered = items;

    // Prioritize products with images strictly to the top
    filtered.sort((a, b) => {
      const aHasImg = a.images && a.images.length > 0 ? 1 : 0;
      const bHasImg = b.images && b.images.length > 0 ? 1 : 0;
      return bHasImg - aHasImg;
    });

    if (args.condition && args.condition !== "Tümü") {
      filtered = filtered.filter((p) =>
        p.condition.toLowerCase().includes(args.condition!.toLowerCase())
      );
    }

    if (args.inStockOnly) {
      filtered = filtered.filter((p) => p.inStock);
    }

    if (args.searchTerm && args.searchTerm.trim() !== "") {
      const term = args.searchTerm.trim().toLowerCase();
      const cleanTerm = term.replace(/[^a-z0-9]/g, "");

      filtered = filtered.filter((p) => {
        const oemClean = p.oemNumber.toLowerCase().replace(/[^a-z0-9]/g, "");
        const hasTagMatch = p.tags?.some((t) => t.toLowerCase().includes(term));

        return (
          p.title.toLowerCase().includes(term) ||
          p.oemNumber.toLowerCase().includes(term) ||
          (cleanTerm.length >= 2 && oemClean.includes(cleanTerm)) ||
          p.brand.toLowerCase().includes(term) ||
          (p.model && p.model.toLowerCase().includes(term)) ||
          p.description.toLowerCase().includes(term) ||
          (p.metaKeywords && p.metaKeywords.toLowerCase().includes(term)) ||
          hasTagMatch
        );
      });
    }

    return await resolveProductsBatch(ctx, filtered, true);
  },
});

export const getFeatured = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("products")
      .order("desc")
      .take(Math.min(args.limit ?? 12, 30));

    return await resolveProductsBatch(ctx, items, true);
  },
});

export const listPublicSitemapEntries = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("products")
      .filter((q) => q.neq(q.field("needsReview"), true))
      .paginate(args.paginationOpts);

    return {
      ...result,
      page: result.page.map((product) => ({
        slug: product.slug,
        lastModified: product.updatedAt ?? product.createdAt,
      })),
    };
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const product = await ctx.db
      .query("products")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .first();

    if (!product) return null;

    return await resolvePublicProductImages(ctx, product);
  },
});

export const getByOem = query({
  args: { oemNumber: v.string() },
  handler: async (ctx, args) => {
    const trimmed = args.oemNumber.trim();
    if (!trimmed) return [];
    const upper = trimmed.toUpperCase();

    const [exact, bySearch] = await Promise.all([
      ctx.db
        .query("products")
        .withIndex("by_oemNumber", (q) => q.eq("oemNumber", upper))
        .take(15),
      ctx.db
        .query("products")
        .withSearchIndex("search_oem", (q) => q.search("oemNumber", trimmed))
        .take(20),
    ]);

    const deduped = new Map<Id<"products">, Doc<"products">>();
    for (const p of [...exact, ...bySearch]) {
      if (p.needsReview !== true && !deduped.has(p._id)) {
        deduped.set(p._id, p);
      }
    }

    return await resolveProductsBatch(ctx, Array.from(deduped.values()), true);
  },
});

export const search = query({
  args: {
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const trimmed = args.query.trim();
    if (trimmed.length < 2) return [];
    const limit = Math.min(args.limit ?? 10, 30);
    const upper = trimmed.toUpperCase();

    const [exactOem, oemMatches, titleMatches] = await Promise.all([
      ctx.db
        .query("products")
        .withIndex("by_oemNumber", (q) => q.eq("oemNumber", upper))
        .take(limit),
      ctx.db
        .query("products")
        .withSearchIndex("search_oem", (q) => q.search("oemNumber", trimmed))
        .take(limit * 2),
      ctx.db
        .query("products")
        .withSearchIndex("search_title", (q) => q.search("title", trimmed))
        .take(limit * 2),
    ]);

    const deduped = new Map<Id<"products">, Doc<"products">>();
    for (const p of [...exactOem, ...oemMatches, ...titleMatches]) {
      if (p.needsReview !== true && !deduped.has(p._id)) {
        deduped.set(p._id, p);
        if (deduped.size >= limit) break;
      }
    }

    return await resolveProductsBatch(ctx, Array.from(deduped.values()), true);
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    slug: v.string(),
    oemNumber: v.string(),
    shelfCode: v.optional(v.string()),
    categoryId: v.id("categories"),
    brand: v.string(),
    model: v.optional(v.string()),
    condition: v.string(),
    inStock: v.boolean(),
    description: v.string(),
    images: v.array(v.string()),
    imageStorageIds: v.optional(v.array(v.id("_storage"))),
    metaTitle: v.optional(v.string()),
    metaDescription: v.optional(v.string()),
    metaKeywords: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    needsReview: v.optional(v.boolean()),
    reviewReason: v.optional(v.string()),
    oemSource: v.optional(v.union(
      v.literal("image"),
      v.literal("web"),
      v.literal("manual"),
      v.literal("unresolved")
    )),
    visibleOemNumber: v.optional(v.string()),
    reviewCodes: v.optional(v.array(v.object({
      code: v.string(),
      kind: v.union(v.literal("oem_candidate"), v.literal("secondary_code")),
      source: v.optional(v.union(
        v.literal("image"),
        v.literal("web"),
        v.literal("manual"),
        v.literal("unresolved")
      )),
      confidence: v.optional(v.number()),
      evidence: v.optional(v.string()),
    }))),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("products", {
      ...args,
      needsReview: args.needsReview ?? false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("products"),
    title: v.string(),
    slug: v.string(),
    oemNumber: v.string(),
    shelfCode: v.optional(v.string()),
    categoryId: v.id("categories"),
    brand: v.string(),
    model: v.optional(v.string()),
    condition: v.string(),
    inStock: v.boolean(),
    description: v.string(),
    images: v.array(v.string()),
    imageStorageIds: v.optional(v.array(v.id("_storage"))),
    metaTitle: v.optional(v.string()),
    metaDescription: v.optional(v.string()),
    metaKeywords: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    needsReview: v.optional(v.boolean()),
    reviewReason: v.optional(v.string()),
    oemSource: v.optional(v.union(
      v.literal("image"),
      v.literal("web"),
      v.literal("manual"),
      v.literal("unresolved")
    )),
    visibleOemNumber: v.optional(v.string()),
    reviewCodes: v.optional(v.array(v.object({
      code: v.string(),
      kind: v.union(v.literal("oem_candidate"), v.literal("secondary_code")),
      source: v.optional(v.union(
        v.literal("image"),
        v.literal("web"),
        v.literal("manual"),
        v.literal("unresolved")
      )),
      confidence: v.optional(v.number()),
      evidence: v.optional(v.string()),
    }))),
  },
  handler: async (ctx, args) => {
    const { id, ...fields } = args;
    await ctx.db.patch(id, {
      ...fields,
      updatedAt: Date.now(),
    });
  },
});

export const toggleStock = mutation({
  args: { id: v.id("products"), inStock: v.boolean() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      inStock: args.inStock,
      updatedAt: Date.now(),
    });
  },
});

export const deleteProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, args) => {
    const product = await ctx.db.get(args.id);
    if (product && product.imageStorageIds) {
      for (const storageId of product.imageStorageIds) {
        await ctx.storage.delete(storageId);
      }
    }
    await ctx.db.delete(args.id);
  },
});
