"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Cpu,
  X,
  Check,
  Loader2,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Star,
} from "lucide-react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Doc } from "../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductFormModal, type ProductFormPrefill } from "./ProductFormModal";
import type { OemAssistantData } from "@/lib/ai/oem-assistant";

type LightboxProduct = Doc<"products">;

const buildGoogleAiSearchUrl = (code: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(`"${code}" kodu nedir? hangi ürüne aittir? görsellerini göster`)}&udm=50`;

export default function AdminProductsPage() {
  const [searchProduct, setSearchProduct] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedBrandFilter, setSelectedBrandFilter] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("");
  const [reviewFilter, setReviewFilter] = useState<"all" | "verified" | "review">("all");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [pageSize, setPageSize] = useState<number>(25);

  // Debounce search input so typing doesn't fire a query on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchProduct.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchProduct]);

  // Reset page & cursor stack when filters change
  useEffect(() => {
    setCurrentPage(1);
    setCursorStack([null]);
  }, [debouncedSearch, selectedBrandFilter, selectedCategoryFilter, reviewFilter, pageSize]);

  // Product Modals State
  const [addProductModalOpen, setAddProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Doc<"products"> | null>(null);
  const [modalPrefill, setModalPrefill] = useState<ProductFormPrefill | null>(null);
  // Lightbox: ürün tablosundan açıldığında hızlı OEM düzenlemesi için ürünü de taşır.
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number; product?: LightboxProduct } | null>(null);
  const [lightboxOemNumber, setLightboxOemNumber] = useState("");
  const [lightboxOemStatus, setLightboxOemStatus] = useState<"" | "saved" | "generated" | "error">("");
  const [savingLightboxOem, setSavingLightboxOem] = useState(false);
  const [generatingLightboxOem, setGeneratingLightboxOem] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxZoomOrigin, setLightboxZoomOrigin] = useState("center center");
  const openLightbox = (images: string[], index = 0, product?: LightboxProduct) => {
    setLightbox({ images, index, product });
    setLightboxOemNumber(product?.oemNumber || "");
    setLightboxOemStatus("");
    setLightboxZoom(1);
    setLightboxZoomOrigin("center center");
  };
  const closeLightbox = () => {
    setLightbox(null);
    setLightboxOemNumber("");
    setLightboxOemStatus("");
    setLightboxZoom(1);
    setLightboxZoomOrigin("center center");
  };
  const resetLightboxZoom = () => {
    setLightboxZoom(1);
    setLightboxZoomOrigin("center center");
  };
  const lightboxPrev = () => {
    resetLightboxZoom();
    setLightbox((lb) => lb ? { ...lb, index: (lb.index - 1 + lb.images.length) % lb.images.length } : null);
  };
  const lightboxNext = () => {
    resetLightboxZoom();
    setLightbox((lb) => lb ? { ...lb, index: (lb.index + 1) % lb.images.length } : null);
  };
  const setLightboxZoomOriginFromPoint = (target: HTMLElement, clientX: number, clientY: number) => {
    const rect = target.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    setLightboxZoomOrigin(`${x}% ${y}%`);
  };
  const handleLightboxImageClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (lightboxZoom > 1) {
      resetLightboxZoom();
      return;
    }
    setLightboxZoomOriginFromPoint(e.currentTarget, e.clientX, e.clientY);
    setLightboxZoom(2.25);
  };
  const handleLightboxImageWheel = (e: React.WheelEvent<HTMLImageElement>) => {
    e.preventDefault();
    setLightboxZoomOriginFromPoint(e.currentTarget, e.clientX, e.clientY);
    setLightboxZoom((current) => Math.min(4, Math.max(1, current + (e.deltaY < 0 ? 0.25 : -0.25))));
  };
  // Hover preview (floating near cursor)
  const [hoverPreview, setHoverPreview] = useState<{ src: string; x: number; y: number } | null>(null);

  const currentCursor = debouncedSearch ? undefined : (cursorStack[currentPage - 1] ?? null);

  // Paginated Query (cursor-based when browsing, search-indexed when searching)
  const pageData = useQuery(api.products.getProductsPage, {
    page: currentPage,
    pageSize: pageSize,
    cursor: currentCursor,
    searchTerm: debouncedSearch || undefined,
    categorySlug: selectedCategoryFilter || undefined,
    brand: selectedBrandFilter || undefined,
    includeReview: reviewFilter === "all" ? true : undefined,
    onlyReview: reviewFilter === "review" ? true : undefined,
  });

  const categories = useQuery(api.categories.list, { onlyActive: false });
  const brands = useQuery(api.brands.list);

  const products = pageData?.items;
  const totalItems = pageData?.totalItems ?? null;
  const totalPages = pageData?.totalPages ?? null;
  const hasMore = pageData?.hasMore ?? false;
  const continueCursor = pageData?.continueCursor ?? null;

  // Mutations & Actions
  const lookupOemAction = useAction(api.oem.lookupOem);
  const updateProduct = useMutation(api.products.update);
  const toggleStock = useMutation(api.products.toggleStock);
  const deleteProduct = useMutation(api.products.deleteProduct);

  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setModalPrefill(null);
    setAddProductModalOpen(true);
  };

  const handleOpenEditProduct = (p: Doc<"products">) => {
    setEditingProduct(p);
    setModalPrefill(null);
    setAddProductModalOpen(true);
  };

  // AI Auto Fill Handler (beyindeposu /api/ai/oem-lookup + Convex api.oem.lookupOem fallback)
  const lookupOemDetails = async (rawOem: string): Promise<OemAssistantData> => {
    const trimmed = rawOem.trim();
    const res = await fetch("/api/ai/oem-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        oemNumber: trimmed,
        categories: categories?.map((c) => ({
          _id: c._id,
          name: c.name,
          slug: c.slug,
        })),
        brands: brands?.map((b) => b.name),
      }),
    });

    const json = (await res.json()) as OemAssistantData & { error?: string };

    if (res.ok) {
      return json;
    }
    if (res.status === 400 && json.error?.includes("GEMINI_API_KEY")) {
      const convexResult = await lookupOemAction({ oemNumber: trimmed });
      if (!convexResult.success) {
        throw new Error(convexResult.error || "OEM parça bilgileri doğrulanamadı.");
      }
      return convexResult;
    }
    throw new Error(json.error || "OEM parça bilgileri doğrulanamadı.");
  };

  const handleSaveLightboxOem = async (e: React.FormEvent) => {
    e.preventDefault();
    const product = lightbox?.product;
    const nextOemNumber = lightboxOemNumber.trim().toUpperCase();

    if (!product || !nextOemNumber) {
      setLightboxOemStatus("error");
      return;
    }

    setSavingLightboxOem(true);
    setLightboxOemStatus("");

    try {
      await updateProduct({
        id: product._id,
        title: product.title,
        slug: product.slug,
        oemNumber: nextOemNumber,
        shelfCode: product.shelfCode || undefined,
        categoryId: product.categoryId,
        brand: product.brand,
        model: product.model || undefined,
        condition: product.condition,
        inStock: product.inStock,
        description: product.description,
        images: product.images || [],
        imageStorageIds: product.imageStorageIds || undefined,
        metaTitle: product.metaTitle || undefined,
        metaDescription: product.metaDescription || undefined,
        metaKeywords: product.metaKeywords || undefined,
        tags: product.tags || undefined,
        oemSource: "manual",
        visibleOemNumber: nextOemNumber,
        needsReview: false,
        reviewReason: "",
        reviewCodes: [],
      });
      setLightbox((current) => {
        if (!current?.product) return current;
        return {
          ...current,
          product: { ...current.product, oemNumber: nextOemNumber },
        };
      });
      setLightboxOemNumber(nextOemNumber);
      setLightboxOemStatus("saved");
    } catch (error) {
      console.error("OEM numarası kaydedilemedi:", error);
      setLightboxOemStatus("error");
    } finally {
      setSavingLightboxOem(false);
    }
  };

  const handleSetLightboxCover = async () => {
    const product = lightbox?.product;
    if (!product || !lightbox || lightbox.index === 0) return;

    setSavingLightboxOem(true);
    setLightboxOemStatus("");
    try {
      const currentImages = [...(product.images || [])];
      const [chosenImage] = currentImages.splice(lightbox.index, 1);
      currentImages.unshift(chosenImage);

      let updatedStorageIds = product.imageStorageIds ? [...product.imageStorageIds] : undefined;
      if (updatedStorageIds && updatedStorageIds.length > lightbox.index) {
        const [chosenStorageId] = updatedStorageIds.splice(lightbox.index, 1);
        updatedStorageIds.unshift(chosenStorageId);
      }

      await updateProduct({
        id: product._id,
        title: product.title,
        slug: product.slug,
        oemNumber: product.oemNumber,
        shelfCode: product.shelfCode || undefined,
        categoryId: product.categoryId,
        brand: product.brand,
        model: product.model || undefined,
        condition: product.condition,
        inStock: product.inStock,
        description: product.description,
        images: currentImages,
        imageStorageIds: updatedStorageIds,
        metaTitle: product.metaTitle || undefined,
        metaDescription: product.metaDescription || undefined,
        metaKeywords: product.metaKeywords || undefined,
        tags: product.tags || undefined,
      });

      setLightbox((current) => {
        if (!current?.product) return current;
        return {
          ...current,
          images: currentImages,
          index: 0,
          product: {
            ...current.product,
            images: currentImages,
            imageStorageIds: updatedStorageIds,
          },
        };
      });
      setLightboxOemStatus("saved");
    } catch (error) {
      console.error("Kapak görseli güncellenemedi:", error);
      setLightboxOemStatus("error");
    } finally {
      setSavingLightboxOem(false);
    }
  };

  const handleGenerateLightboxOem = async () => {
    const product = lightbox?.product;
    const nextOemNumber = lightboxOemNumber.trim().toUpperCase();

    if (!product || !nextOemNumber) {
      setLightboxOemStatus("error");
      return;
    }

    setGeneratingLightboxOem(true);
    setLightboxOemStatus("");

    try {
      const generated = await lookupOemDetails(nextOemNumber);
      setEditingProduct(product);
      setModalPrefill({ ...generated, oemNumber: nextOemNumber });
      closeLightbox();
      setAddProductModalOpen(true);
    } catch (error) {
      console.error("Yeni OEM ile ürün üretilemedi:", error);
      setLightboxOemStatus("error");
    } finally {
      setGeneratingLightboxOem(false);
    }
  };

  const handleDeleteProduct = async (p: any) => {
    if (confirm(`'${p.oemNumber} - ${p.title}' ürününü silmek istediğinize emin misiniz?`)) {
      await deleteProduct({ id: p._id });
    }
  };

  const handlePageChange = (newPage: number) => {
    if (newPage < 1) return;

    if (!debouncedSearch) {
      if (newPage === 1) {
        setCurrentPage(1);
        window.scrollTo({ top: 100, behavior: "smooth" });
        return;
      }
      if (newPage === currentPage + 1) {
        if (!hasMore || !continueCursor) return;
        setCursorStack((prev) => {
          const next = [...prev];
          next[newPage - 1] = continueCursor;
          return next;
        });
        setCurrentPage(newPage);
        window.scrollTo({ top: 100, behavior: "smooth" });
        return;
      }
      if (newPage < currentPage && cursorStack[newPage - 1] !== undefined) {
        setCurrentPage(newPage);
        window.scrollTo({ top: 100, behavior: "smooth" });
        return;
      }
      return;
    }

    if (totalPages && newPage <= totalPages) {
      setCurrentPage(newPage);
      window.scrollTo({ top: 100, behavior: "smooth" });
    }
  };

  // Helper for generating numeric page numbers with ellipses (only when totalPages is known)
  const pageNumbers = useMemo(() => {
    if (!totalPages) return [];
    const pages: (number | string)[] = [];
    const maxVisible = 5;

    if (totalPages <= maxVisible + 2) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      let start = Math.max(2, currentPage - 1);
      let end = Math.min(totalPages - 1, currentPage + 1);

      if (currentPage <= 3) {
        start = 2;
        end = 4;
      } else if (currentPage >= totalPages - 2) {
        start = totalPages - 3;
        end = totalPages - 1;
      }

      if (start > 2) pages.push("...");
      for (let i = start; i <= end; i++) pages.push(i);
      if (end < totalPages - 1) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  }, [currentPage, totalPages]);

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>Ürün Kataloğu Yönetimi</span>
            {totalItems !== null && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                {totalItems.toLocaleString("tr-TR")} Ürün
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Depo stok durumlarını, OEM kodlarını ve parça detaylarını yönetin.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handleOpenAddProduct}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold h-9 rounded-lg gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Yeni Ürün Ekle</span>
          </Button>
        </div>
      </div>

      {/* Quick Status Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setReviewFilter("all")}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            reviewFilter === "all"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          Tüm Parçalar
        </button>
        <button
          onClick={() => setReviewFilter("verified")}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            reviewFilter === "verified"
              ? "bg-emerald-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Doğrulanmış OEM</span>
        </button>
        <button
          onClick={() => setReviewFilter("review")}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            reviewFilter === "review"
              ? "bg-amber-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>İnceleme Gerekenler</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <Input
            placeholder="OEM No, parça adı veya raf kodu ara..."
            value={searchProduct}
            onChange={(e) => setSearchProduct(e.target.value)}
            className="pl-9 bg-white border-slate-200 text-slate-900 text-xs h-9 rounded-lg"
          />
        </div>

        <select
          value={selectedBrandFilter}
          onChange={(e) => setSelectedBrandFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 text-xs focus:outline-none focus:border-blue-500"
        >
          <option value="">Tüm Markalar</option>
          {brands?.map((b) => (
            <option key={b._id} value={b.name}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={selectedCategoryFilter}
          onChange={(e) => setSelectedCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 text-xs focus:outline-none focus:border-blue-500"
        >
          <option value="">Tüm Kategoriler</option>
          {categories?.map((c) => (
            <option key={c._id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Products Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3.5">Görsel</th>
                <th className="p-3.5">OEM No</th>
                <th className="p-3.5">Parça Başlığı</th>
                <th className="p-3.5">Marka &amp; Kategori</th>
                <th className="p-3.5">Raf</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5">Stok</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products && products.length > 0 ? (
                products.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3.5">
                      <div className="w-10 h-10 rounded-md bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center p-1">
                        {p.images?.[0] ? (
                          <button
                            type="button"
                            onClick={() => openLightbox(p.images!, 0, p)}
                            onMouseEnter={(e) => setHoverPreview({ src: p.images![0], x: e.clientX, y: e.clientY })}
                            onMouseMove={(e) => setHoverPreview((prev) => prev ? { ...prev, x: e.clientX, y: e.clientY } : null)}
                            onMouseLeave={() => setHoverPreview(null)}
                            className="w-full h-full cursor-zoom-in"
                            title="Görseli büyüt"
                          >
                            <img src={p.images[0]} alt={p.title} className="w-full h-full object-contain" />
                          </button>
                        ) : (
                          <Cpu className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 font-mono font-bold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{p.oemNumber}</span>
                        {p.oemNumber !== "İNCELEME GEREKLİ" && (
                          <a
                            href={buildGoogleAiSearchUrl(p.oemNumber)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="OEM kodunu Google'da ara"
                            className="text-slate-300 hover:text-blue-500 transition-colors flex-shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Globe className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                      {p.needsReview && (
                        <span className="mt-1.5 block text-[10px] text-amber-600 font-sans font-semibold">
                          ⚠️ İnceleme Gerekli · Düzenle'den aday kodu kontrol et
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <div className="font-semibold text-slate-900 truncate">{p.title}</div>
                      {p.model && <div className="text-[11px] text-slate-500 truncate">{p.model}</div>}
                    </td>
                    <td className="p-3.5">
                      <div className="font-medium text-slate-800">{p.brand}</div>
                      <div className="text-[11px] text-slate-500">{p.categoryName}</div>
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-slate-500">
                      {p.shelfCode || "-"}
                    </td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        {p.condition}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <button
                        onClick={() => toggleStock({ id: p._id, inStock: !p.inStock })}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                          p.inStock
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                        }`}
                      >
                        {p.inStock ? "Stokta" : "Tükendi"}
                      </button>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/urunler/${p.slug}`}
                          target="_blank"
                          className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 transition-colors"
                          title="Görüntüle"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={() => handleOpenEditProduct(p)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Düzenle"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(p)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : pageData === undefined ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400 text-xs">
                    Yükleniyor...
                  </td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400 text-xs">
                    Kayıtlı ürün bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Admin Pagination Controls */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="text-slate-500 font-medium">
            {totalItems !== null && totalPages !== null ? (
              <>
                Toplam <span className="font-bold text-slate-900">{totalItems.toLocaleString("tr-TR")}</span> kayıttan{" "}
                <span className="font-bold text-blue-600">
                  {totalItems > 0 ? (currentPage - 1) * pageSize + 1 : 0}-{Math.min(currentPage * pageSize, totalItems)}
                </span>{" "}
                arası gösteriliyor (Sayfa {currentPage} / {totalPages})
              </>
            ) : (
              <>
                <span className="font-bold text-blue-600">
                  {products && products.length > 0 ? (currentPage - 1) * pageSize + 1 : 0}-
                  {(currentPage - 1) * pageSize + (products?.length || 0)}
                </span>{" "}
                arası gösteriliyor (Sayfa {currentPage})
              </>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 text-[11px]">Sayfa Başına:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500 text-xs cursor-pointer"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            {(currentPage > 1 || hasMore) && (
              <div className="flex items-center gap-1">
                {/* First Page */}
                <button
                  onClick={() => handlePageChange(1)}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title="İlk Sayfa"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>

                {/* Previous Page */}
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Önceki</span>
                </button>

                {/* Page Numbers */}
                {totalPages !== null ? (
                  pageNumbers.map((p, idx) =>
                    typeof p === "number" ? (
                      <button
                        key={idx}
                        onClick={() => handlePageChange(p)}
                        className={`min-w-7 h-7 px-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          currentPage === p
                            ? "bg-blue-600 text-white shadow-xs font-black"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {p}
                      </button>
                    ) : (
                      <span key={idx} className="px-1 text-xs text-slate-400 font-bold">
                        ...
                      </span>
                    )
                  )
                ) : (
                  <span className="min-w-7 h-7 px-2 rounded-lg text-xs font-black bg-blue-600 text-white shadow-xs flex items-center justify-center">
                    {currentPage}
                  </span>
                )}

                {/* Next Page */}
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={!hasMore}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                {/* Last Page (only when totalPages is known) */}
                {totalPages !== null && (
                  <button
                    onClick={() => handlePageChange(totalPages)}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title="Son Sayfa"
                  >
                    <ChevronsRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Product Modal (beyindeposu ProductFormModal) */}
      <ProductFormModal
        open={addProductModalOpen}
        onOpenChange={(nextOpen) => {
          setAddProductModalOpen(nextOpen);
          if (!nextOpen) {
            setEditingProduct(null);
            setModalPrefill(null);
          }
        }}
        product={editingProduct}
        prefillData={modalPrefill}
        categories={categories}
        brands={brands}
      />

      {/* ── Floating Hover Preview ── */}
      {hoverPreview && (
        <div
          style={{
            position: "fixed",
            left: hoverPreview.x + 24,
            top: hoverPreview.y - 180,
            zIndex: 9998,
            pointerEvents: "none",
          }}
          className="w-80 h-80 rounded-2xl border-2 border-white/20 bg-slate-900 shadow-2xl overflow-hidden flex items-center justify-center p-3 ring-1 ring-black/30"
        >
          <img
            src={hoverPreview.src}
            alt="Önizleme"
            className="max-w-full max-h-full object-contain"
            draggable={false}
          />
        </div>
      )}

      {/* ── Lightbox Gallery Modal ── */}

      {lightbox && (
        <div
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/90 backdrop-blur-sm"
          onClick={closeLightbox}
          onKeyDown={(e) => {
            if (e.key === "Escape") closeLightbox();
            if (e.key === "ArrowLeft") lightboxPrev();
            if (e.key === "ArrowRight") lightboxNext();
          }}
          role="dialog"
          aria-modal="true"
          tabIndex={-1}
        >
          {/* Close */}
          <button
            type="button"
            onClick={closeLightbox}
            className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Main image */}
          <div
            className="flex w-[min(94vw,1180px)] flex-col gap-4 lg:flex-row lg:items-stretch"
            onClick={(e) => e.stopPropagation()}
          >
          <div className="min-w-0 flex-1">
          <div
            className="relative flex h-[min(58vh,620px)] w-full items-center justify-center overflow-hidden rounded-2xl bg-black/35 shadow-2xl lg:h-[min(74vh,720px)]"
          >
            <img
              key={lightbox.index}
              src={lightbox.images[lightbox.index]}
              alt={`Görsel ${lightbox.index + 1}`}
              onClick={handleLightboxImageClick}
              onWheel={handleLightboxImageWheel}
              style={{
                transform: `scale(${lightboxZoom})`,
                transformOrigin: lightboxZoomOrigin,
              }}
              className={`max-h-full max-w-full object-contain select-none transition-transform duration-200 ${
                lightboxZoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in"
              }`}
              draggable={false}
            />

            {/* Prev / Next arrows */}
            {lightbox.images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); lightboxPrev(); }}
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors cursor-pointer"
                  aria-label="Önceki"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); lightboxNext(); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors cursor-pointer"
                  aria-label="Sonraki"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnail strip */}
          {lightbox.images.length > 1 && (
            <div
              className="flex items-center gap-2 mt-4 px-4 flex-wrap justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              {lightbox.images.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); resetLightboxZoom(); setLightbox((lb) => lb ? { ...lb, index: i } : null); }}
                  className={`relative w-14 h-14 rounded-lg border-2 overflow-hidden bg-white/10 flex-shrink-0 transition-all cursor-pointer ${
                    i === lightbox.index
                      ? "border-white scale-110 shadow-lg"
                      : "border-white/30 opacity-60 hover:opacity-100"
                  }`}
                >
                  <img src={img} alt={`Küçük resim ${i + 1}`} className="w-full h-full object-contain" draggable={false} />
                  {i === 0 && (
                    <span className="absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded text-[7px] font-black bg-amber-500 text-white shadow-xs leading-none">
                      KAPAK
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Counter */}
          <p className="mt-3 text-white/50 text-xs font-medium">
            {lightbox.index + 1} / {lightbox.images.length} · Görsele tıkla: {lightboxZoom > 1 ? "uzaklaş" : "yakınlaş"}
          </p>
          </div>

          {lightbox.product && (
            <aside className="w-full rounded-2xl border border-white/15 bg-slate-950/95 p-4 shadow-xl lg:w-80 lg:flex-none">
              <div className="border-b border-white/10 pb-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">Ürün önizleme</p>
                <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-white" title={lightbox.product.title}>
                  {lightbox.product.title}
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-white/5 px-2.5 py-2 text-white/55">
                    <span className="block text-white/40">Mevcut OEM</span>
                    <span className="mt-0.5 block truncate font-mono font-semibold text-white">{lightbox.product.oemNumber}</span>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-2 text-white/55">
                    <span className="block text-white/40">Raf kodu</span>
                    <span className="mt-0.5 block truncate font-mono font-semibold text-white">{lightbox.product.shelfCode || "—"}</span>
                  </div>
                </div>

                {/* Hızlı Kapak Görseli Seçimi */}
                {lightbox.images.length > 1 && (
                  <div className="mt-3 pt-3 border-t border-white/10">
                    {lightbox.index === 0 ? (
                      <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold">
                        <Star className="w-3.5 h-3.5 fill-current text-amber-400 shrink-0" />
                        <span>Ana Kapak Görseli</span>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSetLightboxCover}
                        disabled={savingLightboxOem || generatingLightboxOem}
                        className="h-8.5 w-full bg-amber-600 text-xs font-bold text-white hover:bg-amber-500 cursor-pointer shadow-md"
                        title="Bu görseli ürünün 1. (ana kapak) görseli yapar"
                      >
                        <Star className="mr-1.5 h-3.5 w-3.5 fill-current" />
                        Bu Görseli Kapak Yap
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveLightboxOem} className="pt-4">
                <label className="text-xs font-semibold text-white">Yeni OEM numarası</label>
                <Input
                  value={lightboxOemNumber}
                  onChange={(e) => {
                    setLightboxOemNumber(e.target.value);
                    setLightboxOemStatus("");
                  }}
                  placeholder="OEM numarası"
                  aria-label="Yeni OEM numarası"
                  className="mt-2 h-10 border-white/15 bg-white text-xs font-mono text-slate-900"
                  autoFocus
                />
                <p className="mt-2 text-[11px] leading-4 text-white/50">
                  Üret seçeneği tam düzenleme formunda bir taslak açar; görseller ve raf kodu korunur. Kaydetmediğiniz sürece ürün değişmez.
                </p>
                <div className="mt-4 grid gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleGenerateLightboxOem}
                    disabled={savingLightboxOem || generatingLightboxOem}
                    className="h-10 w-full bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    {generatingLightboxOem ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Cpu className="mr-1.5 h-3.5 w-3.5" />}
                    Yeni OEM ile Üret
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingLightboxOem || generatingLightboxOem}
                    className="h-10 w-full bg-blue-600 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
                  >
                    {savingLightboxOem ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
                    Yalnız OEM&apos;i Kaydet
                  </Button>
                </div>
                {lightboxOemStatus === "saved" && (
                  <p className="mt-3 text-[11px] font-medium text-emerald-300">OEM numarası kaydedildi.</p>
                )}
                {lightboxOemStatus === "error" && (
                  <p className="mt-3 text-[11px] font-medium text-red-300">OEM numarası boş bırakılamaz veya işlem tamamlanamadı.</p>
                )}
              </form>
            </aside>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
