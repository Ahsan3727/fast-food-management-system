// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminMenuItem } from './MenuItemFormDrawer';
import { MenuItemsListView } from './MenuItemsListView';
import { MenuItemFormDrawer } from './MenuItemFormDrawer';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  api: apiMocks,
  default: apiMocks,
}));

vi.mock('react-hot-toast', () => ({
  default: toastMocks,
  toast: toastMocks,
}));

const sampleCategories = [
  { _id: 'cat-deals', name: 'Deals' },
  { _id: 'cat-burgers', name: 'Burgers' },
];

const dealItem: AdminMenuItem = {
  _id: 'item-deal-1',
  name: 'Zinger Box Deal',
  description: 'Crispy zinger with fries and drink',
  categoryId: 'cat-deals',
  basePrice: 65000,
  originalPrice: 85000,
  isDeal: true,
  dealBadge: 'Best Value',
  isAvailable: true,
  stockCount: 25,
  prepTimeMinutes: 15,
};

const regularItem: AdminMenuItem = {
  _id: 'item-reg-1',
  name: 'Plain Fries',
  description: 'Salted golden fries',
  categoryId: 'cat-burgers',
  basePrice: 20000,
  isDeal: false,
  isAvailable: true,
  stockCount: 50,
  prepTimeMinutes: 8,
};

describe('Admin Menu Deals UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.post.mockResolvedValue({ data: { data: { _id: 'created-1' } } });
    apiMocks.patch.mockResolvedValue({ data: { data: { _id: 'item-deal-1' } } });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the Deals filter pill, deal badge, and crossed-out original price in MenuItemsListView', () => {
    const onSelectCategory = vi.fn();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <MenuItemsListView
          items={[dealItem, regularItem]}
          filteredItems={[dealItem, regularItem]}
          categories={sampleCategories}
          selectedCategory="ALL"
          onSelectCategory={onSelectCategory}
          searchQuery=""
          onSearchChange={vi.fn()}
          canManage={true}
          isAdmin={true}
          onCreate={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const dealsFilterBtn = screen.getByRole('button', { name: /Deals \(1\)/i });
    expect(dealsFilterBtn).toBeTruthy();

    expect(screen.getAllByText(/Best Value/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rs. 850').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(dealsFilterBtn);
    expect(onSelectCategory).toHaveBeenCalledWith('DEALS');
  });

  it('previews live deal savings and submits deal fields in MenuItemFormDrawer', async () => {
    const onClose = vi.fn();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    const { container } = render(
      <QueryClientProvider client={qc}>
        <MenuItemFormDrawer
          isOpen={true}
          editItem={null}
          categories={sampleCategories}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    const nameInput = container.querySelector('input[name="name"]') as HTMLInputElement;
    const basePriceInput = container.querySelector('input[name="basePrice"]') as HTMLInputElement;
    const categorySelect = container.querySelector('select[name="categoryId"]') as HTMLSelectElement;
    const isDealCheckbox = screen.getByLabelText('Show in Customer Deals Section') as HTMLInputElement;
    const originalPriceInput = screen.getByLabelText('Original Price (PKR)') as HTMLInputElement;
    const dealBadgeInput = screen.getByLabelText('Deal Tag (optional)') as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Weekend Combo' } });
    fireEvent.change(categorySelect, { target: { value: 'cat-deals' } });
    fireEvent.change(basePriceInput, { target: { value: '650' } });
    if (!isDealCheckbox.checked) {
      fireEvent.click(isDealCheckbox);
    }
    fireEvent.change(originalPriceInput, { target: { value: '820' } });
    fireEvent.change(dealBadgeInput, { target: { value: 'Best Value' } });

    expect(screen.getByText(/Customer saves Rs\. 170/)).toBeTruthy();

    const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiMocks.post).toHaveBeenCalledTimes(1);
    });

    const [url, payload] = apiMocks.post.mock.calls[0];
    expect(url).toBe('/menu');
    expect(payload).toMatchObject({
      name: 'Weekend Combo',
      categoryId: 'cat-deals',
      basePrice: 65000,
      isDeal: true,
      originalPrice: 82000,
      dealBadge: 'Best Value',
    });
    expect(onClose).toHaveBeenCalled();
  });
});
