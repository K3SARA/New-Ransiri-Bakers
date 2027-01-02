import React, { useState, useEffect } from 'react';
import { X, Check, Layers, Package, SprayCan } from 'lucide-react';
import { Product } from '../types';
import { ControlService, ProductService } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { isGramUnit } from '../utils/weightUnits';

interface ProductModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultIsRawMaterial?: boolean;
  defaultIsConsumable?: boolean;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  isOpen,
  onClose,
  onSaved,
  defaultIsRawMaterial = false,
  defaultIsConsumable = false
}) => {
  const { currencyConfig } = useCurrency();
  const [formData, setFormData] = useState({
    sku: '',
    name: '',
    category: 'Beverages',
    unit: 'Case',
    unitPrice: '',
    costPrice: '',
    currentStock: '0',
    freeStock: '0',
    minStockAlert: '10',
    freeRatioBuy: '0',
    freeRatioGet: '0',
    discountPercent: '0',
    isRawMaterial: false,
    isConsumable: false,
    section: ''
  });
  const [sections, setSections] = useState<string[]>([]);
  useEffect(() => { if (isOpen) ControlService.rules().then(r => setSections(r.sections)).catch(() => undefined); }, [isOpen]);
  const kind = formData.isConsumable ? 'SUPPLY' : formData.isRawMaterial ? 'RAW' : 'SALE';
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (product) {
      setFormData({
        sku: product.sku,
        name: product.name,
        category: product.category,
        unit: product.unit,
        unitPrice: product.isRawMaterial ? '' : product.unitPrice.toString(),
        costPrice: product.costPrice.toString(),
        currentStock: product.currentStock.toString(),
        freeStock: (product.freeStock || 0).toString(),
        minStockAlert: product.minStockAlert.toString(),
        freeRatioBuy: (product.freeRatioBuy || 0).toString(),
        freeRatioGet: (product.freeRatioGet || 0).toString(),
        discountPercent: (product.discountPercent || 0).toString(),
        isRawMaterial: Boolean(product.isRawMaterial),
        isConsumable: Boolean(product.isConsumable),
        section: product.section || ''
      });
    } else {
      setFormData({
        sku: '',
        name: '',
        category: defaultIsConsumable ? 'Supplies' : defaultIsRawMaterial ? 'Raw Materials' : 'Bakery',
        unit: defaultIsConsumable ? 'Unit' : defaultIsRawMaterial ? 'g' : 'Unit',
        unitPrice: '',
        costPrice: '',
        currentStock: '0',
        freeStock: '0',
        minStockAlert: '10',
        freeRatioBuy: '0',
        freeRatioGet: '0',
        discountPercent: '0',
        isRawMaterial: defaultIsRawMaterial || defaultIsConsumable,
        isConsumable: defaultIsConsumable,
        section: ''
      });
    }
    setError(null);
  }, [product, isOpen, defaultIsRawMaterial, defaultIsConsumable]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim() || !formData.sku.trim()) {
      setError('Please provide SKU / Code and Item Name.');
      return;
    }

    if (!formData.isRawMaterial && !formData.unitPrice) {
      setError('Please provide Unit Selling Price for finished goods.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        sku: formData.sku.trim().toUpperCase(),
        name: formData.name.trim(),
        category: formData.category.trim() || (formData.isRawMaterial ? 'Raw Materials' : 'General'),
        unit: formData.unit.trim() || (formData.isRawMaterial ? 'Kg' : 'Unit'),
        unitPrice: formData.isRawMaterial ? 0 : parseFloat(formData.unitPrice || '0'),
        costPrice: parseFloat(formData.costPrice || '0'),
        currentStock: parseFloat(formData.currentStock || '0') || 0,
        freeStock: parseFloat(formData.freeStock || '0') || 0,
        minStockAlert: parseInt(formData.minStockAlert || '10', 10),
        freeRatioBuy: formData.isRawMaterial ? 0 : (parseInt(formData.freeRatioBuy, 10) || 0),
        freeRatioGet: formData.isRawMaterial ? 0 : (parseInt(formData.freeRatioGet, 10) || 0),
        discountPercent: formData.isRawMaterial ? 0 : Math.min(100, Math.max(0, parseFloat(formData.discountPercent) || 0)),
        isRawMaterial: formData.isRawMaterial,
        isConsumable: formData.isConsumable,
        section: formData.section
      };

      if (product) {
        await ProductService.update(product.id, payload);
      } else {
        await ProductService.create(payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save item');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 sm:px-7 py-4 sm:py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-slate-900">
              {product ? 'Edit item' : 'Add an item'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {{ SALE: 'Sold at the outlets.', RAW: 'Used in recipes. It has no selling price.', SUPPLY: 'Used up in the business, like cleaning items. It is a cost and can never be sold.' }[kind]}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="bg-rose-50 text-rose-700 text-xs px-5 sm:px-7 py-2.5 font-medium border-b border-rose-100 shrink-0">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-4 overflow-y-auto">
          {/* What kind of item */}
          <div role="radiogroup" aria-label="Kind of item" className="grid grid-cols-3 gap-2">
            {([['SALE', 'For sale', Package], ['RAW', 'Ingredient', Layers], ['SUPPLY', 'Supplies, never sold', SprayCan]] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={kind === id}
                onClick={() => {
                  if (id === kind) return;
                  const standard = ['Beverages', 'Bakery', 'Raw Materials', 'Supplies', ''];
                  setFormData(prev => ({
                    ...prev,
                    isRawMaterial: id !== 'SALE',
                    isConsumable: id === 'SUPPLY',
                    category: standard.includes(prev.category) ? { SALE: 'Bakery', RAW: 'Raw Materials', SUPPLY: 'Supplies' }[id] : prev.category,
                    unit: product ? prev.unit : { SALE: 'Unit', RAW: 'g', SUPPLY: 'Unit' }[id],
                    unitPrice: id === 'SALE' ? prev.unitPrice : ''
                  }));
                }}
                className={`p-3 rounded-xl border text-sm font-bold transition flex flex-col items-center gap-1.5 cursor-pointer ${kind === id ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600 text-blue-800' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-center leading-tight">{label}</span>
              </button>
            ))}
          </div>

          {/* Section */}
          {sections.length > 0 && (
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1.5">Section</span>
              <div className="flex flex-wrap gap-2">
                {[...new Set([...sections, formData.section].filter(Boolean))].map(s => (
                  <button key={s} type="button" aria-pressed={formData.section === s} onClick={() => setFormData({ ...formData, section: formData.section === s ? '' : s })}
                    className={`min-h-[36px] px-3.5 rounded-full border text-sm font-semibold cursor-pointer ${formData.section === s ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}`}>{s}</button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Code (SKU) *
              </label>
              <input
                type="text"
                required
                value={formData.sku}
                onChange={e => setFormData({ ...formData, sku: e.target.value.toUpperCase() })}
                placeholder={{ SALE: 'e.g. BUN-002', RAW: 'e.g. RAW-001', SUPPLY: 'e.g. CLN-001' }[kind]}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Category
              </label>
              <input
                type="text"
                value={formData.category}
                onChange={e => setFormData({ ...formData, category: e.target.value })}
                placeholder={{ SALE: 'e.g. Bakery', RAW: 'e.g. Raw Materials', SUPPLY: 'e.g. Supplies' }[kind]}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Name *
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              placeholder={{ SALE: 'e.g. Fish Bun', RAW: 'e.g. Sugar', SUPPLY: 'e.g. Vim Bottle 500ml' }[kind]}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Unit Type
              </label>
              <select
                value={formData.unit}
                onChange={e => setFormData({ ...formData, unit: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
              >
                {formData.isRawMaterial ? (
                  <>
                    <option value="g">g (Grams)</option>
                    <option value="Kg">Kg (Kilograms)</option>
                    <option value="Litre">Litre</option>
                    <option value="ml">ml (Millilitre)</option>
                    <option value="Pieces">Pieces</option>
                    <option value="Bag">Bag</option>
                    <option value="Box">Box</option>
                    <option value="Unit">Unit</option>
                  </>
                ) : (
                  <>
                    <option value="Case">Case</option>
                    <option value="Box">Box</option>
                    <option value="Carton">Carton</option>
                    <option value="Bag">Bag</option>
                    <option value="Pack">Pack</option>
                    <option value="Unit">Unit</option>
                    <option value="Kg">Kg (Kilograms)</option>
                    <option value="Litre">Litre</option>
                    <option value="g">g (Grams)</option>
                  </>
                )}
                {/* Keep a unit saved earlier that is not in the list (e.g. "Kilo"), so editing does not lose it */}
                {formData.unit && !(formData.isRawMaterial
                  ? ['g', 'Kg', 'Litre', 'ml', 'Pieces', 'Bag', 'Box', 'Unit']
                  : ['Case', 'Box', 'Carton', 'Bag', 'Pack', 'Unit', 'Kg', 'Litre', 'g']).includes(formData.unit) && (
                  <option value={formData.unit}>{formData.unit}</option>
                )}
              </select>
            </div>

            {formData.isRawMaterial ? (
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-purple-700">
                    Purchase / Cost Price ({currencyConfig.symbol}) *
                  </label>
                  {isGramUnit(formData.unit) && (
                    <span className="text-[10px] text-purple-600 font-semibold">
                      Base unit: Grams (g)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={formData.costPrice}
                  onChange={e => setFormData({ ...formData, costPrice: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-purple-50/40 border border-purple-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />

                {/* Gram to KG cost helper */}
                {isGramUnit(formData.unit) && (
                  <div className="mt-1.5 p-2 bg-purple-50/60 border border-purple-100 rounded-xl space-y-1">
                    {parseFloat(formData.costPrice) > 0 && (
                      <div className="text-[11px] font-semibold text-purple-900 flex items-center justify-between">
                        <span>Rate: <strong>Rs. {formData.costPrice} / gram</strong></span>
                        <span className="font-mono text-purple-700 font-bold">
                          = Rs. {(parseFloat(formData.costPrice) * 1000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 1 KG
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <span className="text-[10.5px] text-slate-500 font-medium">Or enter 1 KG Price:</span>
                      <input
                        type="number"
                        step="any"
                        placeholder="e.g. 350"
                        className="w-24 bg-white border border-purple-200 rounded-lg px-2 py-0.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-purple-500"
                        onChange={(e) => {
                          const kgVal = parseFloat(e.target.value);
                          if (!isNaN(kgVal) && kgVal >= 0) {
                            setFormData(prev => ({ ...prev, costPrice: (kgVal / 1000).toString() }));
                          }
                        }}
                      />
                      <span className="text-[10px] text-purple-600 font-medium">Auto-divides by 1,000 for per-gram cost</span>
                    </div>
                  </div>
                )}

                <span className="text-[10px] text-slate-400 mt-1 block">
                  What you pay for one {formData.unit}.
                </span>
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Sale Price ({currencyConfig.symbol}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formData.unitPrice}
                    onChange={e => setFormData({ ...formData, unitPrice: e.target.value })}
                    placeholder="0.00"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Cost Price ({currencyConfig.symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.costPrice}
                    onChange={e => setFormData({ ...formData, costPrice: e.target.value })}
                    placeholder="0.00"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            {!product && (
              <>
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Stock now ({formData.unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={formData.currentStock}
                    onChange={e => setFormData({ ...formData, currentStock: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                  {/* Gram stock helper */}
                  {formData.isRawMaterial && isGramUnit(formData.unit) && (
                    <div className="mt-1 space-y-1">
                      {parseFloat(formData.currentStock) > 0 && (
                        <div className="text-[11px] font-semibold text-purple-700">
                          = {(parseFloat(formData.currentStock) / 1000).toFixed(2)} KG
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] text-slate-500">Or enter in KG:</span>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 50"
                          className="w-20 bg-white border border-purple-200 rounded px-1.5 py-0.5 text-xs font-mono font-bold"
                          onChange={(e) => {
                            const kg = parseFloat(e.target.value);
                            if (!isNaN(kg) && kg >= 0) {
                              setFormData(prev => ({ ...prev, currentStock: Math.round(kg * 1000).toString() }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className={kind === 'SALE' ? '' : 'hidden'}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold uppercase tracking-wider text-emerald-700 block">
                      Free Issue Stock
                    </label>
                    <span className="text-[10px] font-bold px-1 rounded bg-emerald-100 text-emerald-800 font-mono">
                      Cost: 0
                    </span>
                  </div>
                  <input
                    type="number"
                    step="any"
                    value={formData.freeStock}
                    onChange={e => setFormData({ ...formData, freeStock: e.target.value })}
                    placeholder="0"
                    className="w-full bg-emerald-50/50 border border-emerald-300 rounded-xl px-3 py-2 text-sm font-semibold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </>
            )}
            <div className="col-span-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Warn me when stock is below ({formData.unit})
              </label>
              <input
                type="number"
                step="any"
                value={formData.minStockAlert}
                onChange={e => setFormData({ ...formData, minStockAlert: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
              />
            </div>
          </div>

          {/* Trade Promotion / Free Issue Scheme (Finished goods only) */}
          {!formData.isRawMaterial && (
            <div className="p-3.5 bg-blue-50/60 rounded-2xl border border-blue-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Trade Promotion Scheme (Free Issue Offer)
                </span>
                <span className="text-[10px] text-blue-600 font-semibold bg-blue-100/70 px-2 py-0.5 rounded-full">
                  Optional
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Buy Target (Units)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.freeRatioBuy}
                    onChange={e => setFormData({ ...formData, freeRatioBuy: e.target.value })}
                    placeholder="e.g. 10"
                    className="w-full bg-white border border-blue-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Get Free (Units)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.freeRatioGet}
                    onChange={e => setFormData({ ...formData, freeRatioGet: e.target.value })}
                    placeholder="e.g. 1"
                    className="bg-white border border-blue-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500">
                {parseInt(formData.freeRatioBuy, 10) > 0 && parseInt(formData.freeRatioGet, 10) > 0
                  ? `Active offer: Buy ${formData.freeRatioBuy} get ${formData.freeRatioGet} Free. Office Bill Entry will auto-suggest free units.`
                  : 'No default offer. Free issues can still be entered manually during bill entry.'}
              </p>
            </div>
          )}

          {/* Default Item Discount (Finished goods only) */}
          {!formData.isRawMaterial && (
            <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Item Discount
                </span>
                <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-100/70 px-2 py-0.5 rounded-full">
                  Optional
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative w-32">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={formData.discountPercent}
                    onChange={e => setFormData({ ...formData, discountPercent: e.target.value })}
                    placeholder="0"
                    aria-label="Item discount percentage"
                    className="w-full bg-white border border-emerald-200 rounded-xl pl-3 pr-7 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-700">%</span>
                </div>
                {parseFloat(formData.discountPercent) > 0 && parseFloat(formData.unitPrice) > 0 && (
                  <span className="text-xs text-slate-600">
                    Sells at{' '}
                    <span className="font-bold text-emerald-700">
                      {(parseFloat(formData.unitPrice) * (1 - Math.min(100, parseFloat(formData.discountPercent)) / 100)).toFixed(2)}
                    </span>
                    {' '}instead of {parseFloat(formData.unitPrice).toFixed(2)}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                {parseFloat(formData.discountPercent) > 0
                  ? `${formData.discountPercent}% is applied automatically when this item is billed. It can still be changed on each bill.`
                  : 'No default discount. A discount can still be entered on each bill.'}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`px-6 py-2.5 text-white rounded-xl text-sm font-semibold shadow-sm transition flex items-center gap-1.5 ${
                formData.isRawMaterial 
                  ? 'bg-purple-600 hover:bg-purple-700' 
                  : 'bg-[#0071E3] hover:bg-[#0077ED]'
              }`}
            >
              <Check className="w-4 h-4" /> 
              {loading 
                ? 'Saving...' 
                : (product 
                    ? 'Save' 
                    : 'Add item'
                  )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
