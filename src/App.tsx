import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import html2canvas from 'html2canvas';
import { barcodeSvg } from './barcode.mjs';
import {
  Archive,
  Box,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileDown,
  FileText,
  Grid2X2,
  HelpCircle,
  LayoutTemplate,
  MoreHorizontal,
  PackageOpen,
  Palette,
  Plus,
  Printer,
  Search,
  Save,
  Settings,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';

type Product = {
  id: number;
  code: string;
  sourceCode?: string;
  country?: string;
  sku: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  priceGroup?: string;
  pricePerKg?: string;
  net: string;
  bestBefore: string;
  ingredients: string;
  allergy: string;
  servingSizeG: number | '';
  energyKj: number | string;
  proteinG: number | string;
  totalFatG: number | string;
  saturatedFatG: number | string;
  carbsG: number | string;
  sugarsG: number | string;
  sodiumMg: number | string;
  showNetBb: boolean;
};

const defaultNutrition = {
  servingSizeG: 30,
  energyKj: 1960,
  proteinG: 21.1,
  totalFatG: 42.4,
  saturatedFatG: 3.8,
  carbsG: 18.7,
  sugarsG: 5.2,
  sodiumMg: 124,
};

const initialProducts: Product[] = [
  {
    id: 4,
    code: '0032',
    sku: 'DRN-SWE-0032',
    barcode: '9345678901265',
    name: 'Milk Bottles',
    brand: 'Dr. Nuts & Sweets',
    category: 'Lolly',
    net: '12 pc',
    bestBefore: '12/10/2026',
    ingredients:
      'Sugar, Wheat flour, Glucose syrup, Water, Humectant (420), Acid (330,331), Sun flower oil, Flavours, Natural Colours (120, 150c), Salt, Glazing agent (903), Emulsifier (471).',
    allergy: 'Contains Wheat, Gluten.\nMay contain trace of Nuts, Soy.',
    showNetBb: true,
    ...defaultNutrition,
  },
  {
    id: 1,
    code: '0001',
    sku: 'DRN-NUT-0001',
    barcode: '9345678901234',
    name: 'Roasted Almonds',
    brand: 'Dr. Nuts & Sweets',
    category: 'Nuts',
    net: '250 g',
    bestBefore: '18/06/2026',
    ingredients: 'Australian almonds, sea salt, sunflower oil.',
    allergy: 'Contains tree nuts. May contain peanuts.',
    showNetBb: true,
    ...defaultNutrition,
  },
  {
    id: 2,
    code: '0014',
    sku: 'DRN-SWE-0014',
    barcode: '9345678901241',
    name: 'Dark Chocolate Bites',
    brand: 'Dr. Nuts & Sweets',
    category: 'Chocolate',
    net: '12 pc',
    bestBefore: '04/09/2026',
    ingredients: 'Cocoa mass, sugar, cocoa butter, vanilla.',
    allergy: 'May contain milk, soy and tree nuts.',
    showNetBb: true,
    ...defaultNutrition,
  },
  {
    id: 3,
    code: '0023',
    sku: 'DRN-NUT-0023',
    barcode: '9345678901258',
    name: 'Honey Cashews',
    brand: 'Dr. Nuts & Sweets',
    category: 'Nuts',
    net: '180 g',
    bestBefore: '22/07/2026',
    ingredients: 'Cashews, honey, cane sugar, sea salt.',
    allergy: 'Contains cashews.',
    showNetBb: true,
    ...defaultNutrition,
  },
];

type LabelTemplate = string;
type View = 'editor' | 'products' | 'templates' | 'history';
const viewPaths: Record<View, string> = {
  editor: '/',
  products: '/products',
  templates: '/templates',
  history: '/history',
};

function viewFromPath(pathname: string): View {
  const path = pathname.replace(/\/+$/, '') || '/';
  return (Object.keys(viewPaths) as View[]).find((view) => viewPaths[view] === path) ?? 'editor';
}
type TemplateSource = { html: string; css: string };
type TemplateDefinition = {
  id: LabelTemplate;
  name: string;
  description: string;
  width: number;
  height: number;
  base: 'nutrition' | 'compact';
};

type ExportRecord = {
  id: number;
  fileName: string;
  mode: 'Separate PDFs' | 'Combined PDF';
  productCount: number;
  templateName: string;
  createdAt: string;
  size: number;
};

const initialExportHistory: ExportRecord[] = [
  {
    id: 1,
    fileName: 'Milk Bottles_20260318.pdf',
    mode: 'Combined PDF',
    productCount: 1,
    templateName: 'Compact',
    createdAt: '18/03/2026, 10:24',
    size: 84211,
  },
  {
    id: 2,
    fileName: 'labels_20260317.zip',
    mode: 'Separate PDFs',
    productCount: 3,
    templateName: 'Nutrition',
    createdAt: '17/03/2026, 16:42',
    size: 264903,
  },
];

const defaultCategories = ['Nuts', 'Lolly', 'Chocolate', 'Licorice', 'Glace´ Fruits'];

function skuSegment(value: string, fallback: string) {
  const cleaned = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (cleaned || fallback).slice(0, 3).padEnd(3, 'X');
}

function withGeneratedSkus(products: Product[]) {
  const bases = products.map((product) => {
    const brand = skuSegment(product.brand, 'BRD');
    const category = skuSegment(product.category, 'GEN');
    const code = /^\d{4}$/.test(product.code) ? product.code : `P${String(product.id).slice(-3)}`;
    return `${brand}-${category}-${code}`;
  });
  return products.map((product, index) => {
    const duplicateBase = bases.filter((base) => base === bases[index]).length > 1;
    return {
      ...product,
      sku: duplicateBase ? `${bases[index]}-${String(product.id).slice(-4)}` : bases[index],
    };
  });
}

const initialTemplates: TemplateDefinition[] = [
  { id: 'nutrition', name: 'Nutrition', description: 'Full product label', width: 40, height: 70, base: 'nutrition' },
  { id: 'compact', name: 'Compact', description: 'Ingredients label', width: 40, height: 30, base: 'compact' },
];

const templateDefaults: Record<string, TemplateSource> = {
  nutrition: {
    html: `<div class="editable-label nutrition-label">
  <header class="title">{{name}}</header>
  <img class="rule" src="/assets/71998.svg" alt="">
  <section class="ingredients">
    <h3>Ingredients</h3>
    <p>{{ingredients}}</p>
    <strong>{{allergy}}</strong>
  </section>
  <section class="nutrition">
    <img class="rule" src="/assets/71998.svg" alt="">
    <div class="nutrition-heading"><strong>Nutrition Information</strong><span>Per 100g</span><span>Per serve ({{servingSizeG}} g)</span></div>
    <div class="nutrition-table">
      <span>Energy</span><span>{{energy100}}</span><span>{{energyServing}}</span>
      <span>Protein</span><span>{{protein100}}</span><span>{{proteinServing}}</span>
      <span>Total Fat</span><span>{{totalFat100}}</span><span>{{totalFatServing}}</span>
      <span class="indent">-Saturated</span><span>{{saturatedFat100}}</span><span>{{saturatedFatServing}}</span>
      <span>Carbohydrates</span><span>{{carbs100}}</span><span>{{carbsServing}}</span>
      <span class="indent">-Sugars</span><span>{{sugars100}}</span><span>{{sugarsServing}}</span>
      <span>Sodium</span><span>{{sodium100}}</span><span>{{sodiumServing}}</span>
    </div>
    <p class="supplier">Dr. Nuts&amp;Sweets, www.drnuts.com.au</p>
    <div class="meta" data-net-bb style="display:{{netBbDisplay}}"><b>Net:</b><span>{{net}}</span><b>BB:</b><span>{{bestBefore}}</span></div>
    <div class="template-barcode" style="display:{{barcodeDisplay}}">{{barcodeSvg}}<span>{{barcode}}</span></div>
  </section>
</div>`,
    css: `.editable-label {
  width: 100%; height: 100%; box-sizing: border-box;
  background: white; color: black;
  font-family: "Inter:Regular", Inter, sans-serif;
}
.nutrition-label { padding: 3px 7px 13px; display: flex; flex-direction: column; }
.nutrition-label .title {
  height: 46px; display: flex; align-items: center; justify-content: center;
  font-family: "Inter:Bold", Inter, sans-serif; font-size: 22px;
  font-weight: 700; line-height: 24px; text-align: center;
}
.nutrition-label .rule { display: block; width: 100%; height: 2px; object-fit: fill; }
.nutrition-label .ingredients { min-height: 224px; flex: 1; padding-top: 4px; }
.nutrition-label .ingredients h3 {
  margin: 0 0 3px; font-family: "Inter:Semi Bold", Inter, sans-serif;
  font-size: 16px; line-height: 1.1; font-weight: 600;
}
.nutrition-label .ingredients p,
.nutrition-label .ingredients strong { display: block; margin: 0 0 2px; font-size: 12.5px; line-height: 1.28; }
.nutrition-label .ingredients strong { font-family: "Inter:Bold", Inter, sans-serif; font-weight: 700; }
.nutrition-label .nutrition { flex-shrink: 0; }
.nutrition-heading { padding: 4px 2px 3px; display: grid; grid-template-columns: 1fr auto auto; align-items: baseline; gap: 8px; }
.nutrition-heading strong { justify-self: start; font-family: "Inter:Semi Bold", Inter, sans-serif; font-size: 13.5px; font-weight: 600; text-align: left; }
.nutrition-heading span { font-size: 8px; text-align: right; white-space: nowrap; }
.nutrition-table {
  border: 1.7px solid #000; border-radius: 2px; padding: 2px 6px;
  display: grid; grid-template-columns: 1fr auto auto; column-gap: 8px; font-size: 9px; line-height: 1.25;
}
.nutrition-table span:nth-child(3n + 1) { justify-self: start; text-align: left; }
.nutrition-table span:not(:nth-child(3n + 1)) { text-align: right; }
.nutrition-table .indent { padding-left: 5px; }
.nutrition-label .supplier { margin: 0; font-size: 10px; line-height: 16px; white-space: nowrap; }
.nutrition-label .meta {
  display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 3px;
  font-family: "Inter:Semi Bold", Inter, sans-serif; font-size: 11px; font-weight: 600;
}
.nutrition-label .meta span { padding-left: 2px; }
.template-barcode { margin-top: 4px; text-align: center; font-size: 6.5px; letter-spacing: 1.2px; }
.template-barcode .barcode-svg {
  display: block; width: 100%; max-width: 180px; height: 30px; margin: auto;
}`,
  },
  compact: {
    html: `<div class="editable-label compact-label-template">
  <header>{{name}}</header>
  <img class="rule" src="/assets/71998.svg" alt="">
  <p>Ingredients: {{ingredients}}</p>
  <strong>{{allergy}}</strong>
  <strong>Made in Australia.</strong>
  <div class="template-barcode" style="display:{{barcodeDisplay}}">{{barcodeSvg}}<span>{{barcode}}</span></div>
</div>`,
    css: `.editable-label {
  width: 100%; height: 100%; box-sizing: border-box;
  background: white; color: black;
  font-family: "Inter:Regular", Inter, sans-serif;
}
.compact-label-template { padding: 12px 10px; }
.compact-label-template header {
  margin: 0 0 11px; font-family: "Inter:Bold", Inter, sans-serif;
  font-size: 31px; line-height: 1.1; font-weight: 700; letter-spacing: -0.8px;
}
.compact-label-template .rule { display: block; width: 100%; height: 2px; margin-bottom: 6px; object-fit: fill; }
.compact-label-template p { margin: 0 0 3px; font-size: 16px; line-height: 1.18; }
.compact-label-template strong {
  display: block; font-family: "Inter:Bold", Inter, sans-serif;
  font-size: 16px; line-height: 1.2; font-weight: 700; white-space: pre-line;
}`,
  },
};

function LabelCard({
  product,
  showBarcode,
  customHtml,
  customCss,
}: {
  product: Product;
  showBarcode: boolean;
  customHtml: string;
  customCss: string;
}) {
  const perServe = (value: number | string) => {
    const match = String(value).match(/^(<)?\s*(\d+(?:\.\d+)?)$/);
    if (!product.servingSizeG || !match) return '—';
    return `${match[1] || ''}${(Number(match[2]) * product.servingSizeG / 100).toFixed(1)}`;
  };
  const nutrient = (value: number | string, unit: string) => value === '' ? '—' : `${value} ${unit}`;
  const templateValues: Record<string, string | number | boolean> = {
    ...product,
    energy100: nutrient(product.energyKj, 'kJ'),
    energyServing: `${perServe(product.energyKj)} kJ`,
    protein100: nutrient(product.proteinG, 'g'),
    proteinServing: `${perServe(product.proteinG)} g`,
    totalFat100: nutrient(product.totalFatG, 'g'),
    totalFatServing: `${perServe(product.totalFatG)} g`,
    saturatedFat100: nutrient(product.saturatedFatG, 'g'),
    saturatedFatServing: `${perServe(product.saturatedFatG)} g`,
    carbs100: nutrient(product.carbsG, 'g'),
    carbsServing: `${perServe(product.carbsG)} g`,
    sugars100: nutrient(product.sugarsG, 'g'),
    sugarsServing: `${perServe(product.sugarsG)} g`,
    sodium100: nutrient(product.sodiumMg, 'mg'),
    sodiumServing: `${perServe(product.sodiumMg)} mg`,
    netBbDisplay: product.showNetBb ? 'grid' : 'none',
  };
  const barcode = barcodeSvg(product.barcode);
  const html = Object.entries(templateValues)
    .reduce(
      (output, [key, value]) => output.replaceAll(`{{${key}}}`, String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')),
      customHtml,
    )
    .replaceAll('{{barcodeDisplay}}', showBarcode && barcode ? 'block' : 'none')
    .replaceAll('{{barcodeSvg}}', barcode)
    .replace(/(<div\b[^>]*class=["'][^"']*\btemplate-barcode\b[^"']*["'][^>]*>)\s*<i><\/i>/gi, `$1${barcode}`);
  return (
    <div className={`label-paper custom-render ${product.showNetBb ? '' : 'hide-net-bb'} ${product.servingSizeG ? '' : 'hide-serving'}`}>
      <style>{customCss}</style>
      {!product.showNetBb && <style>{`.hide-net-bb .meta, .hide-net-bb .label-meta, .hide-net-bb [data-net-bb] { display: none !important; }`}</style>}
      {!product.servingSizeG && <style>{`.hide-serving .nutrition-heading { grid-template-columns: 1fr auto; } .hide-serving .nutrition-heading span:last-child { display:none; } .hide-serving .nutrition-table { grid-template-columns: 1fr auto; } .hide-serving .nutrition-table span:nth-child(3n) { display:none; }`}</style>}
      <div className="custom-render-inner" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function ProductPicker({
  products,
  activeId,
  onSelect,
  compact = false,
}: {
  products: Product[];
  activeId: number;
  onSelect: (id: number) => void;
  compact?: boolean;
}) {
  const activeProduct = products.find((product) => product.id === activeId);
  const [query, setQuery] = useState(activeProduct?.name ?? '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setQuery(activeProduct?.name ?? '');
  }, [activeId, activeProduct?.name]);

  const results = products.filter((product) =>
    `${product.name} ${product.code} ${product.sku}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className={`product-picker ${compact ? 'compact' : ''}`}>
      <div className="product-picker-input">
        <Search size={compact ? 13 : 15} />
        <input
          value={query}
          placeholder="Search name, code or SKU"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        />
        <ChevronDown size={14} />
      </div>
      {open && (
        <div className="product-picker-menu">
          {results.map((product) => (
            <button
              key={product.id}
              className={product.id === activeId ? 'active' : ''}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onSelect(product.id);
                setQuery(product.name);
                setOpen(false);
              }}
            >
              <span><b>{product.name}</b><small>{product.code} · {product.sku || 'No SKU'}</small></span>
              {product.id === activeId && <Check size={13} />}
            </button>
          ))}
          {!results.length && <p>No products found</p>}
        </div>
      )}
    </div>
  );
}

function escapeCsv(value: unknown) {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) { row.push(field); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field); if (row.some(Boolean)) rows.push(row); row = []; field = '';
    } else field += char;
  }
  if (quoted) throw new Error('Unclosed quoted field in CSV');
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function localApi(path: string, body?: unknown) {
  const response = await fetch(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
  return result;
}

function Workspace({ initialDatabaseProducts, initialRevision, onLogout }: { initialDatabaseProducts: Product[]; initialRevision: number; onLogout: () => void }) {
  const [products, setProducts] = useState<Product[]>(() => withGeneratedSkus(initialDatabaseProducts));
  const savedProducts = useRef<Map<number, string>>(new Map(initialDatabaseProducts.map((p) => [p.id, JSON.stringify(p)])));
  const revision = useRef(initialRevision);
  const latestProducts = useRef(products);
  const syncing = useRef(false);
  const saveImmediately = useRef(false);
  const [syncStatus, setSyncStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [syncError, setSyncError] = useState('');
  const [retrySync, setRetrySync] = useState(0);
  const [categories, setCategories] = useState<string[]>(() => {
    try {
      const stored = window.localStorage.getItem('labelio-categories');
      const existing: string[] = stored ? JSON.parse(stored) : defaultCategories;
      return [...new Set(existing.map((category) => ['Choc', 'Chocolate', 'Chocolates'].includes(category) ? 'Chocolates' : ['Nut', 'Nuts'].includes(category) ? 'Nuts' : category))];
    } catch {
      return [...new Set(defaultCategories.map((category) => category === 'Chocolate' ? 'Chocolates' : category))];
    }
  });
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>(() => products[0] ? [products[0].id] : []);
  const [activeId, setActiveId] = useState(() => products[0]?.id ?? 1);
  const [view, setViewState] = useState<View>(() => viewFromPath(window.location.pathname));
  const setView = (nextView: View) => {
    const path = viewPaths[nextView];
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    setViewState(nextView);
  };
  useEffect(() => {
    const onPopState = () => setViewState(viewFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [templates, setTemplates] = useState<TemplateDefinition[]>(() => {
    try {
      const stored = window.localStorage.getItem('labelio-templates');
      if (!stored) return initialTemplates;
      const parsed = JSON.parse(stored) as TemplateDefinition[];
      if (window.localStorage.getItem('labelio-template-size-version') !== '40x70-v1') {
        window.localStorage.setItem('labelio-template-size-version', '40x70-v1');
        return parsed.map((template) =>
          template.id === 'nutrition'
            ? { ...template, width: 40, height: 70 }
            : template.id === 'compact'
              ? { ...template, width: 40, height: 30 }
              : template,
        );
      }
      return parsed;
    } catch {
      return initialTemplates;
    }
  });
  const [labelTemplate, setLabelTemplate] = useState<LabelTemplate>('nutrition');
  const [batchTemplateId, setBatchTemplateId] = useState<LabelTemplate>(() => templates[0].id);
  const [labelWidth, setLabelWidth] = useState(40);
  const [labelHeight, setLabelHeight] = useState(70);
  const [zoom, setZoom] = useState(82);
  const [printing, setPrinting] = useState(false);
  const [pdfMode, setPdfMode] = useState<'separate' | 'combined'>('separate');
  const [showBarcode, setShowBarcode] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [exportHistory, setExportHistory] = useState<ExportRecord[]>(() => {
    try {
      const stored = window.localStorage.getItem('labelio-export-history');
      return stored ? JSON.parse(stored) : initialExportHistory;
    } catch {
      return initialExportHistory;
    }
  });
  const [templateSources, setTemplateSources] = useState<Record<string, TemplateSource>>(() => {
    try {
      const stored = window.localStorage.getItem('labelio-template-sources');
      return stored ? JSON.parse(stored) : templateDefaults;
    } catch {
      return templateDefaults;
    }
  });
  const [savedTemplates, setSavedTemplates] = useState<TemplateDefinition[]>(() => templates);
  const [savedTemplateSources, setSavedTemplateSources] = useState<Record<string, TemplateSource>>(
    () => templateSources,
  );
  const [templateSaveStatus, setTemplateSaveStatus] = useState<'idle' | 'saved'>('idle');
  const fileRef = useRef<HTMLInputElement>(null);

  const activeProduct = products.find((product) => product.id === activeId) ?? products[0];
  const currentTemplate = templates.find((template) => template.id === labelTemplate) ?? templates[0];
  const batchTemplate = templates.find((template) => template.id === batchTemplateId) ?? templates[0];
  const currentSource = templateSources[labelTemplate];
  const templatesHaveChanges =
    JSON.stringify(templates) !== JSON.stringify(savedTemplates) ||
    JSON.stringify(templateSources) !== JSON.stringify(savedTemplateSources);
  const filteredProducts = products.filter((product) =>
    (!categoryFilter || product.category === categoryFilter) &&
    `${product.name} ${product.code} ${product.sku} ${product.brand} ${product.category} ${product.priceGroup ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  );
  const normalizedName = activeProduct.name.trim().toLowerCase();
  const duplicateName = normalizedName.length > 0 && products.some(
    (product) => product.id !== activeId && product.name.trim().toLowerCase() === normalizedName,
  );
  const codeIsValid = /^\d{4}$/.test(activeProduct.code);
  const duplicateProductNames = new Set(
    products
      .map((product) => product.name.trim().toLowerCase())
      .filter((name, index, names) => name && names.indexOf(name) !== index),
  );

  useEffect(() => {
    latestProducts.current = products;
    setSyncStatus('saving');
    const delay = saveImmediately.current ? 0 : 800;
    saveImmediately.current = false;
    const timer = window.setTimeout(async () => {
      if (syncing.current) return;
      syncing.current = true;
      try {
        while (true) {
          const snapshot = latestProducts.current;
          const current = new Map(snapshot.map((p) => [p.id, JSON.stringify(p)]));
          const changed = snapshot.filter((p) => savedProducts.current.get(p.id) !== current.get(p.id));
          const removed = [...savedProducts.current.keys()].filter((id) => !current.has(id));
          if (changed.length || removed.length) {
            const result = await localApi('/api/products/sync', { changed, removed, revision: revision.current });
            revision.current = result.revision;
          }
          savedProducts.current = current;
          if (snapshot === latestProducts.current) break;
        }
        setSyncStatus('saved');
      } catch (error) {
        console.error('Product sync failed', error);
        setSyncError(error instanceof Error ? error.message : '未知错误');
        setSyncStatus('error');
      } finally { syncing.current = false; }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [products, retrySync]);
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (syncStatus !== 'saved') event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [syncStatus]);

  useEffect(() => {
    window.localStorage.setItem('labelio-categories', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    const missing = products
      .map((product) => product.category)
      .filter((category) => category && !categories.includes(category));
    if (missing.length) setCategories((current) => [...current, ...new Set(missing)]);
  }, [products, categories]);

  useEffect(() => {
    window.localStorage.setItem('labelio-export-history', JSON.stringify(exportHistory));
  }, [exportHistory]);

  useEffect(() => {
    const alignNutritionLabels = (sources: Record<string, TemplateSource>) =>
      Object.fromEntries(
        Object.entries(sources).map(([id, source]) => {
          const html =
            source.html.includes('class="meta"') && !source.html.includes('{{netBbDisplay}}')
              ? source.html.replace('class="meta"', 'class="meta" data-net-bb style="display:{{netBbDisplay}}"')
              : source.html;
          const css =
            source.css.includes('.nutrition-table') && !source.css.includes('nth-child(3n + 1)')
              ? `${source.css}\n.nutrition-table span:nth-child(3n + 1) { justify-self: start; text-align: left; }`
              : source.css;
          return [id, { ...source, html, css }];
        }),
      );
    setTemplateSources((current) => alignNutritionLabels(current));
    setSavedTemplateSources((current) => alignNutritionLabels(current));
  }, []);

  const updateProduct = (key: keyof Product, value: Product[keyof Product]) => {
    setProducts((current) =>
      withGeneratedSkus(
        current.map((product) => (product.id === activeId ? { ...product, [key]: value } : product)),
      ),
    );
  };

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name || categories.some((category) => category.toLowerCase() === name.toLowerCase())) return;
    setCategories((current) => [...current, name]);
    setNewCategory('');
  };

  const renameCategory = (previousName: string, nextName: string) => {
    setCategoryFilter((current) => current === previousName ? nextName : current);
    setCategories((current) => current.map((category) => category === previousName ? nextName : category));
    setProducts((current) =>
      withGeneratedSkus(
        current.map((product) => product.category === previousName ? { ...product, category: nextName } : product),
      ),
    );
  };

  const deleteCategory = (categoryName: string) => {
    if (categories.length <= 1) return;
    setCategoryFilter((current) => current === categoryName ? '' : current);
    const fallback = categories.find((category) => category !== categoryName) ?? '';
    setCategories((current) => current.filter((category) => category !== categoryName));
    setProducts((current) =>
      withGeneratedSkus(
        current.map((product) => product.category === categoryName ? { ...product, category: fallback } : product),
      ),
    );
  };

  const updateTemplateSource = (key: keyof TemplateSource, value: string) => {
    setTemplateSources((current) => ({
      ...current,
      [labelTemplate]: { ...current[labelTemplate], [key]: value },
    }));
  };

  const selectTemplate = (template: LabelTemplate) => {
    setLabelTemplate(template);
    const selected = templates.find((item) => item.id === template);
    if (selected) {
      setLabelWidth(selected.width);
      setLabelHeight(selected.height);
    }
  };

  const updateTemplateDefinition = (updates: Partial<TemplateDefinition>) => {
    setTemplates((current) =>
      current.map((template) => template.id === labelTemplate ? { ...template, ...updates } : template),
    );
  };

  const addTemplate = () => {
    const id = `template-${Date.now()}`;
    const template: TemplateDefinition = {
      id,
      name: 'Untitled template',
      description: 'Custom label',
      width: 40,
      height: 70,
      base: 'nutrition',
    };
    setTemplates((current) => [...current, template]);
    setTemplateSources((current) => ({ ...current, [id]: { ...templateDefaults.nutrition } }));
    setLabelTemplate(id);
    setLabelWidth(template.width);
    setLabelHeight(template.height);
  };

  const duplicateTemplate = () => {
    const id = `template-${Date.now()}`;
    const copy: TemplateDefinition = {
      ...currentTemplate,
      id,
      name: `${currentTemplate.name} copy`,
    };
    setTemplates((current) => [...current, copy]);
    setTemplateSources((current) => ({ ...current, [id]: { ...currentSource } }));
    setLabelTemplate(id);
  };

  const deleteTemplate = () => {
    if (templates.length <= 1) return;
    const remaining = templates.filter((template) => template.id !== labelTemplate);
    const next = remaining[0];
    setTemplates(remaining);
    setTemplateSources((current) => {
      const nextSources = { ...current };
      delete nextSources[labelTemplate];
      return nextSources;
    });
    setLabelTemplate(next.id);
    setLabelWidth(next.width);
    setLabelHeight(next.height);
  };

  const saveTemplates = () => {
    window.localStorage.setItem('labelio-templates', JSON.stringify(templates));
    window.localStorage.setItem('labelio-template-sources', JSON.stringify(templateSources));
    setSavedTemplates(structuredClone(templates));
    setSavedTemplateSources(structuredClone(templateSources));
    setTemplateSaveStatus('saved');
    window.setTimeout(() => setTemplateSaveStatus('idle'), 1800);
  };

  const undoTemplateChanges = () => {
    const restoredTemplates = structuredClone(savedTemplates);
    const restoredSources = structuredClone(savedTemplateSources);
    const restoredCurrent =
      restoredTemplates.find((template) => template.id === labelTemplate) ?? restoredTemplates[0];
    setTemplates(restoredTemplates);
    setTemplateSources(restoredSources);
    setLabelTemplate(restoredCurrent.id);
    setLabelWidth(restoredCurrent.width);
    setLabelHeight(restoredCurrent.height);
    setTemplateSaveStatus('idle');
  };

  const downloadFile = (content: BlobPart, fileName: string, type: string) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const exportCsv = () => {
    const headers: (keyof Product)[] = ['code', 'sourceCode', 'country', 'sku', 'barcode', 'name', 'brand', 'category', 'priceGroup', 'pricePerKg', 'net', 'bestBefore', 'showNetBb', 'ingredients', 'allergy', 'servingSizeG', 'energyKj', 'proteinG', 'totalFatG', 'saturatedFatG', 'carbsG', 'sugarsG', 'sodiumMg'];
    const csv = [headers.join(','), ...products.map((product) => headers.map((key) => escapeCsv(product[key])).join(','))].join('\n');
    downloadFile(csv, 'label-products.csv', 'text/csv;charset=utf-8');
  };

  const importCsv = async (file?: File) => {
    if (!file) return;
    const rows = parseCsv(await file.text());
    const headers = rows.shift()?.map((item) => item.trim()) ?? [];
    const parsed = rows.map((row, index) => {
      const data = Object.fromEntries(headers.map((header, i) => [header, row[i] ?? '']));
      return {
        id: Date.now() + index,
        code: (data.code || '').replace(/\D/g, '').slice(0, 4),
        sourceCode: data.sourceCode || '',
        country: data.country || '',
        sku: '',
        barcode: data.barcode || '',
        name: data.name || 'Untitled product',
        brand: data.brand || '',
        category: data.category || 'Uncategorised',
        priceGroup: data.priceGroup || '',
        pricePerKg: data.pricePerKg || '',
        net: data.net || '',
        bestBefore: data.bestBefore || '',
        ingredients: data.ingredients || '',
        allergy: data.allergy || '',
        showNetBb: !['false', '0', 'no'].includes(String(data.showNetBb || 'true').toLowerCase()),
        servingSizeG: data.servingSizeG ? Number(data.servingSizeG) : '' as const,
        energyKj: data.energyKj || '',
        proteinG: data.proteinG || '',
        totalFatG: data.totalFatG || '',
        saturatedFatG: data.saturatedFatG || '',
        carbsG: data.carbsG || '',
        sugarsG: data.sugarsG || '',
        sodiumMg: data.sodiumMg || '',
      };
    });
    if (parsed.length) {
      const productsWithSkus = withGeneratedSkus(parsed);
      setProducts(productsWithSkus);
      setActiveId(productsWithSkus[0].id);
      setSelectedIds([productsWithSkus[0].id]);
    }
  };

  const renderLabelCanvas = async (product: Product, template = currentTemplate, source = currentSource, widthMm = labelWidth, heightMm = labelHeight) => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1;';
      document.body.appendChild(host);
      const root = createRoot(host);
      try {
          const width = template.base === 'compact' ? Math.min(460, window.innerWidth * 0.7) : 280;
          const height = template.base === 'compact' ? width * heightMm / widthMm : Math.min(560, Math.max(390, width * heightMm / widthMm));
          flushSync(() => root.render(<div style={{ width, height }}><LabelCard product={product} showBarcode={showBarcode} customHtml={source.html} customCss={source.css} /></div>));
          await document.fonts.ready;
          await Promise.all(Array.from(host.querySelectorAll('img')).map((img) => img.decode().catch(() => {})));
          await Promise.all(Array.from(host.querySelectorAll('img')).map(async (img) => {
            if (new URL(img.src).origin !== window.location.origin) return;
            try {
              const response = await fetch(img.src);
              const blob = await response.blob();
              const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
              });
              img.src = dataUrl;
              await img.decode();
            } catch { /* Leave the original image in place if it cannot be inlined. */ }
          }));
          const element = host.firstElementChild as HTMLElement;
          const bounds = element.getBoundingClientRect();
          return await html2canvas(element, { x: -bounds.left - window.scrollX, y: -bounds.top - window.scrollY, scale: Math.max(2, widthMm * 300 / 25.4 / width), backgroundColor: '#fff', foreignObjectRendering: true });
      } finally {
        root.unmount();
        host.remove();
      }
  };

  const exportPdf = async (
    mode: 'combined' | 'separate' = 'combined',
    scope: 'selected' | 'active' = 'selected',
  ) => {
    const targets = products.filter((product) => selectedIds.includes(product.id));
    const list = scope === 'active' ? [activeProduct] : targets.length ? targets : [activeProduct];
    const createPdf = async (pdfProducts: Product[]) => {
      const pdf = new jsPDF({ unit: 'mm', format: [labelWidth, labelHeight], orientation: labelWidth > labelHeight ? 'landscape' : 'portrait' });
      for (const [index, product] of pdfProducts.entries()) {
          const canvas = await renderLabelCanvas(product);
          if (index) pdf.addPage([labelWidth, labelHeight], labelWidth > labelHeight ? 'landscape' : 'portrait');
          pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, labelWidth, labelHeight);
      }
      return pdf;
    };
    const exportDate = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).replaceAll('-', '');
    const safeName = (names: string[]) =>
      names.filter(Boolean).join('_').replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-') || 'labels';
    const recordExport = (
      fileName: string,
      modeName: ExportRecord['mode'],
      productCount: number,
      size: number,
    ) => {
      const createdAt = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
      setExportHistory((current) => [{
        id: Date.now(),
        fileName,
        mode: modeName,
        productCount,
        templateName: currentTemplate.name,
        createdAt,
        size,
      }, ...current]);
    };

    if (mode === 'separate') {
      const zip = new JSZip();
      for (const product of list) {
        const fileName = `${safeName([product.name.trim()])}_${exportDate}.pdf`;
        zip.file(fileName, (await createPdf([product])).output('arraybuffer'));
      }
      const archive = await zip.generateAsync({ type: 'blob' });
      const fileName = `labels_${exportDate}.zip`;
      downloadFile(archive, fileName, 'application/zip');
      recordExport(fileName, 'Separate PDFs', list.length, archive.size);
      return;
    }
    const fileName = `${safeName(list.map((product) => product.name.trim()))}_${exportDate}.pdf`;
    const pdf = await createPdf(list);
    const pdfSize = pdf.output('blob').size;
    pdf.save(fileName);
    recordExport(fileName, 'Combined PDF', list.length, pdfSize);
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const printLabels = async (printProducts: Product[], template = currentTemplate, source = currentSource, widthMm = labelWidth, heightMm = labelHeight) => {
    if (printing || printProducts.length === 0) return;
    setPrinting(true);
    let frame: HTMLIFrameElement | undefined;
    try {
      const images: string[] = [];
      for (const product of printProducts) images.push((await renderLabelCanvas(product, template, source, widthMm, heightMm)).toDataURL('image/png'));
      frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;';
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      const target = frame.contentWindow;
      if (!doc || !target) { frame.remove(); throw new Error('无法打开打印页面'); }
      doc.title = 'Label Studio - Dr Nuts';
      const style = doc.createElement('style');
      style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; } html, body { width: ${widthMm}mm; margin: 0; padding: 0; } img { display: block; width: ${widthMm}mm; height: ${heightMm}mm; break-after: page; page-break-after: always; } img:last-child { break-after: auto; page-break-after: auto; }`;
      doc.head.appendChild(style);
      for (const [index, source] of images.entries()) {
        const image = doc.createElement('img');
        image.alt = printProducts[index].name;
        image.src = source;
        doc.body.appendChild(image);
        await image.decode();
      }
      const printFrame = frame;
      target.addEventListener('afterprint', () => printFrame.remove(), { once: true });
      target.focus();
      target.print();
    } catch (error) {
      frame?.remove();
      console.error('Print failed', error);
      window.alert('无法生成打印页面，请重试或下载 PDF 打印。');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="app-shell">
      <div className="database-status" role="status">{syncStatus === 'saved' ? '产品已保存到本地数据库' : syncStatus === 'saving' ? '正在保存产品…' : <span>保存失败：{syncError}。数据仍在当前页面。<button onClick={() => setRetrySync((value) => value + 1)}>重试</button></span>} <button disabled={syncStatus !== 'saved'} onClick={onLogout}>退出登录</button></div>
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><LayoutTemplate size={18} /></div><span>Labelio</span></div>
        <nav>
          <button className={view === 'editor' ? 'active' : ''} onClick={() => setView('editor')}><Palette size={18} />Label studio</button>
          <button className={view === 'products' ? 'active' : ''} onClick={() => setView('products')}><PackageOpen size={18} />Products <span className="nav-count">{products.length}</span></button>
          <button className={view === 'templates' ? 'active' : ''} onClick={() => setView('templates')}><LayoutTemplate size={18} />Templates</button>
          <button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}><Archive size={18} />Export history</button>
        </nav>
        <div className="sidebar-bottom">
          <nav><button><HelpCircle size={18} />Help center</button><button><Settings size={18} />Settings</button></nav>
          <div className="account"><div className="avatar">LN</div><div><strong>Linda Nguyen</strong><span>Workspace admin</span></div><MoreHorizontal size={17} /></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div><p className="eyebrow">LABEL WORKSPACE</p><h1>{view === 'editor' ? 'Label studio' : view === 'templates' ? 'Templates' : view === 'history' ? 'Export history' : 'Products'}</h1></div>
          {view !== 'templates' && view !== 'history' && <div className="top-actions">
            <input ref={fileRef} type="file" accept=".csv" hidden onChange={(event) => importCsv(event.target.files?.[0])} />
            {view === 'products' && <><button className="button secondary" onClick={() => fileRef.current?.click()}><Upload size={16} />Import CSV</button><button className="button secondary" onClick={exportCsv}><Download size={16} />Export CSV</button></>}
            {view === 'editor' && <><button className="button primary" onClick={() => { saveImmediately.current = true; setRetrySync((value) => value + 1); }}><Save size={16} />Save product</button><button className="button secondary printer-button" disabled={printing} onClick={() => void printLabels([activeProduct])}><Printer size={16} />{printing ? 'Preparing…' : 'Print'}</button></>}
          </div>}
        </header>

        {view === 'editor' ? (
          <div className="studio">
            <section className="inspector">
              <div className="template-section">
                <div className="section-title"><span>Label template</span><small>{templates.length} templates</small></div>
                <div className="template-options">
                  {templates.map((template) => (
                    <button key={template.id} className={labelTemplate === template.id ? 'active' : ''} onClick={() => selectTemplate(template.id)}>
                      <span className={`template-thumb ${template.base === 'compact' ? 'wide' : 'tall'}`}><i /><i /><i /></span>
                      <span><b>{template.name}</b><small>{template.description}</small></span>
                      {labelTemplate === template.id && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="studio-product-picker">
                <label className="field"><span>Previewing product</span><ProductPicker products={products} activeId={activeId} onSelect={setActiveId} /></label>
              </div>
              <div className="panel-scroll studio-fields">
                  <div className="panel-section">
                    <div className="section-title"><span>Product data</span><button onClick={() => setView('products')}>Manage</button></div>
                    <label className={`field ${duplicateName ? 'has-error' : ''}`}>
                      <span>Product name</span>
                      <input value={activeProduct.name} onChange={(e) => updateProduct('name', e.target.value)} />
                      {duplicateName && <small className="field-error">A product with this name already exists.</small>}
                    </label>
                    <div className="field-row">
                      <label className={`field ${!codeIsValid ? 'has-error' : ''}`}>
                        <span>Register Code</span>
                        <input inputMode="numeric" maxLength={4} value={activeProduct.code} onChange={(e) => updateProduct('code', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="0000" />
                        {!codeIsValid && <small className="field-error">Enter exactly 4 digits.</small>}
                      </label>
                      <label className="field"><span>SKU · Auto-generated</span><input className="readonly-input" value={activeProduct.sku} readOnly /></label>
                    </div>
                    <label className="field"><span>Barcode</span><input value={activeProduct.barcode} onChange={(e) => updateProduct('barcode', e.target.value)} />{activeProduct.barcode && !barcodeSvg(activeProduct.barcode) && <small>Code 128 supports English letters, numbers and common punctuation.</small>}</label>
                    <label className="field"><span>Country</span><input value={activeProduct.country ?? ''} onChange={(e) => updateProduct('country', e.target.value)} placeholder="Country of origin" /></label>
                    <label className="field"><span>Brand</span><input value={activeProduct.brand} onChange={(e) => updateProduct('brand', e.target.value)} placeholder="Product brand" /></label>
                    <div className="field-row"><label className="field"><span>Price Group</span><input value={activeProduct.priceGroup ?? ''} onChange={(e) => updateProduct('priceGroup', e.target.value)} /></label><label className="field"><span>Price / kg</span><input inputMode="decimal" value={activeProduct.pricePerKg ?? ''} onChange={(e) => updateProduct('pricePerKg', e.target.value)} /></label></div>
                    <div className="field-row">
                      <label className="field">
                        <span className="field-label-action">Category <button type="button" onClick={() => setShowCategoryManager((current) => !current)}>{showCategoryManager ? 'Close' : 'Manage'}</button></span>
                        <div className="select-wrap"><select value={activeProduct.category} onChange={(e) => updateProduct('category', e.target.value)}>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select><ChevronDown size={15} /></div>
                      </label>
                      <label className="field"><span>Net</span><input value={activeProduct.net} onChange={(e) => updateProduct('net', e.target.value)} placeholder="250 g / 12 pc" /></label>
                    </div>
                    {showCategoryManager && (
                      <div className="category-manager">
                        <div className="category-manager-head"><strong>Manage categories</strong><small>{categories.length} options</small></div>
                        <div className="category-list">
                          {categories.map((category) => (
                            <div key={category}>
                              <input value={category} onChange={(event) => renameCategory(category, event.target.value)} aria-label={`Rename ${category}`} />
                              <button type="button" onClick={() => deleteCategory(category)} disabled={categories.length <= 1} aria-label={`Delete ${category}`}><Trash2 size={13} /></button>
                            </div>
                          ))}
                        </div>
                        <div className="category-add">
                          <input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCategory(); } }} placeholder="New category name" />
                          <button type="button" onClick={addCategory} disabled={!newCategory.trim()}><Plus size={13} />Add</button>
                        </div>
                      </div>
                    )}
                    <label className="field"><span>Best before · dd/mm/yyyy</span><input value={activeProduct.bestBefore} onChange={(e) => updateProduct('bestBefore', e.target.value)} /></label>
                  </div>
                  <div className="panel-section">
                    <div className="section-title"><span>Content</span></div>
                    <label className="toggle-row"><span><Box size={16} />Show barcode</span><input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} /></label>
                    <label className="toggle-row"><span><FileText size={16} />Show Net + BB</span><input type="checkbox" checked={activeProduct.showNetBb} onChange={(e) => updateProduct('showNetBb', e.target.checked)} /></label>
                    <label className="field"><span>Ingredients</span><textarea rows={3} value={activeProduct.ingredients} onChange={(e) => updateProduct('ingredients', e.target.value)} /></label>
                    <label className="field"><span>Allergy statement</span><textarea rows={2} value={activeProduct.allergy} onChange={(e) => updateProduct('allergy', e.target.value)} /></label>
                  </div>
                  <div className="panel-section">
                    <div className="section-title"><span>Nutrition</span><small>Values per 100g</small></div>
                    <label className="field"><span>Serving size</span><div className="suffix-input"><input type="number" min="0" step="0.1" value={activeProduct.servingSizeG} onChange={(e) => updateProduct('servingSizeG', e.target.value === "" ? "" : Number(e.target.value))} /><b>g</b></div></label>
                    <div className="nutrition-input-grid">
                      <label className="field"><span>Energy</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.energyKj} onChange={(e) => updateProduct('energyKj', e.target.value)} /><b>kJ</b></div></label>
                      <label className="field"><span>Protein</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.proteinG} onChange={(e) => updateProduct('proteinG', e.target.value)} /><b>g</b></div></label>
                      <label className="field"><span>Total fat</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.totalFatG} onChange={(e) => updateProduct('totalFatG', e.target.value)} /><b>g</b></div></label>
                      <label className="field"><span>Saturated</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.saturatedFatG} onChange={(e) => updateProduct('saturatedFatG', e.target.value)} /><b>g</b></div></label>
                      <label className="field"><span>Carbohydrates</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.carbsG} onChange={(e) => updateProduct('carbsG', e.target.value)} /><b>g</b></div></label>
                      <label className="field"><span>Sugars</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.sugarsG} onChange={(e) => updateProduct('sugarsG', e.target.value)} /><b>g</b></div></label>
                      <label className="field"><span>Sodium</span><div className="suffix-input"><input type="text" inputMode="decimal" value={activeProduct.sodiumMg} onChange={(e) => updateProduct('sodiumMg', e.target.value)} /><b>mg</b></div></label>
                    </div>
                  </div>
                </div>
            </section>

            <section className="canvas">
              <div className="canvas-toolbar">
                <div><span className="live-dot" />Live preview</div>
                <div className="canvas-tools"><button onClick={() => setZoom(Math.max(50, zoom - 10))}>−</button><span>{zoom}%</span><button onClick={() => setZoom(Math.min(130, zoom + 10))}>+</button><button className="fit-button" onClick={() => setZoom(82)}><Grid2X2 size={14} />Fit</button></div>
              </div>
              <div className="canvas-area">
                <div className="size-badge">{labelWidth} × {labelHeight} mm · 300 DPI</div>
                <div id="print-label" className={`label-stage ${currentTemplate.base === 'compact' ? 'is-compact' : ''}`} style={{ transform: `scale(${zoom / 100})`, aspectRatio: `${labelWidth}/${labelHeight}` }}>
                  <LabelCard product={activeProduct} showBarcode={showBarcode} customHtml={currentSource.html} customCss={currentSource.css} />
                </div>
                <div className="print-note"><Printer size={15} /><span><b>Print ready</b> · PDF will export at 300 DPI equivalent resolution</span></div>
              </div>
            </section>
          </div>
        ) : view === 'templates' ? (
          <div className="templates-workspace">
            <aside className="template-library">
              <div className="template-library-head">
                <p className="eyebrow">TEMPLATE LIBRARY</p>
                <div className="template-library-title"><h2>Select a template</h2><button onClick={addTemplate} aria-label="Add template"><Plus size={15} /></button></div>
                <span>Choose one template to edit its size, layout and visual styles.</span>
              </div>
              <div className="template-library-list">
                {templates.map((template) => (
                  <button key={template.id} className={labelTemplate === template.id ? 'active' : ''} onClick={() => selectTemplate(template.id)}>
                    <span className={`template-thumb ${template.base === 'compact' ? 'wide' : 'tall'}`}><i /><i /><i /></span>
                    <span><b>{template.name}</b><small>{template.description} · {template.width} × {template.height} mm</small></span>
                    {labelTemplate === template.id && <Check size={16} />}
                  </button>
                ))}
              </div>
            </aside>
            <section className="template-editor">
              <div className="template-editor-head">
                <div><p className="eyebrow">EDITING TEMPLATE</p><input className="template-name-input" value={currentTemplate.name} onChange={(event) => updateTemplateDefinition({ name: event.target.value })} aria-label="Template name" /></div>
                <div className="template-actions">
                  <span className={`save-state ${templatesHaveChanges ? 'unsaved' : ''}`}>{templateSaveStatus === 'saved' ? 'Saved' : templatesHaveChanges ? 'Unsaved changes' : 'All changes saved'}</span>
                  <button className="button secondary" onClick={undoTemplateChanges} disabled={!templatesHaveChanges}><Undo2 size={15} />Undo</button>
                  <button className="button primary" onClick={saveTemplates} disabled={!templatesHaveChanges}><Save size={15} />Save</button>
                  <button className="button secondary" onClick={addTemplate}><Plus size={15} />New</button>
                  <button className="button secondary" onClick={duplicateTemplate}><Copy size={15} />Duplicate</button>
                  <button className="button secondary danger" onClick={deleteTemplate} disabled={templates.length <= 1}><Trash2 size={15} />Delete</button>
                </div>
              </div>
              <div className="template-editor-body">
                <div className="template-controls">
                  <div className="template-size-card">
                    <div className="section-title"><span>Canvas size</span><small>Millimetres</small></div>
                    <div className="field-row">
                      <label className="field"><span>Width</span><div className="suffix-input"><input type="number" value={labelWidth} onChange={(e) => { const value = Number(e.target.value); setLabelWidth(value); updateTemplateDefinition({ width: value }); }} /><b>mm</b></div></label>
                      <label className="field"><span>Height</span><div className="suffix-input"><input type="number" value={labelHeight} onChange={(e) => { const value = Number(e.target.value); setLabelHeight(value); updateTemplateDefinition({ height: value }); }} /><b>mm</b></div></label>
                    </div>
                    <div className="preset-row"><button onClick={() => { setLabelWidth(40); setLabelHeight(70); updateTemplateDefinition({ width: 40, height: 70 }); }}>40 × 70</button><button onClick={() => { setLabelWidth(40); setLabelHeight(30); updateTemplateDefinition({ width: 40, height: 30 }); }}>40 × 30</button><button onClick={() => { setLabelWidth(50); setLabelHeight(50); updateTemplateDefinition({ width: 50, height: 50 }); }}>50 × 50</button></div>
                  </div>
                  <div className="code-hint"><Code2 size={17} /><div><strong>HTML &amp; CSS layout</strong><p>Use fields such as {'{{name}}'}, {'{{net}}'}, {'{{bestBefore}}'}, {'{{barcode}}'} and {'{{barcodeSvg}}'}.</p></div></div>
                  <label className="code-field"><span>HTML structure</span><textarea spellCheck={false} value={currentSource.html} onChange={(e) => updateTemplateSource('html', e.target.value)} /></label>
                  <label className="code-field"><span>CSS styles</span><textarea spellCheck={false} value={currentSource.css} onChange={(e) => updateTemplateSource('css', e.target.value)} /></label>
                </div>
                <section className="canvas template-canvas">
                  <div className="canvas-toolbar">
                    <div><span className="live-dot" />Template preview</div>
                    <div className="template-preview-product"><span>Sample data</span><ProductPicker products={products} activeId={activeId} onSelect={setActiveId} compact /></div>
                  </div>
                  <div className="canvas-area">
                    <div className="size-badge">{labelWidth} × {labelHeight} mm · 300 DPI</div>
                    <div className={`label-stage ${currentTemplate.base === 'compact' ? 'is-compact' : ''}`} style={{ aspectRatio: `${labelWidth}/${labelHeight}` }}>
                      <LabelCard product={activeProduct} showBarcode={showBarcode} customHtml={currentSource.html} customCss={currentSource.css} />
                    </div>
                  </div>
                </section>
              </div>
            </section>
          </div>
        ) : view === 'history' ? (
          <section className="history-page">
            <div className="history-stats">
              <div><span className="history-stat-icon"><Archive size={18} /></span><p>Total exports</p><strong>{exportHistory.length}</strong></div>
              <div><span className="history-stat-icon"><FileText size={18} /></span><p>PDF files</p><strong>{exportHistory.reduce((total, item) => total + (item.mode === 'Separate PDFs' ? item.productCount : 1), 0)}</strong></div>
              <div><span className="history-stat-icon"><PackageOpen size={18} /></span><p>Products exported</p><strong>{exportHistory.reduce((total, item) => total + item.productCount, 0)}</strong></div>
            </div>
            <div className="history-toolbar">
              <div className="search"><Search size={17} /><input placeholder="Search exports by file or template" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} /></div>
              <button className="button secondary danger" onClick={() => setExportHistory([])} disabled={!exportHistory.length}><Trash2 size={15} />Clear history</button>
            </div>
            <div className="table-card history-table">
              <table>
                <thead><tr><th>Export file</th><th>Mode</th><th>Products</th><th>Template</th><th>Exported at</th><th>File size</th><th>Status</th></tr></thead>
                <tbody>
                  {exportHistory
                    .filter((item) => `${item.fileName} ${item.templateName} ${item.mode}`.toLowerCase().includes(historySearch.toLowerCase()))
                    .map((item) => (
                      <tr key={item.id}>
                        <td><div className="history-file"><span><FileText size={15} /></span><div><strong>{item.fileName}</strong><small>Export #{item.id.toString().slice(-6)}</small></div></div></td>
                        <td><span className={`export-mode ${item.mode === 'Separate PDFs' ? 'zip' : ''}`}>{item.mode}</span></td>
                        <td>{item.productCount}</td>
                        <td>{item.templateName}</td>
                        <td>{item.createdAt}</td>
                        <td>{item.size >= 1048576 ? `${(item.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(item.size / 1024))} KB`}</td>
                        <td><span className="status-ready"><Check size={11} />Completed</span></td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!exportHistory.length && <div className="empty-state"><Archive size={28} /><strong>No exports yet</strong><span>Export labels from Products or Label Studio to see them here.</span></div>}
            </div>
          </section>
        ) : (
          <section className="products-page">
            <div className="products-toolbar">
              <div className="search"><Search size={17} /><input placeholder="Search by name, brand, code, SKU or category" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
              <label className="product-category-filter">Category <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{categories.filter(Boolean).map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              <button className="button primary" onClick={() => {
                const id = Date.now();
                let suffix = products.length + 1;
                let name = `Untitled product ${suffix}`;
                while (products.some((product) => product.name.toLowerCase() === name.toLowerCase())) {
                  suffix += 1;
                  name = `Untitled product ${suffix}`;
                }
                const product = { ...initialProducts[0], id, code: '', sku: '', barcode: '', name };
                setProducts((current) => withGeneratedSkus([...current, product]));
                setActiveId(product.id);
              }}><Plus size={16} />Add product</button>
            </div>
            {selectedIds.length > 0 && <div className="selection-bar"><div><Check size={16} />{selectedIds.length} product{selectedIds.length > 1 ? 's' : ''} selected{selectedIds.some((id) => !filteredProducts.some((product) => product.id === id)) && ` (${selectedIds.filter((id) => !filteredProducts.some((product) => product.id === id)).length} hidden by filters)`}</div><div className="selection-actions"><label className="batch-template">Template <select aria-label="Print template" value={batchTemplate.id} onChange={(event) => setBatchTemplateId(event.target.value)}>{templates.map((template) => <option key={template.id} value={template.id}>{template.name} ({template.width} × {template.height} mm)</option>)}</select></label><button disabled={printing} onClick={() => void printLabels(products.filter((product) => selectedIds.includes(product.id)), batchTemplate, templateSources[batchTemplate.id], batchTemplate.width, batchTemplate.height)}><Printer size={16} />{printing ? 'Preparing…' : 'Print selected'}</button><label className="batch-template">PDF <select aria-label="PDF export mode" value={pdfMode} onChange={(event) => setPdfMode(event.target.value as 'separate' | 'combined')}><option value="separate">One PDF per product</option><option value="combined">Combine into one PDF</option></select></label><button onClick={() => void exportPdf(pdfMode)}><FileDown size={16} />Export PDF</button></div></div>}
            <div className="table-card">
              <table>
                <thead><tr><th><input type="checkbox" aria-label="Select visible products" checked={filteredProducts.length > 0 && filteredProducts.every((product) => selectedIds.includes(product.id))} onChange={(e) => { const visibleIds = new Set(filteredProducts.map((product) => product.id)); setSelectedIds((current) => e.target.checked ? [...new Set([...current, ...visibleIds])] : current.filter((id) => !visibleIds.has(id))); }} /></th><th>Product</th><th>Brand</th><th>Code</th><th>SKU</th><th>Barcode</th><th>Category</th><th>Price Group</th><th>Price / kg</th><th>Net</th><th>Best before</th><th>Net + BB</th><th></th></tr></thead>
                <tbody>{filteredProducts.map((product) => <tr key={product.id} className="product-row" onClick={() => { setActiveId(product.id); setView('editor'); }}>
                  <td onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selectedIds.includes(product.id)} onChange={() => toggleSelected(product.id)} /></td>
                  <td><div className="product-name"><div>{product.name.slice(0, 2).toUpperCase()}</div><span><strong>{product.name}</strong>{duplicateProductNames.has(product.name.trim().toLowerCase()) && <small className="duplicate-warning">Duplicate name</small>}</span></div></td>
                  <td>{product.brand || '—'}</td><td><code>{product.code}</code></td><td>{product.sku}</td><td>{product.barcode}</td><td><span className="category-tag">{product.category}</span></td><td>{product.priceGroup || '—'}</td><td>{product.pricePerKg || '—'}</td><td>{product.net}</td><td>{product.bestBefore}</td>
                  <td onClick={(event) => event.stopPropagation()}><label className="table-toggle"><input type="checkbox" checked={product.showNetBb} onChange={(event) => { setProducts((current) => current.map((item) => item.id === product.id ? { ...item, showNetBb: event.target.checked } : item)); }} /><span /></label></td>
                  <td><button className="icon-button" aria-label={`Open ${product.name}`}><Palette size={16} /></button></td>
                </tr>)}</tbody>
              </table>
              {!filteredProducts.length && <div className="empty-state">No products match your search and category filter.</div>}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    localApi('/api/session').then((data) => setAuthenticated(data.authenticated)).catch((error) => setMessage(`无法连接本地服务：${error.message}`)).finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    setProducts(null);
    localApi('/api/products').then((data) => {
      if (cancelled) return;
      if (!data.products?.length) { setMessage('数据库没有产品，请检查数据库。'); return; }
      setProducts(data.products as Product[]); setRevision(data.revision);
    }).catch((error) => { if (!cancelled) setMessage(`无法读取数据库：${error.message}`); });
    return () => { cancelled = true; };
  }, [authenticated]);

  const authenticate = async () => {
    setMessage('处理中…');
    try { await localApi('/api/login', { password }); setPassword(''); setMessage(''); setAuthenticated(true); }
    catch (error) { setMessage(error instanceof Error ? error.message : '登录失败'); }
  };
  const logout = async () => {
    try { await localApi('/api/logout', {}); setAuthenticated(false); setProducts(null); }
    catch (error) { setMessage(error instanceof Error ? error.message : '退出失败'); }
  };

  if (authLoading) return <div className="database-login">正在检查登录状态…</div>;
  if (!authenticated) return <main className="database-login"><h1>LabelStudio 登录</h1><p>请输入 Mac mini 本地服务的管理员密码。</p><label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label><button disabled={!password} onClick={() => void authenticate()}>登录</button><p role="status">{message}</p></main>;
  if (!products) return <main className="database-login"><p>{message || '正在加载产品…'}</p><button onClick={() => void logout()}>退出</button></main>;
  return <Workspace initialDatabaseProducts={products} initialRevision={revision} onLogout={() => void logout()} />;
}

export default App;
