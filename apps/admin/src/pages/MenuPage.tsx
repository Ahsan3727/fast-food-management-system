import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { unwrapList } from '@/api/unwrap';
import { useAdminStore } from '@/store/admin.store';
import toast from 'react-hot-toast';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import {
  MenuItemFormDrawer,
  type AdminCategory,
  type AdminMenuItem,
} from '@/components/menu/MenuItemFormDrawer';
import { MenuItemsListView } from '@/components/menu/MenuItemsListView';
import { MenuCategoriesTab } from '@/components/menu/MenuCategoriesTab';

export default function MenuPage() {
  const qc = useQueryClient();
  const { user } = useAdminStore();
  const isAdmin = user?.role === 'admin';
  const canManage = user?.role === 'admin' || user?.role === 'staff';

  const [activeTab, setActiveTab] = useState<'items' | 'categories'>('items');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editItem, setEditItem] = useState<AdminMenuItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<AdminMenuItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [categoryModal, setCategoryModal] = useState<{ mode: 'create' | 'edit'; category?: AdminCategory } | null>(null);

  const {
    data: rawItems,
    isError: itemsError,
    refetch: refetchItems,
  } = useQuery({
    queryKey: queryKeys.menu.items,
    queryFn: async () => {
      const res = await api.get('/menu?includeUnavailable=true');
      return unwrapList<AdminMenuItem>(res.data);
    },
  });

  const {
    data: rawCategories,
    isError: categoriesError,
    refetch: refetchCategories,
  } = useQuery({
    queryKey: queryKeys.menu.categories,
    queryFn: async () => {
      const res = await api.get('/menu/categories?includeInactive=true');
      return unwrapList<AdminCategory>(res.data);
    },
  });

  const items = useMemo(() => unwrapList<AdminMenuItem>(rawItems), [rawItems]);
  const categories = useMemo(() => unwrapList<AdminCategory>(rawCategories), [rawCategories]);

  const deleteItem = useMutation({
    mutationFn: (id: string) => api.delete(`/menu/${id}`),
    onSuccess: () => {
      toast.success('Item deleted');
      qc.invalidateQueries({ queryKey: queryKeys.menu.items });
      setItemToDelete(null);
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || 'Failed to delete item'),
  });

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCat =
        selectedCategory === 'ALL'
          ? true
          : selectedCategory === 'DEALS'
            ? Boolean(item.isDeal)
            : item.categoryId === selectedCategory;
      const matchesQuery =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.description?.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesQuery;
    });
  }, [items, selectedCategory, searchQuery]);

  if (itemsError || categoriesError) {
    return (
      <div className="page">
        <PageHeader title="Menu & Inventory" subtitle="Manage food offerings" />
        <ErrorState
          title="Failed to load menu"
          message="Could not load food catalog. Please retry."
          onRetry={() => {
            refetchItems();
            refetchCategories();
          }}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Menu & Inventory"
        subtitle="Manage food catalog, availability toggle, and pricing"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: 3, borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() => setActiveTab('items')}
                style={{
                  padding: '6px 14px',
                  borderRadius: 'var(--r-sm)',
                  fontSize: 13,
                  fontWeight: 600,
                  border: 'none',
                  background: activeTab === 'items' ? 'var(--bg-surface)' : 'transparent',
                  color: activeTab === 'items' ? 'var(--text)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'items' ? 'var(--shadow-1)' : 'none',
                }}
              >
                Food Items
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('categories')}
                style={{
                  padding: '6px 14px',
                  borderRadius: 'var(--r-sm)',
                  fontSize: 13,
                  fontWeight: 600,
                  border: 'none',
                  background: activeTab === 'categories' ? 'var(--bg-surface)' : 'transparent',
                  color: activeTab === 'categories' ? 'var(--text)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'categories' ? 'var(--shadow-1)' : 'none',
                }}
              >
                Categories
              </button>
            </div>

            {activeTab === 'items' && canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditItem(null);
                  setShowForm(true);
                }}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                <Icon name="plus" size={16} />
                <span>Add Item</span>
              </button>
            )}
            {activeTab === 'categories' && canManage && (
              <button
                type="button"
                onClick={() => setCategoryModal({ mode: 'create' })}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                <Icon name="plus" size={16} />
                <span>Add Category</span>
              </button>
            )}
          </div>
        }
      />

      {activeTab === 'items' ? (
        <MenuItemsListView
          items={items}
          filteredItems={filteredItems}
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          canManage={canManage}
          isAdmin={isAdmin}
          onCreate={() => {
            setEditItem(null);
            setShowForm(true);
          }}
          onEdit={(item) => {
            setEditItem(item);
            setShowForm(true);
          }}
          onDelete={setItemToDelete}
        />
      ) : (
        <MenuCategoriesTab
          categories={categories}
          canManage={canManage}
          isAdmin={isAdmin}
          categoryModal={categoryModal}
          onOpenEdit={(cat) => setCategoryModal({ mode: 'edit', category: cat })}
          onCloseModal={() => setCategoryModal(null)}
        />
      )}

      <MenuItemFormDrawer
        isOpen={showForm}
        editItem={editItem}
        categories={categories}
        onClose={() => setShowForm(false)}
      />

      <ConfirmDialog
        isOpen={itemToDelete !== null}
        onClose={() => setItemToDelete(null)}
        onConfirm={() => {
          if (itemToDelete) deleteItem.mutate(itemToDelete._id);
        }}
        title={`Delete "${itemToDelete?.name}"?`}
        message="Are you sure you want to delete this menu item? Past completed orders will keep their historical name and line total."
        confirmLabel="Delete Item"
        tone="danger"
        loading={deleteItem.isPending}
      />
    </div>
  );
}
