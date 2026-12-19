import type { ReactNode } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  icon?: 'warning' | 'question';
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'إلغاء',
  tone = 'default',
  icon = 'question',
  onConfirm,
  onCancel,
  busy = false,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      size="sm"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'btn btn-danger-solid' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={busy}
            data-autofocus="true"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span
          style={{
            flex: 'none',
            width: 42,
            height: 42,
            borderRadius: 13,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: tone === 'danger' ? 'var(--danger-soft)' : 'var(--accent-soft)',
            color: tone === 'danger' ? 'var(--danger)' : 'var(--accent-strong)',
            border: `1px solid ${tone === 'danger' ? 'var(--danger-border)' : 'var(--accent-border)'}`,
          }}
        >
          {icon === 'warning' ? <AlertTriangle size={20} /> : <HelpCircle size={20} />}
        </span>
        <div style={{ fontSize: 13.5, lineHeight: 1.9, color: 'var(--text-soft)', paddingTop: 2 }}>{message}</div>
      </div>
    </Modal>
  );
}
