export function hasOpenModal() {
  return !!document.querySelector('dialog[open], [role=dialog], [role=alertdialog]');
}

export function hasOpenLayer() {
  // Select can keep a hidden listbox mounted after it closes.
  return hasOpenModal() || Array.from(document.querySelectorAll('[role=menu], [role=listbox]'))
    .some(layer => layer.getClientRects().length > 0);
}
