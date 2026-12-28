import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { MenuItemDealFields } from './MenuItemDealFields';

export interface AdminMenuItem {
  _id: string;
  name: string;
  description: string;
  categoryId: string;
  basePrice: number;
  originalPrice?: number | null;
  isDeal?: boolean;
  dealBadge?: string;
  emoji?: string;
  isAvailable: boolean;
  image?: string;
  stockCount?: number | null;
  prepTimeMinutes?: number;
  ratingAvg?: number;
  ratingCount?: number;
  sizes?: Array<{ label: string; price: number }>;
  addOns?: Array<{ label: string; price: number }>;
}

export interface AdminCategory {
  _id: string;
  name: string;
  icon?: string;
  isActive?: boolean;
  sortOrder?: number;
}

interface MenuItemFormDrawerProps {
  isOpen: boolean;
  editItem: AdminMenuItem | null;
  categories: AdminCategory[];
  onClose: () => void;
}

export function MenuItemFormDrawer({
  isOpen,
  editItem,
  categories,
  onClose,
}: MenuItemFormDrawerProps) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imageCleared, setImageCleared] = useState(false);

  const { register, handleSubmit, reset, setValue, watch, control } = useForm<any>();
  const watchedImage = watch('image');
  const { fields: sizeFields, append: appendSize, remove: removeSize } = useFieldArray({ control, name: 'sizes' });
  const { fields: addOnFields, append: appendAddOn, remove: removeAddOn } = useFieldArray({ control, name: 'addOns' });

  useEffect(() => {
    if (!isOpen) return;
    setImageCleared(false);
    if (editItem) {
      reset({
        name: editItem.name,
        description: editItem.description,
        categoryId: editItem.categoryId,
        basePrice: editItem.basePrice / 100,
        originalPrice: editItem.originalPrice != null ? editItem.originalPrice / 100 : '',
        isDeal: Boolean(editItem.isDeal),
        dealBadge: editItem.dealBadge || '',
        emoji: editItem.emoji || '',
        image: editItem.image || '',
        isAvailable: editItem.isAvailable,
        stockCount: editItem.stockCount ?? '',
        prepTimeMinutes: editItem.prepTimeMinutes ?? 15,
        sizes: (editItem.sizes ?? []).map((s) => ({ label: s.label, price: s.price / 100 })),
        addOns: (editItem.addOns ?? []).map((a) => ({ label: a.label, price: a.price / 100 })),
      });
    } else {
      reset({
        isAvailable: true,
        emoji: '',
        basePrice: '',
        originalPrice: '',
        isDeal: false,
        dealBadge: '',
        categoryId: categories[0]?._id ?? '',
        image: '',
        stockCount: '',
        prepTimeMinutes: 15,
        sizes: [],
        addOns: [],
      });
    }
  }, [isOpen, editItem, categories, reset]);

  const saveItem = useMutation({
    mutationFn: async (data: any) => {
      const stockRaw =
        data.stockCount === '' || data.stockCount === undefined || data.stockCount === null
          ? null
          : Math.max(0, parseInt(data.stockCount, 10));
      const prepRaw = data.prepTimeMinutes ? Math.max(1, parseInt(data.prepTimeMinutes, 10)) : 15;
      const basePaisa = Math.round(parseFloat(data.basePrice) * 100);
      const origRaw =
        data.originalPrice === '' || data.originalPrice === undefined || data.originalPrice === null
          ? null
          : Math.round(parseFloat(data.originalPrice) * 100);
      if (origRaw !== null && origRaw > 0 && origRaw <= basePaisa) {
        throw new Error('Original price must be greater than deal price');
      }
      const payload: any = {
        name: data.name,
        description: data.description,
        categoryId: data.categoryId,
        basePrice: basePaisa,
        isDeal: Boolean(data.isDeal),
        originalPrice: origRaw && origRaw > 0 ? origRaw : null,
        dealBadge: data.dealBadge?.trim() || (editItem ? '' : undefined),
        emoji: data.emoji?.trim() || undefined,
        image: imageCleared ? null : data.image?.trim() || (editItem ? null : undefined),
        isAvailable: Boolean(data.isAvailable),
        stockCount: stockRaw,
        prepTimeMinutes: prepRaw,
        sizes: (data.sizes ?? []).filter((s: any) => s.label?.trim()).map((s: any) => ({
          label: s.label.trim(),
          price: Math.round(parseFloat(s.price || 0) * 100),
        })),
        addOns: (data.addOns ?? []).filter((a: any) => a.label?.trim()).map((a: any) => ({
          label: a.label.trim(),
          price: Math.round(parseFloat(a.price || 0) * 100),
        })),
      };
      if (editItem) return api.patch(`/menu/${editItem._id}`, payload);
      return api.post('/menu', payload);
    },
    onSuccess: () => {
      toast.success(editItem ? 'Item updated!' : 'Item created!');
      qc.invalidateQueries({ queryKey: queryKeys.menu.items });
      onClose();
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Failed to save item'),
  });

  const uploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    setUploadingImg(true);
    try {
      const { data } = await api.post('/uploads/image', fd, {
        headers: { 'Content-Type': undefined },
      });
      setValue('image', data.url);
      setImageCleared(false);
      toast.success('Image uploaded!');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Upload failed');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-overlay)',
        zIndex: 'var(--z-dialog)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <div
        className="animate-slide-in"
        style={{
          width: 'min(440px, 100%)',
          height: '100dvh',
          background: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: 'var(--space-5)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
            {editItem ? 'Edit Food Item' : 'New Food Item'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost"
            style={{ width: 36, height: 36, padding: 0 }}
            aria-label="Close form"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit((data) => saveItem.mutate(data))}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 'var(--space-5)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-4)',
          }}
        >
          <div className="input-group">
            <label className="label" htmlFor="item-name">Item Name *</label>
            <input id="item-name" className="input" placeholder="e.g. Crispy Zinger Burger" {...register('name', { required: true })} />
          </div>

          <div className="input-group">
            <label className="label" htmlFor="item-category">Category *</label>
            <select id="item-category" className="input" {...register('categoryId', { required: true })}>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="input-group">
            <label className="label" htmlFor="item-price">Base Price (PKR) *</label>
            <input id="item-price" type="number" step="0.01" className="input" placeholder="e.g. 650" {...register('basePrice', { required: true })} />
          </div>

          <MenuItemDealFields register={register} watch={watch} />

          <div className="input-group">
            <label className="label" htmlFor="item-desc">Description</label>
            <textarea id="item-desc" rows={3} className="input" placeholder="Crispy fried chicken fillet with spicy mayo..." {...register('description')} style={{ resize: 'none' }} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="input-group">
              <label className="label" htmlFor="item-stock">Stock Count (blank = ∞)</label>
              <input id="item-stock" type="number" min="0" className="input" placeholder="Unlimited" {...register('stockCount')} />
            </div>
            <div className="input-group">
              <label className="label" htmlFor="item-prep">Prep Time (min)</label>
              <input id="item-prep" type="number" min="1" max="180" className="input" placeholder="15" {...register('prepTimeMinutes')} />
            </div>
          </div>

          <div className="input-group">
            <label className="label">Item Image</label>
            <input type="file" accept="image/*" ref={fileRef} onChange={uploadImage} style={{ display: 'none' }} />
            {watchedImage && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <img src={watchedImage} alt="Preview" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }} />
                <button type="button" onClick={() => { setValue('image', ''); setImageCleared(true); }} className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}>
                  Remove Photo
                </button>
              </div>
            )}
            <button type="button" disabled={uploadingImg} onClick={() => fileRef.current?.click()} className="btn btn-ghost" style={{ gap: 8, justifyContent: 'flex-start' }}>
              <Icon name="camera" size={16} />
              <span>{uploadingImg ? 'Uploading…' : watchedImage ? 'Replace Photo' : 'Upload Photo'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="label" style={{ margin: 0 }}>Sizes (optional)</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => appendSize({ label: '', price: '' })}>
                <Icon name="plus" size={14} /> Add Size
              </button>
            </div>
            {sizeFields.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>No sizes — all orders use the Base Price.</p>
            )}
            {sizeFields.map((field, idx) => (
              <div key={field.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" placeholder="Label (e.g. Large)" style={{ flex: 2 }} {...register(`sizes.${idx}.label`, { required: true })} />
                <input type="number" step="0.01" className="input" placeholder="PKR" style={{ flex: 1 }} {...register(`sizes.${idx}.price`, { required: true })} />
                <button type="button" onClick={() => removeSize(idx)} className="btn btn-ghost btn-sm" aria-label={`Remove size ${idx + 1}`} style={{ color: 'var(--danger)', flexShrink: 0 }}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="label" style={{ margin: 0 }}>Add-ons (optional)</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => appendAddOn({ label: '', price: '' })}>
                <Icon name="plus" size={14} /> Add Option
              </button>
            </div>
            {addOnFields.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: 0 }}>No add-ons — customer sees no extras at checkout.</p>
            )}
            {addOnFields.map((field, idx) => (
              <div key={field.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" placeholder="Label (e.g. Extra Cheese)" style={{ flex: 2 }} {...register(`addOns.${idx}.label`, { required: true })} />
                <input type="number" step="0.01" className="input" placeholder="PKR" style={{ flex: 1 }} {...register(`addOns.${idx}.price`, { required: true })} />
                <button type="button" onClick={() => removeAddOn(idx)} className="btn btn-ghost btn-sm" aria-label={`Remove add-on ${idx + 1}`} style={{ color: 'var(--danger)', flexShrink: 0 }}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 'var(--space-4)', borderTop: '1px solid var(--border)', display: 'flex', gap: 10 }}>
            <button type="button" onClick={onClose} className="btn btn-ghost" style={{ flex: 1 }}>Cancel</button>
            <button type="submit" disabled={saveItem.isPending} className="btn btn-primary" style={{ flex: 1, fontWeight: 700 }}>
              {saveItem.isPending ? 'Saving…' : 'Save Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
