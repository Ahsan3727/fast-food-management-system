import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { AdminCategory } from './MenuItemFormDrawer';

interface MenuCategoriesTabProps {
  categories: AdminCategory[];
  canManage: boolean;
  isAdmin: boolean;
  categoryModal: { mode: 'create' | 'edit'; category?: AdminCategory } | null;
  onOpenEdit: (cat: AdminCategory) => void;
  onCloseModal: () => void;
}

export function MenuCategoriesTab({
  categories,
  canManage,
  isAdmin,
  categoryModal,
  onOpenEdit,
  onCloseModal,
}: MenuCategoriesTabProps) {
  const qc = useQueryClient();
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('🍔');
  const [categoryToDelete, setCategoryToDelete] = useState<AdminCategory | null>(null);

  useEffect(() => {
    if (!categoryModal) return;
    if (categoryModal.mode === 'edit' && categoryModal.category) {
      setCatName(categoryModal.category.name);
      setCatIcon(categoryModal.category.icon || '🍔');
    } else {
      setCatName('');
      setCatIcon('🍔');
    }
  }, [categoryModal]);

  const reorderCategories = useMutation({
    mutationFn: (orderedIds: string[]) => api.patch('/menu/categories/reorder', { orderedIds }),
    onSuccess: () => {
      toast.success('Category order updated');
      qc.invalidateQueries({ queryKey: queryKeys.menu.categories });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Failed to reorder categories'),
  });

  const moveCategory = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    reorderCategories.mutate(next.map((c) => c._id));
  };

  const saveCategory = useMutation({
    mutationFn: async () => {
      const payload = { name: catName.trim(), icon: catIcon.trim() || '🍔' };
      if (categoryModal?.mode === 'edit' && categoryModal.category) {
        return api.patch(`/menu/categories/${categoryModal.category._id}`, payload);
      }
      return api.post('/menu/categories', payload);
    },
    onSuccess: () => {
      toast.success(categoryModal?.mode === 'edit' ? 'Category updated' : 'Category created');
      qc.invalidateQueries({ queryKey: queryKeys.menu.categories });
      onCloseModal();
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Failed to save category'),
  });

  const deleteCategory = useMutation({
    mutationFn: (id: string) => api.delete(`/menu/categories/${id}`),
    onSuccess: () => {
      toast.success('Category deleted');
      qc.invalidateQueries({ queryKey: queryKeys.menu.categories });
      setCategoryToDelete(null);
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Failed to delete category'),
  });

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
          Reorder categories to change their display order in the customer menu.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {categories.map((cat, idx) => (
            <div
              key={cat._id}
              className="card"
              style={{
                padding: 'var(--space-3) var(--space-4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Icon name="grip" size={18} style={{ color: 'var(--text-subtle)' }} />
                <span style={{ fontSize: 20 }}>{cat.icon || '🍔'}</span>
                <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{cat.name}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  disabled={idx === 0 || reorderCategories.isPending}
                  onClick={() => moveCategory(idx, -1)}
                  className="btn btn-ghost btn-sm"
                  aria-label={`Move ${cat.name} up`}
                >
                  Move Up
                </button>
                <button
                  type="button"
                  disabled={idx === categories.length - 1 || reorderCategories.isPending}
                  onClick={() => moveCategory(idx, 1)}
                  className="btn btn-ghost btn-sm"
                  aria-label={`Move ${cat.name} down`}
                >
                  Move Down
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenEdit(cat)}
                      className="btn btn-ghost btn-sm"
                    >
                      Edit
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setCategoryToDelete(cat)}
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--danger)' }}
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {categoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--bg-overlay)',
            zIndex: 'var(--z-dialog)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'var(--space-4)',
          }}
          onClick={onCloseModal}
        >
          <div
            className="card animate-fade-in"
            style={{ width: '100%', maxWidth: 400, padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
              {categoryModal.mode === 'edit' ? 'Edit Category' : 'New Category'}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (catName.trim()) saveCategory.mutate();
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
            >
              <div className="input-group">
                <label className="label" htmlFor="cat-name">Category Name *</label>
                <input
                  id="cat-name"
                  className="input"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Combos"
                  required
                />
              </div>
              <div className="input-group">
                <label className="label" htmlFor="cat-icon">Emoji Icon</label>
                <input
                  id="cat-icon"
                  className="input"
                  value={catIcon}
                  onChange={(e) => setCatIcon(e.target.value)}
                  placeholder="🍔"
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn btn-ghost" onClick={onCloseModal} style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saveCategory.isPending} style={{ flex: 1, fontWeight: 700 }}>
                  {saveCategory.isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={categoryToDelete !== null}
        onClose={() => setCategoryToDelete(null)}
        onConfirm={() => {
          if (categoryToDelete) deleteCategory.mutate(categoryToDelete._id);
        }}
        title={`Delete "${categoryToDelete?.name}"?`}
        message="Categories can only be deleted once no menu items belong to them."
        confirmLabel="Delete Category"
        tone="danger"
        loading={deleteCategory.isPending}
      />
    </>
  );
}
