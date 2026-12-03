import { Dialog } from '@base-ui/react/dialog';

export default function ImportErrorDialog({ message, close }: { message: string; close: () => void }) {
  return (
    <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-[var(--scrim)]" />
        <Dialog.Popup className="settings-dialog" aria-modal="true">
          <header><Dialog.Title>无法导入</Dialog.Title></header>
          <Dialog.Description className="break-words p-4">{message}</Dialog.Description>
          <footer><Dialog.Close className="control-button">返回</Dialog.Close></footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
