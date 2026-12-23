import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import toast from 'react-hot-toast';

interface SalaryModalProps {
  rider: any | null;
  onClose: () => void;
}

export function RiderSalaryModal({ rider, onClose }: SalaryModalProps) {
  const qc = useQueryClient();
  const [salaryInput, setSalaryInput] = useState(
    rider ? String(Math.round((rider.fixedSalaryPaisa || 0) / 100)) : '',
  );

  const salaryMutation = useMutation({
    mutationFn: async (fixedSalaryPaisa: number) => {
      return api.patch(`/riders/${rider._id}/salary`, { fixedSalaryPaisa });
    },
    onSuccess: () => {
      toast.success('Fixed salary updated');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not update salary');
    },
  });

  if (!rider) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{ position: 'fixed', inset: 0, background: 'var(--bg-overlay)', zIndex: 'var(--z-dialog)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'var(--space-4)' }}
      onClick={onClose}
    >
      <div className="card animate-fade-in" style={{ width: '100%', maxWidth: 400, padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }} onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Set Fixed Salary</h2>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{rider.name}</div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const rupees = Number(salaryInput);
            if (Number.isNaN(rupees) || rupees < 0) return;
            salaryMutation.mutate(Math.round(rupees * 100));
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
        >
          <div className="input-group">
            <label className="label" htmlFor="rider-salary">Fixed salary (PKR)</label>
            <input id="rider-salary" type="number" min="0" step="1" className="input" value={salaryInput} onChange={(e) => setSalaryInput(e.target.value)} placeholder="e.g. 25000" />
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Admin-managed fixed salary. Not auto-calculated from deliveries.</div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={salaryMutation.isPending} style={{ flex: 1, fontWeight: 700 }}>{salaryMutation.isPending ? 'Saving…' : 'Save Salary'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AddStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AddStaffModal({ isOpen, onClose }: AddStaffModalProps) {
  const qc = useQueryClient();
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'rider' | 'staff'>('rider');
  const [staffSalary, setStaffSalary] = useState('');

  const createStaffMutation = useMutation({
    mutationFn: async () => {
      return api.post('/users/staff', {
        name: staffName.trim(),
        phone: staffPhone.trim(),
        email: staffEmail.trim() || undefined,
        password: staffPassword,
        role: staffRole,
        fixedSalaryPaisa: staffRole === 'rider' && staffSalary.trim() !== '' ? Math.max(0, Math.round(Number(staffSalary) * 100)) : undefined,
      });
    },
    onSuccess: () => {
      toast.success(staffRole === 'rider' ? 'Rider onboarded!' : 'Staff member created!');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['team'] });
      setStaffName('');
      setStaffPhone('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffRole('rider');
      setStaffSalary('');
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not create account');
    },
  });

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
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
      }}
      onClick={onClose}
    >
      <div
        className="card animate-fade-in"
        style={{ width: '100%', maxWidth: 420, padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Onboard Rider or Staff</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createStaffMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          <div className="input-group">
            <label className="label" htmlFor="staff-role">Role</label>
            <select id="staff-role" className="input" value={staffRole} onChange={(e) => setStaffRole(e.target.value as 'rider' | 'staff')}>
              <option value="rider">Delivery Rider</option>
              <option value="staff">Kitchen Staff</option>
            </select>
          </div>
          <div className="input-group">
            <label className="label" htmlFor="staff-name">Full Name *</label>
            <input id="staff-name" className="input" value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Ali Raza" required />
          </div>
          <div className="input-group">
            <label className="label" htmlFor="staff-phone">Phone *</label>
            <input id="staff-phone" className="input" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} placeholder="+923001234567" required />
          </div>
          <div className="input-group">
            <label className="label" htmlFor="staff-email">Email (optional)</label>
            <input id="staff-email" type="email" className="input" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="rider@fastfood.local" />
          </div>
          <div className="input-group">
            <label className="label" htmlFor="staff-password">Initial Password (min 8 chars) *</label>
            <input id="staff-password" type="password" minLength={8} className="input" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} required />
          </div>
          {staffRole === 'rider' && (
            <div className="input-group">
              <label className="label" htmlFor="staff-salary">Fixed Salary (PKR, optional)</label>
              <input id="staff-salary" type="number" min="0" step="1" className="input" value={staffSalary} onChange={(e) => setStaffSalary(e.target.value)} placeholder="e.g. 25000" />
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 'var(--space-2)' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={createStaffMutation.isPending} style={{ flex: 1, fontWeight: 700 }}>
              {createStaffMutation.isPending ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
