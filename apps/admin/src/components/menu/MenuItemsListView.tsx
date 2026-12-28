import { useMutation, useQueryClient } from '@tanstack/react-query';
import { computeDealSavings, formatMoneyCompact } from '@fastfood/utils';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { Icon } from '@/components/Icon';
import { EmptyState } from '@/components/ui/EmptyState';
import type { AdminCategory, AdminMenuItem } from './MenuItemFormDrawer';

interface MenuItemsListViewProps {
  items: AdminMenuItem[];
  filteredItems: AdminMenuItem[];
  categories: AdminCategory[];
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  canManage: boolean;
  isAdmin: boolean;
  onCreate: () => void;
  onEdit: (item: AdminMenuItem) => void;
  onDelete: (item: AdminMenuItem) => void;
}

export function MenuItemsListView({
  items,
  filteredItems,
  categories,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  canManage,
  isAdmin,
  onCreate,
  onEdit,
  onDelete,
}: MenuItemsListViewProps) {
  const qc = useQueryClient();

  const toggleAvailable = useMutation({
    mutationFn: async ({ id, val }: { id: string; val: boolean }) =>
      api.patch(`/menu/${id}`, { isAvailable: val }),
    onMutate: async ({ id, val }) => {
      await qc.cancelQueries({ queryKey: queryKeys.menu.items });
      const previous = qc.getQueryData<AdminMenuItem[]>(queryKeys.menu.items);
      if (previous) {
        qc.setQueryData<AdminMenuItem[]>(
          queryKeys.menu.items,
          previous.map((it) => (it._id === id ? { ...it, isAvailable: val } : it)),
        );
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(queryKeys.menu.items, context.previous);
      }
      toast.error('Failed to update availability');
    },
    onSuccess: (_, vars) => {
      toast.success(vars.val ? 'Item marked Available' : 'Item marked Sold Out (86)');
      qc.invalidateQueries({ queryKey: queryKeys.menu.items });
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', minWidth: 0 }}>
        <div className="filter-strip" style={{ flex: '1 1 320px' }}>
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            style={{
              padding: '6px 14px',
              borderRadius: 'var(--r-pill)',
              fontSize: 12,
              fontWeight: 600,
              border: '1px solid',
              borderColor: selectedCategory === 'ALL' ? 'var(--action-bg)' : 'var(--border)',
              background: selectedCategory === 'ALL' ? 'var(--chip-bg)' : 'var(--bg-surface)',
              color: selectedCategory === 'ALL' ? 'var(--chip-fg)' : 'var(--text)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            All Items ({items.length})
          </button>
          <button
            type="button"
            onClick={() => onSelectCategory('DEALS')}
            style={{
              padding: '6px 14px',
              borderRadius: 'var(--r-pill)',
              fontSize: 12,
              fontWeight: 700,
              border: '1px solid',
              borderColor: selectedCategory === 'DEALS' ? 'var(--action-bg)' : 'var(--border)',
              background: selectedCategory === 'DEALS' ? 'var(--chip-bg)' : 'var(--bg-surface)',
              color: selectedCategory === 'DEALS' ? 'var(--chip-fg)' : 'var(--text)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Deals ({items.filter((it) => it.isDeal).length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat._id}
              type="button"
              onClick={() => onSelectCategory(cat._id)}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--r-pill)',
                fontSize: 12,
                fontWeight: 600,
                border: '1px solid',
                borderColor: selectedCategory === cat._id ? 'var(--action-bg)' : 'var(--border)',
                background: selectedCategory === cat._id ? 'var(--chip-bg)' : 'var(--bg-surface)',
                color: selectedCategory === cat._id ? 'var(--chip-fg)' : 'var(--text)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 260, minWidth: 160 }}>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search food item…"
            className="input"
            style={{ paddingLeft: 34, height: 38 }}
          />
          <Icon name="search" size={16} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-subtle)' }} />
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          icon="utensils"
          title="No items found"
          description={searchQuery ? `No menu item matched "${searchQuery}".` : 'No items in this category.'}
          actionLabel={canManage ? 'Create New Item' : undefined}
          onAction={canManage ? onCreate : undefined}
        />
      ) : (
        <>
          <div className="table-wrap responsive-table-desktop">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Availability</th>
                  {canManage && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const category = categories.find((c) => c._id === item.categoryId);
                  return (
                    <tr key={item._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{ width: 40, height: 40, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, overflow: 'hidden', border: '1px solid var(--border)' }}>
                            {item.image ? (
                              <img src={item.image} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <Icon name="utensils" size={18} style={{ color: 'var(--text-subtle)' }} />
                            )}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</span>
                              {item.isDeal && (
                                <span
                                  style={{
                                    padding: '2px 7px',
                                    borderRadius: 'var(--r-pill)',
                                    background: 'var(--chip-bg)',
                                    color: 'var(--chip-fg)',
                                    fontSize: 10,
                                    fontWeight: 800,
                                  }}
                                >
                                  {item.dealBadge || 'DEAL'}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 280, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {item.description || '—'}
                            </div>
                            {(item.stockCount != null || (item.ratingCount ?? 0) > 0) && (
                              <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginTop: 2 }}>
                                {item.stockCount != null ? `Stock: ${item.stockCount}` : ''}
                                {item.stockCount != null && (item.ratingCount ?? 0) > 0 ? ' · ' : ''}
                                {(item.ratingCount ?? 0) > 0 && item.ratingAvg ? `${Number(item.ratingAvg).toFixed(1)} rating (${item.ratingCount})` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>{category?.name || 'General'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', whiteSpace: 'nowrap' }}>
                          <span style={{ fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                            {formatMoneyCompact(item.basePrice)}
                          </span>
                          {computeDealSavings(item.basePrice, item.originalPrice) && (
                            <s style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                              {formatMoneyCompact(item.originalPrice!)}
                            </s>
                          )}
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => toggleAvailable.mutate({ id: item._id, val: !item.isAvailable })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 12px',
                            borderRadius: 'var(--r-pill)',
                            fontSize: 12,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            border: '1px solid',
                            background: item.isAvailable ? 'var(--success-bg)' : 'var(--danger-bg)',
                            color: item.isAvailable ? 'var(--success)' : 'var(--danger)',
                            borderColor: item.isAvailable ? 'var(--success)' : 'var(--danger)',
                          }}
                        >
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
                          <span>{item.isAvailable ? 'Available' : 'Sold Out (86)'}</span>
                        </button>
                      </td>
                      {canManage && (
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" onClick={() => onEdit(item)} className="btn btn-ghost btn-sm" title="Edit Item">
                              Edit
                            </button>
                            {isAdmin && (
                              <button type="button" onClick={() => onDelete(item)} className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} title="Delete Item">
                                <Icon name="trash" size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="responsive-cards-mobile" style={{ gap: 12 }}>
            {filteredItems.map((item) => (
              <div key={item._id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 44, height: 44, borderRadius: 'var(--r-md)', background: 'var(--bg-sunken)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, overflow: 'hidden', border: '1px solid var(--border)' }}>
                      {item.image ? (
                        <img src={item.image} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <Icon name="utensils" size={20} style={{ color: 'var(--text-subtle)' }} />
                      )}
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: 15 }}>{item.name}</span>
                        {item.isDeal && (
                          <span style={{ padding: '1px 6px', borderRadius: 'var(--r-pill)', background: 'var(--chip-bg)', color: 'var(--chip-fg)', fontSize: 10, fontWeight: 800 }}>
                            {item.dealBadge || 'DEAL'}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--action-bg)' }}>
                          {formatMoneyCompact(item.basePrice)}
                        </span>
                        {computeDealSavings(item.basePrice, item.originalPrice) && (
                          <s style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                            {formatMoneyCompact(item.originalPrice!)}
                          </s>
                        )}
                      </div>
                    </div>
                  </div>
                  {canManage && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => onEdit(item)} className="btn btn-ghost btn-sm">Edit</button>
                      {isAdmin && (
                        <button type="button" onClick={() => onDelete(item)} className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}>
                          <Icon name="trash" size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.description || '—'}</div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => toggleAvailable.mutate({ id: item._id, val: !item.isAvailable })}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      borderRadius: 'var(--r-md)',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                      border: '1px solid',
                      background: item.isAvailable ? 'var(--success-bg)' : 'var(--danger-bg)',
                      color: item.isAvailable ? 'var(--success)' : 'var(--danger)',
                      borderColor: item.isAvailable ? 'var(--success)' : 'var(--danger)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor' }} />
                    <span>{item.isAvailable ? 'Available (Tap to 86)' : 'Sold Out (Tap to Restock)'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

        </>
      )}
    </div>
  );
}
